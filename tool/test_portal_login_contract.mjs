#!/usr/bin/env node
// Executes the actual portal login module with a small local DOM/HTTP double.
// No browser, live credentials, email, Auth mutation or network is used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const portalSource = readFileSync(process.env.GOKEYA_PORTAL_SOURCE || new URL('../web/portal-login.js', import.meta.url), 'utf8');
const KEY = 'paxi-auth-session';
const claimsToken = (aal, sub = 'staff-fixture') => ['fixture', Buffer.from(JSON.stringify({ sub, aal })).toString('base64url'), 'fixture'].join('.');
const session = (aal = 'aal1', sub = 'staff-fixture') => ({ access_token: claimsToken(aal, sub), refresh_token: `local-${aal}-refresh`, expires_in: 3600, user: { id: sub, email: 'local@example.invalid' } });
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const drain = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };

async function harness({ portal = 'admin', staff = true, merchantStatus = 'approved' } = {}) {
  const calls = [];
  const destinations = [];
  const storage = new Map();
  const events = new Map();
  let body = '';
  let html = '';
  let nodes = new Map();
  const node = id => {
    if (!html.includes(`id="${id}"`)) return null;
    if (!nodes.has(id)) nodes.set(id, {
      value: '', hidden: true, disabled: false, textContent: '',
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {}, focus() {}, querySelector: () => ({ textContent: '' }),
    });
    return nodes.get(id);
  };
  const view = {
    get innerHTML() { return html; },
    set innerHTML(value) { html = value; nodes = new Map(); },
    querySelector: selector => node(selector.replace(/^#/, '')),
  };
  const container = {
    get innerHTML() { return body; }, set innerHTML(value) { body = value; },
    querySelector: selector => selector === '#pl-view' ? view : node(selector.replace(/^#/, '')),
    addEventListener: (event, fn) => events.set(event, fn),
    removeEventListener: event => events.delete(event),
  };
  const context = vm.createContext({
    AbortController, URLSearchParams, TextDecoder, Uint8Array, atob, console,
    location: { origin: 'https://shop.example.invalid', assign: path => destinations.push(path) },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    authSecurityNoticeHtml: () => '<aside data-auth-security-notice>Passkey sign-in unavailable. New-device email-code verification is not enforced yet.</aside>',
    fetch: async (url, options) => {
      calls.push({ url, options });
      const payload = options.body ? JSON.parse(options.body) : null;
      if (url.endsWith('token?grant_type=password')) return response(session('aal1', staff ? 'staff-fixture' : 'customer-fixture'));
      if (url.includes('staff_roles?')) return response(staff ? [{ role: 'operations' }] : []);
      if (url.endsWith('/rpc/is_staff')) return response(staff && options.headers.Authorization === `Bearer ${claimsToken('aal2')}`);
      if (url.endsWith('/user')) return response({ factors: [{ id: 'totp-fixture', factor_type: 'totp', status: 'verified' }] });
      if (url.endsWith('/factors/totp-fixture/challenge')) return response({ id: 'challenge-fixture' });
      if (url.endsWith('/factors/totp-fixture/verify')) return payload.code === '654321' ? response(session('aal2')) : response({ msg: 'invalid code' }, 400);
      if (url.includes('/merchants?')) return response([{ id: 'merchant-fixture', verification_status: merchantStatus }]);
      if (url.endsWith('/logout')) return response({});
      throw new Error(`Unexpected local test request: ${url}`);
    },
  });
  vm.runInContext(portalSource.replace(/^import .* from .*;\n/gm, '').replace(/^export /gm, ''), context, { filename: 'web/portal-login.js' });
  const mounted = await context.renderPortalLogin(container, portal, {
    supabaseUrl: 'https://staging.example.invalid', anonKey: 'local-public-fixture',
    navigate: path => destinations.push(path), getSession: () => null, getUser: () => null,
  });
  return {
    calls, destinations, storage, mounted, html: () => html, shell: () => body,
    async login() {
      node('pl-email').value = 'local@example.invalid';
      node('pl-password').value = 'local-password-fixture';
      events.get('submit')({ target: { id: 'pl-form' }, preventDefault() {} });
      await drain();
    },
    async mfa(code) {
      node('pl-mfa-code').value = code;
      events.get('submit')({ target: { id: 'pl-mfa-form' }, preventDefault() {} });
      await drain();
    },
    node,
  };
}

test('existing admin password flow still requires the real TOTP challenge and backend staff check', async () => {
  const h = await harness();
  await h.login();
  assert.match(h.html(), /pl-mfa-code/);
  assert.equal(h.destinations.length, 0);
  assert.ok(h.calls.some(call => call.url.endsWith('/rpc/is_staff')));
  const challenge = h.calls.find(call => call.url.endsWith('/factors/totp-fixture/challenge'));
  assert.deepEqual(JSON.parse(challenge.options.body), { challenge_type: 'totp' });
  assert.equal(challenge.options.headers.Authorization, `Bearer ${claimsToken('aal1')}`);
  assert.equal(JSON.parse(h.storage.get(KEY)).access_token, claimsToken('aal1'));
  h.mounted.destroy();
});

test('invalid TOTP stays blocked; valid server verification produces AAL2 and rechecks staff', async () => {
  const h = await harness();
  await h.login();
  await h.mfa('111111');
  assert.equal(h.destinations.length, 0);
  assert.equal(h.node('pl-mfa-error').hidden, false);
  assert.equal(JSON.parse(h.storage.get(KEY)).access_token, claimsToken('aal1'));
  await h.mfa('654321');
  assert.deepEqual(h.destinations, ['/admin/dashboard']);
  const stored = JSON.parse(h.storage.get(KEY));
  assert.equal(stored.access_token, claimsToken('aal2'));
  assert.equal(stored.user.id, 'staff-fixture');
  assert.equal(h.calls.filter(call => call.url.endsWith('/rpc/is_staff')).length, 2);
  assert.equal(h.calls.filter(call => call.url.endsWith('/factors/totp-fixture/verify')).length, 2);
  h.mounted.destroy();
});

test('a customer cannot reach admin and is not authorized by editable metadata or the UI', async () => {
  const h = await harness({ staff: false });
  await h.login();
  assert.equal(h.destinations.length, 0);
  assert.match(h.html(), /Not authorized for administration/);
  assert.equal(h.storage.has(KEY), false);
  assert.equal(h.calls.some(call => call.url.includes('/factors/')), false);
  h.mounted.destroy();
});

for (const merchantStatus of ['approved', 'pending', 'suspended']) {
  test(`existing merchant ownership/status behavior is preserved (${merchantStatus})`, async () => {
    const h = await harness({ portal: 'merchant', merchantStatus });
    await h.login();
    assert.ok(h.calls.some(call => call.url.includes('/merchants?owner_user_id=eq.staff-fixture&select=*')));
    if (merchantStatus === 'approved') assert.deepEqual(h.destinations, ['/merchant/dashboard']);
    else { assert.equal(h.destinations.length, 0); assert.match(h.html(), /Merchant verification required/); }
    assert.equal(h.calls.some(call => call.url.includes('passkeys') || call.url.includes('/otp')), false);
    h.mounted.destroy();
  });
}
