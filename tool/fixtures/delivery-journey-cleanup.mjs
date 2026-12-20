// Fixture-only Storage/dependency guards for delivery-journey cleanup.
// PURE decisions; the caller performs all I/O. No bucket-wide deletion, no
// SQL Storage metadata edit, no decoded-JWT authorization, no blind replay.
import assert from 'node:assert/strict';

const UUID = /^[0-9a-f-]{36}$/;
const NAME = /^[0-9a-f-]{36}\.png$/;
const stop = (message) => { throw new Error('STOP: ' + message); };

export function verifyDetachReceipt(receipt, fixture) {
  assert.ok(receipt && typeof receipt === 'object', 'detach receipt missing');
  if (receipt.projectUrl !== fixture.projectUrl) stop('detach receipt project mismatch');
  if (receipt.fixtureRun !== fixture.run) stop('detach receipt run mismatch');
  if (receipt.ownershipUserId !== fixture.ids.courier) stop('detach receipt ownership mismatch');
  if (receipt.targetBucket !== 'courier-kyc') stop('detach receipt target mismatch');
  if (receipt.detachedDocuments !== true || receipt.unlockedDraft !== true) stop('detach receipt incomplete');
  return true;
}

<<<<<<< HEAD
// Fresh authority is established by a server-side workspace read, never by
// decoding a JWT. The decoded claims are only a local consistency check.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
export function verifyCleanupSession({ session, claims, workspace, fixture }) {
  if (!session?.access_token || !claims || claims.sub !== fixture.ids.courier) stop('cleanup session is not the fixture courier');
  if (!(claims.exp * 1000 > Date.now() + 30000)) stop('cleanup session is not fresh');
  if (!workspace || workspace.profile?.verification_status !== 'draft') stop('guarded detach.sql did not unlock the courier draft');
  if (!Array.isArray(workspace.documents) || workspace.documents.length !== 0) stop('detach document records before deleting bytes');
  return true;
}

export function verifyVersioning(state, { reviewedVersionCleanup = false } = {}) {
  if (state === 'disabled' || state === 'unsupported') return true;
  if (state === 'enabled' && reviewedVersionCleanup === true) return true;
  stop('bucket versioning ' + String(state) + ' has no reviewed fixture-specific version cleanup');
}

<<<<<<< HEAD
// Enumeration must match the exact known inventory: no missing, extra or
// foreign object, no directory entries, no prefix-only destructive fallback.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
export function enumerateFixtureObjects(listed, fixture, expectedNames) {
  if (!Array.isArray(listed)) stop('object listing is not an array');
  if (listed.length > 3 || listed.length !== expectedNames.length) stop('unexpected fixture object count');
  const names = listed.map((object) => {
    if (!object || !NAME.test(object.name) || !object.id || !object.name) stop('unexpected object entry');
    return object.name;
  });
  const unique = new Set(names);
  if (unique.size !== names.length) stop('duplicate object entries');
  for (const name of names) if (!expectedNames.includes(name)) stop('object outside the fixture inventory: ' + name);
  for (const expected of expectedNames) if (!names.includes(expected)) stop('fixture object missing from listing');
  return names.map((name) => fixture.ids.courier + '/' + name);
}

export function classifyFixtureDelete(policy, paths) {
  const decision = policy.classify({ source: 'cleanup', role: 'cleanup', method: 'DELETE',
    url: 'https://ychrpqszowkdaywtfmca.supabase.co/storage/v1/object/courier-kyc',
    bodyText: JSON.stringify({ prefixes: paths }) });
  if (!decision.allow) stop('delete refused by policy: ' + decision.reason);
  return decision;
}

export function verifyResidual(listedAgain) {
  if (!Array.isArray(listedAgain) || listedAgain.length !== 0) stop('fixture bytes remain; do not run final SQL cleanup');
  return true;
}

<<<<<<< HEAD
// An independent receipt is emitted only after the API deletion and a fresh
// residual verification; it is not the cleanup tool's own success boolean.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
export function completionReceipt({ fixture, paths, artifactHash, at = new Date().toISOString() }) {
  if (!Array.isArray(paths) || paths.length < 1 || paths.length > 3) stop('receipt has no bounded deletion set');
  if (!UUID.test(artifactHash || '') && !/^[0-9a-f]{64}$/.test(artifactHash || '')) stop('receipt missing artifact hash');
  return { kind: 'storage-cleanup-complete', projectUrl: fixture.projectUrl, fixtureRun: fixture.run,
    ownerUserId: fixture.ids.courier, targetBucket: 'courier-kyc', deletedPaths: paths,
    deletedCount: paths.length, artifactHash, verifiedResidual: true, at };
}

<<<<<<< HEAD
// Unexpected dependent records stop the final SQL cleanup rather than widening
// the delete set. Expected values come from the reviewed fixture inventory.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
export function verifyDependencies(state, expected) {
  for (const [key, count] of Object.entries(expected)) {
    if (!Number.isInteger(state?.[key])) stop('dependency inventory missing: ' + key);
    if (state[key] !== count) stop('unexpected dependency count for ' + key + ': ' + state[key] + ' != ' + count);
  }
  return true;
<<<<<<< HEAD
}
=======
}
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
