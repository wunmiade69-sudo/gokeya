#!/usr/bin/env node
/* Synthetic portal integration/visual QA. All non-loopback traffic is intercepted.
 * No real Auth, enrollment, email, KYC, GPS, provider or database operation occurs.
 * Run through run_test_suite.sh under /tmp/opencode/gokeya-human-test.lock.
 * Optional GOKEYA_QR_DECODER points to an independently pinned jsQR decoder.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

assert.equal(process.env.GOKEYA_HUMAN_TEST_LOCKED, '1', 'Run inside the acquired shared browser lock');
const SITE = 'http://127.0.0.1:8788', MERCHANT = 'http://127.0.0.1:8789';
const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-portals', `portal-join-attempt${process.env.GOKEYA_TEST_ATTEMPT || '1'}`);
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9765);
const ID = 'eeeeeeee-1111-4111-8111-111111111111';
const JOB = 'eeeeeeee-2222-4222-8222-222222222222';
const checks = [], requests = [], safetyErrors = [], exceptions = [], screenshots = [], localFailures = [];
let mode = { staff: false, courierStatus: 'approved', merchant: false };
let chrome, ws, profileDirectory, sequence = 0;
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
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function wait(expression, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(expression).catch(() => false)) return true; await pause(100); }
  return false;
}
async function ready(expression, label) { const okay = await wait(expression); check(label, okay); if (!okay) throw new Error(`${label} not ready`); }
async function go(route) {
  await send('Page.navigate', { url: route.startsWith('http') ? route : `${SITE}${route}` });
}
async function click(selector) {
  assert.equal(await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n||n.disabled)return false;n.click();return true})()`), true, selector);
}
async function reply(requestId, body, status = 200) {
  await send('Fetch.fulfillRequest', { requestId, responseCode: status,
    responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }],
    body: Buffer.from(JSON.stringify(body)).toString('base64') });
}
const profile = () => ({ user_id: ID, full_name: 'Synthetic Portal QA', display_name: 'Portal QA', username: 'portal_qa', account_status: 'active' });
async function intercept({ requestId, request }) {
  const url = new URL(request.url), method = request.method;
  if ([SITE, MERCHANT].includes(url.origin)) {
    if (!['GET', 'HEAD'].includes(method)) { safetyErrors.push({ localWrite: url.pathname, method }); return reply(requestId, {}, 403); }
    if (url.pathname.endsWith('/api/config')) return reply(requestId, { supabaseUrl: BACKEND, supabaseAnonKey: 'synthetic-public-key', merchantDashboardUrl: `${SITE}/merchant/workspace`, siteUrl: SITE });
    return send('Fetch.continueRequest', { requestId });
  }
  if (url.origin !== BACKEND) return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
  if (method === 'OPTIONS') return reply(requestId, {});
  requests.push({ method, path: url.pathname });
  if (method === 'GET') {
    if (url.pathname === '/auth/v1/user') return reply(requestId, { id: ID, email: 'portal-qa@example.invalid' });
    if (url.pathname === '/rest/v1/merchants') return reply(requestId, mode.merchant ? [{ merchant_id: JOB, owner_user_id: ID, display_name: 'Synthetic merchant', verification_status: 'approved' }] : []);
    if (url.pathname === '/rest/v1/user_profiles') return reply(requestId, [profile()]);
    if (url.pathname === '/rest/v1/staff_roles') return reply(requestId, mode.staff ? [{ role: 'admin' }] : []);
    return reply(requestId, []);
  }
  const rpc = url.pathname.split('/').at(-1);
  if (method === 'POST' && rpc === 'is_staff') return reply(requestId, mode.staff);
  if (method === 'POST' && rpc === 'courier_get_workspace') return reply(requestId, {
    profile: { user_id: ID, display_name: 'Portal QA', verification_status: mode.courierStatus, vehicle_type: 'bicycle', service_area: 'Synthetic area' },
    documents: [], jobs: mode.courierStatus === 'approved' ? [
      { assignment_id: `${JOB.slice(0, -1)}3`, public_reference: 'SYNTHETIC-COMPLETED', status: 'completed', courier_milestone: 'completed', merchant_name: 'Completed fixture' },
      { assignment_id: JOB, public_reference: 'SYNTHETIC-ACTIVE', status: 'assigned', courier_milestone: 'assigned', merchant_name: 'Active fixture', pickup_address: 'Synthetic pickup', delivery_area: 'Synthetic area' },
    ] : [],
  });
  if (method === 'POST' && ['search_public_catalog', 'get_customer_wishlist', 'get_public_markets', 'list_public_markets'].includes(rpc)) return reply(requestId, []);
  if (method === 'POST' && ['get_financial_rules', 'get_payment_options'].includes(rpc)) return reply(requestId, {});
  if (method === 'POST' && url.pathname === '/auth/v1/logout') return reply(requestId, {});
  safetyErrors.push({ remoteWriteBlocked: url.pathname, method });
  return reply(requestId, { message: 'Unrecognised synthetic request blocked' }, 403);
}
async function setSession(aal = 'aal2') {
  const session = { access_token: `synthetic.${Buffer.from(JSON.stringify({ sub: ID, aal, role: 'authenticated' })).toString('base64url')}.not-a-valid-signature`, refresh_token: 'synthetic-not-a-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: ID, email: 'portal-qa@example.invalid', user_metadata: {} } };
  await ev(`localStorage.setItem('paxi-auth-session',${JSON.stringify(JSON.stringify(session))});sessionStorage.clear()`);
}
const visibleBusinessLinks = `(()=>[...document.querySelectorAll('a[href]')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden'&&/^\\/(?:merchant(?:\\/|$)|courier(?:\\/|$)|delivery(?:\\/|$)|admin(?:\\/|$)|join\\/(?:merchant|courier)(?:\\/|$))/.test(new URL(n.href).pathname)).map(n=>n.getAttribute('href')))()`;
async function layout(label, width = 390, height = 844) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const metrics = await ev(`(()=>{const targetScope=document.querySelector('.courier-portal,.portal-landing,.portal-join-links,.auth-card,.login-card');const root=targetScope||document.querySelector('#app');const nodes=targetScope?[...root.querySelectorAll('button,.courier-btn,.join-share-actions a,.portal-actions a,summary')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden'):[];return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,actionTargetScope:!!targetScope,shortControls:nodes.filter(n=>n.getBoundingClientRect().height<43.5).map(n=>({text:n.textContent.trim().slice(0,50),height:n.getBoundingClientRect().height})),unlabelled:[...root.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(n=>n.getClientRects().length&&!n.closest('label')&&!(n.id&&document.querySelector('label[for="'+n.id+'"]'))&&!n.getAttribute('aria-label')).length}})()`);
  check(`${label}: no horizontal overflow`, metrics.scrollWidth <= metrics.width + 1, metrics);
  if (metrics.actionTargetScope) check(`${label}: 44px action targets`, metrics.shortControls.length === 0);
  check(`${label}: labelled form controls`, metrics.unlabelled === 0);
  await ev('scrollTo(0,0)');
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const filename = path.join(OUT, `${label}.png`);
  writeFileSync(filename, Buffer.from(image.data, 'base64'), { flag: 'wx' }); screenshots.push(filename);
}
async function noShopperChrome(label) {
  const data = await ev(`(()=>({surface:document.documentElement.dataset.portalSurface,visible:[...document.querySelectorAll('.site-header,.site-footer,.mobile-bottom-nav,.consent-banner')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').map(n=>n.className),shoppingLinks:[...document.querySelectorAll('#app a[href]')].filter(n=>n.getClientRects().length&&['/discover','/stores','/categories','/checkout'].includes(n.getAttribute('href'))).map(n=>n.href)}))()`);
  check(`${label}: portal context present`, Boolean(data.surface), data.surface);
  check(`${label}: shopper chrome hidden`, data.visible.length === 0, data.visible);
  check(`${label}: no shopping navigation inside portal`, data.shoppingLinks.length === 0);
}
async function decodeSvg(svg, expected, label) {
  const decoderPath = process.env.GOKEYA_QR_DECODER;
  if (!decoderPath) return;
  const source = readFileSync(decoderPath, 'utf8');
  assert.equal(createHash('sha256').update(source).digest('hex'), 'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859');
  await ev(`(()=>{const module={exports:{}};(function(module,exports){${source}\n})(module,module.exports);window.__portalQrDecode=module.exports})()`);
  const actual = await ev(`(async()=>{const image=new Image();const loaded=new Promise((yes,no)=>{image.onload=yes;image.onerror=no});image.src=${JSON.stringify(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`)};await loaded;const c=document.createElement('canvas');c.width=c.height=720;const x=c.getContext('2d');x.drawImage(image,0,0,720,720);const p=x.getImageData(0,0,720,720);return window.__portalQrDecode(p.data,720,720)?.data||null})()`);
  check(label, actual === expected, { actual, expected });
}

mkdirSync(OUT, { recursive: false });
try {
  profileDirectory = mkdtempSync('/tmp/opencode/gokeya-portal-join-browser-');
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDirectory}`, '--window-size=1366,900', 'about:blank'], { stdio: 'ignore', detached: true });
  let target;
  for (let i = 0; i < 100 && !target; i++) { try { target = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json())).find(t => t.type === 'page'); } catch {} if (!target) await pause(200); }
  if (!target) throw new Error('Chromium did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; });
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const p = pending.get(message.id); if (p) { clearTimeout(p.timer); pending.delete(message.id); if (message.error) p.reject(new Error(message.error.message)); else p.resolve(message.result || {}); } }
    else if (message.method === 'Fetch.requestPaused') void intercept(message.params).catch(error => { safetyErrors.push({ interceptor: error.message }); });
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text);
    else if (message.method === 'Network.responseReceived') { const r = message.params.response; if ([SITE, MERCHANT].includes(new URL(r.url).origin) && r.status >= 400) localFailures.push({ url: r.url, status: r.status }); }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT });
  await go('/'); await ready(`!!document.querySelector('#app .hero')`, 'customer home loads');
  check('customer home has no visible business recruitment links', (await ev(visibleBusinessLinks)).length === 0);
  check('customer shopping bag remains accessible', await ev(`!!document.querySelector('#open-cart')`));
  await layout('customer-home-mobile');
  await click('#mobile-menu-open');
  check('mobile menu has no business recruitment links', (await ev(visibleBusinessLinks)).length === 0);

  for (const route of ['/courier', '/courier/dashboard', '/delivery', '/delivery/dashboard', '/join/courier']) {
    await go(route); await ready(`!!document.querySelector('.courier-welcome')`, `${route} guest entry`);
    await noShopperChrome(route);
  }
  await layout('delivery-guest-desktop', 1366, 900);
  await layout('delivery-guest-mobile');
  await send('Page.navigate', { url: `${SITE}/courier` });
  await ready(`!!document.querySelector('a[href="/login?next=%2Fcourier"]')`, 'delivery sign-in link ready');
  await click('a[href="/login?next=%2Fcourier"]');
  await ready(`!!document.querySelector('#login-form')`, 'delivery shared login ready');
  await noShopperChrome('delivery shared login');
  check('delivery login copy is contextual and security limitation is honest', await ev(`/continue to your deliveries/.test(document.querySelector('#app').innerText)&&/not enforced/.test(document.querySelector('#app').innerText)`));
  await layout('delivery-login-mobile');
  await click('a[href^="/forgot-password"]');
  await ready(`!!document.querySelector('#forgot-form')`, 'recovery page ready');
  await noShopperChrome('delivery recovery');
  check('recovery keeps safe courier return link', await ev(`!!document.querySelector('a[href="/login?next=%2Fcourier"]')`));
  await click('a[href="/login?next=%2Fcourier"]');
  await ready(`!!document.querySelector('#login-form')`, 'back from recovery');
  await click('a[href="/register?next=%2Fcourier"]');
  await ready(`!!document.querySelector('#register-form')`, 'courier registration ready');
  await noShopperChrome('courier registration');
  check('registration explains delivery approval', await ev(`/delivery application/.test(document.querySelector('#app').innerText)`));
  await go('/login?next=https%3A%2F%2Fevil.invalid'); await ready(`!!document.querySelector('#login-form')`, 'unsafe return-path fixture ready');
  check('external return path cannot create portal context', await ev(`!document.documentElement.dataset.portalSurface&&!document.querySelector('a[href*="evil.invalid"]')`));

  await go('/join/merchant'); await ready(`!!document.querySelector('#merchant-join-title')`, 'merchant joining page');
  await noShopperChrome('merchant joining');
  check('merchant onboarding limit is explicit', await ev(`/Online merchant application submission is not available/.test(document.querySelector('#app').innerText)`));
  await layout('merchant-join-mobile');
  await go('/merchant'); await ready(`!!document.querySelector('#merchant-join-title')`, 'legacy merchant entry preserved');
  await go('/merchant/workspace/dashboard');
  await ready(`!!document.querySelector('input[type="password"]')`, 'mounted real merchant app loads and guards dashboard');
  check('mounted merchant login keeps the same path prefix', await ev(`location.pathname.startsWith('/merchant/workspace')`));
  check('mounted guest sign-in hides merchant navigation and sign-out', await ev(`['sign-out','menu-toggle','desktop-nav','user-menu'].every(id=>document.getElementById(id).hidden)&&document.getElementById('user-menu').textContent===''`));
  check('merchant login gives truthful same-site onboarding link', await ev(`document.querySelector('.login-note a[data-customer-link]')?.href===${JSON.stringify(`${SITE}/join/merchant`)}&&/business onboarding and approval are separate/.test(document.querySelector('#app').innerText)`));
  check('mounted merchant app loads its path adapter as JavaScript', (await fetch(`${SITE}/merchant/workspace/paths.js`)).headers.get('content-type')?.includes('javascript'));
  await layout('merchant-workspace-mobile');
  await go(`${MERCHANT}/login`); await ready(`!!document.querySelector('input[type="password"]')`, 'original standalone merchant login remains available');
  check('standalone guest sign-in hides merchant navigation and sign-out', await ev(`['sign-out','menu-toggle','desktop-nav','user-menu'].every(id=>document.getElementById(id).hidden)`));
  const merchantSession = { access_token: 'synthetic-merchant-token', refresh_token: 'synthetic-not-a-token' };
  await ev(`localStorage.setItem('paxi-merchant-session',${JSON.stringify(JSON.stringify(merchantSession))})`);
  mode.merchant = true;
  await go(`${MERCHANT}/settings`); await ready(`!!document.querySelector('#settings-delivery-form')`, 'synthetic merchant settings load');
  check('signed-in merchant header restores identity and navigation', await ev(`['sign-out','menu-toggle','desktop-nav','user-menu'].every(id=>!document.getElementById(id).hidden)&&document.getElementById('user-menu').textContent.includes('Synthetic merchant')`));
  await click('#menu-toggle'); await ready(`document.querySelector('#mobile-nav').classList.contains('open')`, 'signed-in merchant drawer opens');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  check('merchant drawer closes and restores toggle focus', await ev(`!document.querySelector('#mobile-nav').classList.contains('open')&&document.activeElement.id==='menu-toggle'`));
  await click('#sign-out'); await ready(`!!document.querySelector('#login-form')`, 'merchant sign-out returns to sign-in');
  check('merchant sign-out removes stored session, identity and dashboard controls', await ev(`!localStorage.getItem('paxi-merchant-session')&&document.getElementById('user-menu').textContent===''&&['sign-out','menu-toggle','desktop-nav','user-menu'].every(id=>document.getElementById(id).hidden)`));
  mode.merchant = false;

  await go('/share'); await ready(`!!document.querySelector('[data-join-qr] svg')`, 'customer share QR ready');
  check('customer share page exposes customer joining only', await ev(`JSON.stringify([...document.querySelectorAll('[data-join-share]')].map(n=>n.dataset.joinShare))==='["customer"]'`));
  await layout('customer-share-mobile');
  await layout('customer-share-narrow', 320, 740);
  await decodeSvg(await ev(`document.querySelector('[data-join-qr] svg').outerHTML`), `${SITE}/join/customer`, 'browser-rendered customer SVG independently decodes');
  await ev(`Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{throw new DOMException('Cancelled','AbortError')}});window.__copyCalls=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>window.__copyCalls.push(s)}})`);
  await click('[data-join-action="share"]'); await ready(`document.querySelector('[data-join-status]').textContent.includes('cancelled')`, 'share cancellation is surfaced');
  check('cancelled share does not write clipboard', await ev(`window.__copyCalls.length===0`));
  await click('[data-join-action="copy"]'); await ready(`document.querySelector('[data-join-status]').textContent.includes('copied')`, 'clipboard success is surfaced');
  check('clipboard contains exact public customer URL', await ev(`window.__copyCalls[0]===location.origin+'/join/customer'`));
  await ev(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new DOMException('Denied','NotAllowedError')}}})`);
  await click('[data-join-action="copy"]'); await ready(`document.querySelector('[data-join-status]').textContent.includes('selected')`, 'denied clipboard offers manual copy');
  check('manual copy selects the entire URL', await ev(`(()=>{const n=document.querySelector('[data-join-url]');return document.activeElement===n&&n.selectionStart===0&&n.selectionEnd===n.value.length})()`));
  await click('[data-join-action="download"]'); await ready(`document.querySelector('[data-join-status]').textContent.includes('prepared')`, 'SVG save fallback is surfaced');
  check('open joining link is an ordinary correct URL', await ev(`document.querySelector('[data-join-open]').href===location.origin+'/join/customer'`));
  await click('[data-join-open]'); await ready(`!!document.querySelector('.portal-customer-join')`, 'QR target opens customer joining page');
  await ev('history.back()'); await ready(`location.pathname==='/share'&&!!document.querySelector('.portal-join-links')`, 'back restores sharing page');
  await ev('history.forward()'); await ready(`location.pathname==='/join/customer'&&!!document.querySelector('.portal-customer-join')`, 'forward restores joining page');

  await go('/admin/join-links'); await ready(`location.pathname==='/admin/login'&&!!document.querySelector('form')`, 'guest refused staff sharing page');
  check('guest cannot see staff QR directory', await ev(`!document.querySelector('[data-join-share]')`));
  mode.staff = false; await setSession(); await go('/admin/join-links');
  await ready(`location.pathname==='/admin/login'&&!!document.querySelector('form')`, 'ordinary account refused staff sharing page');
  check('nonstaff refusal preserves customer session', await ev(`!!localStorage.getItem('paxi-auth-session')`));
  mode.staff = true; await setSession('aal1'); await go('/admin/join-links');
  await ready(`location.pathname==='/admin/login'&&!!document.querySelector('form')`, 'staff without AAL2 refused sharing page');
  check('AAL1 staff cannot see staff QR directory', await ev(`!document.querySelector('[data-join-share]')`));
  await setSession(); await go('/admin'); await ready(`!!document.querySelector('[data-adm-nav="join-links"]')`, 'admin navigation includes sharing utility');
  await click('[data-adm-nav="join-links"]'); await ready(`document.querySelectorAll('[data-join-qr] svg').length===3`, 'authorized admin opens three QR links');
  await noShopperChrome('staff sharing'); await layout('staff-sharing-mobile');
  check('staff sharing never offers an admin registration QR', await ev(`JSON.stringify([...document.querySelectorAll('[data-join-share]')].map(n=>n.dataset.joinShare))==='["merchant","courier","customer"]'`));
  for (const kind of ['merchant', 'courier']) await decodeSvg(await ev(`document.querySelector('[data-join-share="${kind}"] svg').outerHTML`), `${SITE}/join/${kind}`, `browser-rendered ${kind} SVG independently decodes`);

  mode.staff = false; await setSession(); await go('/courier');
  await ready(`!!document.querySelector('[data-courier-job="${JOB}"]')`, 'approved delivery assignments load');
  await noShopperChrome('approved delivery');
  check('active delivery is ordered before completed work', await ev(`document.querySelector('[data-courier-job]')?.getAttribute('data-courier-job')===${JSON.stringify(JOB)}`));
  check('approved courier profile is initially collapsed', await ev(`!!document.querySelector('.courier-profile-details')&&!document.querySelector('.courier-profile-details').open`));
  await ev(`window.__deliveryProfile=document.querySelector('.courier-profile-details');window.__deliveryJob=document.querySelector('[data-courier-job]')`);
  await click('[data-courier-profile-link]');
  await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  check('profile link expands approved profile', await ev(`document.querySelector('.courier-profile-details').open`));
  check('profile link does not rebuild delivery controller', await ev(`window.__deliveryProfile===document.querySelector('.courier-profile-details')&&location.hash===''`));
  await click('a[href="#courier-deliveries"]');
  await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  check('deliveries link does not rebuild delivery controller', await ev(`window.__deliveryJob===document.querySelector('[data-courier-job]')&&location.hash===''`));
  await click('[data-courier-action="refresh"]');
  await ready(`document.querySelector('.courier-profile-details')?.open&&!document.querySelector('[data-courier-action="refresh"]').disabled`, 'profile expansion survives refresh');
  await layout('delivery-approved-mobile');
  await layout('delivery-approved-desktop', 1366, 900);
  mode.courierStatus = 'pending'; await go('/courier');
  await ready(`!!document.querySelector('.courier-next-step')`, 'pending courier application remains available');
  check('pending courier cannot accept work or change availability', await ev(`!document.querySelector('[data-courier-action="milestone"],form[data-courier-form="availability"]')`));
  await layout('delivery-pending-mobile');

  await go('/account'); await ready(`!!document.querySelector('[data-section="settings"]')`, 'customer dashboard still available');
  await click('[data-section="settings"]'); await ready(`!!document.querySelector('[data-form="password"]')`, 'account security settings keep existing password form');
  check('customer security settings show truthful capability notice', await ev(`/not enforced/.test(document.querySelector('#app').innerText)&&!!document.querySelector('[data-form="email"]')&&!!document.querySelector('[data-form="profile"]')`));
  check('customer account has no business recruitment links', (await ev(visibleBusinessLinks)).length === 0);
  await ev(`localStorage.removeItem('paxi-auth-session');sessionStorage.clear()`);
  await go('/order-track'); await ready(`!!document.querySelector('#app form')`, 'customer order tracking remains available');
  check('customer tracking keeps customer shell', await ev(`!document.body.classList.contains('portal-mode')`));
  await go('/courier'); await ready(`!!document.querySelector('.courier-welcome')`, 'keyboard fixture ready');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  check('keyboard first Tab reaches skip link', await ev(`document.activeElement?.getAttribute('href')==='#app'`));
  check('reduced-motion preference is active', await ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`));
  check('SVG download exists as actual file', existsSync(path.join(OUT, 'gokeya-customer-joining-qr.svg')));
  if (process.env.GOKEYA_QR_ARTIFACT_DIR) for (const kind of ['customer', 'merchant', 'courier']) {
    const fixture = JSON.parse(readFileSync(path.join(process.env.GOKEYA_QR_ARTIFACT_DIR, `join-${kind}-matrix.json`)));
    await decodeSvg(readFileSync(path.join(process.env.GOKEYA_QR_ARTIFACT_DIR, `join-${kind}-qr.svg`), 'utf8'), fixture.url, `saved HTTPS ${kind} SVG browser-rendered independent decode`);
  }
  check('no unhandled JavaScript exceptions', exceptions.length === 0, exceptions);
  check('no unrecognized writes escaped synthetic policy', safetyErrors.length === 0, safetyErrors);
  check('no failed local asset/module requests', localFailures.length === 0, localFailures);
} catch (error) {
  check('browser scenario completed', false, error.stack || error.message);
} finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await send('Browser.close'); } catch {} }
  ws?.close();
  const exited = chrome?.exitCode === null ? new Promise(resolve => chrome.once('exit', resolve)) : Promise.resolve();
  if (chrome?.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') check('owned browser group cleanup', false, error.message); } }
  await exited;
  for (const entry of pending.values()) clearTimeout(entry.timer);
  pending.clear();
  if (profileDirectory) { try { rmSync(profileDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (error) { check('owned browser profile cleanup', false, error.message); } }
  const summary = { observedAt: new Date().toISOString(), scope: 'Synthetic browser with all external traffic intercepted; no live Auth/DB/email/GPS/provider requests. Not physical camera or native-share UI verification.', passed: checks.filter(c => c.okay).length, failed: checks.filter(c => !c.okay).length,
    skipped: process.env.GOKEYA_QR_DECODER ? [] : ['Independent browser SVG decode (GOKEYA_QR_DECODER unset)'], checks, requests, safetyErrors, exceptions, localFailures, screenshots };
  writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ passed: summary.passed, failed: summary.failed, skipped: summary.skipped, summary: path.join(OUT, 'summary.json') }));
  process.exitCode = summary.failed ? 1 : 0;
}
