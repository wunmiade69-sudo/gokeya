#!/usr/bin/env node
// Actual selector, synthetic DOM/RPC only. Run with the reviewed offline launcher.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../merchant-dashboard/courier-selector.js', import.meta.url), 'utf8');
const ORDER = 'eeeeeeee-1111-4111-8111-111111111111';
const COURIER = 'eeeeeeee-2222-4222-8222-222222222222';
const STORE = 'eeeeeeee-3333-4333-8333-333333333333';
const ASSIGNMENT = 'eeeeeeee-4444-4444-8444-444444444444';
const person = { user_id: COURIER, display_name: 'Synthetic courier', vehicle_type: 'bicycle', service_area: 'Test area', distance_km: null };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const copy = (value) => JSON.parse(JSON.stringify(value));
function harness({ tracking = [], directory = [person], assignment = ASSIGNMENT, confirm = true } = {}) {
  const calls = [], messages = [], listeners = new Map();
  const container = { innerHTML: '', isConnected: true,
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name) => listeners.delete(name) };
  const responses = { get_delivery_tracking: tracking, merchant_find_couriers: directory, merchant_assign_courier: assignment };
  const context = vm.createContext({ container, window: { confirm: () => confirm }, options: {
    merchantId: STORE, orderId: ORDER, toast: (message) => messages.push(message),
    rpc: async (name, body) => { calls.push({ name, body: copy(body) }); const result = responses[name]; return typeof result === 'function' ? result() : result; },
  }, FormData: class { constructor(form) { this.values = form.values; } get(name) { return this.values[name]; } } });
  const controller = vm.runInContext(source.replace(/^export /gm, '') + '\nmountCourierSelector(container, options);', context);
  const click = (id = COURIER) => {
    const button = { disabled: false, dataset: { chooseCourier: id } };
    return listeners.get('click')?.({ target: { closest: (selector) => selector === '[data-choose-courier]' ? button : null } });
  };
  return { controller, container, calls, messages, responses, click,
    assignments: () => calls.filter((call) => call.name === 'merchant_assign_courier'),
    submit: (values) => listeners.get('submit')?.({ preventDefault() {}, target: { matches: () => true, values } }) };
}

test('valid empty directory, active and terminal tracking keep existing selection behavior', async () => {
  const empty = harness({ directory: [] }); await empty.controller.ready;
  assert.match(empty.container.innerHTML, /No matching available couriers/);
  const active = harness({ tracking: [{ assignment_id: ASSIGNMENT, status: 'accepted', courier_name: '<private>' }] });
  await active.controller.ready;
  assert.match(active.container.innerHTML, /already assigned/);
  assert.doesNotMatch(active.container.innerHTML, /data-choose-courier|<private>/);
  await active.click(); assert.equal(active.assignments().length, 0);
  const ended = harness({ tracking: [{ assignment_id: ASSIGNMENT, status: 'cancelled' }] }); await ended.controller.ready;
  assert.match(ended.container.innerHTML, /data-choose-courier/);
});
for (const [label, changes] of [
  ['null tracking', { tracking: null }], ['object tracking', { tracking: {} }],
  ['invalid tracking row', { tracking: [{ assignment_id: ASSIGNMENT, status: 'unknown' }] }],
  ['null tracking row', { tracking: [null] }], ['null directory', { directory: null }],
  ['object directory', { directory: {} }], ['null candidate', { directory: [null] }],
  ['missing candidate id', { directory: [{ display_name: 'Missing id' }] }],
]) test(`malformed ${label} is an error, never empty discovery or assignable results`, async () => {
  const h = harness(changes); await h.controller.ready;
  assert.match(h.container.innerHTML, /role="alert"/);
  assert.doesNotMatch(h.container.innerHTML, /No matching available couriers|data-choose-courier/);
  await h.click(); assert.equal(h.assignments().length, 0);
});
test('read refusal clears prior candidates and explicit refresh recovers', async () => {
  const h = harness(); await h.controller.ready;
  h.responses.get_delivery_tracking = () => { throw new Error('Access refused'); };
  await h.controller.refresh(); await h.click(); assert.equal(h.assignments().length, 0);
  assert.match(h.container.innerHTML, /Access refused/);
  h.responses.get_delivery_tracking = []; await h.controller.refresh(); await h.click();
  assert.equal(h.assignments().length, 1);
});
test('search preserves exact merchant/query/filter parameters and escapes candidates', async () => {
  const h = harness({ directory: [{ ...person, display_name: '<img onerror=x>', service_area: '<script>' }] }); await h.controller.ready;
  await h.submit({ query: '  Test  ', nearby: 'on' });
  assert.deepEqual(h.calls.at(-1), { name: 'merchant_find_couriers', body: { p_merchant_id: STORE, p_query: 'Test', p_nearby_only: true } });
  assert.match(h.container.innerHTML, /&lt;img/); assert.doesNotMatch(h.container.innerHTML, /<img|<script>/);
  await h.click('unlisted'); assert.equal(h.assignments().length, 0);
});
for (const [label, value] of [['false', false], ['null', null], ['undefined', undefined], ['object', {}], ['true', true], ['text', 'not-an-assignment']]) {
  test(`assignment ${label} response is unconfirmed, refresh required before retry`, async () => {
    const h = harness({ assignment: () => value }); await h.controller.ready; await h.click();
    assert.equal(h.assignments().length, 1); assert.deepEqual(h.messages, []);
    assert.match(h.container.innerHTML, /Refresh.*before retrying/);
    await h.click(); assert.equal(h.assignments().length, 1);
  });
}
test('assignment refusal has no success and no automatic retry', async () => {
  const h = harness({ assignment: () => { throw new Error('Courier or shipment already assigned'); } });
  await h.controller.ready; await h.click(); await h.click();
  assert.deepEqual(h.messages, []); assert.equal(h.assignments().length, 1);
  assert.match(h.container.innerHTML, /already assigned/);
});
test('one pending assignment blocks repeated click, search and public refresh', async () => {
  const response = deferred(), h = harness({ assignment: () => response.promise }); await h.controller.ready;
  const pending = h.click(); await h.click(); await h.submit({ query: 'other' }); await h.controller.refresh();
  assert.equal(h.calls.length, 3);
  response.resolve(ASSIGNMENT); await pending;
  assert.equal(h.assignments().length, 1); assert.equal(h.messages.length, 1);
  assert.deepEqual(h.assignments()[0].body, { p_order_id: ORDER, p_agent_user_id: COURIER, p_order_merchant_id: null });
});
for (const outcome of ['success', 'refusal']) test(`destroyed or detached selector ignores late assignment ${outcome}`, async () => {
  for (const destroy of [true, false]) {
    const response = deferred(), h = harness({ assignment: () => response.promise }); await h.controller.ready;
    const pending = h.click(); const before = h.container.innerHTML;
    if (destroy) h.controller.destroy(); else h.container.isConnected = false;
    if (outcome === 'success') response.resolve(ASSIGNMENT); else response.reject(new Error('Late refusal'));
    await pending; await h.controller.refresh();
    assert.deepEqual(h.messages, []); assert.equal(h.calls.length, 3); assert.equal(h.container.innerHTML, before);
  }
});
test('destroy prevents late reads rendering even when the host remains connected', async () => {
  const response = deferred(), h = harness({ directory: () => response.promise }); const before = h.container.innerHTML;
  h.controller.destroy(); response.resolve([person]); await h.controller.ready; await h.controller.refresh();
  assert.equal(h.container.innerHTML, before); assert.equal(h.calls.length, 2);
});
test('superseded reads cannot replace newer results', async () => {
  const response = deferred(), h = harness({ directory: () => response.promise });
  h.responses.merchant_find_couriers = []; await h.controller.refresh();
  response.resolve([person]); await h.controller.ready;
  assert.doesNotMatch(h.container.innerHTML, /data-choose-courier/);
});
test('cancelled confirmation makes no assignment', async () => {
  const h = harness({ confirm: false }); await h.controller.ready; await h.click();
  assert.equal(h.assignments().length, 0);
});
