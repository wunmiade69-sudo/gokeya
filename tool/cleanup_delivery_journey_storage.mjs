#!/usr/bin/env node
/* STAGING ONLY. Run AFTER guarded detach.sql and BEFORE cleanup.sql.
 * Deletes only this private synthetic courier's objects using its real session.
 * Never deletes storage metadata via SQL; never prints tokens or signed URLs.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixturePath = process.env.GOKEYA_DELIVERY_FIXTURE;
assert.ok(fixturePath, 'GOKEYA_DELIVERY_FIXTURE required; operator must first run guarded detach.sql');
const directory = path.dirname(fixturePath);
const fixture = JSON.parse(readFileSync(fixturePath));
const backend = 'https://ychrpqszowkdaywtfmca.supabase.co';
assert.equal(fixture.projectUrl, backend);
assert.equal(fixture.syntheticEvidenceOnly, true);
assert.match(fixture.ids.courier, /^[0-9a-f-]{36}$/);
const session = JSON.parse(readFileSync(path.join(directory, 'courier-session.json')));
const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url'));
assert.equal(claims.sub, fixture.ids.courier);
assert.ok(claims.exp * 1000 > Date.now() + 30000, 'Fresh fixture courier session required');
const config = Object.fromEntries(readFileSync(path.join(root, 'web/.dev.vars'), 'utf8').split(/\r?\n/).filter((s) => /^[A-Z_]+=/.test(s)).map((s) => {
  const at = s.indexOf('='); return [s.slice(0, at), s.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, '$2')];
}));
assert.equal(config.SUPABASE_URL.replace(/\/+$/, ''), backend);
async function request(endpoint, method, body) {
  const response = await fetch(`${backend}/${endpoint}`, { method, headers: {
    apikey: config.SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json',
  }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
  assert.ok(response.ok, `Cleanup HTTP refused (${response.status}); stop and inspect without blind retry`);
  return response.json();
}
const state = await request('rest/v1/rpc/courier_get_workspace', 'POST', {});
assert.equal(state.profile?.verification_status, 'draft', 'Guarded detach.sql must unlock this synthetic courier first');
assert.equal(state.documents.length, 0, 'Detach document records before deleting fixture bytes');
const list = () => request('storage/v1/object/list/courier-kyc', 'POST', { prefix: fixture.ids.courier + '/', limit: 100, offset: 0 });
const objects = await list();
assert.ok(Array.isArray(objects) && objects.length <= 3, 'Unexpected fixture object count; stop');
const prefixes = objects.map((object) => {
  assert.match(object.name, /^[0-9a-f-]{36}\.png$/, 'Unexpected synthetic object name; stop');
  assert.ok(object.id, 'Refuse directory traversal or a folder entry');
  return fixture.ids.courier + '/' + object.name;
});
if (prefixes.length) await request('storage/v1/object/courier-kyc', 'DELETE', { prefixes });
const remaining = await list();
assert.equal(remaining.length, 0, 'Fixture bytes remain; do not run database cleanup yet');
const report = { at: new Date().toISOString(), fixtureRun: fixture.run, projectUrl: backend,
  scope: 'Real Storage API deletion by the detached synthetic courier. No SQL Storage deletion.',
  objectsDeleted: prefixes.length, objectsRemaining: remaining.length };
writeFileSync(path.join(directory, 'storage-cleanup-report.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify(report));
