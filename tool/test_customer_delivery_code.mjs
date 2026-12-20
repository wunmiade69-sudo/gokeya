#!/usr/bin/env node
// Actual renderer/click-handler regression with synthetic DOM/RPC inputs.
// No credentials, real code, network or payment; complements real staging UI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../web/customer-dashboard.js', import.meta.url), 'utf8');
function extract(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a > 0 && b > a, 'Locate actual production function');
  return source.slice(a, b);
}
const renderSource = extract('  function orderCard(', '  function renderOrders(');
const handlerSource = extract('  async function handleClick(', '  async function handleSubmit(');
const ORDER = 'eeeeeeee-1111-4111-8111-111111111111';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function card(status = 'out_for_delivery', compact = false) {
  const sandbox = vm.createContext({ order: { order_id: ORDER, status, fulfilment_method: 'delivery' }, compact,
    statusInfo: () => ({ label: status }), paymentInfo: () => ({ label: 'Unavailable' }),
    esc, formatDate: () => '', chip: () => '', money: () => '', icon: () => '', OTP_STATUSES: new Set(['out_for_delivery', 'dispatched']),
  });
  return vm.runInContext(renderSource + '\norderCard(order,compact);', sandbox);
}
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function harness({ dataset = { action: 'reveal-otp', order: ORDER }, reject = false, response = '012345', transport } = {}) {
  const requests = [], toasts = [], selectors = [], boxes = new Map(), buttons = new Map();
  const identity = { user: { id: 'synthetic-customer' }, session: { access_token: 'synthetic-session' } };
  const box = { innerHTML: '', isConnected: true }; boxes.set(ORDER, box);
  const sandbox = vm.createContext({ bootUser: identity.user, esc, CSS: { escape: (value) => value },
    currentUser: () => identity.user, currentSession: () => identity.session,
    container: { isConnected: true, contains: (node) => node?.isConnected === true, querySelector: (selector) => {
      selectors.push(selector); return boxes.get(selector.match(/data-otp-box="([^"]+)"/)?.[1]) || null;
    } },
    rpc: async (name, body) => { requests.push({ name, body: JSON.parse(JSON.stringify(body)) }); if (reject) throw new Error('Code is not available'); return transport ? transport(body.p_order_id) : response; },
    toast: (message, type) => toasts.push({ message, type }),
  });
  vm.runInContext(extract('  const state = {', '  /* -------------------------- tiny helpers') + handlerSource, sandbox);
  const state = vm.runInContext('state', sandbox);
  function run(next = dataset) {
    const order = next.order;
    if (!buttons.has(order)) buttons.set(order, { dataset: next, disabled: false, isConnected: true });
    const button = buttons.get(order);
    if (order && order !== ORDER && !boxes.has(order)) boxes.set(order, { innerHTML: '', isConnected: true });
    sandbox.event = { target: { closest: (selector) => selector === '[data-action]' ? button : null } };
    return vm.runInContext('handleClick(event);', sandbox);
  }
  return { requests, toasts, selectors, box, boxes, buttons, state, identity, container: sandbox.container, run };
}
test('real dispatched order card renders data-order, not a fictional data-id contract', () => {
  assert.match(card(), new RegExp(`data-action="reveal-otp" data-order="${ORDER}"`));
});
test('real code button submits the rendered order and updates the same box', async () => {
  const h = harness(); await h.run();
  assert.deepEqual(h.requests, [{ name: 'customer_get_delivery_otp', body: { p_order_id: ORDER } }]);
  assert.ok(h.selectors.every((selector) => selector === `[data-otp-box="${ORDER}"]`));
  assert.match(h.box.innerHTML, /012345/);
  assert.deepEqual(h.toasts, [{ message: 'Delivery code revealed.', type: 'success' }]);
});
test('unrelated data-id cannot override this button’s actual order', async () => {
  const h = harness({ dataset: { action: 'reveal-otp', order: ORDER, id: 'not-this-order' } }); await h.run();
  assert.equal(h.requests[0].body.p_order_id, ORDER);
});
test('missing data-order fails locally without a malformed RPC', async () => {
  const h = harness({ dataset: { action: 'reveal-otp' } }); await h.run();
  assert.equal(h.requests.length, 0); assert.equal(h.box.innerHTML, '');
  assert.equal(h.toasts[0].type, 'error');
});
test('server refusal shows an error without displaying a code', async () => {
  const h = harness({ reject: true }); await h.run();
  assert.equal(h.box.innerHTML, ''); assert.equal(h.toasts[0].type, 'error');
});
test('hostile response text is rejected rather than inserted into the DOM', async () => {
  const h = harness({ response: '<img src=x onerror=alert(1)>' }); await h.run();
  assert.equal(h.box.innerHTML, ''); assert.doesNotMatch(h.box.innerHTML, /<img|onerror/);
  assert.equal(h.toasts[0].type, 'error');
});
for (const response of [undefined, null, false, true, 123456, {}, [], ['012345'], '', '12345', '1234567', ' 012345', '012345\n', '１２３４５６']) {
  test(`malformed code response ${JSON.stringify(response)} cannot announce success`, async () => {
    const h = harness({ transport: () => response }); await h.run();
    assert.equal(h.box.innerHTML, ''); assert.equal(h.toasts.length, 1); assert.equal(h.toasts[0].type, 'error');
  });
}
test('pending repeated clicks issue one order-scoped RPC and restore the control', async () => {
  const pending = deferred(), h = harness({ transport: () => pending.promise });
  const first = h.run(), second = h.run();
  try { assert.equal(h.requests.length, 1); assert.equal(h.buttons.get(ORDER).disabled, true); }
  finally { pending.resolve('012345'); await Promise.all([first, second]); }
  assert.equal(h.buttons.get(ORDER).disabled, false); assert.equal(h.toasts.length, 1);
});
test('different orders can reveal concurrently without crossing their panels', async () => {
  const other = 'eeeeeeee-2222-4222-8222-222222222222', pending = deferred();
  const h = harness({ transport: (id) => id === ORDER ? pending.promise : '654321' });
  const first = h.run(); await h.run({ action: 'reveal-otp', order: other });
  pending.resolve('012345'); await first;
  assert.equal(h.requests.length, 2); assert.match(h.box.innerHTML, /012345/);
  assert.match(h.boxes.get(other).innerHTML, /654321/); assert.doesNotMatch(h.box.innerHTML, /654321/);
});
for (const outcome of ['success', 'refusal']) {
  for (const change of ['destroy', 'navigation', 'actor', 'session', 'signout', 'container', 'button', 'box', 'replacement']) {
    test(`late ${outcome} after ${change} cannot update or announce private content`, async () => {
      const pending = deferred(), h = harness({ transport: () => pending.promise });
      const first = h.run();
      if (change === 'destroy') h.state.destroyed = true;
      if (change === 'navigation') h.state.renderToken++;
      if (change === 'actor') h.identity.user = { id: 'other-customer' };
      if (change === 'session') h.identity.session = { access_token: 'other-session' };
      if (change === 'signout') h.identity.session = null;
      if (change === 'container') h.container.isConnected = false;
      if (change === 'button') h.buttons.get(ORDER).isConnected = false;
      if (change === 'box') h.box.isConnected = false;
      if (change === 'replacement') h.boxes.set(ORDER, { innerHTML: '', isConnected: true });
      if (outcome === 'success') pending.resolve('012345'); else pending.reject(new Error('Code is locked'));
      await first;
      assert.equal(h.box.innerHTML, ''); assert.equal(h.boxes.get(ORDER).innerHTML, ''); assert.deepEqual(h.toasts, []);
    });
  }
}
test('a refused reveal releases the guard for an explicit retry', async () => {
  let refused = true;
  const h = harness({ transport: () => { if (refused) throw new Error('Code expired'); return '012345'; } });
  await h.run(); refused = false; await h.run();
  assert.equal(h.requests.length, 2); assert.match(h.box.innerHTML, /012345/);
  assert.deepEqual(h.toasts.map((t) => t.type), ['error', 'success']);
});
test('missing panel starts no reveal RPC and cannot claim a code was shown', async () => {
  const h = harness(); h.boxes.delete(ORDER);
  // Keep this intentionally absent: run creates only panels for other orders.
  const first = h.run(); await first;
  assert.equal(h.requests.length, 0); assert.ok(h.toasts.every((t) => t.type !== 'success'));
});
test('compact, pre-dispatch and delivered cards never reveal a code button', () => {
  for (const status of ['paid', 'accepted', 'ready_for_delivery', 'delivered', 'cancelled']) assert.doesNotMatch(card(status), /data-action="reveal-otp"/);
  assert.doesNotMatch(card('out_for_delivery', true), /data-action="reveal-otp"/);
  assert.match(card('dispatched'), /data-action="reveal-otp"/);
});
