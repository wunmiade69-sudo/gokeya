#!/usr/bin/env node
// Exercise the actual public RPC function without starting the DOM application.
// All responses below are local test doubles; no network request is performed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const rpcStart = source.indexOf('async function rpc(name, params = {}) {');
const rpcEnd = source.indexOf('\n/**', rpcStart);
const friendlyStart = source.indexOf('function friendlyNetworkFailure(error) {');
const friendlyEnd = source.indexOf('\nasync function authedRest(', friendlyStart);
assert.ok(rpcStart >= 0 && rpcEnd > rpcStart && friendlyStart >= 0 && friendlyEnd > friendlyStart);

function harness(fetch) {
  const timers = new Set();
  const context = vm.createContext({
    AbortController, TypeError, Error, encodeURIComponent,
    state: { config: { supabaseUrl: 'https://staging.invalid', supabaseAnonKey: 'local-test-placeholder' } },
    fetch,
    setTimeout(callback, milliseconds) {
      assert.equal(milliseconds, 20000, 'production public-read timeout remains 20 seconds');
      const timer = setTimeout(callback, 10); timers.add(timer); return timer;
    },
    clearTimeout(timer) { timers.delete(timer); clearTimeout(timer); },
  });
  vm.runInContext(source.slice(friendlyStart, friendlyEnd) + '\n' + source.slice(rpcStart, rpcEnd), context);
  return { rpc: context.rpc, timers };
}

function untilAbort(signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }));
    if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
  });
}

test('public RPC preserves request, payload and successful timer cleanup', async () => {
  let request;
  const h = harness(async (url, options) => {
    request = { url, options }; return { ok: true, json: async () => ({ items: [{ product_id: 'fixture' }] }) };
  });
  const result = await h.rpc('search_public_catalog', { p_limit: 1 });
  assert.equal(result.items[0].product_id, 'fixture');
  assert.equal(request.url, 'https://staging.invalid/rest/v1/rpc/search_public_catalog');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers.Authorization, 'Bearer local-test-placeholder');
  assert.deepEqual(JSON.parse(request.options.body), { p_limit: 1 });
  assert.equal(h.timers.size, 0);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(request.options.signal.aborted, false, 'completed requests must not abort later');
});

test('public RPC aborts pending headers with actionable copy and no automatic retry', async () => {
  let calls = 0;
  const h = harness((url, { signal }) => { calls++; return untilAbort(signal); });
  await assert.rejects(h.rpc('search_public_catalog'), /Check your connection and try again/);
  assert.equal(calls, 1); assert.equal(h.timers.size, 0);
});

test('public RPC aborts a stalled body rather than returning a false empty success', async () => {
  let signal;
  const h = harness(async (url, options) => {
    signal = options.signal; return { ok: true, json: () => untilAbort(signal) };
  });
  await assert.rejects(h.rpc('search_public_catalog'), /Check your connection and try again/);
  assert.equal(signal.aborted, true); assert.equal(h.timers.size, 0);
});

test('public RPC retains server authorization error and clears its timer', async () => {
  const h = harness(async () => ({ ok: false, json: async () => ({ message: 'Not authorized' }) }));
  await assert.rejects(h.rpc('lookup_public_order'), /^Error: Not authorized$/);
  assert.equal(h.timers.size, 0);
});

test('public RPC retains HTTP fallback and clears its timer', async () => {
  const h = harness(async () => ({ ok: false, json: async () => { throw new SyntaxError('bad JSON'); } }));
  await assert.rejects(h.rpc('get_public_product'), /We could not load that information/);
  assert.equal(h.timers.size, 0);
});

test('public RPC normalizes transport failure and clears its timer', async () => {
  const h = harness(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(h.rpc('get_public_storefront'), /Check your connection and try again/);
  assert.equal(h.timers.size, 0);
});
