#!/usr/bin/env node
// Customer money-display integration with the actual SPA. Every remote request
// is intercepted; sessions, prices and receipts are synthetic. No real payment,
// order, account or discount is created. Run through the shared browser runner.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';

assert.equal(process.env.GOKEYA_HUMAN_TEST_LOCKED, '1', 'Run inside the acquired shared browser lock');
const SITE = 'http://127.0.0.1:8788';
const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-commission-browser',
  `commission-attempt${process.env.GOKEYA_TEST_ATTEMPT || '1'}`);
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9746);
const ID = 'eeeeeeee-1111-4111-8111-111111111111';
const STORE = 'eeeeeeee-2222-4222-8222-222222222222';
const PRODUCT = 'eeeeeeee-3333-4333-8333-333333333333';
const ORDER = 'eeeeeeee-4444-4444-8444-444444444444';
const REF = 'SYNTHETICORDER01';
const session = { access_token: `synthetic.${Buffer.from(JSON.stringify({ sub: ID, role: 'authenticated', aal: 'aal1' })).toString('base64url')}.invalid`,
  refresh_token: 'synthetic-not-a-token', expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: ID, email: 'shopper@example.invalid', user_metadata: { full_name: 'Synthetic Shopper' } } };
const shell = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const results = [], requests = [], safetyErrors = [], exceptions = [], screenshots = [];
let chrome, ws, profile, sequence = 0, quantity = 1, discount = 0;
const pending = new Map();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 45000);
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function wait(expression) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) { if (await ev(expression)) return; await pause(100); }
  throw new Error(`Not ready: ${expression}; ${await ev('document.querySelector("#app")?.innerText.slice(0,600)')}`);
}
function check(label, actual, expected = true) {
  const ok = actual === expected;
  results.push({ label, ok, actual, expected });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  assert.equal(actual, expected, label);
}
async function reply(requestId, data, status = 200, contentType = 'application/json') {
  await send('Fetch.fulfillRequest', { requestId, responseCode: status,
    responseHeaders: [{ name: 'Content-Type', value: contentType }, { name: 'Cache-Control', value: 'no-store' },
      { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }],
    body: Buffer.from(contentType === 'application/json' ? JSON.stringify(data) : data).toString('base64') });
}
function order() {
  const subtotal = 1000000 * quantity, delivery = 100000, total = subtotal - discount + delivery;
  const store = { merchant_id: STORE, order_merchant_id: STORE, store_name: 'Synthetic QA Store',
    subtotal_kobo: subtotal, discount_kobo: discount, commission_kobo: Math.round((subtotal - discount) / 20),
    delivery_fee_kobo: delivery, total_kobo: total, merchant_net_kobo: subtotal - discount - Math.round((subtotal - discount) / 20) + delivery,
    status: 'paid' };
  return { ...store, order_id: ORDER, public_reference: REF, customer_user_id: ID, customer_name: 'Synthetic Shopper',
    customer_email: 'shopper@example.invalid', created_at: '2026-12-05T12:00:00Z', currency: 'NGN', fulfilment_method: 'delivery',
    coupon_discount_kobo: discount, referral_discount_kobo: 0, paxi_fee_kobo: store.commission_kobo,
    payment_state: 'successful', receipt_available: true, receipt_number: 'SYNTHETIC-RECEIPT',
    payment: { status: 'successful', reconciliation_status: 'verified', provider: 'synthetic', amount_kobo: total,
      receipt_number: 'SYNTHETIC-RECEIPT', paid_at: '2026-12-05T12:00:00Z' },
    merchants: [store], refunds: [], items: [{ product_name: 'Synthetic ₦10,000 product', quantity,
      line_total_kobo: subtotal, unit_price_kobo: 1000000, order_merchant_id: STORE }] };
}
async function intercept({ requestId, request, resourceType }) {
  const url = new URL(request.url), method = request.method;
  if (url.origin === SITE) {
    if (method !== 'GET' && method !== 'HEAD') throw new Error('Unexpected local write');
    if (resourceType === 'Document') return reply(requestId, shell, 200, 'text/html');
    if (url.pathname === '/api/config') return reply(requestId, { supabaseUrl: BACKEND, supabaseAnonKey: 'synthetic-not-a-key', siteUrl: SITE });
    return send('Fetch.continueRequest', { requestId });
  }
  if (url.origin !== BACKEND) return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
  if (method === 'OPTIONS') return reply(requestId, {});
  const rpc = url.pathname.startsWith('/rest/v1/rpc/') ? url.pathname.split('/').at(-1) : '';
  requests.push({ method, path: url.pathname, ...(rpc ? { rpc } : {}) });
  if (method === 'GET') {
    const rows = { user_profiles: [{ user_id: ID, full_name: 'Synthetic Shopper', display_name: 'Synthetic Shopper',
      username: 'synthetic_shopper', account_status: 'active' }], orders: [order()], order_merchants: order().merchants,
      merchants: [{ merchant_id: STORE, display_name: 'Synthetic QA Store' }], customer_addresses: [], merchant_coupons: [], coupon_redemptions: [] };
    const table = url.pathname.split('/').at(-1);
    if (!(table in rows)) throw new Error(`Unexpected remote read ${url.pathname}`);
    return reply(requestId, rows[table]);
  }
  if (method === 'POST' && rpc) {
    if (rpc === 'is_staff') return reply(requestId, false);
    if (rpc === 'get_public_storefront') return reply(requestId, { merchant_id: STORE, store_slug: 'synthetic-commission-store',
      display_name: 'Synthetic QA Store', delivery_enabled: true, pickup_enabled: true, default_delivery_fee_kobo: 100000,
      products: [{ product_id: PRODUCT, name: 'Synthetic ₦10,000 product', price_kobo: 1000000, stock_status: 'in_stock' }] });
    if (rpc === 'get_financial_rules') return reply(requestId, { commission: { commission_bps: 500 }, currency: { default: 'NGN', supported: ['NGN'] } });
    if (rpc === 'get_available_payment_methods') return reply(requestId, { providers: [], country_code: 'NG', currency: 'NGN' });
    if (rpc === 'get_order_receipt' || rpc === 'get_public_order_receipt' || rpc === 'get_order_payment_status') return reply(requestId, order());
    if (rpc === 'validate_coupon') {
      const body = JSON.parse(request.postData || '{}');
      assert.equal(body.p_code, 'EXPLICIT1000');
      return reply(requestId, { valid: true, code: 'EXPLICIT1000', name: 'Explicit test voucher', discount_applied_kobo: 100000 });
    }
  }
  throw new Error(`Unexpected remote request blocked: ${method} ${url.pathname}`);
}
async function go(route, expression) { await send('Page.navigate', { url: SITE + route }); await wait(expression); }
async function snapshot(name) {
  const { cssContentSize } = await send('Page.getLayoutMetrics');
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height, scale: 1 } });
  const file = path.join(OUT, `${name}.png`); writeFileSync(file, Buffer.from(shot.data, 'base64')); screenshots.push(file);
}
async function customerOnly(label) {
  const state = await ev(`({text:document.querySelector('#app').innerText,
    width:innerWidth,scrollWidth:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)})`);
  check(`${label}: no merchant commission, net proceeds or automatic 5% discount`, !/commission|net proceeds|5%/i.test(state.text));
  check(`${label}: no horizontal overflow`, state.scrollWidth <= state.width + 1);
}

mkdirSync(OUT, { recursive: true });
const startedAt = new Date().toISOString();
try {
  profile = mkdtempSync('/tmp/opencode/gokeya-commission-chromium-');
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disk-cache-size=1048576',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  for (let attempt = 0; attempt < 100; attempt++) {
    const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => []);
    const target = targets.find((item) => item.type === 'page');
    if (target) { ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; }); break; }
    if (chrome.exitCode !== null) throw new Error(`Chromium exited (${chrome.exitCode})`);
    await pause(250);
  }
  assert.ok(ws, 'Chromium did not start');
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (pending.has(message.id)) {
      const item = pending.get(message.id); pending.delete(message.id); clearTimeout(item.timer);
      if (message.error) item.reject(new Error(JSON.stringify(message.error))); else item.resolve(message.result);
    } else if (message.method === 'Fetch.requestPaused') {
      intercept(message.params).catch((error) => { safetyErrors.push(error.message);
        send('Fetch.failRequest', { requestId: message.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {}); });
    } else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text);
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.setItem('paxi-auth-session', ${JSON.stringify(JSON.stringify(session))});
    localStorage.setItem('paxi-commerce-cart', JSON.stringify({merchantId:${JSON.stringify(STORE)},storeSlug:'synthetic-commission-store',items:[{productId:${JSON.stringify(PRODUCT)},quantity:1}]}));
    localStorage.setItem('paxi-marketing-consent','no');
    sessionStorage.setItem('paxi-last-order',JSON.stringify({reference:${JSON.stringify(REF)},phone:'+2340000000000'}));` });
  for (const width of [1366, 768, 390]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width === 390 });
    quantity = 1; discount = 0;
    await go('/checkout', `!!document.querySelector('#checkout-form') && document.querySelector('#checkout-total').textContent.includes('11,000')`);
    await wait(`document.querySelector('#voucher-offers')?.getAttribute('data-offers-loaded') === 'true'`);
    check(`checkout ${width}: ₦10,000 product + ₦1,000 delivery`, await ev(`document.querySelector('#checkout-total').textContent.includes('11,000')`));
    await customerOnly(`checkout ${width}`);
    await ev(`document.querySelector('input[name="fulfilment"][value="pickup"]').click()`);
    check(`checkout ${width}: pickup is ₦10,000, not ₦9,500 or ₦10,500`, await ev(`document.querySelector('#checkout-total').textContent.includes('10,000')`));
    if (width === 390) await snapshot('checkout-mobile');
    await ev(`document.querySelector('#voucher-code').value='EXPLICIT1000';document.querySelector('#voucher-apply').click()`);
    await wait(`!!document.querySelector('#voucher-remove') && document.querySelector('#checkout-total').textContent.includes('9,000')`);
    check(`checkout ${width}: explicit voucher alone reduces pickup to ₦9,000`, true);
    await ev(`document.querySelector('#voucher-remove').click()`);
    check(`checkout ${width}: removing voucher restores ₦10,000`, await ev(`document.querySelector('#checkout-total').textContent.includes('10,000')`));
    quantity = 3;
    await go(`/payment-status?ref=${REF}`, `!!document.querySelector('.pay-status[data-state="successful"]')`);
    check(`status ${width}: three units plus delivery charge ₦31,000`, await ev(`document.querySelector('#app').innerText.includes('31,000')`));
    await customerOnly(`status ${width}`);
    if (width === 1366) await snapshot('payment-status-desktop');
    await go(`/receipt/${REF}`, `!!document.querySelector('#pay-receipt')`);
    check(`receipt ${width}: three units plus delivery charge ₦31,000`, await ev(`document.querySelector('#pay-receipt').innerText.includes('31,000')`));
    await customerOnly(`receipt ${width}`);
    if (width === 390) await snapshot('receipt-mobile');
  }
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await customerOnly('printed receipt'); await snapshot('receipt-print');
  check('all remote reads were synthetic and no financial write was allowed', safetyErrors.length, 0);
  check('no uncaught browser exception', exceptions.length, 0);
} catch (error) {
  results.push({ label: 'Browser audit completed', ok: false, error: error.stack || String(error) });
  console.error(error.stack || error); process.exitCode = 1;
} finally {
  const exit = chrome && chrome.exitCode === null ? new Promise((resolve) => chrome.once('exit', resolve)) : Promise.resolve();
  if (ws) ws.close();
  // Stop only this suite's detached group. Child processes must not keep
  // writing Default/ after the parent exits and profile cleanup begins.
  if (chrome?.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
  await exit;
  for (const { timer, reject } of pending.values()) { clearTimeout(timer); reject(new Error('Browser closed')); }
  pending.clear();
  if (profile) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
    catch (error) { results.push({ label: 'Owned browser profile cleanup', ok: false, error: error.message }); process.exitCode = 1; }
  }
  writeFileSync(path.join(OUT, 'commission-browser-report.json'), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(),
    scope: 'Synthetic browser display contract only; not payment-provider or live-financial integration', results, requests, safetyErrors, exceptions, screenshots }, null, 2) + '\n');
  console.log(`Commission browser: ${results.filter((r) => r.ok).length}/${results.length} passed; all remote traffic mocked.`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}
