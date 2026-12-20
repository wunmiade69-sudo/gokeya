// Meaningful offline guards for the assembled staging harness. Mutation and
// recovery happen in memory only; repository source is never written. A harness
// refusal is local safety evidence and is never presented as backend enforcement.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createJourneyPolicy } from './fixtures/delivery-journey-policy.mjs';

const file = new URL('./test_delivery_journey_staging.mjs', import.meta.url);
const SRC = readFileSync(file, 'utf8');
const hash = (s) => createHash('sha256').update(s).digest('hex');

function violations(source) {
  const found = [];
  if (/\bRESUME\b|\bCODE_DIAGNOSTIC\b|journey-started-resume/.test(source)) found.push('legacy blind resume path');
  if (/GOKEYA_TEST_SESSIONS|prepare_test_sessions/.test(source)) found.push('shared prepared session read');
  if (/addScriptToEvaluateOnNewDocument[\s\S]*?paxi-auth-session/.test(source)) found.push('browser session injection');
  if (!/createJourneyPolicy/.test(source) || !/classifyOrThrow/.test(source)) found.push('shared policy not integrated');
  if (!/classifyOrThrow[\s\S]*?\bfetch\s*\(/.test(source)) found.push('direct fetch without policy');
  if (!/48 \* 60 \* 60 \* 1000/.test(source) || !/payout_eligible_at/.test(source)) found.push('48-hour payout assertion missing');
  if (!/safeMessage/.test(source)) found.push('diagnostics not sanitized');
  if (/merchantStage\(\s*['"]out_for_delivery['"]\s*\)/.test(source)) found.push('dispatch fallback masks failed collection');
  if (!/LIMITS\.journeyWallClockMs/.test(source) || !/LIMITS\.journeyRequests/.test(source)) found.push('request/wall-clock caps missing');
  if (!/negativeProbe/.test(source)) found.push('no explicit negative probes');
  if (!/kind:\s*['"]harness-refusal['"]/.test(source)) found.push('harness refusal not distinguished from backend');
  return found;
}

test('assembled harness has no legacy blind paths or session injection', () => {
  assert.deepEqual(violations(SRC), []);
});
test('gate and direct transports apply the policy before any real fetch', () => {
  const gateAt = SRC.indexOf('async function gate(');
  const gateClassify = SRC.indexOf('policy.classify', gateAt);
  const gateContinue = SRC.indexOf('Fetch.continueRequest', gateAt);
  assert.ok(gateAt > 0 && gateClassify > 0 && gateContinue > gateClassify);
  const httpAt = SRC.indexOf('async function http(');
  const httpClassify = SRC.indexOf('classifyOrThrow', httpAt);
  const httpFetch = SRC.indexOf('await fetch(', httpAt);
  assert.ok(httpAt > 0 && httpClassify > 0 && httpFetch > httpClassify);
  const signedAt = SRC.indexOf('async function signedDownload(');
  assert.ok(SRC.indexOf('classifyOrThrow', signedAt) > 0);
});
test('policy still refuses an external host and a local write for the harness context', () => {
  const ctx = { site: 'http://127.0.0.1:8788', merchant: 'http://127.0.0.1:8789',
    backend: 'https://ychrpqszowkdaywtfmca.supabase.co',
    ids: { order: 'a', courier: 'b', store: 'c', admin: 'd' },
    actors: { admin: { id: 'd' } }, reference: 'PAXI-JOURNEY-x' };
  const p = createJourneyPolicy(ctx);
  assert.equal(p.classify({ role: 'admin', method: 'POST', url: 'https://cdn.invalid/collect' }).allow, false);
  assert.equal(p.classify({ role: 'admin', method: 'POST', url: 'http://127.0.0.1:8788/courier' }).allow, false);
});
test('deliberate 48-hour mutation fails the guard and exact restore recovers', () => {
  const before = hash(SRC);
  const mutated = SRC.replace('48 * 60 * 60 * 1000', '1 * 60 * 60 * 1000');
  assert.notEqual(mutated, SRC);
  assert.ok(violations(mutated).includes('48-hour payout assertion missing'));
  const restored = mutated.replace('1 * 60 * 60 * 1000', '48 * 60 * 60 * 1000');
  assert.equal(restored, SRC);
  assert.equal(hash(restored), before);
  assert.deepEqual(violations(restored), []);
});
test('deliberate shared-session mutation fails the guard and exact restore recovers', () => {
  const before = hash(SRC);
  const mutated = SRC.replace('const KEY = config.SUPABASE_ANON_KEY;', 'const KEY = process.env.GOKEYA_TEST_SESSIONS;');
  assert.ok(violations(mutated).includes('shared prepared session read'));
  const restored = mutated.replace('const KEY = process.env.GOKEYA_TEST_SESSIONS;', 'const KEY = config.SUPABASE_ANON_KEY;');
  assert.equal(restored, SRC);
  assert.equal(hash(restored), before);
});
test('mutation exercise never wrote repository source', () => {
  assert.equal(hash(readFileSync(file, 'utf8')), hash(SRC));
});
