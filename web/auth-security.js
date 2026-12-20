/*
 * GOKEYA — honest, read-only login-security rollout notice.
 * This module does not register a credential, issue a session or verify a
 * device. Do not turn it into a frontend-only trusted-device gate.
 * See docs/gokeya/37b-passkeys-device-verification-20261206.md before rollout.
 */
import { getAuthSecurityCapabilities, refreshAuthSecurityCapabilities } from './auth.js';

/**
 * Safe to embed outside a login form or in an account security card.
 * All copy is locally defined; no server error, user metadata or caller HTML
 * is interpolated. No enabled switch or unusable biometric button is shown.
 */
export function authSecurityNoticeHtml({ surface = 'customer' } = {}) {
  const status = getAuthSecurityCapabilities();
  const className = surface === 'portal' ? 'pl-notice' : surface === 'dashboard' ? 'cd-muted' : 'auth-sub';
  const localDevelopment = status.passkeys.site?.localDevelopment === true;
  const providerCopy = localDevelopment
    ? 'Local passkey registration is not enabled in GOKEYA. Email/password and Google sign-in remain available.'
    : status.passkeys.hostedEnabled === false
    ? 'Passkeys are disabled in this site’s sign-in service.'
    : status.passkeys.hostedEnabled === true
      ? 'The sign-in service supports passkeys, but this site’s security rollout is not ready.'
      : 'Passkey setup for this site has not been verified.';
  return `<aside class="${className} auth-security-notice" data-auth-security-notice role="note">
    <div>
      <strong>${localDevelopment ? 'Passkeys are unavailable in local development' : 'Passkey sign-in is not available yet'}</strong>
      <p><span>${providerCopy} Use the existing sign-in options. <a href="/help?topic=passkeys#help-passkeys">Passkey &amp; security guide</a>.</span></p>
      <p><span><strong>New-device email-code verification is not enforced yet.</strong> Authenticator MFA still applies wherever required.</span></p>
    </div>
  </aside>`;
}

/**
 * Mount only into a dedicated empty notice container. By default, no network
 * request is made. probe:true opts into a public /settings GET, not sign-in.
 * destroy() prevents a late read from changing a departed route's UI.
 */
export function mountAuthSecurityNotice(container, { surface = 'customer', probe = false } = {}) {
  if (!container || typeof container.innerHTML !== 'string') throw new TypeError('A dedicated notice container is required.');
  let destroyed = false;
  const render = () => {
    if (!destroyed) container.innerHTML = authSecurityNoticeHtml({ surface });
  };
  const refresh = async () => {
    const status = await refreshAuthSecurityCapabilities();
    render();
    return status;
  };
  render();
  if (probe) void refresh();
  return { refresh, destroy() { destroyed = true; } };
}
