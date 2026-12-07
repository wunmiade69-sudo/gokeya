#!/usr/bin/env node
/* Safe REST-only regression for the explicitly selected GOKEYA staging host.
 * No SQL, account, order, payment or provider mutation is performed. Anonymous
 * lookup calls only touch the existing short-lived rate-limit counters. The
 * synthetic reference is deliberately invalid, so it cannot select an order.
 * This does NOT replace the privileged SQL security/cleanup regression.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXPECTED_URL = 'https://ychrpqszowkdaywtfmca.supabase.co';
const settings = Object.fromEntries(readFileSync(
  fileURLToPath(new URL('../web/.dev.vars', import.meta.url)), 'utf8',
).split(/\r?\n/).filter((line) => line && !line.trimStart().startsWith('#') && line.includes('='))
  .map((line) => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^(["'])(.*)\1$/, '$2')];
  }));
assert.equal(settings.SUPABASE_URL?.replace(/\/$/, ''), EXPECTED_URL,
  'Refusing to test a project other than the owner-selected staging project');
assert.ok(settings.SUPABASE_ANON_KEY, 'A local staging public API key is required');

let checks = 0;
const check = (label, condition) => {
  assert.ok(condition, label);
  checks += 1;
  console.log(`PASS: ${label}`);
};

async function request(path, body) {
  const response = await fetch(`${EXPECTED_URL}/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      apikey: settings.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${settings.SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  return { ok: response.ok, status: response.status, data };
}

function isDenied(result) {
  return !result.ok && [401, 403, 404].includes(result.status)
    && ['42501', 'PGRST202', 'PGRST205'].includes(result.data?.code);
}

async function main() {
  console.log(`Target: ${EXPECTED_URL} (anonymous REST; no payment simulation)`);

  check('anonymous callers cannot read rate-limit counters', isDenied(await request(
    'rpc_rate_limit_counters?select=bucket_key&limit=1',
  )));
  check('anonymous callers cannot invoke the rate-limit write helper', isDenied(await request(
    'rpc/rpc_rate_limit_hit', {
      p_bucket_key: 'gokeya-audit-denied', p_limit: 1, p_window_seconds: 60,
    },
  )));
  check('anonymous callers cannot invoke the client-fingerprint helper', isDenied(await request(
    'rpc/rpc_client_fingerprint', {},
  )));

  const reference = `AUDIT-NONORDER-${randomBytes(6).toString('hex')}`;
  const started = Date.now();
  let allowed = 0;
  let blocked = 0;
  for (let index = 0; index < 25; index += 1) {
    assert.ok(Date.now() - started < 45000,
      'Network too slow for one fixed-window measurement; result is inconclusive, not a product defect');
    const result = await request('rpc/lookup_public_order', {
      p_public_reference: reference,
      p_customer_phone: '+2340000000000',
    });
    if (index < 20) {
      assert.ok(result.ok && result.data === null,
        `Lookup ${index + 1} should be allowed and disclose no order (HTTP ${result.status})`);
      allowed += 1;
    } else {
      assert.ok(!result.ok && result.data?.code === 'P0001'
        && /Too many attempts for this order reference/.test(result.data?.message || ''),
      `Lookup ${index + 1} should be blocked by the per-reference limit (HTTP ${result.status})`);
      blocked += 1;
    }
  }
  check('one fixed window contains exactly 20 allowed / 5 blocked of 25 lookups',
    allowed === 20 && blocked === 5 && Date.now() - started < 60000);

  const otherReference = await request('rpc/lookup_public_order', {
    p_public_reference: `${reference}-OTHER`, p_customer_phone: '+2340000000000',
  });
  check('a separate synthetic reference remains usable without disclosing an order',
    otherReference.ok && otherReference.data === null);

  console.log(`PASS: ${checks}/${checks} staging REST security checks; 20 allowed / 5 blocked. No order/payment records created.`);
}

main().catch((error) => {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
});
