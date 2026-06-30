#!/usr/bin/env node
/**
 * AI-powered onboarding capture.
 *
 * Uses Stagehand (AI browser automation) to navigate any onboarding wizard
 * automatically, capturing screenshots at each step.
 *
 * Usage: node scripts/onboard.js <company-id>
 * Env:   ANTHROPIC_API_KEY=sk-...
 */

const { Stagehand } = require('@browserbasehq/stagehand');
const { z }         = require('zod');
const fs   = require('fs');
const path = require('path');

// Load .env if present
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
    const m = line.match(/^([^=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  });
}
const config = require('../competitors.config');

const companyId = process.argv[2];
if (!companyId) {
  console.log('Usage: node scripts/onboard.js <company-id>');
  console.log('Companies:', config.companies.map(c => c.id).join(', '));
  process.exit(1);
}
const company = config.companies.find(c => c.id === companyId);
if (!company)          { console.error(`Unknown: ${companyId}`); process.exit(1); }
if (!company.onboarding) { console.error(`No onboarding config for ${companyId}`); process.exit(1); }

const ROOT          = path.join(__dirname, '..');
const sessionFile   = path.join(ROOT, 'data', 'sessions', `${companyId}.json`);
const flowsJsonPath = path.join(ROOT, 'data', 'flows.json');
const VIEWPORTS     = company.viewports || [{ name: 'desktop', width: 1440, height: 900 }];

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }
function loadFlows()  { return fs.existsSync(flowsJsonPath) ? JSON.parse(fs.readFileSync(flowsJsonPath)) : { screenshots: {} }; }
function saveFlows(d) { ensureDir(path.dirname(flowsJsonPath)); fs.writeFileSync(flowsJsonPath, JSON.stringify(d, null, 2)); }

async function captureAllViewports(page, flowDir, seq, url, description, flowsData) {
  const orig = page.viewportSize();
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(300);
    const suffix   = VIEWPORTS.length > 1 ? `_${vp.name}` : '';
    const filename = String(seq).padStart(3, '0') + suffix + '.png';
    const dest     = path.join(flowDir, filename);
    await page.screenshot({ path: dest, fullPage: true });

    const key = `${companyId}/onboarding/${filename}`;
    flowsData.screenshots[key] = {
      company: companyId, companyName: company.name,
      flow: 'onboarding', flowName: 'Onboarding',
      phase: 'onboarding', section: null,
      sequence: seq, filename,
      path: `screenshots/${key}`,
      url, description,
      capturedAt: new Date().toISOString(),
      viewport: vp.name, viewportWidth: vp.width,
      classification: null,
    };
  }
  if (orig) await page.setViewportSize(orig);
  saveFlows(flowsData);
}

// Ask the AI what state we're in and what action to take next
async function getNextAction(stagehand, goal, stepNum) {
  const result = await stagehand.extract({
    instruction: `You are helping navigate an onboarding wizard.
Goal: ${goal}

Look at the current screen and determine:
1. What is shown on this screen? (e.g. "welcome splash", "name form", "role selection cards", "plan pricing", "main dashboard")
2. Is onboarding complete? (we've reached the main app, URL changed away from onboarding)
3. What single action should be taken to advance? Be specific: "click the button labeled X", "fill the input labeled Y with Z", "click the card labeled W", "click Skip"

If onboarding is complete, set done=true.`,
    schema: z.object({
      screenDescription: z.string(),
      done: z.boolean(),
      action: z.string().optional(),
    }),
  });
  return result;
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Set ANTHROPIC_API_KEY');
    process.exit(1);
  }

  const { startUrl, goal } = company.onboarding;
  const flowDir = path.join(ROOT, 'data', 'screenshots', companyId, 'onboarding');
  ensureDir(flowDir);

  const stagehand = new Stagehand({
    env: 'LOCAL',
    modelName: 'claude-opus-4-8',
    modelClientOptions: { apiKey: process.env.ANTHROPIC_API_KEY },
    headless: true,
    localBrowserLaunchOptions: fs.existsSync(sessionFile)
      ? { storageState: sessionFile }
      : {},
    verbose: 0,
    enableCaching: true,
  });

  await stagehand.init();
  const page = stagehand.page;

  console.log(`\n${company.name} — Onboarding capture`);
  console.log(`AI model: claude-opus-4-8`);
  console.log(`Session: ${fs.existsSync(sessionFile) ? 'loaded' : 'none (will need login)'}\n`);

  await page.goto(startUrl, { waitUntil: 'load', timeout: 30000 });
  // Wait for content to render
  await page.waitForTimeout(2000);

  const flowsData = loadFlows();
  let seq = 1;
  const MAX_STEPS = 25;

  for (let step = 0; step < MAX_STEPS; step++) {
    const currentUrl = page.url();
    console.log(`Step ${seq}: ${currentUrl}`);

    // Capture BEFORE interacting (empty/initial state = the design gold)
    await captureAllViewports(page, flowDir, seq, currentUrl, `Onboarding step ${seq}`, flowsData);
    const vpNames = VIEWPORTS.map(v => v.name).join('+');
    console.log(`  ✓ Captured [${vpNames}]`);
    seq++;

    // Ask AI what to do next
    let next;
    try {
      next = await getNextAction(stagehand, goal, step);
    } catch (err) {
      console.log(`  AI error: ${err.message.split('\n')[0]} — stopping`);
      break;
    }

    console.log(`  Screen: ${next.screenDescription}`);

    if (next.done) {
      console.log('  AI says: onboarding complete ✓');
      break;
    }

    if (!next.action) {
      console.log('  No action suggested — stopping');
      break;
    }

    console.log(`  Action: ${next.action}`);

    // Execute the action
    try {
      await stagehand.act({ action: next.action });
    } catch (err) {
      console.log(`  Act failed: ${err.message.split('\n')[0]}`);
      // Try to continue anyway — maybe the action partially worked
    }

    // Wait for React/SPA to update
    await page.waitForTimeout(1500);

    // Check if we've left onboarding
    const newUrl = page.url();
    const leftOnboarding = (
      !newUrl.includes('onboarding') &&
      !newUrl.includes('sign-up') &&
      !newUrl.includes('signup') &&
      step > 0
    );
    if (leftOnboarding) {
      console.log(`  Redirected to: ${newUrl}`);
      // Capture the landing page after onboarding
      await captureAllViewports(page, flowDir, seq, newUrl, 'Post-onboarding landing', flowsData);
      console.log(`  ✓ Captured post-onboarding landing`);
      seq++;
      break;
    }
  }

  await stagehand.close();
  console.log(`\nDone. ${seq - 1} screenshot set(s) saved.`);
  console.log(`flows.json → ${flowsJsonPath}`);
}

main().catch(err => { console.error(err); process.exit(1); });
