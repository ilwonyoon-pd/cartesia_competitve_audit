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
  'vapi':             'https://dashboard.vapi.ai',
  'vapi-fresh':       'https://dashboard.vapi.ai',
  'cartesia':         'https://play.cartesia.ai',
  'cartesia-fresh':   'https://play.cartesia.ai',
};

const entryUrl = ENTRY_URLS[companyId] || 'https://elevenlabs.io/app';
const isVapi = companyId.startsWith('vapi');

(async () => {
  console.log(`\nSaving session for: ${companyId}`);

  let browser, ctx, page;

  if (isVapi) {
    // Connect to existing Chrome opened with --remote-debugging-port=9222
    console.log('→ Connecting to existing Chrome (port 9222)...');
    try {
      browser = await chromium.connectOverCDP('http://localhost:9222');
      const contexts = browser.contexts();
      ctx  = contexts[0] || await browser.newContext();
      const pages = ctx.pages();
      page = pages.find(p => p.url().includes('vapi.ai')) || pages[0] || await ctx.newPage();
      if (!page.url().includes('vapi.ai')) {
        await page.goto(entryUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      }
    } catch (e) {
      console.error('✗ Chrome에 연결할 수 없습니다. --remote-debugging-port=9222 로 Chrome이 열려있어야 합니다.');
      process.exit(1);
    }
  } else {
    browser = await chromium.launch({ headless: false, args: ['--start-maximized'] });
    ctx  = await browser.newContext({ viewport: null });
    page = await ctx.newPage();
    await page.goto(entryUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  }

  console.log('로그인 후 대시보드로 이동하면 자동으로 세션이 저장됩니다...\n');

  await page.waitForFunction(
    (vapi) => {
      const url = location.href;
      if (vapi) {
        if (url.includes('auth') || url.includes('sign-in') || url.includes('sign-up') ||
            url.includes('login') || url.includes('register')) return false;
        if (!url.includes('dashboard.vapi.ai')) return false;
        // Wait for Supabase auth token to be stored in localStorage
        const hasAuth = Object.keys(localStorage).some(k => k.includes('supabase') || k.includes('-auth-token'));
        return hasAuth;
      }
      return !url.includes('sign-in') &&
             !url.includes('sign-up') &&
             !url.includes('/onboarding') &&
             url.includes('/app');
    },
    isVapi,
    { timeout: 300000 }
  ).catch(() => {});

  const url = page.url();
  const loginFail = isVapi
    ? (url.includes('auth') || url.includes('sign-in') || url.includes('login') || url.includes('register'))
    : (url.includes('sign-in') || url.includes('sign-up') || url.includes('/onboarding') || !url.includes('/app'));

  if (loginFail) {
    console.error('✗ 로그인이 감지되지 않았습니다. 대시보드까지 완전히 들어가주세요.');
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
  await ctx.storageState({ path: sessionPath });
  console.log(`\n✓ 세션 저장 완료: ${sessionPath}`);
  console.log(`  URL: ${url}`);

  await browser.close().catch(() => {});
})().catch(err => { console.error(err); process.exit(1); });
