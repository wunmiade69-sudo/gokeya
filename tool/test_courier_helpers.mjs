#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCourierApi, courierSignedDocumentUrl, courierWorkspaceResult, courierTrackingResult } from '../web/courier-api.js';
import { createCourierLocation } from '../web/courier-location.js';
import { validCourierPoint, isFreshCourierPoint, courierLocationMarkup, courierMilestonesMarkup } from '../web/courier-tracking.js';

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
