#!/usr/bin/env node
/* Explicit opt-in REAL Flutterwave TEST API probe. Never uses real card data.
 * Credentials and raw replies stay in a mode-0700 evidence directory OUTSIDE
 * the repository. No Supabase writes, deployments, provider enabling or payout.
 * One mutation attempt per phase; inspect private state after interruption.
 * Usage: GOKEYA_FLW_EVIDENCE=/private/evidence node tool/test_flutterwave_sandbox.mjs <phase>
 */
import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAllowedPaymentLink } from '../web/payments.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = process.env.GOKEYA_FLW_EVIDENCE;
assert.ok(OUT && path.isAbsolute(OUT), 'Absolute external evidence directory required');
assert.ok(!realpathSync(OUT).startsWith(realpathSync(ROOT) + path.sep), 'Evidence must be outside repository');
assert.equal(statSync(OUT).mode & 0o077, 0, 'Evidence directory must be private');
const PRIVATE = path.join(OUT, 'private');
const keys = JSON.parse(readFileSync(path.join(PRIVATE, 'credentials.json'), 'utf8'));
assert.match(keys.secretKey, /^FLWSECK_TEST-/);
assert.match(keys.publicKey, /^FLWPUBK_TEST-/);
const phase = process.argv[2];
assert.ok(['initiate', 'charges', 'refunds', 'refund-status', 'preauth-void', 'refund-diagnostics', 'partial-remainder', 'final-audit'].includes(phase), 'Unknown explicit phase');
const marker = path.join(PRIVATE, phase + '-started.json');
writeFileSync(marker, JSON.stringify({ at: new Date().toISOString(), phase }) + '\n', { flag: 'wx', mode: 0o600 });
const statePath = path.join(PRIVATE, 'state.json');
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { run: randomUUID(), transactions: {}, refunds: [] };
const results = [], requests = [];
const startedAt = new Date().toISOString();
const realFetch = globalThis.fetch.bind(globalThis);
const privateSave = () => writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
const redact = value => {
  let text = String(value);
  for (const secret of Object.values(keys)) text = text.split(secret).join('[REDACTED]');
  return text.replace(/FLW(?:SECK|PUBK)[A-Za-z0-9_-]+/g, '[REDACTED]').slice(0, 400);
};
function check(label, okay, detail = null) {
  results.push({ label, okay: !!okay, detail });
  console.log(`${okay ? 'PASS' : 'FAIL'} ${label}`);
}
function reference() { return 'PAXI-' + randomBytes(9).toString('hex').toUpperCase(); }
function record(name, payload) {
  const filename = `${phase}-${name}.json`;
  writeFileSync(path.join(PRIVATE, filename), JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
  return filename;
}
globalThis.fetch = async (url, options = {}) => {
  const u = new URL(String(url));
  assert.equal(u.origin, 'https://api.flutterwave.com', 'Provider requests limited to official HTTPS host');
  assert.ok(u.pathname.startsWith('/v3/'), 'Only existing v3 integration is exercised');
  assert.ok(!/transfers|subaccounts|payout|bills/.test(u.pathname), 'No payout or unrelated account operations');
  const method = options.method ?? 'GET';
  assert.ok(['GET', 'POST'].includes(method));
  const begin = new Date().toISOString();
  try {
    const response = await realFetch(u, { ...options, redirect: 'error', signal: AbortSignal.timeout(45000) });
    requests.push({ method, path: u.pathname, queryType: u.searchParams.get('type'), status: response.status, startedAt: begin, finishedAt: new Date().toISOString() });
    return response;
  } catch (error) {
    requests.push({ method, path: u.pathname, startedAt: begin, error: redact(error.message) });
    throw error; // NEVER retry an uncertain mutation.
  }
};
async function api(endpoint, body = null) {
  const response = await fetch('https://api.flutterwave.com/v3' + endpoint, {
    method: body === null ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer ' + keys.secretKey, 'Content-Type': 'application/json' },
    ...(body === null ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => ({}));
  return { httpStatus: response.status, payload };
}
function encrypt(payload) {
  const cipher = createCipheriv('des-ede3', Buffer.from(keys.encryptionKey), null);
  return Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]).toString('base64');
}
async function adapter() {
  // Deno removes these type-only imports. The Node test shim performs only that
  // module resolution step; all payment/refund logic comes from actual sources.
  const moduleRoot = path.join(ROOT, 'supabase/functions/_shared/payment');
  const uri = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const types = uri(stripTypeScriptTypes(readFileSync(path.join(moduleRoot, 'types.ts'), 'utf8'), { mode: 'transform', disableExperimentalWarning: true }));
  const moneySource = readFileSync(path.join(moduleRoot, 'money.ts'), 'utf8').replace("'./types.ts'", JSON.stringify(types));
  const money = uri(stripTypeScriptTypes(moneySource, { mode: 'transform', disableExperimentalWarning: true }));
  const original = readFileSync(path.join(moduleRoot, 'flutterwave.ts'), 'utf8');
  const typeStart = original.indexOf('import {\n  InitiatePaymentInput,');
  const typeEnd = original.indexOf("} from './types.ts'", typeStart);
  assert.ok(typeStart >= 0 && typeEnd > typeStart, 'Resolve only actual type imports');
  const source = (original.slice(0, typeStart) + original.slice(typeEnd + "} from './types.ts'".length))
    .replace("'./money.ts'", JSON.stringify(money));
  globalThis.Deno = { env: { get: name => name === 'FLUTTERWAVE_SECRET_KEY' ? keys.secretKey : undefined } };
  const { FlutterwaveProvider } = await import(uri(stripTypeScriptTypes(source, { mode: 'transform', disableExperimentalWarning: true })));
  return new FlutterwaveProvider();
}
async function charge(label, card, extra = {}) {
  const txRef = reference();
  state.transactions[label] = { txRef, amount: 1000, currency: 'NGN', stage: 'request-started' };
  privateSave();
  const payload = { card_number: card.number, cvv: card.cvv, expiry_month: card.month, expiry_year: card.year,
    currency: 'NGN', amount: '1000', email: 'sandbox-check@gokeya.invalid', fullname: 'GOKEYA Synthetic Sandbox',
    tx_ref: txRef, redirect_url: 'https://example.com/gokeya-sandbox-return', ...extra };
  let reply = await api('/charges?type=card', { client: encrypt(payload) });
  record(label + '-init', reply);
  const mode = reply.payload.meta?.authorization?.mode;
  if (mode === 'pin') {
    payload.authorization = { mode: 'pin', pin: '3310' };
    reply = await api('/charges?type=card', { client: encrypt(payload) });
    record(label + '-pin', reply);
  }
  if (reply.payload.data?.status === 'pending' && reply.payload.meta?.authorization?.mode === 'otp' && reply.payload.data?.flw_ref) {
    reply = await api('/validate-charge', { otp: '12345', flw_ref: reply.payload.data.flw_ref });
    record(label + '-otp', reply);
  }
  const transaction = reply.payload.data;
  state.transactions[label] = { ...state.transactions[label], stage: 'response-received', httpStatus: reply.httpStatus,
    id: transaction?.id ?? null, flwRef: transaction?.flw_ref ?? null, status: transaction?.status ?? null,
    providerStatus: reply.payload.status, message: redact(reply.payload.message ?? ''), authMode: reply.payload.meta?.authorization?.mode ?? null };
  privateSave();
  return { ...reply, transaction };
}
let fatal = null;
try {
  if (phase === 'initiate') {
    const provider = await adapter();
    const txRef = reference();
    state.hosted = { txRef, stage: 'request-started' }; privateSave();
    const reply = await provider.initiatePayment({ amount_kobo: 100000, currency: 'NGN', transaction_reference: txRef,
      redirect_url: 'https://example.com/gokeya-sandbox-return', customer: { name: 'GOKEYA Synthetic Sandbox', email: 'sandbox-check@gokeya.invalid', phone: '+2348000000000' },
      title: 'GOKEYA TEST ONLY', description: 'Owner-authorised sandbox verification; no real product or money', metadata: { sandbox_run: state.run, synthetic: true } });
    record('hosted-response', reply);
    state.hosted = { ...state.hosted, ...reply, stage: 'response-received' }; privateSave();
    const u = new URL(reply.payment_link);
    check('actual application adapter initiates an allowed Flutterwave sandbox hosted checkout', isAllowedPaymentLink(reply.payment_link, 'flutterwave'), { linkHost: u.hostname });
    check('hosted checkout retains the unique test reference', reply.provider_reference === txRef);
    const before = requests.length;
    let refused = false;
    try { await provider.initiatePayment({ amount_kobo: 100001, currency: 'NGN' }); } catch { refused = true; }
    check('actual adapter rejects fractional-major totals before network', refused && requests.length === before);
  }
  if (phase === 'charges') {
    const successCard = { number: '5531886652142950', month: '09', year: '32', cvv: '564' };
    const failCard = { number: '5258585922666506', month: '09', year: '31', cvv: '883' };
    const provider = await adapter();
    for (const label of ['full', 'partial']) {
      const reply = await charge(label, successCard);
      check(label + ': real sandbox synthetic-card charge succeeds', reply.httpStatus === 200 && reply.payload.status === 'success' && reply.transaction?.status === 'successful', { httpStatus: reply.httpStatus, providerStatus: reply.payload.status, status: reply.transaction?.status ?? null });
      if (reply.transaction?.status !== 'successful') continue;
      const tx = state.transactions[label];
      const verified = await provider.verifyPayment({ provider_transaction_id: tx.id, provider_reference: tx.txRef });
      record(label + '-adapter-verified', verified);
      check(label + ': actual adapter independently verifies amount/currency/reference/status', verified.status === 'successful' && verified.amount_kobo === 100000 && verified.currency === 'NGN' && verified.provider_reference === tx.txRef && verified.provider_transaction_id === tx.id,
        { providerFeeKobo: verified.provider_fee_kobo, rawFeeFields: Object.keys(verified.raw?.data ?? {}).filter(name => /fee|commission/.test(name)) });
      const byReference = await api('/transactions/verify_by_reference?tx_ref=' + encodeURIComponent(tx.txRef));
      record(label + '-verify-reference', byReference);
      check(label + ': missed-webhook lookup by reference finds the same provider capture', byReference.httpStatus === 200 && byReference.payload.data?.id === tx.id && byReference.payload.data?.status === 'successful');
    }
    const fail = await charge('insufficient', failCard);
    check('insufficient-funds test card is not treated as a captured payment', fail.transaction?.status !== 'successful' && fail.payload.status !== 'success', { httpStatus: fail.httpStatus, providerStatus: fail.payload.status, transactionStatus: fail.transaction?.status ?? null, message: redact(fail.payload.message ?? '') });
  }
  if (phase === 'refunds') {
    const provider = await adapter();
    for (const [label, amount] of [['full', 1000], ['partial', 400]]) {
      const tx = state.transactions[label];
      assert.ok(tx?.id && tx.status === 'successful', 'Refund restricted to this run successful capture');
      const verified = await provider.verifyPayment({ provider_transaction_id: tx.id, provider_reference: tx.txRef });
      assert.equal(verified.provider_reference, tx.txRef);
      assert.equal(verified.currency, 'NGN'); assert.equal(verified.amount_kobo, 100000);
      state.refunds.push({ label, amount, transactionId: tx.id, stage: 'request-started' }); privateSave();
      const result = await provider.refundPayment({ provider_transaction_id: tx.id, amount_kobo: amount * 100, currency: 'NGN', reason: 'GOKEYA isolated TEST run ' + state.run });
      record(label + '-refund', result);
      Object.assign(state.refunds.at(-1), result, { stage: 'response-received' }); privateSave();
      check(label + ': actual adapter sends the exact sandbox refund and receives a provider refund id', !!result.provider_refund_id, { amountNgn: amount, providerStatus: result.provider_status, isFinal: result.is_final });
      check(label + ': initiated-only refund is not falsely declared final', result.provider_status !== 'completed' || result.is_final === false);
    }
  }
  if (phase === 'refund-status') {
    assert.ok(state.refunds.length >= 2);
    for (const refund of state.refunds) {
      assert.ok(refund.provider_refund_id);
      const reply = await api('/refunds/' + encodeURIComponent(refund.provider_refund_id));
      record(refund.label + '-status', reply);
      const data = reply.payload.data ?? {};
      Object.assign(refund, { statusRead: { httpStatus: reply.httpStatus, providerStatus: reply.payload.status, status: data.status ?? null, amount: data.amount_refunded ?? data.amount ?? null, transactionId: data.tx_id ?? data.transaction_id ?? null } }); privateSave();
      check(refund.label + ': real refund lookup finds this run refund', reply.httpStatus === 200 && reply.payload.status === 'success' && String(data.id) === refund.provider_refund_id, refund.statusRead);
    }
  }
  if (phase === 'preauth-void') {
    const reply = await charge('preauth', { number: '5377283645077450', month: '09', year: '31', cvv: '789' }, { preauthorize: true, usesecureauth: false });
    const tx = state.transactions.preauth;
    if (reply.httpStatus !== 200 || !tx.flwRef || reply.payload.data?.charge_type !== 'preauth') {
      check('sandbox preauthorization is available for a void test', false, { httpStatus: reply.httpStatus, providerStatus: reply.payload.status, status: reply.transaction?.status ?? null, message: redact(reply.payload.message ?? '') });
    } else {
      check('preauthorization creates a hold rather than a capture', ['pending', 'pending-capture'].includes(reply.transaction.status));
      tx.voidStage = 'request-started'; privateSave();
      const result = await api('/charges/' + encodeURIComponent(tx.flwRef) + '/void', {});
      record('void', result);
      tx.voidResult = { httpStatus: result.httpStatus, status: result.payload.status, message: redact(result.payload.message ?? ''), transactionStatus: result.payload.data?.status ?? null }; privateSave();
      check('provider accepts void/reversal of this run uncaptured synthetic-card hold', result.httpStatus === 200 && result.payload.status === 'success', tx.voidResult);
    }
  }
  if (phase === 'refund-diagnostics') {
    // Bounded, read-only diagnostics for this run only. The single-refund
    // documentation inconsistently describes its id as a transaction id.
    for (const refund of state.refunds) {
      const result = await api('/refunds/' + encodeURIComponent(refund.transactionId));
      record(refund.label + '-transaction-id-lookup', result);
      const raw = refund.provider_payload?.data;
      assert.ok(raw?.flw_ref, 'Only a refund reference returned for this run may be queried');
      const listed = await api('/refunds?flw_ref=' + encodeURIComponent(raw.flw_ref) + '&from=2026-12-06&to=2026-12-06&currency=NGN');
      record(refund.label + '-filtered-list', listed);
      const rows = Array.isArray(listed.payload.data) ? listed.payload.data : [];
      const match = rows.find(row => String(row.id) === refund.provider_refund_id && Number(row.transaction_id) === refund.transactionId);
      check(refund.label + ': filtered refund list independently finds the accepted refund', listed.httpStatus === 200 && !!match,
        { singleLookupHttpStatus: result.httpStatus, listHttpStatus: listed.httpStatus, matched: !!match, status: match?.status ?? null });
      refund.diagnostics = { singleLookupHttpStatus: result.httpStatus, listHttpStatus: listed.httpStatus, found: !!match, status: match?.status ?? null };
      privateSave();
    }
  }
  if (phase === 'partial-remainder') {
    const tx = state.transactions.partial;
    const accepted = state.refunds.filter(row => row.label === 'partial' && row.provider_refund_id);
    assert.equal(accepted.length, 1, 'Only the one confirmed partial-refund initiation may precede the remainder');
    assert.equal(accepted[0].amount, 400);
    assert.equal(accepted[0].transactionId, tx.id);
    assert.ok(!state.refunds.some(row => row.stage === 'request-started'), 'Never bypass an uncertain refund');
    const provider = await adapter();
    const verified = await provider.verifyPayment({ provider_transaction_id: tx.id, provider_reference: tx.txRef });
    assert.equal(verified.provider_reference, tx.txRef);
    assert.equal(verified.amount_kobo, 100000);
    assert.equal(verified.currency, 'NGN');
    const amount = 600;
    assert.equal(accepted.reduce((sum, row) => sum + row.amount, 0) + amount, tx.amount);
    state.refunds.push({ label: 'partial-remainder', amount, transactionId: tx.id, stage: 'request-started' }); privateSave();
    const result = await provider.refundPayment({ provider_transaction_id: tx.id, amount_kobo: amount * 100, currency: 'NGN', reason: 'GOKEYA TEST remaining partial refund ' + state.run });
    record('remainder-refund', result);
    Object.assign(state.refunds.at(-1), result, { stage: 'response-received' }); privateSave();
    check('provider accepts only the remaining NGN600 after the NGN400 partial refund', !!result.provider_refund_id,
      { amountNgn: amount, cumulativeRequestedNgn: 1000, providerStatus: result.provider_status, isFinal: result.is_final });
    check('cumulative initiation is not falsely reported as settled refund completion', result.provider_status !== 'completed' || result.is_final === false);
  }
  if (phase === 'final-audit') {
    const provider = await adapter();
    for (const label of ['full', 'partial']) {
      const tx = state.transactions[label];
      const verified = await provider.verifyPayment({ provider_transaction_id: tx.id, provider_reference: tx.txRef });
      record(label + '-final-verified', verified);
      check(label + ': final read-only adapter check retains this run identity, amount, currency and reported provider fee',
        verified.provider_reference === tx.txRef && verified.provider_transaction_id === tx.id && verified.amount_kobo === 100000 && verified.currency === 'NGN' && verified.provider_fee_kobo === Math.round(Number(verified.raw.data.app_fee) * 100),
        { status: verified.status, amountNgn: verified.amount_kobo / 100, providerFeeKobo: verified.provider_fee_kobo });
    }
    const preauth = state.transactions.preauth;
    const result = await api('/transactions/' + encodeURIComponent(preauth.id) + '/verify');
    record('void-final-verified', result);
    check('independent provider lookup confirms that the preauthorization remains voided', result.httpStatus === 200 && result.payload.data?.id === preauth.id && result.payload.data?.status === 'voided', { httpStatus: result.httpStatus, status: result.payload.data?.status ?? null });
    // Refund status already failed the documented lookup and bounded
    // diagnostics. Do not poll that failure or repeat a rejected mutation.
  }
} catch (error) {
  fatal = redact(error.message);
  check('phase completes without blocker', false, { error: fatal });
} finally {
  const counts = { total: results.length, passed: results.filter(x => x.okay).length, failed: results.filter(x => !x.okay).length };
  const sourcePath = path.join(ROOT, 'supabase/functions/_shared/payment/flutterwave.ts');
  const report = { startedAt, finishedAt: new Date().toISOString(), phase, run: state.run,
    scope: 'Real Flutterwave TEST API; official synthetic test cards. Actual application adapter used for initiation, verification and refunds. Direct-card charging/preauthorization are test fixtures, not a new application payment integration. No Supabase/provider-setting/payout/production writes.',
    adapterSha256: createHash('sha256').update(readFileSync(sourcePath)).digest('hex'), counts, results, requests, fatal };
  writeFileSync(path.join(OUT, phase + '-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ phase, counts, report: path.join(OUT, phase + '-report.json'), fatal }));
  process.exitCode = counts.failed ? 1 : 0;
}
