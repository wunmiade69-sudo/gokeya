#!/usr/bin/env node
/* Synthetic browser contract tests. ALL Supabase traffic is intercepted;
 * no KYC file, GPS ping, payment, profile or assignment reaches staging.
 * Execute through tool/run_test_suite.sh under the shared exclusive lock.
 * This is not evidence of device GPS, real uploads, RLS or actual KYC review. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const SITE = 'http://127.0.0.1:8788', MERCHANT = 'http://127.0.0.1:8789';
const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-courier-frontend-20261205/browser', `courier-attempt${process.env.GOKEYA_TEST_ATTEMPT || '1'}`);
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9745);
const ID = 'eeeeeeee-1111-4111-8111-111111111111', JOB = 'eeeeeeee-2222-4222-8222-222222222222';
const REVIEWER = 'eeeeeeee-6666-4666-8666-666666666666';
const ORDER = 'eeeeeeee-3333-4333-8333-333333333333', STORE = 'eeeeeeee-4444-4444-8444-444444444444';
const FILE = `${ID}/eeeeeeee-5555-4555-8555-555555555555.jpg`;
const results = [], requests = [], safetyErrors = [], exceptions = [], screenshots = [];
let model = { profile: null, documents: [], jobs: [], available: false, trail: [], denyTracking: false, staleTracking: false, refuseReview: false, malformedTracking: false, holdTracking: false };
let heldTrackingRequest = null;
let ws, chrome, profileDirectory, sequence = 0;
const pending = new Map();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const date = () => new Date().toISOString();
const session = { access_token: `synthetic.${Buffer.from(JSON.stringify({ sub: ID, aal: 'aal2', role: 'authenticated' })).toString('base64url')}.not-a-valid-signature`, refresh_token: 'synthetic-not-a-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: ID, email: 'courier-qa@example.invalid', user_metadata: { full_name: 'Courier QA' } } };
const reviewSession = { ...session, access_token: `synthetic.${Buffer.from(JSON.stringify({ sub: REVIEWER, aal: 'aal2', role: 'authenticated' })).toString('base64url')}.not-a-valid-signature`, user: { id: REVIEWER, email: 'reviewer-qa@example.invalid', user_metadata: { full_name: 'Reviewer QA' } } };
function check(label, okay, detail) { results.push({ label, okay: Boolean(okay), ...(detail === undefined ? {} : { detail }) }); console.log(`${okay ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${JSON.stringify(detail)}` : ''}`); }
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP ${method} timed out`)); }, 45000);
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description || answer.exceptionDetails.text);
  return answer.result?.value;
}
async function wait(expression, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await ev(expression).catch(() => false)) return true; await pause(100); }
  return false;
}
async function requireReady(expression, label) { const okay = await wait(expression); check(label, okay); if (!okay) throw new Error(`${label} did not become ready`); }
async function go(url) { await send('Page.navigate', { url }); }
async function click(selector) { assert.equal(await ev(`(() => { const node=document.querySelector(${JSON.stringify(selector)}); if(!node || node.disabled) return false; node.click(); return true; })()`), true, `Clickable ${selector}`); }
async function reply(requestId, body, status = 200) { await send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: Buffer.from(JSON.stringify(body)).toString('base64') }); }

function profileRow() { return { user_id: ID, full_name: 'Courier QA', display_name: 'Courier QA', username: 'courier_qa', account_status: 'active', phone_number: '+2340000000000' }; }
function tracking() {
  if (!model.jobs.length) return [];
  const job = model.jobs[0], consenting = job.location_consent_at && !job.location_revoked_at;
  const collected = Boolean(job.collected_at);
  const live = consenting && collected && model.trail.length && !model.staleTracking;
  return [{ ...job, merchant_name: 'Synthetic QA Store', courier_name: 'Courier QA', location_state: !consenting ? 'not_shared' : !collected ? 'awaiting_collection' : live ? 'live' : 'stale', location: live ? model.trail.at(-1) : null, trail: live ? model.trail : [] }];
}
async function intercept(params) {
  const { requestId, request } = params, url = new URL(request.url), method = request.method;
  if (url.origin === SITE || url.origin === MERCHANT) {
    if (method !== 'GET' && method !== 'HEAD') { safetyErrors.push({ target: 'local', method, path: url.pathname }); await reply(requestId, { message: 'Unexpected local write blocked' }, 403); return; }
    if (url.pathname === '/api/config') {
      await reply(requestId, { supabaseUrl: BACKEND, supabaseAnonKey: 'synthetic-public-key', merchantDashboardUrl: MERCHANT, siteUrl: SITE }); return;
    }
    await send('Fetch.continueRequest', { requestId }); return;
  }
  if (url.origin !== BACKEND) { await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); return; }
  if (method === 'OPTIONS') { await reply(requestId, {}); return; }
  const rpc = url.pathname.startsWith('/rest/v1/rpc/') ? url.pathname.split('/').at(-1) : '';
  let body = {}; try { body = JSON.parse(request.postData || '{}'); } catch (_) {}
  requests.push({ method, path: url.pathname, ...(rpc ? { rpc } : {}) });
  if (method === 'GET') {
    if (url.pathname === '/rest/v1/user_profiles') await reply(requestId, [profileRow()]);
    else if (url.pathname === '/rest/v1/staff_roles') await reply(requestId, [{ role: 'admin' }]);
    else if (url.pathname === '/rest/v1/courier_profiles') {
      const filter = url.searchParams.get('verification_status');
      await reply(requestId, model.profile && (!filter || filter === `eq.${model.profile.verification_status}`) ? [model.profile] : []);
    }
    else if (url.pathname === '/rest/v1/courier_kyc_documents') await reply(requestId, model.documents);
    else if (url.pathname === '/rest/v1/delivery_assignments') await reply(requestId, model.jobs.map((job) => ({ ...job, agent_user_id: ID, created_at: job.assigned_at })));
    else if (url.pathname === '/rest/v1/delivery_location_pings') await reply(requestId, model.trail.map((p) => ({ ...p, lat: p.latitude, lng: p.longitude, assignment_id: JOB, agent_user_id: ID })));
    else if (url.pathname === '/rest/v1/orders') await reply(requestId, [{ order_id: ORDER, public_reference: 'SYNTHETIC-DELIVERY', merchant_id: STORE, customer_user_id: ID, customer_full_name: 'Synthetic recipient', fulfilment_method: 'delivery', status: 'ready_for_delivery', state: 'Lagos', lga: 'Synthetic area' }]);
    else if (url.pathname === '/rest/v1/merchants') await reply(requestId, [{ merchant_id: STORE, display_name: 'Synthetic QA Store', business_name: 'Synthetic QA Store', verification_status: 'approved' }]);
    else await reply(requestId, []);
    return;
  }
  if (method === 'POST' && url.pathname === `/storage/v1/object/sign/courier-kyc/${FILE}`) { await reply(requestId, { signedURL: `/object/sign/courier-kyc/${FILE}?token=synthetic-not-a-real-link` }); return; }
  if (method === 'POST' && url.pathname.startsWith(`/storage/v1/object/courier-kyc/${ID}/`)) { await reply(requestId, { Key: 'synthetic-upload-intercepted' }); return; }
  if (method === 'POST' && rpc) {
    if (rpc === 'is_staff') { await reply(requestId, true); return; }
    if (rpc === 'courier_get_workspace') { await reply(requestId, { profile: model.profile, documents: model.documents, jobs: model.jobs }); return; }
    if (rpc === 'courier_save_profile') {
      model.profile = { user_id: ID, ...Object.fromEntries(Object.entries(body).map(([key, value]) => [key.replace(/^p_/, ''), value])), verification_status: 'draft' };
      await reply(requestId, model.profile); return;
    }
    if (rpc === 'courier_attach_document') {
      model.documents = [...model.documents.filter((d) => d.document_type !== body.p_document_type), { document_type: body.p_document_type, file_path: FILE }];
      await reply(requestId, { attached: true }); return;
    }
    if (rpc === 'courier_submit_kyc') { model.profile.verification_status = 'pending'; await reply(requestId, true); return; }
    if (rpc === 'admin_review_courier') {
      if (!model.refuseReview) model.profile.verification_status = body.p_status;
      await reply(requestId, !model.refuseReview); return;
    }
    if (rpc === 'courier_set_availability') { model.available = body.p_available; model.profile.is_available = body.p_available; model.profile.availability_expires_at = new Date(Date.now() + 1800000).toISOString(); await reply(requestId, true); return; }
    if (rpc === 'merchant_find_couriers') { await reply(requestId, model.available ? [{ user_id: ID, display_name: 'Courier QA', service_area: 'Synthetic area', vehicle_type: 'bicycle', distance_km: body.p_nearby_only ? 1.2 : null }] : []); return; }
    if (rpc === 'merchant_assign_courier') {
      assert.equal(body.p_order_id, ORDER); assert.equal(body.p_agent_user_id, ID);
      model.jobs = [{ assignment_id: JOB, order_id: ORDER, merchant_id: STORE, public_reference: 'SYNTHETIC-DELIVERY', status: 'assigned', courier_milestone: 'assigned', assigned_at: date(), merchant_name: 'Synthetic QA Store', pickup_address: 'Synthetic pickup area', delivery_area: 'Synthetic recipient area' }]; model.available = false;
      await reply(requestId, JOB); return;
    }
    if (rpc === 'courier_update_milestone') {
      const job = model.jobs[0], expected = { assigned: 'accepted', accepted: 'package_collected', package_collected: 'on_the_way', on_the_way: 'arriving' }[job.courier_milestone];
      assert.equal(body.p_milestone, expected); job.courier_milestone = expected;
      job.status = expected === 'accepted' ? 'accepted' : 'in_progress';
      job[{ accepted: 'accepted_at', package_collected: 'collected_at', on_the_way: 'on_the_way_at', arriving: 'arriving_at' }[expected]] = date();
      await reply(requestId, true); return;
    }
    if (rpc === 'courier_set_tracking') {
      if (body.p_enabled) { model.jobs[0].location_consent_at = date(); model.jobs[0].location_revoked_at = null; }
      else model.jobs[0].location_revoked_at = date();
      await reply(requestId, true); return;
    }
    if (rpc === 'courier_record_location') {
      assert.ok(Date.parse(body.p_captured_at) >= Date.parse(model.jobs[0].location_consent_at) - 1000, 'location capture must belong to the current consent session');
      model.trail.push({ latitude: body.p_latitude, longitude: body.p_longitude, accuracy: body.p_accuracy, captured_at: body.p_captured_at }); await reply(requestId, true); return;
    }
    if (rpc === 'get_delivery_tracking') {
      if (model.holdTracking) { heldTrackingRequest = requestId; return; }
      await reply(requestId, model.denyTracking ? { message: 'Delivery is not available to this account.' } : model.malformedTracking ? null : tracking(), model.denyTracking ? 403 : 200); return;
    }
    const reads = new Set(['admin_platform_metrics', 'get_admin_metrics', 'admin_dashboard_metrics', 'get_financial_rules', 'get_payment_options']);
    if (reads.has(rpc)) { await reply(requestId, {}); return; }
  }
  safetyErrors.push({ method, path: url.pathname }); await reply(requestId, { message: 'Unrecognised synthetic request blocked; no real write allowed.' }, 403);
}
async function layout(label, viewport) {
  await send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: viewport.width < 600 });
  await pause(150);
  const value = await ev(`(() => ({ width:innerWidth, overflow:document.documentElement.scrollWidth>innerWidth+1,
    shortButtons:[...document.querySelectorAll('.courier-portal button,.courier-tracking button,.adel-head button')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').filter(n=>n.getBoundingClientRect().height<43.5).map(n=>({height:n.getBoundingClientRect().height})),
    unlabelled:[...document.querySelectorAll('.courier-portal input,.courier-portal select,.courier-tracking select,.courier-tracking textarea')].filter(n=>n.getClientRects().length&&!n.closest('label')&&!(n.id&&document.querySelector('label[for="'+n.id+'"]'))&&!n.getAttribute('aria-label')).length }))()`);
  check(`${label}: no horizontal overflow`, !value.overflow, value);
  check(`${label}: visible courier controls are at least 44px high`, value.shortButtons.length === 0);
  check(`${label}: form controls have labels`, value.unlabelled === 0);
  await ev('scrollTo(0,0)');
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const filename = path.join(OUT, `${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`);
  writeFileSync(filename, Buffer.from(image.data, 'base64')); screenshots.push(filename);
}
async function captureDetail(label, selector) {
  await ev(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
  await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const visible = await ev(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,viewport:innerHeight,visible:Math.min(r.bottom,innerHeight)-Math.max(r.top,64)}})()`);
  assert.ok(visible.visible >= Math.min(visible.height, 160), `${label}: requested detail must actually be visible before capture`);
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const filename = path.join(OUT, `${label}.png`);
  writeFileSync(filename, Buffer.from(image.data, 'base64')); screenshots.push(filename);
  writeFileSync(path.join(OUT, `${label}-viewport.json`), JSON.stringify(visible, null, 2) + '\n');
}

mkdirSync(OUT, { recursive: true });
try {
  profileDirectory = mkdtempSync('/tmp/opencode/gokeya-courier-browser-');
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDirectory}`, '--window-size=1366,900', 'about:blank'], { stdio: 'ignore', detached: true });
  let target;
  for (let i = 0; i < 100 && !target; i++) { try { target = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json())).find((t) => t.type === 'page'); } catch (_) {} if (!target) await pause(250); }
  if (!target) throw new Error('Chromium did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) { const p = pending.get(message.id); if (p) { clearTimeout(p.timer); pending.delete(message.id); if (message.error) p.reject(new Error(message.error.message)); else p.resolve(message.result || {}); } }
    else if (message.method === 'Fetch.requestPaused') void intercept(message.params).catch(async (error) => { safetyErrors.push({ interceptor: error.message }); try { await send('Fetch.failRequest', { requestId: message.params.requestId, errorReason: 'BlockedByClient' }); } catch (_) {} });
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails?.text || 'Browser exception');
    else if (message.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true });
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(yes){yes({coords:{latitude:6.45,longitude:3.39,accuracy:15},timestamp:Date.now()})},watchPosition(){return 77},clearWatch(){window.__gpsCleared=(window.__gpsCleared||0)+1}}});` });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });

  await go(`${SITE}/courier`);
  await requireReady(`!!document.querySelector('a[href="/login?next=%2Fcourier"]')`, 'guest courier route renders the application landing page');
  check('guest courier page uses plain delivery wording', await ev(`! /workspace/i.test(document.body.innerText+' '+document.title) && document.querySelector('h1')?.textContent==='Manage your deliveries.'`));
  await layout('guest-courier-mobile', { width: 390, height: 844 });
  check('courier route hides shopper chrome', await ev(`document.body.classList.contains('portal-mode')&&getComputedStyle(document.querySelector('.site-header')).display==='none'`));
  await click('a[href="/login?next=%2Fcourier"]');
  await requireReady(`!!document.querySelector('#login-form')`, 'courier sign-in opens shared account authentication');
  check('registration keeps the courier return path', await ev(`document.querySelector('a[href="/register?next=%2Fcourier"]')!==null`));
  await ev(`localStorage.setItem('paxi-auth-session',${JSON.stringify(JSON.stringify(session))})`);
  await go(`${SITE}/courier`);
  await requireReady(`!!document.querySelector('[data-courier-form="profile"]')`, 'signed-in courier route loads the KYC form');
  check('signed-in courier page uses plain dashboard wording', await ev(`! /workspace/i.test(document.body.innerText+' '+document.title) && document.title==='Courier dashboard | GOKEYA'`));
  await ev(`for(const [name,value] of Object.entries({display_name:'Courier QA',phone_number:'+2340000000000',service_area:'Synthetic area',residential_address:'Synthetic address for contract testing only'})) document.querySelector('[name="'+name+'"]').value=value; document.querySelector('[data-courier-form="profile"]').requestSubmit();`);
  await requireReady(`!!document.querySelector('[data-courier-form="document"]')`, 'profile save exposes private-document forms');
  for (const type of ['government_id', 'selfie']) {
    await ev(`(() => {const input=document.querySelector('[data-document-type="${type}"] input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File(['synthetic evidence, not an image or actual identity'], 'synthetic.jpg',{type:'image/jpeg'}));input.files=transfer.files;input.form.requestSubmit();})()`);
    await requireReady(`document.querySelector('[data-courier-notice]')?.textContent.includes('Private evidence attached')&&!document.querySelector('[data-courier-form="profile"] button').disabled`, `${type} upload/attachment UI handles an intercepted response`);
  }
  check('both synthetic evidence types were intercepted, never uploaded', model.documents.length === 2);
  await click('[data-courier-action="submit-kyc"]');
  await requireReady(`document.querySelector('.courier-badge')?.textContent==='pending'`, 'KYC submit displays pending review');
  check('pending KYC locks profile/evidence and offers no delivery acceptance', await ev(`document.querySelector('[data-courier-form="profile"] fieldset').disabled&&!document.querySelector('[data-courier-form="document"]')&&!document.querySelector('[data-milestone]')`));
  await layout('pending-courier-desktop', { width: 1366, height: 900 });
  await layout('pending-courier-mobile', { width: 390, height: 844 });

  await ev(`localStorage.setItem('paxi-auth-session',${JSON.stringify(JSON.stringify(reviewSession))})`);
  await go(`${SITE}/admin/couriers`);
  await requireReady(`!!document.querySelector('[data-review-documents]')`, 'staff courier-review route loads its private review page');
  await click('[data-review-documents]'); await requireReady(`!!document.querySelector('[data-view-document]')`, 'reviewer can request the private evidence list');
  await click('[data-view-document]'); await requireReady(`!!document.querySelector('.courier-private-link')`, 'reviewer receives a normalized private signed-document link');
  check('private link remains in the correct bucket and origin', await ev(`document.querySelector('.courier-private-link').href.startsWith(${JSON.stringify(`${BACKEND}/storage/v1/object/sign/courier-kyc/`)})`));
  model.refuseReview = true; await ev(`document.querySelector('[data-review-form]').requestSubmit()`);
  await requireReady(`document.querySelector('.courier-error')?.textContent.includes('did not confirm')`, 'false review response is not presented as an approval');
  model.refuseReview = false; await ev(`document.querySelector('[data-review-form]').requestSubmit()`);
  await requireReady(`!document.querySelector('[data-review-form]')&&!document.querySelector('.courier-error')`, 'confirmed synthetic approval removes the pending case');

  await ev(`localStorage.setItem('paxi-auth-session',${JSON.stringify(JSON.stringify(session))})`);
  await go(`${SITE}/courier`);
  await requireReady(`!!document.querySelector('[data-courier-form="availability"]')`, 'approved courier receives availability controls');
  await ev(`document.querySelector('[data-courier-form="availability"]').requestSubmit()`);
  await requireReady(`document.querySelector('[data-courier-form="availability"] button')?.textContent==='Refresh availability'`, 'availability works without requesting a location');
  check('no precise location ingestion occurs merely by going online', requests.filter((r) => r.rpc === 'courier_record_location').length === 0);

  await go(`${MERCHANT}/login`);
  await requireReady(`!!document.querySelector('input')`, 'merchant origin loads for selector integration');
  await ev(`(async()=>{const module=await import('/courier-selector.js');const slot=document.createElement('section');slot.id='synthetic-courier-selector';slot.className='card';document.body.append(slot);window.__selector=module.mountCourierSelector(slot,{merchantId:${JSON.stringify(STORE)},orderId:${JSON.stringify(ORDER)},rpc:async(name,params)=>{const response=await fetch(${JSON.stringify(BACKEND)}+'/rest/v1/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)});return response.json()}});await window.__selector.ready;})()`);
  check('merchant preference search does not invent a missing distance', await ev(`document.querySelector('#synthetic-courier-selector').textContent.includes('Distance not shared')`));
  await ev(`const search=document.querySelector('[data-courier-search]');search.elements.nearby.checked=true;search.requestSubmit();`);
  await requireReady(`document.querySelector('#synthetic-courier-selector').textContent.includes('1.2 km')`, 'nearby selection displays the server-provided approximate distance');
  await click('[data-choose-courier]');
  await requireReady(`document.querySelector('#synthetic-courier-selector').textContent.includes('already assigned')`, 'merchant assignment displays the confirmed active courier');

  await go(`${SITE}/courier`);
  await requireReady(`!!document.querySelector('[data-milestone="accepted"]')`, 'assigned courier sees delivery acceptance');
  for (const milestone of ['accepted', 'package_collected', 'on_the_way', 'arriving']) {
    await click(`[data-milestone="${milestone}"]`);
    await requireReady(`!document.querySelector('[data-milestone="${milestone}"]')&&document.querySelector('[data-courier-notice]')?.textContent.includes('recorded')`, `courier records ${milestone} in sequence`);
  }
  check('courier has no unverified-delivered button', await ev(`![...document.querySelectorAll('button')].some(b=>/mark.*delivered|confirm.*delivered/i.test(b.textContent))`));
  await click('[data-courier-action="start-gps"]');
  await requireReady(`document.querySelector('[data-courier-notice]')?.textContent.includes('consent first')`, 'precise GPS requires explicit assignment consent');
  await ev(`document.querySelector('[data-gps-consent]').checked=true`); await click('[data-courier-action="start-gps"]');
  await requireReady(`document.querySelector('[data-gps-status]')?.textContent.includes('last upload')`, 'consented synthetic GPS callback is recorded by the UI');
  check('location sample came from the declared simulated callback', model.trail.length === 1 && model.trail[0].latitude === 6.45);
  await layout('active-courier-mobile', { width: 390, height: 844 });
  await captureDetail('active-courier-gps-mobile', '.courier-tracking-consent');
  await layout('active-courier-narrow', { width: 320, height: 740 });
  await captureDetail('active-courier-gps-narrow', '.courier-tracking-consent');
  await click('[data-courier-action="stop-gps"]');
  await requireReady(`document.querySelector('[data-gps-status]')?.textContent==='Location sharing is off.'`, 'stop GPS clears local capture and confirms server revocation');
  check('stop reached the simulated server and watcher', Boolean(model.jobs[0].location_revoked_at) && await ev('window.__gpsCleared>0'));

  model.jobs[0].location_revoked_at = null; model.jobs[0].location_consent_at = date();
  await go(`${SITE}/delivery-track?ref=SYNTHETIC-DELIVERY`);
  await requireReady(`!!document.querySelector('.courier-trail')`, 'customer route renders recorded synthetic GPS trail');
  await ev(`document.querySelector('#consent-banner [data-consent="no"]')?.click()`);
  check('customer trail explicitly disclaims a street route or invented ETA', await ev(`/schematic, not a street map/.test(document.querySelector('.courier-tracking').textContent)`));
  await layout('customer-tracking-mobile', { width: 390, height: 844 });
  await captureDetail('customer-recorded-trail-mobile', '.courier-trail');
  await layout('customer-tracking-desktop', { width: 1366, height: 900 });
  await captureDetail('customer-recorded-trail-desktop', '.courier-trail');
  model.holdTracking = true;
  await click('[data-courier-refresh]');
  for (let i = 0; i < 100 && !heldTrackingRequest; ++i) await pause(20);
  assert.ok(heldTrackingRequest, 'tracking request is held for the visibility race');
  await ev(`Object.defineProperty(document,'hidden',{configurable:true,get:()=>Boolean(window.__courierTestHidden)});window.__courierTestHidden=true;document.dispatchEvent(new Event('visibilitychange'));`);
  check('backgrounding clears cached customer coordinates immediately', await ev(`!document.querySelector('.courier-trail')&&!document.querySelector('a[href*="openstreetmap"]')`));
  await reply(heldTrackingRequest, tracking()); heldTrackingRequest = null; model.holdTracking = false;
  await pause(150);
  check('a late foreground response cannot repopulate a hidden tracking view', await ev(`!document.querySelector('.courier-trail')&&!document.querySelector('a[href*="openstreetmap"]')`));
  await ev(`window.__courierTestHidden=false;document.dispatchEvent(new Event('visibilitychange'));`);
  await requireReady(`!!document.querySelector('.courier-trail')`, 'returning to the foreground fetches fresh authorised tracking');
  model.malformedTracking = true; await click('[data-courier-refresh]');
  await requireReady(`document.querySelector('.courier-error')?.textContent.includes('invalid delivery updates')&&!document.querySelector('.courier-trail')`, 'malformed successful response clears GPS and is not a no-courier success');
  model.malformedTracking = false;
  model.staleTracking = true; await click('[data-courier-refresh]');
  await requireReady(`!document.querySelector('.courier-trail')&&document.querySelector('.courier-location-empty')?.textContent.includes('not current')`, 'stale tracking response hides coordinates and trail');
  model.denyTracking = true; await click('[data-courier-refresh]');
  await requireReady(`!!document.querySelector('.courier-error')&&!document.querySelector('.courier-trail')&&!document.querySelector('a[href*="openstreetmap"]')`, 'unauthorised tracking response removes cached GPS');
  model.denyTracking = false; model.staleTracking = false;

  await ev(`localStorage.setItem('paxi-auth-session',${JSON.stringify(JSON.stringify(reviewSession))})`);
  await go(`${SITE}/admin`);
  await requireReady(`!!document.querySelector('[data-adm-nav="delivery"]')`, 'admin address renders staff shell, not the shopper homepage');
  await click('[data-adm-nav="delivery"]');
  await requireReady(`!!document.querySelector('[data-admin-courier-location] .courier-trail')`, 'admin active assignment renders the shared GPS-trail helper');
  await layout('admin-delivery-mobile', { width: 390, height: 844 });
  await captureDetail('admin-recorded-trail-mobile', '.courier-trail');
  check('no browser runtime exceptions', exceptions.length === 0, exceptions);
  check('all remote requests were intercepted with no unknown mutation allowed', safetyErrors.length === 0, safetyErrors);
} catch (error) {
  check('courier browser execution completed', false, error.message);
  if (ws?.readyState === WebSocket.OPEN) {
    const diagnostic = await ev(`({path:location.pathname,title:document.title,text:document.body.innerText.slice(0,5000),buttons:[...document.querySelectorAll('button')].filter(n=>n.getClientRects().length).map(n=>({text:n.textContent,disabled:n.disabled}))})`).catch(() => null);
    writeFileSync(path.join(OUT, 'failure-diagnostic.json'), JSON.stringify(diagnostic, null, 2) + '\n');
  }
}
finally {
  const summary = { generatedAt: date(), scope: 'Synthetic browser contract/layout tests; every Supabase request intercepted. No actual GPS/upload/backend permission evidence.', counts: { total: results.length, passed: results.filter((r) => r.okay).length, failed: results.filter((r) => !r.okay).length }, results, screenshots, requests, safetyErrors, exceptions };
  writeFileSync(path.join(OUT, 'courier-browser-report.json'), JSON.stringify(summary, null, 2) + '\n');
  // The browser parent can exit before its profile-writing children. Give CDP
  // a graceful shutdown, then reap only this browser's isolated process group
  // before removing its private profile (never kill unrelated browser groups).
  if (ws?.readyState === WebSocket.OPEN) await send('Browser.close').catch(() => {});
  if (ws) ws.close();
  if (chrome?.pid) {
    try { process.kill(-chrome.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    if (chrome.exitCode === null && chrome.signalCode === null) {
      await new Promise((resolve) => {
        const done = () => { clearTimeout(timer); chrome.removeListener('exit', done); resolve(); };
        const timer = setTimeout(done, 4000); chrome.once('exit', done);
      });
    }
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    await pause(200);
  }
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Browser test finished')); } pending.clear();
  if (profileDirectory) rmSync(profileDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log(`Courier browser: ${summary.counts.passed}/${summary.counts.total} PASS; ${summary.counts.failed} FAIL — ${OUT}`);
  process.exitCode = summary.counts.failed || safetyErrors.length ? 1 : 0;
}
