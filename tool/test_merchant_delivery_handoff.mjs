#!/usr/bin/env node
// Actual merchant order dialog handlers; all DOM, transport and codes synthetic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../merchant-dashboard/app.js', import.meta.url), 'utf8');
// Include any adjacent order-dialog lifecycle state, not the whole SPA bootstrap.
const start = source.indexOf('// Transitions mirror merchant_update_order_status exactly.');
const end = source.indexOf('\nasync function renderCoupons(', start);
assert.ok(start > 0 && end > start);
const actual = source.slice(start, end);
const ORDER = 'eeeeeeee-1111-4111-8111-111111111111';
const STORE = 'eeeeeeee-3333-4333-8333-333333333333';
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = () => new Promise((resolve) => setImmediate(resolve));
function element(extra = {}) {
  const listeners = new Map();
  return { disabled: false, value: '', dataset: {}, listeners,
    addEventListener: (name, fn) => listeners.set(name, fn), ...extra };
}
async function harness({ status = 'out_for_delivery', response = () => true, initial } = {}) {
  const calls = [], messages = [], renders = [], selectors = [], modals = [];
  const state = { merchant: { merchant_id: STORE }, user: { id: 'synthetic-merchant' } };
  const context = vm.createContext({ state, routeEpoch: 1, ORDER,
    document: { createElement: () => {
      const submit = element(), regenerate = element(), next = element({ dataset: { next: status === 'preparing' ? 'ready_for_delivery' : 'cancelled' } });
      const trackingButton = element(), otp = element({ value: '000000' }), reference = element({ value: 'synthetic-reference' });
      const otpForm = element({ querySelector: () => submit }), trackingForm = element({ querySelector: () => trackingButton });
      const slot = element({ isConnected: true });
      const nodes = { '#otp-form': otpForm, '#otp-regenerate': regenerate, '#delivery-otp': otp,
        '#tracking-form': trackingForm, '#tracking-reference': reference, '#merchant-courier-selector': slot,
        '[data-order-action-error]': element({ hidden: true, textContent: '' }) };
      const modal = { innerHTML: '', isConnected: false, removed: false, nodes, submit, regenerate, next, trackingButton,
        remove() { this.isConnected = false; this.removed = true; slot.isConnected = false; },
        querySelector: (selector) => nodes[selector] || null,
        querySelectorAll: (selector) => selector === '[data-next]' ? [next] : [submit, regenerate, next, trackingButton] };
      modals.push(modal); return modal;
    }, body: { append: (modal) => { modal.isConnected = true; } } },
    supabaseRequest: async (method, path, body) => {
      if (method === 'PATCH') { calls.push({ name: 'PATCH', body: JSON.parse(JSON.stringify(body)) }); return response(); }
      if (initial) await initial.promise;
      return path.startsWith('orders?') ? [{ order_id: ORDER, status, fulfilment_method: 'delivery' }] : [];
    },
    mountDialog: (modal, options) => { modal.close = () => options?.onClose ? options.onClose() : modal.remove(); },
    mountCourierSelector: (_, options) => { const controller = { options, destroyed: false, destroy() { this.destroyed = true; } }; selectors.push(controller); return controller; },
    rpc: async (name, body) => { calls.push({ name, body: JSON.parse(JSON.stringify(body)) }); return response(name); },
    renderOrders: () => renders.push('orders'), toast: (message, type) => messages.push({ message, type }),
    prompt: () => 'Synthetic cancellation reason', escapeHtml: (value) => String(value ?? ''), money: () => '', supportLink: () => '',
  });
  vm.runInContext(actual + '\nopenOrderModal(ORDER);', context); await tick();
  const action = (name, modal = modals.at(-1)) => {
    const target = name === 'status' ? modal.next : name === 'regenerate' ? modal.regenerate : name === 'tracking' ? modal.nodes['#tracking-form'] : modal.nodes['#otp-form'];
    return target.listeners.get(['status', 'regenerate'].includes(name) ? 'click' : 'submit')?.({ preventDefault() {}, target, currentTarget: target });
  };
  return { calls, messages, renders, selectors, modals, state, context, action, modal: () => modals.at(-1),
    reopen: async () => { vm.runInContext('openOrderModal(ORDER);', context); await tick(); } };
}

for (const [action, name, body] of [
  ['status', 'merchant_update_order_status', { p_order_id: ORDER, p_next_status: 'ready_for_delivery', p_reason: null }],
  ['confirm', 'merchant_confirm_delivery_otp', { p_order_id: ORDER, p_otp: '000000' }],
  ['regenerate', 'merchant_regenerate_delivery_otp', { p_order_id: ORDER }],
]) test(`${action} success uses exact boolean RPC contract and no direct delivery patch`, async () => {
  const h = await harness({ status: action === 'status' ? 'preparing' : 'out_for_delivery' }); await h.action(action);
  assert.deepEqual(h.calls, [{ name, body }]); assert.equal(h.messages.length, 1);
  assert.notEqual(h.messages[0].type, 'error');
  if (action !== 'regenerate') { assert.equal(h.modal().removed, true); assert.equal(h.renders.length, 1); }
  else { assert.equal(h.modal().removed, false); assert.doesNotMatch(h.messages[0].message, /sent|issued to|notified/i); }
});
for (const action of ['status', 'confirm', 'regenerate']) {
  for (const [label, value] of [['false', false], ['null', null], ['missing', undefined], ['truthy object', {}], ['truthy string', 'true']]) {
    test(`${action} ${label} response never claims success`, async () => {
      const h = await harness({ response: () => value }); await h.action(action);
      assert.equal(h.calls.length, 1); assert.equal(h.modal().removed, false); assert.deepEqual(h.renders, []);
      assert.equal(h.messages.length, 1); assert.equal(h.messages[0].type, 'error');
    });
  }
}
test('incorrect confirmation remains retryable and clears the entered value', async () => {
  const h = await harness({ response: () => false }); await h.action('confirm');
  assert.match(h.messages[0].message, /incorrect/); assert.equal(h.modal().nodes['#delivery-otp'].value, '');
  await h.action('confirm'); assert.equal(h.calls.length, 2);
});
test('a successful retry clears the previous inline error', async () => {
  let confirmed = false;
  const h = await harness({ response: () => confirmed }); await h.action('confirm');
  assert.equal(h.modal().nodes['[data-order-action-error]'].hidden, false);
  confirmed = true; await h.action('regenerate');
  assert.equal(h.modal().nodes['[data-order-action-error]'].hidden, true);
});
for (const error of ['Delivery code has expired', 'Verification is temporarily locked', 'This order is already delivered', 'Not authorized']) {
  test(`server refusal '${error}' has safe refresh recovery, no delivery success`, async () => {
    const h = await harness({ response: () => { throw new Error(error); } }); await h.action('confirm');
    assert.equal(h.messages[0].type, 'error'); assert.match(h.messages[0].message, /Refresh|refresh/);
    assert.equal(h.modal().removed, false); assert.deepEqual(h.renders, []);
    assert.equal(h.modal().nodes['#delivery-otp'].value, '');
  });
}
test('pending confirmation serializes repeated and competing dialog actions', async () => {
  const response = deferred(), h = await harness({ response: () => response.promise });
  const pending = ['confirm', 'confirm', 'regenerate', 'status', 'tracking'].map((action) => h.action(action));
  try { assert.equal(h.calls.length, 1); }
  finally { response.resolve(true); await Promise.allSettled(pending); }
  assert.equal(h.messages.length, 1);
});
for (const action of ['status', 'regenerate']) test(`pending ${action} blocks all competing fulfilment actions`, async () => {
  const response = deferred(), h = await harness({ response: () => response.promise });
  const pending = [action, 'confirm', 'regenerate', 'status'].map((name) => h.action(name));
  try { assert.equal(h.calls.length, 1); }
  finally { response.resolve(true); await Promise.allSettled(pending); }
});
test('cancellation retains its exact server-authoritative status and reason contract', async () => {
  const h = await harness(); await h.action('status');
  assert.deepEqual(h.calls, [{ name: 'merchant_update_order_status', body: {
    p_order_id: ORDER, p_next_status: 'cancelled', p_reason: 'Synthetic cancellation reason',
  } }]);
});
test('same-order second dialog cannot bypass a pending action', async () => {
  const response = deferred(), h = await harness({ response: () => response.promise });
  const first = h.action('regenerate'); await h.reopen(); const second = h.action('status');
  try { assert.equal(h.calls.length, 1); }
  finally { response.resolve(true); await Promise.allSettled([first, second]); }
});
for (const transition of ['close', 'detach', 'route', 'actor', 'merchant']) {
  for (const outcome of ['success', 'refusal']) test(`${transition} discards late ${outcome} without refreshing another view`, async () => {
    const response = deferred(), h = await harness({ response: () => response.promise }); const pending = h.action('confirm');
    if (transition === 'close') h.modal().close();
    if (transition === 'detach') h.modal().remove();
    if (transition === 'route') h.context.routeEpoch++;
    if (transition === 'actor') h.state.user = { id: 'different-merchant-user' };
    if (transition === 'merchant') h.state.merchant = { merchant_id: 'different-store' };
    if (outcome === 'success') response.resolve(true); else response.reject(new Error('Late failure'));
    await pending; assert.deepEqual(h.messages, []); assert.deepEqual(h.renders, []);
    await h.action('regenerate'); assert.equal(h.calls.length, 1);
  });
}
test('closing merchant dialog tears down its courier selector', async () => {
  const h = await harness(); h.modal().close(); assert.equal(h.selectors[0].destroyed, true);
});
test('route change while reading order prevents stale dialog opening', async () => {
  const initial = deferred(), h = await harness({ initial }); h.context.routeEpoch++;
  initial.resolve(); await tick(); assert.equal(h.modals.length, 0);
});
test('ambiguous result requires refreshed dialog before another mutation, with no replay', async () => {
  const h = await harness({ response: () => null }); await h.action('regenerate'); await h.action('status');
  assert.equal(h.calls.length, 1); assert.match(h.messages[0].message, /Refresh|refresh/);
  assert.equal(h.modal().nodes['[data-order-action-error]'].hidden, false);
  assert.match(h.modal().nodes['[data-order-action-error]'].textContent, /close|Close/);
  await h.reopen(); await h.action('regenerate'); assert.equal(h.calls.length, 2);
});
test('tracking retains only the existing reference patch, never status or money', async () => {
  const h = await harness(); await h.action('tracking');
  assert.deepEqual(h.calls, [{ name: 'PATCH', body: { tracking_reference: 'synthetic-reference' } }]);
});
test('embedded selector rejects late results after merchant actor changes', async () => {
  const response = deferred(), h = await harness({ response: () => response.promise });
  const controller = h.selectors[0];
  const result = controller.options.rpc('merchant_assign_courier', { p_order_id: ORDER });
  h.state.user = { id: 'different-user' }; response.resolve(true);
  await assert.rejects(result, /Refresh|refresh/);
  assert.equal(controller.destroyed, true);
  controller.options.toast('Stale success'); assert.deepEqual(h.messages, []);
});
test('embedded selector starts no transport after route change', async () => {
  const h = await harness(); h.context.routeEpoch++;
  await assert.rejects(h.selectors[0].options.rpc('get_delivery_tracking', { p_order_id: ORDER }), /Refresh|refresh/);
  assert.equal(h.calls.length, 0);
});
