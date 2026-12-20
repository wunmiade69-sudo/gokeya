// Offline cleanup-guard tests. Fake APIs and real shared policy; no Storage,
// SQL, Auth or network operations. Negative cases must fail for the right reason.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createJourneyPolicy } from './fixtures/delivery-journey-policy.mjs';
import {
  verifyDetachReceipt, verifyCleanupSession, verifyVersioning, enumerateFixtureObjects,
  classifyFixtureDelete, verifyResidual, completionReceipt, verifyDependencies,
} from './fixtures/delivery-journey-cleanup.mjs';

const BACKEND = 'https://ychrpqszowkdaywtfmca.supabase.co';
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const ids = { customer: U(1), merchant: U(2), courier: U(3), stranger: U(4), admin: U(5),
  store: U(6), product: U(7), order: U(8), suborder: U(9), cancel_order: U(10), cancel_suborder: U(11),
  race_order: U(12), race_suborder: U(13) };
const actors = Object.fromEntries(['customer', 'merchant', 'courier', 'stranger', 'admin'].map((role) => [role,
  { id: ids[role], email: `journey-${ids[role]}@invalid.test`, password: `pw-${role}` }]));
const fixture = { projectUrl: BACKEND, run: 'run-marker', ids, actors, reference: 'PAXI-JOURNEY-run-marker' };
const names = [U(30) + '.png', U(31) + '.png', U(32) + '.png'];
const listed = names.map((name, i) => ({ name, id: 'obj' + i }));
const jwt = (payload) => 'h.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.s';
<<<<<<< HEAD
const stops = (fn, reason) => assert.throws(fn, (e) => /STOP:/.test(e.message) && (!reason || reason.test(e.message)));
=======
const stops = (fn, reason) => assert.throws(fn, (e) => /STOP:/.test(e.message) && (!reason || reason.test(e.message));
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76

test('detach receipt requires matching project/run/ownership/target and completion flags', () => {
  const good = { projectUrl: BACKEND, fixtureRun: 'run-marker', ownershipUserId: ids.courier,
    targetBucket: 'courier-kyc', detachedDocuments: true, unlockedDraft: true };
  assert.equal(verifyDetachReceipt(good, fixture), true);
  stops(() => verifyDetachReceipt({ ...good, fixtureRun: 'other' }, fixture), /run mismatch/);
  stops(() => verifyDetachReceipt({ ...good, projectUrl: 'https://evil.invalid' }, fixture), /project mismatch/);
  stops(() => verifyDetachReceipt({ ...good, ownershipUserId: ids.stranger }, fixture), /ownership mismatch/);
  stops(() => verifyDetachReceipt({ ...good, targetBucket: 'other' }, fixture), /target mismatch/);
  stops(() => verifyDetachReceipt({ ...good, detachedDocuments: false }, fixture), /incomplete/);
});
test('cleanup session needs server-side draft and empty documents, not just a decoded token', () => {
  const claims = { sub: ids.courier, exp: Math.floor(Date.now() / 1000) + 3600 };
  const workspace = { profile: { verification_status: 'draft' }, documents: [] };
  const input = { session: { access_token: jwt(claims) }, claims, workspace, fixture };
  assert.equal(verifyCleanupSession(input), true);
  stops(() => verifyCleanupSession({ ...input, claims: { ...claims, sub: ids.stranger } }), /not the fixture courier/);
  stops(() => verifyCleanupSession({ ...input, claims: { ...claims, exp: Math.floor(Date.now() / 1000) - 5 } }), /not fresh/);
  stops(() => verifyCleanupSession({ ...input, workspace: { profile: { verification_status: 'approved' }, documents: [] } }), /detach/);
  stops(() => verifyCleanupSession({ ...input, workspace: { profile: { verification_status: 'draft' }, documents: [{ id: 1 }] } }), /detach document/);
});
test('versioning unknown/enabled stops unless a reviewed version cleanup exists', () => {
  assert.equal(verifyVersioning('disabled'), true);
  assert.equal(verifyVersioning('unsupported'), true);
  stops(() => verifyVersioning('unknown'), /versioning unknown/);
  stops(() => verifyVersioning('enabled'), /versioning enabled/);
  assert.equal(verifyVersioning('enabled', { reviewedVersionCleanup: true }), true);
});
test('enumeration matches the exact inventory, refusing extra/missing/foreign/duplicate entries', () => {
  assert.deepEqual(enumerateFixtureObjects(listed, fixture, names), names.map((n) => ids.courier + '/' + n));
  stops(() => enumerateFixtureObjects([...listed, { name: U(33) + '.png', id: 'x' }], fixture, names), /count/);
  stops(() => enumerateFixtureObjects(listed.slice(0, 2), fixture, names), /count/);
  stops(() => enumerateFixtureObjects([{ ...listed[0], name: U(99) + '.png' }, ...listed.slice(1)], fixture, names), /inventory/);
  stops(() => enumerateFixtureObjects([{ ...listed[0], name: 'folder', id: 'x' }, ...listed.slice(1)], fixture, names), /unexpected object/);
  stops(() => enumerateFixtureObjects([{ ...listed[0], id: '' }, ...listed.slice(1)], fixture, names), /unexpected object/);
  stops(() => enumerateFixtureObjects([listed[0], listed[0], listed[1]], fixture, names), /duplicate/);
});
test('fixture delete classification uses the shared fail-closed policy', () => {
  const policy = createJourneyPolicy({ site: 'http://127.0.0.1:8788', merchant: 'http://127.0.0.1:8789',
    backend: BACKEND, ids, actors, reference: fixture.reference });
  const paths = names.map((n) => ids.courier + '/' + n);
  assert.equal(classifyFixtureDelete(policy, paths).allow, true);
  stops(() => classifyFixtureDelete(policy, []), /refused by policy/);
  stops(() => classifyFixtureDelete(policy, ['other-owner/' + names[0]]), /refused by policy/);
});
test('residual verification and independent receipt only follow a clean deletion', () => {
  assert.equal(verifyResidual([]), true);
  stops(() => verifyResidual([{ name: names[0] }]), /remain/);
  const receipt = completionReceipt({ fixture, paths: names.map((n) => ids.courier + '/' + n), artifactHash: 'a'.repeat(64) });
  assert.equal(receipt.kind, 'storage-cleanup-complete');
  assert.equal(receipt.verifiedResidual, true);
  assert.equal(receipt.fixtureRun, fixture.run);
  assert.equal(receipt.deletedCount, 3);
  stops(() => completionReceipt({ fixture, paths: [], artifactHash: 'a'.repeat(64) }), /bounded deletion set/);
  stops(() => completionReceipt({ fixture, paths: names, artifactHash: '' }), /artifact hash/);
});
test('unexpected dependency counts stop the final SQL cleanup', () => {
  const expected = { pings: 4, assignments: 3, confirmations: 1, outbox: 6, audit: 5 };
  assert.equal(verifyDependencies({ ...expected }, expected), true);
  stops(() => verifyDependencies({ ...expected, audit: 9 }, expected), /unexpected dependency count/);
  stops(() => verifyDependencies({ pings: 4 }, expected), /inventory missing/);
});
test('cleanup helper and tool contain no bucket-wide or SQL metadata deletion', () => {
  const helper = readFileSync(new URL('./fixtures/delivery-journey-cleanup.mjs', import.meta.url), 'utf8');
  const tool = readFileSync(new URL('./cleanup_delivery_journey_storage.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(helper + tool, /\bdelete\s+from\s+storage\.objects|empty_bucket|delete_bucket/i);
  assert.doesNotMatch(helper, /\bfetch\s*\(/);
  assert.match(tool, /classifyFixtureDelete|verifyDetachReceipt|verifyVersioning/);
});
