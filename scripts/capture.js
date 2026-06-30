#!/usr/bin/env node
/**
 * 3-phase design audit capture tool
 *
 * Phase 2 — Dashboard nav scan (auto, per workspace section):
 *   node scripts/capture.js elevenlabs dashboard
 *   node scripts/capture.js elevenlabs eleven-creative
 *   node scripts/capture.js elevenlabs eleven-agents
 *
 * Phase 3 — Feature deep dive (interactive, real terminal required):
 *   node scripts/capture.js elevenlabs features --interactive
 *
 * URL captures:
 *   node scripts/capture.js elevenlabs pricing
 *
 * Flags: --headed (show browser), no flag = headless
 */

const { chromium } = require('playwright');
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

const cliArgs        = process.argv.slice(2).filter(a => !a.startsWith('--'));
const flags          = process.argv.slice(2).filter(a => a.startsWith('--'));
const companyId      = cliArgs[0];
const targetId       = cliArgs[1];
const isInteractive  = flags.includes('--interactive');
const headless       = !flags.includes('--headed');

if (!companyId) {
  console.log('Usage: node scripts/capture.js <company> [section-id|dashboard|features|pricing] [--interactive] [--headed]');
  console.log('Companies:', config.companies.map(c => c.id).join(', '));
  process.exit(1);
}

const company = config.companies.find(c => c.id === companyId);
if (!company) { console.error(`Unknown company: ${companyId}`); process.exit(1); }

const ROOT           = path.join(__dirname, '..');
const sessionFile    = path.join(ROOT, 'data', 'sessions', `${companyId}.json`);
const screenshotsDir = path.join(ROOT, 'data', 'screenshots');
const flowsJsonPath  = path.join(ROOT, 'data', 'flows.json');
const VIEWPORTS      = company.viewports || [{ name: 'desktop', width: 1440, height: 900 }];

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }
function loadFlows()  { return fs.existsSync(flowsJsonPath) ? JSON.parse(fs.readFileSync(flowsJsonPath)) : { screenshots: {} }; }
function saveFlows(d) { ensureDir(path.dirname(flowsJsonPath)); fs.writeFileSync(flowsJsonPath, JSON.stringify(d, null, 2)); }

function nextSeq(dir) {
  if (!fs.existsSync(dir)) return 1;
  const seqs = fs.readdirSync(dir)
    .filter(f => f.endsWith('.png'))
    .map(f => parseInt(f.replace(/_\w+\.png$/, '.png'), 10))
    .filter(n => !isNaN(n));
  return seqs.length === 0 ? 1 : Math.max(...seqs) + 1;
}

function makeEntry(seq, filename, url, description, sectionId, sectionName, phase, vp, extra = {}) {
  return {
    company:       companyId,
    companyName:   company.name,
    flow:          sectionId,
    flowName:      sectionName,
    section:       sectionName,
    phase,
    sequence:      seq,
    filename,
    path:          `screenshots/${companyId}/${sectionId}/${filename}`,
    url:           url || '',
    description:   description || `Screen ${seq}`,
    capturedAt:    new Date().toISOString(),
    viewport:      vp.name,
    viewportWidth: vp.width,
    screenType:    'page',   // 'page' | 'modal'
    modalOf:       null,     // key of parent page screenshot (for modals)
    modalName:     null,
    classification: null,
    ...extra,
  };
}

// Capture at all viewports; returns the primary (first viewport) key
async function captureAllViewports(page, flowDir, seq, url, description, sectionId, sectionName, phase, flowsData, extra = {}) {
  const orig = page.viewportSize();
  let primaryKey = null;
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(300);
    const suffix   = VIEWPORTS.length > 1 ? `_${vp.name}` : '';
    const filename = String(seq).padStart(3, '0') + suffix + '.png';
    const dest     = path.join(flowDir, filename);
    await page.screenshot({ path: dest, fullPage: true });
    const key = `${companyId}/${sectionId}/${filename}`;
    if (!primaryKey) primaryKey = key;
    flowsData.screenshots[key] = makeEntry(seq, filename, url, description, sectionId, sectionName, phase, vp, extra);
  }
  if (orig) await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
  saveFlows(flowsData);
  return primaryKey;
}

// ── Modal detection ────────────────────────────────────────────────────────
async function detectModal(page) {
  return page.evaluate(() => {
    const selectors = [
      '[role="dialog"]:not([aria-hidden="true"])',
      '[aria-modal="true"]',
      '[data-radix-dialog-content]',
      '[data-radix-alert-dialog-content]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 100 || r.height < 100) continue;
      const heading = el.querySelector('[role="heading"], h1, h2, h3, [class*="title"], [class*="Title"]');
      return { name: (heading?.textContent?.trim() || 'Modal').slice(0, 80) };
    }
    return null;
  });
}

async function dismissModal(page) {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const stillOpen = await detectModal(page);
  if (!stillOpen) return;
  await page.evaluate(() => {
    const btn = document.querySelector(
      '[aria-label*="close" i], [aria-label*="dismiss" i], [data-radix-dialog-close], button.close'
    );
    if (btn) btn.click();
  });
  await page.waitForTimeout(400);
}

// ── DOM-based workspace switching (no API key needed) ──────────────────────
async function switchWorkspace(page, instruction) {
  if (!instruction) return;
  // Extract target workspace name from instruction string
  const match = instruction.match(/"([^"]+)"\s*$/);
  if (!match) return;
  const target = match[1]; // e.g. "ElevenAgents"

  console.log(`  → Switching to ${target}…`);

  // Click the workspace switcher button (shows current workspace name)
  const opened = await page.evaluate(() => {
    const WORKSPACE_NAMES = ['ElevenCreative', 'ElevenAgents', 'ElevenAPI'];
    // Find a button/element that displays one of the workspace names
    const all = document.querySelectorAll('button, [role="button"], [class*="workspace"], [class*="switcher"]');
    for (const el of all) {
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      if (WORKSPACE_NAMES.some(w => text.includes(w))) {
        el.click();
        return true;
      }
    }
    // Fallback: find any element whose direct text is a workspace name
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const t = node.textContent.trim();
      if (WORKSPACE_NAMES.includes(t)) {
        let el = node.parentElement;
        while (el && !['BUTTON', 'A', 'LI'].includes(el.tagName) && el.getAttribute('role') !== 'button') el = el.parentElement;
        if (el) { el.click(); return true; }
      }
    }
    return false;
  });

  if (!opened) { console.log('  ⚠ Workspace switcher not found'); return; }
  await page.waitForTimeout(700);

  // Click the target workspace option in the dropdown
  const clicked = await page.evaluate((target) => {
    const items = document.querySelectorAll('[role="menuitem"], [role="option"], [role="listitem"], li, a, button');
    for (const el of items) {
      if (el.textContent.trim() === target) { el.click(); return true; }
    }
    return false;
  }, target);

  if (!clicked) { console.log(`  ⚠ "${target}" option not found in dropdown`); return; }
  await page.waitForTimeout(1500);
  console.log(`  ✓ Switched to ${target}`);
}

// ── Onboarding skip (no AI — clicks through Skip/Continue buttons) ─────────
async function skipOnboarding(page, flowsData) {
  if (!page.url().includes('/onboarding')) return;

  const onboardDir = path.join(screenshotsDir, companyId, 'onboarding');
  ensureDir(onboardDir);
  let seq = nextSeq(onboardDir);
  console.log('  Onboarding detected — skipping through and capturing…');

  for (let step = 0; step < 12; step++) {
    const url = page.url();
    if (!url.includes('/onboarding')) break;

    // Wait for actual step content (Continue or Next button) to appear
    await page.waitForSelector('button:has-text("Continue"), button:has-text("Next"), button:has-text("Get started")', { timeout: 8000 }).catch(() => {});

    await captureAllViewports(page, onboardDir, seq, url, `Onboarding step ${seq}`, 'onboarding', 'Onboarding', 'onboarding', flowsData);
    console.log(`    [${seq}] ✓ ${url}`);
    seq++;

    // Fill text inputs if empty
    await page.evaluate(() => {
      document.querySelectorAll('input[type="text"], input:not([type])').forEach(input => {
        if (!input.value && !input.getAttribute('aria-hidden')) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, 'Alex Kim');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    }).catch(() => {});

    // Check Radix UI checkboxes: button[role="checkbox"][data-state="unchecked"]
    const radixBoxes = page.locator('button[role="checkbox"][data-state="unchecked"]');
    const radixCount = await radixBoxes.count().catch(() => 0);
    for (let i = 0; i < radixCount; i++) {
      await radixBoxes.nth(i).click().catch(() => {});
    }
    if (radixCount > 0) await page.waitForTimeout(300);

    // Click first unselected card/radio option if available
    const unselected = page.locator('[role="radio"][aria-checked="false"], [role="option"][aria-selected="false"]').first();
    if (await unselected.isVisible({ timeout: 500 }).catch(() => false)) {
      await unselected.click().catch(() => {});
      await page.waitForTimeout(300);
    }

    // Click the advance button
    const ADVANCE = ['Continue', 'Next', 'Get started', 'Done', 'Finish', 'Skip'];
    let advanced = false;
    for (const text of ADVANCE) {
      const btn = page.locator(`button:has-text("${text}")`).first();
      if (await btn.isVisible({ timeout: 500 }).catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(1500);
        advanced = true;
        break;
      }
    }

    if (!advanced) {
      console.log('    No advance button — stopping onboarding capture');
      break;
    }
  }

  // If still on onboarding, try navigating directly to app
  if (page.url().includes('/onboarding')) {
    console.log('  Still on onboarding — navigating directly to /app');
    await page.goto('https://elevenlabs.io/app', { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(2500);
  }
}

// ── Nav scan ───────────────────────────────────────────────────────────────
async function runNavScan(page, section, flowsData) {
  const startUrl = section.startUrl;
  const flowDir  = path.join(screenshotsDir, companyId, section.id);
  ensureDir(flowDir);

  const vpSummary = VIEWPORTS.map(v => `${v.name}(${v.width}px)`).join(' + ');
  console.log(`\n── ${company.name} / ${section.name} [nav-scan] [${vpSummary}] ──`);

  await page.goto(startUrl, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(2500);

  // Handle onboarding redirect (fresh account)
  if (page.url().includes('/onboarding')) {
    await skipOnboarding(page, flowsData);
    await page.goto(startUrl, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(2500);
  }

  if (section.switchInstruction) await switchWorkspace(page, section.switchInstruction);

  let seq = nextSeq(flowDir);

  // Landing page
  console.log(`  [${seq}] Landing page…`);
  await captureAllViewports(page, flowDir, seq, page.url(), 'Landing page', section.id, section.name, 'dashboard', flowsData);
  console.log(`       ✓  ${page.url()}`);
  seq++;

  // Extract sidebar nav links
  const origin   = new URL(startUrl).origin;
  const navLinks = await page.evaluate(() => {
    const seen = new Set();
    const results = [];
    const els = document.querySelectorAll(
      'nav a[href], aside a[href], [role="navigation"] a[href], [class*="sidebar"] a[href], [class*="nav"] a[href]'
    );
    for (const el of els) {
      const href = el.getAttribute('href');
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!href || seen.has(href) || !href.startsWith('/') || !text || text.length > 60) continue;
      seen.add(href);
      results.push({ href, text });
    }
    return results;
  });

  console.log(`  Found ${navLinks.length} nav links`);

  for (const link of navLinks) {
    process.stdout.write(`  [${seq}] ${link.text} (${link.href})…`);
    try {
      const clicked = await page.evaluate(href => {
        const el = document.querySelector(`a[href="${href}"]`);
        if (el) { el.click(); return true; }
        return false;
      }, link.href);

      if (!clicked) await page.goto(`${origin}${link.href}`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(2500);

      // Check for modal BEFORE capturing page (it may be covering the page)
      const modal = await detectModal(page);
      if (modal) {
        // 1. Capture "page + modal open" state — the real first-visit UX
        process.stdout.write(` → modal: "${modal.name}"`);
        const pageKey = await captureAllViewports(
          page, flowDir, seq, page.url(),
          `${link.text} — ${modal.name} (modal open)`,
          section.id, section.name, 'dashboard', flowsData,
          { screenType: 'modal', modalName: modal.name }
        );
        seq++;
        // 2. Dismiss and capture the clean page underneath
        await dismissModal(page);
        await page.waitForTimeout(400);
        await captureAllViewports(
          page, flowDir, seq, page.url(), link.text,
          section.id, section.name, 'dashboard', flowsData,
          { modalOf: pageKey }   // clean page linked back to the modal state
        );
      } else {
        await captureAllViewports(page, flowDir, seq, page.url(), link.text, section.id, section.name, 'dashboard', flowsData);
      }
      process.stdout.write(' ✓');
      seq++;
      console.log('');

    } catch (err) {
      console.log(` ✗ ${err.message.split('\n')[0]}`);
      seq++;
    }

    // Return to start, re-switch workspace
    await page.goto(startUrl, { waitUntil: 'load', timeout: 60000 }).catch(() =>
      page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
    );
    await page.waitForTimeout(1500);
    if (section.switchInstruction) await switchWorkspace(page, section.switchInstruction);
  }
}

// ── Interactive mode ───────────────────────────────────────────────────────
async function runInteractive(page, section, flowsData) {
  const flowDir  = path.join(screenshotsDir, companyId, section.id);
  ensureDir(flowDir);

  await page.goto(section.startUrl, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(1500);

  const vpList = VIEWPORTS.map(v => `${v.name} ${v.width}×${v.height}`).join(' + ');
  console.log(`\n  Viewports: ${vpList}`);
  console.log('\n╔═══════════════════════════════════════╗');
  console.log('║  SPACE  →  capture screen             ║');
  console.log('║  M      →  capture as modal of prev   ║');
  console.log('║  Q/ESC  →  finish                     ║');
  console.log('╚═══════════════════════════════════════╝\n');

  let seq      = nextSeq(flowDir);
  let saved    = 0;
  let lastKey  = null;

  await new Promise(resolve => {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onKey = async key => {
      if (key === ' ') {
        const url = page.url();
        lastKey = await captureAllViewports(page, flowDir, seq, url, `Screen ${seq}`, section.id, section.name, section.phase || 'feature', flowsData);
        const vps = VIEWPORTS.map(v => v.name).join('+');
        console.log(`  [${seq}] ✓  [${vps}]  ←  ${url}`);
        seq++; saved++;
      } else if (key === 'm' && lastKey) {
        // Capture current screen as modal of the previous capture
        const modal = await detectModal(page) || { name: 'Modal' };
        const url   = page.url();
        await captureAllViewports(page, flowDir, seq, url, `Modal — ${modal.name}`, section.id, section.name, section.phase || 'feature', flowsData,
          { screenType: 'modal', modalOf: lastKey, modalName: modal.name });
        console.log(`  [${seq}] ✓ modal of [${lastKey.split('/').pop()}]`);
        seq++; saved++;
      } else if (key === 'q' || key === '\x1b' || key === '\x03') {
        process.stdin.removeListener('data', onKey);
        process.stdin.setRawMode(false);
        process.stdin.pause();
        console.log(`\n  ${saved} screen(s) captured.`);
        resolve();
      }
    };
    process.stdin.on('data', onKey);
  });
}

// ── URL captures ───────────────────────────────────────────────────────────
async function runUrlCaptures(page, captures, flowsData) {
  for (const cap of captures) {
    const flowDir = path.join(screenshotsDir, companyId, cap.id);
    ensureDir(flowDir);
    process.stdout.write(`  ${cap.name} (${cap.url})…`);
    try {
      await page.goto(cap.url, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(2500);
      await captureAllViewports(page, flowDir, 1, cap.url, cap.name, cap.id, cap.name, 'feature', flowsData);
      console.log(' ✓');
    } catch (err) {
      console.log(` ✗ ${err.message.split('\n')[0]}`);
    }
  }
}

// ── Main ───────────────────────────────────────────────────────────────────
async function main() {
  ensureDir(screenshotsDir);

  let navSections     = [];
  let featureSections = [];
  let urlCaptures     = [];

  if (!targetId || targetId === 'dashboard') {
    navSections = company.dashboardSections || [];
  } else if (targetId === 'features') {
    featureSections = company.featureSections || [];
  } else if (targetId === 'pricing' || targetId === 'urls') {
    urlCaptures = company.urlCaptures || [];
  } else {
    const navSec  = (company.dashboardSections || []).find(s => s.id === targetId);
    const featSec = (company.featureSections   || []).find(s => s.id === targetId);
    const urlCap  = (company.urlCaptures       || []).find(c => c.id === targetId);
    if (navSec)  navSections = [navSec];
    else if (featSec) featureSections = [featSec];
    else if (urlCap)  urlCaptures = [urlCap];
    else { console.error(`Unknown target "${targetId}"`); process.exit(1); }
  }

  const hasSession = fs.existsSync(sessionFile);
  const browser = await chromium.launch({ headless, slowMo: headless ? 0 : 50 });
  const context = await browser.newContext({
    ...(hasSession ? { storageState: sessionFile } : {}),
    viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height },
  });
  const page = await context.newPage();

  if (!hasSession) {
    console.log(`\nNo saved session. Opening: ${company.loginUrl}`);
    console.log('Log in, then press ▶ Resume in the Playwright Inspector.\n');
    await page.goto(company.loginUrl);
    await page.pause();
    await context.storageState({ path: sessionFile });
    console.log(`Session saved → ${sessionFile}\n`);
  } else {
    console.log(`Using saved session for "${company.name}"\n`);
  }

  const flowsData = loadFlows();

  for (const sec of navSections)     await runNavScan(page, sec, flowsData);
  for (const sec of featureSections) {
    if (isInteractive) await runInteractive(page, sec, flowsData);
    else console.log(`\nSkip ${sec.name} — run with --interactive from a real terminal`);
  }
  if (urlCaptures.length) await runUrlCaptures(page, urlCaptures, flowsData);

  await browser.close();
  console.log(`\nDone. flows.json → ${flowsJsonPath}`);
}

main().catch(err => { console.error(err); process.exit(1); });
