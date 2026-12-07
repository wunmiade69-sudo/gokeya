/* Browser verification that each of the three real test accounts reaches its
 * own dashboard and can navigate the primary controls. Sessions are injected
 * from /tmp/paxi_test_sessions.json (real Supabase tokens, admin is aal2). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const SESSIONS = JSON.parse(readFileSync('/tmp/paxi_test_sessions.json', 'utf8'));
const PORT = 9575;
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,1000', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
const pending = new Map();
let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const waitFor = async (expression, timeout = 25000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await ev(expression)) return true;
    await sleep(200);
  }
  return false;
};
const loginAs = async (name) => {
  const s = SESSIONS[name];
  await send('Page.navigate', { url: 'http://localhost:8788/' });
  await sleep(1200);
  await ev(`localStorage.setItem('paxi-auth-session', ${JSON.stringify(JSON.stringify({
    access_token: s.access_token, refresh_token: s.refresh_token,
    expires_at: s.expires_at, token_type: 'bearer', user: s.user,
  }))})`);
};

async function main() {
  await sleep(5000);
  const targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json());
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await send('Page.enable'); await send('Runtime.enable');

  // ---------------- customer ----------------
  await loginAs('customer');
  await send('Page.navigate', { url: 'http://localhost:8788/account' });
  assert.equal(await waitFor(`!!document.querySelector('.cd-app,.account-wrap')`), true, 'customer dashboard must load');
  const customer = JSON.parse(await ev(`JSON.stringify({
    title: document.title,
    nav: document.querySelectorAll('[data-section]').length,
    orders: document.body.innerText.includes('My orders'),
    text: document.body.innerText.slice(0, 400),
  })`));
  assert.match(customer.title, /account/i);
  assert.ok(customer.nav >= 5, 'customer navigation missing');
  assert.equal(customer.orders, true);
  console.log('PASS: customer account dashboard loads with real session and navigation');
  // Navigate to the orders section.
  await ev(`document.querySelector('[data-section="orders"]')?.click()`);
  await sleep(1200);
  assert.ok((await ev(`document.body.innerText.includes('PAXI-TEST-AUDIT')`)), 'test order not shown');
  console.log('PASS: customer can open My orders and sees real order records');

  // ---------------- merchant ----------------
  await loginAs('merchant');
  await send('Page.navigate', { url: 'http://localhost:8788/merchant/login' });
  assert.equal(await waitFor(`!!document.querySelector('#pl-email')`), true, 'merchant portal form must load');
  console.log('PASS: merchant portal login screen loads');
  await send('Page.navigate', { url: 'http://localhost:8788/merchant/dashboard' });
  assert.equal(await waitFor(`document.body.innerText.includes('PAXI Test Store')`), true, 'merchant handoff must verify ownership');
  const merchant = JSON.parse(await ev(`JSON.stringify({
    text: document.body.innerText.slice(0, 500),
    hasReviewLink: !!document.querySelector('a[href="/merchant/products/review"]'),
    blocked: document.body.innerText.includes('Verification in progress'),
  })`));
  assert.equal(merchant.blocked, false, 'approved merchant was blocked');
  assert.equal(merchant.hasReviewLink, true);
  console.log('PASS: approved merchant reaches workspace handoff with product-review link');

  // ---------------- admin ----------------
  await loginAs('admin');
  await send('Page.navigate', { url: 'http://localhost:8788/admin/dashboard' });
  assert.equal(await waitFor(`!!document.querySelector('.adm-nav')`), true, 'admin control centre must load');
  const admin = JSON.parse(await ev(`JSON.stringify({
    nav: document.querySelectorAll('.adm-nav button').length,
    text: document.body.innerText.slice(0, 500),
  })`));
  assert.ok(admin.nav >= 14, `admin navigation incomplete (${admin.nav})`);
  assert.ok(admin.text.includes('Overview') && admin.text.includes('Product approvals'), 'admin sections missing');
  console.log(`PASS: admin control centre loads with ${admin.nav} protected sections`);
  // Product approvals is a secondary route; verify it renders for the staff account.
  await send('Page.navigate', { url: 'http://localhost:8788/admin/products/review' });
  assert.equal(await waitFor(`!!document.querySelector('.pr-app,.pr-table'), /product/i.test(document.body.innerText)`), true, 'product review must load');
  console.log('PASS: admin product-review workspace loads for staff account');

  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
