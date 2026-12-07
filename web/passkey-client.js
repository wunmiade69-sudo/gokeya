// Native Supabase Auth REST/WebAuthn transport; no session store or second Auth.
// Rollout remains blocked in auth.js pending hosted setup and the device policy.
// Contracts reviewed against Supabase Auth v2.199.0; see report 39.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clientErrors = new WeakSet();

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  clientErrors.add(error);
  return error;
}

function bytesFromBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw failure('passkey_invalid_response', 'The passkey challenge was invalid. Please try again.');
  }
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function base64urlFromBytes(value) {
  if (!(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value)) {
    throw failure('passkey_invalid_credential', 'The authenticator returned an invalid credential.');
  }
  const bytes = value instanceof ArrayBuffer
    ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function credentialJson(credential, registration) {
  if (!credential || credential.type !== 'public-key' || !credential.rawId?.byteLength) {
    throw failure('passkey_invalid_credential', 'No passkey was returned. Please try again.');
  }
  const response = credential.response;
  const result = {
    id: base64urlFromBytes(credential.rawId),
    rawId: base64urlFromBytes(credential.rawId),
    type: 'public-key',
    response: { clientDataJSON: base64urlFromBytes(response?.clientDataJSON) },
    clientExtensionResults: credential.getClientExtensionResults?.() || {},
  };
  if (credential.authenticatorAttachment) result.authenticatorAttachment = credential.authenticatorAttachment;
  if (registration) {
    result.response.attestationObject = base64urlFromBytes(response?.attestationObject);
    if (typeof response?.getTransports === 'function') result.response.transports = response.getTransports();
  } else {
    result.response.authenticatorData = base64urlFromBytes(response?.authenticatorData);
    result.response.signature = base64urlFromBytes(response?.signature);
    result.response.userHandle = response?.userHandle == null ? null : base64urlFromBytes(response.userHandle);
  }
  return result;
}

function publicError(error) {
  if (error?.name === 'NotAllowedError') return failure('passkey_cancelled', 'Passkey request cancelled or timed out. You can try again or use your password.');
  if (error?.name === 'AbortError') return failure('passkey_cancelled', 'Passkey request cancelled.');
  if (error?.name === 'InvalidStateError') return failure('passkey_already_registered', 'This passkey is already registered.');
  if (error?.name === 'SecurityError') return failure('passkey_origin_mismatch', 'This website is not configured for this passkey. Use your password.');
  if (error?.name === 'NotSupportedError') return failure('passkey_unsupported', 'Passkeys are not supported by this browser or authenticator. Use your password.');
  const code = error?.payload?.error_code || error?.code;
  const messages = {
    passkey_disabled: 'Passkeys are not enabled for this website. Use your password.',
    webauthn_challenge_expired: 'The passkey request expired. Please start again.',
    webauthn_challenge_not_found: 'The passkey request is no longer valid. Please start again.',
    webauthn_credential_not_found: 'This passkey is not registered. Use another passkey or your password.',
    webauthn_credential_exists: 'This passkey is already registered.',
    webauthn_verification_failed: 'The passkey could not be verified. Please try again.',
    too_many_passkeys: 'Your account has reached its passkey limit. Remove an unused passkey first.',
    passkey_context_changed: 'Your sign-in session changed. Please start again.',
  };
  if (messages[code]) return failure(code, messages[code]);
  if (clientErrors.has(error)) return error;
  if (error?.status === 429) return failure('passkey_rate_limited', 'Too many attempts. Please wait and try again.');
  return failure('passkey_request_failed', 'The passkey request could not be completed. Check your connection or use your password.');
}

/** Internal transport. The caller supplies the existing Auth request/session guard. */
export function createPasskeyClient({ request, expectedOrigin, expectedRpId, assertCurrent, acceptSession, platform = globalThis }) {
  if (typeof request !== 'function' || typeof assertCurrent !== 'function') throw new TypeError('Auth transport and context guard required.');
  const origin = new URL(expectedOrigin);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (origin.origin !== expectedOrigin || (origin.protocol !== 'https:' && !(loopback && origin.protocol === 'http:'))
    || (origin.hostname !== expectedRpId && !origin.hostname.endsWith(`.${expectedRpId}`))) {
    throw new TypeError('Exact secure origin and matching relying party required.');
  }
  let busy = false;

  function check(signal) {
    if (signal?.aborted) throw failure('passkey_cancelled', 'Passkey request cancelled.');
    assertCurrent();
    if (platform.location?.origin !== expectedOrigin) throw failure('passkey_origin_mismatch', 'This website is not configured for passkeys.');
  }

  async function run(action, signal) {
    if (busy) throw failure('passkey_busy', 'Finish the current passkey request first.');
    busy = true;
    try { check(signal); return await action(); }
    catch (error) { throw publicError(error); }
    finally { busy = false; }
  }

  function optionsFor(envelope, registration) {
    if (!UUID.test(envelope?.challenge_id || '') || !envelope?.options
      || !Number.isFinite(envelope.expires_at) || envelope.expires_at * 1000 <= Date.now()) {
      throw failure('passkey_invalid_response', 'The passkey request is invalid or expired. Please start again.');
    }
    const options = envelope.options;
    if ((registration ? options.rp?.id : options.rpId) !== expectedRpId) {
      throw failure('passkey_origin_mismatch', 'The passkey relying party does not match this website.');
    }
    const publicKey = { ...options, challenge: bytesFromBase64url(options.challenge) };
    if (registration) {
      publicKey.user = { ...options.user, id: bytesFromBase64url(options.user?.id) };
    }
    const key = registration ? 'excludeCredentials' : 'allowCredentials';
    if (options[key]) publicKey[key] = options[key].map(value => ({ ...value, id: bytesFromBase64url(value.id) }));
    const remaining = envelope.expires_at * 1000 - Date.now();
    publicKey.timeout = Math.max(1, Math.min(Number(options.timeout) || 60000, remaining, 300000));
    return publicKey;
  }

  async function ceremony(registration, { signal, captchaToken } = {}) {
    return run(async () => {
      if (captchaToken != null && (typeof captchaToken !== 'string' || !captchaToken.trim())) {
        throw failure('passkey_invalid_captcha', 'Complete the security check and try again.');
      }
      if (platform.isSecureContext !== true || typeof platform.PublicKeyCredential !== 'function'
        || typeof platform.navigator?.credentials?.create !== 'function'
        || typeof platform.navigator?.credentials?.get !== 'function') {
        throw failure('passkey_unsupported', 'Passkeys are not supported here. Use your password.');
      }
      const route = `passkeys/${registration ? 'registration' : 'authentication'}`;
      // Match the official Auth client: CAPTCHA belongs only on public sign-in
      // options, never on credential verification, metadata or stored sessions.
      const body = !registration && captchaToken != null
        ? { gotrue_meta_security: { captcha_token: captchaToken } } : {};
      const envelope = await request(`${route}/options`, { method: 'POST', body, authenticated: registration });
      check(signal);
      const publicKey = optionsFor(envelope, registration);
      const credential = await platform.navigator.credentials[registration ? 'create' : 'get']({ publicKey, signal });
      check(signal);
      if (envelope.expires_at * 1000 <= Date.now()) throw failure('passkey_expired', 'The passkey request expired. Please start again.');
      const data = await request(`${route}/verify`, {
        method: 'POST', authenticated: registration,
        body: { challenge_id: envelope.challenge_id, credential: credentialJson(credential, registration) },
      });
      check(signal);
      if (registration && !UUID.test(data?.id || '')) {
        throw failure('passkey_invalid_response', 'Passkey registration did not return a credential record. Check security settings before trying again.');
      }
      if (!registration) {
        if (typeof data?.access_token !== 'string' || !data.access_token.trim()
          || typeof data?.refresh_token !== 'string' || !data.refresh_token.trim()
          || typeof data?.user?.id !== 'string' || !data.user.id.trim()
          || typeof acceptSession !== 'function') {
          throw failure('passkey_invalid_response', 'Passkey sign-in did not return a complete session. Please try again.');
        }
        acceptSession(data);
      }
      return data;
    }, signal);
  }

  function metadata(method, passkeyId, body) {
    if (method !== 'GET' && (typeof passkeyId !== 'string' || !UUID.test(passkeyId))) return Promise.reject(failure('passkey_invalid_id', 'Invalid passkey. Refresh your security settings.'));
    return run(async () => {
      const data = await request(`passkeys${passkeyId ? `/${passkeyId}` : ''}`, { method, body, authenticated: true });
      check();
      if (method === 'GET' && !Array.isArray(data)) throw failure('passkey_invalid_response', 'The passkey list could not be loaded. Please try again.');
      return data;
    });
  }

  return Object.freeze({
    register: options => ceremony(true, options),
    signIn: options => ceremony(false, options),
    list: () => metadata('GET'),
    rename: (passkeyId, friendlyName) => {
      const name = typeof friendlyName === 'string' ? friendlyName.trim() : '';
      if (!name || [...name].length > 120) return Promise.reject(failure('passkey_invalid_name', 'Use a passkey name between 1 and 120 characters.'));
      return metadata('PATCH', passkeyId, { friendly_name: name });
    },
    remove: passkeyId => metadata('DELETE', passkeyId),
  });
}
