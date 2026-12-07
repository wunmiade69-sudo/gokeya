#!/usr/bin/env node
/* Actual HTTP read/denial contracts, staging only. No mutation RPC, upload,
 * signed-link POST, order creation or provider request is allowed here. */
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { courierWorkspaceResult } from '../web/courier-api.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const expected = 'https://ychrpqszowkdaywtfmca.supabase.co';
const out = process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-courier-frontend-20261205/staging-reads';
const config = Object.fromEntries(readFileSync(path.join(root, 'web/.dev.vars'), 'utf8').split(/\r?\n/).filter((line) => /^[A-Z_]+=/.test(line)).map((line) => {
  const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, '$2')];
}));
const url = String(process.env.GOKEYA_SUPABASE_URL || config.SUPABASE_URL || expected).replace(/\/+$/, '');
assert.equal(url, expected, 'STOP: selected project is not the approved staging project');
const key = process.env.GOKEYA_SUPABASE_ANON_KEY || config.SUPABASE_ANON_KEY;
assert.ok(key, 'staging public API key must be configured');
const sessions = JSON.parse(readFileSync(process.env.GOKEYA_TEST_SESSIONS || '/tmp/paxi_test_sessions.json', 'utf8'));
const results = [];
const allowedReads = new Set(['courier_get_workspace', 'get_delivery_tracking', 'merchant_find_couriers']);
async function request(resource, token, params) {
  if (params !== undefined) assert.ok(allowedReads.has(resource), 'only explicit read-only RPCs allowed');
  else assert.ok(resource.startsWith('merchants?select=merchant_id&owner_user_id=eq.'), 'only scoped merchant identity lookup allowed');
  const response = await fetch(`${url}/rest/v1/${params === undefined ? resource : `rpc/${resource}`}`, {
    method: params === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(20000), cache: 'no-store',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    ...(params === undefined ? {} : { body: JSON.stringify(params) }),
  });
  const data = await response.json(); return { status: response.status, okay: response.ok, data };
}
async function check(label, task) {
  try { await task(); results.push({ label, okay: true }); console.log(`PASS ${label}`); }
  catch (error) { results.push({ label, okay: false, error: error.name === 'AssertionError' ? error.message.split('\n')[0] : 'Request failed; verify session and network before rerun.' }); console.log(`FAIL ${label}`); }
}

await check('anonymous courier workspace execution denied by actual HTTP API', async () => {
  const answer = await request('courier_get_workspace', key, {});
  assert.ok([401, 403].includes(answer.status)); assert.equal(answer.data.code, '42501');
});
await check('anonymous private delivery tracking denied by actual HTTP API', async () => {
  const answer = await request('get_delivery_tracking', key, { p_order_id: null, p_public_reference: 'COURIER-READ-ONLY-NONEXISTENT' });
  assert.ok([401, 403].includes(answer.status)); assert.equal(answer.data.code, '42501');
});
await check('anonymous courier directory denied by actual HTTP API', async () => {
  const answer = await request('merchant_find_couriers', key, { p_merchant_id: '00000000-0000-4000-8000-000000000000', p_query: '', p_nearby_only: false });
  assert.ok([401, 403].includes(answer.status)); assert.equal(answer.data.code, '42501');
});
for (const role of ['customer', 'merchant', 'admin']) {
  await check(`${role} workspace HTTP response matches the frontend contract`, async () => {
    assert.ok(sessions[role]?.access_token);
    const answer = await request('courier_get_workspace', sessions[role].access_token, {});
    assert.equal(answer.status, 200, 'authenticated read must succeed, not an expired-session denial');
    courierWorkspaceResult(answer.data);
    assert.ok(answer.data.profile === null || answer.data.profile.user_id === sessions[role].user_id);
  });
}
await check('nonexistent signed-in reference lookup returns only a generic authorization refusal', async () => {
  const answer = await request('get_delivery_tracking', sessions.customer.access_token, { p_order_id: null, p_public_reference: 'COURIER-READ-ONLY-NONEXISTENT' });
  assert.ok((answer.status === 400 && answer.data.code === 'P0001' && answer.data.message === 'Not authorized')
    || (answer.status === 403 && answer.data.code === '42501'), 'must receive the generic refusal, never order data or a successful empty result');
});
await check('own merchant directory HTTP response contains only directory projection', async () => {
  assert.ok(sessions.merchant?.user_id);
  const identity = await request(`merchants?select=merchant_id&owner_user_id=eq.${encodeURIComponent(sessions.merchant.user_id)}&limit=1`, sessions.merchant.access_token);
  assert.equal(identity.status, 200); assert.ok(identity.data[0]?.merchant_id, 'existing staging merchant fixture required');
  const answer = await request('merchant_find_couriers', sessions.merchant.access_token, { p_merchant_id: identity.data[0].merchant_id, p_query: '', p_nearby_only: false });
  assert.equal(answer.status, 200); assert.ok(Array.isArray(answer.data));
  const projection = new Set(['user_id', 'display_name', 'vehicle_type', 'service_area', 'distance_km', 'availability_expires_at']);
  for (const row of answer.data) assert.ok(Object.keys(row).every((column) => projection.has(column)));
});
mkdirSync(out, { recursive: true });
const summary = { generatedAt: new Date().toISOString(), project: expected, scope: 'Actual read-only HTTP contracts and anonymous/stranger denials, not an upload/GPS/write/KYC approval test. No records created.', counts: { total: results.length, passed: results.filter((r) => r.okay).length, failed: results.filter((r) => !r.okay).length }, results };
writeFileSync(path.join(out, 'courier-staging-reads.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`Staging courier reads: ${summary.counts.passed}/${summary.counts.total} PASS`);
process.exitCode = summary.counts.failed ? 1 : 0;
