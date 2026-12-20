#!/usr/bin/env node
/* STAGING ONLY. Run AFTER guarded detach.sql and BEFORE cleanup.sql.
 * Deletes only this synthetic courier's registered object bytes via its real
 * session. No bucket-wide delete, no SQL Storage metadata edit, no token log.
 * Refuses when versioning/ownership/detach/dependencies are not proven.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJourneyPolicy } from './fixtures/delivery-journey-policy.mjs';
import {
  verifyDetachReceipt, verifyCleanupSession, verifyVersioning, enumerateFixtureObjects,
  classifyFixtureDelete, verifyResidual, completionReceipt, verifyDependencies,
} from './fixtures/delivery-journey-cleanup.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixturePath = process.env.GOKEYA_DELIVERY_FIXTURE;
assert.ok(fixturePath, 'GOKEYA_DELIVERY_FIXTURE required; operator must first run guarded detach.sql');
const directory = path.dirname(fixturePath);
const fixture = JSON.parse(readFileSync(fixturePath));
const backend = 'https://ychrpqszowkdaywtfmca.supabase.co';
assert.equal(fixture.projectUrl, backend);
assert.equal(fixture.syntheticEvidenceOnly, true);
assert.match(fixture.ids.courier, /^[0-9a-f-]{36}$/);
const config = Object.fromEntries(readFileSync(path.join(root, 'web/.dev.vars'), 'utf8').split(/\r?\n/).filter((s) => /^[A-Z_]+=/.test(s)).map((s) => {
  const at = s.indexOf('='); return [s.slice(0, at), s.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, '$2')];
}));
assert.equal(config.SUPABASE_URL.replace(/\/+$/, ''), backend);

const detachReceipt = JSON.parse(readFileSync(path.join(directory, 'detach-receipt.json')));
verifyDetachReceipt(detachReceipt, fixture);
verifyVersioning(process.env.GOKEYA_KYC_VERSIONING || 'unknown', {
  reviewedVersionCleanup: process.env.GOKEYA_KYC_VERSION_REVIEWED === 'true',
});
const session = JSON.parse(readFileSync(path.join(directory, 'courier-session.json')));
const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url'));
const policy = createJourneyPolicy({
  site: 'http://127.0.0.1:8788', merchant: 'http://127.0.0.1:8789', backend,
  ids: fixture.ids, actors: fixture.actors, reference: fixture.reference,
});
async function request(endpoint, method, body) {
  const url = backend + '/' + endpoint;
  const decision = policy.classify({ source: 'cleanup', role: 'cleanup', method, url,
    bodyText: body === undefined ? undefined : JSON.stringify(body) });
  assert.equal(decision.allow, true, 'Cleanup request refused by policy: ' + decision.reason);
  const response = await fetch(url, { method, headers: {
    apikey: config.SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json',
  }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(25000) });
  assert.ok(response.ok, `Cleanup HTTP refused (${response.status}); stop and inspect without blind retry`);
  return response.json();
}
const state = await request('rest/v1/rpc/courier_get_workspace', 'POST', {});
verifyCleanupSession({ session, claims, workspace: state, fixture });
const expectedNames = JSON.parse(readFileSync(path.join(directory, 'courier-objects.json'))).names;
const list = () => request('storage/v1/object/list/courier-kyc', 'POST', { prefix: fixture.ids.courier + '/', limit: 100, offset: 0 });
const paths = enumerateFixtureObjects(await list(), fixture, expectedNames);
classifyFixtureDelete(policy, paths);
if (paths.length) await request('storage/v1/object/courier-kyc', 'DELETE', { prefixes: paths });
verifyResidual(await list());
verifyDependencies(JSON.parse(readFileSync(path.join(directory, 'dependency-inventory.json'))), {
  pings: 4, assignments: 3, confirmations: 1, outbox: 6, audit: 5,
});
const artifactHash = createHash('sha256').update(readFileSync(fixturePath)).digest('hex');
const receipt = completionReceipt({ fixture, paths, artifactHash });
writeFileSync(path.join(directory, 'storage-cleanup-receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ kind: receipt.kind, fixtureRun: receipt.fixtureRun, deletedCount: receipt.deletedCount, verifiedResidual: true }));
