#!/usr/bin/env node
// Actual public Auth module with local HTTP/storage/timer doubles. No staging writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { portalSurfaceForLocation } from '../web/portal-paths.js';
import { authSecurityNoticeHtml } from '../web/auth-security.js';

const source = readFileSync(process.env.GOKEYA_AUTH_SOURCE || new URL('../web/auth.js', import.meta.url), 'utf8');
const KEY = 'paxi-auth-session';
const user = { id: 'local-customer-fixture', email: 'customer@example.invalid' };
const session = (extra = {}) => ({ access_token: 'local-access-fixture', refresh_token: 'local-refresh-fixture', expires_in: 3600, user, ...extra });
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const credentials = { email: ' CUSTOMER@EXAMPLE.INVALID ', password: 'local-password-fixture' };

function harness(fetch, initialSession = null) {
  const storage = new Map(initialSession ? [[KEY, JSON.stringify(initialSession)]] : []);
  const timers = new Map();
  const events = new Map();
  let sequence = 0;
  const context = vm.createContext({
    AbortController, TypeError, Error, URLSearchParams, console,
    location: { origin: 'https://shop.example.invalid', pathname: '/login', search: '', hash: '' },
    history: { replaceState() {} },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    window: { addEventListener: (name, fn) => events.set(name, fn) },
    fetch,
    setTimeout(fn, ms) {
      const id = ++sequence;
      // Only the production request deadline runs. Session timers are inspected,
      // not accelerated into accidental refresh requests.
      const real = ms === 20000 ? setTimeout(fn, 10) : null;
      timers.set(id, { ms, real });
      return id;
    },
    clearTimeout(id) { const timer = timers.get(id); if (timer?.real) clearTimeout(timer.real); timers.delete(id); },
  });
  vm.runInContext(source.replace(/^export /gm, ''), context, { filename: 'web/auth.js' });
  context.configureAuth({ url: 'https://staging.example.invalid/', anonKey: 'local-public-fixture' });
  return {
    api: context, storage, timers, events,
    close() { for (const timer of timers.values()) if (timer.real) clearTimeout(timer.real); timers.clear(); },
  };
}

async function bounded(promise) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('TEST WATCHDOG: Auth did not finish')), 180); })]); }
  finally { clearTimeout(timer); }
}

test('valid sign-in uses the canonical user already returned by Auth, one request only', async () => {
  const calls = [];
  const h = harness(async (url, options) => { calls.push({ url, options }); return response(session()); });
  try {
    await h.api.signInWithPassword(credentials);
    assert.equal(calls.length, 1, 'do not fail a valid sign-in on a redundant user request');
    assert.equal(calls[0].url, 'https://staging.example.invalid/auth/v1/token?grant_type=password');
    assert.deepEqual(JSON.parse(calls[0].options.body), { email: 'customer@example.invalid', password: credentials.password });
    assert.equal(h.api.getUser().id, user.id);
    assert.equal(JSON.parse(h.storage.get(KEY)).user.id, user.id);
    assert.equal([...h.timers.values()].filter(t => t.ms === 20000).length, 0);
  } finally { h.close(); }
});

test('provider UNIX-second expiry is normalized before saving and scheduling refresh', async () => {
  const expiresAtSeconds = Math.floor(Date.now() / 1000) + 3600;
  const h = harness(async () => response(session({ expires_at: expiresAtSeconds })));
  try {
    await h.api.signInWithPassword(credentials);
    assert.equal(h.api.getSession().expires_at, expiresAtSeconds * 1000);
    assert.equal(JSON.parse(h.storage.get(KEY)).expires_at, expiresAtSeconds * 1000);
    const delays = [...h.timers.values()].map(timer => timer.ms);
    assert.equal(delays.length, 1);
    assert.ok(delays[0] > 3400000 && delays[0] <= 3480000,
      'schedule near true expiry, not an unnecessary refresh every minute');
  } finally { h.close(); }
});

test('existing millisecond expiry remains unchanged on a successful token exchange', async () => {
  const expiresAt = Date.now() + 3600000;
  const h = harness(async () => response(session({ expires_at: expiresAt })));
  try {
    await h.api.signInWithPassword(credentials);
    assert.equal(h.api.getSession().expires_at, expiresAt);
    assert.equal(JSON.parse(h.storage.get(KEY)).expires_at, expiresAt);
  } finally { h.close(); }
});

test('stored legacy UNIX-second expiry is normalized without an Auth network request', () => {
  const expiresAtSeconds = Math.floor(Date.now() / 1000) + 3600;
  let calls = 0;
  const h = harness(async () => { calls++; return response(session()); }, session({ expires_at: expiresAtSeconds }));
  try {
    assert.equal(h.api.getSession().expires_at, expiresAtSeconds * 1000);
    assert.equal(calls, 0);
    const delays = [...h.timers.values()].map(timer => timer.ms);
    assert.equal(delays.length, 1);
    assert.ok(delays[0] > 3400000 && delays[0] <= 3480000);
  } finally { h.close(); }
});

test('invalid credentials are not retried and retain plain error copy', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return response({ msg: 'Invalid login credentials' }, 400); });
  try { await assert.rejects(h.api.signInWithPassword(credentials), /Incorrect email or password/); assert.equal(calls, 1); assert.equal(h.storage.has(KEY), false); }
  finally { h.close(); }
});

test('transport failure never automatically repeats the password POST', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; throw new TypeError('Failed to fetch'); });
  try { await assert.rejects(h.api.signInWithPassword(credentials), /Check your connection and try again/); assert.equal(calls, 1); assert.equal(h.storage.has(KEY), false); }
  finally { h.close(); }
});

for (const stalled of ['headers', 'body']) {
  test(`sign-in has a complete deadline for stalled ${stalled}, without retry`, async () => {
    let calls = 0;
    let signal;
    const never = () => new Promise(() => {});
    const h = harness(async (url, options) => {
      calls++; signal = options.signal;
      return stalled === 'headers' ? never() : { ok: true, status: 200, json: never };
    });
    try {
      await assert.rejects(bounded(h.api.signInWithPassword(credentials)), /Check your connection and try again/);
      assert.equal(calls, 1); assert.equal(signal.aborted, true); assert.equal(h.storage.has(KEY), false);
      assert.equal([...h.timers.values()].filter(t => t.ms === 20000).length, 0);
    } finally { h.close(); }
  });
}

for (const failure of ['network', 500, 429]) {
  test(`temporary refresh failure (${failure}) does not sign the customer out`, async () => {
    const h = harness(async () => {
      if (failure === 'network') throw new TypeError('Failed to fetch');
      return response({ message: 'Temporarily unavailable' }, failure);
    }, session());
    try {
      await assert.rejects(h.api.refreshSession());
      assert.equal(h.api.getSession()?.refresh_token, session().refresh_token);
      assert.equal(JSON.parse(h.storage.get(KEY)).access_token, session().access_token);
      assert.equal([...h.timers.values()].filter(t => t.ms === 30000).length, 1, 'one delayed refresh, no immediate replay');
    } finally { h.close(); }
  });
}

test('a definitively rejected refresh token clears only that session', async () => {
  const h = harness(async () => response({ message: 'Invalid Refresh Token' }, 400), session());
  try { await assert.rejects(h.api.refreshSession()); assert.equal(h.api.getSession(), null); assert.equal(h.storage.has(KEY), false); }
  finally { h.close(); }
});

test('concurrent refresh calls share one token exchange', async () => {
  let calls = 0;
  let finish;
  const exchange = new Promise(resolve => { finish = resolve; });
  const h = harness(() => { calls++; return exchange; }, session());
  try {
    const first = h.api.refreshSession();
    const second = h.api.refreshSession();
    finish(response(session({ access_token: 'local-rotated-access' })));
    await Promise.all([first, second]);
    assert.equal(calls, 1);
    assert.equal(h.api.getSession().access_token, 'local-rotated-access');
  } finally { h.close(); }
});

test('a late refresh success cannot restore a signed-out session', async () => {
  let finish;
  const h = harness((url) => url.includes('grant_type=refresh_token')
    ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(response({})), session());
  try {
    const refresh = h.api.refreshSession();
    await h.api.signOut();
    finish(response(session({ access_token: 'local-late-access' })));
    await refresh;
    assert.equal(h.api.getSession(), null); assert.equal(h.storage.has(KEY), false);
  } finally { h.close(); }
});

test('a late rejected refresh cannot erase a newer sign-in', async () => {
  let finish;
  const newer = session({ refresh_token: 'local-newer-refresh', access_token: 'local-newer-access' });
  const h = harness(url => url.includes('grant_type=refresh_token')
    ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(response(newer)), session());
  try {
    const refresh = h.api.refreshSession();
    await h.api.signInWithPassword(credentials);
    finish(response({ message: 'Invalid Refresh Token' }, 400));
    await assert.rejects(refresh);
    assert.equal(h.api.getSession()?.access_token, newer.access_token);
  } finally { h.close(); }
});

for (const malformed of [{}, { access_token: 'local-incomplete' }, session({ user: null })]) {
  test(`malformed successful Auth response is not persisted (${Object.keys(malformed).length} fields)`, async () => {
    const h = harness(async url => response(url.endsWith('/user') ? user : structuredClone(malformed)));
    try { await assert.rejects(h.api.signInWithPassword(credentials), /Sign-in could not be completed/); assert.equal(h.storage.has(KEY), false); }
    finally { h.close(); }
  });
}

test('explicit sign-out clears the local session even when logout is unreachable', async () => {
  const h = harness(async () => { throw new TypeError('Failed to fetch'); }, session());
  try { await h.api.signOut(); assert.equal(h.api.getSession(), null); assert.equal(h.storage.has(KEY), false); }
  finally { h.close(); }
});

test('storage events still synchronize sign-out across browser tabs', async () => {
  const h = harness(async () => response({}), session());
  try {
    h.storage.delete(KEY);
    h.events.get('storage')({ key: KEY });
    assert.equal(h.api.getSession(), null); assert.equal(h.timers.size, 0);
  } finally { h.close(); }
});

// Exercise the existing login submit handler rather than a rewritten route rule.
const appSource = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const loginStart = appSource.indexOf('function renderLogin(');
const loginEnd = appSource.indexOf('\nfunction renderRegister(', loginStart);
assert.ok(loginStart >= 0 && loginEnd > loginStart);
for (const [label, profile, expected, next] of [
  ['unavailable profile', null, '/account', ''],
  ['existing username', { username: 'local_customer' }, '/account', ''],
  ['confirmed missing username', { username: '' }, '/username-setup', ''],
  ['explicit checkout return', null, '/checkout', '/checkout'],
]) {
  test(`login routing preserves ${label}`, async () => {
    let submit;
    let destination;
    let html;
    const form = { addEventListener: (event, handler) => { if (event === 'submit') submit = handler; } };
    const controls = { '#login-form': form, '#login-email': { value: credentials.email }, '#login-password': { value: credentials.password }, '#login-submit': {} };
    const context = vm.createContext({
      URL, location: { href: 'https://shop.example.invalid/login' + (next ? '?next=' + encodeURIComponent(next) : '') },
      $: selector => controls[selector], state: { profile: null },
      safeDestination: value => value, rememberCheckoutIntent() {}, readCheckoutIntent: () => '', CHECKOUT_PATH: '/checkout',
      setPage: value => { html = value; }, authShell: (title, subtitle, content) => content,
      escapeHtml: text => text, passwordField: () => '', bindPasswordToggles() {},
      portalSurfaceForLocation, authSecurityNoticeHtml,
      signInWithPassword: async () => session(), loadProfile: async () => { context.state.profile = profile; },
      toast() {}, consumeCheckoutIntent: () => '', navigate: path => { destination = path; }, signInWithGoogle() {},
    });
    vm.runInContext(appSource.slice(loginStart, loginEnd), context);
    context.renderLogin('A local fixture error');
    assert.match(html, /class="form-error" role="alert"/);
    await submit({ preventDefault() {} });
    assert.equal(destination, expected);
  });
}
