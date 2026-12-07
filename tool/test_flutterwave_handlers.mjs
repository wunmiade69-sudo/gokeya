#!/usr/bin/env node
// Executes the actual Edge Function sources with an in-memory database and
// recorded/synthetic provider replies. NO network, Deno deployment or DB writes.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = process.env.GOKEYA_FLW_EVIDENCE;
const ORIGINAL = process.env.GOKEYA_FLW_ORIGINAL === '1';
const SOURCE_ROOT = process.env.GOKEYA_FLW_SOURCE_ROOT || ROOT;
const results = [];
const startedAt = new Date().toISOString();
const source = name => readFileSync(ORIGINAL
  ? path.join(OUT, 'private/original', name.replaceAll('/', '__'))
  : path.join(SOURCE_ROOT, name), 'utf8');
const strip = text => stripTypeScriptTypes(text, { mode: 'transform', disableExperimentalWarning: true });
const uri = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
const types = uri(strip(readFileSync(path.join(ROOT, 'supabase/functions/_shared/payment/types.ts'), 'utf8')));
const money = await import(uri(strip(readFileSync(path.join(ROOT, 'supabase/functions/_shared/payment/money.ts'), 'utf8').replace("'./types.ts'", JSON.stringify(types)))));
let adapterSource = source('supabase/functions/_shared/payment/flutterwave.ts');
const a = adapterSource.indexOf('import {\n  InitiatePaymentInput,');
const b = adapterSource.indexOf("} from './types.ts'", a);
assert.ok(a >= 0 && b > a);
adapterSource = adapterSource.slice(0, a) + adapterSource.slice(b + "} from './types.ts'".length);
const moneyUri = uri(strip(readFileSync(path.join(ROOT, 'supabase/functions/_shared/payment/money.ts'), 'utf8').replace("'./types.ts'", JSON.stringify(types))));
const adapter = await import(uri(strip(adapterSource.replace("'./money.ts'", JSON.stringify(moneyUri)))));

let realReply = null;
if (OUT) realReply = JSON.parse(readFileSync(path.join(OUT, 'private/charges-full-adapter-verified.json'), 'utf8')).raw;
const baseTx = realReply ? Object.fromEntries(['id', 'tx_ref', 'amount', 'currency', 'status', 'app_fee', 'merchant_fee'].map(k => [k, realReply.data[k]]))
  : { id: 123456, tx_ref: 'PAXI-1234567890ABCDEF12', amount: 1000, currency: 'NGN', status: 'successful', app_fee: 14, merchant_fee: 0 };
const baseIntent = { payment_intent_id: 'intent-fixture', order_id: 'order-fixture', provider: 'flutterwave', provider_reference: baseTx.tx_ref,
  provider_transaction_id: baseTx.id, status: 'pending', amount_kobo: 100000, currency: 'NGN' };
const baseOrder = { order_id: 'order-fixture', public_reference: baseTx.tx_ref.slice(5), currency: 'NGN', total_kobo: 100000, status: 'pending_payment' };
const clone = value => structuredClone(value);
function dbFor({ intent = baseIntent, order = baseOrder, refunds = [], rpcError = null, applyResult = { applied: true }, claim = 'claimed', refundState = { partially_refunded: true, fully_refunded: false } } = {}) {
  const db = { tables: { payment_intents: intent ? [clone(intent)] : [], orders: order ? [clone(order)] : [], refunds: clone(refunds), referral_attributions: [] }, calls: [], queries: [], writes: [] };
  db.from = table => {
    const query = { table, filters: [], action: 'select', values: null, single: false };
    const builder = {};
    for (const method of ['select', 'eq', 'in', 'not', 'order', 'limit', 'update', 'insert', 'single', 'maybeSingle']) {
      builder[method] = (...args) => {
        if (['eq', 'in', 'not'].includes(method)) query.filters.push({ method, args });
        if (method === 'select') query.select = args[0];
        if (['update', 'insert'].includes(method)) Object.assign(query, { action: method, values: clone(args[0]) });
        if (['single', 'maybeSingle'].includes(method)) query.single = true;
        return builder;
      };
    }
    builder.then = (resolve, reject) => {
      db.queries.push(clone(query));
      const rows = (db.tables[table] ?? []).filter(row => query.filters.every(({ method, args: [key, value, third] }) => {
        const field = key.includes('.') ? row[key.split('.')[0]]?.[key.split('.')[1]] : row[key];
        if (method === 'eq') return field === value;
        if (method === 'in') return value.includes(field);
        return !(value === 'is' && third === null && field == null);
      }));
      if (query.action !== 'select') db.writes.push(clone(query));
      if (query.action === 'update') for (const row of rows) Object.assign(row, clone(query.values));
      return Promise.resolve({ data: query.single ? rows[0] ?? null : clone(rows), error: null }).then(resolve, reject);
    };
    return builder;
  };
  db.rpc = async (name, args) => {
    db.calls.push({ name, args: clone(args) });
    if (name === 'apply_verified_payment') return { data: clone(applyResult), error: rpcError };
    if (name === 'claim_webhook_event') return { data: claim, error: null };
    if (name === 'order_refund_state') return { data: clone(refundState), error: null };
    return { data: {}, error: null };
  };
  return db;
}
async function invoke(slug, { db = dbFor(), tx = baseTx, httpStatus = 200, payload = null, method = 'POST', authenticated = true, networkError = false, stalled = null } = {}) {
  let handler;
  const requests = [];
  const controls = [];
  const deadlines = [];
  const timers = [];
  const abortSignals = {
    timeout(ms) {
      deadlines.push(ms);
      const controller = new AbortController();
      timers.push(setTimeout(() => controller.abort(new DOMException('Synthetic provider deadline', 'TimeoutError')), 5));
      return controller.signal;
    },
  };
  const env = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'dummy-not-a-key', FLUTTERWAVE_SECRET_KEY: 'dummy-not-a-key', RECONCILIATION_JOB_TOKEN: 'synthetic-job-token', FLUTTERWAVE_WEBHOOK_HASH: 'synthetic-webhook-hash' };
  const code = strip(source(`supabase/functions/${slug}/index.ts`).replace(/^import[^\n]*from[^\n]*$/gm, ''));
  const fetch = async (url, options) => {
    assert.equal(new URL(url).origin, 'https://api.flutterwave.com');
    assert.equal(options?.method ?? 'GET', 'GET', 'Handler tests never permit a provider mutation');
    requests.push(String(url));
    controls.push({ redirect: options?.redirect, bounded: !!options?.signal });
    if (networkError) throw new Error('Synthetic provider outage');
    if (stalled) {
      const untilAbort = () => new Promise((resolve, reject) => {
        if (!options?.signal) return reject(new Error('Provider request has no deadline'));
        if (options.signal.aborted) return reject(options.signal.reason);
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
      return stalled === 'headers' ? untilAbort() : { ok: true, status: 200, json: untilAbort };
    }
    return new Response(JSON.stringify(payload ?? { status: 'success', data: tx }), { status: httpStatus });
  };
  new Function('createClient', 'flutterwaveFeeKobo', 'fromMajorUnits', 'Deno', 'fetch', 'console', 'AbortSignal', code)(
    () => db, adapter.flutterwaveFeeKobo, money.fromMajorUnits,
    { env: { get: name => env[name] }, serve: fn => { handler = fn; } }, fetch,
    { log() {}, warn() {}, error() {} },
    abortSignals,
  );
  assert.equal(typeof handler, 'function');
  const headers = {};
  if (authenticated) Object.assign(headers, { 'x-reconciliation-token': env.RECONCILIATION_JOB_TOKEN, 'verif-hash': env.FLUTTERWAVE_WEBHOOK_HASH });
  try {
    const response = await handler(new Request('https://fixture.invalid/function', { method, headers,
      ...(method === 'POST' ? { body: JSON.stringify({ event: 'charge.completed', data: { ...baseTx } }) } : {}) }));
    const text = await response.text();
    let body; try { body = JSON.parse(text); } catch { body = text; }
    return { status: response.status, body, db, requests, controls, deadlines };
  } finally { for (const timer of timers) clearTimeout(timer); }
}
async function test(label, fn) {
  try { await fn(); results.push({ label, okay: true }); console.log('PASS ' + label); }
  catch (error) { results.push({ label, okay: false, error: String(error.message).slice(0, 500) }); console.log('FAIL ' + label); }
}
const calls = (run, name) => run.db.calls.filter(call => call.name === name);
const paymentSlug = 'reconcile-flutterwave-payments';
const webhookSlug = 'flutterwave-webhook';
const refundSlug = 'reconcile-flutterwave-refunds';

await test('provider-reported app_fee is recorded, not silently zeroed', () => {
  assert.equal(adapter.flutterwaveFeeKobo(baseTx, 'NGN'), 1400);
  assert.equal(adapter.flutterwaveFeeKobo({ app_fee: 0, merchant_fee: 0, fees: 99, commission: 99 }, 'NGN'), 0);
  assert.equal(adapter.flutterwaveFeeKobo({ fees: 12.5, commission: 1.5 }, 'NGN'), 1400);
  assert.throws(() => adapter.flutterwaveFeeKobo({ app_fee: -1 }, 'NGN'));
  assert.throws(() => adapter.flutterwaveFeeKobo({ app_fee: 'invalid' }, 'NGN'));
});
for (const slug of [paymentSlug, webhookSlug, refundSlug]) {
  await test(slug + ': unauthenticated request never reaches provider or database writes', async () => {
    const run = await invoke(slug, { authenticated: false });
    assert.equal(run.status, 401); assert.equal(run.requests.length, 0); assert.equal(run.db.writes.length, 0); assert.equal(run.db.calls.length, 0);
  });
  await test(slug + ': rejects non-POST without touching provider', async () => {
    const run = await invoke(slug, { method: 'GET' }); assert.equal(run.status, 405); assert.equal(run.requests.length, 0);
  });
}
await test('payment reconciliation scopes reads to Flutterwave only', async () => {
  const run = await invoke(paymentSlug, { db: dbFor({ intent: { ...baseIntent, provider: 'paystack' } }) });
  assert.equal(run.requests.length, 0); assert.equal(run.db.writes.length, 0); assert.equal(run.body.checked, 0);
});
await test('payment reconciliation uses atomic application with recorded real provider reply and fee', async () => {
  const run = await invoke(paymentSlug);
  assert.equal(run.body.verified, 1); assert.equal(calls(run, 'apply_verified_payment').length, 1);
  const args = calls(run, 'apply_verified_payment')[0].args;
  assert.equal(args.p_amount_kobo, 100000); assert.equal(args.p_currency, 'NGN'); assert.equal(args.p_provider_fee_kobo, 1400);
  assert.equal(args.p_provider_transaction_id, baseTx.id);
  assert.equal(run.db.writes.filter(w => ['orders', 'order_status_events'].includes(w.table) || w.values?.status === 'successful').length, 0);
});
await test('missed-webhook payment lookup uses the original tx_ref when numeric id is absent', async () => {
  const run = await invoke(paymentSlug, { db: dbFor({ intent: { ...baseIntent, provider_transaction_id: null } }) });
  assert.equal(new URL(run.requests[0]).searchParams.get('tx_ref'), baseTx.tx_ref); assert.equal(run.body.verified, 1);
});
for (const [label, change] of [['amount', { amount: 999 }], ['currency', { currency: 'USD' }], ['reference', { tx_ref: 'PAXI-OTHER' }], ['transaction id', { id: baseTx.id + 1 }]]) {
  await test('payment reconciliation refuses mismatched ' + label, async () => {
    const run = await invoke(paymentSlug, { tx: { ...baseTx, ...change } });
    assert.equal(run.body.verified, 0); assert.equal(calls(run, 'apply_verified_payment').length, 0); assert.equal(calls(run, 'confirm_stock_reservation').length, 0);
  });
}
await test('payment reconciliation does not report success or run side effects after atomic RPC failure', async () => {
  const run = await invoke(paymentSlug, { db: dbFor({ rpcError: { message: 'Synthetic transaction rollback' } }) });
  assert.equal(run.body.errors, 1); assert.equal(run.body.verified, 0); assert.equal(calls(run, 'confirm_stock_reservation').length, 0);
  assert.equal(run.db.writes.length, 0);
});
await test('payment reconciliation respects an atomic no-op after a concurrent state change', async () => {
  const run = await invoke(paymentSlug, { db: dbFor({ applyResult: { applied: false, reason: 'Already settled' } }) });
  assert.equal(run.body.verified, 0); assert.equal(calls(run, 'confirm_stock_reservation').length, 0); assert.equal(calls(run, 'enqueue_order_event_notifications').length, 0);
});
await test('payment provider outage does not mark an order paid', async () => {
  const run = await invoke(paymentSlug, { networkError: true }); assert.equal(run.body.errors, 1); assert.equal(calls(run, 'apply_verified_payment').length, 0); assert.equal(run.db.writes.length, 0);
});
await test('webhook scopes candidate intents to Flutterwave', async () => {
  const run = await invoke(webhookSlug, { db: dbFor({ intent: { ...baseIntent, provider: 'paystack' } }) });
  assert.equal(run.requests.length, 0); assert.equal(calls(run, 'apply_verified_payment').length, 0);
});
await test('webhook uses recorded real verification fields and provider fee, not the event assertion', async () => {
  const run = await invoke(webhookSlug); assert.equal(run.status, 200);
  assert.equal(calls(run, 'apply_verified_payment')[0]?.args.p_provider_fee_kobo, 1400);
});
await test('webhook duplicate does not fetch or apply payment again', async () => {
  const run = await invoke(webhookSlug, { db: dbFor({ claim: 'processed' }) }); assert.equal(run.status, 200); assert.equal(run.requests.length, 0); assert.equal(calls(run, 'apply_verified_payment').length, 0);
});
await test('webhook releases its claim after atomic application error', async () => {
  const run = await invoke(webhookSlug, { db: dbFor({ rpcError: { message: 'Synthetic transaction rollback' } }) });
  assert.equal(run.status, 500); assert.equal(calls(run, 'release_webhook_event').length, 1); assert.equal(calls(run, 'complete_webhook_event').length, 0); assert.equal(calls(run, 'confirm_stock_reservation').length, 0);
});
await test('webhook skips side effects when the atomic payment application is refused', async () => {
  const run = await invoke(webhookSlug, { db: dbFor({ applyResult: { applied: false, reason: 'Amount mismatch' } }) });
  assert.equal(calls(run, 'confirm_stock_reservation').length, 0); assert.equal(calls(run, 'enqueue_order_event_notifications').length, 0);
});
const refund = { refund_id: 'refund-fixture', order_id: baseOrder.order_id, payment_intent_id: baseIntent.payment_intent_id,
  amount_kobo: 40000, currency: 'NGN', provider_refund_id: '9876', status: 'processing', payment_intents: { provider: 'flutterwave', provider_transaction_id: baseTx.id, currency: 'NGN' } };
const providerRefund = { id: 9876, transaction_id: baseTx.id, amount_refunded: 400, status: 'pending-mpgs' };
for (const status of ['completed', 'pending-mpgs']) {
  await test('refund reconciliation leaves ' + status + ' unconfirmed', async () => {
    const run = await invoke(refundSlug, { db: dbFor({ refunds: [refund] }), payload: { status: 'success', data: { ...providerRefund, status } } });
    assert.equal(run.body.processing, 1); assert.equal(calls(run, 'settle_confirmed_refund').length, 0);
  });
}
await test('refund reconciliation keeps real provider Not Found as an error, never settled', async () => {
  const payload = OUT ? JSON.parse(readFileSync(path.join(OUT, 'private/refund-status-full-status.json'), 'utf8')).payload : { status: 'error', message: 'Not Found', data: null };
  const run = await invoke(refundSlug, { db: dbFor({ refunds: [refund] }), payload, httpStatus: 400 });
  assert.equal(run.body.errors, 1); assert.equal(calls(run, 'settle_confirmed_refund').length, 0);
});
await test('refund reconciliation never queries Flutterwave for another provider', async () => {
  const other = { ...refund, payment_intents: { ...refund.payment_intents, provider: 'paystack' } };
  const run = await invoke(refundSlug, { db: dbFor({ refunds: [other] }), payload: providerRefund });
  assert.equal(run.requests.length, 0); assert.equal(run.db.writes.length, 0);
});
for (const [label, changes] of [['refund identity', { id: 6543 }], ['transaction identity', { transaction_id: baseTx.id + 1 }], ['amount', { amount_refunded: 1000 }]]) {
  await test('refund reconciliation refuses wrong ' + label + ' before settlement', async () => {
    const run = await invoke(refundSlug, { db: dbFor({ refunds: [refund] }), payload: { ...providerRefund, status: 'completed-mpgs', ...changes } });
    assert.equal(calls(run, 'settle_confirmed_refund').length, 0); assert.equal(run.body.errors, 1);
  });
}
await test('refund completion uses cumulative state to reverse full-order side effects', async () => {
  const run = await invoke(refundSlug, { db: dbFor({ refunds: [refund], refundState: { fully_refunded: true, partially_refunded: false } }), payload: { ...providerRefund, status: 'completed-mpgs' } });
  assert.equal(run.body.successful, 1); assert.equal(calls(run, 'settle_confirmed_refund').length, 1);
  assert.equal(calls(run, 'release_coupon_redemption').length, 1); assert.equal(calls(run, 'restore_stock_for_refund').length, 1);
});
for (const slug of [paymentSlug, webhookSlug, refundSlug]) {
  for (const stalled of ['headers', 'body']) {
    await test(slug + ': stalled provider ' + stalled + ' cannot settle money', async () => {
      const run = await invoke(slug, { stalled, db: dbFor({ refunds: [refund] }) });
      assert.deepEqual(run.deadlines, [20000]);
      assert.deepEqual(run.controls, [{ redirect: 'error', bounded: true }]);
      assert.equal(calls(run, 'apply_verified_payment').length, 0);
      assert.equal(calls(run, 'settle_confirmed_refund').length, 0);
      if (slug === webhookSlug) {
        assert.equal(run.status, 500); assert.equal(calls(run, 'release_webhook_event').length, 1);
      } else { assert.equal(run.body.errors, 1); }
    });
  }
}
const counts = { total: results.length, passed: results.filter(r => r.okay).length, failed: results.filter(r => !r.okay).length };
const report = { startedAt, finishedAt: new Date().toISOString(), source: ORIGINAL ? 'preserved pre-repair source' : SOURCE_ROOT === ROOT ? 'current source' : 'preserved comparison source', scope: 'Actual source execution; in-memory Supabase responses, no network. Recorded owner-authorised provider responses when supplied; synthetic mismatch, outage and concurrency cases. Not a deployed-function or database integration pass.', recordedProviderReplyUsed: !!realReply, counts, results };
if (OUT) writeFileSync(path.join(OUT, ORIGINAL ? 'handlers-before-report.json' : 'handlers-after-report.json'), JSON.stringify(report, null, 2) + '\n');
if (process.env.GOKEYA_FLW_REPORT_PATH) writeFileSync(process.env.GOKEYA_FLW_REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ counts, source: report.source, recordedProviderReplyUsed: report.recordedProviderReplyUsed }));
process.exitCode = counts.failed ? 1 : 0;
