/* Headless interaction test: hamburger menu opens and closes. */
import { spawn } from 'node:child_process';

const PORT = 9333;
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--window-size=390,844',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  // Chromium can take a few seconds to expose the debugging endpoint here.
  let targets = null;
  for (let attempt = 0; attempt < 30 && !targets; attempt += 1) {
    await sleep(500);
    try { targets = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()); } catch (_) { /* retry */ }
  }
  if (!targets) throw new Error('Chromium did not expose its debugging endpoint.');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.method === 'Runtime.exceptionThrown') console.log('JS EXCEPTION:', JSON.stringify(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text));
    if (msg.method === 'Log.entryAdded') console.log('LOG:', msg.params.entry.level, msg.params.entry.text, msg.params.entry.url||'');
    if (msg.method === 'Runtime.consoleAPICalled') console.log('CONSOLE:', msg.params.args?.map(a=>a.value||a.description).join(' '));
    if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise(resolve => {
    const n = ++id; pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.navigate', { url: 'http://localhost:8788/' });
  // The app loads a 51-file module graph. On this saturated device the start-up
  // time varies between 3 and 8 seconds and can exceed the window under load,
  // so wait patiently for the app to finish booting before interacting.
  for (let i = 0; i < 240; i++) {
    if (await evaluate(`document.querySelector('#year')?.textContent === String(new Date().getFullYear())`)) break;
    await sleep(250);
  }

  const before = await evaluate(`JSON.stringify({button: !!document.querySelector('#mobile-menu-open'), hidden: document.querySelector('#mobile-menu')?.hidden, display: getComputedStyle(document.querySelector('#mobile-menu')).display})`);
  console.log('BEFORE:', before);

  await evaluate(`document.querySelector('#mobile-menu-open')?.click()`);
  await sleep(300);
  const after = await evaluate(`JSON.stringify({hidden: document.querySelector('#mobile-menu')?.hidden, display: getComputedStyle(document.querySelector('#mobile-menu')).display, links: document.querySelectorAll('#mobile-menu a').length})`);
  console.log('AFTER CLICK:', after);

  await evaluate(`document.querySelector('#mobile-menu-open')?.click()`);
  await sleep(300);
  const closed = await evaluate(`JSON.stringify({hidden: document.querySelector('#mobile-menu')?.hidden})`);
  console.log('AFTER SECOND CLICK:', closed);

  console.log('APP STATE:', await evaluate(`JSON.stringify({year:document.querySelector('#year')?.textContent, cards:document.querySelectorAll('.product-card').length, cart:document.querySelector('#cart-count')?.textContent, toast:!!document.querySelector('#toast')})`));
  const ok = JSON.parse(before).button && JSON.parse(after).hidden === false && JSON.parse(after).display !== 'none' && JSON.parse(closed).hidden === true;
  console.log(ok ? 'PASS: hamburger menu toggles' : 'FAIL: hamburger menu did not toggle');
  ws.close(); chrome.kill();
  process.exit(ok ? 0 : 1);
}
main().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
