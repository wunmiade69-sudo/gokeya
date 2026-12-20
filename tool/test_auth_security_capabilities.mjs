#!/usr/bin/env node
// Actual Auth/security-notice source with HTTP/storage/DOM doubles. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const authSource = readFileSync(new URL('../web/auth.js', import.meta.url), 'utf8');
const noticeSource = readFileSync(new URL('../web/auth-security.js', import.meta.url), 'utf8');
const KEY = 'paxi-auth-session';
const fixture = {
  access_token: 'local-access-fixture', refresh_token: 'local-refresh-fixture',
  expires_at: Date.now() + 3600000, user: { id: 'local-user', user_metadata: { trusted_device: true, aal: 'aal2' } },
};
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });

function harness(fetch, { configured = true, webauthn = true, signedIn = true, origin = 'https://shop.example.invalid' } = {}) {
  const storage = new Map(signedIn ? [[KEY, JSON.stringify(fixture)]] : []);
  const timers = new Map();
  const calls = [];
  let writes = 0;
  let credentialCalls = 0;
  let timerId = 0;
  const context = vm.createContext({
    AbortController, Error, TypeError, URL, URLSearchParams, console,
    location: { origin, pathname: '/login', search: '', hash: '', assign(url) { calls.push({ navigation: url }); } },
    history: { replaceState() {} },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => { writes++; storage.set(key, value); },
      removeItem: key => { writes++; storage.delete(key); },
    },
    window: { addEventListener() {} },
    isSecureContext: webauthn,
    PublicKeyCredential: webauthn ? function PublicKeyCredential() {} : undefined,
    navigator: { credentials: { get() { credentialCalls++; }, create() { credentialCalls++; } } },
    fetch: async (url, options) => { calls.push({ url, options }); return fetch(url, options); },
    setTimeout: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
  });
  vm.runInContext(authSource.replace(/^export /gm, ''), context, { filename: 'web/auth.js' });
  vm.runInContext(noticeSource.replace(/^import .* from .*;\n/gm, '').replace(/^export /gm, ''), context, { filename: 'web/auth-security.js' });
  if (configured) context.configureAuth({ url: 'https://staging.example.invalid', anonKey: 'local-public-fixture' });
  return { api: context, storage, timers, calls, writes: () => writes, credentialCalls: () => credentialCalls };
}

test('default capabilities are explicitly blocked without a request or storage write', () => {
  const h = harness(() => { throw new Error('No request expected'); });
  const status = h.api.getAuthSecurityCapabilities();
  assert.equal(status.state, 'blocked');
  assert.equal(status.passkeys.available, false);
  assert.equal(status.passkeys.enrollmentAvailable, false);
  assert.equal(status.passkeys.hostedEnabled, null);
  assert.equal(status.newDeviceEmailCode.enforced, false);
  assert.equal(status.settings.state, 'not-checked');
  assert.equal(h.calls.length, 0);
  assert.equal(h.writes(), 0);
  assert.equal(h.credentialCalls(), 0);
});

for (const origin of ['http://localhost:8788', 'http://localhost:8789']) {
  test(`${origin} has an explicit localhost RP configuration but remains unavailable`, async () => {
    const h = harness(async () => response({ passkeys_enabled: true }), { origin });
    const status = await h.api.refreshAuthSecurityCapabilities();
    assert.equal(status.passkeys.site.origin, origin);
    assert.equal(status.passkeys.site.rpId, 'localhost');
    assert.equal(status.passkeys.site.localDevelopment, true);
    assert.equal(status.passkeys.available, false);
    assert.equal(status.passkeys.enrollmentAvailable, false);
    assert.match(h.api.authSecurityNoticeHtml(), /Passkeys are unavailable in local development/);
    assert.match(h.api.authSecurityNoticeHtml(), /Email\/password and Google sign-in remain available/);
    assert.doesNotMatch(h.api.authSecurityNoticeHtml(), /production domain|deploy|<button|<input/i);
    await assert.rejects(h.api.registerPasskey(), error => error.code === 'auth_security_unavailable');
    assert.equal(h.calls.length, 1, 'only the explicit public capability read');
    assert.equal(h.credentialCalls(), 0);
    assert.equal(h.writes(), 0);
  });
}

test('preview RP configuration is preserved and unknown origins have no passkey site configuration', () => {
  const origin = 'https://997ee135.paxi-commerce-live-test.pages.dev';
  const h = harness(() => { throw new Error('No request expected'); }, { origin });
  assert.equal(h.api.getAuthSecurityCapabilities().passkeys.site.rpId, new URL(origin).hostname);
  assert.equal(h.api.getAuthSecurityCapabilities().passkeys.site.localDevelopment, false);
  for (const origin of ['http://localhost:9999', 'http://localhost.evil.invalid:8788', 'http://192.168.1.2:8788', 'https://shop.example.invalid']) {
    const unknown = harness(() => { throw new Error('No request expected'); }, { origin });
    assert.equal(unknown.api.getAuthSecurityCapabilities().passkeys.site, null);
    assert.equal(unknown.api.getAuthSecurityCapabilities().passkeys.available, false);
  }
});

test('localhost password sign-in survives the passkey guard and a failed settings read', async () => {
  const h = harness(async url => url.includes('/settings') ? response({}, 503) : response(fixture), {
    origin: 'http://localhost:8788', signedIn: false,
  });
  await h.api.refreshAuthSecurityCapabilities();
  await assert.rejects(h.api.registerPasskey(), error => error.code === 'auth_security_unavailable');
  await h.api.signInWithPassword({ email: '  LOCAL@example.invalid ', password: 'synthetic-password' });
  assert.equal(h.api.getSession().access_token, fixture.access_token);
  assert.equal(h.calls[1].url, 'https://staging.example.invalid/auth/v1/token?grant_type=password');
  assert.deepEqual(JSON.parse(h.calls[1].options.body), { email: 'local@example.invalid', password: 'synthetic-password' });
  assert.equal(h.writes(), 1);
  assert.equal(h.credentialCalls(), 0);
});

test('localhost Google initiation preserves the existing provider and local callback', () => {
  const h = harness(() => { throw new Error('No request expected'); }, { origin: 'http://localhost:8788', signedIn: false });
  h.api.signInWithGoogle();
  const target = new URL(h.calls[0].navigation);
  assert.equal(target.origin, 'https://staging.example.invalid');
  assert.equal(target.pathname, '/auth/v1/authorize');
  assert.equal(target.searchParams.get('provider'), 'google');
  assert.equal(target.searchParams.get('redirect_to'), 'http://localhost:8788/account');
  assert.equal(h.writes(), 0);
});

for (const enabled of [true, false]) {
  test(`public passkeys_enabled=${enabled} never establishes a verified device or enables new login`, async () => {
    const h = harness(async () => response({ passkeys_enabled: enabled }));
    const status = await h.api.refreshAuthSecurityCapabilities();
    assert.equal(status.passkeys.hostedEnabled, enabled);
    assert.equal(status.passkeys.browserSupported, true);
    assert.equal(status.passkeys.available, false);
    assert.equal(status.newDeviceEmailCode.available, false);
    assert.equal(status.newDeviceEmailCode.enforced, false);
    assert.ok(status.passkeys.reasonCodes.includes('new-device-server-policy-not-implemented'));
    const call = h.calls[0];
    assert.equal(call.url, 'https://staging.example.invalid/auth/v1/settings');
    assert.equal(call.options.method, 'GET');
    assert.equal(call.options.body, undefined);
    assert.equal(call.options.headers.Authorization, undefined, 'the public probe never sends user tokens');
    assert.equal(call.options.headers.apikey, 'local-public-fixture');
    assert.equal(h.calls.length, 1);
    assert.equal(h.writes(), 0);
    assert.equal(h.credentialCalls(), 0);
  });
}

for (const malformed of [{}, null, { passkeys_enabled: 'true' }, { passkeys_enabled: 1 }]) {
  test(`missing or non-boolean provider capability is unknown (${JSON.stringify(malformed)})`, async () => {
    const h = harness(async () => response(malformed));
    const status = await h.api.refreshAuthSecurityCapabilities();
    assert.equal(status.settings.state, 'unknown');
    assert.equal(status.passkeys.hostedEnabled, null);
    assert.equal(status.passkeys.available, false);
    assert.equal(status.newDeviceEmailCode.enforced, false);
  });
}

for (const mode of ['transport', 'rejected', 'deadline']) {
  test(`a ${mode} settings failure cannot clear, replace or refresh the signed-in session`, async () => {
    const h = harness(async () => {
      if (mode === 'transport') throw new TypeError('Failed to fetch');
      if (mode === 'rejected') return response({ message: 'not available' }, 401);
      return new Promise(() => {});
    });
    const before = h.storage.get(KEY);
    const promise = h.api.refreshAuthSecurityCapabilities();
    if (mode === 'deadline') [...h.timers.values()].find(timer => timer.ms === 20000).fn();
    const status = await promise;
    assert.equal(status.settings.state, 'unavailable');
    assert.equal(status.passkeys.hostedEnabled, null);
    assert.equal(h.storage.get(KEY), before);
    assert.equal(h.api.getSession().access_token, fixture.access_token);
    assert.equal(h.calls.length, 1, 'there is no automatic replay');
    assert.equal(h.writes(), 0);
    assert.equal(h.credentialCalls(), 0);
    assert.equal([...h.timers.values()].some(timer => timer.ms === 20000), false);
  });
}

test('unconfigured capability refresh makes no network request', async () => {
  const h = harness(() => { throw new Error('No request expected'); }, { configured: false });
  const status = await h.api.refreshAuthSecurityCapabilities();
  assert.equal(status.passkeys.hostedEnabled, null);
  assert.equal(h.calls.length, 0);
});

test('concurrent capability reads share one GET', async () => {
  let finish;
  const h = harness(() => new Promise(resolve => { finish = resolve; }));
  const first = h.api.refreshAuthSecurityCapabilities();
  const second = h.api.refreshAuthSecurityCapabilities();
  assert.equal(first, second);
  finish(response({ passkeys_enabled: false }));
  await Promise.all([first, second]);
  assert.equal(h.calls.length, 1);
});

test('a late capability response from an old project cannot overwrite new configuration', async () => {
  let finishOld;
  let finishNew;
  const h = harness(url => new Promise(resolve => { if (url.includes('other.')) finishNew = resolve; else finishOld = resolve; }));
  const oldProbe = h.api.refreshAuthSecurityCapabilities();
  h.api.configureAuth({ url: 'https://other.example.invalid', anonKey: 'other-public-fixture' });
  const newProbe = h.api.refreshAuthSecurityCapabilities();
  finishOld(response({ passkeys_enabled: true }));
  await oldProbe;
  assert.equal(h.api.getAuthSecurityCapabilities().passkeys.hostedEnabled, null);
  assert.equal(h.api.refreshAuthSecurityCapabilities(), newProbe, 'old completion must not reset new single-flight state');
  finishNew(response({ passkeys_enabled: false }));
  await newProbe;
  assert.equal(h.api.getAuthSecurityCapabilities().passkeys.hostedEnabled, false);
  assert.equal(h.calls.length, 2);
});

test('browser support is a display capability, not proof of a known device', async () => {
  const h = harness(async () => response({ passkeys_enabled: true }), { webauthn: false });
  const status = await h.api.refreshAuthSecurityCapabilities();
  assert.equal(status.passkeys.browserSupported, false);
  assert.equal(status.passkeys.available, false);
  assert.ok(status.passkeys.reasonCodes.includes('browser-webauthn-unavailable'));
});

test('local trust flags, editable user metadata and caller-supplied rollout flags cannot enable security', () => {
  const h = harness(() => { throw new Error('No request expected'); });
  h.storage.set('paxi-trusted-device', 'true');
  h.storage.set('paxi-new-device-token', 'unsigned-local-fixture');
  h.api.configureAuth({ url: 'https://staging.example.invalid', anonKey: 'local-public-fixture', passkeysEnabled: true, newDeviceEmailCodeEnforced: true });
  const status = h.api.getAuthSecurityCapabilities();
  assert.equal(status.passkeys.available, false);
  assert.equal(status.newDeviceEmailCode.enforced, false);
  assert.throws(() => { status.passkeys.available = true; }, TypeError);
  assert.throws(() => { status.newDeviceEmailCode.reasonCodes.length = 0; }, TypeError);
  for (const capability of ['passkeys', 'newDeviceEmailCode']) {
    assert.throws(() => h.api.requireAuthSecurityCapability(capability), error => error.code === 'auth_security_unavailable');
  }
  assert.throws(() => h.api.requireAuthSecurityCapability('pretend'), /Unknown authentication/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.credentialCalls(), 0);
});

test('prepared passkey APIs stay blocked without opening a prompt, making a request or changing a session', async () => {
  const h = harness(() => { throw new Error('No request expected'); });
  const before = h.storage.get(KEY);
  for (const operation of [
    () => h.api.registerPasskey(), () => h.api.signInWithPasskey(),
    () => h.api.listPasskeys(), () => h.api.renamePasskey('fixture', 'Laptop'),
    () => h.api.deletePasskey('fixture'),
  ]) await assert.rejects(operation(), error => error.code === 'auth_security_unavailable');
  assert.equal(h.calls.length, 0);
  assert.equal(h.credentialCalls(), 0);
  assert.equal(h.writes(), 0);
  assert.equal(h.storage.get(KEY), before);
});

for (const surface of ['customer', 'dashboard', 'portal', '<script>fixture</script>']) {
  test(`notice on ${surface} states the limits and renders no live control`, () => {
    const h = harness(() => { throw new Error('No request expected'); });
    const html = h.api.authSecurityNoticeHtml({ surface });
    assert.match(html, /Passkey sign-in is not available yet/);
    assert.match(html, /New-device email-code verification is not enforced yet/);
    assert.match(html, /href="\/help\?topic=passkeys#help-passkeys"/);
    assert.match(html, /Authenticator MFA still applies/);
    assert.doesNotMatch(html, /<button|<input|<script|<form|role="switch"|service_role|access_token/i);
    assert.equal(h.calls.length, 0);
  });
}

test('an enabled provider still renders unavailable copy, not an enabled passkey switch', async () => {
  const h = harness(async () => response({ passkeys_enabled: true }));
  await h.api.refreshAuthSecurityCapabilities();
  const html = h.api.authSecurityNoticeHtml();
  assert.match(html, /security rollout is not ready/);
  assert.match(html, /not enforced yet/);
  assert.doesNotMatch(html, /<button|<input/i);
});

test('mount defaults to no request and preserves the existing session and storage', () => {
  const h = harness(() => { throw new Error('No request expected'); });
  const container = { innerHTML: '' };
  const mounted = h.api.mountAuthSecurityNotice(container);
  assert.match(container.innerHTML, /not enforced yet/);
  mounted.destroy();
  assert.equal(h.calls.length, 0);
  assert.equal(h.writes(), 0);
});

test('destroy prevents a late optional public read from changing a departed route', async () => {
  let finish;
  const h = harness(() => new Promise(resolve => { finish = resolve; }));
  const container = { innerHTML: '' };
  const mounted = h.api.mountAuthSecurityNotice(container);
  const refresh = mounted.refresh();
  mounted.destroy();
  container.innerHTML = 'next-route-fixture';
  finish(response({ passkeys_enabled: false }));
  await refresh;
  assert.equal(container.innerHTML, 'next-route-fixture');
  assert.equal(h.writes(), 0);
});
