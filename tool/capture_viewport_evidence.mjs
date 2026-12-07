/* Capture REAL screenshots at desktop/tablet/mobile viewports for evidence. */
import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const OUT = 'docs/gokeya/evidence/';
const PORT = 9950 + Math.floor(Math.random() * 60);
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

  const places = [
    { name: 'home-desktop', url: '/', w: 1440, h: 900, mobile: false },
    { name: 'home-tablet', url: '/', w: 768, h: 1024, mobile: true },
    { name: 'home-mobile', url: '/', w: 390, h: 844, mobile: true },
    { name: 'product-desktop', url: '/product/11111111-1111-4111-8111-111111111111', w: 1440, h: 900, mobile: false },
    { name: 'login-mobile', url: '/login', w: 390, h: 844, mobile: true },
  ];
  for (const p of places) {
    await send('Emulation.setDeviceMetricsOverride', { width: p.w, height: p.h, deviceScaleFactor: 1, mobile: p.mobile });
    await send('Page.navigate', { url: `http://localhost:8788${p.url}` });
    await sleep(2500);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(OUT + p.name + '.png', Buffer.from(r.result.data, 'base64'));
    const title = await ev('document.title');
    console.log(`${p.name}: ${p.w}x${p.h} | ${title}`);
  }
  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
