/*
 * GOKEYA — Supabase Auth client for the public website.
 * Uses the official Supabase Auth REST endpoints. No second auth system,
 * no separate project. Sessions are persisted locally and refreshed.
 */

const SESSION_KEY = 'paxi-auth-session';
const listeners = new Set();

let config = { url: '', anonKey: '', redirectTo: '' };
let currentSession = null;
let refreshTimer = null;
let refreshPromise = null;
let passkeyContextRevision = 0;
let passkeyOperation = null;

// Capability reporting is deliberately separate from authentication. The
// hosted /settings response describes provider configuration, not whether a
// device has passed a security check. There is no deployed new-device policy
// in this application, so even a true passkeys_enabled cannot enable sign-in.
let securityConfigRevision = 0;
let securityProbePromise = null;
let securityProbe = { state: 'not-checked', hostedPasskeysEnabled: null, checkedAt: null };

function baseHeaders(extra = {}) {
  return {
    apikey: config.anonKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra,
  };
}

function emit() {
  listeners.forEach((fn) => {
    try { fn(currentSession); } catch (e) { console.error('auth listener', e); }
  });
}

function decodeJwt(token) {
  try {
    const part = token.split('.')[1];
    return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
  } catch { return null; }
}

function sessionExpiryMilliseconds(session) {
  const explicit = Number(session.expires_at);
  // Supabase returns UNIX seconds; existing local sessions use milliseconds.
  // Keep the local storage/timer convention without rescaling it on reload.
  if (Number.isFinite(explicit) && explicit > 0) {
    return explicit < 1e12 ? explicit * 1000 : explicit;
  }
  return Date.now() + (Number(session.expires_in) || 3600) * 1000;
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s?.access_token) return null;
    s.expires_at = sessionExpiryMilliseconds(s);
    if (s.expires_at && s.expires_at < Date.now() - 5000) return s; // stale, try refresh
    return s;
  } catch { return null; }
}

function saveSession(session) {
  passkeyContextRevision++;
  currentSession = session ? {
    ...session,
    expires_at: sessionExpiryMilliseconds(session),
  } : null;
  if (session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: currentSession.expires_at,
      token_type: session.token_type || 'bearer',
      user: session.user || null,
    }));
    scheduleRefresh();
  } else {
    localStorage.removeItem(SESSION_KEY);
    if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null; }
  }
  emit();
}

function scheduleRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  if (!currentSession?.refresh_token) return;
  const expiresAt = currentSession.expires_at || Date.now() + 3600000;
  const delay = Math.max(60000, expiresAt - Date.now() - 120000);
  refreshTimer = setTimeout(() => { refreshSession().catch(() => {}); }, delay);
}

// localStorage is shared by every tab of the same browser profile. React to
// changes made elsewhere so a sign-out in one tab immediately updates the
// others, and a sign-in in one tab is reflected in tabs that were already open.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== SESSION_KEY) return;
    const nextSession = loadSession();
    const tokenChanged = (nextSession?.access_token || null) !== (currentSession?.access_token || null);
    if (tokenChanged) passkeyContextRevision++;
    currentSession = nextSession;
    if (currentSession) scheduleRefresh();
    else if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null; }
    if (tokenChanged) emit();
  });
}

/** Drop auth hash/query parameters but keep a `?next=` return path. */
function cleanAuthUrl() {
  const next = new URLSearchParams(location.search).get('next');
  return location.pathname + (next ? `?next=${encodeURIComponent(next)}` : '');
}

export function configureAuth({ url, anonKey, redirectTo }) {
  const nextConfig = { url: (url || '').replace(/\/$/, ''), anonKey: anonKey || '', redirectTo: redirectTo || location.origin + '/account' };
  if (config.url !== nextConfig.url || config.anonKey !== nextConfig.anonKey) {
    passkeyContextRevision++;
    securityConfigRevision++;
    securityProbePromise = null;
    securityProbe = { state: 'not-checked', hostedPasskeysEnabled: null, checkedAt: null };
  }
  config = nextConfig;
  currentSession = loadSession();
  if (currentSession) scheduleRefresh();
  handleAuthCallback();
  return currentSession;
}

export function getSession() { return currentSession; }
export function getUser() { return currentSession?.user || null; }
export function isSignedIn() { return !!currentSession?.access_token; }
export function onAuthStateChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function passkeySiteConfiguration() {
  // Prepared transport configuration only, never an enablement/trust flag.
  // Keep the existing preview profile; do not infer a future production RP.
  const origin = globalThis.location?.origin;
  const localDevelopment = origin === 'http://localhost:8788' || origin === 'http://localhost:8789';
  if (!localDevelopment && origin !== 'https://997ee135.paxi-commerce-live-test.pages.dev') return null;
  return Object.freeze({ origin, rpId: localDevelopment ? 'localhost' : '997ee135.paxi-commerce-live-test.pages.dev', localDevelopment });
}

/**
 * Read-only rollout status, NOT a device-trust or authorization decision.
 * No localStorage marker, user metadata, IP address, browser capability or
 * provider setting can establish verified-device status. Synced passkeys can
 * also be used on a new device. Keep the requested new sign-in paths blocked
 * until a reviewed server policy covers every Auth/resource entry point.
 */
export function getAuthSecurityCapabilities() {
  const browserSupported = globalThis.isSecureContext === true
    && typeof globalThis.PublicKeyCredential === 'function'
    && typeof globalThis.navigator?.credentials?.get === 'function'
    && typeof globalThis.navigator?.credentials?.create === 'function';
  const passkeyReasons = ['new-device-server-policy-not-implemented', 'owner-rollout-required'];
  if (securityProbe.hostedPasskeysEnabled !== true) {
    passkeyReasons.unshift(securityProbe.hostedPasskeysEnabled === false
      ? 'hosted-passkeys-disabled' : 'hosted-passkeys-unverified');
  }
  if (!browserSupported) passkeyReasons.push('browser-webauthn-unavailable');
  return Object.freeze({
    schemaVersion: 1,
    state: 'blocked',
    existingSignInPreserved: true,
    settings: Object.freeze({ state: securityProbe.state, checkedAt: securityProbe.checkedAt }),
    passkeys: Object.freeze({
      available: false,
      enrollmentAvailable: false,
      hostedEnabled: securityProbe.hostedPasskeysEnabled,
      browserSupported,
      site: passkeySiteConfiguration(),
      reasonCodes: Object.freeze(passkeyReasons),
    }),
    newDeviceEmailCode: Object.freeze({
      available: false,
      enforced: false,
      reasonCodes: Object.freeze(['new-device-server-policy-not-implemented', 'email-code-delivery-unverified', 'owner-rollout-required']),
    }),
  });
}

/**
 * Optional public-settings GET only. Never sends user tokens, starts a
 * ceremony, sends email, writes storage or changes any sign-in method.
 * Unknown/malformed/failed reads remain unknown, not a claim of enforcement.
 */
export function refreshAuthSecurityCapabilities() {
  if (securityProbePromise) return securityProbePromise;
  if (!config.url || !config.anonKey) return Promise.resolve(getAuthSecurityCapabilities());
  const revision = securityConfigRevision;
  securityProbe = { state: 'checking', hostedPasskeysEnabled: null, checkedAt: null };
  const probe = (async () => {
    try {
      const data = await request(authUrl('settings'));
      if (revision === securityConfigRevision) {
        securityProbe = {
          state: typeof data?.passkeys_enabled === 'boolean' ? 'checked' : 'unknown',
          hostedPasskeysEnabled: typeof data?.passkeys_enabled === 'boolean' ? data.passkeys_enabled : null,
          checkedAt: new Date().toISOString(),
        };
      }
    } catch (_) {
      if (revision === securityConfigRevision) {
        securityProbe = { state: 'unavailable', hostedPasskeysEnabled: null, checkedAt: null };
      }
    } finally {
      if (securityProbePromise === probe) securityProbePromise = null;
    }
    return getAuthSecurityCapabilities();
  })();
  securityProbePromise = probe;
  return probe;
}

/** Rollout guard. A native client implementation is not server-policy proof. */
export function requireAuthSecurityCapability(capability) {
  const status = getAuthSecurityCapabilities();
  const feature = capability === 'passkeys' ? status.passkeys
    : capability === 'newDeviceEmailCode' ? status.newDeviceEmailCode : null;
  if (!feature) throw new TypeError('Unknown authentication security capability.');
  if (!feature.available) {
    const error = new Error(capability === 'passkeys'
      ? 'Passkey sign-in is not available yet. Continue using the existing sign-in options.'
      : 'New-device email-code verification is not enforced yet. Server-side security setup is required.');
    error.code = 'auth_security_unavailable';
    error.capability = capability;
    error.reasonCodes = feature.reasonCodes;
    throw error;
  }
  return feature;
}

// Prepared native ceremonies use this existing Auth instance/session only.
// Deliberately NOT enabled by a caller flag, provider flag or a local trust
// marker. The hosted project + server-enforced new-device policy are blocked.
async function runPasskeyOperation(method, args = []) {
  requireAuthSecurityCapability('passkeys');
  if (passkeyOperation) throw new Error('Finish the current passkey request first.');
  const site = passkeySiteConfiguration();
  if (config.url !== 'https://ychrpqszowkdaywtfmca.supabase.co' || !site) {
    throw new Error('Passkeys are not configured for this website. Use your existing sign-in options.');
  }
  if (method === 'signIn' ? !!currentSession : !currentSession?.access_token) {
    throw new Error(method === 'signIn' ? 'Sign out before choosing another account.' : 'Sign in before managing your passkeys.');
  }
  const revision = passkeyContextRevision;
  const assertCurrent = () => {
    if (revision !== passkeyContextRevision) {
      const error = new Error('Your sign-in session changed. Please start again.');
      error.code = 'passkey_context_changed';
      throw error;
    }
    requireAuthSecurityCapability('passkeys');
  };
  const operation = {};
  passkeyOperation = operation;
  try {
    const { createPasskeyClient } = await import('./passkey-client.js');
    assertCurrent();
    const client = createPasskeyClient({
      expectedOrigin: site.origin, expectedRpId: site.rpId, assertCurrent,
      request: (path, options) => request(authUrl(path), options),
      acceptSession: session => { assertCurrent(); requireCompleteSession(session); saveSession(session); },
    });
    return await client[method](...args);
  } finally {
    if (passkeyOperation === operation) passkeyOperation = null;
  }
}

export function registerPasskey(options) { return runPasskeyOperation('register', [options]); }
export function signInWithPasskey(options) { return runPasskeyOperation('signIn', [options]); }
export function listPasskeys() { return runPasskeyOperation('list'); }
export function renamePasskey(id, name) { return runPasskeyOperation('rename', [id, name]); }
export function deletePasskey(id) { return runPasskeyOperation('remove', [id]); }

function authUrl(path) { return `${config.url}/auth/v1/${path}`; }
function restUrl(path) { return `${config.url}/rest/v1/${path}`; }

async function request(path, { method = 'GET', body, authenticated = false } = {}) {
  const headers = baseHeaders(authenticated && currentSession
    ? { Authorization: `Bearer ${currentSession.access_token}` }
    : {});
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TypeError('Network request failed: deadline exceeded'));
    }, 20000);
  });
  try {
    return await Promise.race([(async () => {
      const res = await fetch(path, {
        method, headers, signal: controller.signal,
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await res.json().catch(error => {
        if (controller.signal.aborted) throw error;
        return {};
      });
      if (!res.ok) {
        const err = new Error(payload.msg || payload.message || payload.error_description || payload.error || 'Request failed');
        err.status = res.status;
        err.payload = payload;
        throw err;
      }
      return payload;
    })(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function friendlyError(error) {
  const msg = (error?.message || '').toLowerCase();
  // A transport failure cannot tell us whether the server received the request.
  // Show helpful copy, but never automatically replay an Auth mutation.
  if (error instanceof TypeError
    || error?.name === 'AbortError' || error?.name === 'TimeoutError'
    || msg.includes('failed to fetch')
    || msg.includes('networkerror')
    || msg.includes('load failed')
    || msg.includes('network request failed')) {
    return 'We could not reach GOKEYA. Check your connection and try again.';
  }
  if (msg.includes('invalid login credentials')) return 'Incorrect email or password. Please try again.';
  if (msg.includes('email not confirmed')) return 'Please verify your email before signing in. Check your inbox.';
  if (msg.includes('user already registered') || msg.includes('already registered')) return 'An account already exists with this email. Sign in instead.';
  if (msg.includes('password') && msg.includes('6')) return 'Password must be at least 6 characters.';
  if (msg.includes('rate limit') || error?.status === 429) return 'Too many attempts. Please wait a moment and try again.';
  if (msg.includes('jwt') || msg.includes('token') && msg.includes('expired')) return 'Your session has expired. Please sign in again.';
  return error?.message || 'Something went wrong. Please try again.';
}

/** Handle tokens returned by the OAuth provider (implicit flow hash) or errors. */
export function handleAuthCallback() {
  try {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(location.search);
    const accessToken = hash.get('access_token') || query.get('access_token');
    const refreshToken = hash.get('refresh_token') || query.get('refresh_token');
    const error = hash.get('error_description') || query.get('error_description');
    if (error) {
      history.replaceState(null, '', cleanAuthUrl());
      return { error: decodeURIComponent(error) };
    }
    if (accessToken && refreshToken) {
      saveSession({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: Number(hash.get('expires_in') || 3600),
        token_type: hash.get('token_type') || 'bearer',
        user: null,
      });
      history.replaceState(null, '', cleanAuthUrl());
      // Fetch canonical user profile
      fetchUser().catch(() => {});
      return { success: true };
    }
    // PKCE code without a verifier cannot be exchanged by this client.
    if (query.get('code')) {
      return { error: 'Sign-in callback could not be completed. Please try again.' };
    }
  } catch (e) {
    return { error: 'Sign-in callback could not be completed.' };
  }
  return null;
}

async function fetchUser() {
  if (!currentSession?.access_token) return null;
  const user = await request(authUrl('user'), { authenticated: true });
  currentSession.user = user;
  saveSession(currentSession);
  return user;
}

function requireCompleteSession(session) {
  if (typeof session?.access_token !== 'string' || !session.access_token.trim()
    || typeof session?.refresh_token !== 'string' || !session.refresh_token.trim()
    || typeof session?.user?.id !== 'string' || !session.user.id.trim()) {
    throw new Error('Sign-in could not be completed. Please try again.');
  }
}

export function refreshSession() {
  if (refreshPromise) return refreshPromise;
  if (!currentSession?.refresh_token) return Promise.resolve(null);
  const refreshToken = currentSession.refresh_token;
  refreshPromise = (async () => {
    try {
      const data = await request(authUrl('token?grant_type=refresh_token'), {
        method: 'POST', body: { refresh_token: refreshToken },
      });
      // Do not restore an explicitly signed-out or newly replaced session.
      if (currentSession?.refresh_token !== refreshToken) return currentSession;
      const nextSession = { ...data, user: data.user || currentSession.user };
      requireCompleteSession(nextSession);
      saveSession(nextSession);
      return currentSession;
    } catch (e) {
      if (currentSession?.refresh_token === refreshToken) {
        if ([400, 401, 403].includes(e?.status)) {
          saveSession(null);
        } else {
          // Keep the existing session on temporary transport, 429 or 5xx
          // failures. One later refresh is safe; no immediate token replay.
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => { refreshSession().catch(() => {}); }, 30000);
        }
      }
      throw e;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function signUp({ email, password, fullName, username, phone }) {
  try {
    const data = await request(authUrl('signup'), {
      method: 'POST',
      body: {
        email: email.trim().toLowerCase(),
        password,
        phone: phone || undefined,
        data: { full_name: fullName.trim(), username: username.trim().toLowerCase() },
      },
    });
    // Supabase returns a user with identities:[] when email already exists.
    if (data?.user && (!data.user.identities || data.user.identities.length === 0)) {
      throw new Error('An account already exists with this email. Sign in instead.');
    }
    return { needsVerification: true, user: data.user };
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

export async function signInWithPassword({ email, password }) {
  passkeyContextRevision++;
  try {
    const data = await request(authUrl('token?grant_type=password'), {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password },
    });
    // Supabase's token response already contains the canonical user. Persist
    // once, only after validation; a redundant /user read can fail after the
    // credentials have succeeded and leave the form reporting false failure.
    requireCompleteSession(data);
    saveSession(data);
    return currentSession;
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

export function signInWithGoogle() {
  passkeyContextRevision++;
  const redirectTo = config.redirectTo || (location.origin + '/account');
  const params = new URLSearchParams({
    provider: 'google',
    redirect_to: redirectTo,
  });
  location.assign(`${config.url}/auth/v1/authorize?${params.toString()}`);
}

export async function signOut() {
  passkeyContextRevision++;
  try { await request(authUrl('logout'), { method: 'POST', authenticated: true }); } catch (_) {}
  saveSession(null);
}

export async function resetPasswordForEmail(email, redirectTo) {
  try {
    await request(authUrl('recover'), {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), redirect_to: redirectTo || (location.origin + '/reset-password') },
    });
    return true;
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

export async function updateUser({ password, data, email }) {
  const body = {};
  if (password) body.password = password;
  if (data) body.data = data;
  if (email) body.email = String(email).trim().toLowerCase();
  if (!Object.keys(body).length) throw new Error('Nothing to update.');
  const user = await request(authUrl('user'), { method: 'PUT', body, authenticated: true });
  if (currentSession) { currentSession.user = user; saveSession(currentSession); }
  return user;
}

export async function checkUsername(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(clean)) return { available: false, reason: 'Use 3–24 lowercase letters, numbers or underscores.' };
  try {
    const data = await request(restUrl('rpc/check_username_available'), {
      method: 'POST',
      body: { p_username: clean },
    });
    return { available: !!data?.available, suggestion: data?.suggestion || '' };
  } catch {
    return { available: false, reason: 'Could not check availability right now.' };
  }
}

export async function getProfile() {
  const user = getUser();
  if (!user) return null;
  const rows = await request(restUrl(`user_profiles?user_id=eq.${encodeURIComponent(user.id)}&select=*`), { authenticated: true });
  return rows?.[0] || null;
}

export async function updateProfile(patch) {
  const user = getUser();
  if (!user) throw new Error('Sign in required.');
  const rows = await request(restUrl(`user_profiles?user_id=eq.${encodeURIComponent(user.id)}`), {
    method: 'PATCH',
    body: patch,
    authenticated: true,
  });
  return rows?.[0] || null;
}

export async function resendConfirmation(email) {
  try {
    await request(authUrl('resend'), {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), type: 'signup' },
    });
    return true;
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

export async function changePassword(newPassword) {
  if (!newPassword || newPassword.length < 6) throw new Error('Password must be at least 6 characters.');
  return updateUser({ password: newPassword });
}

export async function createSupportTicket({ email, name, category, subject, message, orderReference }) {
  return request(restUrl('support_tickets'), {
    method: 'POST',
    body: {
      user_id: getUser()?.id || null,
      customer_email: email.trim().toLowerCase(),
      customer_name: name.trim(),
      category,
      subject: subject.trim(),
      message: message.trim(),
      order_reference: orderReference?.trim() || null,
    },
    authenticated: isSignedIn(),
  });
}

export async function uploadAvatar(file) {
  const user = getUser();
  if (!user || !file) throw new Error('Sign in required.');
  const ext = file.name.includes('.') ? file.name.substring(file.name.lastIndexOf('.')) : '.jpg';
  const path = `${user.id}/avatar-${Date.now()}${ext}`;
  const res = await fetch(`${config.url}/storage/v1/object/avatars/${path}`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${currentSession.access_token}`,
      'Content-Type': file.type || 'image/jpeg',
      'x-upsert': 'true',
    },
    body: file,
  });
  if (!res.ok) throw new Error('Could not upload profile image.');
  return `${config.url}/storage/v1/object/public/avatars/${path}`;
}
