#!/usr/bin/env node
/* REAL staging HTTP + actual UI handoffs in four isolated browser contexts.
 * Opt-in: generate/apply delivery_journey_fixture.py SQL after MCP identity check;
 * GOKEYA_DELIVERY_FIXTURE=/private/path/fixture.json tool/run_test_suite.sh test_delivery_journey_staging
 * No backend response is mocked. GPS callbacks and identity images are explicitly
 * synthetic. Paid orders are privileged fixtures, NOT provider/checkout evidence.
 * Stateful: one attempt only, then operator-run guarded Storage/database cleanup.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const SITE = 'http://127.0.0.1:8788', MERCHANT = 'http://127.0.0.1:8789';
const RESUME = process.env.GOKEYA_DELIVERY_RESUME || '';
const CODE_DIAGNOSTIC = RESUME === 'customer-code-diagnostic';
assert.ok(!RESUME || ['after-gps-consent', 'after-gps-clock-diagnostic', 'customer-code-diagnostic'].includes(RESUME), 'Only explicitly inspected interruption points may resume');
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-delivery-journey-20261206/browser', RESUME ? 'delivery-journey-resume' : 'delivery-journey');
const fixture = JSON.parse(readFileSync(process.env.GOKEYA_DELIVERY_FIXTURE || '/missing-delivery-fixture', 'utf8'));
assert.equal(fixture.projectUrl, BACKEND, 'STOP: fixture project mismatch');
assert.equal(fixture.syntheticEvidenceOnly, true);
const ids = fixture.ids, actors = fixture.actors, orderIds = new Set([ids.order, ids.cancel_order, ids.race_order]);
const assignmentIds = new Set();
assert.equal(new Set(Object.values(actors).map((a) => a.id)).size, 4);
const config = Object.fromEntries(readFileSync(path.join(ROOT, 'web/.dev.vars'), 'utf8').split(/\r?\n/).filter((s) => /^[A-Z_]+=/.test(s)).map((s) => {
  const at = s.indexOf('='); return [s.slice(0, at), s.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, '$2')];
}));
assert.equal(config.SUPABASE_URL.replace(/\/+$/, ''), BACKEND, 'STOP: configured project mismatch');
const KEY = config.SUPABASE_ANON_KEY;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7XcAAAAASUVORK5CYII=';
const bytesHash = createHash('sha256').update(Buffer.from(PNG, 'base64')).digest('hex');
const results = [], requests = [], safetyErrors = [], networkFailures = [], exceptions = [], sessions = {}, pages = {};
const started = new Date().toISOString();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const safeMessage = (message) => String(message).replace(/eyJ[A-Za-z0-9_.-]+/g, '[token redacted]').replace(/\b\d{6}\b/g, '[code redacted]').slice(0, 600);
let chrome, profileDirectory, ws, sequence = 0, signedLink, signedExpiry, signedPath, courier, customer, assignmentId, collected = false;
let syntheticClockOffset = 0;
const pending = new Map();
function check(part, label, okay, detail) {
  results.push({ part, label, okay: Boolean(okay), ...(detail === undefined ? {} : { detail }) });
  console.log(`${okay ? 'PASS' : 'FAIL'} [${part}] ${label}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
async function http(role, endpoint, { method = 'POST', body, raw = false, anonymous = false } = {}) {
  const token = anonymous ? KEY : sessions[role]?.access_token;
  assert.ok(token, 'Prepared caller required');
  const response = await fetch(`${BACKEND}/${endpoint}`, {
    method, headers: { apikey: KEY, Authorization: `Bearer ${token}`, Accept: 'application/json',
      'Content-Type': raw ? 'image/png' : 'application/json', ...(raw ? { 'x-upsert': 'false' } : {}) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body), signal: AbortSignal.timeout(25000),
  });
  const text = await response.text();
  if (response.headers.get('date')) syntheticClockOffset = new Date(response.headers.get('date')).getTime() + 1500 - Date.now();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  requests.push({ source: 'node-real-http', role: anonymous ? 'anon' : role, method, path: endpoint.split('?')[0], status: response.status });
  return { ok: response.ok, status: response.status, data };
}
async function rpc(role, name, params = {}) { return http(role, `rest/v1/rpc/${name}`, { body: params }); }
async function successful(role, name, params = {}) {
  const r = await rpc(role, name, params);
  assert.ok(r.ok, `${name} refused (${r.status}): ${safeMessage(r.data?.message || r.data?.error || '')}`);
  return r.data;
}
async function workspace() { return successful('courier', 'courier_get_workspace'); }
async function shipment() { return (await successful('customer', 'get_delivery_tracking', { p_order_id: ids.order }))[0]; }
async function readOrder(orderId = ids.order) {
  return (await http('merchant', `rest/v1/orders?order_id=eq.${orderId}&select=order_id,status,total_kobo`, { method: 'GET' })).data?.[0];
}
async function readSuborder(orderId = ids.order) {
  return (await http('merchant', `rest/v1/order_merchants?order_id=eq.${orderId}&select=order_merchant_id,status,commission_kobo,merchant_net_kobo,delivered_at,payout_eligible_at`, { method: 'GET' })).data?.[0];
}
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP ${method} timed out`)); }, 45000);
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
async function ev(page, expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, page.sessionId);
  if (result.exceptionDetails) throw new Error(safeMessage(result.exceptionDetails.exception?.description || result.exceptionDetails.text));
  return result.result?.value;
}
async function wait(page, expression, timeout = 35000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) { if (await ev(page, expression).catch(() => false)) return true; await pause(160); }
  return false;
}
async function ready(page, expression, part, label) {
  const okay = await wait(page, expression); check(part, label, okay);
  if (!okay) throw new Error(`${label} did not become ready`);
}
async function click(page, selector) {
  assert.equal(await ev(page, `(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n||n.disabled)return false;n.click();return true})()`), true, `Clickable ${selector}`);
}
async function go(page, url) { await send('Page.navigate', { url }, page.sessionId); }
async function createPage(role, origin, route, sessionKey) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = { role, sessionId, browserContextId, targetId }; pages[role] = page;
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('Network.enable', {}, sessionId);
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.origin===${JSON.stringify(origin)}){
    localStorage.setItem(${JSON.stringify(sessionKey)},${JSON.stringify(JSON.stringify(sessions[role]))});
    localStorage.setItem('gokeya-consent','no');
  }` }, sessionId);
  if (role === 'courier') await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(yes){yes({coords:{latitude:6.512345,longitude:3.312345,accuracy:12},timestamp:Date.now()+${syntheticClockOffset}})},
      watchPosition(yes){window.__journeyPosition=yes;return 81},
      clearWatch(){window.__journeyPosition=null;window.__journeyCleared=true}
    }});
    window.__journeySample=(latitude,longitude)=>window.__journeyPosition?.({coords:{latitude,longitude,accuracy:12},timestamp:Date.now()+${syntheticClockOffset}});
  ` }, sessionId);
  await go(page, origin + route); return page;
}

// Only expected fixture writes may reach staging. This gate NEVER fulfils a
// response: permitted requests continue to the real Auth/REST/Storage service.
async function gate(message) {
  const { request, requestId } = message.params, sid = message.sessionId;
  const page = Object.values(pages).find((p) => p.sessionId === sid);
  const url = new URL(request.url), method = request.method;
  let allowed = false;
  if ([SITE, MERCHANT].includes(url.origin)) allowed = ['GET', 'HEAD'].includes(method);
  else if (url.origin === BACKEND) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) allowed = true;
    else if (method === 'POST' && url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').at(-1);
      let body = {}; try { body = JSON.parse(request.postData || '{}'); } catch { /* refused below */ }
      const reads = new Set(['is_staff', 'courier_get_workspace', 'get_delivery_tracking', 'merchant_find_couriers',
        'get_order_payment_status', 'get_customer_wishlist', 'get_available_payment_methods', 'get_financial_rules', 'search_public_catalog', 'get_public_catalog']);
      const writes = {
        courier: new Set(['courier_save_profile', 'courier_attach_document', 'courier_submit_kyc', 'courier_set_availability', 'courier_update_milestone', 'courier_set_tracking', 'courier_record_location']),
        merchant: new Set(['merchant_assign_courier', 'merchant_update_order_status', 'merchant_confirm_delivery_otp', 'merchant_regenerate_delivery_otp']),
        customer: new Set(['customer_get_delivery_otp']), admin: new Set(['admin_review_courier']),
      };
      allowed = reads.has(name) || Boolean(writes[page?.role]?.has(name));
      if (body.p_order_id && !orderIds.has(body.p_order_id)) allowed = false;
      if (body.p_assignment_id && !assignmentIds.has(body.p_assignment_id)) allowed = false;
      if (body.p_user_id && body.p_user_id !== ids.courier) allowed = false;
      if (body.p_agent_user_id && body.p_agent_user_id !== ids.courier) allowed = false;
      if (body.p_merchant_id && body.p_merchant_id !== ids.store) allowed = false;
      if (body.p_file_path && !body.p_file_path.startsWith(ids.courier + '/')) allowed = false;
    } else if (method === 'POST' && url.pathname.startsWith(`/storage/v1/object/courier-kyc/${ids.courier}/`) && page?.role === 'courier') allowed = true;
    else if (method === 'POST' && url.pathname.startsWith(`/storage/v1/object/sign/courier-kyc/${ids.courier}/`) && page?.role === 'admin') allowed = true;
  }
  if (allowed) { requests.push({ source: 'browser-real-http', role: page?.role, method, path: url.pathname }); await send('Fetch.continueRequest', { requestId }, sid); }
  else {
    if (url.origin === BACKEND || [SITE, MERCHANT].includes(url.origin)) safetyErrors.push({ role: page?.role, method, path: url.pathname });
    await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sid);
  }
}
async function openOrder(orderId = ids.order) {
  await go(pages.merchant, MERCHANT + '/orders');
  await ready(pages.merchant, `!!document.querySelector('.btn-view[data-id="${orderId}"]')`, 'merchant', 'actual merchant orders list contains the fixture');
  await click(pages.merchant, `.btn-view[data-id="${orderId}"]`);
  await ready(pages.merchant, `!!document.querySelector('.modal-overlay .order-detail-grid')`, 'merchant', 'actual order-details dialog opens');
}
async function merchantStage(next) {
  await openOrder(); await click(pages.merchant, `[data-next="${next}"]`);
  await ready(pages.merchant, `!document.querySelector('.modal-overlay')`, 'merchant', `merchant submits ${next} from the order dialog`);
  const order = await readOrder(), sub = await readSuborder();
  check('handoff', `parent and single-store shipment both become ${next}`, order?.status === next && sub?.status === next,
    { parent: order?.status, shipment: sub?.status });
}
async function refreshCourier() {
  await click(pages.courier, '[data-courier-action="refresh"]');
  await ready(pages.courier, `!document.querySelector('[data-courier-action="refresh"]').disabled`, 'courier', 'courier refresh finishes');
}
async function refreshTracking() {
  await click(pages.customer, '[data-courier-refresh]');
  await ready(pages.customer, `!document.querySelector('[data-courier-refresh]').disabled`, 'customer', 'customer refresh finishes');
}
async function milestone(next) {
  await click(pages.courier, `[data-milestone="${next}"]`);
  await wait(pages.courier, `!document.querySelector('[data-milestone="${next}"]')||!!document.querySelector('.courier-error:not([hidden])')`);
  const current = (await workspace()).jobs.find((j) => j.order_id === ids.order);
  check('courier', `${next} persists through the real RPC`, current?.courier_milestone === next,
    { current: current?.courier_milestone, error: await ev(pages.courier, `document.querySelector('.courier-error:not([hidden])')?.textContent||''`) });
  return current?.courier_milestone === next;
}
async function sample(latitude, longitude) {
  const before = requests.filter((r) => r.role === 'courier' && r.path === '/rest/v1/rpc/courier_record_location').length;
  await ev(pages.courier, `window.__journeySample(${latitude},${longitude})`);
  const until = Date.now() + 25000;
  while (Date.now() < until) {
    if (requests.filter((r) => r.role === 'courier' && r.path === '/rest/v1/rpc/courier_record_location').length > before
      && (await successful('admin', 'get_delivery_tracking', { p_order_id: ids.order }))[0]?.location?.latitude === latitude) return true;
    await pause(200);
  }
  return false;
}

mkdirSync(OUT, { recursive: true });
try {
  // Refuse manual as well as runner retries against a previously consumed set.
  const fixtureDirectory = path.dirname(process.env.GOKEYA_DELIVERY_FIXTURE);
  if (RESUME) assert.equal(JSON.parse(readFileSync(path.join(fixtureDirectory, 'journey-started.json'))).fixtureRun, fixture.run);
  // The original interrupted run used this legacy marker. Never let a renamed
  // marker accidentally authorise replay of an already consumed resume mode.
  if (RESUME === 'after-gps-consent') {
    try { readFileSync(path.join(fixtureDirectory, 'journey-resume-started.json')); throw new Error('Original consent resume already consumed'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  writeFileSync(path.join(path.dirname(process.env.GOKEYA_DELIVERY_FIXTURE), RESUME ? `journey-resume-${RESUME}.json` : 'journey-started.json'),
    JSON.stringify({ startedAt: started, fixtureRun: fixture.run }) + '\n', { flag: 'wx', mode: 0o600 });
  for (const [role, actor] of Object.entries(actors)) {
    const response = await fetch(`${BACKEND}/auth/v1/token?grant_type=password`, { method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: actor.email, password: actor.password }), signal: AbortSignal.timeout(25000) });
    const session = await response.json();
    assert.ok(response.ok && session.user?.id === actor.id, `Real ${role} fixture Auth login (${response.status})`);
    sessions[role] = { ...session, expires_at: session.expires_at * 1000 };
    check('authentication', `real Auth creates a distinct ${role} session`, true);
  }
  const prepared = JSON.parse(readFileSync(process.env.GOKEYA_TEST_SESSIONS || '/tmp/paxi_test_sessions.json', 'utf8'));
  sessions.admin = { ...prepared.admin, user: prepared.admin.user || { id: prepared.admin.user_id } };
  const claims = JSON.parse(Buffer.from(sessions.admin.access_token.split('.')[1], 'base64url').toString());
  assert.equal(claims.aal, 'aal2'); assert.ok(claims.exp * 1000 > Date.now() + 300000, 'Fresh real reviewer MFA session required');
  check('authentication', 'reviewer uses existing real MFA session, not a forged role', true);
  if (!RESUME) {
    const initial = await workspace();
    check('onboarding', 'courier begins with no profile or assignments', initial.profile === null && initial.documents.length === 0 && initial.jobs.length === 0);
    check('security', 'anonymous courier details are refused', !(await http('courier', 'rest/v1/rpc/courier_get_workspace', { body: {}, anonymous: true })).ok);
    check('security', 'unapproved courier cannot become available', !(await rpc('courier', 'courier_set_availability', { p_available: true })).ok);
    check('security', 'customer cannot reveal OTP before dispatch', !(await rpc('customer', 'customer_get_delivery_otp', { p_order_id: ids.order })).ok);
  } else {
    const state = await workspace(), job = state.jobs.find((j) => j.order_id === ids.order);
    assert.equal(state.profile?.verification_status, 'approved');
    assert.equal(state.documents.length, 3);
    assert.equal(state.jobs.length, 1);
    assert.equal(job?.courier_milestone, 'accepted');
    if (RESUME === 'after-gps-clock-diagnostic') assert.ok(job.location_revoked_at, 'Clock diagnostic ended with server revocation');
    assert.equal((await readOrder()).status, CODE_DIAGNOSTIC ? 'out_for_delivery' : 'paid');
    assert.equal((await readSuborder()).status, 'paid');
    assignmentId = job.assignment_id; assignmentIds.add(assignmentId);
    check('recovery', 'inspected interruption state matches exactly; onboarding/approval/assignment are not replayed', true);
  }
  assert.ok(Math.abs(syntheticClockOffset) < 25000, 'Synthetic GPS timestamp calibration exceeds the existing freshness window');
  check('gps', 'declared synthetic GPS timestamps calibrated from real server Date; production freshness rules unchanged', true, { offsetMs: syntheticClockOffset });

  profileDirectory = mkdtempSync('/tmp/opencode/gokeya-real-delivery-browser-');
  const port = Number(process.env.GOKEYA_CDP_PORT || 9765);
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDirectory}`, 'about:blank'], { stdio: 'ignore', detached: true });
  let version;
  for (let n = 0; n < 100 && !version; n++) { try { version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()); } catch { /* startup */ } if (!version) await pause(250); }
  assert.ok(version, 'Chromium did not start');
  ws = new WebSocket(version.webSocketDebuggerUrl); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) { const p = pending.get(message.id); if (p) { clearTimeout(p.timer); pending.delete(message.id); message.error ? p.reject(new Error(message.error.message)) : p.resolve(message.result || {}); } }
    else if (message.method === 'Fetch.requestPaused') void gate(message).catch((e) => { safetyErrors.push({ message: safeMessage(e.message) }); void send('Fetch.failRequest', { requestId: message.params.requestId, errorReason: 'BlockedByClient' }, message.sessionId).catch(() => {}); });
    else if (message.method === 'Network.loadingFailed' && !message.params.errorText?.includes('BLOCKED_BY_CLIENT') && !message.params.canceled) networkFailures.push({ role: Object.values(pages).find((p) => p.sessionId === message.sessionId)?.role, reason: message.params.errorText });
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(safeMessage(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text));
    else if (message.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true }, message.sessionId);
  };
  if (!CODE_DIAGNOSTIC) {
  courier = await createPage('courier', SITE, '/courier', 'paxi-auth-session');
  if (!RESUME) {
  await ready(courier, `!!document.querySelector('[data-courier-form="profile"]')`, 'onboarding', 'real courier page loads its profile form');
  await ev(courier, `for(const [name,value]of Object.entries({display_name:'Synthetic Journey Courier',phone_number:'0000000000',vehicle_type:'motorcycle',service_area:'Synthetic Area',residential_address:'Synthetic residence; not a real home'}))document.querySelector('[name="'+name+'"]').value=value;document.querySelector('[data-courier-form="profile"]').requestSubmit()`);
  await ready(courier, `!!document.querySelector('[data-courier-form="document"]')`, 'onboarding', 'profile is saved by the actual application');
  await click(courier, '[data-courier-action="submit-kyc"]');
  await ready(courier, `document.querySelector('.courier-error')?.textContent.includes('required')`, 'onboarding', 'server refuses incomplete application through UI');
  for (const type of ['government_id', 'selfie', 'drivers_licence']) {
    await ev(courier, `(()=>{const input=document.querySelector('[data-document-type="${type}"] input');const raw=Uint8Array.from(atob(${JSON.stringify(PNG)}),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([raw],'synthetic-test-only.png',{type:'image/png'}));input.files=dt.files;input.form.requestSubmit()})()`);
    await ready(courier, `document.querySelector('[data-document-type="${type}"]')?.closest('.courier-document').querySelector('small')?.textContent==='Private evidence attached'&&!document.querySelector('[data-courier-action="submit-kyc"]').disabled`, 'storage', `${type}: real PNG bytes uploaded and attached`);
  }
  const evidence = (await workspace()).documents; assert.equal(evidence.length, 3); signedPath = evidence[0].file_path;
  for (const role of ['merchant', 'customer', 'stranger']) {
    const docs = await http(role, `rest/v1/courier_kyc_documents?courier_user_id=eq.${ids.courier}`, { method: 'GET' });
    const sign = await http(role, `storage/v1/object/sign/courier-kyc/${signedPath}`, { body: { expiresIn: 60 } });
    check('security', `${role} cannot read or sign courier identity evidence`, docs.ok && docs.data.length === 0 && !sign.ok);
  }
  check('security', 'private identity evidence has no public download', !(await http('courier', `storage/v1/object/public/courier-kyc/${signedPath}`, { method: 'GET', anonymous: true })).ok);
  await click(courier, '[data-courier-action="submit-kyc"]');
  await ready(courier, `document.querySelector('.courier-badge')?.textContent==='pending'`, 'review', 'actual courier application enters pending review');
  check('review', 'pending application is locked and cannot accept deliveries', await ev(courier, `document.querySelector('fieldset').disabled&&!document.querySelector('[data-milestone]')&&!document.querySelector('[data-courier-form="document"]')`));
  const admin = await createPage('admin', SITE, '/admin/couriers', 'paxi-auth-session');
  await ready(admin, `!!document.querySelector('[data-review-documents="${ids.courier}"]')`, 'review', 'MFA reviewer sees the real pending courier');
  await click(admin, `[data-review-documents="${ids.courier}"]`);
  await ready(admin, `document.querySelectorAll('[data-courier-review="${ids.courier}"] [data-view-document]').length===3`, 'review', 'reviewer loads the three private evidence records');
  await click(admin, `[data-courier-review="${ids.courier}"] [data-view-document]`);
  await ready(admin, `!!document.querySelector('.courier-private-link')`, 'storage', 'reviewer receives a real signed link');
  signedLink = await ev(admin, `document.querySelector('.courier-private-link').href`);
  const signUrl = new URL(signedLink); assert.equal(signUrl.origin, BACKEND);
  const linkClaims = JSON.parse(Buffer.from(signUrl.searchParams.get('token').split('.')[1], 'base64url').toString()); signedExpiry = linkClaims.exp * 1000;
  check('storage', 'signed link lifetime is 60 seconds', linkClaims.exp - linkClaims.iat === 60);
  const download = await fetch(signedLink, { signal: AbortSignal.timeout(25000) });
  check('storage', 'signed-link download returns the exact uploaded PNG bytes', download.ok && createHash('sha256').update(Buffer.from(await download.arrayBuffer())).digest('hex') === bytesHash);
  await ev(admin, `document.querySelector('[data-review-form="${ids.courier}"]').requestSubmit()`);
  await ready(admin, `!document.querySelector('[data-courier-review="${ids.courier}"]')&&!document.querySelector('.courier-error')`, 'review', 'reviewer approval persists through the real decision form');
  await refreshCourier();
  await ready(courier, `!!document.querySelector('[data-courier-form="availability"]')`, 'availability', 'approved courier receives availability controls');
  await ev(courier, `document.querySelector('[data-courier-form="availability"]').requestSubmit()`);
  await ready(courier, `document.querySelector('[data-courier-form="availability"] button')?.textContent==='Refresh availability'&&!document.querySelector('[data-courier-form="availability"] button').disabled`, 'availability', 'courier becomes available without GPS');
  const directory = await successful('merchant', 'merchant_find_couriers', { p_merchant_id: ids.store, p_query: 'Synthetic Journey Courier' });
  check('availability', 'preference directory exposes no KYC/address/precise coordinates', directory.length === 1 && directory[0].distance_km === null && Object.keys(directory[0]).sort().join() === ['user_id','display_name','vehicle_type','service_area','distance_km','availability_expires_at'].sort().join());
  check('availability', 'nearby filter excludes couriers without an approximate location', (await successful('merchant', 'merchant_find_couriers', { p_merchant_id: ids.store, p_nearby_only: true })).length === 0);
  check('availability', 'availability alone never records precise GPS', !requests.some((r) => r.path === '/rest/v1/rpc/courier_record_location'));
  await ev(courier, `document.querySelector('[name="share_area"]').checked=true;document.querySelector('[data-courier-form="availability"]').requestSubmit()`);
  await ready(courier, `!document.querySelector('[data-courier-form="availability"] button').disabled`, 'availability', 'optional approximate-area availability completes');
  const nearby = await successful('merchant', 'merchant_find_couriers', { p_merchant_id: ids.store, p_nearby_only: true });
  check('availability', 'merchant receives an approximate distance from the server', nearby.length === 1 && typeof nearby[0].distance_km === 'number');
  await createPage('merchant', MERCHANT, '/orders', 'paxi-merchant-session');
  await openOrder();
  await ready(pages.merchant, `!!document.querySelector('#merchant-courier-selector [data-choose-courier]')`, 'assignment', 'courier selector mounts inside the real merchant order dialog');
  await click(pages.merchant, `[data-choose-courier="${ids.courier}"]`);
  await ready(pages.merchant, `document.querySelector('#merchant-courier-selector')?.textContent.includes('already assigned')`, 'assignment', 'merchant assigns courier from the real order dialog');
  let job = (await workspace()).jobs[0]; assert.ok(job?.assignment_id); assignmentId = job.assignment_id;
  assignmentIds.add(assignmentId);
  check('assignment', 'assignment belongs to the intended courier and order', job.order_id === ids.order && job.status === 'assigned');
  check('privacy', 'before acceptance courier has pickup but no customer contact/address', Boolean(job.pickup_address) && job.customer_phone === null && job.delivery_address === null && job.customer_name === null);
  check('assignment', 'busy courier disappears from merchant selection', (await successful('merchant', 'merchant_find_couriers', { p_merchant_id: ids.store, p_query: 'Synthetic Journey Courier' })).length === 0);
  check('security', 'unrelated signed-in user cannot track the order', !(await rpc('stranger', 'get_delivery_tracking', { p_order_id: ids.order })).ok);
  check('security', 'unrelated user cannot accept the courier assignment', !(await rpc('stranger', 'courier_update_milestone', { p_assignment_id: assignmentId, p_milestone: 'accepted' })).ok);
  customer = await createPage('customer', SITE, `/delivery-track?ref=${encodeURIComponent(fixture.reference)}`, 'paxi-auth-session');
  await ready(customer, `!!document.querySelector('[data-shipment="${assignmentId}"]')`, 'customer', 'separate customer session sees the actual assigned courier');
  await refreshCourier(); await milestone('accepted');
  job = (await workspace()).jobs[0];
  check('privacy', 'acceptance reveals only the required synthetic recipient details', job.customer_phone === '0000000000' && job.delivery_address === 'Synthetic destination; not a real home' && !JSON.stringify(job).includes('otp'));
  check('security', 'collection is refused until merchant marks the package ready', !(await rpc('courier', 'courier_update_milestone', { p_assignment_id: assignmentId, p_milestone: 'package_collected' })).ok);
  check('security', 'courier cannot mark delivery complete', !(await rpc('courier', 'courier_update_milestone', { p_assignment_id: assignmentId, p_milestone: 'delivered' })).ok && !(await rpc('courier', 'delivery_end', { p_assignment_id: assignmentId })).ok);
  } else {
    await ready(courier, `!!document.querySelector('[data-courier-job="${assignmentId}"]')`, 'recovery', 'courier reloads their existing accepted assignment');
    await createPage('merchant', MERCHANT, '/orders', 'paxi-merchant-session');
    customer = await createPage('customer', SITE, `/delivery-track?ref=${encodeURIComponent(fixture.reference)}`, 'paxi-auth-session');
    await ready(customer, `!!document.querySelector('[data-shipment="${assignmentId}"]')`, 'recovery', 'customer reloads the existing assigned shipment');
    if (await ev(courier, `!!document.querySelector('[data-courier-action="stop-gps"]')`)) {
      await click(courier, '[data-courier-action="stop-gps"]');
      await ready(courier, `!document.querySelector('[data-courier-action="stop-gps"]')`, 'recovery', 'courier explicitly revokes consent left by the interrupted browser');
    }
  }
  await send('Page.bringToFront', {}, courier.sessionId);
  check('gps', 'courier browser really is visible before starting foreground GPS', await ev(courier, '!document.hidden'));
  await click(courier, '[data-courier-action="start-gps"]');
  await ready(courier, `document.querySelector('.courier-error')?.textContent.includes('consent first')`, 'gps', 'actual GPS control requires explicit consent');
  await ev(courier, `document.querySelector('[data-gps-consent]').checked=true`); await click(courier, '[data-courier-action="start-gps"]');
  await ready(courier, `!!window.__journeyPosition&&!document.querySelector('[data-courier-action="start-gps"]')`, 'gps', 'consent starts declared synthetic GPS callbacks with real RPC transport');
  // start() obtains and uploads one post-consent reading before watchPosition.
  // Honour its real ten-second client throttle, not just the server's five seconds.
  await pause(10500);
  check('gps', 'pre-collection synthetic callback reaches staging', await sample(6.5123, 3.3123));
  const pre = await shipment();
  check('privacy', 'customer cannot see travel to pickup', pre.location_state === 'awaiting_collection' && pre.location === null && pre.trail.length === 0);
  const ops = (await successful('admin', 'get_delivery_tracking', { p_order_id: ids.order }))[0];
  check('privacy', 'MFA operations can see a consented pre-collection sample', ops.location_state === 'live' && ops.location?.latitude === 6.5123);
  for (const stage of ['accepted', 'preparing', 'ready_for_delivery']) await merchantStage(stage);
   collected = await milestone('package_collected');
  if (!collected) {
    // Keep the reproduced collection failure. Independently exercise the existing
    // customer-code button after merchant dispatch; never pretend collection passed.
    await merchantStage('out_for_delivery');
  } else {
    check('handoff', 'collection moves parent and single-store shipment out for delivery', (await readOrder()).status === 'out_for_delivery' && (await readSuborder()).status === 'out_for_delivery');
    const post = await shipment();
    check('privacy', 'collection does not expose pre-collection GPS history', post.location === null && post.trail.length === 0);
    await pause(10500);
    check('gps', 'post-collection synthetic callback reaches staging', await sample(6.514, 3.314));
    await refreshTracking();
    await ready(customer, `!!document.querySelector('.courier-trail')`, 'customer', 'customer displays the actual post-collection sample');
    const tracking = await shipment();
    check('privacy', 'customer trail contains only post-collection samples', tracking.location?.latitude === 6.514 && tracking.trail.every((p) => p.latitude !== 6.5123));
    check('customer', 'tracking labels the schematic honestly and invents no ETA', await ev(customer, `/schematic, not a street map/.test(document.querySelector('.courier-tracking').textContent)`));
    for (const next of ['on_the_way', 'arriving']) {
      await milestone(next); await refreshTracking();
      check('customer', `customer receives the persisted ${next} milestone`, await ev(customer, `document.querySelector('.courier-shipment .courier-badge')?.textContent===${JSON.stringify(next.replaceAll('_', ' '))}`));
    }
    await click(courier, '[data-courier-action="stop-gps"]');
    await ready(courier, `document.querySelector('[data-gps-status]')?.textContent==='Location sharing is off.'`, 'gps', 'courier stop confirms revocation and clears the callback');
    await refreshTracking();
    check('privacy', 'revocation removes the customer trail and all coordinates', (await shipment()).location === null && await ev(customer, `!document.querySelector('.courier-trail')&&!document.querySelector('a[href*="openstreetmap"]')`));
    check('security', 'staging refuses GPS ingestion after revocation', !(await rpc('courier', 'courier_record_location', { p_assignment_id: assignmentId, p_latitude: 6.5, p_longitude: 3.3, p_accuracy: 12, p_captured_at: new Date().toISOString() })).ok);
  }
  }
  if (CODE_DIAGNOSTIC) customer = await createPage('customer', SITE, '/account', 'paxi-auth-session');
  else await go(customer, SITE + '/account');
  await ready(customer, `!!document.querySelector('[data-section="orders"]')`, 'completion', 'customer account navigation loads');
  await click(customer, '[data-section="orders"]');
  await ready(customer, `!!document.querySelector('[data-action="reveal-otp"][data-order="${ids.order}"]')`, 'completion', 'customer order card exposes the code button only after dispatch');
  await click(customer, `[data-action="reveal-otp"][data-order="${ids.order}"]`);
  const codeVisible = await wait(customer, `!!document.querySelector('[data-otp-box="${ids.order}"] .cd-otp-code')`, 25000);
  check('completion', 'customer reveals their own real delivery code through the actual button', codeVisible);
  if (codeVisible && collected) {
    const code = await ev(customer, `document.querySelector('[data-otp-box="${ids.order}"] .cd-otp-code').textContent.trim()`);
    assert.match(code, /^\d{6}$/); // Never print/store the value or capture this screen.
    check('security', 'merchant cannot read the customer-only code RPC', !(await rpc('merchant', 'customer_get_delivery_otp', { p_order_id: ids.order })).ok);
    check('security', 'courier cannot use the merchant confirmation RPC', !(await rpc('courier', 'merchant_confirm_delivery_otp', { p_order_id: ids.order, p_otp: code })).ok);
    const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
    await openOrder();
    await ev(pages.merchant, `document.querySelector('#delivery-otp').value=${JSON.stringify(wrong)};document.querySelector('#otp-form').requestSubmit()`);
    await ready(pages.merchant, `document.querySelector('#toast')?.textContent.includes('incorrect')&&!document.querySelector('#otp-form button').disabled`, 'completion', 'incorrect code shows an error and does not close the order');
    check('completion', 'wrong code does not deliver the order', (await readOrder()).status === 'out_for_delivery');
    await ev(pages.merchant, `document.querySelector('#delivery-otp').value=${JSON.stringify(code)};document.querySelector('#otp-form').requestSubmit()`);
    await ready(pages.merchant, `!document.querySelector('.modal-overlay')&&document.querySelector('#order-table-body')?.textContent.includes('delivered')`, 'completion', 'merchant verifies the customer code in the actual dialog');
    const done = await shipment(), sub = await readSuborder();
    check('completion', 'verified delivery completes the courier assignment', (await readOrder()).status === 'delivered' && done.status === 'completed' && done.courier_milestone === 'delivered');
    check('completion', 'single-store shipment records verified delivery and waiting-period timestamp', sub.status === 'delivered' && Boolean(sub.delivered_at) && Boolean(sub.payout_eligible_at));
    check('accounting', 'delivery does not change the confirmed merchant-paid five-percent split', sub.commission_kobo === 50000 && sub.merchant_net_kobo === 950000 && (await readOrder()).total_kobo === 1000000);
    check('completion', 'reusing the confirmed code is refused', !(await rpc('merchant', 'merchant_confirm_delivery_otp', { p_order_id: ids.order, p_otp: code })).ok);
    await refreshCourier();
    const job = (await workspace()).jobs.find((j) => j.order_id === ids.order);
    check('privacy', 'completed courier job removes recipient and pickup details', job.customer_phone === null && job.delivery_address === null && job.pickup_address === null && job.customer_name === null);
    check('privacy', 'completed customer tracking has no GPS or history', done.location_state === 'inactive' && done.location === null && done.trail.length === 0);
    await go(customer, SITE + `/delivery-track?ref=${encodeURIComponent(fixture.reference)}`);
    await ready(customer, `document.querySelector('.courier-shipment .courier-badge')?.textContent==='delivered'`, 'customer', 'customer tracking displays confirmed delivery, not an unverified courier claim');
    await successful('courier', 'courier_set_availability', { p_available: true });
    const race = await Promise.all([ids.cancel_order, ids.race_order].map((p_order_id) => rpc('merchant', 'merchant_assign_courier', { p_order_id, p_agent_user_id: ids.courier })));
    check('concurrency', 'two concurrent real assignment requests produce exactly one winner', race.filter((r) => r.ok).length === 1 && race.filter((r) => !r.ok).length === 1);
    const wonIndex = race.findIndex((r) => r.ok); assert.notEqual(wonIndex, -1);
    const wonOrder = [ids.cancel_order, ids.race_order][wonIndex], wonAssignment = race[wonIndex].data;
    assignmentIds.add(wonAssignment);
    await openOrder(wonOrder); await click(pages.merchant, '[data-next="cancelled"]');
    await ready(pages.merchant, `!document.querySelector('.modal-overlay')`, 'cancellation', 'merchant cancellation is submitted from the actual order dialog');
    const cancelled = (await successful('customer', 'get_delivery_tracking', { p_order_id: wonOrder }))[0];
    check('cancellation', 'cancelled order closes its assignment and hides GPS', cancelled.assignment_id === wonAssignment && cancelled.status === 'cancelled' && cancelled.location_state === 'inactive' && cancelled.location === null);
    check('cancellation', 'cancelled courier cannot accept or continue', !(await rpc('courier', 'courier_update_milestone', { p_assignment_id: wonAssignment, p_milestone: 'accepted' })).ok);
  } else check('completion', 'end-to-end completion is blocked by the reproduced preceding defect', false, { collectionPassed: collected, customerCodeButtonPassed: codeVisible });
  if (signedLink) {
    if (Date.now() <= signedExpiry + 2000) await pause(signedExpiry + 2100 - Date.now());
    const expired = await fetch(signedLink, { signal: AbortSignal.timeout(25000) });
    check('storage', 'expired reviewer link can no longer download the bytes', !expired.ok, { status: expired.status });
  }
  check('safety', 'no unknown browser write was allowed', safetyErrors.length === 0, safetyErrors);
  check('safety', 'no browser runtime exceptions', exceptions.length === 0, exceptions);
} catch (error) {
  check('execution', 'delivery journey reached its final checks', false, safeMessage(error.message));
  for (const [role, page] of Object.entries(pages)) {
    const diagnostic = await ev(page, `({path:location.pathname,title:document.title,text:document.body.innerText.replace(/\\b\\d{6}\\b/g,'[code redacted]').slice(0,5500)})`).catch(() => null);
    if (diagnostic) writeFileSync(path.join(OUT, `failure-${role}.json`), JSON.stringify(diagnostic, null, 2) + '\n');
  }
} finally {
  const summary = { startedAt: started, completedAt: new Date().toISOString(), fixtureRun: fixture.run,
    resumePoint: RESUME || null,
    scope: 'Real staging Auth/REST/Storage and actual UI in separate browser contexts. Explicitly synthetic PNG evidence, GPS callbacks and privileged paid-order fixtures. No provider payment, physical identity or physical GPS verification.',
    counts: { total: results.length, passed: results.filter((r) => r.okay).length, failed: results.filter((r) => !r.okay).length },
    results, requests, safetyErrors, networkFailures, exceptions,
    cleanup: 'Operator must execute guarded detach.sql, delete only fixture bytes via Storage API, then execute guarded cleanup.sql and compare fingerprints. This report is not cleanup evidence.' };
  writeFileSync(path.join(OUT, 'delivery-journey-report.json'), JSON.stringify(summary, null, 2) + '\n');
  if (ws?.readyState === WebSocket.OPEN) await send('Browser.close').catch(() => {});
  ws?.close();
  if (chrome?.pid) {
    try { process.kill(-chrome.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    await pause(600);
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
  }
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Browser test finished')); } pending.clear();
  if (profileDirectory) rmSync(profileDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  // Keep only the courier fixture session privately for Storage cleanup, never
  // copy real admin sessions or any token into the public evidence directory.
  if (sessions.courier) writeFileSync(path.join(path.dirname(process.env.GOKEYA_DELIVERY_FIXTURE), 'courier-session.json'), JSON.stringify(sessions.courier), { mode: 0o600 });
  console.log(`Delivery journey: ${summary.counts.passed}/${summary.counts.total} PASS; ${summary.counts.failed} FAIL — ${OUT}`);
  process.exitCode = summary.counts.failed || safetyErrors.length ? 1 : 0;
}
