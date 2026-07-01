#!/usr/bin/env node
/**
 * One-time setup: opens dedicated Chrome profile for the audit tool.
 * Run this once to log into Google + each service you want to audit.
 * After that, capture.js will reuse the saved sessions automatically.
 *
 * Usage: node scripts/setup-profile.js [url]
 * Example: node scripts/setup-profile.js https://dashboard.vapi.ai
 */

const { execSync, spawn } = require('child_process');
const path = require('path');
const os   = require('os');
const fs   = require('fs');

const PROFILE_DIR = path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'AuditAutopilot');
const startUrl    = process.argv[2] || 'https://google.com';

fs.mkdirSync(PROFILE_DIR, { recursive: true });

console.log('\n╔══════════════════════════════════════════════════════╗');
console.log('║         Audit Autopilot — Profile Setup              ║');
console.log('╠══════════════════════════════════════════════════════╣');
console.log('║  이 Chrome 창에서 각 서비스에 로그인해주세요.        ║');
console.log('║  로그인한 세션은 영구 저장됩니다 (수개월 유지).      ║');
console.log('║  완료 후 창을 닫으면 됩니다.                         ║');
console.log('╚══════════════════════════════════════════════════════╝\n');
console.log(`Profile: ${PROFILE_DIR}`);
console.log(`Opening: ${startUrl}\n`);

const chrome = spawn(
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [
    `--user-data-dir=${PROFILE_DIR}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--password-store=basic',  // use same cookie encryption as Playwright (not macOS Keychain)
    '--use-mock-keychain',
    startUrl,
  ],
  { stdio: 'ignore' }
);

chrome.on('exit', () => {
  console.log('\n✓ Profile setup complete. Run capture.js to start auditing.');
});
