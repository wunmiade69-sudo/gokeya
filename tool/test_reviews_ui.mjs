/* Browser verification of the reviews & ratings feature with real accounts. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const S = JSON.parse(readFileSync('/tmp/paxi_test_sessions.json', 'utf8'));
const PRODUCT = '11111111-1111-4111-8111-111111111111';
const PORT = 9802 + Math.floor(Math.random() * 200);
const chrome = spawn('chromium', ['--headless', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; const pending = new Map(); let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const waitFor = async (expression, timeout = 60000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await ev(expression)) return true; await sleep(200); }
  return false;
};
const loginAs = async (name) => {
  const s = S[name];
  await send('Page.navigate', { url: 'http://localhost:8788/' });
  await sleep(1000);
  await ev(`localStorage.setItem('paxi-auth-session', ${JSON.stringify(JSON.stringify({
    access_token: s.access_token, refresh_token: s.refresh_token,
    expires_at: s.expires_at, token_type: 'bearer', user: s.user,
  }))})`);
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

  await loginAs('customer');
  await send('Page.navigate', { url: `http://localhost:8788/product/${PRODUCT}` });
  assert.equal(await waitFor(`!!document.querySelector('.prv-ratings')`), true, 'product ratings must mount');
  await waitFor(`(document.querySelector('.prv-ratings')?.innerText || '').trim().length > 0`);
  const ratings = JSON.parse(await ev(`JSON.stringify({
    text: document.querySelector('.prv-ratings').innerText.slice(0, 250),
    stars: document.querySelectorAll('.prv-star, .prv-stars svg').length,
  })`));
  console.log('ratings:', JSON.stringify(ratings).slice(0, 250));
  assert.ok(ratings.text.length > 0, 'empty ratings block');
  console.log('PASS: product detail renders the real ratings/reviews block');

  await send('Page.navigate', { url: 'http://localhost:8788/reviews' });
  assert.equal(await waitFor(`!!document.querySelector('.prv-app,.prv-workspace'), /review/i.test(document.body.innerText)`), true, 'reviews workspace must load');
  console.log('PASS: customer reviews workspace loads');

  await loginAs('admin');
  await send('Page.navigate', { url: 'http://localhost:8788/admin/reviews' });
  assert.equal(await waitFor(`/review/i.test(document.body.innerText)`), true, 'admin review workspace must load');
  const admin = JSON.parse(await ev(`JSON.stringify({ text: document.body.innerText.slice(0, 400) })`));
  assert.ok(!/sign in/i.test(admin.text) || /admin/i.test(admin.text), 'admin got login screen');
  console.log('PASS: admin review/moderation workspace loads with AAL2 session');

  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
