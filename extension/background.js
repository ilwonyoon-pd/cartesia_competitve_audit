const SERVER      = 'http://localhost:3000';
const MAX_HEIGHT  = 8000;

let capturing = false;

chrome.action.onClicked.addListener(async (tab) => {
  if (capturing) return;
  capturing = true;
  await capture(tab);
  capturing = false;
});

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function cdp(tabId, method, params = {}) {
  return chrome.debugger.sendCommand({ tabId }, method, params);
}

async function captureFullPage(tabId, width, mobile) {
  // Initial viewport set — triggers layout at target width
  await cdp(tabId, 'Emulation.setDeviceMetricsOverride', {
    width, height: 900, deviceScaleFactor: 2, mobile,
  });
  await sleep(500);

  // Measure full page height at this width
  const { result } = await cdp(tabId, 'Runtime.evaluate', {
    expression: 'document.documentElement.scrollHeight',
  });
  const fullHeight = Math.min(result.value || 900, MAX_HEIGHT);

  // Expand viewport to full page height
  await cdp(tabId, 'Emulation.setDeviceMetricsOverride', {
    width, height: fullHeight, deviceScaleFactor: 2, mobile,
  });
  await sleep(300);

  const { data } = await cdp(tabId, 'Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
  });
  return `data:image/png;base64,${data}`;
}

async function capture(tab) {
  const ts = new Date().toISOString();
  try {
    await chrome.debugger.attach({ tabId: tab.id }, '1.3');

    try {
      const desktopDataUrl = await captureFullPage(tab.id, 1440, false);
      const mobileDataUrl  = await captureFullPage(tab.id, 390,  true);

      const [desktopResult] = await Promise.all([
        sendCapture(tab, desktopDataUrl, 'desktop', ts),
        sendCapture(tab, mobileDataUrl,  'mobile',  ts),
      ]);

      showToast(tab.id, 'success', `✓ Saved — ${desktopResult?.company || 'unknown'} (desktop + mobile)`);
    } finally {
      await cdp(tab.id, 'Emulation.clearDeviceMetricsOverride', {});
      await chrome.debugger.detach({ tabId: tab.id });
    }
  } catch (err) {
    showToast(tab.id, 'error', `✗ ${err.message}`);
  }
}

async function sendCapture(tab, dataUrl, viewport, timestamp) {
  const response = await fetch(`${SERVER}/api/capture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl, url: tab.url, title: tab.title, timestamp, viewport }),
  });
  if (!response.ok) throw new Error(`Server error ${response.status} (${viewport})`);
  return response.json();
}

function showToast(tabId, type, message) {
  const bg    = type === 'success' ? '#22c55e' : '#ef4444';
  const style = `
    position:fixed; bottom:24px; right:24px; z-index:2147483647;
    background:${bg}; color:#fff; font:600 14px/1 system-ui,sans-serif;
    padding:12px 18px; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,.25);
    animation:_aa_slide .2s ease;
  `;
  const css = `@keyframes _aa_slide{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}`;
  chrome.scripting.executeScript({
    target: { tabId },
    func: (msg, s, c) => {
      document.getElementById('_audit_autopilot_toast')?.remove();
      const style = document.createElement('style');
      style.textContent = c;
      document.head.appendChild(style);
      const el = document.createElement('div');
      el.id = '_audit_autopilot_toast';
      el.setAttribute('style', s);
      el.textContent = msg;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 2500);
    },
    args: [message, style, css],
  });
}
