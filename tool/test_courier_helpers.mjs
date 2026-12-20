#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCourierApi, courierSignedDocumentUrl, courierWorkspaceResult, courierTrackingResult } from '../web/courier-api.js';
import { createCourierLocation } from '../web/courier-location.js';
import { validCourierPoint, isFreshCourierPoint, courierLocationMarkup, courierMilestonesMarkup, renderCourierTracking } from '../web/courier-tracking.js';

const BASE = 'https://ychrpqszowkdaywtfmca.supabase.co';
const ID = 'eeeeeeee-1111-4111-8111-111111111111';
const PATH = `${ID}/eeeeeeee-2222-4222-8222-222222222222.jpg`;
const NOW = Date.parse('2026-12-05T17:00:00Z');
const point = (overrides = {}) => ({ latitude: 6.45, longitude: 3.39, accuracy: 15, captured_at: new Date(NOW).toISOString(), ...overrides });
const position = (overrides = {}) => ({ coords: { latitude: 6.45, longitude: 3.39, accuracy: 15 }, timestamp: NOW, ...overrides });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = () => new Promise((resolve) => setImmediate(resolve));
function fixture(options = {}) {
  const calls = [], records = [], cleared = [];
  let success, failure;
  const geolocation = {
    getCurrentPosition: (yes) => yes(position()),
    watchPosition: (yes, no) => { success = yes; failure = no; return 7; },
    clearWatch: (id) => cleared.push(id),
    ...options.geolocation,
  };
  const location = createCourierLocation({ geolocation, now: () => NOW, isSecure: () => true, isHidden: () => false,
    setConsent: async (id, enabled, opts) => { calls.push({ id, enabled, ...opts }); return true; },
    record: async (id, value) => { records.push({ id, ...value }); return true; }, ...options, geolocation });
  return { location, calls, records, cleared, get success() { return success; }, get failure() { return failure; } };
}

test('private evidence normalizes all supported Storage signed URL forms', () => {
  for (const value of [`/object/sign/courier-kyc/${PATH}?token=synthetic`, `object/sign/courier-kyc/${PATH}?token=synthetic`, `/storage/v1/object/sign/courier-kyc/${PATH}?token=synthetic`, `${BASE}/storage/v1/object/sign/courier-kyc/${PATH}?token=synthetic`]) {
    assert.equal(courierSignedDocumentUrl(BASE, PATH, value), `${BASE}/storage/v1/object/sign/courier-kyc/${PATH}?token=synthetic`);
  }
});
test('malformed workspace responses are errors, never an empty successful workspace', () => {
  const value = { profile: null, documents: [], jobs: [] };
  assert.equal(courierWorkspaceResult(value), value);
  assert.equal(courierWorkspaceResult({ ...value, profile: { user_id: ID, verification_status: 'approved' } }).profile.user_id, ID);
  for (const malformed of [null, false, [], {}, { ...value, profile: [] }, { ...value, jobs: [null] }, { ...value, documents: [null] }, { ...value, profile: { user_id: ID, verification_status: 'unknown' } }]) {
    assert.throws(() => courierWorkspaceResult(malformed), /could not read your courier details/);
  }
});
test('malformed delivery responses are errors, never false no-assignment messages', () => {
  const row = { assignment_id: ID, status: 'in_progress', location_state: 'live', location: point(), trail: [point()] };
  assert.equal(courierTrackingResult([row])[0], row);
  assert.deepEqual(courierTrackingResult([]), []);
  for (const malformed of [null, false, {}, [null], [{ ...row, trail: [null] }], [{ ...row, location_state: 'unknown' }], [{ ...row, assignment_id: 'not-an-id' }]]) {
    assert.throws(() => courierTrackingResult(malformed), /invalid delivery updates/);
  }
});
test('private evidence refuses other origins, files, buckets, credentials and unsigned URLs', () => {
  for (const value of [`https://unrelated.test/storage/v1/object/sign/courier-kyc/${PATH}?token=x`, `//unrelated.test/storage/v1/object/sign/courier-kyc/${PATH}?token=x`, `/object/sign/identity-evidence/${PATH}?token=x`, `/object/sign/courier-kyc/${ID}/other.jpg?token=x`, `/object/sign/courier-kyc/${PATH}`, `${BASE.replace('https://', 'https://user:password@')}/storage/v1/object/sign/courier-kyc/${PATH}?token=x`, `/object/sign/courier-kyc/${PATH}?token=x#fragment`, 'javascript:alert(1)']) {
    assert.throws(() => courierSignedDocumentUrl(BASE, PATH, value));
  }
});
test('GPS validators reject missing, coerced, invalid and stale data; zero is a real coordinate', () => {
  assert.equal(validCourierPoint(point({ latitude: 0, longitude: 0 })), true);
  for (const bad of [null, point({ latitude: null }), point({ latitude: '6.45' }), point({ latitude: NaN }), point({ longitude: 181 })]) assert.equal(validCourierPoint(bad), false);
  for (const age of [-30000, 0, 120000]) assert.equal(isFreshCourierPoint(point({ captured_at: new Date(NOW - age).toISOString() }), NOW), true);
  for (const age of [-30001, 120001]) assert.equal(isFreshCourierPoint(point({ captured_at: new Date(NOW - age).toISOString() }), NOW), false);
});
test('location rendering never exposes coordinates when stale, revoked or terminal', () => {
  const shipment = { status: 'in_progress', location_state: 'live', location: point(), trail: [point()] };
  assert.match(courierLocationMarkup(shipment, NOW), /Recorded GPS trail/);
  for (const value of [{ ...shipment, status: 'completed' }, { ...shipment, status: 'cancelled' }, { ...shipment, location_state: 'not_shared' }, { ...shipment, location: point({ captured_at: new Date(NOW - 120001).toISOString() }) }]) {
    assert.doesNotMatch(courierLocationMarkup(value, NOW), /openstreetmap|polyline|6\.45|3\.39/);
  }
});
test('milestones never invent timestamps or delivery completion', () => {
  const pending = courierMilestonesMarkup({ status: 'in_progress', courier_milestone: 'arriving', assigned_at: new Date(NOW).toISOString() });
  assert.match(pending, /Delivered/);
  assert.match(pending, /Not yet recorded/);
  assert.equal((pending.match(/<small>/g) || []).length, 1);
  assert.match(courierMilestonesMarkup({ status: 'cancelled' }), /cancelled/);
});
test('milestones do not mark missing history or malformed timestamps as recorded', () => {
  const html = courierMilestonesMarkup({ status: 'in_progress', courier_milestone: 'arriving', assigned_at: 'invalid' });
  const steps = [...html.matchAll(/<li[^]*?<\/li>/g)].map((match) => match[0]);
  assert.equal(steps.length, 6);
  for (const index of [0, 1, 2, 3, 5]) assert.match(steps[index], /Not yet recorded/);
  assert.match(steps[4], />Recorded</); assert.doesNotMatch(html, /Invalid Date/);
});
test('cancelled assignment cannot claim completion from a contradictory milestone', () => {
  const html = courierMilestonesMarkup({ status: 'cancelled', courier_milestone: 'delivered' });
  assert.match([...html.matchAll(/<li[^]*?<\/li>/g)].at(-1)[0], /Not yet recorded/);
});
test('transport refuses missing identity and treats false/null mutation results as unconfirmed', async (t) => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  let payload = false, calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => payload }; };
  const api = createCourierApi({ supabaseUrl: BASE, anonKey: 'synthetic', getSession: () => ({ access_token: 'synthetic', user: { id: ID } }) });
  for (payload of [false, null]) await assert.rejects(api.mutate('courier_set_tracking'), /did not confirm/);
  payload = true; assert.equal(await api.mutate('courier_set_tracking'), true);
  const absent = createCourierApi({ supabaseUrl: BASE, anonKey: 'synthetic', getSession: () => null });
  await assert.rejects(absent.rpc('courier_get_workspace'), /sign in again/);
  assert.equal(calls, 3); api.destroy(); absent.destroy();
});
test('transport rejects a response after the signed-in actor changes', async (t) => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  let actor = ID; const response = deferred();
  globalThis.fetch = () => response.promise;
  const api = createCourierApi({ supabaseUrl: BASE, anonKey: 'synthetic', getSession: () => ({ access_token: 'synthetic', user: { id: actor } }) });
  const pending = api.rpc('courier_get_workspace'); actor = 'different-actor';
  response.resolve({ ok: true, json: async () => ({ profile: { user_id: ID } }) });
  await assert.rejects(pending, /sign-in details changed/); api.destroy();
});
test('GPS never starts automatically and stopping server consent needs no local watcher', async () => {
  const f = fixture(); assert.equal(f.calls.length, 0); assert.equal(f.records.length, 0);
  assert.equal(await f.location.stop({ assignmentIds: [ID] }), true);
  assert.deepEqual(f.calls.map((c) => c.enabled), [false]); assert.deepEqual(f.cleared, []);
});
test('start records a genuine point; stop clears the watcher and revokes consent', async () => {
  const f = fixture(); await f.location.start(ID);
  assert.equal(f.location.snapshot().assignmentId, ID);
  assert.equal(f.records.length, 1); assert.equal(f.records[0].latitude, 6.45);
  await f.location.stop(); assert.deepEqual(f.cleared, [7]);
  assert.deepEqual(f.calls.map((c) => c.enabled), [true, false]);
  assert.equal(f.location.snapshot().assignmentId, '');
});
test('slow consent acknowledgement never uploads the pre-consent permission reading', async () => {
  let clock = NOW, consentAt = 0, readings = 0;
  const uploaded = [];
  const f = fixture({ now: () => clock,
    geolocation: { getCurrentPosition(yes) { readings++; yes(position({ timestamp: clock })); } },
    setConsent: async (_, enabled) => { if (enabled) { clock += 5000; consentAt = clock; } return true; },
    record: async (_, value) => { assert.ok(Date.parse(value.captured_at) >= consentAt); uploaded.push(value); return true; },
  });
  await f.location.start(ID);
  assert.equal(readings, 2); assert.equal(uploaded.length, 1);
  assert.equal(f.location.snapshot().assignmentId, ID);
  await f.location.destroy();
});
test('permission loss during the fresh post-consent fix revokes sharing without recording', async () => {
  let readings = 0;
  const f = fixture({ geolocation: { getCurrentPosition(yes, no) { if (++readings === 1) yes(position()); else no(); } } });
  await assert.rejects(f.location.start(ID), /permission/);
  assert.deepEqual(f.calls.map((c) => c.enabled), [true, false]);
  assert.equal(f.records.length, 0); assert.equal(f.location.snapshot().assignmentId, '');
});
test('navigation while awaiting a fresh post-consent fix never uploads afterward', async () => {
  let readings = 0, accept;
  const f = fixture({ geolocation: { getCurrentPosition(yes) { if (++readings === 1) yes(position()); else accept = yes; } } });
  const starting = f.location.start(ID); await tick();
  await f.location.destroy(); accept(position()); await starting;
  assert.equal(f.records.length, 0); assert.equal(f.location.snapshot().assignmentId, '');
  assert.deepEqual(f.calls.map((c) => c.enabled), [true, false]);
});
test('navigation during initial GPS permission never enables consent afterward', async () => {
  let accept;
  const f = fixture({ geolocation: { getCurrentPosition: (yes) => { accept = yes; } } });
  const starting = f.location.start(ID); await tick();
  await f.location.destroy(); accept(position()); await starting;
  assert.deepEqual(f.calls, []); assert.deepEqual(f.records, []);
});
test('navigation during an in-flight consent enable queues revoke AFTER enable', async () => {
  const enable = deferred(), calls = [];
  const f = fixture({ setConsent: async (_, enabled, opts) => { calls.push({ enabled, ...opts }); return enabled ? enable.promise : true; } });
  const starting = f.location.start(ID); await tick();
  const closing = f.location.destroy();
  assert.deepEqual(calls.map((c) => c.enabled), [true]);
  enable.resolve(true); await Promise.all([starting, closing]);
  assert.equal(calls[0].enabled, true); assert.equal(calls[1].enabled, false);
  assert.ok(calls.filter((c) => !c.enabled).every((c) => c.keepalive));
  assert.equal(f.records.length, 0); assert.equal(f.location.snapshot().assignmentId, '');
});
test('failed or false server revocation remains retryable without a watcher', async () => {
  let refused = true;
  const f = fixture({ setConsent: async () => !refused });
  assert.equal(await f.location.stop({ assignmentIds: [ID] }), false);
  assert.deepEqual(f.location.snapshot().pendingRevocations, [ID]);
  await assert.rejects(f.location.start(ID), /revocation/);
  refused = false; assert.equal(await f.location.stop(), true);
  assert.deepEqual(f.location.snapshot().pendingRevocations, []);
});
test('a false location-record response is not reported as a successful upload', async () => {
  const f = fixture({ record: async () => false }); await f.location.start(ID);
  assert.equal(f.location.snapshot().assignmentId, '');
  assert.match(f.location.snapshot().error, /did not confirm/);
  assert.deepEqual(f.calls.map((c) => c.enabled), [true, false]);
  assert.equal(f.success, undefined);
});
test('old, future and inaccurate GPS callbacks are not uploaded', async () => {
  for (const p of [position({ timestamp: NOW - 120001 }), position({ timestamp: NOW + 30001 }), position({ coords: { latitude: 6.45, longitude: 3.39, accuracy: -1 } }), position({ coords: { latitude: 6.45, longitude: 3.39, accuracy: 5001 } })]) {
    const f = fixture({ geolocation: { getCurrentPosition: (yes) => yes(p) } }); await f.location.start(ID);
    assert.equal(f.records.length, 0); await f.location.destroy();
  }
});
test('permission loss stops capture and revokes server sharing', async () => {
  const f = fixture(); await f.location.start(ID); await f.failure();
  assert.deepEqual(f.cleared, [7]); assert.equal(f.location.snapshot().assignmentId, '');
  assert.match(f.location.snapshot().error, /permission/);
  assert.deepEqual(f.calls.map((c) => c.enabled), [true, false]);
});

// Real tracking controller/API with fake HTTP, visibility, DOM and deterministic
// interval callbacks. This does not execute a browser or prove hosted access.
function trackingHarness(t, transport = async () => []) {
  const original = Object.fromEntries(['fetch', 'document', 'setInterval', 'clearInterval'].map((key) => [key, globalThis[key]]));
  let controller;
  t.after(() => {
    try { controller?.destroy(); }
    finally { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } }
  });
  const events = new Map(), timers = new Map(), calls = [], listeners = new Map();
  const location = { innerHTML: '' }, card = { querySelector: () => location };
  const container = { innerHTML: '', querySelectorAll: () => [card], addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: (key) => listeners.delete(key) };
  const identity = { actor: ID };
  globalThis.document = { hidden: false, addEventListener: (key, fn) => events.set(key, fn), removeEventListener: (key) => events.delete(key) };
  globalThis.setInterval = (fn, ms) => { const id = timers.size + 1; timers.set(id, { fn, ms }); return id; };
  globalThis.clearInterval = (id) => timers.delete(id);
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://delivery-contract.invalid/rest/v1/rpc/get_delivery_tracking');
    calls.push(JSON.parse(options.body)); const payload = await transport();
    return { ok: true, json: async () => payload };
  };
  controller = renderCourierTracking(container, { supabaseUrl: 'https://delivery-contract.invalid', anonKey: 'synthetic',
    getSession: () => ({ access_token: 'synthetic', user: { id: identity.actor } }) }, { orderId: ID });
  return { container, location, calls, identity, controller, timers, listeners, events,
    visibility(hidden) { document.hidden = hidden; events.get('visibilitychange')(); } };
}
const liveShipment = (overrides = {}) => ({ assignment_id: ID, status: 'in_progress', courier_milestone: 'on_the_way',
  location_state: 'live', location: point({ captured_at: new Date().toISOString() }), trail: [], ...overrides });

test('tracking actual controller sends only scoped params and makes no automatic map fetch', async (t) => {
  const h = trackingHarness(t, async () => [liveShipment()]); await h.controller.ready;
  assert.deepEqual(h.calls, [{ p_order_id: ID, p_public_reference: null }]);
  assert.match(h.container.innerHTML, /Recorded GPS trail/); assert.match(h.container.innerHTML, /only if you open that link/);
});
for (const payload of [null, {}, [null], [{ assignment_id: ID }]]) {
  test(`tracking malformed refresh ${JSON.stringify(payload)} clears previous private content`, async (t) => {
    let rows = [liveShipment()]; const h = trackingHarness(t, async () => rows); await h.controller.ready;
    rows = payload; await h.controller.refresh();
    assert.match(h.container.innerHTML, /invalid delivery updates/);
    assert.doesNotMatch(h.container.innerHTML, /openstreetmap|polyline|No courier assigned yet/);
  });
}
test('tracking failed refresh hides previous live data rather than showing false empty success', async (t) => {
  let refuse = false; const h = trackingHarness(t, async () => { if (refuse) throw new Error('Synthetic refusal'); return [liveShipment()]; });
  await h.controller.ready; refuse = true; await h.controller.refresh();
  assert.match(h.container.innerHTML, /Synthetic refusal/); assert.doesNotMatch(h.container.innerHTML, /openstreetmap|No courier assigned yet/);
});
test('tracking visibility clears live markup immediately and rejects the hidden response', async (t) => {
  let pending = null; const h = trackingHarness(t, () => pending ? pending.promise : [liveShipment()]); await h.controller.ready;
  pending = deferred(); const refresh = h.controller.refresh(); h.visibility(true);
  assert.doesNotMatch(h.container.innerHTML, /openstreetmap|polyline/);
  pending.resolve([liveShipment({ merchant_name: 'Hidden private response' })]); await refresh;
  assert.doesNotMatch(h.container.innerHTML, /Hidden private response|openstreetmap/);
});
test('tracking returning visible queues a new request after discarding old pending data', async (t) => {
  const pending = deferred(); let count = 0;
  const h = trackingHarness(t, () => ++count === 1 ? pending.promise : [liveShipment({ merchant_name: 'Fresh visible response' })]);
  h.visibility(true); h.visibility(false); pending.resolve([liveShipment({ merchant_name: 'Old hidden response' })]);
  await h.controller.ready; await tick();
  assert.equal(h.calls.length, 2); assert.match(h.container.innerHTML, /Fresh visible response/); assert.doesNotMatch(h.container.innerHTML, /Old hidden response/);
});
for (const change of ['actor', 'destroy']) {
  test(`tracking ${change} discards pending private data`, async (t) => {
    const pending = deferred(), h = trackingHarness(t, () => pending.promise);
    if (change === 'actor') h.identity.actor = 'other-actor'; else h.controller.destroy();
    pending.resolve([liveShipment({ merchant_name: 'Private late response' })]); await h.controller.ready;
    assert.doesNotMatch(h.container.innerHTML, /Private late response|openstreetmap/);
    if (change === 'destroy') { assert.equal(h.timers.size, 0); assert.equal(h.events.size, 0); assert.equal(h.listeners.size, 0); }
  });
}
test('tracking freshness timer removes expired GPS even without a successful poll', async (t) => {
  const h = trackingHarness(t, async () => [liveShipment({ location: point({ captured_at: new Date(Date.now() - 120001).toISOString() }) })]);
  await h.controller.ready; [...h.timers.values()].find((timer) => timer.ms === 5000).fn();
  assert.match(h.location.innerHTML, /not current/); assert.doesNotMatch(h.location.innerHTML, /openstreetmap|polyline/);
});
test('GPS freshness/coordinate boundaries and malformed samples fail closed', () => {
  for (const age of [-30000, -29999, 119999, 120000]) assert.equal(isFreshCourierPoint(point({ captured_at: new Date(NOW - age).toISOString() }), NOW), true);
  for (const value of [point({ captured_at: 'invalid' }), point({ latitude: Infinity }), point({ longitude: '0' })]) {
    assert.equal(isFreshCourierPoint(value, NOW), false);
    assert.doesNotMatch(courierLocationMarkup({ status: 'in_progress', location_state: 'live', location: value }, NOW), /openstreetmap|polyline/);
  }
  for (const latitude of [-90, 90]) for (const longitude of [-180, 180]) assert.equal(validCourierPoint(point({ latitude, longitude })), true);
  for (const latitude of [-90.000001, 90.000001]) assert.equal(validCourierPoint(point({ latitude })), false);
});
test('hidden GPS start never enables consent or creates a watch', async () => {
  const f = fixture({ isHidden: () => true }); await f.location.start(ID);
  assert.deepEqual(f.calls, []); assert.deepEqual(f.records, []); assert.equal(f.success, undefined);
});
test('late in-flight GPS upload after hide/stop cannot revive active sharing', async () => {
  const pending = deferred(); let hidden = false;
  const f = fixture({ isHidden: () => hidden, record: () => pending.promise });
  const starting = f.location.start(ID); await tick(); hidden = true; await f.location.stop({ exiting: true });
  pending.resolve(true); await starting;
  assert.equal(f.location.snapshot().assignmentId, ''); assert.doesNotMatch(f.location.snapshot().message, /last upload/);
  assert.equal(f.success, undefined); assert.deepEqual(f.calls.map((c) => c.enabled), [true, false]);
});
