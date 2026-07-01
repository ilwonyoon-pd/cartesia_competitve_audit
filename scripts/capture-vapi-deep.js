#!/usr/bin/env node
/**
 * Vapi deep-dive capture — assistant detail tabs, squad detail, etc.
 * Usage: node scripts/capture-vapi-deep.js
 */

const { chromium } = require('playwright');
const fs   = require('fs');
const path = require('path');

const os            = require('os');
const ROOT          = path.join(__dirname, '..');
const PROFILE_DIR   = path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'AuditAutopilot');
const screenshotsDir = path.join(ROOT, 'data', 'screenshots');
const flowsJsonPath = path.join(ROOT, 'data', 'flows.json');

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile',  width: 390,  height: 844 },
];

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }
function loadFlows()  { return fs.existsSync(flowsJsonPath) ? JSON.parse(fs.readFileSync(flowsJsonPath)) : { screenshots: {} }; }
function saveFlows(d) { ensureDir(path.dirname(flowsJsonPath)); fs.writeFileSync(flowsJsonPath, JSON.stringify(d, null, 2)); }

function nextSeq(dir) {
  if (!fs.existsSync(dir)) return 1;
  const nums = fs.readdirSync(dir).map(f => parseInt(f)).filter(n => !isNaN(n));
  return nums.length ? Math.max(...nums) + 1 : 1;
}

async function captureViewports(page, flowDir, seq, url, label, flowId, flowName, phase, flowsData, extra = {}) {
  let primaryKey = null;
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(400);

    // Reuse existing entry if same description already captured for this flow+viewport
    const existingKey = Object.keys(flowsData.screenshots).find(k => {
      const e = flowsData.screenshots[k];
      return e.company === 'vapi' && e.flow === flowId &&
             e.description === label && e.viewport === vp.name;
    });

    let useSeq = seq;
    let filename;
    if (existingKey) {
      filename = flowsData.screenshots[existingKey].filename;
      useSeq   = flowsData.screenshots[existingKey].sequence;
    } else {
      filename = `${String(seq).padStart(3,'0')}_${vp.name}.png`;
    }

    const filePath = path.join(flowDir, filename);
    await page.screenshot({ path: filePath, fullPage: false });
    const fileKey = `vapi/${flowId}/${filename}`;
    if (!primaryKey) primaryKey = fileKey;
    flowsData.screenshots[fileKey] = {
      company: 'vapi', companyName: 'Vapi',
      flow: flowId, flowName,
      section: flowName, phase,
      sequence: useSeq, filename,
      path: `screenshots/vapi/${flowId}/${filename}`,
      url, description: label,
      capturedAt: new Date().toISOString(),
      viewport: vp.name, viewportWidth: vp.width,
      screenType: extra.screenType || 'page',
      modalOf: extra.modalOf || null,
      modalName: extra.modalName || null,
      classification: {
        category: phase, flowStep: label, description: label,
        auto: true, classifiedAt: new Date().toISOString(), editedAt: null,
      },
    };
  }
  saveFlows(flowsData);
  return primaryKey;
}

async function clickTabAndCapture(page, flowDir, seq, tabName, flowId, flowName, flowsData) {
  // Click the tab button (not sidebar links)
  const btn = page.locator(`button:has-text("${tabName}")`).first();
  if (!await btn.count()) {
    console.log(`    [skip] Tab "${tabName}" not found`);
    return seq;
  }
  await btn.click();
  await page.waitForTimeout(1500);
  const url = page.url();
  process.stdout.write(`    [${seq}] ${tabName}…`);
  await captureViewports(page, flowDir, seq, url, tabName, flowId, flowName, 'feature', flowsData);
  console.log(' ✓');
  return seq + 1;
}

async function main() {
  const flowsData = loadFlows();

  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chrome',
    headless: true,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled'],
    viewport: { width: 1440, height: 900 },
  });
  const page = await ctx.newPage();

  // Navigate to Vapi to ensure session is loaded, then extract API token
  await page.goto('https://dashboard.vapi.ai', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2000);

  // ── 1. Assistant detail — all tabs ──────────────────────────────────────
  console.log('\n── Vapi / Assistant Detail ──');
  const token = await page.evaluate(() => localStorage.getItem('ORG_TOKEN'));

  // Get assistants via API
  const assistants = await fetch('https://api.vapi.ai/assistant?limit=10', {
    headers: { Authorization: 'Bearer ' + token }
  }).then(r => r.json()).catch(() => []);

  if (!assistants.length) {
    console.log('  No assistants found');
  } else {
    // Use the first "real" assistant (skip default one)
    const assistant = assistants.find(a => a.name !== 'Riley') || assistants[0];
    console.log(`  Using: ${assistant.name} (${assistant.id})`);

    const flowId  = 'assistant-detail';
    const flowDir = path.join(screenshotsDir, 'vapi', flowId);
    ensureDir(flowDir);
    let seq = nextSeq(flowDir);

    await page.goto(`https://dashboard.vapi.ai/assistants/${assistant.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);

    // Capture landing state (Assistant / Model tab)
    process.stdout.write(`  [${seq}] Assistant — Model…`);
    await captureViewports(page, flowDir, seq, page.url(), 'Assistant — Model', flowId, 'Assistant Detail', 'feature', flowsData);
    console.log(' ✓');
    seq++;

    // Close any flyover sidebar before clicking tabs
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // Close flyover sidebar
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);

    // Inner sub-tabs of "Assistant" section — match by title attribute for reliability
    const innerTabs = ['Voice', 'Transcriber', 'Tools', 'Analysis', 'Monitors', 'Compliance', 'Advanced'];
    for (const tab of innerTabs) {
      const btn = page.locator(`[role="tab"][title="${tab}"]`);
      if (!await btn.count()) { console.log(`  [skip] tab "${tab}"`); continue; }
      await btn.click({ force: true });
      await page.waitForTimeout(1200);
      process.stdout.write(`  [${seq}] Assistant — ${tab}…`);
      await captureViewports(page, flowDir, seq, page.url(), `Assistant — ${tab}`, flowId, 'Assistant Detail', 'feature', flowsData);
      console.log(' ✓');
      seq++;
    }

    // Top-level section tabs: Logs (link), Tools, Analysis, Advanced (buttons)
    // "Logs" is an <a> link that goes to the filtered logs page
    const logsLink = page.locator(`a[href*="/logs"]`).filter({ hasText: 'Logs' }).first();
    if (await logsLink.count()) {
      await logsLink.click({ force: true });
      await page.waitForTimeout(2000);
      process.stdout.write(`  [${seq}] Section — Logs…`);
      await captureViewports(page, flowDir, seq, page.url(), 'Section — Logs', flowId, 'Assistant Detail', 'feature', flowsData);
      console.log(' ✓');
      seq++;
      // Go back to assistant detail
      await page.goBack();
      await page.waitForTimeout(1500);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    }

    const sectionTabs = ['Tools', 'Analysis', 'Advanced'];
    for (const tab of sectionTabs) {
      const btns = await page.locator('button').filter({ hasText: new RegExp(`^${tab}$`) }).all();
      if (!btns.length) { console.log(`  [skip] Section "${tab}" not found`); continue; }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await btns[btns.length - 1].click({ force: true });
      await page.waitForTimeout(1500);
      process.stdout.write(`  [${seq}] Section — ${tab}…`);
      await captureViewports(page, flowDir, seq, page.url(), `Section — ${tab}`, flowId, 'Assistant Detail', 'feature', flowsData);
      console.log(' ✓');
      seq++;
    }
  }

  // ── 2. Assistants list ───────────────────────────────────────────────────
  console.log('\n── Vapi / Assistants List ──');
  {
    const flowId  = 'assistants';
    const flowDir = path.join(screenshotsDir, 'vapi', flowId);
    ensureDir(flowDir);
    let seq = nextSeq(flowDir);

    await page.goto('https://dashboard.vapi.ai/assistants', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);
    process.stdout.write(`  [${seq}] Assistants list…`);
    await captureViewports(page, flowDir, seq, page.url(), 'Assistants list', flowId, 'Assistants', 'feature', flowsData);
    console.log(' ✓');
  }

  // ── 3. Squad detail ──────────────────────────────────────────────────────
  console.log('\n── Vapi / Squad Detail ──');
  const squads = await fetch('https://api.vapi.ai/squad?limit=5', {
    headers: { Authorization: 'Bearer ' + token }
  }).then(r => r.json()).catch(() => []);

  if (squads.length) {
    const flowId  = 'squad-detail';
    const flowDir = path.join(screenshotsDir, 'vapi', flowId);
    ensureDir(flowDir);
    let seq = nextSeq(flowDir);

    await page.goto(`https://dashboard.vapi.ai/squads/${squads[0].id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);
    process.stdout.write(`  [${seq}] Squad detail…`);
    await captureViewports(page, flowDir, seq, page.url(), `Squad — ${squads[0].name}`, flowId, 'Squad Detail', 'feature', flowsData);
    console.log(' ✓');
    seq++;
  }

  // ── 4. Tool detail ───────────────────────────────────────────────────────
  console.log('\n── Vapi / Tool Detail ──');
  const tools = await fetch('https://api.vapi.ai/tool?limit=5', {
    headers: { Authorization: 'Bearer ' + token }
  }).then(r => r.json()).catch(() => []);

  if (tools.length) {
    const flowId  = 'tool-detail';
    const flowDir = path.join(screenshotsDir, 'vapi', flowId);
    ensureDir(flowDir);
    let seq = nextSeq(flowDir);

    await page.goto(`https://dashboard.vapi.ai/tools/${tools[0].id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);
    process.stdout.write(`  [${seq}] Tool detail…`);
    await captureViewports(page, flowDir, seq, page.url(), `Tool — ${tools[0].function?.name || tools[0].id}`, flowId, 'Tool Detail', 'feature', flowsData);
    console.log(' ✓');
  }

  await ctx.close();
  console.log('\nDone.');
  await openViewer();
}

async function openViewer() {
  const http = require('http');
  const { execSync, spawn } = require('child_process');
  const isRunning = await new Promise(resolve => {
    http.get('http://localhost:3000', () => resolve(true)).on('error', () => resolve(false));
  });
  if (!isRunning) {
    const srv = spawn(process.execPath, [path.join(__dirname, 'serve.js')], {
      detached: true, stdio: 'ignore', cwd: path.join(__dirname, '..'),
    });
    srv.unref();
    await new Promise(r => setTimeout(r, 1500));
    console.log('Server started on http://localhost:3000');
  }
  execSync('open http://localhost:3000');
  console.log('Opened viewer.');
}

main().catch(err => { console.error(err); process.exit(1); });
