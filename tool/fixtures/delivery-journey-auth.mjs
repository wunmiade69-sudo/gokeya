// Actual-UI Auth helper for the delivery journey. All external I/O is injected
// so offline tests use fakes; no session is ever written into browser storage.
// The reviewer TOTP secret stays here/Node: only a 6-digit code enters the UI.
// AAL1 refusal is asserted against the real backend before the MFA upgrade.
import assert from 'node:assert/strict';

export const LOGIN_FORMS = Object.freeze({
  customer: { origin: 'site', route: '/login', form: '#login-form', email: '#login-email', password: '#login-password' },
  courier: { origin: 'site', route: '/login', form: '#login-form', email: '#login-email', password: '#login-password' },
  stranger: { origin: 'site', route: '/login', form: '#login-form', email: '#login-email', password: '#login-password' },
  merchant: { origin: 'merchant', route: '/login', form: '#login-form', email: '#email', password: '#password' },
  admin: { origin: 'site', route: '/admin/login', form: '#pl-form', email: '#pl-email', password: '#pl-password' },
});

function claims(token) {
  const parts = String(token || '').split('.');
  assert.equal(parts.length, 3, 'session access token is not a JWT');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
}

export function createAuthJourney({ fixture, io, policy, check = () => {} }) {
  for (const name of ['navigate', 'ev', 'wait', 'postJson', 'readSecret', 'totp'])
    if (typeof io?.[name] !== 'function') throw new Error('auth io missing: ' + name);
  const { actors = {}, ids = {} } = fixture;
  const reviewer = fixture.reviewer || actors.admin;
  let factorId = null;
  const secretOnce = () => {
    const secret = io.readSecret();
    assert.ok(typeof secret === 'string' && secret.length >= 8, 'private reviewer factor secret missing');
    return secret;
  };
  const guardNoSecret = (expression, secret) => {
    if (secret && String(expression).includes(secret)) throw new Error('refusing to place the private factor secret in the browser');
    return expression;
  };

<<<<<<< HEAD
  // Genuine UI login in a clean context; session is read only after success.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  async function login(role, page, { expectUserId } = {}) {
    const cfg = LOGIN_FORMS[role];
    assert.ok(cfg, 'no reviewed login form for role: ' + role);
    const actor = actors[role];
    assert.ok(actor?.email && actor?.password, 'fixture actor missing for role: ' + role);
    await io.navigate(page, cfg.origin, cfg.route);
    await io.wait(page, cfg.form, `!!document.querySelector(${JSON.stringify(cfg.form)})`);
    const fill = `(()=>{document.querySelector(${JSON.stringify(cfg.email)}).value=${JSON.stringify(actor.email)};`
      + `document.querySelector(${JSON.stringify(cfg.password)}).value=${JSON.stringify(actor.password)};`
      + `document.querySelector(${JSON.stringify(cfg.form)}).requestSubmit();return true})()`;
    await io.ev(page, fill);
<<<<<<< HEAD
    // The staff portal stays on /admin/login and renders its MFA step after a
    // successful password sign-in; other surfaces navigate to their own route.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
    const authenticated = `!!localStorage.getItem('paxi-auth-session')`;
    const success = role === 'admin'
      ? `${authenticated}&&(location.pathname!==${JSON.stringify(cfg.route)}||!!document.querySelector('#pl-mfa-form'))`
      : `location.pathname!==${JSON.stringify(cfg.route)}&&${authenticated}`;
    await io.wait(page, 'login-submit', success);
    const session = await io.ev(page, "JSON.parse(localStorage.getItem('paxi-auth-session'))");
    assert.ok(session?.access_token, `${role} form login produced no browser-created session`);
    const expected = expectUserId || actor.id;
    assert.equal(session.user?.id, expected, `${role} browser session belongs to the wrong user`);
    const tokenClaims = claims(session.access_token);
    assert.equal(tokenClaims.sub, expected, `${role} token subject mismatch`);
    check('authentication', `${role} signs in through the actual form with no injected session`, true);
    return session;
  }

<<<<<<< HEAD
  // Direct backend check: an AAL1 reviewer session must still be refused by a
  // staff-only operation. Forwarded to staging (negative probe), never faked.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  async function assertAal1Refusal(session) {
    const aal = claims(session.access_token).aal;
    assert.equal(aal, 'aal1', 'reviewer session is not at AAL1 before MFA');
    const result = await io.postJson('admin', 'rest/v1/rpc/is_staff', { required_role: 'operations_admin' },
      { accessToken: session.access_token, negativeProbe: 'reviewer-aal1-staff-refusal' });
    assert.equal(result.allowedThroughPolicy, true, 'AAL1 refusal was a harness denial, not backend enforcement');
    assert.equal(result.ok, false, 'backend must refuse a staff operation at AAL1');
    check('authentication', 'backend refuses reviewer staff access at AAL1 before the MFA upgrade', true);
    return result;
  }

<<<<<<< HEAD
  // Privileged preparation (separate evidence from UI login): enroll/verify the
  // one TOTP factor on the synthetic reviewer using real Auth operations.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  async function prepareFactor(aal1Session) {
    assert.equal(reviewer?.id, ids.admin || reviewer?.id, 'reviewer identity is not the synthetic fixture');
    const secret = secretOnce();
    const factor = await io.postJson('admin', 'auth/v1/factors', { factor_type: 'totp', friendly_name: 'Synthetic journey reviewer' },
      { accessToken: aal1Session.access_token });
    assert.equal(factor.allowedThroughPolicy, true);
    factorId = factor.data?.id || factor.data?.factor_id;
    assert.match(String(factorId), /^[0-9a-f-]{36}$/, 'real Auth did not return a factor id');
    policy?.noteFactor?.(factorId);
    const challenge = await io.postJson('admin', `auth/v1/factors/${factorId}/challenge`, { challenge_type: 'totp' },
      { accessToken: aal1Session.access_token });
    assert.equal(challenge.allowedThroughPolicy, true);
    const code = io.totp(secret, Date.now());
    const verify = await io.postJson('admin', `auth/v1/factors/${factorId}/verify`, { challenge_id: challenge.data?.id, code },
      { accessToken: aal1Session.access_token });
    assert.equal(verify.allowedThroughPolicy, true);
    check('authentication', 'reviewer TOTP factor is prepared through real Auth operations; secret stays private', true, { factorId });
    return { factorId };
  }

<<<<<<< HEAD
  // Actual UI MFA challenge upgrades a real AAL1 browser session to AAL2.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  async function completeMfa(page, aal2Check) {
    const secret = secretOnce();
    await io.wait(page, 'mfa-form', `!!document.querySelector('#pl-mfa-form')`);
    await assertAal1Refusal({ access_token: await io.ev(page, "JSON.parse(localStorage.getItem('paxi-auth-session')).access_token"),
      user: { id: reviewer?.id } });
    const code = io.totp(secret, Date.now());
    assert.match(String(code), /^\d{6}$/, 'computed TOTP code is not six digits');
    const entry = guardNoSecret(`(()=>{document.querySelector('#pl-mfa-code').value=${JSON.stringify(code)};`
      + `document.querySelector('#pl-mfa-form').requestSubmit();return true})()`, secret);
<<<<<<< HEAD
    // Defensive: only a plain 6-digit value may be typed into the UI.
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
    assert.doesNotMatch(String(code), /[^0-9]/);
    await io.ev(page, entry);
    await io.wait(page, 'aal2', `(()=>{const s=JSON.parse(localStorage.getItem('paxi-auth-session')||'null');`
      + `if(!s?.access_token)return false;try{return JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).aal==='aal2'}catch{return false}})()`);
    const session = await io.ev(page, "JSON.parse(localStorage.getItem('paxi-auth-session'))");
    assert.equal(claims(session.access_token).aal, 'aal2', 'UI MFA did not upgrade the session to AAL2');
    assert.ok(claims(session.access_token).exp * 1000 > Date.now() + 300000, 'reviewer AAL2 session is not fresh');
    assert.equal(session.user?.id, reviewer?.id, 'MFA session belongs to the wrong reviewer');
    if (aal2Check) aal2Check(session);
    check('authentication', 'reviewer UI MFA challenge upgrades real AAL1 to a fresh AAL2 session', true);
    return session;
  }

  return { login, assertAal1Refusal, prepareFactor, completeMfa, getFactorId: () => factorId, claims };
<<<<<<< HEAD
}
=======
}
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
