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
function harness({ dataset = { action: 'reveal-otp', order: ORDER }, reject = false, response = 'synthetic-code' } = {}) {
  const requests = [], toasts = [], selectors = [], box = { innerHTML: '' };
  const actionButton = { dataset };
  const event = { target: { closest: (selector) => selector === '[data-action]' ? actionButton : null } };
  const sandbox = vm.createContext({ event, state: { destroyed: false }, esc, CSS: { escape: (value) => value },
    container: { contains: () => true, querySelector: (selector) => { selectors.push(selector); return box; } },
    rpc: async (name, body) => { requests.push({ name, body: JSON.parse(JSON.stringify(body)) }); if (reject) throw new Error('Code is not available'); return response; },
    toast: (message, type) => toasts.push({ message, type }),
  });
  return { requests, toasts, selectors, box, run: () => vm.runInContext(handlerSource + '\nhandleClick(event);', sandbox) };
}
test('real dispatched order card renders data-order, not a fictional data-id contract', () => {
  assert.match(card(), new RegExp(`data-action="reveal-otp" data-order="${ORDER}"`));
});
test('real code button submits the rendered order and updates the same box', async () => {
  const h = harness(); await h.run();
  assert.deepEqual(h.requests, [{ name: 'customer_get_delivery_otp', body: { p_order_id: ORDER } }]);
  assert.deepEqual(h.selectors, [`[data-otp-box="${ORDER}"]`]);
  assert.match(h.box.innerHTML, /synthetic-code/);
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
test('response text is escaped before it enters the DOM', async () => {
  const h = harness({ response: '<img src=x onerror=alert(1)>' }); await h.run();
  assert.match(h.box.innerHTML, /&lt;img/); assert.doesNotMatch(h.box.innerHTML, /<img/);
});
test('compact, pre-dispatch and delivered cards never reveal a code button', () => {
  for (const status of ['paid', 'accepted', 'ready_for_delivery', 'delivered', 'cancelled']) assert.doesNotMatch(card(status), /data-action="reveal-otp"/);
  assert.doesNotMatch(card('out_for_delivery', true), /data-action="reveal-otp"/);
  assert.match(card('dispatched'), /data-action="reveal-otp"/);
});
