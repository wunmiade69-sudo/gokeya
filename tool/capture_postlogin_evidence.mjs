/* Capture REAL browser screenshots and DOM evidence of post-login pages.
 * Writes PNG files to docs/gokeya/evidence/ and prints a JSON summary. */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const S = JSON.parse(readFileSync('/tmp/paxi_test_sessions.json', 'utf8'));
const OUT = 'docs/gokeya/evidence/';
const PORT = 9920 + Math.floor(Math.random() * 60);
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; const pending = new Map(); let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const waitFor = async (expression, timeout = 25000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await ev(expression)) return true; await sleep(200); }
  return false;
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(OUT + name, Buffer.from(r.result.data, 'base64'));
};

async function main() {
  let targets;
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    try { targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()); break; } catch (_) {}
  }
  if (!targets) throw new Error('Chromium did not start');
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await send('Page.enable'); await send('Runtime.enable');

  const results = [];
  for (const [role, route, viewport] of [
    ['customer', '/account', { width: 1440, height: 900, mobile: false, tag: 'desktop' }],
    ['customer', '/account', { width: 390, height: 844, mobile: true, tag: 'mobile' }],
    ['merchant', '/merchant/dashboard', { width: 1440, height: 900, mobile: false, tag: 'desktop' }],
    ['admin', '/admin/dashboard', { width: 1440, height: 900, mobile: false, tag: 'desktop' }],
  ]) {
    await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.mobile });
    const s = S[role];
    await send('Page.navigate', { url: 'http://localhost:8788/' });
    await sleep(1000);
    await ev(`localStorage.setItem('paxi-auth-session', ${JSON.stringify(JSON.stringify({
      access_token: s.access_token, refresh_token: s.refresh_token,
      expires_at: s.expires_at, token_type: 'bearer', user: s.user,
    }))}); true`);
    await send('Page.navigate', { url: `http://localhost:8788${route}` });
    const readyExpr = role === 'customer' ? `!!document.querySelector('.cd-app')`
      : role === 'merchant' ? `document.body.innerText.includes('Merchant dashboard') || document.body.innerText.includes('Verification in progress') || document.body.innerText.includes('No merchant account')`
      : `!!document.querySelector('.adm-nav')`;
    await waitFor(readyExpr);
    await sleep(1200);
    const info = JSON.parse(await ev(`JSON.stringify({
      path: location.pathname,
      title: document.title,
      header: (document.querySelector('.site-header')?.innerText || '').slice(0, 400),
      footer: (document.querySelector('.site-footer')?.innerText || '').slice(0, 400),
      headerLinks: [...document.querySelectorAll('.site-header a')].map(a => ({text:a.textContent.trim(), href:a.getAttribute('href')})),
      footerLinks: [...document.querySelectorAll('.site-footer a')].map(a => ({text:a.textContent.trim(), href:a.getAttribute('href')})),
      signInVisible: /sign in|create account/i.test(document.querySelector('.site-header')?.innerText || ''),
      bodyStart: (document.body.innerText || '').slice(0, 500),
    })`));
    const file = `postlogin-${role}-${viewport.tag}.png`;
    await shot(file);
    results.push({ role, route, viewport: `${viewport.width}x${viewport.height}`, screenshot: file, ...info });
  }
  writeFileSync(OUT + 'postlogin-summary.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.map((r) => ({
    role: r.role, path: r.path, title: r.title,
    headerLinks: r.headerLinks.map((l) => l.text).filter(Boolean),
    footerLinks: r.footerLinks.map((l) => l.text).filter(Boolean),
    signInVisible: r.signInVisible,
  })), null, 2));
  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
