// Offline behavioral tests for the shared fail-closed request policy.
// No network, no browser, no backend responses. Every case is a decision test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createJourneyPolicy, LIMITS } from './fixtures/delivery-journey-policy.mjs';

const SITE = 'http://127.0.0.1:8788';
const MERCHANT = 'http://127.0.0.1:8789';
const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const ids = {
  customer: U(1), merchant: U(2), courier: U(3), stranger: U(4), admin: U(5),
  store: U(6), product: U(7), order: U(8), suborder: U(9), cancel_order: U(10),
  cancel_suborder: U(11), race_order: U(12), race_suborder: U(13),
};
const actors = Object.fromEntries(['customer', 'merchant', 'courier', 'stranger', 'admin'].map((role, i) => [role, {
  id: ids[role], email: `journey-${ids[role]}@invalid.test`, password: `purposeful-${role}-pw`,
}]));
const PNG_HASH = 'a'.repeat(64);
const FACTOR = U(20);
const ASSIGNMENT = U(21);
const reference = 'PAXI-JOURNEY-run-marker';
const ctx = () => ({ site: SITE, merchant: MERCHANT, backend: BACKEND, ids, actors, reference,
  pngHash: PNG_HASH, reviewerId: ids.admin, reviewerFactorIds: [FACTOR] });
function req(role, method, url, extra = {}) { return { role, method, url, ...extra }; }
const body = (obj) => ({ bodyText: JSON.stringify(obj) });
const ok = (d) => assert.equal(d.allow, true, `expected allow, got ${d.reason}`);
const no = (d, reason = /refus|not|cap|exceed|unknown|forbidden|malformed|missing|must|only|duplicate|foreign|unregistered|traversal|redirect|fragment|userinfo|scope|prohibited|external|mismatch/i) => {
  assert.equal(d.allow, false);
  assert.match(d.reason, reason);
};

test('local reviewed GET routes are allowed but no blanket GET', () => {
  const p = createJourneyPolicy(ctx());
  for (const path of ['/', '/courier', '/account', '/orders', '/delivery-track', '/admin/couriers'])
    ok(p.classify(req('courier', 'GET', SITE + path)));
  ok(p.classify(req('courier', 'GET', SITE + `/delivery-track?ref=${encodeURIComponent(reference)}`)));
  no(p.classify(req('courier', 'GET', SITE + '/admin/all-private-users')));
  no(p.classify(req('courier', 'GET', SITE + '/api/internal?dump=1')));
});
test('local writes and unauthorized query keys fail closed', () => {
  const p = createJourneyPolicy(ctx());
  no(p.classify(req('courier', 'POST', SITE + '/courier')));
  no(p.classify(req('merchant', 'GET', MERCHANT + '/delivery-track?ref=' + reference + '&extra=1')));
  no(p.classify(req('courier', 'GET', SITE + '/delivery-track?ref=PAXI-OTHER')));
});
test('external hosts and redirects are refused', () => {
  const p = createJourneyPolicy(ctx());
  no(p.classify(req('courier', 'GET', 'https://evil.example/collect')));
  no(p.classify(req('courier', 'GET', SITE + '/', { redirect: 'follow' })));
  ok(p.classify(req('courier', 'GET', SITE + '/', { redirect: 'manual' })));
});
test('fragments, userinfo, path traversal and encoded traversal fail closed', () => {
  const p = createJourneyPolicy(ctx());
  no(p.classify(req('courier', 'GET', SITE + '/#section')));
  no(p.classify(req('courier', 'GET', 'https://user:pass@' + BACKEND.slice(8) + '/rest/v1/rpc/is_staff')));
  no(p.classify(req('courier', 'GET', SITE + '/assets/../../etc/passwd')));
  no(p.classify(req('courier', 'GET', SITE + '/assets/%2e%2e%2fsecret')));
});
test('password login requires exact fixture actor and fields, no unknown key', () => {
  const p = createJourneyPolicy(ctx());
  const url = BACKEND + '/auth/v1/token?grant_type=password';
  ok(p.classify(req('customer', 'POST', url, body({ email: actors.customer.email, password: actors.customer.password }))));
  no(p.classify(req('customer', 'POST', url, body({ email: actors.merchant.email, password: actors.merchant.password }))));
  no(p.classify(req('customer', 'POST', url, body({ email: actors.customer.email, password: 'wrong' }))));
  no(p.classify(req('customer', 'POST', url, body({ email: actors.customer.email, password: actors.customer.password, role: 'admin' }))));
  no(p.classify(req('customer', 'POST', BACKEND + '/auth/v1/token?grant_type=client_credentials', body({}))));
});
test('explicit negative password probe is forwarded and labelled expected refusal', () => {
  const p = createJourneyPolicy(ctx());
  const d = p.classify(req('customer', 'POST', BACKEND + '/auth/v1/token?grant_type=password', {
    ...body({ email: actors.customer.email, password: 'definitely-wrong' }), negativeProbe: 'auth-wrong-password' }));
  ok(d); assert.equal(d.expectedRefusal, true); assert.equal(d.category, 'negative-auth');
});
test('body cap, duplicate keys and prototype keys fail closed', () => {
  const p = createJourneyPolicy(ctx());
  const url = BACKEND + '/rest/v1/rpc/is_staff';
  no(p.classify(req('admin', 'POST', url, { bodyText: '{"required_role":"x","required_role":"y"}' })), /duplicate/i);
  no(p.classify(req('admin', 'POST', url, { bodyText: '{"__proto__":{}}' })), /forbidden/i);
  no(p.classify(req('admin', 'POST', url, { bodyText: '{"required_role":"' + 'x'.repeat(LIMITS.jsonBodyBytes) + '"}' })), /cap/i);
  no(p.classify(req('admin', 'POST', url, { bodyText: '{"required_role":"x"} trailing' })), /trailing/i);
});
test('read RPCs allowed, writes bound to the caller role', () => {
  const p = createJourneyPolicy(ctx());
  ok(p.classify(req('merchant', 'POST', BACKEND + '/rest/v1/rpc/get_delivery_tracking', body({ p_order_id: ids.order }))));
  ok(p.classify(req('courier', 'POST', BACKEND + '/rest/v1/rpc/courier_get_workspace', body({}))));
  no(p.classify(req('courier', 'POST', BACKEND + '/rest/v1/rpc/merchant_confirm_delivery_otp', body({ p_order_id: ids.order, p_otp: '123456' }))));
  no(p.classify(req('merchant', 'POST', BACKEND + '/rest/v1/rpc/courier_update_milestone', body({ p_assignment_id: ASSIGNMENT, p_milestone: 'accepted' }))));
  no(p.classify(req('admin', 'POST', BACKEND + '/rest/v1/rpc/not_a_rpc', body({}))));
});
test('foreign order/user/merchant identifiers fail closed', () => {
  const p = createJourneyPolicy(ctx());
  no(p.classify(req('merchant', 'POST', BACKEND + '/rest/v1/rpc/get_delivery_tracking', body({ p_order_id: U(99) }))), /fixture order/i);
  no(p.classify(req('admin', 'POST', BACKEND + '/rest/v1/rpc/admin_review_courier', body({ p_user_id: U(99), p_status: 'approved' }))), /fixture actor/i);
  no(p.classify(req('merchant', 'POST', BACKEND + '/rest/v1/rpc/merchant_find_couriers', body({ p_merchant_id: U(99) }))), /fixture store/i);
});
test('assignment IDs must be registered before milestone/collection calls', () => {
  const p = createJourneyPolicy(ctx());
  const url = BACKEND + '/rest/v1/rpc/courier_update_milestone';
  no(p.classify(req('courier', 'POST', url, body({ p_assignment_id: ASSIGNMENT, p_milestone: 'accepted' }))), /unregistered/i);
  p.noteAssignment(ASSIGNMENT);
  ok(p.classify(req('courier', 'POST', url, body({ p_assignment_id: ASSIGNMENT, p_milestone: 'accepted' }))));
  no(p.classify(req('courier', 'POST', url, body({ p_assignment_id: ASSIGNMENT, p_milestone: 'delivered' }))), /milestone/i);
});
test('explicit forbidden-role negative RPC is forwarded with expected refusal', () => {
  const p = createJourneyPolicy(ctx()); p.noteAssignment(ASSIGNMENT);
  const d = p.classify(req('courier', 'POST', BACKEND + '/rest/v1/rpc/delivery_end', {
    ...body({ p_assignment_id: ASSIGNMENT }), negativeProbe: 'courier-delivery-end' }));
  ok(d); assert.equal(d.expectedRefusal, true);
  no(p.classify(req('courier', 'POST', BACKEND + '/rest/v1/rpc/delivery_end', body({ p_assignment_id: ASSIGNMENT }))));
});
test('table reads require strict filters, projections and fixture scope', () => {
  const p = createJourneyPolicy(ctx());
  ok(p.classify(req('merchant', 'GET', BACKEND + `/rest/v1/orders?order_id=eq.${ids.order}&select=order_id,status,total_kobo`)));
  no(p.classify(req('merchant', 'GET', BACKEND + '/rest/v1/orders?select=order_id')));
  no(p.classify(req('merchant', 'GET', BACKEND + '/rest/v1/orders?order_id=eq.' + U(99) + '&select=order_id')));
  no(p.classify(req('merchant', 'GET', BACKEND + `/rest/v1/orders?order_id=eq.${ids.order}&select=*`)));
  no(p.classify(req('courier', 'GET', BACKEND + '/rest/v1/private_notes?select=*')));
});
test('reviewer profile reads are narrowed to fixture IDs, foreign scope refused', () => {
  const p = createJourneyPolicy(ctx());
  ok(p.classify(req('admin', 'GET', BACKEND + `/rest/v1/courier_profiles?user_id=eq.${ids.courier}&select=user_id,verification_status`)));
  no(p.classify(req('admin', 'GET', BACKEND + `/rest/v1/courier_profiles?user_id=eq.${U(99)}&select=user_id`)));
  no(p.classify(req('admin', 'GET', BACKEND + `/rest/v1/courier_profiles?user_id=eq.${ids.courier}&select=user_id&limit=100`)));
});
test('KYC upload requires exact courier path, known hash, no upsert', () => {
  const p = createJourneyPolicy(ctx());
  const base = BACKEND + `/storage/v1/object/courier-kyc/${ids.courier}/`;
  const path = ids.courier + '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
  const opts = { method: 'POST', bodyText: 'png-bytes', pngHash: PNG_HASH, headers: { 'x-upsert': 'false', 'content-type': 'image/png' } };
  ok(p.classify(req('courier', 'POST', base + path.split('/')[1], opts)));
  no(p.classify(req('admin', 'POST', base + path.split('/')[1], opts)));
  no(p.classify(req('courier', 'POST', base + path.split('/')[1], { ...opts, pngHash: 'b'.repeat(64) })), /bytes/i);
  no(p.classify(req('courier', 'POST', base + path.split('/')[1], { ...opts, headers: { 'x-upsert': 'true', 'content-type': 'image/png' } })), /upsert/i);
  no(p.classify(req('courier', 'POST', base + '../../other.png', opts)), /traversal|fixture/i);
});
test('sign is reviewer-only with 60s expiry; public download is a negative probe only', () => {
  const p = createJourneyPolicy(ctx());
  const name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
  const signUrl = BACKEND + `/storage/v1/object/sign/courier-kyc/${ids.courier}/${name}`;
  ok(p.classify(req('admin', 'POST', signUrl, body({ expiresIn: 60 }))));
  no(p.classify(req('courier', 'POST', signUrl, body({ expiresIn: 60 }))));
  no(p.classify(req('admin', 'POST', signUrl, body({ expiresIn: 3600 }))));
  const pub = BACKEND + `/storage/v1/object/public/courier-kyc/${ids.courier}/${name}`;
  no(p.classify(req('courier', 'GET', pub)));
  ok(p.classify(req('anon', 'GET', pub, { negativeProbe: 'public-download' })));
});
test('signed-link GET allows one token query key and no extra/fragment', () => {
  const p = createJourneyPolicy(ctx());
  const name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
  const good = BACKEND + `/storage/v1/object/sign/courier-kyc/${ids.courier}/${name}?token=synthetic.jwt.value`;
  ok(p.classify({ source: 'signed-link', role: 'signed-link', method: 'GET', url: good }));
  no(p.classify({ source: 'signed-link', role: 'signed-link', method: 'GET', url: good + '&extra=1' }));
  no(p.classify({ source: 'signed-link', role: 'signed-link', method: 'GET', url: good + '#x' }));
  no(p.classify({ source: 'signed-link', role: 'signed-link', method: 'POST', url: good }));
});
test('cleanup list/delete are fixture-scoped and never bucket-wide', () => {
  const p = createJourneyPolicy(ctx());
  const name = ids.courier + '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png';
  ok(p.classify({ source: 'cleanup', role: 'cleanup', method: 'POST', url: BACKEND + '/storage/v1/object/list/courier-kyc',
    ...body({ prefix: ids.courier + '/', limit: 100, offset: 0 }) }));
  ok(p.classify({ source: 'cleanup', role: 'cleanup', method: 'DELETE', url: BACKEND + '/storage/v1/object/courier-kyc',
    ...body({ prefixes: [name] }) }));
  no(p.classify({ source: 'cleanup', role: 'cleanup', method: 'DELETE', url: BACKEND + '/storage/v1/object/courier-kyc', ...body({ prefixes: [] }) }));
  no(p.classify({ source: 'cleanup', role: 'cleanup', method: 'DELETE', url: BACKEND + '/storage/v1/object/courier-kyc', ...body({ prefixes: ['other/' + name] }) }));
  no(p.classify({ source: 'browser', role: 'courier', method: 'DELETE', url: BACKEND + '/storage/v1/object/courier-kyc', ...body({ prefixes: [name] }) }));
});
test('MFA factor operations are reviewer-only against the registered factor', () => {
  const p = createJourneyPolicy(ctx());
  const challenge = BACKEND + `/auth/v1/factors/${FACTOR}/challenge`;
  const verify = BACKEND + `/auth/v1/factors/${FACTOR}/verify`;
  ok(p.classify(req('admin', 'POST', challenge, body({ challenge_type: 'totp' }))));
  ok(p.classify(req('admin', 'POST', verify, body({ challenge_id: U(22), code: '123456' }))));
  no(p.classify(req('courier', 'POST', challenge, body({ challenge_type: 'totp' }))));
  no(p.classify(req('admin', 'POST', BACKEND + `/auth/v1/factors/${U(99)}/challenge`, body({ challenge_type: 'totp' }))));
  no(p.classify(req('admin', 'POST', verify, body({ challenge_id: U(22), code: '12ab56' }))));
});
test('request and GPS caps fail closed', () => {
  const p = createJourneyPolicy(ctx()); p.noteAssignment(ASSIGNMENT);
  const loc = BACKEND + '/rest/v1/rpc/courier_record_location';
  const d = { p_assignment_id: ASSIGNMENT, p_latitude: 6.5, p_longitude: 3.3, p_accuracy: 12, p_captured_at: new Date().toISOString() };
  for (let i = 0; i < LIMITS.gpsSamples; i++) ok(p.classify(req('courier', 'POST', loc, body(d))));
  no(p.classify(req('courier', 'POST', loc, body(d))), /cap/i);
});
test('policy module performs no network I/O', () => {
  const source = readFileSync(new URL('./fixtures/delivery-journey-policy.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bfetch\s*\(|node:http|https\.request|XMLHttpRequest/);
});
