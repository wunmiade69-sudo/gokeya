#!/usr/bin/env node
/* Synthetic storefront interaction/visual tests. Every non-local request is
 * intercepted. No real Auth, profile, email, payment or database writes occur.
 * Run through run_test_suite.sh under the shared exclusive browser lock. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

assert.equal(process.env.GOKEYA_HUMAN_TEST_LOCKED, '1', 'Acquire the shared browser lock first');
const SITE = 'http://127.0.0.1:8788', BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-storefront-ui', `storefront-ui-attempt${process.env.GOKEYA_TEST_ATTEMPT || '1'}`);
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9775);
const USER = 'eeeeeeee-1111-4111-8111-111111111111', STORE = 'eeeeeeee-4444-4444-8444-444444444444';
const products = Array.from({ length: 25 }, (_, i) => ({
  product_id: `eeeeeeee-2222-4222-8222-${String(i + 1).padStart(12, '0')}`,
  merchant_id: STORE, store_slug: 'synthetic-ui-store', store_name: 'Synthetic QA store',
  name: i === 0 ? 'Synthetic woven tote' : i === 1 ? 'Synthetic extra-long product name for wrapping and smaller screens' : `Synthetic product ${i + 1}`,
  price_kobo: i === 0 ? 1000000 : (i + 1) * 100000, sale_price_kobo: null,
  category: i % 2 ? 'electronics' : 'fashion', stock_status: 'in_stock', description: 'Synthetic test fixture, not a live listing.', image_url: null,
}));
const files = ['web/app.js', 'web/auth.js', 'web/auth-security.js', 'web/help-page.js', 'web/functions/help.js', 'web/cart-validation.js', 'web/passkey-client.js', 'web/styles.css', 'web/index.html', 'web/functions/_shared/ssr.js', 'web/product-discovery.js', 'web/product-discovery.css', 'web/customer-dashboard.js', 'web/customer-dashboard.css', 'web/portal-pages.js', 'tool/test_storefront_ui_browser.mjs', 'tool/run_test_suite.sh'];
const hashes = () => Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]));
const before = hashes(), checks = [], screenshots = [], exceptions = [], safetyErrors = [], localFailures = [], catalogRequests = [], writes = [];
let chrome, ws, profileDirectory, sequence = 0, catalogFail = false, bagFail = false, bagInvalidPrice = false, authFail = false, supportFail = true, holdSearch = '', heldCatalog = null, holdBag = false, heldBag = null;
const pending = new Map();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function check(label, okay, detail) {
  checks.push({ label, okay: Boolean(okay), ...(detail === undefined ? {} : { detail }) });
  console.log(`${okay ? 'PASS' : 'FAIL'} ${label}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP ${method} timed out`)); }, 45000);
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function ready(expression, label) {
  const end = Date.now() + 30000;
  while (Date.now() < end) { if (await ev(expression).catch(() => false)) { check(label, true); return; } await pause(100); }
  throw new Error(`${label} not ready`);
}
async function go(route) { await send('Page.navigate', { url: SITE + route }); }
async function click(selector) { assert.equal(await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n||n.disabled)return false;n.click();return true})()`), true, selector); }
async function key(key, code, value) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: value, ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: value });
}
async function reply(requestId, body, status = 200) {
  await send('Fetch.fulfillRequest', { requestId, responseCode: status,
    responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }, { name: 'Access-Control-Allow-Origin', value: SITE }, { name: 'Access-Control-Allow-Headers', value: 'Content-Type, apikey, Authorization, Accept, Prefer' }, { name: 'Access-Control-Allow-Methods', value: 'GET, HEAD, POST, PUT, PATCH, OPTIONS' }],
    body: Buffer.from(JSON.stringify(body)).toString('base64') });
}
const profile = () => ({ user_id: USER, full_name: 'Synthetic UI QA', display_name: 'UI QA', username: 'ui_qa', account_status: 'active', created_at: '2026-01-01T00:00:00Z' });
const storefront = () => ({ merchant_id: STORE, store_name: 'Synthetic QA store', store_slug: 'synthetic-ui-store', products: bagInvalidPrice ? products.map((product, index) => index === 0 ? { ...product, price_kobo: null } : product) : products });
function catalog(params) {
  let rows = products.filter(p => (!params.p_search || p.name.toLowerCase().includes(params.p_search.toLowerCase()))
    && (!params.p_category || p.category === params.p_category)
    && (params.p_min_price_kobo == null || p.price_kobo >= params.p_min_price_kobo)
    && (params.p_max_price_kobo == null || p.price_kobo <= params.p_max_price_kobo)
    && !params.p_on_sale && params.p_min_rating == null);
  if (params.p_sort === 'price_asc') rows = rows.toSorted((a, b) => a.price_kobo - b.price_kobo);
  if (params.p_sort === 'price_desc') rows = rows.toSorted((a, b) => b.price_kobo - a.price_kobo);
  return { items: rows.slice(params.p_offset || 0, (params.p_offset || 0) + (params.p_limit || 24)), total: rows.length,
    facets: { categories: ['fashion', 'electronics'].map(value => ({ value, count: products.filter(p => p.category === value).length })), ratings: [], price: { min_kobo: 200000, max_kobo: 2500000 }, on_sale_count: 0 } };
}
async function intercept({ requestId, request }) {
  const url = new URL(request.url), method = request.method;
  if (url.origin === SITE) {
    if (!['GET', 'HEAD'].includes(method)) { safetyErrors.push({ localWrite: url.pathname, method }); return reply(requestId, {}, 403); }
    if (url.pathname.endsWith('/api/config')) return reply(requestId, { supabaseUrl: BACKEND, supabaseAnonKey: 'synthetic-public-key', siteUrl: SITE, merchantDashboardUrl: `${SITE}/merchant/workspace` });
    return send('Fetch.continueRequest', { requestId });
  }
  if (url.origin !== BACKEND) return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
  if (method === 'OPTIONS') return reply(requestId, {});
  if (method === 'GET') {
    if (url.pathname === '/rest/v1/user_profiles') return reply(requestId, [profile()]);
    return reply(requestId, []);
  }
  const params = request.postData ? JSON.parse(request.postData) : {};
  const rpc = url.pathname.split('/').at(-1);
  if (method === 'POST' && rpc === 'search_public_catalog') {
    catalogRequests.push(params);
    if (holdSearch && params.p_search === holdSearch) { heldCatalog = { requestId, params }; return; }
    return reply(requestId, catalogFail ? { message: 'Synthetic catalog interruption' } : catalog(params), catalogFail ? 503 : 200);
  }
  if (method === 'POST' && rpc === 'get_public_storefront') {
    if (holdBag) { heldBag = requestId; return; }
    return reply(requestId, bagFail ? { message: 'Synthetic bag interruption' } : storefront(), bagFail ? 503 : 200);
  }
  if (method === 'POST' && ['get_customer_wishlist', 'get_public_markets', 'list_public_markets'].includes(rpc)) return reply(requestId, []);
  if (method === 'POST' && ['get_financial_rules', 'get_payment_options'].includes(rpc)) return reply(requestId, {});
  if (method === 'POST' && rpc === 'is_staff') return reply(requestId, false);
  if (method === 'POST' && url.pathname === '/rest/v1/support_tickets') {
    writes.push({ kind: 'support', keys: Object.keys(params), category: params.category, reference: params.order_reference, userId: params.user_id });
    return reply(requestId, supportFail ? { message: 'Synthetic support interruption' } : [], supportFail ? 503 : 201);
  }
  if (method === 'PATCH' && url.pathname === '/rest/v1/user_profiles') { writes.push({ kind: 'profile', keys: Object.keys(params) }); return reply(requestId, [{ ...profile(), ...params }]); }
  if (method === 'PUT' && url.pathname === '/auth/v1/user') {
    writes.push({ kind: params.password ? 'password' : 'email', keys: Object.keys(params) });
    return reply(requestId, authFail ? { msg: 'Synthetic account update refused' } : { id: USER, email: 'ui-qa@example.invalid', ...(params.email ? { new_email: params.email } : {}), user_metadata: {} }, authFail ? 400 : 200);
  }
  safetyErrors.push({ blocked: url.pathname, method }); return reply(requestId, { message: 'Unrecognised synthetic request blocked' }, 403);
}
async function layout(label, width = 390, height = 844) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const metrics = await ev(`(()=>{const selectors='#discover button,#discover input,#discover select,.product-card button,.site-header button,.header-search-open,.mobile-bottom-nav a,.mobile-bottom-nav button,.cd-settings-page button,.cd-settings-page input,.cd-settings-page summary,.help-topic summary,.help-actions .button,.help-shortcuts a,#cart-dialog button,#cart-checkout';const nodes=[...document.querySelectorAll(selectors)].filter(n=>n.checkVisibility());return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,short:nodes.filter(n=>{const r=(n.type==='checkbox'?n.closest('label'):n).getBoundingClientRect();return r.height<43.5||r.width<43.5}).map(n=>({label:n.getAttribute('aria-label')||n.textContent.trim().slice(0,45),w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height})),bag:document.querySelector('#cart-dialog')?.open?(()=>{const r=document.querySelector('.cart-footer').getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight}})():null}})()`);
  check(`${label}: no horizontal overflow`, metrics.scrollWidth <= metrics.width + 1, metrics);
  check(`${label}: scoped 44px action targets`, metrics.short.length === 0, metrics.short);
  if (metrics.bag) check(`${label}: checkout footer remains in viewport`, metrics.bag.top >= 0 && metrics.bag.bottom <= metrics.bag.height + 1);
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const filename = path.join(OUT, `${label}.png`); writeFileSync(filename, Buffer.from(image.data, 'base64'), { flag: 'wx' }); screenshots.push(filename);
}
async function search(value) {
  await ev(`(()=>{const n=document.querySelector('#product-search');n.value=${JSON.stringify(value)};n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()`);
}
async function bagReady(label) { await ready(`document.querySelector('#cart-lines')?.getAttribute('aria-busy')==='false'`, label); }

mkdirSync(OUT, { recursive: false });
try {
  profileDirectory = mkdtempSync('/tmp/opencode/gokeya-storefront-ui-browser-');
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDirectory}`, '--window-size=1366,900', 'about:blank'], { stdio: 'ignore', detached: true });
  let target;
  for (let i = 0; i < 100 && !target; i++) { try { target = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json())).find(t => t.type === 'page'); } catch {} if (!target) await pause(200); }
  if (!target) throw new Error('Chromium did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; });
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const p = pending.get(message.id); if (p) { clearTimeout(p.timer); pending.delete(message.id); if (message.error) p.reject(new Error(message.error.message)); else p.resolve(message.result || {}); } }
    else if (message.method === 'Fetch.requestPaused') void intercept(message.params).catch(error => safetyErrors.push({ interceptor: error.message }));
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text);
    else if (message.method === 'Network.responseReceived') { const r = message.params.response; if (new URL(r.url).origin === SITE && r.status >= 400) localFailures.push({ url: r.url, status: r.status }); }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await go('/discover'); await ready(`document.querySelectorAll('#product-grid .product-card').length===24`, 'real discovery module renders synthetic fixture');
  check('public visitor header logo retains the opening website destination', await ev(`document.querySelector('.site-header .brand').getAttribute('href')==='/'`));
  await ev(`localStorage.setItem('paxi-marketing-consent','no');document.querySelector('.consent-banner')?.remove();document.body.classList.remove('has-consent-banner')`);
  await layout('discovery-desktop', 1366, 900); await layout('discovery-tablet', 768, 1024); await layout('discovery-mobile'); await layout('discovery-narrow', 320, 740);
  check('unsupported sale/rating facets stay hidden', await ev(`!document.querySelector('#pdr-sale').checkVisibility()&&!document.querySelector('#pdr-rating').checkVisibility()`));
  check('wishlist controls stay within their own product images', await ev(`[...document.querySelectorAll('.product-card')].every(card=>{const a=card.querySelector('.product-image').getBoundingClientRect(),b=card.querySelector('.wishlist-btn').getBoundingClientRect();return b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom})`));
  check('mobile bag badge belongs to its own button', await ev(`(()=>{const a=document.querySelector('#mobile-cart-open').getBoundingClientRect(),b=document.querySelector('#mobile-cart-count').getBoundingClientRect();return b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom})()`));
  await click('#pdr-filter-toggle'); await click('[data-facet="category"][data-value="fashion"]');
  await ready(`document.querySelectorAll('#product-grid .product-card').length===13`, 'category filters actual fixture rows');
  check('filter state reaches URL and RPC', await ev(`new URL(location.href).searchParams.get('category')==='fashion'`) && catalogRequests.at(-1).p_category === 'fashion');
  await layout('discovery-filters-mobile');
  await ev(`document.querySelector('[data-remove-filter="category"]').focus()`); await click('[data-remove-filter="category"]');
  await ready(`document.querySelectorAll('#product-grid .product-card').length===24`, 'applied category can be removed');
  check('removing final filter returns focus to search', await ev(`document.activeElement.id==='product-search'`));
  await ev(`(()=>{const min=document.querySelector('#pdr-price-min'),max=document.querySelector('#pdr-price-max');min.value='3000';max.value='10000';max.dispatchEvent(new Event('change',{bubbles:true}));const sort=document.querySelector('#catalog-sort');sort.value='price_desc';sort.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await ready(`document.querySelector('#product-grid')?.getAttribute('aria-busy')==='false'&&document.querySelectorAll('[data-remove-filter]').length===2`, 'price chips reflect existing price filters');
  check('price units and sort use existing RPC contract', catalogRequests.at(-1).p_min_price_kobo === 300000 && catalogRequests.at(-1).p_max_price_kobo === 1000000 && catalogRequests.at(-1).p_sort === 'price_desc');
  await go(await ev(`location.pathname+location.search`));
  await ready(`document.querySelector('#pdr-price-min')?.value==='3000'&&document.querySelector('#pdr-price-max')?.value==='10000'&&document.querySelector('#catalog-sort')?.value==='price_desc'`, 'reload restores URL-synchronised filters and sort');
  await click('#pdr-clear'); await ready(`document.querySelectorAll('#product-grid .product-card').length===24`, 'existing clear-filters action restores catalogue');
  await search('missing fixture'); await ready(`!!document.querySelector('[data-discovery-reset]')`, 'empty results offer recovery');
  await click('[data-discovery-reset]'); await ready(`document.querySelectorAll('#product-grid .product-card').length===24`, 'empty-state reset restores products');
  catalogFail = true; await click('#catalog-more'); await ready(`document.querySelector('#catalog-more')?.textContent==='Try loading more again'&&!document.querySelector('#catalog-more').disabled`, 'append failure offers retry');
  check('append failure preserves existing products', await ev(`document.querySelectorAll('#product-grid .product-card').length===24`));
  catalogFail = false; await click('#catalog-more'); await ready(`document.querySelectorAll('#product-grid .product-card').length===25`, 'append retry adds only remaining products');
  check('append offset is preserved', catalogRequests.at(-1).p_offset === 24);
  catalogFail = true; await search('woven'); await ready(`!!document.querySelector('[data-discovery-retry]')`, 'initial-load failure offers retry');
  check('failed search remains applied', await ev(`!!document.querySelector('[data-remove-filter="search"]')&&new URL(location.href).searchParams.get('q')==='woven'`));
  catalogFail = false; await click('[data-discovery-retry]'); await ready(`document.querySelectorAll('#product-grid .product-card').length===1`, 'retry keeps search and restores results');
  holdSearch = 'slow'; await search('slow');
  for (let i = 0; i < 60 && !heldCatalog; i++) await pause(100);
  assert.ok(heldCatalog, 'held request reached interceptor');
  await search('woven'); await ready(`document.querySelector('#product-grid')?.getAttribute('aria-busy')==='false'`, 'newer search completes while older request waits');
  await reply(heldCatalog.requestId, catalog(heldCatalog.params)); heldCatalog = null; holdSearch = '';
  await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  check('stale search cannot replace newer results', await ev(`document.querySelectorAll('#product-grid .product-card').length===1&&document.querySelector('#product-search').value==='woven'`));

  holdBag = true; await click('.add-to-cart');
  await ready(`document.querySelector('#cart-dialog')?.open&&document.querySelector('#cart-lines')?.getAttribute('aria-busy')==='true'`, 'native bag opens with loading state');
  await click('#cart-checkout'); check('checkout is blocked during bag loading', await ev(`location.pathname==='/discover'&&document.querySelector('#cart-dialog').open`));
  for (let i = 0; i < 60 && !heldBag; i++) await pause(100); assert.ok(heldBag);
  holdBag = false; await reply(heldBag, storefront()); heldBag = null; await bagReady('bag products finish loading');
  check('customer subtotal remains exactly ₦10,000 without commission surcharge/discount', await ev(`document.querySelector('#cart-subtotal').textContent.replace(/[^0-9.]/g,'')==='10000.00'`));
  check('bag shows item count, actual unit price and line total', await ev(`/1 item from Synthetic QA store/.test(document.querySelector('#cart-summary').textContent)&&!!document.querySelector('.cart-line-total')&&/each/.test(document.querySelector('.cart-line-info small').textContent)`));
  await layout('bag-mobile'); await layout('bag-narrow', 320, 740); await layout('bag-short', 667, 375); await layout('bag-desktop', 1366, 900);
  await ev(`document.querySelector('[data-qty="1"]').focus()`); await click('[data-qty="1"]'); await bagReady('quantity change finishes');
  check('quantity updates real local state and subtotal', await ev(`JSON.parse(localStorage.getItem('paxi-commerce-cart')).items[0].quantity===2&&document.querySelector('#cart-subtotal').textContent.replace(/[^0-9.]/g,'')==='20000.00'`));
  check('quantity update preserves keyboard focus', await ev(`document.activeElement.dataset.qty==='1'`));
  await key('Escape', 'Escape', 27); check('Escape closes native bag', await ev(`!document.querySelector('#cart-dialog').open`));
  bagFail = true; await click('#open-cart'); await ready(`!!document.querySelector('[data-bag-retry]')`, 'bag error offers retry');
  await click('#cart-checkout'); check('checkout remains blocked after a bag error', await ev(`location.pathname==='/discover'&&document.querySelector('#cart-dialog').open`));
  bagFail = false; await click('[data-bag-retry]'); await bagReady('bag retry restores saved contents');
  const savedBeforeInvalidPrice = await ev(`localStorage.getItem('paxi-commerce-cart')`);
  await key('Escape', 'Escape', 27); bagInvalidPrice = true; await click('#open-cart');
  await ready(`!!document.querySelector('[data-bag-retry]')`, 'missing current price offers bag recovery');
  check('missing price never appears as a free total or enables checkout', await ev(`document.querySelector('#cart-subtotal').textContent==='—'&&document.querySelector('#cart-checkout').getAttribute('aria-disabled')==='true'`));
  check('missing price preserves the exact saved bag', await ev(`localStorage.getItem('paxi-commerce-cart')`) === savedBeforeInvalidPrice);
  await click('#cart-checkout'); check('missing-price checkout remains blocked', await ev(`location.pathname==='/discover'&&document.querySelector('#cart-dialog').open`));
  bagInvalidPrice = false; await click('[data-bag-retry]'); await bagReady('valid current price restores bag without losing quantities');
  await click('[data-qty="-1"]'); await bagReady('quantity reduces to one'); await click('[data-qty="-1"]'); await bagReady('last item removal completes');
  check('empty bag removes stored state and offers browsing', await ev(`!localStorage.getItem('paxi-commerce-cart')&&!!document.querySelector('[data-bag-browse]')&&document.querySelector('#cart-checkout').getAttribute('aria-disabled')==='true'`));
  await click('[data-bag-browse]'); await ready(`!document.querySelector('#cart-dialog').open&&!!document.querySelector('#discover')`, 'empty bag browsing closes modal');
  await ev(`localStorage.setItem('paxi-commerce-cart',JSON.stringify({merchantId:${JSON.stringify(STORE)},storeSlug:'synthetic-ui-store',items:[{productId:${JSON.stringify(products[0].product_id)},quantity:20},{productId:${JSON.stringify(products[1].product_id)},quantity:1}]}))`);
  await go('/discover'); await ready(`document.querySelectorAll('#product-grid .product-card').length===24`, 'saved bag fixture reloads');
  await click('#open-cart'); await bagReady('saved quantities restored');
  check('quantity-20 cap disables increase without changing stored quantity', await ev(`document.querySelector('[data-qty="1"]').disabled&&JSON.parse(localStorage.getItem('paxi-commerce-cart')).items[0].quantity===20`));
  await layout('bag-long-name-narrow', 320, 740);
  await click('#cart-checkout'); await ready(`location.pathname==='/login'&&!document.querySelector('#cart-dialog').open`, 'valid checkout keeps existing guest sign-in gate and closes bag');
  check('checkout sign-in preserves saved bag', await ev(`JSON.parse(localStorage.getItem('paxi-commerce-cart')).items.length===2`));

  const session = { access_token: `synthetic.${Buffer.from(JSON.stringify({ sub: USER, aal: 'aal1', role: 'authenticated' })).toString('base64url')}.invalid-signature`, refresh_token: 'synthetic-not-a-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: USER, email: 'ui-qa@example.invalid', user_metadata: {} } };
  await ev(`localStorage.setItem('paxi-auth-session',${JSON.stringify(JSON.stringify(session))})`);
  await go('/account'); await ready(`!!document.querySelector('[data-section="settings"]')`, 'existing account navigation loads');
  await click('[data-section="settings"]'); await ready(`!!document.querySelector('.cd-settings-page')`, 'existing customer settings load');
  check('sign-in editors are initially collapsed', await ev(`[...document.querySelectorAll('.cd-settings-disclosure')].length===2&&[...document.querySelectorAll('.cd-settings-disclosure')].every(n=>!n.open)`));
  await layout('settings-desktop', 1366, 900); await layout('settings-mobile'); await layout('settings-narrow', 320, 740);
  await ev(`document.querySelector('[data-form="password"]').closest('details').querySelector('summary').focus()`); await key('Enter', 'Enter', 13);
  await ready(`document.querySelector('[data-form="password"]').closest('details').open`, 'native sign-in disclosure opens from keyboard');
  await ev(`(()=>{const f=document.querySelector('[data-form="password"]');f.elements.password.value='Synthetic-password-1';f.elements.password_confirm.value='Synthetic-password-2';f.requestSubmit()})()`);
  await ready(`document.querySelector('#cd-password-feedback').textContent.includes('do not match')&&!document.querySelector('[data-form="password"] button[type="submit"]').disabled`, 'password mismatch is inline');
  check('password mismatch focuses invalid field without Auth call', await ev(`document.activeElement.id==='cd-set-password-2'&&document.activeElement.getAttribute('aria-invalid')==='true'`) && !writes.some(w => w.kind === 'password'));
  await ev(`(()=>{const f=document.querySelector('[data-form="password"]');f.elements.password_confirm.value=f.elements.password.value;f.requestSubmit()})()`);
  await ready(`document.querySelector('#cd-password-feedback').textContent.includes('has been updated')`, 'existing password handler reports synthetic success inline');
  check('password fields clear after synthetic success', await ev(`document.querySelector('#cd-set-password').value===''&&document.querySelector('#cd-set-password-2').value===''`));
  authFail = true;
  await ev(`(()=>{const f=document.querySelector('[data-form="password"]');f.elements.password.value=f.elements.password_confirm.value='Synthetic-refused-password';f.requestSubmit()})()`);
  await ready(`document.querySelector('#cd-password-feedback').dataset.tone==='error'&&!document.querySelector('[data-form="password"] button[type="submit"]').disabled`, 'refused password update is inline and retry remains available');
  check('refused password update does not clear entered values', await ev(`document.querySelector('#cd-set-password').value==='Synthetic-refused-password'`));
  authFail = false;
  await ev(`(()=>{const f=document.querySelector('[data-form="email"]');f.closest('details').open=true;f.elements.email.value='changed-ui@example.invalid';f.requestSubmit()})()`);
  await ready(`document.querySelector('[data-form="email"] [data-form-feedback]').textContent.includes('confirmation link')`, 'email update retains confirmation requirement');
  await ev(`document.querySelector('[data-form="profile"]').requestSubmit()`);
  await ready(`document.querySelector('[data-form="profile"] [data-form-feedback]').textContent==='Profile saved.'`, 'profile still uses existing save handler');
  check('only expected synthetic account writes occurred', writes.filter(w => w.kind === 'password').length === 2 && writes.filter(w => w.kind === 'email').length === 1 && writes.filter(w => w.kind === 'profile').length === 1, writes);
  check('unsupported passkey/device enforcement is still truthfully unavailable', await ev(`/not enforced/.test(document.querySelector('#app').innerText)`));
  check('account closure retains two-step confirmation dialog', await ev(`!!document.querySelector('#cd-close-step-1')&&!!document.querySelector('#cd-close-step-2')`));
  await ev(`document.querySelector('[data-form="password"]').scrollIntoView({block:'center'})`); await layout('settings-signin-mobile');
  check('reduced motion preference is honored', await ev(`matchMedia('(prefers-reduced-motion: reduce)').matches&&parseFloat(getComputedStyle(document.querySelector('.cd-panel')).animationDuration)<0.01`));
  check('signed-in shopper logo targets Discover with an accurate accessible label', await ev(`document.querySelector('.site-header .brand').getAttribute('href')==='/discover'&&document.querySelector('.site-header .brand').getAttribute('aria-label').endsWith(', Discover')`));
  const savedBag = await ev(`localStorage.getItem('paxi-commerce-cart')`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await click('.site-header .brand'); await ready(`location.pathname==='/discover'&&document.querySelectorAll('#product-grid .product-card').length===24&&!document.querySelector('.hero-photo')`, 'desktop shopper logo opens Discover instead of the marketing visual');
  check('logo navigation preserves the account and saved bag', await ev(`document.body.classList.contains('customer-app')&&!!localStorage.getItem('paxi-auth-session')&&localStorage.getItem('paxi-commerce-cart')===${JSON.stringify(savedBag)}`));
  await ev('history.back()'); await ready(`location.pathname==='/account'&&!!document.querySelector('[data-section="settings"]')`, 'browser Back returns from logo navigation to the account');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await click('.site-header .brand'); await ready(`location.pathname==='/discover'&&document.querySelectorAll('#product-grid .product-card').length===24&&!document.querySelector('.hero-photo')`, 'mobile shopper logo opens Discover instead of the marketing visual');
  await go('/discover'); await ready(`document.body.classList.contains('customer-app')&&document.querySelector('.site-header .brand').getAttribute('href')==='/discover'&&document.querySelectorAll('#product-grid .product-card').length===24`, 'shopper logo destination survives a full reload');
  await ev(`(()=>{const oldValue=localStorage.getItem('paxi-auth-session');localStorage.removeItem('paxi-auth-session');window.dispatchEvent(new StorageEvent('storage',{key:'paxi-auth-session',oldValue,newValue:null,storageArea:localStorage}))})()`);
  await ready(`!document.body.classList.contains('customer-app')&&document.querySelector('.site-header .brand').getAttribute('href')==='/'`, 'simulated cross-tab sign-out restores the public logo destination');
  await click('.site-header .brand'); await ready(`location.pathname==='/'&&!!document.querySelector('.hero-photo')`, 'public visitor logo still opens the original website visual');
  await go('/help'); await ready(`document.querySelectorAll('.help-topic').length===7`, 'public Help route renders seven native topic guides');
  check('Help starts concise with all explanations collapsed', await ev(`document.querySelectorAll('.help-topic[open]').length===0`));
  check('Help leaves customer and staff permissions unchanged', await ev(`!document.body.classList.contains('portal-mode')&&!localStorage.getItem('paxi-auth-session')&&!document.querySelector('[data-action="register-passkey"]')`));
  await layout('help-desktop', 1366, 900); await layout('help-tablet', 768, 1024); await layout('help-mobile'); await layout('help-narrow', 320, 740);
  await ev(`document.querySelector('#help-passkeys summary').focus()`); await key('Enter', 'Enter', 13);
  await ready(`document.querySelector('#help-passkeys').open`, 'Help topics open by keyboard');
  check('expanded security guide explains biometrics and both incomplete gates', await ev(`(()=>{const t=document.querySelector('#help-passkeys').innerText;return t.includes('Biometric data stays on your device')&&t.includes('not enforced yet')&&t.includes('not available yet')})()`));
  await key('Enter', 'Enter', 13); await ready(`!document.querySelector('#help-passkeys').open`, 'Help topics close by keyboard');
  await go('/login'); await ready(`!!document.querySelector('[data-auth-security-notice]')`, 'login retains the essential security notice');
  check('login moves the longer biometric explanation to Help but retains device and MFA warnings', await ev(`(()=>{const n=document.querySelector('[data-auth-security-notice]');return !n.innerText.includes('Biometric data stays')&&n.innerText.includes('not enforced yet')&&n.innerText.includes('Authenticator MFA still applies')})()`));
  await click('[data-auth-security-notice] a[href^="/help"]'); await ready(`location.pathname==='/help'&&document.querySelector('#help-passkeys')?.open`, 'login contextual link opens the correct security guide');
  await layout('help-security-mobile', 390, 844);
  await go('/support'); await ready(`!!document.querySelector('#support-form')&&document.querySelectorAll('.help-shortcuts a').length===4`, 'support keeps the existing form and concise topic links');
  check('support form keeps labelled fields and privacy warning', await ev(`['support-name','support-email','support-subject','support-message'].every(id=>document.getElementById(id)?.labels?.length)&&document.querySelector('#app').innerText.includes('Never send passwords or sign-in codes')`));
  await click('.help-shortcuts a[href^="/help?topic=payments"]'); await ready(`location.pathname==='/help'&&document.querySelector('#help-payments')?.open`, 'support contextual link opens payment guidance');
  check('payment guide does not equate a redirect with paid or activate payments', await ev(`document.querySelector('#help-payments').innerText.includes('redirect alone is not proof of payment')&&document.querySelector('#help-payments').innerText.includes('does not enable live payments')`));
  await ev('history.back()'); await ready(`location.pathname==='/support'&&!!document.querySelector('#support-form')`, 'Back from guidance returns to the support form');
  await ev(`(()=>{for(const [id,value] of Object.entries({'support-name':'Synthetic Help QA','support-email':'help-qa@example.invalid','support-reference':'PAXI-SYNTHETIC','support-subject':'Synthetic help regression','support-message':'Synthetic message. No live support request.'})){document.getElementById(id).value=value}document.getElementById('support-category').value='payment';document.getElementById('support-form').requestSubmit()})()`);
  await ready(`!!document.querySelector('#support-error')?.textContent`, 'support displays a synthetic backend failure');
  check('support failure preserves the message for retry', await ev(`document.querySelector('#support-message').value==='Synthetic message. No live support request.'`));
  supportFail = false;
  await ev(`document.getElementById('support-form').requestSubmit()`);
  await ready(`document.querySelector('#support-message')?.value===''&&document.querySelector('#toast')?.textContent.includes('has been sent')`, 'support succeeds and resets only after synthetic confirmation');
  const supportWrites = writes.filter(write => write.kind === 'support');
  check('support retries preserve category, order reference and unauthenticated identity', supportWrites.length === 2 && supportWrites.every(write => write.category === 'payment' && write.reference === 'PAXI-SYNTHETIC' && write.userId === null), supportWrites);
  await click('#mobile-menu-open'); await ready(`!document.querySelector('#mobile-menu').hidden`, 'mobile drawer still opens');
  check('mobile menu offers both Help and direct support', await ev(`!!document.querySelector('#mobile-menu a[href="/help"]')&&!!document.querySelector('#mobile-menu a[href="/support"]')`));
  await click('#mobile-menu a[href="/help"]'); await ready(`location.pathname==='/help'&&document.querySelector('#mobile-menu').hidden`, 'mobile Help navigation closes the drawer');
  check('footer offers Help without removing direct support', await ev(`!!document.querySelector('.footer-links a[href="/help"]')&&!!document.querySelector('.footer-links a[href="/support"]')`));
  check('no unhandled JavaScript exceptions', exceptions.length === 0, exceptions);
  check('no unrecognized writes escaped synthetic policy', safetyErrors.length === 0, safetyErrors);
  check('no failed local assets/modules', localFailures.length === 0, localFailures);
} catch (error) {
  check('browser scenario completed', false, error.stack || error.message);
  if (ws?.readyState === WebSocket.OPEN) {
    try { const state = await ev(`({path:location.pathname,text:document.querySelector('#app')?.innerText.slice(0,3500),activeTag:document.activeElement?.tagName,activeId:document.activeElement?.id,details:[...document.querySelectorAll('.cd-settings-disclosure')].map(n=>({open:n.open,summary:n.querySelector('summary')?.textContent})),buttons:[...document.querySelectorAll('[data-form] button[type="submit"]')].map(n=>({text:n.textContent,disabled:n.disabled}))})`); writeFileSync(path.join(OUT, 'failure-state.json'), JSON.stringify(state, null, 2), { flag: 'wx' }); } catch {}
  }
}
finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await send('Browser.close'); } catch {} } ws?.close();
  const exited = chrome?.exitCode === null ? new Promise(resolve => chrome.once('exit', resolve)) : Promise.resolve();
  if (chrome?.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') check('owned browser cleanup', false, error.message); } } await exited;
  for (const p of pending.values()) clearTimeout(p.timer); pending.clear();
  if (profileDirectory) { try { rmSync(profileDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (error) { check('owned profile cleanup', false, error.message); } }
  const after = hashes(); check('all scoped source/test hashes unchanged during run', JSON.stringify(before) === JSON.stringify(after));
  const summary = { observedAt: new Date().toISOString(), scope: 'Synthetic, all external traffic intercepted. No real Auth/profile/email/DB/provider operations; not hosted or physical-device acceptance.', passed: checks.filter(c => c.okay).length, failed: checks.filter(c => !c.okay).length, skipped: [], checks, screenshots, catalogRequests, writes, exceptions, safetyErrors, localFailures, before, after };
  writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ passed: summary.passed, failed: summary.failed, summary: path.join(OUT, 'summary.json') })); process.exitCode = summary.failed ? 1 : 0;
}
