#!/usr/bin/env node
// Actual adapter + money source, synthetic fetch only. No SDK, provider/DB calls,
// credentials, deployment, or inference of real refund completion.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SOURCE = process.env.GOKEYA_FLW_ADAPTER_SOURCE || path.join(ROOT, 'supabase/functions/_shared/payment/flutterwave.ts');
const REPORT = process.env.GOKEYA_FLW_ADAPTER_REPORT;
const startedAt = new Date().toISOString();
const results = [];
const hash = value => createHash('sha256').update(value).digest('hex');
const strip = text => stripTypeScriptTypes(text, { mode: 'transform', disableExperimentalWarning: true });
const uri = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
const typesSource = readFileSync(path.join(ROOT, 'supabase/functions/_shared/payment/types.ts'), 'utf8');
const typesUri = uri(strip(typesSource));
const moneySource = readFileSync(path.join(ROOT, 'supabase/functions/_shared/payment/money.ts'), 'utf8');
const money = await import(uri(strip(moneySource.replace("'./types.ts'", JSON.stringify(typesUri)))));
const adapterSource = readFileSync(SOURCE, 'utf8');
// Only resolve imports; the adapter implementation itself is not rewritten.
const executable = strip(adapterSource.replace(/^import\s*\{[\s\S]*?\}\s*from\s*'\.\/(?:money|types)\.ts'\s*;?/gm, '')).replace(/^export /gm, '');
const factory = new Function('fromMajorUnits', 'toMajorUnits', 'minorUnitExponent', 'Deno', 'fetch', 'AbortSignal',
  executable + '\nreturn { FlutterwaveProvider, flutterwaveFeeKobo };');
globalThis.fetch = async () => { throw new Error('Network disabled by local adapter contract harness'); };

const REFERENCE = 'PAXI-CONTRACT-SYNTHETIC-20261206';
const ID = 123456;
const checkoutInput = { transaction_reference: REFERENCE, amount_kobo: 1000000, currency: 'NGN',
  redirect_url: 'https://shop.example.invalid/payment-return', customer: { name: 'Synthetic Customer', email: 'customer@example.invalid', phone: '+2340000000000' },
  title: 'Synthetic checkout', description: 'No real payment', metadata: { fixture: 'contract-only' } };
const verifyInput = { provider_reference: REFERENCE, provider_transaction_id: ID };
const refundInput = { provider_transaction_id: ID, amount_kobo: 40000, currency: 'NGN', reason: 'Synthetic contract fixture' };
const checkoutData = { link: 'https://checkout.flutterwave.com/v3/hosted/pay/synthetic' };
const txData = { id: ID, tx_ref: REFERENCE, status: 'successful', amount: 10000, currency: 'NGN', app_fee: 14, merchant_fee: 0 };
const refundData = { id: 9876, transaction_id: ID, amount_refunded: 400, status: 'pending-mpgs' };
const fixtures = { initiatePayment: [checkoutInput, checkoutData], verifyPayment: [verifyInput, txData], refundPayment: [refundInput, refundData] };

async function invoke(method, { input, data, payload, httpStatus = 200, malformedJson = false, stalled, networkError = false, redirectLocation = null, missingKey = false } = {}) {
  const requests = [], deadlines = [], timers = [];
  const base = fixtures[method];
  const abortSignals = { timeout(ms) {
    deadlines.push(ms);
    const controller = new AbortController();
    // Shortened only in the test shim; assert the actual requested 20s below.
    if (stalled) timers.push(setTimeout(() => controller.abort(new DOMException('Synthetic provider timeout', 'TimeoutError')), 3));
    return controller.signal;
  } };
  const fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://api.flutterwave.com');
    assert.ok(parsed.pathname.startsWith('/v3/'));
    const request = { url: String(url), method: options.method || 'GET', redirect: options.redirect,
      bounded: !!options.signal, body: options.body ? JSON.parse(options.body) : null };
    requests.push(request);
    assert.equal(options.headers?.Authorization, 'Bearer synthetic-not-a-provider-key');
    if (networkError) throw new Error('Synthetic provider outage');
    if (redirectLocation) {
      if (options.redirect === 'error') throw new TypeError('Synthetic redirect refused');
      throw new Error('Provider redirect was not refused');
    }
    const untilAbort = () => new Promise((resolve, reject) => {
      if (!options.signal) return reject(new Error('Provider request has no deadline'));
      if (options.signal.aborted) return reject(options.signal.reason);
      options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    });
    if (stalled === 'headers') return untilAbort();
    if (stalled === 'body') return { ok: true, status: 200, json: untilAbort };
    return new Response(malformedJson ? '{not-json' : JSON.stringify(payload === undefined
      ? { status: 'success', data: data === undefined ? base[1] : data } : payload), { status: httpStatus });
  };
  const adapter = factory(money.fromMajorUnits, money.toMajorUnits, money.minorUnitExponent,
    { env: { get: name => name === 'FLUTTERWAVE_SECRET_KEY' && !missingKey ? 'synthetic-not-a-provider-key' : undefined } }, fetch, abortSignals);
  try {
    const value = await new adapter.FlutterwaveProvider()[method](input === undefined ? structuredClone(base[0]) : input);
    return { value, requests, deadlines };
  } catch (error) { return { error, requests, deadlines }; }
  finally { for (const timer of timers) clearTimeout(timer); }
}
async function test(label, fn) {
  try { await fn(); results.push({ label, okay: true }); console.log('PASS ' + label); }
  catch (error) { results.push({ label, okay: false, error: String(error.message).slice(0, 600) }); console.log('FAIL ' + label + ': ' + String(error.message).split('\n')[0]); }
}
const okay = run => { assert.ifError(run.error); return run.value; };
const refused = run => { assert.ok(run.error instanceof Error, 'must refuse rather than return a usable result'); };
const noRequest = run => { refused(run); assert.equal(run.requests.length, 0); };
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

await test('checkout preserves server total, reference, and merchant-paid commission boundary', async () => {
  const run = await invoke('initiatePayment'); const result = okay(run);
  assert.equal(result.payment_link, checkoutData.link); assert.equal(result.provider_reference, REFERENCE); assert.equal(result.provider_transaction_id, null);
  assert.equal(run.requests.length, 1); const body = run.requests[0].body;
  assert.equal(body.amount, 10000); assert.equal(body.currency, 'NGN'); assert.equal(body.tx_ref, REFERENCE);
  assert.equal(body.redirect_url, checkoutInput.redirect_url); assert.deepEqual(body.customer, { name: checkoutInput.customer.name, email: checkoutInput.customer.email, phonenumber: checkoutInput.customer.phone });
  assert.equal(body.subaccounts, undefined); assert.equal(body.application_fee, undefined);
  // Product proceeds are still 10000 - 500 = 9500; the adapter adds no surcharge.
  assert.equal(body.amount - body.amount * 0.05, 9500);
});
await test('checkout preserves the exact already-confirmed sandbox checkout host', async () => {
  const link = 'https://checkout-v2.dev-flutterwave.com/v3/hosted/pay/synthetic';
  assert.equal(okay(await invoke('initiatePayment', { data: { link } })).payment_link, link);
});
await test('checkout accepts matching optional reference and numeric transaction identity', async () => {
  const result = okay(await invoke('initiatePayment', { data: { ...checkoutData, tx_ref: REFERENCE, id: ID } }));
  assert.equal(result.provider_transaction_id, ID); assert.equal(result.provider_reference, REFERENCE);
});
for (const [label, link] of [
  ['javascript', 'javascript:alert(1)'], ['http', 'http://checkout.flutterwave.com/pay'], ['other provider', 'https://checkout.paystack.com/pay'],
  ['lookalike', 'https://checkout.flutterwave.com.attacker.invalid/pay'], ['userinfo', 'https://user:password@checkout.flutterwave.com/pay'],
  ['port', 'https://checkout.flutterwave.com:8443/pay'], ['arbitrary sandbox host', 'https://evil.dev-flutterwave.com/pay'],
  ['sandbox subdomain', 'https://evil.checkout-v2.dev-flutterwave.com/pay'], ['relative', '/pay'], ['blank', ' '], ['object', {}], ['number', 123],
]) await test('checkout refuses ' + label + ' link', async () => refused(await invoke('initiatePayment', { data: { link } })));
for (const [label, data] of [['wrong reference', { ...checkoutData, tx_ref: 'PAXI-OTHER' }], ['blank reference', { ...checkoutData, tx_ref: '' }],
  ['invalid identity', { ...checkoutData, id: -1 }], ['unsafe identity', { ...checkoutData, id: Number.MAX_SAFE_INTEGER + 1 }]]) {
  await test('checkout refuses ' + label + ' on HTTP success', async () => refused(await invoke('initiatePayment', { data })));
}
for (const method of Object.keys(fixtures)) {
  await test(method + ': request has a 20-second deadline and cannot follow redirects', async () => {
    const run = await invoke(method); okay(run); assert.deepEqual(run.deadlines, [20000]);
    assert.equal(run.requests[0].redirect, 'error'); assert.equal(run.requests[0].bounded, true);
  });
  for (const stalled of ['headers', 'body']) await test(method + ': bounds stalled provider ' + stalled, async () => {
    const run = await invoke(method, { stalled }); refused(run); assert.deepEqual(run.deadlines, [20000]);
    assert.match(run.error.message, /timeout/i); assert.equal(run.requests.length, 1, 'never retry a potentially accepted mutation');
  });
  await test(method + ': refuses redirect without retry', async () => {
    const run = await invoke(method, { redirectLocation: 'https://elsewhere.invalid' }); refused(run);
    assert.equal(run.requests[0].redirect, 'error'); assert.equal(run.requests.length, 1);
  });
  await test(method + ': refuses outage without retry', async () => { const run = await invoke(method, { networkError: true }); refused(run); assert.equal(run.requests.length, 1); });
  await test(method + ': refuses missing server key before any request', async () => noRequest(await invoke(method, { missingKey: true })));
  await test(method + ': refuses HTTP error despite success JSON', async () => refused(await invoke(method, { httpStatus: 500 })));
  await test(method + ': refuses malformed JSON', async () => refused(await invoke(method, { malformedJson: true })));
  for (const [label, payload] of [['null envelope', null], ['array envelope', []], ['error envelope', { status: 'error', message: 'Synthetic rejection' }],
    ['missing data', { status: 'success' }], ['null data', { status: 'success', data: null }], ['array data', { status: 'success', data: [] }], ['string data', { status: 'success', data: 'invalid' }]]) {
    await test(method + ': refuses ' + label, async () => refused(await invoke(method, { payload })));
  }
}
for (const method of ['initiatePayment', 'refundPayment']) {
  for (const [label, amount_kobo] of [['zero', 0], ['negative', -10000], ['fractional kobo', 100.5], ['fractional major', 10001],
    ['unsafe', Number.MAX_SAFE_INTEGER + 1], ['int32 overflow', 214748364800], ['NaN', NaN], ['infinite', Infinity], ['coerced', '10000']]) {
    await test(method + ': refuses ' + label + ' input amount before request', async () => noRequest(await invoke(method, { input: { ...fixtures[method][0], amount_kobo } })));
  }
  for (const currency of ['', null, 'US', 'ZZZ', ' NGN ', {}, true]) {
    await test(method + ': refuses malformed/unsupported input currency ' + JSON.stringify(currency), async () => noRequest(await invoke(method, { input: { ...fixtures[method][0], currency } })));
  }
  await test(method + ': normalizes supported lowercase input currency', async () => {
    const run = await invoke(method, { input: { ...fixtures[method][0], currency: 'ngn' } }); okay(run);
    if (method === 'initiatePayment') assert.equal(run.requests[0].body.currency, 'NGN');
  });
}
for (const method of ['verifyPayment', 'refundPayment']) {
  for (const id of [null, undefined, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, '123/../refund', '123', true, {}]) {
    await test(method + ': refuses invalid input transaction identity ' + String(id), async () => noRequest(await invoke(method, { input: { ...fixtures[method][0], provider_transaction_id: id } })));
  }
}
for (const [method, key] of [['initiatePayment', 'transaction_reference'], ['verifyPayment', 'provider_reference']]) {
  for (const value of [undefined, '', ' ', null, {}, 12]) await test(method + ': refuses malformed input reference ' + String(value), async () => {
    noRequest(await invoke(method, { input: { ...fixtures[method][0], [key]: value } }));
  });
}
await test('verification returns the actual amount, currency, identity, and provider fee', async () => {
  const run = await invoke('verifyPayment'); const value = okay(run);
  assert.equal(run.requests[0].url, `https://api.flutterwave.com/v3/transactions/${ID}/verify`);
  assert.equal(value.provider_transaction_id, ID); assert.equal(value.provider_reference, REFERENCE); assert.equal(value.amount_kobo, 1000000);
  assert.equal(value.currency, 'NGN'); assert.equal(value.status, 'successful'); assert.equal(value.provider_fee_kobo, 1400);
});
for (const [label, change] of [
  ['missing identity', { id: undefined }], ['wrong identity', { id: ID + 1 }], ['invalid identity', { id: -1 }], ['unsafe identity', { id: Number.MAX_SAFE_INTEGER + 1 }],
  ['missing reference', { tx_ref: undefined }], ['wrong reference', { tx_ref: 'PAXI-OTHER' }], ['blank reference', { tx_ref: '' }], ['object reference', { tx_ref: {} }],
  ['missing currency', { currency: undefined }], ['null currency', { currency: null }], ['unsupported currency', { currency: 'ZZZ' }], ['object currency', { currency: {} }],
  ['missing amount', { amount: undefined }], ['null amount', { amount: null }], ['zero amount', { amount: 0 }], ['negative amount', { amount: -10000 }],
  ['boolean amount', { amount: true }], ['array amount', { amount: [10000] }], ['object amount', { amount: {} }], ['nondecimal amount', { amount: '0x2710' }],
  ['unsafe amount', { amount: Number.MAX_SAFE_INTEGER }], ['sub-kobo amount', { amount: 10000.001 }], ['missing status', { status: undefined }], ['object status', { status: {} }],
]) await test('verification refuses ' + label, async () => refused(await invoke('verifyPayment', { data: { ...txData, ...change } })));
await test('verification accepts decimal provider strings without changing minor units', async () => {
  const result = okay(await invoke('verifyPayment', { data: { ...txData, amount: '10000.29', id: String(ID), currency: 'ngn' } }));
  assert.equal(result.amount_kobo, 1000029); assert.equal(result.provider_transaction_id, ID); assert.equal(result.currency, 'NGN');
});
for (const [amount, expected] of [['90071992547409.90', 9007199254740990], ['90071992547409.91', Number.MAX_SAFE_INTEGER], ['0.29', 29], ['10000.2900', 1000029]]) {
  await test('verification converts decimal text exactly: ' + amount, async () => {
    assert.equal(okay(await invoke('verifyPayment', { data: { ...txData, amount } })).amount_kobo, expected);
  });
}
for (const [status, expected] of [['pending', 'pending'], ['failed', 'failed'], ['cancelled', 'cancelled'], ['expired', 'expired'], ['unknown-provider-state', 'pending']]) {
  await test('verification never promotes ' + status + ' to successful', async () => {
    assert.equal(okay(await invoke('verifyPayment', { data: { ...txData, status } })).status, expected);
  });
}
for (const status of ['completed', 'pending-mpgs', 'pending-bank-transfer', 'pending-momo', 'processing']) {
  await test('refund preserves ' + status + ' as nonfinal', async () => {
    const run = await invoke('refundPayment', { data: { ...refundData, status } }); const value = okay(run);
    assert.equal(value.is_final, false); assert.equal(value.provider_status, status); assert.equal(value.provider_refund_id, String(refundData.id));
    assert.deepEqual(run.requests[0].body, { amount: 400, comments: refundInput.reason });
  });
}
for (const status of ['completed-bank-transfer', 'completed-momo', 'completed-mpgs', 'completed-offline', 'completed-preauth']) {
  await test('refund recognizes documented final status ' + status, async () => assert.equal(okay(await invoke('refundPayment', { data: { ...refundData, status } })).is_final, true));
}
for (const status of ['', null, undefined, 'rejected', 'failed', 'cancelled', 'successful', 'succeeded', 'unknown-provider-state']) {
  await test('refund refuses unconfirmed/failure status ' + String(status), async () => refused(await invoke('refundPayment', { data: { ...refundData, status } })));
}
for (const [label, change] of [
  ['missing id', { id: undefined }], ['null id', { id: null }], ['blank id', { id: '' }], ['object id', { id: {} }], ['negative id', { id: -1 }],
  ['zero id', { id: 0 }], ['fractional id', { id: 1.5 }], ['unsafe id', { id: Number.MAX_SAFE_INTEGER + 1 }],
  ['missing capture id', { transaction_id: undefined }], ['wrong capture id', { transaction_id: ID + 1 }], ['invalid capture id', { transaction_id: null }],
  ['wrong amount', { amount_refunded: 401 }], ['missing amount', { amount_refunded: undefined }], ['negative amount', { amount_refunded: -400 }],
  ['boolean amount', { amount_refunded: true }], ['sub-kobo amount', { amount_refunded: 400.001 }], ['wrong currency', { currency: 'USD' }], ['null currency', { currency: null }],
]) await test('refund refuses ' + label + ' even with final status', async () => refused(await invoke('refundPayment', { data: { ...refundData, status: 'completed-mpgs', ...change } })));
await test('refund accepts documented tx_id spelling and numeric strings', async () => {
  const data = { ...without(refundData, 'transaction_id'), tx_id: String(ID), amount_refunded: '400.00', id: '9876', status: 'completed-mpgs', currency: 'ngn' };
  assert.equal(okay(await invoke('refundPayment', { data })).is_final, true);
});
await test('refund refuses contradictory capture-id aliases', async () => {
  refused(await invoke('refundPayment', { data: { ...refundData, tx_id: ID + 1, status: 'completed-mpgs' } }));
});
await test('shared fee API preserves actual fields, legacy aliases, and zero precedence', () => {
  const { flutterwaveFeeKobo } = factory(money.fromMajorUnits, money.toMajorUnits, money.minorUnitExponent, {}, globalThis.fetch, AbortSignal);
  assert.equal(flutterwaveFeeKobo({ app_fee: 14, merchant_fee: 0 }, 'NGN'), 1400);
  assert.equal(flutterwaveFeeKobo({ app_fee: 0, merchant_fee: 0, fees: 100, commission: 100 }, 'NGN'), 0);
  assert.equal(flutterwaveFeeKobo({ fees: 12.5, commission: 1.5 }, 'NGN'), 1400);
  assert.equal(flutterwaveFeeKobo({}, 'NGN'), 0);
  for (const value of [-1, NaN, Infinity, 'invalid', Number.MAX_SAFE_INTEGER]) assert.throws(() => flutterwaveFeeKobo({ app_fee: value }, 'NGN'));
});

const counts = { total: results.length, passed: results.filter(result => result.okay).length, failed: results.filter(result => !result.okay).length };
const report = { startedAt, finishedAt: new Date().toISOString(), scope: 'Actual local TypeScript adapter/money source under Node; all provider replies synthetic, fetch isolated, no network or database. Not Deno static/runtime, deployed-function, or actual provider verification.',
  source: SOURCE, sourceSha256: hash(adapterSource), moneySha256: hash(moneySource), typesSha256: hash(typesSource), testSha256: hash(readFileSync(fileURLToPath(import.meta.url))), counts, results };
if (REPORT) writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ counts, sourceSha256: report.sourceSha256, network: 'disabled', report: REPORT || null }));
process.exitCode = counts.failed ? 1 : 0;
