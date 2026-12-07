/*
 * GOKEYA — dedicated portal sign-in screens (self-contained ES module).
 *
 * Public API:
 *   renderPortalLogin(container, portal, ctx = {}) -> Promise<{ destroy(): void }>
 *
 *   portal: 'merchant' | 'admin'
 *   ctx: { supabaseUrl, anonKey, navigate, toast, escapeHtml, money,
 *          getSession, getUser, signOut }
 *
 * SECURITY NOTES
 * - Only anon-key/end-user calls are made here. No service-role key is ever
 *   referenced, imported or sent from the browser.
 * - Merchant ownership is verified with the REST filter
 *     /rest/v1/merchants?owner_user_id=eq.<user.id>&select=*
 *   using the signed-in user's bearer token.
 * - Staff authorization is verified by the backend RPC
 *     POST /rest/v1/rpc/is_staff  { "required_role": null }
 *   Never by a role value read from the browser.
 * - Admin access additionally requires the JWT `aal` claim to be `aal2`.
 *   This module does not implement or fabricate an MFA challenge; it asks the
 *   user to complete MFA in Supabase and then re-check the session.
 */

import { authSecurityNoticeHtml } from './auth-security.js';

const SESSION_KEY = 'paxi-auth-session';
const OAUTH_INTENT_KEY = 'paxi-portal-oauth-intent';
const SUPPORT_EMAIL = 'paxisupport@gmail.com';
const LOGO = '/assets/brand/gokeya-horizontal.svg';

const STATUS_LABELS = {
  draft: 'Draft',
  pending: 'Pending review',
  submitted: 'Submitted',
  under_review: 'Under review',
  needs_more_information: 'More information needed',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const GOOGLE_SVG = `<svg class="pl-ico-google" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51Z"/></svg>`;

const ICONS = {
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  store: '<path d="M3 9 12 3l9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21V12h6v9"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};

function icon(name) {
  return `<svg class="pl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.alert}</svg>`;
}

export async function renderPortalLogin(container, portal, ctx = {}) {
  const kind = portal === 'admin' ? 'admin' : 'merchant';
  const isMerchant = kind === 'merchant';
  const c = {
    supabaseUrl: String(ctx.supabaseUrl || '').replace(/\/+$/, ''),
    anonKey: ctx.anonKey || '',
    navigate: ctx.navigate || (() => {}),
    toast: ctx.toast || (() => {}),
    esc: ctx.escapeHtml || ((v = '') => String(v ?? '').replace(/[&<>"']/g, (x) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[x]))),
    money: ctx.money || ((v) => String(v ?? '')),
    notice: ctx.notice || '',
    getSession: ctx.getSession || (() => null),
    getUser: ctx.getUser || (() => null),
    signOut: ctx.signOut || null,
  };

  let destroyed = false;
  let lastSession = null;
  let pendingMfa = null;
  const abort = new AbortController();

  const view = () => container.querySelector('#pl-view');
  const dashboardPath = isMerchant ? '/merchant/dashboard' : '/admin/dashboard';
  const submitLabel = isMerchant ? 'Sign in to merchant portal' : 'Sign in to admin centre';

  /* --------------------------- plumbing --------------------------- */

  function authUrl(path) { return `${c.supabaseUrl}/auth/v1/${path}`; }
  function restUrl(path) { return `${c.supabaseUrl}/rest/v1/${path}`; }

  async function request(url, { method = 'GET', body, token } = {}) {
    const headers = {
      apikey: c.anonKey,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const res = await fetch(url, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: abort.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.msg || data?.message || data?.error_description || data?.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    return data;
  }

  function decodeJwt(token) {
    try {
      const part = String(token || '').split('.')[1];
      if (!part) return null;
      const base64 = part.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
      const binary = atob(base64);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch { return null; }
  }

  function friendlyError(err) {
    const raw = String(err?.message || err || '').trim();
    const msg = raw.toLowerCase();
    if (!c.supabaseUrl || !c.anonKey) return 'The site is not configured for sign-in yet. Please contact support.';
    if (msg.includes('aborted')) return 'Sign-in was cancelled.';
    if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) return 'Incorrect email or password. Please try again.';
    if (msg.includes('email not confirmed')) return 'Please verify your email address before signing in. Check your inbox.';
    if (msg.includes('user not found')) return 'We could not find an account with that email address.';
    if (msg.includes('rate limit') || err?.status === 429) return 'Too many attempts. Please wait a moment and try again.';
    if (msg.includes('totp') || msg.includes('one-time') || msg.includes('one time') || msg.includes('invalid code') || msg.includes('challenge')) return 'That code was not accepted. Check your authenticator app and try again with the current code.';
    if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('network request failed')) return 'Could not reach the sign-in service. Check your connection and try again.';
    if (msg.includes('request failed') || msg.includes('rpc failed')) return 'We could not complete that check right now. Please try again or contact support.';
    return raw || 'Something went wrong. Please try again.';
  }

  function readStoredSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch { return null; }
  }

  function currentSession() {
    const fromCtx = c.getSession?.();
    if (fromCtx?.access_token) return fromCtx;
    return readStoredSession();
  }

  function persistSession(session) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_at: session.expires_at || (Date.now() + (Number(session.expires_in) || 3600) * 1000),
        token_type: session.token_type || 'bearer',
        user: session.user || null,
      }));
    } catch (_) { /* storage disabled: in-memory session still works for this page */ }
  }

  // Keep the shared auth module's in-memory session in step with the session we
  // just persisted, so SPA navigation to the dashboard sees the new tokens.
  async function syncAuthMemory() {
    try {
      const auth = await import('./auth.js');
      if (typeof auth.configureAuth === 'function') {
        auth.configureAuth({
          url: c.supabaseUrl,
          anonKey: c.anonKey,
          redirectTo: `${location.origin}/account`,
        });
      }
    } catch (_) { /* auth module unavailable — the dashboard will load from storage */ }
  }

  async function clearSession(token) {
    try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
    try { localStorage.removeItem(OAUTH_INTENT_KEY); } catch (_) {}
    try { if (typeof c.signOut === 'function') await c.signOut(); } catch (_) {}
    try {
      const auth = await import('./auth.js');
      if (typeof auth.signOut === 'function') await auth.signOut();
    } catch (_) {
      if (token) { try { await request(authUrl('logout'), { method: 'POST', token }); } catch (_) {} }
    }
  }

  function go(path) {
    if (destroyed) return;
    if (typeof c.navigate === 'function') c.navigate(path);
    else location.assign(path);
  }

  /* ---------------------------- auth ------------------------------ */

  async function signIn(email, password) {
    const data = await request(authUrl('token?grant_type=password'), {
      method: 'POST',
      body: { email: String(email || '').trim().toLowerCase(), password },
    });
    if (!data?.access_token) throw new Error('The sign-in response did not include an access token.');
    let user = data.user || null;
    if (!user) {
      try { user = await request(authUrl('user'), { token: data.access_token }); }
      catch (_) { /* the JWT `sub` claim is used as a fallback below */ }
    }
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || (Date.now() + (Number(data.expires_in) || 3600) * 1000),
      token_type: data.token_type || 'bearer',
      user,
    };
    persistSession(session);
    return session;
  }

  function ownerId(session) {
    return session?.user?.id || decodeJwt(session?.access_token)?.sub || null;
  }

  async function merchantRecord(session) {
    const id = ownerId(session);
    if (!id) throw new Error('We could not identify your account from the sign-in response. Please try again.');
    const rows = await request(restUrl(`merchants?owner_user_id=eq.${encodeURIComponent(id)}&select=*`), { token: session.access_token });
    return Array.isArray(rows) ? (rows[0] || null) : null;
  }

  async function staffAllowed(session) {
    // Backend decides. `required_role: null` means "any active staff role".
    const value = await request(restUrl('rpc/is_staff'), {
      method: 'POST',
      body: { required_role: null },
      token: session.access_token,
    });
    return value === true || (typeof value === 'string' && value.toLowerCase() === 'true');
  }

  async function staffRoles(session) {
    const id = ownerId(session);
    if (!id) return [];
    const rows = await request(restUrl(`staff_roles?user_id=eq.${encodeURIComponent(id)}&select=role,created_at`), { token: session.access_token });
    return Array.isArray(rows) ? rows : [];
  }

  /* ---------------------- multi-factor (TOTP) ---------------------- */
  /* The authenticator secret never reaches the browser: the code is verified
   * by the Supabase Auth API, which returns a new AAL2 session token. */

  async function userTotpFactors(session) {
    const user = await request(authUrl('user'), { token: session.access_token });
    const factors = Array.isArray(user?.factors) ? user.factors : [];
    return factors.filter((f) => String(f?.factor_type || '').toLowerCase() === 'totp');
  }

  async function startTotpChallenge(session, factorId) {
    const challenge = await request(authUrl(`factors/${encodeURIComponent(factorId)}/challenge`), {
      method: 'POST',
      body: { challenge_type: 'totp' },
      token: session.access_token,
    });
    return challenge?.id || null;
  }

  async function verifyTotp(session, factorId, challengeId, code) {
    const verified = await request(authUrl(`factors/${encodeURIComponent(factorId)}/verify`), {
      method: 'POST',
      body: { challenge_id: challengeId, code: String(code || '').trim() },
      token: session.access_token,
    });
    if (!verified?.access_token) throw new Error('The security check did not complete. Please try again.');
    const upgraded = {
      access_token: verified.access_token,
      refresh_token: verified.refresh_token || session.refresh_token,
      expires_at: verified.expires_at || (Date.now() + (Number(verified.expires_in) || 3600) * 1000),
      token_type: verified.token_type || 'bearer',
      user: session.user,
    };
    persistSession(upgraded);
    await syncAuthMemory();
    return upgraded;
  }

  function roleText(roles) {
    const names = (roles || [])
      .map((r) => String(r?.role || '').trim())
      .filter(Boolean)
      .map((n) => n.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '));
    return names.join(', ');
  }

  /* ---------------------------- views ----------------------------- */

  function shell() {
    return `<section class="pl-wrap pl-wrap--${kind}">
      <div class="pl-card">
        <div class="pl-brand"><img class="pl-logo" src="${LOGO}" alt="GOKEYA — Marketplace by GOKE" width="150" height="42"></div>
        <span class="pl-eyebrow">${isMerchant ? 'MERCHANT PORTAL' : 'ADMIN CONTROL CENTRE'}</span>
        <h1 class="pl-title" id="pl-title">${isMerchant ? 'Merchant sign in' : 'Admin sign in'}</h1>
        <p class="pl-sub">${isMerchant ? 'Manage your store, orders and payouts.' : 'Secure access for authorized GOKEYA staff.'}</p>
        ${c.notice ? `<p class="pl-alert pl-alert--error" role="alert">${c.esc(c.notice)}</p>` : ''}
        ${isMerchant ? '' : mfaNotice()}
        <div class="pl-view" id="pl-view" aria-live="polite"></div>
        <footer class="pl-footer">Need help? <a class="pl-link" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></footer>
      </div>
    </section>`;
  }

  function mfaNotice() {
    return `<div class="pl-notice" role="note">
      ${icon('shield')}
      <div><strong>Multi-factor authentication required</strong>
      <span>Admin access is protected. After signing in you will be asked for the current 6-digit code from your authenticator app.</span></div>
    </div>`;
  }

  function formView(email = '', error = '') {
    return `${authSecurityNoticeHtml({ surface: 'portal' })}<form class="pl-form" id="pl-form">
      <p class="pl-alert pl-alert--error" id="pl-error" role="alert"${error ? '' : ' hidden'}>${c.esc(error)}</p>
      <div class="pl-field">
        <label class="pl-label" for="pl-email">Email address</label>
        <input class="pl-input" id="pl-email" type="email" autocomplete="username" inputmode="email" placeholder="you@example.com" value="${c.esc(email)}" required>
      </div>
      <div class="pl-field">
        <label class="pl-label" for="pl-password">Password</label>
        <div class="pl-password">
          <input class="pl-input pl-input--password" id="pl-password" type="password" autocomplete="current-password" placeholder="Enter your password" required>
          <button class="pl-toggle" type="button" data-pl-toggle="pl-password" aria-label="Show password" aria-pressed="false">Show</button>
        </div>
      </div>
      <div class="pl-row">
        <a class="pl-link" href="/forgot-password?next=${encodeURIComponent(isMerchant ? '/merchant/login' : '/admin/login')}">Forgot password?</a>
      </div>
      <button class="pl-btn" id="pl-submit" type="submit"><span class="pl-spinner" aria-hidden="true"></span><span class="pl-btn-text">${submitLabel}</span></button>
      ${isMerchant ? `<div class="pl-divider"><span>or</span></div>
      <button class="pl-btn pl-btn--google" type="button" data-pl-google>${GOOGLE_SVG}<span>Continue with Google</span></button>` : ''}
    </form>`;
  }

  function checkView(message) {
    return `<div class="pl-state" role="status" aria-live="polite">
      <div class="pl-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
      <p class="pl-state-text">${c.esc(message)}</p>
    </div>`;
  }

  function mfaFormView(error = '') {
    return `<form class="pl-form" id="pl-mfa-form" novalidate>
      <p class="pl-alert pl-alert--error" id="pl-mfa-error" role="alert"${error ? '' : ' hidden'}>${c.esc(error)}</p>
      <div class="pl-field">
        <label class="pl-label" for="pl-mfa-code">Authenticator code</label>
        <input class="pl-input" id="pl-mfa-code" type="text" inputmode="numeric" autocomplete="one-time-code"
          pattern="[0-9]*" minlength="6" maxlength="6" placeholder="000000" required aria-describedby="pl-mfa-hint">
        <p class="pl-hint" id="pl-mfa-hint">Enter the current 6-digit code from your authenticator app.</p>
      </div>
      <button class="pl-btn" id="pl-mfa-submit" type="submit"><span class="pl-spinner" aria-hidden="true"></span><span class="pl-btn-text">Verify and continue</span></button>
      <div class="pl-row"><button class="pl-link" type="button" data-pl-back>Use a different account</button></div>
    </form>`;
  }

  function stateView({ iconName = 'alert', tone = 'warn', title, paragraphs = [], note = '', primary, links = [] }) {
    return `<div class="pl-state">
      <div class="pl-state-icon pl-state-icon--${tone}">${icon(iconName)}</div>
      <h2 class="pl-state-title">${c.esc(title)}</h2>
      ${paragraphs.map((p) => `<p class="pl-state-text">${p}</p>`).join('')}
      ${note ? `<div class="pl-notice pl-notice--${tone}" role="note">${c.esc(note)}</div>` : ''}
      ${links.length ? `<div class="pl-state-links">${links.map((l) => `<a class="pl-link pl-link--row" href="${c.esc(l.href)}"${l.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${c.esc(l.label)} ${icon('arrow')}</a>`).join('')}</div>` : ''}
      ${primary ? `<button class="pl-btn pl-btn--secondary" type="button" data-pl-back>${c.esc(primary)}</button>` : ''}
    </div>`;
  }

  function renderForm(email = '', error = '') {
    if (destroyed) return;
    view().innerHTML = formView(email, error);
  }

  function renderState(html) {
    if (destroyed) return;
    view().innerHTML = html;
  }

  function setFormError(message) {
    const el = view()?.querySelector('#pl-error');
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
  }

  function setBusy(busy) {
    const btn = view()?.querySelector('#pl-submit');
    if (!btn) return;
    btn.classList.toggle('is-busy', !!busy);
    btn.disabled = !!busy;
    btn.setAttribute('aria-busy', String(!!busy));
    const text = btn.querySelector('.pl-btn-text');
    if (text) text.textContent = busy ? 'Please wait…' : submitLabel;
  }

  function togglePassword(button) {
    const input = container.querySelector(`#${button.dataset.plToggle}`);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Hide' : 'Show';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(show));
    input.focus();
  }

  /* --------------------------- flows ------------------------------ */

  async function merchantFlow(session) {
    const merchant = await merchantRecord(session);
    if (destroyed) return;
    if (!merchant) {
      renderState(stateView({
        iconName: 'store', tone: 'warn',
        title: 'No merchant account found',
        paragraphs: [
          `You signed in as <strong>${c.esc(session?.user?.email || 'this account')}</strong>, but there is no GOKEYA store linked to it.`,
          'To open a store, register as a merchant in the <strong>GOKEYA Android app</strong>. After registration our team reviews your business details and verification documents.',
        ],
        note: `Already applied? Contact support at ${SUPPORT_EMAIL}.`,
        links: [{ href: '/register', label: 'Register as a merchant in the GOKEYA Android app' }],
        primary: 'Back to sign in',
      }));
      return;
    }
    const rawStatus = String(merchant.verification_status || '').trim().toLowerCase();
    if (rawStatus !== 'approved') {
      const label = STATUS_LABELS[rawStatus] || (rawStatus ? rawStatus.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 'Not yet verified');
      renderState(stateView({
        iconName: 'clock', tone: 'warn',
        title: 'Merchant verification required',
        paragraphs: [
          `Your store is currently <strong>${c.esc(label)}</strong>. Merchant operations stay locked until verification is approved.`,
          'This is a review step carried out by the GOKEYA team — no action is needed from you right now. You can sign back in once your store is approved.',
        ],
        note: `Questions about your application? Email ${SUPPORT_EMAIL}.`,
        primary: 'Back to sign in',
      }));
      return;
    }
    renderState(checkView('Verification complete. Opening your dashboard…'));
    c.toast('Signed in successfully.', 'success');
    go(dashboardPath);
  }

  async function adminFlow(session) {
    let roles = [];
    try { roles = await staffRoles(session); } catch (_) { /* display the generic 'Staff' label */ }
    if (destroyed) return;
    const role = roleText(roles);
    const claims = decodeJwt(session.access_token);
    const aal2 = claims?.aal === 'aal2';

    // Authoritative backend decision: an active staff role AND MFA (AAL2).
    const allowed = await staffAllowed(session);
    if (destroyed) return;

    if (!allowed) {
      // A registered staff member whose session has not completed MFA gets the
      // security check instead of a misleading "not authorized" message.
      if (roles.length > 0 && !aal2) {
        await startMfaChallenge(session, role);
        return;
      }
      await clearSession(session.access_token);
      if (!destroyed) {
        renderState(stateView({
          iconName: 'shield', tone: 'danger',
          title: 'Not authorized for administration',
          paragraphs: [
            'This account is not registered for administration, or its staff access is inactive.',
            'You have been signed out. If you believe this is a mistake, contact your administrator.',
          ],
          note: `Support: ${SUPPORT_EMAIL}`,
          primary: 'Back to sign in',
        }));
      }
      return;
    }

    if (!aal2) {
      await startMfaChallenge(session, role);
      return;
    }

    renderState(checkView(`Access verified${role ? ` · ${role}` : ''}. Opening the admin dashboard…`));
    c.toast(role ? `Signed in as ${role}. Opening the admin dashboard…` : 'Signed in successfully.', 'success');
    go(dashboardPath);
  }

  /** Ask for the authenticator code and exchange it for an AAL2 session. */
  async function startMfaChallenge(session, role = '') {
    let factor = null;
    try {
      const factors = await userTotpFactors(session);
      factor = factors.find((f) => String(f?.status || '').toLowerCase() === 'verified') || null;
    } catch (_) { /* handled by the empty-factor branch below */ }
    if (destroyed) return;

    if (!factor) {
      renderState(stateView({
        iconName: 'shield', tone: 'warn',
        title: 'No authenticator enrolled',
        paragraphs: [
          'Your account is registered for administration, but no authenticator app is enrolled on it.',
          'Ask a GOKEYA administrator to enrol your authenticator, then sign in again.',
        ],
        note: `Support: ${SUPPORT_EMAIL}`,
        primary: 'Back to sign in',
      }));
      return;
    }

    let challengeId = null;
    try {
      challengeId = await startTotpChallenge(session, factor.id);
    } catch (err) {
      renderState(stateView({
        iconName: 'alert', tone: 'danger',
        title: 'Could not start the security check',
        paragraphs: [friendlyError(err)],
        note: `Support: ${SUPPORT_EMAIL}`,
        primary: 'Back to sign in',
      }));
      return;
    }
    if (!challengeId) {
      renderState(stateView({
        iconName: 'alert', tone: 'danger',
        title: 'Could not start the security check',
        paragraphs: ['The security service did not return a challenge. Please try again in a moment.'],
        note: `Support: ${SUPPORT_EMAIL}`,
        primary: 'Back to sign in',
      }));
      return;
    }

    pendingMfa = { session, factorId: factor.id, challengeId };
    const intro = role
      ? `Staff access is confirmed for <strong>${c.esc(role)}</strong>, but this session has not completed multi-factor authentication.`
      : 'Staff access is confirmed, but this session has not completed multi-factor authentication.';
    renderState(`<div class="pl-state" role="status" aria-live="polite">
      <div class="pl-state-icon pl-state-icon--warn">${icon('shield')}</div>
      <h2 class="pl-state-title">Multi-factor authentication required</h2>
      <p class="pl-state-text">${intro} Enter the current 6-digit code from your authenticator app to continue.</p>
      ${mfaFormView()}
    </div>`);
    view()?.querySelector('#pl-mfa-code')?.focus({ preventScroll: true });
  }

  async function submitMfaCode(code) {
    const pending = pendingMfa;
    if (!pending) { renderForm('', 'Your session has expired. Please sign in again.'); return; }
    const btn = view()?.querySelector('#pl-mfa-submit');
    const errorEl = view()?.querySelector('#pl-mfa-error');
    const showError = (message) => { if (errorEl) { errorEl.textContent = message; errorEl.hidden = false; } };
    if (!/^\d{6}$/.test(String(code || '').trim())) {
      showError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    try {
      const upgraded = await verifyTotp(pending.session, pending.factorId, pending.challengeId, code);
      pendingMfa = null;
      lastSession = upgraded;
      renderState(checkView('Security check complete. Opening the admin dashboard…'));
      await adminFlow(upgraded);
    } catch (err) {
      showError(friendlyError(err));
      if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
      const input = view()?.querySelector('#pl-mfa-code');
      if (input) { input.value = ''; input.focus({ preventScroll: true }); }
    }
  }


  async function submitLogin(email, password) {
    setBusy(true);
    setFormError('');
    try {
      const session = await signIn(email, password);
      if (destroyed) return;
      lastSession = session;
      await syncAuthMemory();
      renderState(checkView(isMerchant ? 'Checking your merchant account…' : 'Verifying your staff access…'));
      if (isMerchant) await merchantFlow(session);
      else await adminFlow(session);
    } catch (err) {
      if (!destroyed) renderForm(email, friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function retryAdminAccess() {
    const session = currentSession();
    if (!session?.access_token) {
      renderForm('', 'Your session has expired. Please sign in again.');
      return;
    }
    lastSession = session;
    renderState(checkView('Re-checking your admin access…'));
    try {
      await syncAuthMemory();
      await adminFlow(session);
    } catch (err) {
      if (!destroyed) renderForm('', friendlyError(err));
    }
  }

  async function backToForm() {
    if (lastSession?.access_token) await clearSession(lastSession.access_token);
    lastSession = null;
    pendingMfa = null;
    renderForm();
  }

  function startGoogle() {
    try { localStorage.setItem(OAUTH_INTENT_KEY, kind); } catch (_) {}
    const params = new URLSearchParams({ provider: 'google', redirect_to: `${location.origin}${dashboardPath}` });
    c.toast('Redirecting to Google…');
    location.assign(`${c.supabaseUrl}/auth/v1/authorize?${params.toString()}`);
  }

  /* --------------------------- events ----------------------------- */

  function onSubmit(e) {
    if (e.target?.id === 'pl-mfa-form') {
      e.preventDefault();
      const code = view()?.querySelector('#pl-mfa-code')?.value || '';
      submitMfaCode(code);
      return;
    }
    if (e.target?.id !== 'pl-form') return;
    e.preventDefault();
    if (view()?.querySelector('#pl-submit')?.disabled) return;
    const email = view()?.querySelector('#pl-email')?.value || '';
    const password = view()?.querySelector('#pl-password')?.value || '';
    if (!email || !password) { setFormError('Enter your email address and password.'); return; }
    submitLogin(email, password);
  }

  function onClick(e) {
    const target = e.target instanceof Element ? e.target.closest('[data-pl-toggle],[data-pl-google],[data-pl-back],[data-pl-retry]') : null;
    if (!target || !container.contains(target)) return;
    if (target.matches('[data-pl-toggle]')) { togglePassword(target); return; }
    if (target.matches('[data-pl-google]')) { startGoogle(); return; }
    if (target.matches('[data-pl-retry]')) { retryAdminAccess(); return; }
    if (target.matches('[data-pl-back]')) { backToForm(); }
  }

  function onInput(e) {
    if (e.target?.id === 'pl-email' || e.target?.id === 'pl-password') setFormError('');
  }

  container.addEventListener('submit', onSubmit);
  container.addEventListener('click', onClick);
  container.addEventListener('input', onInput);
  container.innerHTML = shell();

  // If an OAuth callback already produced a session and landed here, finish the
  // portal checks instead of showing the form again.
  async function init() {
    const existing = currentSession();
    let intent = null;
    try { intent = localStorage.getItem(OAUTH_INTENT_KEY); } catch (_) {}
    if (existing?.access_token && intent === kind) {
      try { localStorage.removeItem(OAUTH_INTENT_KEY); } catch (_) {}
      lastSession = existing;
      renderState(checkView('Completing secure sign-in…'));
      try {
        await syncAuthMemory();
        if (isMerchant) await merchantFlow(existing);
        else await adminFlow(existing);
      } catch (err) {
        if (!destroyed) renderForm('', friendlyError(err));
      }
      return;
    }
    renderForm();
  }

  await init();

  return {
    destroy() {
      destroyed = true;
      abort.abort();
      container.removeEventListener('submit', onSubmit);
      container.removeEventListener('click', onClick);
      container.removeEventListener('input', onInput);
    },
  };
}
