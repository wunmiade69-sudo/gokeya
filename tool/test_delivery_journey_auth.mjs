// Offline Auth-journey tests: fake external I/O only. No network, browser, or
// real sessions. Proves actual-form login, private-secret handling and the
// AAL1 refusal before the UI MFA upgrade.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createAuthJourney, LOGIN_FORMS } from './fixtures/delivery-journey-auth.mjs';

const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const FACTOR = U(20), CHALLENGE = U(22);
const ids = { admin: U(5), courier: U(3), merchant: U(2), customer: U(1), stranger: U(4) };
const actors = Object.fromEntries(Object.entries(ids).map(([role, id]) => [role, {
  id, email: `journey-${id}@invalid.test`, password: `purposeful-${role}-pw`,
}]));
const fixture = { ids, actors, reviewer: { ...actors.admin } };
const jwt = (payload) => 'header.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.signature';
const session = (userId, aal) => ({ access_token: jwt({ sub: userId, aal, exp: Math.floor(Date.now() / 1000) + 3600 }),
  refresh_token: 'refresh', user: { id: userId } });

function fakeIo({ secret = 'JBSWY3DPEHPK3PXP', code = '123456', denyAal1 = false } = {}) {
  const calls = [], registered = [];
  const state = { pageSession: null, aal1: null, aal2: null };
  const policy = { noteFactor: (id) => registered.push(id) };
  const io = {
    navigate: (page, origin, route) => { calls.push({ type: 'navigate', page, origin, route }); },
    wait: async (page, label, expr) => {
      calls.push({ type: 'wait', page, label, expr });
      if (label === 'aal2' && state.aal2) state.pageSession = state.aal2;
      return true;
    },
    ev: async (page, expr) => {
      calls.push({ type: 'ev', page, expr });
      if (String(expr).includes('.access_token')) return state.pageSession?.access_token;
      if (String(expr).startsWith('JSON.parse')) return state.pageSession;
      return true;
    },
    postJson: async (role, endpoint, body, opts = {}) => {
      calls.push({ type: 'post', role, endpoint, body, negativeProbe: opts.negativeProbe, token: opts.accessToken });
      if (endpoint === 'rest/v1/rpc/is_staff')
        return { allowedThroughPolicy: true, ok: denyAal1, status: denyAal1 ? 500 : 403, data: { message: 'AAL2 required' } };
      if (endpoint === 'auth/v1/factors') return { allowedThroughPolicy: true, ok: true, data: { id: FACTOR } };
      if (endpoint.endsWith('/challenge')) return { allowedThroughPolicy: true, ok: true, data: { id: CHALLENGE } };
      if (endpoint.endsWith('/verify')) return { allowedThroughPolicy: true, ok: true, data: {} };
      return { allowedThroughPolicy: true, ok: true, data: [] };
    },
    readSecret: () => { calls.push({ type: 'secret' }); return secret; },
    totp: (s, t) => { calls.push({ type: 'totp', secret: s, at: t }); return code; },
  };
  return { io, calls, registered, policy, state };
}

test('customer/merchant/courier use distinct real login forms, never injected sessions', async () => {
  for (const role of ['customer', 'merchant', 'courier']) {
    const f = fakeIo(), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
    f.state.pageSession = session(ids[role], 'aal1');
    const got = await h.login(role, 'page-' + role);
    assert.equal(got.user.id, ids[role]);
    const nav = f.calls.find((c) => c.type === 'navigate');
    assert.equal(nav.origin, LOGIN_FORMS[role].origin);
    assert.equal(nav.route, LOGIN_FORMS[role].route);
    const fill = f.calls.find((c) => c.type === 'ev' && c.expr.includes('requestSubmit'));
    for (const field of [LOGIN_FORMS[role].email, LOGIN_FORMS[role].password, LOGIN_FORMS[role].form])
      assert.ok(fill.expr.includes(field));
    assert.ok(!f.calls.some((c) => c.expr?.includes('setItem') || c.expr?.includes('addScriptToEvaluateOnNewDocument')),
      'no session may be injected into browser storage');
  }
});
test('staff password login succeeds on the same route when the MFA step appears', async () => {
  const f = fakeIo(), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
  f.state.pageSession = session(ids.admin, 'aal1');
  await h.login('admin', 'page-admin');
  const wait = f.calls.find((c) => c.type === 'wait' && c.label === 'login-submit');
  assert.match(wait.expr, /#pl-mfa-form/, 'admin success must include the on-route MFA step');
  assert.match(wait.expr, /location\.pathname!==/, 'admin success must still accept a normal route change');
});
test('login extracts the browser session only after genuine success and rejects a wrong user', async () => {
  const f = fakeIo(), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
  f.state.pageSession = session(ids.stranger, 'aal1');
  await assert.rejects(() => h.login('customer', 'page'), /wrong user/i);
  const reads = f.calls.filter((c) => c.type === 'ev' && c.expr.includes('paxi-auth-session'));
  assert.ok(reads.length >= 1);
});
test('reviewer AAL1 staff probe reaches backend and backend refusal is asserted', async () => {
  const f = fakeIo(), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
  const result = await h.assertAal1Refusal(session(ids.admin, 'aal1'));
  assert.equal(result.ok, false);
  const probe = f.calls.find((c) => c.type === 'post' && c.endpoint.includes('is_staff'));
  assert.equal(probe.negativeProbe, 'reviewer-aal1-staff-refusal');
  assert.equal(probe.role, 'admin');
});
test('backend success at AAL1 would fail the harness assertion (effectiveness)', async () => {
  const f = fakeIo({ denyAal1: true }), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
  await assert.rejects(() => h.assertAal1Refusal(session(ids.admin, 'aal1')), /must refuse/i);
});
test('factor preparation uses real Auth factor endpoints, registers id and keeps secret private', async () => {
  const f = fakeIo(), checks = [];
  const h = createAuthJourney({ fixture, io: f.io, policy: f.policy, check: (...args) => checks.push(args) });
  await h.prepareFactor(session(ids.admin, 'aal1'));
  assert.deepEqual(f.registered, [FACTOR]);
  assert.deepEqual(f.calls.filter((c) => c.type === 'post').map((c) => c.endpoint),
    ['auth/v1/factors', `auth/v1/factors/${FACTOR}/challenge`, `auth/v1/factors/${FACTOR}/verify`]);
  assert.ok(!f.calls.some((c) => String(c.expr || '').includes('JBSWY3DPEHPK3PXP')));
  assert.ok(f.calls.some((c) => c.type === 'secret'));
});
test('UI MFA types only the 6-digit code and upgrades a real AAL1 session to AAL2', async () => {
  const f = fakeIo(), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
  f.state.aal1 = session(ids.admin, 'aal1');
  f.state.aal2 = session(ids.admin, 'aal2');
  f.state.pageSession = f.state.aal1;
  const upgraded = await h.completeMfa('page-admin');
  assert.equal(h.claims(upgraded.access_token).aal, 'aal2');
  const entry = f.calls.find((c) => c.type === 'ev' && c.expr.includes('#pl-mfa-code'));
  assert.ok(entry.expr.includes('123456'));
  assert.ok(!entry.expr.includes('JBSWY3DPEHPK3PXP'));
  const staffProbe = f.calls.find((c) => c.type === 'post' && c.endpoint.includes('is_staff'));
  const codeEv = f.calls.findIndex((c) => c.type === 'ev' && c.expr.includes('#pl-mfa-code'));
  assert.ok(f.calls.indexOf(staffProbe) < codeEv, 'AAL1 refusal must precede the MFA code entry');
});
test('a stale or wrong-reviewer AAL2 session is rejected after UI MFA', async () => {
  const f = fakeIo(), h = createAuthJourney({ fixture, io: f.io, policy: f.policy });
  f.state.aal1 = session(ids.admin, 'aal1');
  f.state.aal2 = session(ids.stranger, 'aal2');
  f.state.pageSession = f.state.aal1;
  await assert.rejects(() => h.completeMfa('page-admin'), /wrong reviewer/i);
});
test('auth helper source never injects storage or fabricates backend responses', () => {
  const source = readFileSync(new URL('./fixtures/delivery-journey-auth.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /localStorage\.setItem|addScriptToEvaluateOnNewDocument|\bfetch\s*\(/);
  assert.match(source, /assertAal1Refusal/);
});

// Effectiveness: a fake IO journey cannot catch selectors that no longer exist
// in the real applications. Assert every reviewed selector against actual source.
test('login and MFA selectors match the real application source', () => {
  const root = new URL('../', import.meta.url);
  const webApp = readFileSync(new URL('web/app.js', root), 'utf8');
  const merchantApp = readFileSync(new URL('merchant-dashboard/app.js', root), 'utf8');
  const portalLogin = readFileSync(new URL('web/portal-login.js', root), 'utf8');
  const bare = (selector) => selector.replace(/^#/, '');
  for (const role of ['customer', 'courier', 'stranger']) {
    const form = LOGIN_FORMS[role];
    assert.match(webApp, new RegExp(`id="${bare(form.form)}"`), `${role} login form selector`);
    assert.match(webApp, new RegExp(`id="${bare(form.email)}"`), `${role} email selector`);
    // The customer/courier password input is produced by a shared template.
    assert.ok(webApp.includes(`id="${bare(form.password)}"`)
      || webApp.includes(`passwordField('${bare(form.password)}')`), `${role} password selector`);
  }
  const merchantForm = LOGIN_FORMS.merchant;
  assert.match(merchantApp, new RegExp(`id="${bare(merchantForm.form)}"`), 'merchant login form selector');
  assert.match(merchantApp, new RegExp(`id="${bare(merchantForm.email)}"`), 'merchant email selector');
  assert.match(merchantApp, new RegExp(`id="${bare(merchantForm.password)}"`), 'merchant password selector');
  const adminForm = LOGIN_FORMS.admin;
  assert.match(portalLogin, new RegExp(`id="${bare(adminForm.form)}"`), 'admin login form selector');
  assert.match(portalLogin, new RegExp(`id="${bare(adminForm.email)}"`), 'admin email selector');
  assert.match(portalLogin, new RegExp(`id="${bare(adminForm.password)}"`), 'admin password selector');
  assert.match(portalLogin, /id="pl-mfa-form"/, 'admin MFA form selector');
  assert.match(portalLogin, /id="pl-mfa-code"/, 'admin MFA code selector');
});
