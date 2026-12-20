#!/usr/bin/env node
// Actual transport source; browser/API doubles only. No hosted Auth or emails.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../web/passkey-client.js', import.meta.url), 'utf8');
const { createPasskeyClient } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const ORIGIN = 'https://997ee135.paxi-commerce-live-test.pages.dev';
const RP = new URL(ORIGIN).hostname;
const ID = '11111111-2222-4333-8444-555555555555';
const binary = (...bytes) => Uint8Array.from(bytes).buffer;
const session = { access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', user: { id: 'synthetic-user' } };

function envelope(registration, rpId = RP) {
  return {
    challenge_id: ID, expires_at: Math.floor(Date.now() / 1000) + 120,
    options: registration ? {
      challenge: 'AAH-_w', rp: { id: rpId, name: 'GOKEYA' },
      user: { id: 'AQID', name: 'synthetic-user', displayName: 'Test fixture' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [{ id: 'AQI', type: 'public-key', transports: ['internal'] }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    } : { challenge: 'AAH-_w', rpId, userVerification: 'preferred', allowCredentials: [{ id: 'AQI', type: 'public-key' }] },
  };
}

function credential(registration) {
  return {
    id: 'AQID', type: 'public-key', rawId: binary(1, 2, 3), authenticatorAttachment: 'platform',
    getClientExtensionResults: () => ({}),
    response: registration ? {
      clientDataJSON: binary(10, 11), attestationObject: binary(12, 13), getTransports: () => ['internal'],
    } : { clientDataJSON: binary(10, 11), authenticatorData: binary(12, 13), signature: binary(14, 15), userHandle: binary(16, 17) },
  };
}

function harness({ request, ceremony, assertCurrent, origin = ORIGIN, rpId = RP, platform: overrides = {} } = {}) {
  const calls = [], prompts = [], accepted = [];
  const platform = {
    location: { origin }, isSecureContext: true, PublicKeyCredential: function () {},
    navigator: { credentials: Object.fromEntries(['create', 'get'].map(method => [method, async options => {
      prompts.push({ method, options });
      return ceremony ? ceremony(method, options) : credential(method === 'create');
    }])) }, ...overrides,
  };
  const client = createPasskeyClient({
    expectedOrigin: origin, expectedRpId: rpId, platform,
    assertCurrent: assertCurrent || (() => {}), acceptSession: data => accepted.push(data),
    request: async (path, options) => {
      calls.push({ path, options });
      if (request) return request(path, options);
      if (path.endsWith('/options')) return envelope(path.includes('registration'), rpId);
      if (path.endsWith('/verify')) return path.includes('registration') ? { id: ID, created_at: '2026-12-07T00:00:00Z' } : { ...session };
      return options.method === 'GET' ? [{ id: ID }] : { id: ID };
    },
  });
  return { client, calls, prompts, accepted, platform };
}

for (const origin of ['http://localhost:8788', 'http://localhost:8789']) {
  test(`${origin} transport supports registration and sign-in with RP localhost and synthetic verification`, async () => {
    const h = harness({ origin, rpId: 'localhost' });
    await h.client.register(); await h.client.signIn();
    assert.equal(h.prompts[0].options.publicKey.rp.id, 'localhost');
    assert.equal(h.prompts[1].options.publicKey.rpId, 'localhost');
    assert.equal(h.calls.length, 4);
    assert.equal(h.accepted.length, 1);
  });
}

test('localhost rejects preview RP options before opening a prompt or claiming enrollment', async () => {
  const h = harness({ origin: 'http://localhost:8788', rpId: 'localhost', request: () => envelope(true) });
  await assert.rejects(h.client.register(), error => error.code === 'passkey_origin_mismatch');
  assert.equal(h.calls.length, 1); assert.equal(h.prompts.length, 0); assert.equal(h.accepted.length, 0);
});

test('localhost exact port mismatch is rejected before requesting a challenge', async () => {
  const h = harness({ origin: 'http://localhost:8788', rpId: 'localhost', platform: { location: { origin: 'http://localhost:8789' } } });
  await assert.rejects(h.client.register(), error => error.code === 'passkey_origin_mismatch');
  assert.equal(h.calls.length, 0); assert.equal(h.prompts.length, 0);
});

test('HTTP LAN origin and production RP on localhost are invalid configurations', () => {
  for (const [origin, rpId] of [['http://192.168.1.2:8788', '192.168.1.2'], ['http://localhost:8788', RP]]) {
    assert.throws(() => harness({ origin, rpId }), /Exact secure origin and matching relying party required/);
  }
});

test('registration decodes options, serializes browser credential, and never adopts a session', async () => {
  const h = harness();
  assert.equal((await h.client.register()).id, ID);
  assert.equal(h.calls.length, 2);
  assert.equal(h.prompts.length, 1);
  const options = h.prompts[0].options.publicKey;
  assert.deepEqual([...options.challenge], [0, 1, 254, 255]);
  assert.deepEqual([...options.user.id], [1, 2, 3]);
  assert.deepEqual([...options.excludeCredentials[0].id], [1, 2]);
  assert.equal(options.authenticatorSelection.userVerification, 'preferred', 'do not invent required biometrics');
  assert.ok(options.timeout > 0 && options.timeout <= 120000);
  assert.equal(h.calls.every(call => call.options.authenticated), true);
  assert.equal(h.calls[1].options.body.challenge_id, ID);
  assert.deepEqual(h.calls[1].options.body.credential.response, { clientDataJSON: 'Cgs', attestationObject: 'DA0', transports: ['internal'] });
  assert.equal(h.accepted.length, 0);
});

test('discoverable sign-in uses public options/verify and adopts only the complete verified response', async () => {
  const h = harness();
  assert.deepEqual(await h.client.signIn(), session);
  assert.deepEqual(h.calls.map(call => call.path), ['passkeys/authentication/options', 'passkeys/authentication/verify']);
  assert.equal(h.calls.every(call => call.options.authenticated === false), true);
  assert.deepEqual(h.calls[0].options.body, {});
  assert.deepEqual([...h.prompts[0].options.publicKey.allowCredentials[0].id], [1, 2]);
  assert.equal(h.calls[1].options.body.credential.response.signature, 'Dg8');
  assert.equal(h.calls[1].options.body.credential.response.userHandle, 'EBE');
  assert.equal(h.accepted.length, 1);
});

test('assertion without a userHandle serializes null correctly', async () => {
  const h = harness({ ceremony: () => { const value = credential(false); value.response.userHandle = null; return value; } });
  await h.client.signIn();
  assert.equal(h.calls[1].options.body.credential.response.userHandle, null);
});

test('optional CAPTCHA is sent only with public authentication options, never persisted or replayed', async () => {
  const h = harness();
  await h.client.signIn({ captchaToken: 'synthetic-captcha-token' });
  assert.deepEqual(h.calls[0].options.body, { gotrue_meta_security: { captcha_token: 'synthetic-captcha-token' } });
  assert.equal(JSON.stringify(h.calls[1]).includes('synthetic-captcha-token'), false);
  assert.equal(JSON.stringify(h.accepted).includes('synthetic-captcha-token'), false);
  await h.client.register({ captchaToken: 'synthetic-captcha-token' });
  assert.deepEqual(h.calls[2].options.body, {});
  await h.client.signIn();
  assert.deepEqual(h.calls[4].options.body, {}, 'token is not cached for the next ceremony');
});

test('invalid CAPTCHA values start no network or authenticator operation', async () => {
  const h = harness();
  for (const captchaToken of ['', '  ', true, { token: 'synthetic' }]) {
    await assert.rejects(h.client.signIn({ captchaToken }), error => error.code === 'passkey_invalid_captcha');
  }
  assert.equal(h.calls.length, 0); assert.equal(h.prompts.length, 0);
});

test('a provider error cannot expose raw details merely by using a passkey_ error-code prefix', async () => {
  const h = harness({ request: () => { throw Object.assign(new Error('raw private provider detail'), { payload: { error_code: 'passkey_internal_failure' } }); } });
  await assert.rejects(h.client.signIn(), error => error.code === 'passkey_request_failed' && !error.message.includes('raw private provider detail'));
  assert.equal(h.calls.length, 1); assert.equal(h.accepted.length, 0);
});

for (const name of ['NotAllowedError', 'AbortError', 'NotSupportedError', 'SecurityError', 'InvalidStateError']) {
  test(`${name} never verifies or changes the session; the next explicit operation can run`, async () => {
    let fail = true;
    const h = harness({ ceremony: () => { if (fail) throw Object.assign(new Error('raw browser detail'), { name }); return credential(true); } });
    await assert.rejects(h.client.register(), error => error.code.startsWith('passkey_') && !error.message.includes('raw browser detail'));
    assert.equal(h.calls.length, 1);
    assert.equal(h.accepted.length, 0);
    fail = false;
    await h.client.register();
    assert.equal(h.calls.length, 3, 'no automatic replay, only the explicit next call');
  });
}

for (const kind of ['insecure', 'unsupported', 'wrong-origin']) {
  test(`${kind} context starts no HTTP or authenticator operation`, async () => {
    const platform = kind === 'insecure' ? { isSecureContext: false }
      : kind === 'unsupported' ? { PublicKeyCredential: undefined } : { location: { origin: 'https://other.example.invalid' } };
    const h = harness({ platform });
    await assert.rejects(h.client.signIn(), /Passkeys|passkeys/);
    assert.equal(h.calls.length, 0); assert.equal(h.prompts.length, 0);
  });
}

for (const field of ['challenge-id', 'expired', 'wrong-rp', 'bad-base64', 'bad-user']) {
  test(`invalid ${field} options never open the authenticator or verify`, async () => {
    const h = harness({ request: () => {
      const value = envelope(true);
      if (field === 'challenge-id') value.challenge_id = 'invalid';
      if (field === 'expired') value.expires_at = Math.floor(Date.now() / 1000) - 1;
      if (field === 'wrong-rp') value.options.rp.id = 'other.example.invalid';
      if (field === 'bad-base64') value.options.challenge = '<not-base64>';
      if (field === 'bad-user') value.options.user.id = '';
      return value;
    } });
    await assert.rejects(h.client.register());
    assert.equal(h.calls.length, 1); assert.equal(h.prompts.length, 0); assert.equal(h.accepted.length, 0);
  });
}

for (const field of ['access_token', 'refresh_token', 'user']) {
  test(`a verified response missing ${field} is not adopted`, async () => {
    const h = harness({ request: path => {
      if (path.endsWith('/options')) return envelope(false);
      const data = { ...session }; delete data[field]; return data;
    } });
    await assert.rejects(h.client.signIn(), error => error.code === 'passkey_invalid_response');
    assert.equal(h.accepted.length, 0);
  });
}

for (const stage of ['options', 'prompt', 'verify']) {
  test(`changed Auth context during ${stage} cannot verify/adopt a late result`, async () => {
    let current = true;
    const h = harness({
      assertCurrent: () => { if (!current) throw Object.assign(new Error('Session changed'), { code: 'passkey_context_changed' }); },
      ceremony: () => { if (stage === 'prompt') current = false; return credential(false); },
      request: path => {
        if (path.endsWith('/options')) { if (stage === 'options') current = false; return envelope(false); }
        if (stage === 'verify') current = false;
        return { ...session };
      },
    });
    await assert.rejects(h.client.signIn(), error => error.code === 'passkey_context_changed');
    assert.equal(h.accepted.length, 0);
    assert.equal(h.calls.length, stage === 'verify' ? 2 : 1);
  });
}

test('an aborted signal starts no operation', async () => {
  const h = harness(), controller = new AbortController(); controller.abort();
  await assert.rejects(h.client.register({ signal: controller.signal }), error => error.code === 'passkey_cancelled');
  assert.equal(h.calls.length, 0);
});

test('abort while the prompt is open never sends a verify request', async () => {
  const controller = new AbortController();
  const h = harness({ ceremony: () => { controller.abort(); return credential(true); } });
  await assert.rejects(h.client.register({ signal: controller.signal }), error => error.code === 'passkey_cancelled');
  assert.equal(h.calls.length, 1);
});

test('concurrent operations are refused rather than sharing a challenge', async () => {
  let finish;
  const h = harness({ ceremony: () => new Promise(resolve => { finish = resolve; }) });
  const first = h.client.register();
  await Promise.resolve(); await Promise.resolve();
  await assert.rejects(h.client.signIn(), error => error.code === 'passkey_busy');
  finish(credential(true)); await first;
  assert.equal(h.calls.length, 2);
});

for (const code of ['passkey_disabled', 'webauthn_challenge_expired', 'webauthn_challenge_not_found', 'webauthn_verification_failed', 'webauthn_credential_not_found']) {
  test(`provider ${code} is never retried and cannot sign in`, async () => {
    const h = harness({ request: () => { throw Object.assign(new Error('raw internal detail'), { payload: { error_code: code } }); } });
    await assert.rejects(h.client.signIn(), error => error.code === code && !error.message.includes('raw internal detail'));
    assert.equal(h.calls.length, 1); assert.equal(h.accepted.length, 0);
  });
}

test('metadata paths use only authenticated requests with UUIDs and bounded Unicode names', async () => {
  const h = harness();
  assert.deepEqual(await h.client.list(), [{ id: ID }]);
  await h.client.rename(ID, '  Work laptop  '); await h.client.remove(ID);
  assert.deepEqual(h.calls.map(call => [call.path, call.options.method]), [['passkeys', 'GET'], [`passkeys/${ID}`, 'PATCH'], [`passkeys/${ID}`, 'DELETE']]);
  assert.equal(h.calls[1].options.body.friendly_name, 'Work laptop');
  assert.equal(h.calls.every(call => call.options.authenticated), true);
  for (const id of [undefined, '', '../someone-else', '<script>']) await assert.rejects(h.client.remove(id), error => error.code === 'passkey_invalid_id');
  for (const name of ['', ' '.repeat(2), '😀'.repeat(121)]) await assert.rejects(h.client.rename(ID, name), error => error.code === 'passkey_invalid_name');
  assert.equal(h.calls.length, 3);
  await h.client.rename(ID, '😀'.repeat(120));
});

test('malformed metadata and null browser credentials do not report success', async () => {
  const h = harness({ request: () => ({ not: 'a-list' }) });
  await assert.rejects(h.client.list(), error => error.code === 'passkey_invalid_response');
  const cancelled = harness({ ceremony: () => null });
  await assert.rejects(cancelled.client.register(), error => error.code === 'passkey_invalid_credential');
  assert.equal(cancelled.calls.length, 1);
});
