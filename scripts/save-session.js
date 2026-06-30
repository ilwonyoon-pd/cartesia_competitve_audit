#!/usr/bin/env node
// Opens a headed browser and saves the session once logged in.
// Usage: node scripts/save-session.js <company-id>
// Example: node scripts/save-session.js elevenlabs-fresh

const { chromium } = require('playwright');
const fs   = require('fs');
const path = require('path');

const companyId = process.argv[2] || 'elevenlabs-fresh';
const ROOT = path.join(__dirname, '..');
const sessionPath = path.join(ROOT, 'data', 'sessions', `${companyId}.json`);

const ENTRY_URLS = {
  'elevenlabs-fresh': 'https://elevenlabs.io/app',
  'elevenlabs':       'https://elevenlabs.io/app',
};

const entryUrl = ENTRY_URLS[companyId] || 'https://elevenlabs.io/app';

(async () => {
  console.log(`\nOpening browser for: ${companyId}`);
  console.log(`→ Log in, then come back here and press Enter to save the session.\n`);

  const browser = await chromium.launch({ headless: false, args: ['--start-maximized'] });
  const ctx     = await browser.newContext({ viewport: null });
  const page    = await ctx.newPage();
  await page.goto(entryUrl);

  // Auto-detect: wait until URL moves away from auth AND onboarding pages
  console.log('온보딩을 완료해주세요... (완료되면 자동으로 세션이 저장됩니다)');
  console.log('체크박스 체크 → Next 클릭 → 모든 스텝 완료 후 메인 앱으로 이동되면 저장됩니다.\n');
  await page.waitForFunction(
    () => !location.href.includes('sign-in') &&
          !location.href.includes('sign-up') &&
          !location.href.includes('/onboarding') &&
          location.href.includes('/app'),
    { timeout: 300000 }
  ).catch(() => {});

  const url = page.url();
  if (url.includes('sign-in') || url.includes('sign-up') || url.includes('/onboarding') || !url.includes('/app')) {
    console.error('✗ 완료가 감지되지 않았습니다. 온보딩을 끝까지 완료해주세요.');
    await browser.close();
    process.exit(1);
  }

  // Save session
  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
  await ctx.storageState({ path: sessionPath });
  console.log(`\n✓ 세션 저장 완료: ${sessionPath}`);
  console.log(`  URL: ${url}`);

  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
