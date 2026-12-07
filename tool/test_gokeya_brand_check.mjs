/* Verify no old brand appears as ordinary visible copy on key GOKEYA routes.
 * Technical PAXI- order references and storage keys are intentionally allowed. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 9910 + Math.floor(Math.random() * 60);
const chrome = spawn('chromium', ['--headless', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; const pending = new Map(); let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;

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

  const routes = [
    '/', '/login', '/register', '/support', '/privacy', '/terms',
    '/shipping-returns', '/merchant/login', '/admin/login', '/order-track', '/checkout',
  ];
  let checked = 0;
  for (const route of routes) {
    await send('Page.navigate', { url: `http://localhost:8788${route}` });
    await sleep(1800);
    const info = JSON.parse(await ev(`JSON.stringify({
      title: document.title,
      text: (document.body?.innerText || '').slice(0, 2000),
      logo: document.querySelector('.brand img, .auth-brand img')?.getAttribute('src') || '',
    })`));
    const visibleOld = /(^|\s)Paxi(\s|$|,|\.)|(^|\s)PAXI(\s|$|,|\.)/i.test(info.text.replace(/PAXI-[A-Za-z0-9-]+/g, ''));
    assert.equal(visibleOld, false, `old brand visible on ${route}: ${info.text.slice(0, 200)}`);
    assert.doesNotMatch(info.title, /paxi/i, `old brand in title on ${route}: ${info.title}`);
    if (info.logo) assert.match(info.logo, /gokeya/, `old logo on ${route}: ${info.logo}`);
    checked += 1;
  }
  console.log(`PASS: ${checked} routes show GOKEYA branding only (technical PAXI- refs excluded)`);
  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
