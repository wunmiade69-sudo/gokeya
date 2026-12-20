#!/usr/bin/env node
// Local actual-source role contracts. All UI transports, DOM and GPS are synthetic.
// Reads migration text; never executes SQL, HTTP, Auth, Storage or browser processes.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as tracking from '../web/courier-tracking.js';
import { escapeCourierHtml as esc, courierWorkspaceResult } from '../web/courier-api.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const sources = Object.fromEntries(['web/admin-delivery.js', 'web/courier-portal.js',
  'web/courier-review.js', 'web/customer-dashboard.js', 'merchant-dashboard/app.js',
  'merchant-dashboard/courier-selector.js', 'web/courier-api.js'].map((path) => [path, read(path)]));
const migrationText = readdirSync(new URL('supabase/migrations/', root)).filter((name) => name.endsWith('.sql'))
  .sort().map((name) => read(`supabase/migrations/${name}`)).join('\n');
const ID = 'eeeeeeee-1111-4111-8111-111111111111';
const COURIER = 'eeeeeeee-2222-4222-8222-222222222222';
const STORE = 'eeeeeeee-3333-4333-8333-333333333333';
const ASSIGNMENT = 'eeeeeeee-4444-4444-8444-444444444444';
const BASE = 'https://delivery-contract.invalid';
const clone = (value) => JSON.parse(JSON.stringify(value));
const tick = () => new Promise((resolve) => setImmediate(resolve));

function sqlFunction(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [...migrationText.matchAll(new RegExp(`create (?:or replace )?function ${escaped}\\([^]*?\\$\\$;`, 'gi'))];
  assert.ok(matches.length, `Locate actual SQL definition: ${name}`);
  return matches.at(-1)[0];
}
function section(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `Locate actual source section: ${start}`);
  return source.slice(a, b);
}
function host() {
  const listeners = new Map();
  return { innerHTML: '', isConnected: true, listeners,
    contains: () => true, querySelector: () => null, querySelectorAll: () => [],
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name) };
}
function sandbox(extra = {}) {
  return vm.createContext({ tracking, ...tracking, esc,
    document: { hidden: false, activeElement: null, addEventListener() {}, removeEventListener() {} },
    navigator: { geolocation: {} },
    window: { isSecureContext: true, confirm: () => true, prompt: () => 'Documented contract-only override',
      addEventListener() {}, removeEventListener() {} },
    setInterval: () => 1, clearInterval() {},
    FormData: class { constructor(form) { this.values = form.values || {}; } get(key) { return this.values[key] ?? null; } },
    console: { info() {} }, ...extra });
}
function evaluate(path, expression, context) {
  const actual = sources[path].replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
  return vm.runInContext(`${actual}\n${expression}`, context, { filename: path });
}
function click(container, dataset) {
  const button = { dataset, disabled: false, hasAttribute: (name) => name === 'data-review-refresh' && 'reviewRefresh' in dataset };
  const closest = (selector) => {
    const matches = (('action' in dataset) && selector.includes('[data-action]'))
      || (('courierAction' in dataset) && selector.includes('[data-courier-action]'))
      || (('chooseCourier' in dataset) && selector.includes('[data-choose-courier]'))
      || (('reviewRefresh' in dataset) && selector.includes('[data-review-refresh]'));
    return matches ? button : null;
  };
  return container.listeners.get('click')({ preventDefault() {}, target: { closest } });
}
async function adminHarness({ roles = ['operations_admin'], staffFailure = false, claimedRoles = [],
  orders = [], mutation = true } = {}) {
  const container = host(), calls = [], toasts = [];
  const context = sandbox({ container,
    ctx: { supabaseUrl: BASE, anonKey: 'synthetic-public-key', pollIntervalMs: 0,
      getSession: () => ({ access_token: 'synthetic-session', user: { id: ID } }),
      staffRoles: claimedRoles, isStaff: () => claimedRoles.length > 0,
      toast: (message, type) => toasts.push({ message, type }) },
    fetch: async (url, options = {}) => {
      assert.ok(url.startsWith(`${BASE}/rest/v1/`), 'No real-network destination');
      const name = url.includes('/rpc/') ? url.split('/rpc/')[1] : null;
      const body = options.body ? JSON.parse(options.body) : null;
      calls.push({ name, url, body });
      if (name === 'is_staff' && (typeof staffFailure === 'function' ? staffFailure() : staffFailure)) throw new Error('Staff verification unavailable');
      let payload = [];
      if (name === 'is_staff') payload = !body.required_role ? roles.length > 0
        : roles.includes(body.required_role) || roles.includes('admin') || roles.includes('super_admin');
      else if (name === 'admin_assign_delivery' || name === 'admin_override_delivery') payload = mutation;
      else if (url.includes('/orders?')) payload = orders;
      return { ok: true, text: async () => JSON.stringify(payload) };
    } });
  const controller = evaluate('web/admin-delivery.js', 'renderAdminDelivery(container, ctx);', context);
  await controller.ready;
  return { container, calls, toasts, controller,
    click: (dataset) => click(container, dataset),
    mutations: () => calls.filter((call) => ['admin_assign_delivery', 'admin_override_delivery'].includes(call.name)) };
}
async function portalHarness({ job = {}, confirm = true, mutation = async () => true } = {}) {
  const container = host(), calls = [], notice = { textContent: '', hidden: true }, locationCalls = [];
  container.querySelector = (selector) => selector === '[data-courier-notice]' ? notice : null;
  const workspace = { profile: { user_id: COURIER, verification_status: 'approved' }, documents: [],
    jobs: [{ assignment_id: ASSIGNMENT, status: 'assigned', courier_milestone: 'assigned', ...job }] };
  const identity = { actor: COURIER };
  const context = sandbox({ container,
    AbortController, setTimeout, clearTimeout, courierWorkspaceResult, escapeCourierHtml: esc,
    fetch: async (url, options) => {
      assert.ok(url.startsWith(`${BASE}/rest/v1/rpc/`));
      const name = url.split('/rpc/')[1], body = JSON.parse(options.body);
      calls.push({ name, body });
      const payload = name === 'courier_get_workspace' ? clone(workspace) : await mutation(name, body);
      return { ok: true, json: async () => payload };
    },
    createCourierLocation: () => ({ start: async () => { locationCalls.push('start'); throw new Error('GPS permission denied'); }, stop: async () => { locationCalls.push('stop'); return true; }, destroy: async () => true }),
    ctx: { supabaseUrl: BASE, anonKey: 'synthetic', getSession: () => ({ access_token: 'synthetic-session', user: { id: identity.actor } }) } });
  context.createCourierApi = evaluate('web/courier-api.js', 'createCourierApi;', context);
  context.window.confirm = () => confirm;
  const controller = evaluate('web/courier-portal.js', 'renderCourierPortal(container, ctx);', context);
  await controller.ready;
  return { container, calls, controller, workspace, notice, identity, locationCalls, click: (dataset) => click(container, dataset) };
}
async function reviewHarness() {
  const container = host(), calls = [];
  const api = { rpc: async (name, body) => { calls.push({ name, body: clone(body) }); return true; },
    select: async () => [{ user_id: COURIER, display_name: 'Synthetic courier', verification_status: 'pending' }],
    mutate: async (name, body) => { calls.push({ name, body: clone(body) }); return true; }, destroy() {} };
  const context = sandbox({ container, ctx: {}, createCourierApi: () => api, escapeCourierHtml: esc });
  const controller = evaluate('web/courier-review.js', 'renderCourierReview(container, ctx);', context);
  await controller.ready;
  return { container, calls, controller, submit: async (decision, reason = '') => {
    const form = { dataset: { reviewForm: COURIER }, values: { decision, reason }, querySelector: () => ({ disabled: false }) };
    await container.listeners.get('submit')({ preventDefault() {}, target: { closest: () => form } });
  } };
}

test('UI admin verification failure ignores frontend staff claims and makes no private reads', async () => {
  const h = await adminHarness({ roles: [], staffFailure: true, claimedRoles: ['admin'] });
  assert.equal(h.calls.filter((call) => !call.name).length, 0);
  assert.match(h.container.innerHTML, /Staff verification failed/);
  assert.doesNotMatch(h.container.innerHTML, /data-action="assign"|data-action="delivery-override"/);
  h.controller.destroy();
});
test('UI authoritative staff denial ignores forged frontend admin claims', async () => {
  const h = await adminHarness({ roles: [], claimedRoles: ['admin'] });
  assert.match(h.container.innerHTML, /Staff access required/);
  assert.equal(h.calls.filter((call) => !call.name).length, 0);
  h.controller.destroy();
});
test('UI retry after unavailable staff verification rechecks authority before private reads', async () => {
  let unavailable = true;
  const h = await adminHarness({ staffFailure: () => unavailable });
  await h.click({ action: 'refresh' });
  assert.equal(h.calls.filter((call) => !call.name).length, 0);
  unavailable = false;
  await h.click({ action: 'refresh' });
  assert.ok(h.calls.filter((call) => !call.name).length > 0);
  assert.doesNotMatch(h.container.innerHTML, /Staff verification failed/);
  h.controller.destroy();
});
test('UI fulfilment-only staff can assign but are not offered operations-only delivery override', async () => {
  const h = await adminHarness({ roles: ['fulfilment_manager'], orders: [{ order_id: ID, status: 'out_for_delivery' }] });
  assert.match(h.container.innerHTML, /Awaiting assignment/);
  assert.doesNotMatch(h.container.innerHTML, /data-action="delivery-override"/);
  h.controller.destroy();
});
test('UI forged override click from fulfilment-only staff does not call the override RPC', async () => {
  const h = await adminHarness({ roles: ['fulfilment_manager'] });
  await h.click({ action: 'delivery-override', orderId: ID });
  assert.equal(h.mutations().length, 0);
  assert.ok(h.toasts.some((toast) => toast.type === 'error'));
  h.controller.destroy();
});
test('UI operations override sends exact existing RPC parameters without role claims', async () => {
  const h = await adminHarness();
  await h.click({ action: 'delivery-override', orderId: ID, role: 'admin' });
  assert.deepEqual(h.mutations().map(({ name, body }) => ({ name, body })), [{ name: 'admin_override_delivery',
    body: { p_order_id: ID, p_reason: 'Documented contract-only override' } }]);
  assert.ok(h.toasts.some((toast) => toast.type === 'success'));
  h.controller.destroy();
});
test('UI unconfirmed override never reports success', async () => {
  for (const mutation of [false, null]) {
    const h = await adminHarness({ mutation });
    await h.click({ action: 'delivery-override', orderId: ID });
    assert.equal(h.mutations().length, 1);
    assert.ok(h.toasts.some((toast) => toast.type === 'error'));
    assert.ok(!h.toasts.some((toast) => toast.type === 'success'));
    h.controller.destroy();
  }
});
test('UI fulfilment assignment sends exact existing RPC parameters without role claims', async () => {
  const h = await adminHarness({ roles: ['fulfilment_manager'] });
  h.container.querySelector = (selector) => selector === `[data-agent-for="${ID}"]` ? { value: COURIER } : null;
  await h.click({ action: 'assign', orderId: ID, role: 'operations_admin' });
  assert.deepEqual(h.mutations().map(({ name, body }) => ({ name, body })), [{ name: 'admin_assign_delivery',
    body: { p_order_id: ID, p_agent_user_id: COURIER } }]);
  h.controller.destroy();
});
test('UI customer progress delegates to the same authenticated courier tracking component', () => {
  const container = host(), options = { orderId: ID }, ctx = {}, expected = {};
  const context = sandbox({ container, ctx, options, renderCourierTracking: (target, value, params) => {
    assert.equal(target, container); assert.equal(value, ctx); assert.equal(params, options); return expected;
  } });
  assert.equal(evaluate('web/admin-delivery.js', 'renderCustomerDeliveryProgress(container,ctx,options);', context), expected);
});
test('UI courier accept action sends only the assignment and requested milestone', async () => {
  const h = await portalHarness();
  await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'accepted', role: 'admin' });
  assert.deepEqual(h.calls.filter((call) => call.name === 'courier_update_milestone'), [{ name: 'courier_update_milestone',
    body: { p_assignment_id: ASSIGNMENT, p_milestone: 'accepted' } }]);
  h.controller.destroy();
});
test('UI declining physical collection confirmation makes no collection RPC', async () => {
  const h = await portalHarness({ confirm: false, job: { status: 'accepted', courier_milestone: 'accepted' } });
  await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'package_collected' });
  assert.equal(h.calls.filter((call) => call.name === 'courier_update_milestone').length, 0);
  h.controller.destroy();
});
test('UI collection, journey and arrival actions preserve the existing milestone RPC', async () => {
  const h = await portalHarness();
  for (const milestone of ['package_collected', 'on_the_way', 'arriving']) {
    await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone });
  }
  assert.deepEqual(h.calls.filter((call) => call.name === 'courier_update_milestone').map((call) => call.body.p_milestone),
    ['package_collected', 'on_the_way', 'arriving']);
  h.controller.destroy();
});
test('UI arriving courier is never offered an independent delivered/completed action', async () => {
  const h = await portalHarness({ job: { status: 'in_progress', courier_milestone: 'arriving' } });
  assert.doesNotMatch(h.container.innerHTML, /data-milestone="(?:delivered|completed)"|data-courier-action="complete"/);
  assert.match(h.container.innerHTML, /existing merchant|merchant.*code|delivery code|confirmation/i);
  h.controller.destroy();
});
for (const result of [false, null, undefined, {}, [], 'true', 1]) {
  test(`UI courier milestone response ${JSON.stringify(result)} is not confirmed success`, async () => {
    const h = await portalHarness({ mutation: async () => result });
    await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'accepted' });
    assert.doesNotMatch(h.notice.textContent, /milestone recorded/i);
    assert.match(h.notice.textContent, /not confirm|refresh/i); h.controller.destroy();
  });
}
test('UI ordered milestones use refreshed server state and terminal jobs expose no further action', async () => {
  let h;
  h = await portalHarness({ mutation: async (_, body) => {
    h.workspace.jobs[0].courier_milestone = body.p_milestone;
    h.workspace.jobs[0].status = body.p_milestone === 'accepted' ? 'accepted' : 'in_progress'; return true;
  } });
  for (const milestone of ['accepted', 'package_collected', 'on_the_way', 'arriving']) {
    assert.match(h.container.innerHTML, new RegExp(`data-milestone="${milestone}"`));
    await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone });
    assert.match(h.notice.textContent, /milestone recorded/);
  }
  for (const status of ['completed', 'cancelled']) {
    h.workspace.jobs[0].status = status; await h.controller.refresh();
    assert.doesNotMatch(h.container.innerHTML, /data-courier-action="milestone"|data-courier-action="start-gps"/);
  }
  h.controller.destroy();
});
test('UI pending milestone ignores duplicate clicks; rejected mutation remains an error', async () => {
  let reject;
  const pending = new Promise((_, no) => { reject = no; });
  const h = await portalHarness({ mutation: () => pending });
  const first = h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'accepted' });
  const second = h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'accepted' });
  try { assert.equal(h.calls.filter((c) => c.name === 'courier_update_milestone').length, 1); }
  finally { reject(new Error('Transition refused')); await Promise.all([first, second]); }
  assert.match(h.notice.textContent, /Transition refused/); h.controller.destroy();
});
test('UI late milestone after actor change cannot announce success or load another actor workspace', async () => {
  let resolve; const pending = new Promise((yes) => { resolve = yes; });
  const h = await portalHarness({ mutation: () => pending });
  const first = h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'accepted' });
  h.identity.actor = ID; resolve(true); await first;
  assert.doesNotMatch(h.notice.textContent, /milestone recorded/);
  assert.equal(h.calls.filter((c) => c.name === 'courier_get_workspace').length, 1); h.controller.destroy();
});
test('UI teardown discards late milestone success', async () => {
  let resolve; const pending = new Promise((yes) => { resolve = yes; });
  const h = await portalHarness({ mutation: () => pending });
  const first = h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'accepted' });
  h.controller.destroy(); const html = h.container.innerHTML; resolve(true); await first;
  assert.equal(h.container.innerHTML, html); assert.doesNotMatch(h.notice.textContent, /milestone recorded/);
});
test('UI GPS consent refusal does not block ordinary delivery milestones', async () => {
  const h = await portalHarness({ job: { status: 'accepted', courier_milestone: 'accepted' } });
  await h.click({ courierAction: 'start-gps', assignment: ASSIGNMENT });
  assert.match(h.notice.textContent, /consent/); assert.deepEqual(h.locationCalls, []);
  await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'package_collected' });
  assert.match(h.notice.textContent, /milestone recorded/); h.controller.destroy();
});
test('UI GPS permission failure remains optional for non-location milestones', async () => {
  const h = await portalHarness({ job: { status: 'accepted', courier_milestone: 'accepted' } });
  const query = h.container.querySelector;
  h.container.querySelector = (selector) => selector.startsWith('[data-gps-consent=') ? { checked: true } : query(selector);
  await h.click({ courierAction: 'start-gps', assignment: ASSIGNMENT });
  assert.match(h.notice.textContent, /GPS permission denied/); assert.deepEqual(h.locationCalls, ['start']);
  await h.click({ courierAction: 'milestone', assignment: ASSIGNMENT, milestone: 'package_collected' });
  assert.match(h.notice.textContent, /milestone recorded/); h.controller.destroy();
});
test('UI KYC decision calls authoritative review RPC without an actor/role parameter', async () => {
  const h = await reviewHarness();
  await h.submit('approved');
  assert.deepEqual(h.calls.filter((call) => call.name === 'admin_review_courier'), [{ name: 'admin_review_courier',
    body: { p_user_id: COURIER, p_status: 'approved', p_reason: null } }]);
  h.controller.destroy();
});
test('UI KYC nonapproval requires a reason before any decision RPC', async () => {
  const h = await reviewHarness();
  await h.submit('rejected', 'short');
  assert.equal(h.calls.filter((call) => call.name === 'admin_review_courier').length, 0);
  assert.match(h.container.innerHTML, /at least 10 characters/);
  h.controller.destroy();
});
test('UI merchant selector reads existing tracking/directory and assigns selected courier', async () => {
  const container = host(), calls = [], messages = [];
  const context = sandbox({ container, options: { merchantId: STORE, orderId: ID, escapeHtml: esc,
    toast: (message) => messages.push(message), rpc: async (name, body) => {
      calls.push({ name, body: clone(body) });
      if (name === 'merchant_find_couriers') return [{ user_id: COURIER, display_name: 'Synthetic courier' }];
      if (name === 'merchant_assign_courier') return ASSIGNMENT;
      return [];
    } } });
  const controller = evaluate('merchant-dashboard/courier-selector.js', 'mountCourierSelector(container,options);', context);
  await controller.ready;
  assert.deepEqual(calls.slice(0, 2), [{ name: 'get_delivery_tracking', body: { p_order_id: ID } },
    { name: 'merchant_find_couriers', body: { p_merchant_id: STORE, p_query: '', p_nearby_only: false } }]);
  // The actual handler first asks whether this was a reload click.
  const button = { dataset: { chooseCourier: COURIER }, disabled: false };
  await container.listeners.get('click')({ target: { closest: (selector) => selector === '[data-choose-courier]' ? button : null } });
  assert.deepEqual(calls.find((call) => call.name === 'merchant_assign_courier'), { name: 'merchant_assign_courier',
    body: { p_order_id: ID, p_agent_user_id: COURIER, p_order_merchant_id: null } });
  assert.equal(messages.length, 1); controller.destroy();
});
test('UI merchant readiness and code confirmation handlers use the existing exact RPC parameters', async () => {
  const actual = section(sources['merchant-dashboard/app.js'], '// Transitions mirror merchant_update_order_status exactly.', '\nasync function renderCoupons(');
  const handlers = new Map(), calls = [];
  const button = { dataset: { next: 'ready_for_delivery' }, disabled: false,
    addEventListener: (name, fn) => handlers.set(`ready:${name}`, fn) };
  const otpForm = { addEventListener: (name, fn) => handlers.set(`otp:${name}`, fn) };
  const modal = { innerHTML: '', isConnected: true, remove() { this.isConnected = false; }, querySelectorAll: () => [button], querySelector: (selector) => {
    if (selector === '#otp-form') return otpForm;
    if (selector === '#delivery-otp') return { value: 'not-a-real-code' };
    return null;
  } };
  let status = 'preparing';
  const context = sandbox({ ID, routeEpoch: 1, state: { merchant: { merchant_id: STORE }, user: { id: 'synthetic-merchant' } },
    document: { createElement: () => modal, body: { append() { modal.isConnected = true; } } },
    supabaseRequest: async (_, path) => path.startsWith('orders?') ? [{ order_id: ID, status, fulfilment_method: 'delivery' }] : [],
    escapeHtml: esc, money: () => '', supportLink: () => '', mountDialog() {}, renderOrders() {}, toast() {},
    rpc: async (name, body) => { calls.push({ name, body: clone(body) }); return true; } });
  vm.runInContext(`${actual}\nopenOrderModal(ID);`, context);
  await tick();
  await handlers.get('ready:click')();
  status = 'out_for_delivery';
  vm.runInContext('openOrderModal(ID);', context);
  await tick();
  await handlers.get('otp:submit')({ preventDefault() {}, target: { querySelector: () => ({ disabled: false }) } });
  assert.deepEqual(calls, [{ name: 'merchant_update_order_status', body: { p_order_id: ID, p_next_status: 'ready_for_delivery', p_reason: null } },
    { name: 'merchant_confirm_delivery_otp', body: { p_order_id: ID, p_otp: 'not-a-real-code' } }]);
});

test('SOURCE staff authority uses AAL2, active backend staff_roles and auth.uid, never user metadata', () => {
  const body = sqlFunction('public.is_staff');
  for (const pattern of [/auth\.jwt\(\).*'aal'.*'aal2'/, /public\.staff_roles/, /up\.account_status = 'active'/, /sr\.user_id = auth\.uid\(\)/]) assert.match(body, pattern);
  assert.doesNotMatch(body, /user_metadata|staffRoles|localStorage/);
});
test('SOURCE merchant preparation synchronizes a single matching shipment and refuses ambiguous multi-store', () => {
  const body = sqlFunction('public.merchant_update_order_status');
  assert.match(body, /owner_id is distinct from auth\.uid\(\)/);
  assert.match(body, /shipment_count>1 or not same_store/);
  assert.match(body, /update public\.order_merchants set status=p_next_status/);
  assert.match(body, /update public\.orders set status=p_next_status/);
  assert.match(body, /s\.status not in \('paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched'\)/);
});
test('SOURCE assignment locks parent/courier, enforces ownership, KYC/availability and duplicate guards', () => {
  const body = sqlFunction('public.merchant_assign_courier');
  for (const pattern of [/courier_private\.active_user\(auth\.uid\(\)\)/, /owner_user_id=auth\.uid\(\) or courier_private\.ops\(\)/,
    /Select an explicit merchant shipment/, /courier_private\.approved\(p_agent_user_id\)/, /availability_expires_at<=clock_timestamp\(\)/,
    /Courier or shipment already assigned/]) assert.match(body, pattern);
  assert.ok(body.indexOf('from public.orders where order_id=p_order_id for update') < body.indexOf('from public.courier_profiles where user_id=p_agent_user_id for update'));
});
test('SOURCE directory exposes only minimal available courier data, not contact, evidence or coordinates', () => {
  const body = sqlFunction('public.merchant_find_couriers');
  const projection = section(body, 'select c.user_id', '\n    from public.courier_profiles');
  assert.match(projection, /c\.display_name,c\.vehicle_type,c\.service_area/);
  assert.doesNotMatch(projection, /residential_address|phone_number|file_path|identity_type/);
  assert.match(body, /verification_status='approved'/);
  assert.match(body, /c\.availability_expires_at>statement_timestamp\(\)/);
  assert.match(body, /not exists\(select 1 from public\.delivery_assignments/);
});
test('SOURCE only assigned courier records ordered milestones and collection requires shipment readiness', () => {
  const body = sqlFunction('public.courier_update_milestone');
  assert.match(body, /a\.agent_user_id is distinct from auth\.uid\(\)/);
  assert.match(body, /courier_private\.live_assignment\(a\.assignment_id\)/);
  assert.match(body, /s not in \('ready_for_delivery','out_for_delivery','dispatched'\)/);
  assert.match(body, /a\.courier_milestone='on_the_way' and p_milestone='arriving'/);
  assert.doesNotMatch(body, /p_milestone='delivered'/);
  assert.match(sqlFunction('public.delivery_end'), /a\.status='completed' and dc\.status='confirmed'/);
});
test('SOURCE customer code is owner-scoped and out-for-delivery only; merchant verifies, never courier', () => {
  const reveal = sqlFunction('public.customer_get_delivery_otp'), confirm = sqlFunction('public.merchant_confirm_delivery_otp');
  assert.match(reveal, /o\.customer_user_id = auth\.uid\(\)/);
  assert.match(reveal, /v_status not in \('out_for_delivery', 'dispatched'\)/);
  assert.match(confirm, /owner_id is distinct from auth\.uid\(\)/);
  for (const pattern of [/shipment_count>1 or not same_store/, /dc\.attempts>=5/, /dc\.expires_at<=now\(\)/, /dc\.locked_until>now\(\)/]) assert.match(confirm, pattern);
  assert.ok(confirm.indexOf("set status='confirmed'") < confirm.indexOf("set status='delivered'"));
  assert.match(confirm, /public\.record_verified_delivery\(shipment_id,now\(\)\)/);
});
test('SOURCE verified delivery starts existing waiting-period accounting without transfer or commission recalculation', () => {
  const body = sqlFunction('public.record_verified_delivery');
  assert.match(body, /payout_eligible_at/);
  assert.doesNotMatch(body, /http|flutterwave|paystack|insert into public\.payouts|commission_kobo\s*=/i);
  assert.match(migrationText, /revoke all on function public\.record_verified_delivery\(uuid, timestamptz\) from authenticated/);
  assert.match(migrationText, /grant execute on function public\.record_verified_delivery\(uuid, timestamptz\) to service_role/);
  const handoff = read('supabase/migrations/20261206011510_single_store_delivery_handoff.sql');
  assert.doesNotMatch(handoff, /commission_(?:kobo|rate)\s*=|total_kobo\s*=|insert into public\.(?:payments|payouts)/i);
});
test('SOURCE admin assignment reuses merchant guards; override requires operations/admin AAL2 and audit reason', () => {
  const assign = sqlFunction('public.admin_assign_delivery'), override = sqlFunction('public.admin_override_delivery');
  assert.match(assign, /if not courier_private\.ops\(\)/);
  assert.match(assign, /return public\.merchant_assign_courier\(p_order_id,p_agent_user_id,null\)/);
  assert.match(override, /auth\.jwt\(\)->>'aal'\) is distinct from 'aal2'/);
  assert.match(override, /public\.is_staff\('operations_admin'\) or public\.is_staff\('admin'\)/);
  assert.doesNotMatch(override, /is_staff\('fulfilment_manager'\)/);
  assert.match(override, /length\(trim\(coalesce\(p_reason,''\)\)\)<10/);
  assert.match(override, /shipment_count>1 or not same_store/);
  assert.match(override, /'delivery_override'/);
  assert.ok(override.indexOf('insert into public.delivery_confirmations') < override.indexOf("update public.orders set status='delivered'"));
});
test('SOURCE KYC uses active own profile/private objects, manual authorized non-self review and no client update grants', () => {
  const save = sqlFunction('public.courier_save_profile'), attach = sqlFunction('public.courier_attach_document');
  assert.match(save, /courier_private\.active_user\(auth\.uid\(\)\)/);
  assert.match(save, /verification_status not in \('draft','needs_information','rejected'\)/);
  assert.match(attach, /bucket_id='courier-kyc' and name=p_file_path and owner_id=auth\.uid\(\)::text/);
  const review = sqlFunction('public.admin_review_courier');
  assert.match(review, /not courier_private\.reviewer\(\) or p_user_id=auth\.uid\(\)/);
  assert.match(review, /not courier_private\.valid_documents\(p_user_id\)/);
  assert.match(review, /'courier_review'/);
  assert.match(migrationText, /grant select on public\.courier_profiles, public\.courier_kyc_documents to authenticated/);
  assert.match(migrationText, /'courier-kyc','courier-kyc',false,5242880/);
});
test('SOURCE GPS consent and samples require assigned courier, active trip, accuracy and freshness', () => {
  const consent = sqlFunction('public.courier_set_tracking'), record = sqlFunction('public.courier_record_location');
  for (const body of [consent, record]) assert.match(body, /a\.agent_user_id is distinct from auth\.uid\(\)/);
  assert.match(consent, /a\.status not in \('accepted','in_progress'\)/);
  assert.match(record, /a\.location_consent_at is null or a\.location_revoked_at is not null/);
  assert.match(record, /p_accuracy between 0 and 5000/);
  assert.match(record, /p_captured_at<t-interval '2 minutes'/);
  assert.match(record, /p_captured_at>t\+interval '30 seconds'/);
  assert.match(record, /interval '5 seconds'/);
});
test('SOURCE tracking is active owner/relevant merchant/ops-scoped and hides precollection, revoked and stale coordinates', () => {
  const body = sqlFunction('public.get_delivery_tracking');
  for (const pattern of [/courier_private\.active_user\(auth\.uid\(\)\)/, /o\.customer_user_id=auth\.uid\(\)/,
    /m\.owner_user_id=auth\.uid\(\)/, /courier_private\.ops\(\)/, /a\.location_revoked_at is not null/,
    /state:='awaiting_collection'/, /else a\.collected_at end/, /interval '2 minutes'/, /limit 30/]) assert.match(body, pattern);
  assert.match(sqlFunction('courier_private.ping_visible'), /courier_private\.ops\(\) or p_captured_at>=a\.collected_at/);
});
test('SOURCE terminal triggers revoke GPS; only confirmed delivery completes assignments', () => {
  const body = sqlFunction('courier_private.terminate_shipments');
  assert.match(body, /'delivered','cancelled','refunded','payment_failed','delivery_failed'/);
  assert.match(body, /status='confirmed' and confirmed_at is not null/);
  assert.match(body, /case when verified then 'completed' else 'cancelled' end/);
  assert.match(body, /location_revoked_at=clock_timestamp\(\)/);
  assert.match(migrationText, /courier_order_terminal after update of status on public\.orders/);
  assert.match(migrationText, /courier_suborder_terminal after update of status on public\.order_merchants/);
});
test('SOURCE GPS physical cleanup stays service-only; visibility expiry is not a scheduled deletion claim', () => {
  assert.match(sqlFunction('public.courier_cleanup_locations'), /received_at<clock_timestamp\(\)-interval '24 hours'/);
  assert.match(migrationText, /revoke all on function public\.courier_cleanup_locations\(\) from public,anon,authenticated/);
  assert.match(migrationText, /grant execute on function public\.courier_cleanup_locations\(\) to service_role/);
  const schedules = migrationText.replace(/--[^\n]*/g, '');
  assert.doesNotMatch(schedules, /cron\.schedule\([^;]*courier_cleanup_locations/i);
});
