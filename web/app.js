import { writeCatalogFilters } from './catalog-query.js';
import { createDiscovery } from './product-discovery.js';
import { cartUnitPrice } from './cart-validation.js';
import { ratingMarkup } from './product-rating.js';
import { renderCustomerDashboard } from './customer-dashboard.js';
import { mountCategoriesPage } from './categories-page.js';
import { createWishlistPage } from './wishlist-page.js';
import { renderAdminDashboard } from './admin-dashboard.js';
import { renderPortalLogin } from './portal-login.js';
import { mountMarketCarousel } from './market-carousel.js';
import { renderProductReview } from './product-review.js';
import { renderProductReviews, mountProductRatings } from './product-reviews.js';
import { mountTrustSection } from './trust-section.js';
import { renderPaymentStatus } from './payment-status.js';
import { renderReceipt } from './receipt.js';
import { renderCourierPortal } from './courier-portal.js';
import { renderCourierTracking } from './courier-tracking.js';
import { renderCourierReview } from './courier-review.js';
import { COURIER_PATHS, isMerchantWorkspacePath, portalSurfaceForLocation } from './portal-paths.js';
import { merchantJoinMarkup, customerJoinMarkup, joinLinksMarkup } from './portal-pages.js';
import { mountJoinShares } from './portal-share.js';
import { authSecurityNoticeHtml } from './auth-security.js';
import { helpPageMarkup } from './help-page.js';
import {
  createCheckoutAttemptId,
  createPayment,
  errorCodeToUiState,
  fetchFinancialRules,
  fetchPaymentOptions,
  isAllowedPaymentLink,
  loadTurnstile,
  normaliseReference,
  rememberPaymentLink,
} from './payments.js';
import {
  configureAuth, getSession, getUser, isSignedIn, onAuthStateChange,
  signUp, signInWithPassword, signInWithGoogle, signOut,
  resetPasswordForEmail, updateUser, changePassword, checkUsername, getProfile,
  updateProfile, resendConfirmation, createSupportTicket, uploadAvatar,
} from './auth.js';

const state = {
  config: null,
  catalog: [],
  store: null,
  cart: readCart(),
  productsById: new Map(),
  lenis: null,
  gsap: null,
  scrollTrigger: null,
  motionInitialized: false,
  profile: null,
  dashboardController: null,
  adminController: null,
  ratingsController: null,
  discovery: null,
  categoriesController: null,
  wishlistController: null,
  wishlistIds: null,
  paymentController: null,
  receiptController: null,
  courierController: null,
  portalShareController: null,
};

const $ = (selector, root = document) => root.querySelector(selector);
const money = (kobo) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 2,
}).format((Number(kobo) || 0) / 100);
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const assetUrl = (value) => {
  if (!value || typeof value !== 'string') return '';
  try {
    const url = new URL(value, location.origin);
    // Permit same-origin relative assets over http/https (local/staging) and
    // trusted remote https images; never allow javascript:, data: or other schemes.
    if (url.protocol === 'https:') return url.href;
    if (url.protocol === 'http:' && url.origin === location.origin) return url.href;
    return '';
  } catch { return ''; }
};

/** The words for the payment methods a provider offers. */
const PAYMENT_METHOD_LABELS = {
  card: 'Card',
  bank_account: 'Bank account',
  bank_transfer: 'Bank transfer',
  ussd: 'USSD',
  pos: 'In-store POS',
  visa_qr: 'Visa QR',
};
const paymentMethodLabel = (method) => PAYMENT_METHOD_LABELS[String(method || '')] || String(method || '');

/* -------------------- Post-login return intent -------------------- */
const CHECKOUT_PATH = '/checkout';
const CHECKOUT_INTENT_KEY = 'paxi-checkout-intent';

/** Only allow same-site absolute paths as a `?next=` destination. */
function safeDestination(value) {
  const raw = String(value || '').trim();
  const looksSafe = (text) => text.startsWith('/') && !text.startsWith('//') && !text.startsWith('/\\') && !/[\r\n]/.test(text);
  if (!looksSafe(raw)) return '';
  let decoded = raw;
  try { decoded = decodeURIComponent(raw); } catch (_) {}
  if (!looksSafe(decoded)) return '';
  const path = decoded.split('?')[0].split('#')[0];
  // Never bounce between auth screens.
  if (['/login', '/register', '/forgot-password', '/reset-password'].includes(path)) return '';
  return decoded;
}
function rememberCheckoutIntent(path = CHECKOUT_PATH) {
  try { sessionStorage.setItem(CHECKOUT_INTENT_KEY, safeDestination(path) || CHECKOUT_PATH); } catch (_) {}
}
function readCheckoutIntent() {
  try { return safeDestination(sessionStorage.getItem(CHECKOUT_INTENT_KEY)); } catch { return ''; }
}
function consumeCheckoutIntent() {
  const value = readCheckoutIntent();
  try { sessionStorage.removeItem(CHECKOUT_INTENT_KEY); } catch (_) {}
  return value;
}
/** Swap the current history entry for the sign-in screen with a return path. */
function redirectToSignIn(nextPath, message = '') {
  history.replaceState(null, '', `/login?next=${encodeURIComponent(nextPath)}`);
  renderLogin(message);
}

function readCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem('paxi-commerce-cart') || 'null');
    if (!parsed || !parsed.merchantId || !parsed.storeSlug || !Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter((item) => item && typeof item.productId === 'string' && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 20);
    return items.length ? { merchantId: parsed.merchantId, storeSlug: parsed.storeSlug, items } : null;
  } catch { return null; }
}
function saveCart() {
  if (state.cart) localStorage.setItem('paxi-commerce-cart', JSON.stringify(state.cart));
  else localStorage.removeItem('paxi-commerce-cart');
  updateCartCount();
}
function updateCartCount() {
  const count = (state.cart?.items || []).reduce((sum, item) => sum + item.quantity, 0);
  document.querySelectorAll('#cart-count, #mobile-cart-count, #mobile-cart-count-customer')
    .forEach((element) => { element.textContent = String(count); });
}
function toast(message, type = '') {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast show ${type}`;
  window.clearTimeout(toast.timeout);
  toast.timeout = window.setTimeout(() => el.classList.remove('show'), 2800);
}

/* -------------------- Shared auth helpers -------------------- */
const ADMIN_NOTICE_KEY = 'paxi-admin-notice';

/** Read a Supabase JWT payload without trusting any claim as authorization. */
function decodeAccessToken(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}

/** Front-door check only. Backend RPC/RLS remain authoritative. */
async function verifyAdminAccess(session) {
  if (!session?.access_token) return { ok: false, reason: 'Your session has expired. Please sign in again.' };

  const claims = decodeAccessToken(session.access_token);
  const userId = String(claims?.sub || session.user?.id || '');
  const hasMfa = claims?.aal === 'aal2';

  // Staff membership (read-only, self-scoped by RLS) is read only to explain
  // WHY access was refused. It never grants access.
  let staffMember = false;
  if (userId) {
    try {
      const response = await fetch(`${state.config.supabaseUrl}/rest/v1/staff_roles?user_id=eq.${encodeURIComponent(userId)}&select=role`, {
        headers: {
          apikey: state.config.supabaseAnonKey,
          Authorization: `Bearer ${session.access_token}`,
          Accept: 'application/json',
        },
      });
      if (response.ok) {
        const roles = await response.json().catch(() => []);
        staffMember = Array.isArray(roles) && roles.length > 0;
      }
    } catch (_) { /* keep the authoritative path working without this hint */ }
  }

  let allowed = false;
  try {
    const response = await fetch(`${state.config.supabaseUrl}/rest/v1/rpc/is_staff`, {
      method: 'POST',
      headers: {
        apikey: state.config.supabaseAnonKey,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ required_role: null }),
    });
    if (!response.ok) return { ok: false, reason: 'We could not verify your staff access. Please sign in again.' };
    const value = await response.json().catch(() => null);
    allowed = value === true || (typeof value === 'string' && value.toLowerCase() === 'true');
  } catch (_) {
    return { ok: false, reason: 'Could not reach GOKEYA to verify staff access. Please try again.' };
  }

  // Admin sessions must have completed MFA (Supabase assurance level AAL2).
  // Backend RPC/RLS stay authoritative for every staff operation.
  if (!allowed) {
    if (staffMember && !hasMfa) {
      return { ok: false, staff: true, reason: 'Admin access requires multi-factor authentication. Complete MFA and sign in again.' };
    }
    return { ok: false, staff: staffMember, reason: 'This account is not authorized for administration.' };
  }
  if (!hasMfa) {
    return { ok: false, staff: true, reason: 'Admin access requires multi-factor authentication. Sign in again and complete MFA.' };
  }
  return { ok: true, staff: true };
}

/** Only accept an http(s) portal base URL; never append credentials or tokens. */
function safePortalUrl(value) {
  try {
    if (!String(value || '').trim()) return '';
    const url = new URL(String(value).trim(), location.origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (url.username || url.password || url.search || url.hash) return '';
    return url.href.replace(/\/+$/, '');
  } catch { return ''; }
}

/* -------------------- Authentication UI -------------------- */
const ACCOUNT_ROUTES = ['/account', '/forgot-password', '/reset-password', '/username-setup'];

/** Keep the static mobile menu's auth links in step with the header. */
const DRAWER_LINKS_GUEST = [
  ['/discover', 'Discover'],
  ['/categories', 'Categories'],
  ['/order-track', 'Track order'],
  ['/help', 'Help & guides'],
  ['/support', 'Customer support'],
];

const DRAWER_LINKS_CUSTOMER = [
  ['/discover', 'Discover'],
  ['/categories', 'Categories'],
  ['/wishlist', 'Wishlist'],
  ['/account?section=orders', 'My orders'],
  ['/order-track', 'Track order'],
  ['/help', 'Help & guides'],
  ['/support', 'Customer support'],
];

function syncMobileMenuAuth(user) {
  const nav = $('#mobile-menu nav');
  if (!nav) return;
  const links = user ? DRAWER_LINKS_CUSTOMER : DRAWER_LINKS_GUEST;
  const authLinks = user
    ? '<a href="/account">Account</a><a href="#" data-mobile-auth="signout">Sign out</a>'
    : '<a href="/login" data-mobile-auth="signin">Sign in</a><a href="/register" data-mobile-auth="register">Create account</a>';
  nav.innerHTML = `${links.map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}${authLinks}`;

  const signOutLink = nav.querySelector('[data-mobile-auth="signout"]');
  if (signOutLink) {
    signOutLink.setAttribute('role', 'button');
    signOutLink.onclick = async (event) => {
      event.preventDefault();
      const menu = $('#mobile-menu');
      if (menu) menu.hidden = true;
      $('#mobile-menu-open')?.setAttribute('aria-expanded', 'false');
      try { await signOut(); } catch (_) { /* clear the local session anyway */ }
      state.profile = null;
      state.wishlistIds = null;
      toast('Signed out.', 'success');
      navigate('/');
    };
  }
}

/**
 * Switch the page shell between the public marketing site and the customer
 * shopping application. A signed-in customer gets the shopping header, the
 * mobile shopping tab bar and no large public footer.
 */
function applyCustomerShell(user) {
  const signedIn = Boolean(user);
  document.body.classList.toggle('customer-app', signedIn);
  const brand = document.querySelector('.site-header .brand');
  if (brand) {
    brand.setAttribute('href', signedIn ? '/discover' : '/');
    brand.setAttribute('aria-label', `GOKEYA — Marketplace by GOKE, ${signedIn ? 'Discover' : 'home'}`);
  }
  const footer = document.querySelector('footer.site-footer');
  if (footer) footer.hidden = signedIn;
}

/**
 * Staff and merchant workspaces are separate experiences. While one of them
 * is open the customer shopping chrome (header, search, bag, mobile tab bar
 * and the marketing footer) is hidden so a staff member never shops by
 * accident and a shopper never wanders into the control centre.
 */
function applyPortalShell(active) {
  document.body.classList.toggle('portal-mode', Boolean(active));
  const surface = portalSurfaceForLocation(location);
  if (active && surface) document.documentElement.dataset.portalSurface = surface;
  else if (!active) delete document.documentElement.dataset.portalSurface;
  if (active) {
    const menu = $('#mobile-menu');
    if (menu) menu.hidden = true;
    $('#mobile-menu-open')?.setAttribute('aria-expanded', 'false');
    const consent = document.querySelector('.consent-banner');
    if (consent) consent.hidden = true;
  }
}

function renderAuthHeader() {
  const user = getUser();
  applyCustomerShell(user);
  syncMobileMenuAuth(user);
  const actions = $('.header-actions');
  if (!actions) return;
  const menuButton = `<button class="mobile-menu-btn" id="mobile-menu-open" type="button" aria-label="Open menu" aria-expanded="false">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
  </button>`;
  const cartButton = `<button class="cart-button" id="open-cart" type="button" aria-label="Open shopping cart">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
    <span class="cart-label">Bag</span> <span id="cart-count">0</span>
  </button>`;
  if (user) {
    const name = (state.profile?.display_name || state.profile?.full_name || user.email || 'Account').split(' ')[0];
    actions.innerHTML = `
      ${menuButton}
      <a class="header-link desktop-only" href="/account">${escapeHtml(name)}</a>
      ${cartButton}`;
  } else {
    actions.innerHTML = `
      ${menuButton}
      <a class="header-link desktop-only" href="/help">Help</a>
      <a class="header-link desktop-only" href="/login">Sign in</a>
      <a class="button button-primary header-cta desktop-only" href="/register">Create account</a>
      ${cartButton}`;
  }
  // Direct listener (in addition to delegated handler) so the menu always opens
  // even if the header is re-rendered after auth changes.
  const menuBtn = actions.querySelector('#mobile-menu-open');
  menuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = $('#mobile-menu');
    if (!menu) return;
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  updateCartCount();
}

function authShell(title, subtitle, content, footer = '') {
  return `<div class="auth-wrap"><div class="auth-card">
    <div class="auth-brand"><img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA — Marketplace by GOKE"></div>
    <h1>${escapeHtml(title)}</h1>
    <p class="auth-sub">${escapeHtml(subtitle)}</p>
    ${content}
    ${footer ? `<div class="auth-footer">${footer}</div>` : ''}
  </div></div>`;
}

function passwordField(id, label = 'Password') {
  return `<div class="field"><label for="${id}">${label}</label>
    <div class="password-wrap"><input id="${id}" type="password" autocomplete="new-password" required placeholder="At least 6 characters">
    <button type="button" class="pw-toggle" data-toggle="${id}" aria-label="Show password">Show</button></div></div>`;
}

function bindPasswordToggles(root = document) {
  root.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.toggle);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });
}

function renderLogin(message = '') {
  const urlNext = safeDestination(new URL(location.href).searchParams.get('next'));
  const surface = portalSurfaceForLocation(location);
  if (urlNext) rememberCheckoutIntent(urlNext);
  const returningToCheckout = urlNext === CHECKOUT_PATH || readCheckoutIntent() === CHECKOUT_PATH;
  setPage(authShell('Welcome back', returningToCheckout
    ? 'Sign in to continue to checkout — your bag has been saved.'
    : surface === 'courier' ? 'Sign in to continue to your deliveries.'
    : surface === 'merchant' ? 'Sign in to continue to your merchant account.'
    : 'Sign in to your GOKEYA account to continue.',
    `${authSecurityNoticeHtml({ surface: 'customer' })}<form id="login-form" class="auth-form">
      ${message ? `<p class="form-error" role="alert">${escapeHtml(message)}</p>` : ''}
      <div class="field"><label for="login-email">Email address</label><input id="login-email" type="email" autocomplete="email" required placeholder="you@example.com"></div>
      ${passwordField('login-password')}
      <div class="auth-row"><label class="checkbox-label"><input type="checkbox" id="remember"> Keep me signed in</label><a class="text-link" href="/forgot-password${urlNext ? `?next=${encodeURIComponent(urlNext)}` : ''}">Forgot password?</a></div>
      <button class="button button-primary btn-full" type="submit" id="login-submit">Sign in</button>
      <div class="auth-divider"><span>or</span></div>
      <button class="button button-light btn-full google-btn" type="button" id="google-login">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51Z"/></svg>
        Continue with Google
      </button>
    </form>`,
    `New to GOKEYA? <a class="text-link" href="/register${urlNext ? `?next=${encodeURIComponent(urlNext)}` : ''}">Create an account</a>`), { title: 'Sign in' });

  bindPasswordToggles();
  $('#login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#login-submit');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      await signInWithPassword({ email: $('#login-email').value, password: $('#login-password').value });
      await loadProfile();
      toast('Signed in successfully.', 'success');
      // Honour ?next= first, then a saved checkout intent, then the normal
      // post-login destination. The cart itself lives in localStorage and is
      // never touched by sign-in.
      const savedIntent = consumeCheckoutIntent();
      const requested = urlNext || savedIntent;
      // The default destination is the customer's own dashboard. The
      // post-login information architecture is an owner decision that has not
      // been made yet, so the established destination is kept: a shopper
      // arrives on their own account (overview, orders, wishlist, addresses
      // and settings) and can move into Discover from the header.
      // A failed profile read is not proof the customer lacks a username.
      const next = requested || (state.profile && !state.profile.username ? '/username-setup' : '/account');
      navigate(next);
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Sign in';
      renderLogin(err.message);
    }
  });
  $('#google-login')?.addEventListener('click', () => signInWithGoogle());
}

function renderRegister() {
  const returnTo = safeDestination(new URL(location.href).searchParams.get('next')) || readCheckoutIntent();
  const surface = portalSurfaceForLocation(location);
  if (returnTo) rememberCheckoutIntent(returnTo);
  setPage(authShell('Create your account', returnTo === CHECKOUT_PATH
    ? 'Create an account to continue to checkout — your bag has been saved.'
    : surface === 'courier' ? 'Create your GOKEYA account to start your delivery application. Approval is required.'
    : surface === 'merchant' ? 'Create your GOKEYA account. Opening a store requires separate onboarding and approval.'
    : 'Join GOKEYA — discover independent stores and shop with confidence.',
    `<form id="register-form" class="auth-form">
      <p id="register-error" class="form-error"></p>
      <div class="field"><label for="reg-name">Full name</label><input id="reg-name" required autocomplete="name" placeholder="Ada Okafor"></div>
      <div class="field"><label for="reg-username">Username</label><input id="reg-username" required autocomplete="username" placeholder="ada_shop" minlength="3" maxlength="24">
        <small id="username-status" class="field-hint">3–24 lowercase letters, numbers or underscores.</small></div>
      <div class="field"><label for="reg-phone">Phone number (optional)</label><input id="reg-phone" type="tel" autocomplete="tel" placeholder="+234 800 000 0000"></div>
      <div class="field"><label for="reg-email">Email address</label><input id="reg-email" type="email" required autocomplete="email" placeholder="you@example.com"></div>
      ${passwordField('reg-password')}
      ${passwordField('reg-confirm', 'Confirm password')}
      <label class="checkbox-label"><input type="checkbox" id="reg-terms"> I agree to the platform terms and privacy notice</label>
      <button class="button button-primary btn-full" type="submit" id="register-submit">Create account</button>
      <div class="auth-divider"><span>or</span></div>
      <button class="button button-light btn-full google-btn" type="button" id="google-register">
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.51 6.16-4.51Z"/></svg>
        Continue with Google
      </button>
    </form>`,
    `Already have an account? <a class="text-link" href="/login${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ''}">Sign in</a>`), { title: 'Create account' });

  bindPasswordToggles();

  // Username availability check (debounced)
  let timer;
  $('#reg-username')?.addEventListener('input', (e) => {
    clearTimeout(timer);
    const value = e.target.value.trim().toLowerCase();
    const el = $('#username-status');
    if (!/^[a-z0-9_]{3,24}$/.test(value)) { el.textContent = '3–24 lowercase letters, numbers or underscores.'; el.className = 'field-hint'; return; }
    el.textContent = 'Checking availability…'; el.className = 'field-hint';
    timer = setTimeout(async () => {
      const result = await checkUsername(value);
      if (result.available) { el.textContent = '✓ Available'; el.className = 'field-hint ok'; }
      else { el.textContent = result.reason || 'Unavailable'; el.className = 'field-hint err'; if (result.suggestion) el.textContent += ` Try ${result.suggestion}`; }
    }, 350);
  });

  $('#register-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#register-error');
    errEl.textContent = '';
    const password = $('#reg-password').value;
    const confirm = $('#reg-confirm').value;
    const username = $('#reg-username').value.trim().toLowerCase();
    if (password !== confirm) { errEl.textContent = 'Passwords do not match.'; return; }
    if (password.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; return; }
    if (!/^[a-z0-9_]{3,24}$/.test(username)) { errEl.textContent = 'Choose a username using 3–24 letters, numbers or underscores.'; return; }
    if (!$('#reg-terms').checked) { errEl.textContent = 'Please acknowledge the platform terms and privacy notice.'; return; }
    const availability = await checkUsername(username);
    if (!availability.available) { errEl.textContent = availability.reason || 'Username unavailable.'; return; }

    const btn = $('#register-submit');
    btn.disabled = true; btn.textContent = 'Creating account…';
    try {
      await signUp({
        email: $('#reg-email').value,
        password,
        fullName: $('#reg-name').value,
        username,
        phone: $('#reg-phone').value,
      });
      setPage(authShell('Check your inbox', 'We sent a verification link to your email address.',
        `<div class="auth-success"><div class="success-mark">✓</div><p>Open the email from GOKEYA and confirm your address to finish setting up your account.</p>
        <button class="button button-light btn-full" id="resend-verify" type="button">Resend verification email</button>
        <a class="button button-primary btn-full" href="/login${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ''}">Go to sign in</a></div>`,
        `Wrong email? <a class="text-link" href="/register">Start again</a>`), { title: 'Verify your email' });
      $('#resend-verify')?.addEventListener('click', async () => {
        try { await resendConfirmation($('#reg-email')?.value || localStorage.getItem('paxi-last-email') || ''); toast('Verification email sent.', 'success'); }
        catch (e) { toast(e.message, 'error'); }
      });
    } catch (err) {
      errEl.textContent = err.message;
      btn.disabled = false; btn.textContent = 'Create account';
    }
  });
  $('#google-register')?.addEventListener('click', () => signInWithGoogle());
}

function renderForgotPassword() {
  const next = safeDestination(new URL(location.href).searchParams.get('next'));
  const loginHref = `/login${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  setPage(authShell('Reset your password', 'Enter your email and we will send a secure reset link.',
    `<form id="forgot-form" class="auth-form">
      <p id="forgot-error" class="form-error"></p>
      <div class="field"><label for="forgot-email">Email address</label><input id="forgot-email" type="email" required autocomplete="email" placeholder="you@example.com"></div>
      <button class="button button-primary btn-full" type="submit">Send reset link</button>
    </form>`, `Remembered it? <a class="text-link" href="${loginHref}">Sign in</a>`), { title: 'Forgot password' });
  $('#forgot-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await resetPasswordForEmail($('#forgot-email').value);
      setPage(authShell('Check your inbox', 'If an account exists, a password reset link is on its way.',
        `<div class="auth-success"><div class="success-mark">✓</div><a class="button button-primary btn-full" href="${loginHref}">Back to sign in</a></div>`), { title: 'Reset link sent' });
    } catch (err) { $('#forgot-error').textContent = err.message; }
  });
}

function renderResetPassword() {
  setPage(authShell('Choose a new password', 'Enter your new password below.',
    `<form id="reset-form" class="auth-form">
      <p id="reset-error" class="form-error"></p>
      ${passwordField('new-password', 'New password')}
      ${passwordField('confirm-password', 'Confirm new password')}
      <button class="button button-primary btn-full" type="submit">Update password</button>
    </form>`, `<a class="text-link" href="/login">Back to sign in</a>`), { title: 'Reset password' });
  bindPasswordToggles();
  $('#reset-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = $('#new-password').value;
    if (p !== $('#confirm-password').value) { $('#reset-error').textContent = 'Passwords do not match.'; return; }
    try {
      await changePassword(p);
      toast('Password updated.', 'success');
      navigate('/account');
    } catch (err) { $('#reset-error').textContent = err.message; }
  });
}

async function loadProfile() {
  if (!isSignedIn()) { state.profile = null; return null; }
  try {
    state.profile = await getProfile() || await requestEnsureProfile();
  } catch { state.profile = null; }
  return state.profile;
}

async function requestEnsureProfile() {
  const user = getUser();
  const res = await fetch(`${state.config.supabaseUrl}/rest/v1/rpc/ensure_customer_profile`, {
    method: 'POST',
    headers: {
      apikey: state.config.supabaseAnonKey,
      Authorization: `Bearer ${getSession().access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_full_name: user?.user_metadata?.full_name || '',
      p_phone: user?.user_metadata?.phone_number || '',
      p_username: user?.user_metadata?.username || '',
      p_avatar_url: user?.user_metadata?.avatar_url || '',
    }),
  });
  return res.ok ? res.json() : null;
}

function renderUsernameSetup() {
  const suggestion = (getUser()?.email || 'paxi_customer').split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase().slice(0, 24) || 'paxi_customer';
  setPage(authShell('Pick your username', 'This is how other shoppers will recognise you on GOKEYA.',
    `<form id="username-form" class="auth-form">
      <p id="username-error" class="form-error"></p>
      <div class="field"><label for="setup-username">Username</label><input id="setup-username" required value="${escapeHtml(suggestion)}" minlength="3" maxlength="24">
      <small id="setup-status" class="field-hint">3–24 lowercase letters, numbers or underscores.</small></div>
      <button class="button button-primary btn-full" type="submit">Save username</button>
    </form>`), { title: 'Set up username' });
  $('#username-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = $('#setup-username').value.trim().toLowerCase();
    const availability = await checkUsername(value);
    if (!availability.available) {
      if (availability.suggestion) { $('#setup-username').value = availability.suggestion; $('#username-error').textContent = `Taken — we suggested ${availability.suggestion}. Save to continue.`; }
      else $('#username-error').textContent = availability.reason || 'Unavailable.';
      return;
    }
    try {
      const res = await fetch(`${state.config.supabaseUrl}/rest/v1/rpc/claim_username`, {
        method: 'POST',
        headers: { apikey: state.config.supabaseAnonKey, Authorization: `Bearer ${getSession().access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_username: value }),
      });
      if (!res.ok) throw new Error('Could not save username. Please try again.');
      state.profile = await loadProfile();
      toast('Username saved.', 'success');
      navigate('/account');
    } catch (err) { $('#username-error').textContent = err.message; }
  });
}

async function openPortalLogin(portal) {
  document.title = `${portal === 'admin' ? 'Admin' : 'Merchant'} sign in | GOKEYA`;
  let notice = '';
  if (portal === 'admin') {
    try { notice = sessionStorage.getItem(ADMIN_NOTICE_KEY) || ''; sessionStorage.removeItem(ADMIN_NOTICE_KEY); } catch (_) {}
  }
  const root = $('#app');
  root.innerHTML = `<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>`;
  await renderPortalLogin(root, portal, {
    supabaseUrl: state.config.supabaseUrl,
    anonKey: state.config.supabaseAnonKey,
    navigate,
    toast,
    escapeHtml,
    money,
    getSession,
    getUser,
    signOut,
    notice,
  });
}

async function openAdminDashboard() {
  document.title = 'Admin control centre | GOKEYA';
  applyPortalShell(true);
  if (state.adminController) { try { state.adminController.destroy(); } catch (_) {} state.adminController = null; }
  const session = getSession();
  if (!isSignedIn() || !session?.access_token) { navigate('/admin/login'); return; }

  // Front-door guard: verify staff membership with the backend RPC and require
  // an MFA (AAL2) session before the control centre is rendered. Backend
  // RPC/RLS remain authoritative for every staff operation.
  const verdict = await verifyAdminAccess(session);
  if (!verdict.ok) {
    // A staff session is cleared so the next sign-in can complete MFA. An
    // ordinary customer who follows an administration link keeps their own
    // session and their bag: opening a staff address must never sign a
    // shopper out.
    if (verdict.staff) {
      try { await signOut(); }
      catch (_) { try { localStorage.removeItem('paxi-auth-session'); } catch (__) {} }
      state.profile = null;
    }
    try { sessionStorage.setItem(ADMIN_NOTICE_KEY, verdict.reason); } catch (_) {}
    toast(verdict.reason, 'error');
    navigate('/admin/login');
    return;
  }

  const root = $('#app');
  root.innerHTML = '<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>';
  state.adminController = await renderAdminDashboard(root, {
    supabaseUrl: state.config.supabaseUrl,
    anonKey: state.config.supabaseAnonKey,
    navigate,
    toast,
    money,
    escapeHtml,
    getUser,
    getSession,
  });
}

/**
 * Opens a staff-only address that is not the control centre itself.
 *
 * The staff pages use the staff portal shell, and access is decided by the
 * backend exactly as it is for the control centre: a staff role and a
 * completed MFA. A shopper who follows a staff link keeps their own session
 * and their bag — only a staff session is cleared, so multi-factor enrolment
 * can still be completed.
 *
 * @param {string} title  the workspace name shown in the page title
 * @returns {Promise<boolean>} true when the page may open
 */
async function openStaffWorkspace(title) {
  applyPortalShell(true);
  document.title = `${title} | GOKEYA admin`;
  const session = getSession();
  if (!isSignedIn() || !session?.access_token) {
    navigate('/admin/login');
    return false;
  }
  const verdict = await verifyAdminAccess(session);
  if (verdict.ok) return true;
  if (verdict.staff) {
    try { await signOut(); }
    catch (_) { try { localStorage.removeItem('paxi-auth-session'); } catch (__) {} }
    state.profile = null;
  }
  try { sessionStorage.setItem(ADMIN_NOTICE_KEY, verdict.reason); } catch (_) {}
  toast(verdict.reason, 'error');
  navigate('/admin/login');
  return false;
}

/** Merchant workspace handoff. Authorization is re-checked against the backend;
 *  the frontend never trusts a role claim. */
async function openMerchantDashboard() {
  document.title = 'Merchant dashboard | GOKEYA';
  applyPortalShell(true);
  const session = getSession();
  if (!session?.user) { navigate('/merchant/login'); return; }
  const root = $('#app');
  root.innerHTML = '<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>';
  try {
    const response = await fetch(
      `${state.config.supabaseUrl}/rest/v1/merchants?owner_user_id=eq.${encodeURIComponent(session.user.id)}&select=merchant_id,display_name,business_name,verification_status`,
      { headers: { apikey: state.config.supabaseAnonKey, Authorization: `Bearer ${session.access_token}` } },
    );
    if (!response.ok) throw new Error('Could not verify your merchant account.');
    const merchants = await response.json();
    const merchant = Array.isArray(merchants) ? merchants[0] : null;
    if (!merchant) {
      root.innerHTML = `<div class="page-wrap"><div class="empty-state"><strong>No merchant account found.</strong><p>A GOKEYA account does not automatically create a store. Contact the team to arrange business onboarding and verification.</p><a class="button button-dark" href="/join/merchant">Merchant joining information</a></div></div>`;
      return;
    }
    if (merchant.verification_status !== 'approved') {
      const status = escapeHtml(merchant.verification_status || 'pending');
      root.innerHTML = `<div class="page-wrap"><div class="empty-state"><strong>Verification in progress.</strong><p>Your merchant account status is <b>${status}</b>. Merchant operations unlock after GOKEYA approves your business verification. Questions? <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a></p><a class="button button-dark" href="/account">Back to my account</a></div></div>`;
      return;
    }
    // Sign-in for merchants always happens here on the main site. This page
    // only verifies the existing session + ownership and hands off to the
    // dedicated workspace; no token is placed in a URL or read from another origin.
    const target = safePortalUrl(state.config.merchantDashboardUrl);
    const storeName = escapeHtml(merchant.display_name || merchant.business_name || 'Your store');
    root.innerHTML = `<div class="page-wrap"><div class="page-head"><span class="eyebrow">MERCHANT DASHBOARD</span><h1>Welcome back, ${storeName}.</h1><p>Your store is verified and ready to manage.</p></div>
      <div class="form-card">
        <p>Manage your products, stock, orders, deliveries and sales in the GOKEYA Merchant dashboard. Sign in there whenever you need to manage your store.</p>
        ${target ? `<a class="button button-primary full-width" href="${escapeHtml(`${target}/dashboard`)}">Open Merchant dashboard →</a>` : '<div class="empty-state"><strong>The Merchant dashboard link has not been set up.</strong><p>Contact the site administrator for help.</p></div>'}
        <p class="store-terms"><a href="/merchant/products/review">Review product approvals</a> · <a href="/account">Customer account</a></p>
      </div></div>`;
  } catch (error) {
    root.innerHTML = `<div class="page-wrap"><div class="empty-state"><strong>Could not load your merchant dashboard.</strong><p>${escapeHtml(error.message)}</p><a class="button button-dark" href="/merchant/login">Back to merchant sign in</a></div></div>`;
  }
}

async function openCustomerDashboard() {
  document.title = 'My account | GOKEYA';
  if (state.dashboardController) {
    try { state.dashboardController.destroy(); } catch (_) {}
    state.dashboardController = null;
  }
  const root = $('#app');
  root.innerHTML = '<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>';
  if (!state.profile) await loadProfile();
  state.dashboardController = await renderCustomerDashboard(root, {
    supabaseUrl: state.config.supabaseUrl,
    anonKey: state.config.supabaseAnonKey,
    navigate,
    toast,
    money,
    escapeHtml,
    getUser,
    getSession,
    getProfile: async () => { await loadProfile(); return state.profile; },
    updateUser,
    checkUsername,
    // The dashboard decides where to go after a sign-out: a normal sign-out
    // lands on the homepage, a closed account lands on its own page.
    signOut: async () => { await signOut(); state.profile = null; state.wishlistIds = null; },
  });
}

async function renderAccount() {
  if (!isSignedIn()) { navigate('/login?next=/account'); return; }
  setPage('<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>', { title: 'My account' });
  if (!state.profile) await loadProfile();
  const user = getUser();
  const p = state.profile || {};
  setPage(`<div class="account-wrap"><div class="account-head">
      <div class="avatar">${escapeHtml((p.display_name || p.full_name || user.email || 'P')[0].toUpperCase())}</div>
      <div><h1>${escapeHtml(p.display_name || p.full_name || 'My account')}</h1><p>@${escapeHtml(p.username || 'set-username')} · ${escapeHtml(user.email || '')}</p></div>
    </div>
    <div class="account-grid">
      <section class="account-card"><h2>Profile details</h2>
        <form id="profile-form">
          <div class="field"><label>Full name</label><input id="profile-name" value="${escapeHtml(p.full_name || '')}"></div>
          <div class="field"><label>Display name</label><input id="profile-display" value="${escapeHtml(p.display_name || '')}"></div>
          <div class="field"><label>Phone</label><input id="profile-phone" value="${escapeHtml(p.phone_number || '')}"></div>
          <button class="button button-primary" type="submit">Save profile</button>
        </form>
      </section>
      <section class="account-card"><h2>Security</h2>
        <a class="button button-light btn-full" href="/forgot-password">Change / reset password</a>
        <form id="avatar-form" style="margin-top:14px"><div class="field"><label>Profile image</label><input type="file" id="avatar-input" accept="image/*"></div><button class="button button-light btn-full" type="submit">Upload image</button></form>
        <button class="button button-light btn-full" id="account-signout" style="margin-top:14px">Sign out</button>
      </section>
      <section class="account-card"><h2>Shopping</h2>
        <a class="button button-light btn-full" href="/order-track">Track an order</a>
        <a class="button button-light btn-full" href="/support" style="margin-top:10px">Contact support</a>
      </section>
      <section class="account-card"><h2>Account</h2>
        <p class="account-meta">Member since ${p.created_at ? new Date(p.created_at).toLocaleDateString('en-NG') : '—'}</p>
        <p class="account-meta">Status: ${escapeHtml(p.account_status || 'active')}</p>
        <p class="account-meta">Email verified: ${user.email_confirmed_at ? 'Yes' : 'Pending'}</p>
      </section>
    </div></div>`, { title: 'My account' });

  $('#profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await updateProfile({ full_name: $('#profile-name').value.trim(), display_name: $('#profile-display').value.trim(), phone_number: $('#profile-phone').value.trim() });
      state.profile = await loadProfile();
      toast('Profile saved.', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#avatar-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('#avatar-input').files?.[0];
    if (!file) { toast('Choose an image first.', 'error'); return; }
    try { await uploadAvatar(file); toast('Profile image uploaded.', 'success'); }
    catch (err) { toast(err.message, 'error'); }
  });
  $('#account-signout')?.addEventListener('click', async () => { await signOut(); state.profile = null; toast('Signed out.', 'success'); navigate('/'); });
}

function renderSupport() {
  setPage(`<div class="support-wrap"><div class="support-hero">
      <span class="eyebrow">WE ARE HERE TO HELP</span>
      <h1>GOKEYA customer care</h1>
      <p>Contact our team about an order, payment or your account.</p>
      <a class="button button-primary" href="mailto:paxisupport@gmail.com?subject=GOKEYA%20support%20request">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
        paxisupport@gmail.com
      </a>
    </div>
    <div class="support-grid">
      <section class="support-card"><h2>Send a secure message</h2>
        <form id="support-form">
          <p id="support-error" class="form-error"></p>
          <div class="field"><label for="support-name">Your name</label><input id="support-name" required value="${escapeHtml(state.profile?.full_name || getUser()?.user_metadata?.full_name || '')}"></div>
          <div class="field"><label for="support-email">Email address</label><input id="support-email" type="email" required value="${escapeHtml(getUser()?.email || '')}"></div>
          <div class="field"><label for="support-category">Category</label><select id="support-category"><option value="order">Order help</option><option value="payment">Payment or checkout</option><option value="refund">Refund</option><option value="account">Account and login</option><option value="merchant">Merchant question</option><option value="technical">Technical problem</option><option value="general">General</option></select></div>
          <div class="field"><label for="support-reference">Order reference (optional)</label><input id="support-reference" placeholder="PAXI-..."></div>
          <div class="field"><label for="support-subject">Subject</label><input id="support-subject" required></div>
          <div class="field"><label for="support-message">How can we help?</label><textarea id="support-message" rows="5" required></textarea></div>
          <button class="button button-primary btn-full" type="submit">Send message</button>
        </form>
      </section>
      <section class="support-card"><h2>Find an answer</h2>
        <p>Step-by-step help now has its own page.</p>
        <nav class="help-shortcuts" aria-label="Support guides">
          <a class="text-link" href="/help?topic=orders#help-orders">Orders &amp; delivery</a>
          <a class="text-link" href="/help?topic=payments#help-payments">Payments &amp; refunds</a>
          <a class="text-link" href="/help?topic=account#help-account">Sign-in &amp; recovery</a>
          <a class="text-link" href="/help">All Help &amp; Guides</a>
        </nav>
        <p>Include your order reference. Never send passwords or sign-in codes.</p>
      </section>
    </div></div>`, { title: 'Customer support' });

  $('#support-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#support-error').textContent = '';
    try {
      await createSupportTicket({
        email: $('#support-email').value,
        name: $('#support-name').value,
        category: $('#support-category').value,
        subject: $('#support-subject').value,
        message: $('#support-message').value,
        orderReference: $('#support-reference').value,
      });
      toast('Your message has been sent to GOKEYA support.', 'success');
      e.target.reset();
    } catch (err) { $('#support-error').textContent = err.message; }
  });
}

/* Motion system initialization */
async function initMotion() {
  if (state.motionInitialized) return;
  
  // Check for reduced motion preference
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReducedMotion) {
    state.motionInitialized = true;
    return;
  }

  try {
    // Load Lenis
    if (!window.Lenis) {
      await loadScript('https://cdn.jsdelivr.net/npm/@studio-freight/lenis@1.0.42/bundled/lenis.min.js');
    }
    
    // Load GSAP
    if (!window.gsap) {
      await loadScript('https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js');
    }
    if (!window.ScrollTrigger) {
      await loadScript('https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/ScrollTrigger.min.js');
    }

    // Initialize Lenis smooth scroll
    state.lenis = new window.Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      direction: 'vertical',
      gestureDirection: 'vertical',
      smooth: true,
      smoothTouch: false,
      touchMultiplier: 2,
    });

    state.lenis.on('scroll', () => {
      if (window.ScrollTrigger) window.ScrollTrigger.update();
    });

    function raf(time) {
      state.lenis.raf(time);
      requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);

    // Initialize GSAP ScrollTrigger
    window.gsap.registerPlugin(window.ScrollTrigger);
    state.gsap = window.gsap;
    state.scrollTrigger = window.ScrollTrigger;

    // Set default GSAP config
    window.gsap.defaults({
      ease: 'power2.out',
      duration: 0.6,
    });

    // Reveal animations for product cards
    initProductReveals();
    
    // Category navigation animations
    initCategoryNav();
    
    // Cart drawer animations (handled by CSS)
    // Page transition animations
    initPageTransitions();

    state.motionInitialized = true;
    console.log('Motion system initialized');
  } catch (error) {
    console.warn('Motion system failed to initialize:', error);
    state.motionInitialized = true; // Don't retry
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

function initProductReveals() {
  if (!state.gsap || !state.scrollTrigger) return;
  
  // Product grid stagger reveal
  const grids = document.querySelectorAll('.product-grid');
  grids.forEach(grid => {
    const cards = grid.querySelectorAll('.product-card');
    if (!cards.length) return;
    
    state.gsap.set(cards, { opacity: 0, y: 30 });
    
    state.scrollTrigger.create({
      trigger: grid,
      start: 'top 85%',
      onEnter: () => {
        state.gsap.to(cards, {
          opacity: 1,
          y: 0,
          duration: 0.5,
          stagger: 0.08,
          ease: 'power2.out',
        });
      },
      once: true,
    });
  });

  // Store page product reveals
  const storeGrid = document.querySelector('.product-grid');
  if (storeGrid && storeGrid.closest('.page-wrap')) {
    const cards = storeGrid.querySelectorAll('.product-card');
    state.gsap.set(cards, { opacity: 0, y: 30 });
    state.scrollTrigger.create({
      trigger: storeGrid,
      start: 'top 85%',
      onEnter: () => {
        state.gsap.to(cards, {
          opacity: 1,
          y: 0,
          duration: 0.5,
          stagger: 0.08,
          ease: 'power2.out',
        });
      },
      once: true,
    });
  }

  // Product detail page image reveal
  const detailImage = document.querySelector('.product-detail-image');
  if (detailImage) {
    state.gsap.from(detailImage, {
      opacity: 0,
      x: 50,
      duration: 0.8,
      ease: 'power2.out',
      scrollTrigger: {
        trigger: detailImage,
        start: 'top 80%',
      },
    });
  }
}

function initCategoryNav() {
  if (!state.gsap || !state.scrollTrigger) return;
  
  const categorySelect = document.querySelector('#category-filter');
  if (categorySelect) {
    // Animate category filter on focus
    categorySelect.addEventListener('focus', () => {
      state.gsap.to(categorySelect, {
        scale: 1.02,
        boxShadow: '0 8px 24px rgba(109,40,217,0.15)',
        duration: 0.2,
      });
    });
    categorySelect.addEventListener('blur', () => {
      state.gsap.to(categorySelect, {
        scale: 1,
        boxShadow: 'none',
        duration: 0.2,
      });
    });
  }
}

function initPageTransitions() {
  if (!state.gsap) return;
  
  // Animate page content on route change
  const appShell = document.querySelector('.app-shell');
  if (appShell) {
    state.gsap.from(appShell, {
      opacity: 0,
      y: 20,
      duration: 0.4,
      ease: 'power2.out',
    });
  }
}

/* Button magnetic effect */
function initButtonMagnetic() {
  if (!state.gsap) return;
  
  document.querySelectorAll('.btn-primary, .btn-secondary, .add-button, .cart-button').forEach(btn => {
    btn.addEventListener('mousemove', (e) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rect = btn.getBoundingClientRect();
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      state.gsap.to(btn, {
        x: x * 0.15,
        y: y * 0.15,
        duration: 0.3,
        ease: 'power2.out',
      });
    });
    
    btn.addEventListener('mouseleave', () => {
      state.gsap.to(btn, {
        x: 0,
        y: 0,
        duration: 0.5,
        ease: 'elastic.out(1, 0.5)',
      });
    });
  });
}

/* Cart item animations */
function animateCartItem(lineEl, type) {
  if (!state.gsap) return;
  
  if (type === 'add') {
    state.gsap.from(lineEl, {
      opacity: 0,
      x: -30,
      duration: 0.4,
      ease: 'power2.out',
    });
  } else if (type === 'remove') {
    state.gsap.to(lineEl, {
      opacity: 0,
      x: 30,
      duration: 0.3,
      ease: 'power2.in',
      onComplete: () => lineEl.remove(),
    });
  } else if (type === 'update') {
    state.gsap.to(lineEl, {
      scale: 1.02,
      duration: 0.1,
      yoyo: true,
      repeat: 1,
      ease: 'power2.out',
    });
  }
}

/* Quantity button feedback */
function initQuantityButtons() {
  if (!state.gsap) return;
  
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-qty]');
    if (!btn) return;
    
    state.gsap.to(btn, {
      scale: 0.85,
      duration: 0.08,
      yoyo: true,
      repeat: 1,
      ease: 'power2.out',
    });
  });
}

/* Search input focus animation */
function initSearchAnimation() {
  if (!state.gsap) return;
  
  const searchInput = document.querySelector('#product-search');
  if (searchInput) {
    searchInput.addEventListener('focus', () => {
      state.gsap.to(searchInput, {
        boxShadow: '0 0 0 3px var(--mint), 0 8px 24px rgba(109,40,217,0.1)',
        duration: 0.2,
      });
    });
    searchInput.addEventListener('blur', () => {
      state.gsap.to(searchInput, {
        boxShadow: 'none',
        duration: 0.2,
      });
    });
  }
}

/* Loading skeleton shimmer is handled by CSS */

/* IntersectionObserver fallback for non-GSAP environments */
function initFallbackReveals() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'none';
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
  
  document.querySelectorAll('.product-card').forEach(card => {
    card.style.opacity = '0';
    card.style.transform = 'translateY(20px)';
    card.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
    observer.observe(card);
  });
}

/* Initialize motion after DOM ready */
let motionInitPromise = null;
async function ensureMotion() {
  if (motionInitPromise) return motionInitPromise;
  motionInitPromise = initMotion();
  return motionInitPromise;
}

/* Header scroll effect */
function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  
  let lastScroll = 0;
  const handleScroll = () => {
    const currentScroll = window.scrollY || state.lenis?.scroll || 0;
    if (currentScroll > 20) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
    lastScroll = currentScroll;
  };
  
  if (state.lenis) {
    state.lenis.on('scroll', handleScroll);
  } else {
    window.addEventListener('scroll', handleScroll, { passive: true });
  }
}

/**
 * Reads the public configuration the application needs to talk to the
 * backend.
 *
 * The request is given a time limit, because a connection that never
 * completes would otherwise leave the shopper looking at a blank page with no
 * explanation. A timeout is reported in the same words as any other network
 * failure, and the page offers a way to try again.
 */
async function loadConfig() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response;
  try {
    response = await fetch('/api/config', {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (error) {
    throw friendlyNetworkFailure(error);
  } finally {
    clearTimeout(timer);
  }
  const config = await response.json().catch(() => ({}));
  if (!response.ok || !config.supabaseUrl || !config.supabaseAnonKey) {
    throw new Error(config.error || 'The store is not configured yet. Please try again later.');
  }
  state.config = config;
}

async function rpc(name, params = {}) {
  // Public catalogue/tracking reads must also time out if response headers
  // arrive but the body never completes; otherwise discovery spins forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response;
  let payload;
  try {
    response = await fetch(`${state.config.supabaseUrl}/rest/v1/rpc/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: {
        apikey: state.config.supabaseAnonKey,
        Authorization: `Bearer ${state.config.supabaseAnonKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    payload = await response.json().catch((error) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
  } catch (error) {
    throw friendlyNetworkFailure(error);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new Error(payload?.message || payload?.hint || 'We could not load that information.');
  return payload;
}

/**
 * PostgREST call made as the signed-in customer. The bearer token is the
 * session access token, so row level security applies to this customer only.
 */
/**
 * Turns a network-level failure into a sentence the shopper can act on.
 *
 * When the request never reaches the server the browser reports it with its
 * own wording ("Failed to fetch"), which is not something a shopper can do
 * anything with. Every caller shows this message instead.
 */
function friendlyNetworkFailure(error) {
  const message = String(error?.message || '').toLowerCase();
  if (error instanceof TypeError
    || error?.name === 'AbortError'
    || message.includes('failed to fetch')
    || message.includes('networkerror')
    || message.includes('load failed')
    || message.includes('network request failed')
    || message.includes('aborted')) {
    return new Error('We could not reach GOKEYA. Check your connection and try again.');
  }
  return error;
}

async function authedRest(path, options = {}) {
  const session = getSession();
  const token = session?.access_token || state.config.supabaseAnonKey;
  let response;
  try {
    response = await fetch(`${state.config.supabaseUrl}/rest/v1/${path}`, {
      method: options.method || 'GET',
      headers: {
        apikey: state.config.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    throw friendlyNetworkFailure(error);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.message || payload?.hint || 'We could not complete that just now.');
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/** RPC call made as the signed-in customer (server-side validation). */
async function authedRpc(name, params = {}) {
  const session = getSession();
  const token = session?.access_token || state.config.supabaseAnonKey;
  let response;
  try {
    response = await fetch(`${state.config.supabaseUrl}/rest/v1/rpc/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: {
        apikey: state.config.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
  } catch (error) {
    throw friendlyNetworkFailure(error);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.message || payload?.hint || 'We could not check that just now.');
  return payload;
}

function marketingConsent() { return localStorage.getItem('paxi-marketing-consent') === 'yes'; }
function trackEvent(name, parameters = {}) {
  if (!marketingConsent()) return;
  const map = { view_content: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', purchase: 'Purchase' };
  if (typeof window.fbq === 'function' && map[name]) window.fbq('track', map[name], parameters);
  if (typeof window.gtag === 'function') {
    const eventMap = { view_content: 'view_item', add_to_cart: 'add_to_cart', begin_checkout: 'begin_checkout', purchase: 'purchase' };
    window.gtag('event', eventMap[name] || name, parameters);
    if (name === 'purchase' && state.config?.googleAdsId && state.config?.googleAdsConversionLabel) {
      window.gtag('event', 'conversion', { send_to: `${state.config.googleAdsId}/${state.config.googleAdsConversionLabel}`, value: parameters.value, currency: 'NGN', transaction_id: parameters.transaction_id });
    }
  }
}
function trackPageView() {
  if (!marketingConsent()) return;
  if (typeof window.fbq === 'function') window.fbq('track', 'PageView');
  if (typeof window.gtag === 'function') window.gtag('event', 'page_view', { page_location: location.href, page_title: document.title });
}
function enableMarketingTags(trackInitialPage = true) {
  if (!state.config || !marketingConsent()) return;
  if (state.config.metaPixelId && !window.fbq) {
    (function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)})(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', state.config.metaPixelId);
  }
  const measurementId = state.config.gaMeasurementId || state.config.googleAdsId;
  if (measurementId && !window.gtag) {
    const script = document.createElement('script'); script.async = true; script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`; document.head.append(script);
    window.dataLayer = window.dataLayer || []; window.gtag = function(){window.dataLayer.push(arguments)};
    window.gtag('js', new Date());
    if (state.config.gaMeasurementId) window.gtag('config', state.config.gaMeasurementId, { send_page_view: false });
    if (state.config.googleAdsId) window.gtag('config', state.config.googleAdsId);
  }
  if (trackInitialPage) trackPageView();
}
function showConsentBanner() {
  const existing = localStorage.getItem('paxi-marketing-consent');
  if (existing) { if (existing === 'yes') enableMarketingTags(false); return; }
  if ($('#consent-banner')) return;
  const banner = document.createElement('section');
  banner.id = 'consent-banner'; banner.className = 'consent-banner';
  banner.innerHTML = '<div><strong>Choose your privacy preference</strong><p>Optional analytics and advertising cookies. Essential cart storage always works.</p><a href="/privacy">Read the privacy notice</a></div><div class="consent-actions"><button type="button" data-consent="no" class="consent-decline">Decline</button><button type="button" data-consent="yes" class="consent-accept">Accept</button></div>';
  document.body.append(banner);
  // The banner is a bottom bar, so the page reserves room for it and no
  // content is ever covered by it.
  document.body.classList.add('has-consent-banner');
  banner.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-consent]')?.dataset.consent;
    if (!choice) return;
    localStorage.setItem('paxi-marketing-consent', choice);
    banner.remove();
    document.body.classList.remove('has-consent-banner');
    if (choice === 'yes') enableMarketingTags();
  });
}

function setPage(html, { title, description, path, schema } = {}) {
  const root = $('#app');
  root.innerHTML = html;
  delete document.documentElement.dataset.portalLoading;
  if (title) document.title = title;
  const desc = $('meta[name="description"]');
  if (desc && description) desc.setAttribute('content', description);
  let canonical = $('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.append(canonical);
  }
  if (path) canonical.href = `${location.origin}${path}`;
  let robots = $('meta[name="robots"]');
  if (['/checkout', '/payment-result', '/order-track'].includes(path)) {
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots); }
    robots.content = 'noindex,nofollow';
  } else if (robots) robots.remove();
  const ogTitle = $('meta[property="og:title"]');
  if (ogTitle && title) ogTitle.content = title;
  const ogDescription = $('meta[property="og:description"]');
  if (ogDescription && description) ogDescription.content = description;
  const oldSchema = $('#dynamic-schema');
  if (oldSchema) oldSchema.remove();
  if (schema) {
    const script = document.createElement('script'); script.type = 'application/ld+json'; script.id = 'dynamic-schema';
    script.textContent = JSON.stringify(schema); document.head.append(script);
  }
  window.scrollTo(0, 0);
  trackPageView();
}

/* -------------------- Wishlist -------------------- */
const WISHLIST_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>';

function wishlistButtonMarkup(productId, saved = false) {
  return `<button class="wishlist-btn" type="button" data-wishlist-id="${escapeHtml(productId)}" aria-pressed="${saved ? 'true' : 'false'}" aria-label="${saved ? 'Remove from wishlist' : 'Save to wishlist'}">${WISHLIST_HEART}</button>`;
}

/** The signed-in customer's saved product ids (empty for a guest). */
async function loadWishlistIds() {
  if (state.wishlistIds) return state.wishlistIds;
  const user = getUser();
  if (!user) { state.wishlistIds = new Set(); return state.wishlistIds; }
  try {
    const rows = await authedRest(`wishlists?user_id=eq.${encodeURIComponent(user.id)}&select=product_id&limit=500`);
    state.wishlistIds = new Set((Array.isArray(rows) ? rows : []).map((row) => row.product_id));
  } catch (_) { state.wishlistIds = new Set(); }
  return state.wishlistIds;
}

/** The signed-in customer's saved delivery addresses. */
async function loadSavedAddresses() {
  const user = getUser();
  if (!user) return [];
  try {
    const rows = await authedRest(`customer_addresses?user_id=eq.${encodeURIComponent(user.id)}&select=address_id,label,full_name,phone,address_line1,address_line2,city,state,lga,postal_code,delivery_instructions,is_default&order=is_default.desc,created_at.desc&limit=20`);
    return Array.isArray(rows) ? rows : [];
  } catch (_) { return []; }
}

/**
 * How often the signed-in customer has already redeemed each voucher.
 * Used only to keep an offer the customer cannot use out of the list.
 */
async function loadCustomerRedemptions() {
  const counts = new Map();
  const user = getUser();
  if (!user) return counts;
  try {
    const rows = await authedRest(`coupon_redemptions?customer_user_id=eq.${encodeURIComponent(user.id)}&select=coupon_id`);
    if (Array.isArray(rows)) {
      rows.forEach((row) => counts.set(row.coupon_id, (counts.get(row.coupon_id) || 0) + 1));
    }
  } catch (_) { /* the list stays complete when the history cannot be read */ }
  return counts;
}

function paintWishlistButtons(ids) {
  document.querySelectorAll('[data-wishlist-id]').forEach((button) => {
    const saved = ids.has(button.dataset.wishlistId);
    button.setAttribute('aria-pressed', saved ? 'true' : 'false');
    button.setAttribute('aria-label', saved ? 'Remove from wishlist' : 'Save to wishlist');
  });
}

async function toggleWishlist(productId, button) {
  const user = getUser();
  if (!user) {
    toast('Sign in to save items to your wishlist.');
    redirectToSignIn('/discover');
    return;
  }
  button?.classList.add('is-busy');
  try {
    const ids = await loadWishlistIds();
    if (ids.has(productId)) {
      await authedRest(`wishlists?user_id=eq.${encodeURIComponent(user.id)}&product_id=eq.${encodeURIComponent(productId)}`, {
        method: 'DELETE', headers: { Prefer: 'return=minimal' },
      });
      ids.delete(productId);
      toast('Removed from your wishlist.', 'success');
    } else {
      await authedRest('wishlists', {
        method: 'POST',
        body: { user_id: user.id, product_id: productId },
        headers: { Prefer: 'return=minimal' },
      });
      ids.add(productId);
      toast('Saved to your wishlist.', 'success');
    }
    state.wishlistIds = ids;
    paintWishlistButtons(ids);
    // The wishlist screen keeps its own copy of the saved list. When the list
    // changes underneath it, it redraws itself rather than showing an item
    // that is no longer saved.
    state.wishlistController?.refresh?.();
  } catch (error) {
    toast(error.message || 'We could not update your wishlist.', 'error');
  } finally {
    button?.classList.remove('is-busy');
  }
}

function priceMarkup(product) {
  const price = product.sale_price_kobo ?? product.price_kobo;
  return `<span class="product-price">${money(price)}${product.sale_price_kobo != null && Number(product.sale_price_kobo) < Number(product.price_kobo) ? `<span class="old-price">${money(product.price_kobo)}</span>` : ''}</span>`;
}
function productCard(product) {
  const image = assetUrl(product.image_url);
  const inStock = product.stock_status !== 'out_of_stock';
  // A rating is rendered only when an approved review exists. Without one the
  // card shows no rating at all — never a zero or an invented score.
  const rating = ratingMarkup(product);
  const saved = state.wishlistIds ? state.wishlistIds.has(product.product_id) : false;
  return `<article class="product-card">
    <a href="/product/${encodeURIComponent(product.product_id)}" class="product-image" aria-label="View ${escapeHtml(product.name)}">
      ${image ? `<img loading="lazy" width="400" height="500" src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}">` : `<span class="product-placeholder">P</span>`}
      ${product.sale_price_kobo != null && Number(product.sale_price_kobo) < Number(product.price_kobo) ? '<span class="sale-pill">SPECIAL PRICE</span>' : ''}
    </a>
    ${wishlistButtonMarkup(product.product_id, saved)}
    <div class="product-info"><span class="product-store">${escapeHtml(product.store_name || '')}</span>
      <h3><a href="/product/${encodeURIComponent(product.product_id)}">${escapeHtml(product.name)}</a></h3>
      ${rating}
      <p class="product-description">${escapeHtml((product.description || '').slice(0, 76))}</p>
      <div class="product-bottom">${priceMarkup(product)}
        <button class="add-button add-to-cart" type="button" data-product-id="${escapeHtml(product.product_id)}" ${inStock ? '' : 'disabled'}>${inStock ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg> Add to bag` : 'Sold out'}</button>
      </div>
    </div>
  </article>`;
}

async function renderHome() {
  const html = `
    <section class="hero hero-photo">
      <div class="hero-overlay"></div>
      <div class="hero-copy">
        <span class="eyebrow anim-up d1"><i></i> A better way to shop independent</span>
        <h1 class="anim-up d2">Good finds.<br><em>Good people.</em><br><span class="hero-line">One marketplace.</span></h1>
        <p class="anim-up d3">Discover independent Nigerian businesses, explore their products and shop directly from the stores you love.</p>
        <div class="hero-actions anim-up d4">
          <a class="button button-primary" href="/discover">Explore the marketplace <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg></a>
          <a class="button button-ghost" href="/order-track">Track an order</a>
        </div>
        <div class="hero-note anim-up d4"><span class="trust-dot">✓</span> Shop from approved GOKEYA stores</div>
      </div>
    </section>
    <section class="category-rail" id="categories" aria-label="Shop by Market">
      <div id="market-carousel" aria-label="Shop by Market categories"></div>
    </section>
    <section class="benefit-strip" id="how-it-works">
      <div><span class="benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9 12 3l9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21V12h6v9"/></svg></span><div><strong>Independent stores</strong><small>Discover businesses with a story</small></div></div>
      <div><span class="benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M2 2h3l2.4 12.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 6H6"/></svg></span><div><strong>Simple shopping</strong><small>Browse, choose and check out</small></div></div>
      <div><span class="benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg></span><div><strong>Secure checkout</strong><small>Payments handled securely</small></div></div>
    </section>
    <section class="featured-strip" id="featured" aria-labelledby="featured-title">
      <div class="section-heading">
        <div><span class="eyebrow">FRESH ON GOKEYA</span><h2 id="featured-title">Featured <em>right now.</em></h2><p>A short selection from the stores that are live today.</p></div>
        <a class="text-link" href="/discover">See every product <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
      </div>
      <div class="product-grid product-grid--featured" id="featured-grid">
        <div class="loading-skeleton"></div><div class="loading-skeleton"></div><div class="loading-skeleton"></div><div class="loading-skeleton"></div>
      </div>
    </section>
    <div id="trust-mount">
      <section class="trust-fallback" aria-labelledby="trust-fallback-title">
        <h2 id="trust-fallback-title">Shop with Confidence. Discover Verified GOKEYA Stores.</h2>
        <p>Merchants and product listings go through GOKEYA's review and approval process before being made available for purchase. Verified badges appear only when the relevant review is genuinely complete.</p>
      </section>
    </div>
    <section class="editorial-section" id="featured-merchants">
      <div class="editorial-copy"><span class="eyebrow">FEATURED STORES</span><h2>Meet the makers behind the marketplace</h2><p>Every GOKEYA store is independently owned and verified. Discover the people who make our marketplace special.</p><a class="text-link" href="/categories">Browse by category <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a></div>
      <div class="editorial-image"><img src="/assets/photos/store-interior-md.webp" srcset="/assets/photos/store-interior-sm.webp 480w, /assets/photos/store-interior-md.webp 900w, /assets/photos/store-interior.webp 1200w" sizes="(max-width:760px) 100vw, 60vw" width="1600" height="900"  alt="A curated independent store" loading="lazy"></div>
    </section>
    `;
  setPage(html, {
    title: 'GOKEYA — Discover stores. Shop with confidence.',
    description: 'Discover independent Nigerian businesses, explore products and shop securely from approved GOKEYA stores.',
    path: '/',
    schema: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'GOKEYA', url: location.origin, potentialAction: { '@type': 'SearchAction', target: `${location.origin}/discover?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
  });
  // The homepage is a front door, not a second catalogue. It shows a short,
  // curated selection; the full filterable result set lives at /discover.
  loadFeaturedStrip();
}

/**
 * Fills the homepage featured strip with a small, real selection of products.
 * The list comes from the same catalogue search the Discover page uses, so
 * every card is a genuinely approved product from an approved store.
 */
async function loadFeaturedStrip() {
  const grid = $('#featured-grid');
  if (!grid) return;
  try {
    const result = await rpc('search_public_catalog', {
      p_search: null, p_limit: 8, p_offset: 0, p_sort: 'newest',
    });
    const items = Array.isArray(result?.items) ? result.items : [];
    if (!items.length) {
      grid.innerHTML = '<div class="empty-state"><strong>No products are listed yet.</strong>The first approved GOKEYA stores are on their way.</div>';
      return;
    }
    state.productsById = new Map(items.map((product) => [product.product_id, product]));
    grid.innerHTML = items.map((product) => productCard(product)).join('');
    loadWishlistIds().then((ids) => paintWishlistButtons(ids)).catch(() => {});
  } catch (error) {
    grid.innerHTML = '<div class="empty-state"><strong>We could not load the featured products.</strong>Please refresh the page or try again shortly.</div>';
    console.error('Featured strip failed', error);
  }
}

/** Mount the catalogue discovery module on the current page. */
function mountDiscovery() {
  if (state.discovery) { try { state.discovery.destroy(); } catch (_) {} state.discovery = null; }
  state.discovery = createDiscovery({
    section: $('#discover'),
    rpc,
    renderCard: productCard,
    escapeHtml,
    money,
    onProducts: (items, append) => {
      if (!append) {
        state.catalog = items;
        state.productsById = new Map(items.map((product) => [product.product_id, product]));
        return;
      }
      state.catalog = [...state.catalog, ...items];
      items.forEach((product) => state.productsById.set(product.product_id, product));
    },
  });
  // Show which items are already saved once the customer's wishlist is known.
  loadWishlistIds().then((ids) => paintWishlistButtons(ids)).catch(() => {});
  // Arriving with the categories anchor opens the filter rail on small screens.
  if (location.hash === '#discovery-facets') {
    const rail = $('#discovery-facets');
    const toggle = $('#pdr-filter-toggle');
    if (rail) rail.classList.add('pdr-facets--open');
    toggle?.setAttribute('aria-expanded', 'true');
  }
}

/**
 * Discover — the customer's shopping page inside the application: search,
 * categories, filters, sorting and a compact product grid. It is deliberately
 * separate from the public marketing landing page and from checkout.
 */
async function renderDiscover() {
  const html = `<div class="page-wrap discover-page">
    <div class="page-head">
      <h1>Discover products</h1>
      <p>Search approved products from GOKEYA stores and add them to your bag.</p>
    </div>
    <section class="discover-section discover-page__section" id="discover" aria-label="Browse products">
      <div class="pdr-layout" id="pdr-layout">
        <aside id="discovery-facets" class="pdr-facets" aria-label="Filter products">
          <div class="pdr-facets__head"><h3>Filters</h3><button type="button" id="pdr-clear" class="pdr-facets__clear" hidden>Clear all</button></div>
          <fieldset class="pdr-facet"><legend>Category</legend><div id="pdr-category" class="pdr-chips"></div></fieldset>
          <fieldset class="pdr-facet"><legend>Price</legend>
            <div class="pdr-price">
              <label><span>Min ₦</span><input id="pdr-price-min" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label>
              <label><span>Max ₦</span><input id="pdr-price-max" type="number" min="0" step="1" inputmode="numeric" placeholder="Any"></label>
            </div>
            <p class="pdr-facet__hint" id="pdr-price-hint"></p>
          </fieldset>
          <fieldset class="pdr-facet"><legend>Offers</legend><label class="pdr-switch"><input id="pdr-sale" type="checkbox"><span>On sale only</span></label></fieldset>
          <fieldset class="pdr-facet"><legend>Rating</legend><div id="pdr-rating" class="pdr-chips"></div></fieldset>
        </aside>
        <div class="pdr-results">
          <div class="search-row">
            <label class="search-box pdr-search"><span class="sr-only">Search products, stores and more</span><svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="product-search" type="search" placeholder="Search products, stores and more" autocomplete="off" aria-label="Search products, stores and more"><kbd>Enter</kbd></label>
            <button type="button" id="pdr-filter-toggle" class="pdr-filter-toggle" aria-expanded="false" aria-controls="discovery-facets"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters <span id="pdr-filter-count" class="pdr-filter-count"></span></button>
            <label class="pdr-sort"><span class="sr-only">Sort products</span><select id="catalog-sort"></select></label>
          </div>
          <div id="pdr-active-filters" class="pdr-active-filters" role="group" aria-label="Applied filters" hidden></div>
          <div id="catalog-status" class="status-line" role="status" aria-live="polite" aria-atomic="true">Loading products…</div>
          <div id="product-grid" class="product-grid"></div>
          <div class="pdr-more"><button id="catalog-more" type="button" class="button button-ghost" hidden>Show more products</button></div>
        </div>
      </div>
    </section>
  </div>`;
  setPage(html, {
    title: 'Discover products | GOKEYA',
    description: 'Search, filter and sort products from approved GOKEYA stores.',
    path: '/discover',
  });
  mountDiscovery();
}

/**
 * The page a customer lands on after their account has been closed.
 *
 * It is reachable without a session, because the session is gone by the time
 * anybody gets here. It says plainly what happened and what was kept, and
 * it never offers a way to sign back in.
 */
function renderAccountClosed() {
  setPage(`<div class="page-wrap account-closed-page">
    <section class="account-closed-card">
      <span class="eyebrow">ACCOUNT CLOSED</span>
      <h1>Your GOKEYA account is closed</h1>
      <p>Your personal details have been removed and your sign-in account has been disabled. You can no longer sign in with that email address.</p>
      <ul class="account-closed-list">
        <li>Your saved addresses, wishlist, reviews, notifications and support requests were deleted.</li>
        <li>Your order history was kept for accounting and refunds, with your name, phone number, email address and delivery address removed from it.</li>
        <li>If you need something from a past order, contact support and quote the order reference.</li>
      </ul>
      <a class="button button-dark" href="/">Back to GOKEYA</a>
    </section>
  </div>`, {
    title: 'Your account is closed | GOKEYA',
    description: 'Your GOKEYA account has been closed and your personal details removed.',
    path: '/account/closed',
  });
}

/**
 * Categories — the one screen where a shopper chooses a market. It used to
 * be a carousel on the homepage and a filter chip in the catalogue, so the
 * same word pointed at two different things. It now has its own address.
 */
async function renderCategories() {
  const root = $('#app');
  root.innerHTML = '<div class="page-wrap"><div class="loading-skeleton"></div></div>';
  setPage('<div class="page-wrap categories-page"><div class="page-head"><span class="eyebrow">THE MARKETPLACE</span><h1>Shop by category</h1><p>Pick a market and see everything GOKEYA has in it.</p></div><div class="cat-grid" id="cat-grid"></div></div>', {
    title: 'Shop by category | GOKEYA',
    description: 'Browse every GOKEYA category, with the number of products available in each right now.',
    path: '/categories',
  });
  if (state.categoriesController) { try { state.categoriesController.destroy(); } catch (_) {} }
  state.categoriesController = mountCategoriesPage($('#app'), { rpc, navigate });
}

/**
 * Wishlist — the customer's saved items, on their own screen. The account
 * page keeps a summary of it and a link; the old /account?section=wishlist
 * address redirects here so nothing that used to work is broken.
 */
async function renderWishlistPage() {
  if (!isSignedIn()) { redirectToSignIn('/wishlist', 'Please sign in to see your wishlist.'); return; }
  const root = $('#app');
  root.innerHTML = '<div class="page-wrap"><div class="loading-skeleton"></div></div>';
  setPage('<div class="page-wrap wishlist-page"><div class="page-head"><span class="eyebrow">YOUR SAVED ITEMS</span><h1>Wishlist</h1></div></div>', {
    title: 'Wishlist | GOKEYA',
    description: 'The products you saved on GOKEYA, ready when you are.',
    path: '/wishlist',
  });
  if (state.wishlistController) { try { state.wishlistController.destroy(); } catch (_) {} state.wishlistController = null; }
  state.wishlistController = createWishlistPage($('#app'), {
    rpc: authedRpc,
    rest: authedRest,
    renderCard: productCard,
    toast,
    navigate,
    getUser,
    onChanged: () => { state.wishlistIds = null; },
  });
  await state.wishlistController.ready;
}

async function fetchStore(slug) {
  const store = await rpc('get_public_storefront', { p_slug: slug });
  if (!store || !store.merchant_id) throw new Error('This store is not available.');
  return store;
}
async function renderStore(slug) {
  const root = $('#app'); root.innerHTML = '<div class="page-wrap"><div class="loading-skeleton"></div></div>';
  try {
    const store = await fetchStore(slug); state.store = store;
    const products = (store.products || []).filter((product) => product.stock_status !== 'out_of_stock');
    state.productsById = new Map(products.map((product) => [product.product_id, { ...product, store_slug: store.store_slug, store_name: store.display_name }]));
    const place = [store.lga, store.state].filter(Boolean).join(', ');
    const html = `<div class="page-wrap"><section class="store-hero"><span class="eyebrow">APPROVED GOKEYA STORE</span><h1>${escapeHtml(store.display_name)}</h1><div class="store-meta">${escapeHtml(store.category || 'Independent store')}${place ? ` · ${escapeHtml(place)}` : ''}</div>
      <div class="store-terms">${store.delivery_enabled ? `Delivery: ${escapeHtml(store.delivery_terms || 'Delivery terms confirmed at checkout.')}` : 'Delivery is not available.'}${store.pickup_enabled ? ` &nbsp;|&nbsp; Pickup: ${escapeHtml(store.pickup_instructions || 'Pickup instructions shared after ordering.')}` : ' Pickup is not available.'}</div></section>
      <div class="section-heading"><div><span class="eyebrow">SHOP THIS STORE</span><h2>Products <em>(${products.length})</em></h2></div><a class="text-link" href="/">Browse marketplace →</a></div>
      <div class="product-grid">${products.length ? products.map((product) => productCard({ ...product, store_name: store.display_name })).join('') : '<div class="empty-state"><strong>No products available yet.</strong>Please check this store again soon.</div>'}</div></div>`;
    setPage(html, { title: `${store.display_name} | GOKEYA`, description: `Shop products from ${store.display_name}, an approved GOKEYA store in ${place || 'Nigeria'}.`, path: `/store/${encodeURIComponent(slug)}`, schema: { '@context': 'https://schema.org', '@type': 'Store', name: store.display_name, url: `${location.origin}/store/${encodeURIComponent(slug)}`, telephone: store.business_phone || undefined, address: { '@type': 'PostalAddress', addressLocality: store.lga || undefined, addressRegion: store.state || undefined, addressCountry: 'NG' } } });
  } catch (error) {
    setPage(`<div class="page-wrap"><div class="empty-state"><strong>Store not found</strong>${escapeHtml(error.message)}<p><a class="text-link" href="/">Return to the marketplace →</a></p></div></div>`, { title: 'Store unavailable | GOKEYA', description: 'This GOKEYA store is currently unavailable.', path: `/store/${encodeURIComponent(slug)}` });
  }
}

async function renderProduct(id) {
  const root = $('#app'); root.innerHTML = '<div class="page-wrap"><div class="loading-skeleton"></div></div>';
  try {
    const product = await rpc('get_public_product', { p_product_id: id });
    if (!product || !product.product_id) throw new Error('This product is not currently available.');

    // Real gallery images uploaded by the merchant; never substitute stock photography.
    let gallery = [];
    try {
      const rows = await fetch(
        `${state.config.supabaseUrl}/rest/v1/product_images?product_id=eq.${encodeURIComponent(id)}&select=image_url,position,is_primary,alt_text&order=position.asc`,
        { headers: { apikey: state.config.supabaseAnonKey, Authorization: `Bearer ${state.config.supabaseAnonKey}` } },
      ).then(r => r.ok ? r.json() : []);
      gallery = (Array.isArray(rows) ? rows : [])
        .map(r => assetUrl(r.image_url))
        .filter(Boolean);
    } catch (_) { /* gallery unavailable — fall back to primary image */ }
    const primary = assetUrl(product.image_url);
    if (!gallery.length && primary) gallery = [primary];

    const galleryHtml = gallery.length
      ? `<div class="product-gallery" data-gallery>
           <div class="product-gallery-main"><img src="${escapeHtml(gallery[0])}" alt="${escapeHtml(product.name)}" loading="lazy"></div>
           ${gallery.length > 1 ? `<div class="product-gallery-thumbs">${gallery.map((src, i) => `<button type="button" class="product-thumb ${i===0?'active':''}" data-gallery-src="${escapeHtml(src)}" aria-label="View image ${i+1}"><img src="${escapeHtml(src)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
         </div>`
      : `<div class="product-detail-image product-image"><span class="product-placeholder">P</span><small>No merchant photograph available yet</small></div>`;

    const inStock = product.stock_status !== 'out_of_stock';
    const saved = state.wishlistIds ? state.wishlistIds.has(product.product_id) : false;
    const html = `<div class="page-wrap"><p><a class="text-link" href="/discover">← Back to discover</a></p><div class="product-detail">${galleryHtml}<div><span class="eyebrow">${escapeHtml(product.store_name)}</span><h1 class="product-detail-title">${escapeHtml(product.name)}</h1><p class="product-detail-description">${escapeHtml(product.description || 'Contact the store for more product details.')}</p><div class="product-detail-price">${priceMarkup(product)}</div><div class="product-detail-actions"><button class="button button-dark add-to-cart" type="button" data-product-id="${escapeHtml(product.product_id)}" ${inStock ? '' : 'disabled'}>${inStock ? 'Add to bag <span>+</span>' : 'Sold out'}</button>${wishlistButtonMarkup(product.product_id, saved)}</div><p class="store-terms">${inStock ? 'In stock and ready to order.' : 'This product is currently out of stock.'}</p><p class="store-terms">Sold by <a href="/store/${encodeURIComponent(product.store_slug)}"><strong>${escapeHtml(product.store_name)}</strong></a> · ${escapeHtml([product.lga, product.state].filter(Boolean).join(', '))}</p><p class="image-note">Product photographs are supplied by the merchant.</p></div></div><div id="product-ratings"></div></div>`;
    state.productsById.set(product.product_id, product);
    setPage(html, {
      title: `${product.name} | ${product.store_name} | GOKEYA`,
      description: (product.description || `Shop ${product.name} from ${product.store_name} on GOKEYA.`).slice(0, 155),
      path: `/product/${encodeURIComponent(id)}`,
      schema: { '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.description || undefined, image: gallery[0] || undefined, offers: { '@type': 'Offer', priceCurrency: 'NGN', price: ((product.sale_price_kobo ?? product.price_kobo) / 100).toFixed(2), availability: 'https://schema.org/InStock', url: `${location.origin}/product/${encodeURIComponent(id)}` }, brand: { '@type': 'Brand', name: product.store_name } },
    });
    // Gallery thumbnail switching (no navigation, no layout shift).
    document.querySelectorAll('[data-gallery-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const main = document.querySelector('.product-gallery-main img');
        if (main) main.src = btn.dataset.gallerySrc;
        document.querySelectorAll('.product-thumb').forEach(t => t.classList.toggle('active', t === btn));
      });
    });
    trackEvent('view_content', { content_type: 'product', content_ids: [product.product_id], value: Number(product.sale_price_kobo ?? product.price_kobo) / 100, currency: 'NGN' });
    const ratingsMount = $('#product-ratings');
    if (ratingsMount) {
      mountProductRatings(ratingsMount, product.product_id, {
        supabaseUrl: state.config.supabaseUrl,
        anonKey: state.config.supabaseAnonKey,
        navigate, toast, money, escapeHtml, getUser, getSession,
      }).then((controller) => { state.ratingsController = controller; })
        .catch((error) => console.error('Product ratings failed to load', error));
    }
  } catch (error) {
    setPage(`<div class="page-wrap"><div class="empty-state"><strong>Product unavailable</strong>${escapeHtml(error.message)}<p><a class="text-link" href="/">Return to the marketplace →</a></p></div></div>`, { title: 'Product unavailable | GOKEYA', description: 'This product is currently unavailable.', path: `/product/${encodeURIComponent(id)}` });
  }
}

async function addProduct(productId) {
  const product = state.productsById.get(productId);
  if (!product) { toast('Refresh this page and try again.'); return; }
  if (product.stock_status === 'out_of_stock') { toast('This product is currently sold out.'); return; }
  try { cartUnitPrice(product); } catch (error) { toast(error.message); return; }
  const merchantId = product.merchant_id;
  const storeSlug = product.store_slug || state.store?.store_slug;
  if (!merchantId || !storeSlug) { toast('This product cannot be added right now.'); return; }
  
  const isNewCart = !state.cart || state.cart.merchantId !== merchantId;
  const isNewItem = !state.cart || !state.cart.items.find(item => item.productId === productId);
  
  // Enforce max 20 distinct products (matches checkout API limit)
  if (!isNewCart && isNewItem && state.cart.items.length >= 20) {
    toast('Maximum of 20 different products per order.');
    return;
  }
  
  if (state.cart && state.cart.merchantId !== merchantId) {
    state.cart = { merchantId, storeSlug, items: [{ productId, quantity: 1 }] };
    toast('Your bag now contains items from this store only.');
  } else if (!state.cart) {
    state.cart = { merchantId, storeSlug, items: [{ productId, quantity: 1 }] };
    toast('Added to your bag.');
  } else {
    const existing = state.cart.items.find((item) => item.productId === productId);
    if (existing) existing.quantity = Math.min(20, existing.quantity + 1);
    else state.cart.items.push({ productId, quantity: 1 });
    state.cart.storeSlug = storeSlug;
    toast('Added to your bag.');
  }
  saveCart();
  trackEvent('add_to_cart', { content_type: 'product', content_ids: [productId], quantity: 1, currency: 'NGN' });
  
  // Animate cart drawer if open
  const dialog = $('#cart-dialog');
  if (dialog && dialog.open) {
    await renderCartDialog();
    // Trigger animation for new item
    if (isNewItem && state.gsap) {
      const newLine = dialog.querySelector(`[data-product-id="${productId}"]`);
      if (newLine) animateCartItem(newLine, 'add');
    }
  } else if (isNewCart) {
    // Open cart drawer for new cart
    if (dialog) {
      dialog.showModal();
      await renderCartDialog();
      if (state.gsap) {
        const newLine = dialog.querySelector(`[data-product-id="${productId}"]`);
        if (newLine) animateCartItem(newLine, 'add');
      }
    }
  }
}

async function loadCartStore() {
  if (!state.cart) return null;
  const cart = state.cart;
  const store = await fetchStore(cart.storeSlug);
  // A slower response must not overwrite a bag just switched to another store.
  if (state.cart !== cart) return null;
  if (store.merchant_id !== cart.merchantId) throw new Error('This store has changed. Please rebuild your bag.');
  const available = new Map((store.products || []).map((product) => [product.product_id, product]));
  const validItems = state.cart.items.filter((item) => available.has(item.productId) && available.get(item.productId).stock_status !== 'out_of_stock');
  // Validate the complete candidate snapshot before mutating the saved bag.
  // A malformed catalogue price must not become ₦0 or enable checkout.
  validItems.forEach(item => cartUnitPrice(available.get(item.productId)));
  state.cart.items = validItems;
  if (!validItems.length) state.cart = null;
  saveCart();
  return state.cart ? store : null;
}

let cartRenderId = 0;
async function renderCartDialog() {
  const dialog = $('#cart-dialog'); if (!dialog) return;
  const id = ++cartRenderId;
  const focused = dialog.contains(document.activeElement) ? document.activeElement : null;
  const focusProduct = focused?.dataset.productId;
  const focusDelta = focused?.dataset.qty;
  const lines = $('#cart-lines');
  const summary = $('#cart-summary');
  const checkout = $('#cart-checkout');
  const previousIndex = state.cart?.items.findIndex(item => item.productId === focusProduct) ?? -1;
  lines.setAttribute('aria-busy', 'true');
  lines.innerHTML = '<p class="status-line" role="status">Loading your bag…</p>';
  checkout.setAttribute('aria-disabled', 'true');
  if (summary) summary.textContent = 'Checking current products and prices…';
  const subtotal = $('#cart-subtotal'); subtotal.textContent = '—';
  const empty = () => {
    lines.innerHTML = '<div class="empty-state"><strong>Your bag is empty.</strong><p>Find something you love from a GOKEYA store.</p><a class="button button-light" href="/discover" data-bag-browse>Explore products</a></div>';
    subtotal.textContent = money(0);
    if (summary) summary.textContent = 'Your next find starts here.';
    if (focusProduct) lines.querySelector('[data-bag-browse]')?.focus();
  };
  try {
    if (!state.cart) { empty(); return; }
    const store = await loadCartStore();
    if (id !== cartRenderId) return;
    if (!store || !state.cart) { empty(); return; }
    const products = new Map((store.products || []).map((product) => [product.product_id, product]));
    let total = 0;
    lines.innerHTML = state.cart.items.map((item) => {
      const product = products.get(item.productId);
      if (!product) return '';
      const line = Number(product.sale_price_kobo ?? product.price_kobo) * item.quantity;
      const image = assetUrl(product.image_url);
      const name = escapeHtml(product.name);
      total += line;
      return `<div class="cart-line" data-cart-product="${escapeHtml(product.product_id)}">
        ${image ? `<img class="cart-line-image" src="${escapeHtml(image)}" alt="" width="64" height="80">` : '<span class="cart-line-image cart-line-placeholder" aria-hidden="true">G</span>'}
        <div class="cart-line-info"><a class="cart-line-name" href="/product/${encodeURIComponent(product.product_id)}" data-bag-browse>${name}</a><small>${money(product.sale_price_kobo ?? product.price_kobo)} each</small>
          <div class="cart-line-bottom"><div class="qty-controls" role="group" aria-label="Quantity for ${name}"><button type="button" data-qty="-1" data-product-id="${escapeHtml(product.product_id)}" aria-label="${item.quantity === 1 ? 'Remove' : 'Decrease quantity of'} ${name}">−</button><span aria-label="Quantity ${item.quantity}">${item.quantity}</span><button type="button" data-qty="1" data-product-id="${escapeHtml(product.product_id)}" aria-label="Increase quantity of ${name}" ${item.quantity >= 20 ? 'disabled' : ''}>+</button></div><strong class="cart-line-total">${money(line)}</strong></div>
        </div></div>`;
    }).join('');
    subtotal.textContent = money(total);
    const count = state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
    if (summary) summary.textContent = `${count} item${count === 1 ? '' : 's'} from ${store.store_name || store.name || 'this store'}`;
    checkout.removeAttribute('aria-disabled');
    if (focusProduct) {
      const controls = [...lines.querySelectorAll('[data-qty]')];
      (controls.find(button => button.dataset.productId === focusProduct && button.dataset.qty === focusDelta && !button.disabled)
        || controls.find(button => button.dataset.productId === focusProduct && !button.disabled)
        || controls.filter(button => button.dataset.qty === '-1')[Math.max(0, previousIndex)]
        || controls[0] || $('#close-cart'))?.focus();
    }
  } catch (error) {
    if (id !== cartRenderId) return;
    lines.innerHTML = `<div class="empty-state"><strong>Could not load your bag.</strong><p>${escapeHtml(error.message)} Try again to check availability and prices.</p><button type="button" class="button button-light" data-bag-retry>Try again</button></div>`;
    if (summary) summary.textContent = 'Your saved bag has not been checked yet.';
    subtotal.textContent = '—';
  } finally {
    if (id === cartRenderId) lines.setAttribute('aria-busy', 'false');
  }
}

function updateCartQuantity(productId, delta) {
  if (!state.cart) return;
  const item = state.cart.items.find((entry) => entry.productId === productId);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity > 20) { item.quantity = 20; toast('Maximum quantity per product is 20.'); }
  if (item.quantity < 1) state.cart.items = state.cart.items.filter((entry) => entry.productId !== productId);
  if (!state.cart.items.length) state.cart = null;
  saveCart(); renderCartDialog();
  
  // Animate quantity change
  if (state.gsap) {
    const lineEl = document.querySelector(`[data-product-id="${productId}"]`);
    if (lineEl) animateCartItem(lineEl, 'update');
  }
}

async function renderCheckout() {
  setPage('<div class="page-wrap"><div class="loading-skeleton"></div></div>', { title: 'Checkout | GOKEYA', description: 'Secure checkout for your GOKEYA order.', path: '/checkout' });
  try {
    const store = await loadCartStore();
    if (!store) throw new Error('Your bag is empty or the products are no longer available.');
    const products = new Map((store.products || []).map((product) => [product.product_id, product]));
    const lines = state.cart.items.map((item) => ({ ...item, product: products.get(item.productId) })).filter((item) => item.product);
    const subtotal = lines.reduce((sum, item) => sum + Number(item.product.sale_price_kobo ?? item.product.price_kobo) * item.quantity, 0);
    trackEvent('begin_checkout', { currency: 'NGN', value: subtotal / 100, num_items: state.cart.items.reduce((sum, item) => sum + item.quantity, 0) });
    if (!store.delivery_enabled && !store.pickup_enabled) throw new Error('This store is not currently accepting delivery or pickup orders.');
    const initialDelivery = store.delivery_enabled;

    // The payment catalogue and the money rules are read from the backend.
    // The browser never decides a provider, a currency or a commission rate.
    const rules = await fetchFinancialRules({
      supabaseUrl: state.config.supabaseUrl,
      anonKey: state.config.supabaseAnonKey,
      accessToken: getSession()?.access_token,
    });
    let countryCode = 'NG';
    let currency = rules.currency;
    let options = await fetchPaymentOptions({
      supabaseUrl: state.config.supabaseUrl,
      anonKey: state.config.supabaseAnonKey,
      countryCode,
      currency,
    });

    const countryCodes = [...new Set(options.providers.flatMap((provider) => provider.supportedCountries).filter(Boolean))];
    if (!countryCodes.includes(countryCode)) countryCodes.unshift(countryCode);
    const currencies = rules.supportedCurrencies.length ? rules.supportedCurrencies.slice() : [currency];
    if (!currencies.includes(currency)) currencies.unshift(currency);

    const methodMarkup = options.providers.length
      ? options.providers.map((provider, index) => `<label class="pay-method"><input type="radio" name="payment-provider" value="${escapeHtml(provider.provider)}" ${index === 0 ? 'checked' : ''}><span><strong>${escapeHtml(provider.displayName)}</strong><small>${escapeHtml(provider.methods.map(paymentMethodLabel).join(' · ') || 'Hosted checkout')}</small></span></label>`).join('')
      : '<p class="pay-method-empty">No payment method is taking payments right now. GOKEYA shows one as soon as a provider is enabled for this country and currency.</p>';

    const html = `<div class="page-wrap"><div class="page-head"><span class="eyebrow">SECURE CHECKOUT</span><h1>Almost yours.</h1><p>Review your order from <strong>${escapeHtml(store.display_name)}</strong> and enter your delivery details.</p></div>
      <div class="form-card"><form id="checkout-form" novalidate><h2 class="pay-section-title">Your details</h2><div class="form-grid"><div class="field"><label for="customer-name">Full name *</label><input id="customer-name" name="customer-name" autocomplete="name" required maxlength="120"></div><div class="field"><label for="customer-phone">Phone number *</label><input id="customer-phone" name="customer-phone" autocomplete="tel" required maxlength="30" inputmode="tel"></div></div>
      <div class="field"><label for="customer-email">Email address *</label><input id="customer-email" name="customer-email" type="email" autocomplete="email" maxlength="160" required></div>
      <h2 class="pay-section-title">How would you like to receive it?</h2><div class="fulfilment-options">${store.delivery_enabled ? `<label class="choice"><input type="radio" name="fulfilment" value="delivery" ${initialDelivery ? 'checked' : ''}> Delivery</label>` : ''}${store.pickup_enabled ? `<label class="choice"><input type="radio" name="fulfilment" value="pickup" ${!initialDelivery ? 'checked' : ''}> Pickup</label>` : ''}</div>
      <div id="delivery-fields" ${initialDelivery ? '' : 'hidden'}><div class="address-picker" id="address-picker" hidden><label class="address-picker__label" for="saved-address">Deliver to</label><select id="saved-address"><option value="">Use a new delivery address</option></select><p class="address-picker__detail" id="address-detail"></p><a class="address-picker__manage" href="/account?section=addresses">Manage saved addresses</a></div><div class="field"><label for="address">House address *</label><textarea id="address" name="address" autocomplete="street-address"></textarea></div><div class="form-grid"><div class="field"><label for="state">State *</label><input id="state" name="state" autocomplete="address-level1"></div><div class="field"><label for="lga">LGA *</label><input id="lga" name="lga" autocomplete="address-level2"></div></div><div class="field"><label for="landmark">Landmark (optional)</label><input id="landmark" name="landmark"></div></div>
      <div class="field"><label for="delivery-note">Note to the store (optional)</label><textarea id="delivery-note" name="delivery-note"></textarea></div>
      <h2 class="pay-section-title">How you pay</h2><div class="form-grid"><div class="field"><label for="checkout-country">Country</label><select id="checkout-country">${countryCodes.map((code) => `<option value="${escapeHtml(code)}" ${code === countryCode ? 'selected' : ''}>${escapeHtml(code)}</option>`).join('')}</select></div><div class="field"><label for="checkout-currency">Currency</label><select id="checkout-currency">${currencies.map((code) => `<option value="${escapeHtml(code)}" ${code === currency ? 'selected' : ''}>${escapeHtml(code)}</option>`).join('')}</select></div></div>
      <div class="field"><label for="referral-code">Referral code (optional)</label><input id="referral-code" maxlength="40" placeholder="A referral code from a friend" autocomplete="off"></div>
      <div id="payment-methods" class="pay-methods" role="radiogroup" aria-label="Payment method">${methodMarkup}</div><p id="payment-method-note" class="pay-breakdown__note"></p>
      <div class="voucher-box"><div class="voucher-box__head"><strong>Have a voucher code?</strong><span class="voucher-box__hint">Every voucher is checked by the store before it is applied.</span></div><div class="voucher-row"><input id="voucher-code" type="text" placeholder="Enter voucher code" autocomplete="off" aria-label="Voucher code" maxlength="40"><button type="button" id="voucher-apply">Apply voucher</button></div><p class="voucher-message" id="voucher-message" role="status"></p><div id="voucher-applied-host"></div><ul class="voucher-offers" id="voucher-offers"></ul></div>
      <div class="order-summary"><h3 style="font:700 15px Sora;margin-bottom:9px">Order summary</h3>${lines.map((item) => `<div class="summary-row"><span>${escapeHtml(item.product.name)} × ${item.quantity}</span><strong>${money(Number(item.product.sale_price_kobo ?? item.product.price_kobo) * item.quantity)}</strong></div>`).join('')}<div class="summary-row"><span>Product subtotal</span><strong>${money(subtotal)}</strong></div><div class="summary-row" id="voucher-summary-row" hidden><span>Voucher discount</span><strong id="voucher-summary">−${money(0)}</strong></div><div class="summary-row" id="delivery-summary-row"><span>Delivery fee</span><strong id="delivery-summary">${initialDelivery ? money(store.default_delivery_fee_kobo || 0) : money(0)}</strong></div><div class="summary-row total"><span>Order total</span><strong id="checkout-total">${money(subtotal + (initialDelivery ? Number(store.default_delivery_fee_kobo || 0) : 0))}</strong></div></div>
      <div id="turnstile-widget" style="margin:15px 0"></div><p id="checkout-error" class="form-error" role="alert"></p><button class="button button-dark full-width" type="submit" id="pay-button" disabled>Verify security check to continue</button><p class="store-terms">You will be taken to your payment provider's secure checkout. Your order is confirmed only after the payment has been verified.</p></form></div></div>`;
    setPage(html, { title: `Checkout | ${store.display_name} | GOKEYA`, description: 'Review your basket and complete secure payment.', path: '/checkout' });

    // Prefill from the signed-in profile (or auth metadata) but keep every
    // field editable so shoppers can still use a different delivery contact.
    const profile = state.profile || {};
    const meta = getUser()?.user_metadata || {};
    const prefill = {
      name: profile.full_name || profile.display_name || meta.full_name || '',
      phone: profile.phone_number || meta.phone_number || meta.phone || '',
      email: getUser()?.email || '',
    };
    if (prefill.name) $('#customer-name').value = prefill.name;
    if (prefill.phone) $('#customer-phone').value = prefill.phone;
    if (prefill.email) $('#customer-email').value = prefill.email;
    const referralFromUrl = new URL(location.href).searchParams.get('referral') || new URL(location.href).searchParams.get('referral_code') || '';
    if (referralFromUrl) $('#referral-code').value = referralFromUrl.slice(0, 40);

    const fulfilmentInputs = [...document.querySelectorAll('input[name="fulfilment"]')];
    let turnstileToken = '';
    const payButton = $('#pay-button');
    const errorBox = $('#checkout-error');

    /* ---------- Saved delivery addresses ---------- */
    const savedAddresses = await loadSavedAddresses();
    const addressSelect = $('#saved-address');
    const addressDetail = $('#address-detail');

    function applyAddress(address) {
      if (!address) return;
      if (address.full_name) $('#customer-name').value = address.full_name;
      if (address.phone) $('#customer-phone').value = address.phone;
      $('#address').value = [address.address_line1, address.address_line2].filter(Boolean).join(', ');
      $('#state').value = address.state || '';
      $('#lga').value = address.lga || '';
      if (address.postal_code) $('#landmark').value = address.postal_code;
      if (address.delivery_instructions) $('#delivery-note').value = address.delivery_instructions;
      addressDetail.textContent = [address.full_name, address.phone, address.address_line1, address.city, address.state]
        .filter(Boolean).join(' · ');
    }

    if (savedAddresses.length && addressSelect) {
      $('#address-picker').hidden = false;
      addressSelect.innerHTML = '<option value="">Use a new delivery address</option>'
        + savedAddresses.map((address, index) => `<option value="${index}">${escapeHtml(address.label || 'Delivery address')} — ${escapeHtml([address.address_line1, address.city, address.state].filter(Boolean).join(', '))}</option>`).join('');
      const defaultIndex = savedAddresses.findIndex((address) => address.is_default);
      const chosen = defaultIndex >= 0 ? defaultIndex : 0;
      addressSelect.value = String(chosen);
      applyAddress(savedAddresses[chosen]);
      addressSelect.addEventListener('change', () => {
        if (addressSelect.value === '') {
          addressDetail.textContent = 'Enter the delivery address below.';
          return;
        }
        const index = Number(addressSelect.value);
        if (!Number.isInteger(index) || index < 0 || index >= savedAddresses.length) {
          addressDetail.textContent = 'Enter the delivery address below.';
          return;
        }
        applyAddress(savedAddresses[index]);
      });
    } else if (addressDetail) {
      addressDetail.textContent = 'Add a delivery address in Account to check out faster next time.';
    }

    /* ---------- Voucher (the server is the authority) ---------- */
    let appliedVoucher = null;
    const voucherInput = $('#voucher-code');
    const voucherMessage = $('#voucher-message');
    const voucherApply = $('#voucher-apply');
    const voucherAppliedHost = $('#voucher-applied-host');
    const voucherOffers = $('#voucher-offers');
    const voucherSummaryRow = $('#voucher-summary-row');
    const voucherSummary = $('#voucher-summary');

    function friendlyVoucherError(message) {
      const text = String(message || '');
      if (/not found or expired/i.test(text)) return 'We could not apply this voucher. Check the code and its end date.';
      if (/usage limit reached/i.test(text)) return 'This voucher has reached its usage limit.';
      if (/customer has reached the usage limit/i.test(text)) return 'You have already used this voucher.';
      if (/minimum purchase/i.test(text)) {
        const amount = text.match(/([\d.]+)/);
        return amount ? `This voucher needs a minimum spend of ${money(Math.round(Number(amount[1]) * 100))}.` : 'This voucher needs a minimum spend.';
      }
      if (/not applicable/i.test(text)) return 'This voucher does not apply to the items in your bag.';
      return 'We could not apply this voucher. Please check the code and try again.';
    }

    function removeVoucher() {
      appliedVoucher = null;
      if (voucherInput) voucherInput.value = '';
      if (voucherAppliedHost) voucherAppliedHost.innerHTML = '';
      if (voucherMessage) { voucherMessage.textContent = 'Voucher removed.'; voucherMessage.className = 'voucher-message'; }
      updateTotals();
    }

    async function applyVoucher() {
      const code = String(voucherInput?.value || '').trim().toUpperCase();
      voucherMessage.textContent = '';
      voucherMessage.className = 'voucher-message';
      if (!code) { voucherMessage.textContent = 'Enter a voucher code first.'; voucherMessage.classList.add('err'); return; }
      if (appliedVoucher && appliedVoucher.code === code) { voucherMessage.textContent = 'That voucher is already applied.'; voucherMessage.classList.add('err'); return; }
      voucherApply.disabled = true;
      voucherApply.textContent = 'Checking…';
      try {
        // The discount is calculated by the database, never by this page.
        const result = await authedRpc('validate_coupon', {
          p_code: code,
          p_merchant_id: store.merchant_id,
          p_subtotal_kobo: subtotal,
          p_product_ids: lines.map((line) => line.product.product_id),
          p_category_ids: lines.map((line) => line.product.category_id).filter(Boolean),
          p_customer_user_id: getUser()?.id || null,
          p_customer_email: $('#customer-email').value.trim() || null,
          p_customer_phone: $('#customer-phone').value.trim() || null,
        });
        if (!result?.valid) {
          voucherMessage.textContent = friendlyVoucherError(result?.error);
          voucherMessage.classList.add('err');
          return;
        }
        appliedVoucher = {
          code: String(result.code || code),
          name: String(result.name || 'Voucher discount'),
          discountKobo: Number(result.discount_applied_kobo) || 0,
        };
        voucherInput.value = appliedVoucher.code;
        voucherMessage.textContent = `Voucher applied — you save ${money(appliedVoucher.discountKobo)}.`;
        voucherMessage.classList.add('ok');
        voucherAppliedHost.innerHTML = `<div class="voucher-applied"><div><strong>${escapeHtml(appliedVoucher.code)}</strong><small>${escapeHtml(appliedVoucher.name)}</small></div><button type="button" id="voucher-remove">Remove</button></div>`;
        $('#voucher-remove')?.addEventListener('click', removeVoucher);
        updateTotals();
      } catch (error) {
        voucherMessage.textContent = friendlyVoucherError(error.message);
        voucherMessage.classList.add('err');
      } finally {
        voucherApply.disabled = false;
        voucherApply.textContent = 'Apply voucher';
      }
    }

    voucherApply?.addEventListener('click', applyVoucher);
    voucherInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); applyVoucher(); }
    });
    // The voucher panel is ready: a code can be entered and applied.
    document.querySelector('.voucher-box')?.setAttribute('data-voucher-ready', 'true');

    // Voucher discovery: the active public offers for this store.
    try {
      const offers = await authedRest(`merchant_coupons?merchant_id=eq.${encodeURIComponent(store.merchant_id)}&select=coupon_id,code,name,description,discount_type,discount_value,min_purchase_kobo,expires_at,applies_to,usage_limit,usage_count,per_customer_limit&order=created_at.desc&limit=20`);
      // A voucher the customer can no longer use is not advertised.
      const redeemed = await loadCustomerRedemptions();
      const usable = (Array.isArray(offers) ? offers : []).filter((offer) => {
        const limit = Number(offer.usage_limit);
        if (Number.isFinite(limit) && limit > 0 && Number(offer.usage_count || 0) >= limit) return false;
        const perCustomer = Number(offer.per_customer_limit || 0);
        if (perCustomer > 0 && (redeemed.get(offer.coupon_id) || 0) >= perCustomer) return false;
        return true;
      });
      if (usable.length && voucherOffers) {
        voucherOffers.innerHTML = usable.map((offer) => {
          const value = offer.discount_type === 'percentage'
            ? `${Number(offer.discount_value) / 100}% off`
            : `${money(offer.discount_value)} off`;
          const minimum = Number(offer.min_purchase_kobo) > 0 ? ` · Min ${money(offer.min_purchase_kobo)}` : '';
          const scope = offer.applies_to === 'product' ? ' · Selected products'
            : offer.applies_to === 'category' ? ' · Selected categories' : '';
          return `<li><span><code>${escapeHtml(offer.code)}</code> — ${escapeHtml(offer.name || 'Store offer')} · ${escapeHtml(value)}${escapeHtml(minimum)}${escapeHtml(scope)}</span><button type="button" data-offer-code="${escapeHtml(offer.code)}">Use</button></li>`;
        }).join('');
        voucherOffers.querySelectorAll('[data-offer-code]').forEach((button) => {
          button.addEventListener('click', () => {
            voucherInput.value = button.dataset.offerCode;
            applyVoucher();
          });
        });
      }
    } catch (_) { /* offers are optional — a code can still be entered by hand */ }
    finally { voucherOffers?.setAttribute('data-offers-loaded', 'true'); }

    /* ---------- The payment methods the backend will accept ---------- */
    function renderPaymentMethods() {
      const host = $('#payment-methods');
      if (!host) return;
      const previous = $('input[name="payment-provider"]:checked')?.value || '';
      if (!options.providers.length) {
        host.innerHTML = '<p class="pay-method-empty">No payment method is taking payments right now. GOKEYA shows one as soon as a provider is enabled for this country and currency.</p>';
        return;
      }
      host.innerHTML = options.providers.map((provider, index) => `<label class="pay-method"><input type="radio" name="payment-provider" value="${escapeHtml(provider.provider)}" ${provider.provider === previous || (!previous && index === 0) ? 'checked' : ''}><span><strong>${escapeHtml(provider.displayName)}</strong><small>${escapeHtml(provider.methods.map(paymentMethodLabel).join(' · ') || 'Hosted checkout')}</small></span></label>`).join('');
    }

    async function refreshPaymentOptions() {
      const note = $('#payment-method-note');
      if (note) note.textContent = 'Checking the payment methods for this country and currency…';
      try {
        options = await fetchPaymentOptions({
          supabaseUrl: state.config.supabaseUrl,
          anonKey: state.config.supabaseAnonKey,
          countryCode,
          currency,
        });
        renderPaymentMethods();
        if (note) {
          note.textContent = options.providers.length
            ? ''
            : 'No payment method is taking payments for this country and currency right now.';
        }
      } catch (_) {
        if (note) note.textContent = 'We could not load the payment methods. Please refresh and try again.';
      }
    }

    $('#checkout-country')?.addEventListener('change', (event) => {
      countryCode = event.target.value;
      refreshPaymentOptions();
    });
    $('#checkout-currency')?.addEventListener('change', (event) => {
      currency = event.target.value;
      refreshPaymentOptions();
    });

    /* ---------- The Turnstile check every checkout must pass ---------- */
    const turnstile = loadTurnstile({
      siteKey: state.config.turnstileSiteKey,
      container: '#turnstile-widget',
      action: 'checkout',
      onToken: (token) => {
        turnstileToken = token;
        payButton.disabled = false;
        payButton.innerHTML = 'Continue to secure payment <span>→</span>';
      },
      onExpired: () => {
        turnstileToken = '';
        payButton.disabled = true;
        payButton.textContent = 'Complete security check';
      },
      onError: () => {
        turnstileToken = '';
        payButton.disabled = true;
        if (errorBox) errorBox.textContent = 'The security check could not load. Refresh the page and try again.';
      },
    });
    if (!state.config.turnstileSiteKey && errorBox) {
      errorBox.textContent = 'Secure checkout verification is not configured yet. Please contact the store and try again later.';
    }

    // Voucher controls are usable before optional offer discovery completes.
    // A declaration keeps their total updates available across that await.
    function updateTotals() {
      const method = $('input[name="fulfilment"]:checked')?.value || (store.delivery_enabled ? 'delivery' : 'pickup');
      const delivery = method === 'delivery';
      const deliveryFeeKobo = delivery ? Number(store.default_delivery_fee_kobo || 0) : 0;
      const discountKobo = appliedVoucher ? appliedVoucher.discountKobo : 0;
      const totalKobo = subtotal + deliveryFeeKobo - discountKobo;
      $('#delivery-fields').hidden = !delivery;
      $('#delivery-summary').textContent = money(deliveryFeeKobo);
      $('#delivery-summary-row').querySelector('span').textContent = delivery ? 'Delivery fee' : 'Pickup fee';
      voucherSummaryRow.hidden = discountKobo <= 0;
      voucherSummary.textContent = `−${money(discountKobo)}`;
      $('#checkout-total').textContent = money(totalKobo);
    }
    fulfilmentInputs.forEach((input) => input.addEventListener('change', updateTotals));
    updateTotals();

    $('#checkout-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.textContent = '';
      const method = $('input[name="fulfilment"]:checked')?.value || (store.delivery_enabled ? 'delivery' : 'pickup');
      const provider = $('input[name="payment-provider"]:checked')?.value || '';
      const name = $('#customer-name').value.trim(); const phone = $('#customer-phone').value.trim();
      const email = $('#customer-email').value.trim();
      if (!name || !phone) { errorBox.textContent = 'Enter your name and phone number to continue.'; return; }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errorBox.textContent = 'Enter a valid email address to receive your payment receipt.'; return; }
      if (method === 'delivery' && (!$('#address').value.trim() || !$('#state').value.trim() || !$('#lga').value.trim())) { errorBox.textContent = 'Enter your delivery address, State and LGA.'; return; }
      if (!provider) { errorBox.textContent = 'Choose a payment method to continue.'; return; }
      if (!turnstileToken) { errorBox.textContent = 'Complete the security check before continuing.'; return; }

      const deliveryFeeKobo = method === 'delivery' ? Number(store.default_delivery_fee_kobo || 0) : 0;
      const discountKobo = appliedVoucher ? appliedVoucher.discountKobo : 0;
      const totalKobo = subtotal + deliveryFeeKobo - discountKobo;

      // The payment provider takes whole naira, so a total with kobo cannot
      // be paid. The shopper is told before anything is sent.
      if (totalKobo % 100 !== 0) {
        errorBox.textContent = 'Checkout currently supports whole-naira totals only. Please adjust item prices or delivery fee.';
        return;
      }

      payButton.disabled = true; payButton.textContent = 'Preparing secure checkout…';
      try {
        // The same attempt id is reused when a shopper retries, so the server
        // replays the first result instead of charging twice.
        const checkoutAttemptId = sessionStorage.getItem('paxi-checkout-attempt') || createCheckoutAttemptId();
        sessionStorage.setItem('paxi-checkout-attempt', checkoutAttemptId);
        const result = await createPayment({
          supabaseUrl: state.config.supabaseUrl,
          anonKey: state.config.supabaseAnonKey,
          accessToken: getSession()?.access_token,
          payload: {
            provider,
            checkout_attempt_id: checkoutAttemptId,
            items: state.cart.items.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
            customer_full_name: name,
            customer_phone: phone,
            customer_email: email,
            fulfilment_method: method,
            house_address: method === 'delivery' ? $('#address').value.trim() : undefined,
            state: method === 'delivery' ? $('#state').value.trim() : undefined,
            lga: method === 'delivery' ? $('#lga').value.trim() : undefined,
            landmark: method === 'delivery' ? $('#landmark').value.trim() : undefined,
            delivery_note: $('#delivery-note').value.trim() || undefined,
            // The server re-validates the voucher and the referral code and
            // recalculates the discount, so the amount charged is never taken
            // from the browser.
            coupon_code: appliedVoucher?.code || undefined,
            referral_code: $('#referral-code')?.value.trim() || undefined,
            country_code: countryCode,
            currency,
            turnstile_token: turnstileToken,
          },
        });

        const reference = String(result?.public_reference || '');
        if (!reference || !result?.payment_link) {
          const error = new Error('The payment link is missing.');
          error.code = 'payment_link_missing';
          throw error;
        }
        // Only a hosted page on the provider's own domain is followed.
        if (!isAllowedPaymentLink(result.payment_link, result.provider)) {
          const error = new Error('We received an invalid payment link. Please contact support.');
          error.code = 'payment_link_invalid';
          throw error;
        }
        sessionStorage.setItem('paxi-last-order', JSON.stringify({
          reference,
          displayReference: `PAXI-${reference}`,
          phone,
          storeName: store.display_name,
          warnings: Array.isArray(result.warnings) ? result.warnings : [],
        }));
        rememberPaymentLink(reference, result.payment_link, result.provider);
        sessionStorage.removeItem('paxi-checkout-attempt');
        // The order now exists and its stock is reserved, so the bag is
        // emptied. Checking out again would create a second order.
        state.cart = null;
        saveCart();
        payButton.textContent = 'Opening your order…';
        navigate(`/payment-status?ref=${encodeURIComponent(reference)}`);
      } catch (error) {
        const ui = errorCodeToUiState(error.code);
        if (ui.state === 'not_signed_in') {
          redirectToSignIn(CHECKOUT_PATH, 'Your session has expired. Sign in again to complete your payment.');
          return;
        }
        if (ui.state === 'duplicate_prevention') {
          errorBox.textContent = 'This payment is already being prepared. Wait a moment before trying again, and do not start a second payment.';
        } else {
          errorBox.textContent = ui.message || error.message || 'Checkout failed. Please try again.';
        }
        if (ui.state === 'provider_unavailable') await refreshPaymentOptions();
        turnstile.reset();
        turnstileToken = '';
        payButton.disabled = true; payButton.textContent = 'Complete security check';
      }
    });
  } catch (error) {
    setPage(`<div class="page-wrap"><div class="empty-state"><strong>We could not load your checkout.</strong>${escapeHtml(error.message)}<p><a class="text-link" href="/">Continue shopping →</a></p></div></div>`, { title: 'Checkout unavailable | GOKEYA', description: 'Your checkout is unavailable.', path: '/checkout' });
  }
}

async function renderOrderTrack(reference = '') {
  const html = `<div class="page-wrap"><div class="page-head"><span class="eyebrow">ORDER UPDATES</span><h1>Track your order.</h1><p>Enter the order reference and the phone number used at checkout.</p></div><div class="form-card"><form id="order-track-form"><div class="field"><label for="order-reference">Order reference</label><input id="order-reference" required value="${escapeHtml(reference)}" placeholder="PAXI-…"></div><div class="field"><label for="order-phone">Checkout phone number</label><input id="order-phone" required inputmode="tel" placeholder="Your phone number"></div><p id="track-error" class="form-error" role="alert"></p><button class="button button-dark full-width" type="submit">Find my order <span>→</span></button></form><div id="track-result"></div></div></div>`;
  setPage(html, { title: 'Track your order | GOKEYA', description: 'Check your GOKEYA order and fulfilment updates.', path: '/order-track' });
  $('#order-track-form').addEventListener('submit', async (event) => {
    event.preventDefault(); $('#track-error').textContent = ''; $('#track-result').innerHTML = '<p class="status-line">Looking up your order…</p>';
    try {
      const order = await rpc('lookup_public_order', { p_public_reference: $('#order-reference').value.trim(), p_customer_phone: $('#order-phone').value.trim() });
      if (!order) throw new Error('We could not find an order matching those details. Check your reference and phone number.');
      const paidStatuses = new Set(['paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered']);
      if (paidStatuses.has(order.status)) {
        const tracked = JSON.parse(localStorage.getItem('paxi-tracked-purchases') || '[]');
        if (!tracked.includes(order.public_reference)) {
          trackEvent('purchase', { transaction_id: order.public_reference, value: Number(order.total_kobo) / 100, currency: 'NGN' });
          if (marketingConsent()) localStorage.setItem('paxi-tracked-purchases', JSON.stringify([...tracked, order.public_reference].slice(-100)));
        }
      }
      const items = (order.items || []).map((item) => `<div class="summary-row"><span>${escapeHtml(item.product_name)} × ${Number(item.quantity)}</span><strong>${money(item.line_total_kobo)}</strong></div>`).join('');
      const events = (order.events || []).map((item) => `<li><strong>${escapeHtml(String(item.next_status || '').replaceAll('_', ' '))}</strong>${item.reason ? ` — ${escapeHtml(item.reason)}` : ''}<small>${item.created_at ? new Date(item.created_at).toLocaleString('en-NG') : ''}</small></li>`).join('');
      $('#track-result').innerHTML = `<div class="track-result"><span class="status-chip">${escapeHtml(String(order.status).replaceAll('_', ' ').toUpperCase())}</span><h3 style="margin-top:14px">${escapeHtml(order.public_reference)}</h3><p style="font-size:11px;color:var(--muted)">${escapeHtml(order.merchant_name)} · ${escapeHtml(order.fulfilment_method)} · ${money(order.total_kobo)}</p><div class="order-summary">${items}<div class="summary-row total"><span>Order total</span><strong>${money(order.total_kobo)}</strong></div></div>${order.fulfilment_method === 'delivery' ? `<p><a class="text-link" href="/delivery-track?ref=${encodeURIComponent(order.public_reference)}">Follow package milestones and courier movement →</a></p><p class="store-terms">Live location requires sign-in to the account that placed the order.</p>` : ''}<h3>Order activity</h3><ul class="event-list">${events || '<li>Order received. Updates will appear here.</li>'}</ul></div>`;
    } catch (error) { $('#track-result').innerHTML = ''; $('#track-error').textContent = error.message; }
  });
}

/**
 * The page the payment provider sends the shopper back to.
 *
 * A browser return is not proof of a payment, so this page never says the
 * payment succeeded. It carries the order reference to the payment status
 * screen, which asks the backend what it knows.
 */
function renderPaymentResult() {
  const txRef = new URL(location.href).searchParams.get('tx_ref') || '';
  const reference = normaliseReference(txRef);
  const statusHref = reference ? `/payment-status?ref=${encodeURIComponent(reference)}` : '/payment-status';
  const html = `<div class="page-wrap"><div class="page-head"><span class="eyebrow">PAYMENT UPDATE</span><h1>We are checking your payment.</h1><p>Your browser return does not confirm a payment. GOKEYA verifies every transaction directly with the payment provider before it records an order as paid.</p></div><div class="form-card"><div class="order-summary"><strong>Order reference</strong><div style="font:800 20px Sora;margin-top:8px">${escapeHtml(reference ? `PAXI-${reference}` : 'Not available')}</div><p class="store-terms">Keep this reference. The payment status screen asks GOKEYA what it has recorded.</p></div><a class="button button-dark full-width" href="${statusHref}">Check the payment status <span>→</span></a><p style="font-size:11px;color:var(--muted);margin:16px 0 0">Please do not pay again just because this page says the payment is being checked.</p></div></div>`;
  setPage(html, { title: 'Payment update | GOKEYA', description: 'Check the status of your GOKEYA payment and order.', path: '/payment-result' });
  if (reference) {
    // Take the shopper straight to the record the backend holds.
    setTimeout(() => { location.replace(statusHref); }, 1200);
  }
}

function renderMerchantInfo() {
  applyPortalShell(true);
  setPage(merchantJoinMarkup(), { title: 'Merchant joining | GOKEYA', description: 'Sign in to your existing merchant account or learn about business onboarding.', path: '/join/merchant' });
}

/** Client-side navigation used by auth/account flows. */
async function navigate(path) {
  const target = String(path || '/');
  // The existing merchant application owns its mounted routes and lifecycle.
  // Do not render a second merchant dashboard inside the customer SPA.
  const url = new URL(target, location.origin);
  if (url.origin === location.origin && isMerchantWorkspacePath(url.pathname)) {
    location.assign(url.href);
    return;
  }
  history.pushState(null, '', target);
  await renderRoute();
  const hash = new URL(target, location.origin).hash;
  if (hash) {
    const anchor = document.querySelector(hash);
    if (anchor) anchor.scrollIntoView({ behavior: state.lenis ? 'smooth' : 'auto', block: 'start' });
  }
}

/** Route dispatcher, callable on first load and after navigate(). */
async function renderRoute() {
  if (state.dashboardController) { try { state.dashboardController.destroy(); } catch (_) {} state.dashboardController = null; }
  if (state.adminController) { try { state.adminController.destroy(); } catch (_) {} state.adminController = null; }
  if (state.ratingsController) { try { state.ratingsController.destroy(); } catch (_) {} state.ratingsController = null; }
  if (state.discovery) { try { state.discovery.destroy(); } catch (_) {} state.discovery = null; }
  if (state.categoriesController) { try { state.categoriesController.destroy(); } catch (_) {} state.categoriesController = null; }
  if (state.wishlistController) { try { state.wishlistController.destroy(); } catch (_) {} state.wishlistController = null; }
  if (state.paymentController) { try { state.paymentController.destroy(); } catch (_) {} state.paymentController = null; }
  if (state.receiptController) { try { state.receiptController.destroy(); } catch (_) {} state.receiptController = null; }
  if (state.courierController) { try { state.courierController.destroy(); } catch (_) {} state.courierController = null; }
  if (state.portalShareController) { state.portalShareController.destroy(); state.portalShareController = null; }
  const path = decodeURIComponent(location.pathname);
  const next = new URL(location.href).searchParams.get('next') || '';
  // Also retain the delivery/merchant shell on the existing shared-account
  // sign-in and registration screens when they have a portal return path.
  applyPortalShell(Boolean(portalSurfaceForLocation(location)));
  delete document.documentElement.dataset.portalLoading;

  if (path === '/login') renderLogin();
  else if (COURIER_PATHS.includes(path)) {
    applyPortalShell(true);
    setPage('<div id="courier-root"></div>', { title: 'Courier dashboard | GOKEYA', description: 'Apply to deliver with GOKEYA, complete your identity checks and manage your deliveries.', path: '/courier' });
    state.courierController = renderCourierPortal($('#courier-root'), { supabaseUrl: state.config.supabaseUrl, anonKey: state.config.supabaseAnonKey, getSession, getUser, navigate, signOut });
    await state.courierController.ready;
  }
  else if (path === '/join/customer') {
    setPage(customerJoinMarkup(), { title: 'Join GOKEYA', description: 'Create your customer account or explore the marketplace.', path });
    state.portalShareController = mountJoinShares($('#app'));
    await state.portalShareController.ready;
  }
  else if (path === '/share') {
    setPage(joinLinksMarkup(), { title: 'Share GOKEYA', description: 'Share the public GOKEYA customer joining page.', path });
    state.portalShareController = mountJoinShares($('#app'));
    await state.portalShareController.ready;
  }
  else if (path === '/admin/join-links') {
    if (!await openStaffWorkspace('Share joining links')) return;
    setPage(joinLinksMarkup({ staff: true }), { title: 'Share joining links | GOKEYA admin', path });
    state.portalShareController = mountJoinShares($('#app'));
    await state.portalShareController.ready;
  }
  else if (path === '/delivery-track') {
    const params = new URL(location.href).searchParams;
    const ref = params.get('ref') || '';
    if (!isSignedIn()) { redirectToSignIn(`/delivery-track?ref=${encodeURIComponent(ref)}`, 'Sign in to the account that placed this order to view courier movement.'); return; }
    setPage('<div id="courier-tracking-root"></div>', { title: 'Delivery progress | GOKEYA', description: 'Private, consent-based package and courier updates.', path: '/delivery-track' });
    state.courierController = renderCourierTracking($('#courier-tracking-root'), { supabaseUrl: state.config.supabaseUrl, anonKey: state.config.supabaseAnonKey, getSession }, { publicReference: ref });
    await state.courierController.ready;
  }
  else if (path === '/admin/couriers') {
    if (!await openStaffWorkspace('Courier KYC')) return;
    setPage('<div class="page-wrap"><a class="text-link" href="/admin">← Admin control centre</a><div id="courier-review-root"></div></div>', { title: 'Courier KYC | GOKEYA admin', path: '/admin/couriers' });
    state.courierController = renderCourierReview($('#courier-review-root'), { supabaseUrl: state.config.supabaseUrl, anonKey: state.config.supabaseAnonKey, getSession });
    await state.courierController.ready;
  }
  else if (path === '/merchant/login') { applyPortalShell(true); await openPortalLogin('merchant'); }
  else if (path === '/admin/login') { applyPortalShell(true); await openPortalLogin('admin'); }
  else if (path === '/register') renderRegister();
  else if (path === '/forgot-password') renderForgotPassword();
  else if (path === '/reset-password') renderResetPassword();
  else if (path === '/username-setup') renderUsernameSetup();
  else if (path === '/account/closed') renderAccountClosed();
  else if (path === '/account') {
    // The wishlist has its own screen now. The old address still works: it
    // redirects to /wishlist so an old bookmark or a shared link lands in the
    // right place instead of an empty account section.
    const section = new URL(location.href).searchParams.get('section') || '';
    if (section === 'wishlist') {
      history.replaceState(null, '', '/wishlist');
      await renderWishlistPage();
      return;
    }
    if (!isSignedIn()) { redirectToSignIn('/account', 'Please sign in to view your account.'); return; }
    await openCustomerDashboard();
  }
  else if (path === '/help') {
    setPage(helpPageMarkup({ topic: new URL(location.href).searchParams.get('topic') || '' }), { title: 'Help & guides | GOKEYA', description: 'Practical help with orders, payments, account access and joining the right workspace.', path: '/help' });
  }
  else if (path === '/support') renderSupport();
  else if (path === '/merchant/products/review' || path === '/admin/products/review') {
    if (!isSignedIn()) { renderLogin('Please sign in to review products.'); return; }
    // The staff address is a staff workspace: it uses the staff portal shell
    // and the same backend guard as the control centre, so a shopper can never
    // land inside a staff page and a staff member never sees the shopping
    // chrome around a staff tool.
    if (path === '/admin/products/review') {
      const allowed = await openStaffWorkspace('Product approvals');
      if (!allowed) return;
    }
    const root = $('#app');
    root.innerHTML = '<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>';
    await renderProductReview(root, {
      supabaseUrl: state.config.supabaseUrl,
      anonKey: state.config.supabaseAnonKey,
      navigate,
      toast,
      money,
      escapeHtml,
      getUser,
      getSession,
      // The staff address already passed the backend staff guard, so the role
      // is known here. The workspace is never left to a second network probe:
      // a dropped probe must not show a staff member the merchant view.
      isAdmin: path === '/admin/products/review',
      isStaff: (role) => path === '/admin/products/review',
    });
  }
  else if (path === '/reviews' || path === '/admin/reviews') {
    if (!isSignedIn()) { navigate(`/login?next=${encodeURIComponent(path)}`); return; }
    if (path === '/admin/reviews') {
      const allowed = await openStaffWorkspace('Reviews');
      if (!allowed) return;
    }
    const root = $('#app');
    root.innerHTML = '<div class="auth-wrap"><div class="auth-card"><div class="loading-skeleton"></div></div></div>';
    await renderProductReviews(root, {
      supabaseUrl: state.config.supabaseUrl,
      anonKey: state.config.supabaseAnonKey,
      navigate, toast, money, escapeHtml, getUser, getSession,
      isAdmin: path === '/admin/reviews',
      isStaff: (role) => path === '/admin/reviews',
    });
  }
  else if (path === '/admin' || path === '/admin/dashboard') await openAdminDashboard();
  else if (path === '/merchant/dashboard') await openMerchantDashboard();
  else if (path === '/discover') await renderDiscover();
  else if (path === '/categories') await renderCategories();
  else if (path === '/wishlist') await renderWishlistPage();
  else if (path.startsWith('/store/')) await renderStore(path.split('/')[2] || '');
  else if (path.startsWith('/product/')) await renderProduct(path.split('/')[2] || '');
  else if (path === '/checkout') {
    // Browsing is public, ordering is not. Remember the checkout intent so a
    // successful sign-in (password, email verification or OAuth) returns here
    // with the bag untouched.
    if (!isSignedIn()) {
      rememberCheckoutIntent(CHECKOUT_PATH);
      redirectToSignIn(CHECKOUT_PATH, 'Sign in or create an account to place your order. Your bag has been saved.');
      return;
    }
    await renderCheckout();
  }
  else if (path === '/order-track') await renderOrderTrack(new URL(location.href).searchParams.get('ref') || '');
  else if (path === '/payment-status') {
    // The payment status screen reads the record the backend holds. It is
    // public, because a shopper may come back from a provider on a device
    // where the session has expired.
    const params = new URL(location.href).searchParams;
    state.paymentController = renderPaymentStatus({
      supabaseUrl: state.config.supabaseUrl,
      anonKey: state.config.supabaseAnonKey,
      getSession,
      getUser,
      setPage,
      money,
      escapeHtml,
      toast,
      navigate,
      reference: params.get('ref') || '',
      phone: params.get('phone') || '',
    });
    await state.paymentController.ready;
  }
  else if (path.startsWith('/receipt/')) {
    const reference = path.split('/')[2] || '';
    state.receiptController = renderReceipt({
      supabaseUrl: state.config.supabaseUrl,
      anonKey: state.config.supabaseAnonKey,
      getSession,
      getUser,
      setPage,
      money,
      escapeHtml,
      toast,
      navigate,
      reference,
      phone: new URL(location.href).searchParams.get('phone') || '',
    });
    await state.receiptController.ready;
  }
  else if (path === '/payment-result') renderPaymentResult();
  else if (path === '/merchant' || path === '/join/merchant') renderMerchantInfo();
  else if (path === '/privacy' || path === '/terms' || path === '/shipping-returns') {
    const titles = { '/privacy': 'Privacy policy', '/terms': 'Terms of service', '/shipping-returns': 'Shipping and returns' };
    const privacyControls = path === '/privacy'
      ? '<div style="margin-top:20px"><button class="button button-dark" id="manage-consent" type="button">Manage analytics and advertising preferences</button><p class="store-terms">You can withdraw optional analytics and advertising consent here. The page will reload so tracking scripts stop running.</p></div>'
      : '';
    setPage(`<div class="page-wrap"><div class="empty-state"><strong>${titles[path]}</strong>Approved policy content is pending owner review. Do not treat this placeholder as a final legal notice or customer policy. For questions, contact <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a>.${privacyControls}</div></div>`, { title: `${titles[path]} | GOKEYA`, description: `${titles[path]} for GOKEYA.`, path });
    $('#manage-consent')?.addEventListener('click', () => { localStorage.removeItem('paxi-marketing-consent'); location.reload(); });
  } else if (path === '/') await renderHome();
  else {
    // Any other address is a genuine 404. The client renders it so the header,
    // search and navigation still work.
    setPage(`<div class="page-wrap"><div class="empty-state"><strong>Page not found</strong><p>We could not find that page. It may have been moved, or the link may be incorrect.</p><p><a class="text-link" href="/discover">Continue shopping →</a></p></div></div>`, { title: 'Page not found | GOKEYA', description: 'The page you are looking for does not exist.', path });
  }

  // Mount the Shop by Market carousel on any page that contains its mount point.
  const carouselMount = document.getElementById('market-carousel');
  if (carouselMount) mountMarketCarousel(carouselMount, { navigate, toast });

  // Mount the animated Shop with Confidence presentation.
  const trustMount = document.getElementById('trust-mount');
  if (trustMount) mountTrustSection(trustMount);

  // Return-path handling belongs to the auth screens. Other routes manage
  // their own guards above, so this cannot bounce /checkout or /account.
  if (next && isSignedIn() && (path === '/login' || path === '/register')) {
    const destination = safeDestination(next);
    if (destination) navigate(destination);
  }
}

async function start() {
  applyPortalShell(Boolean(portalSurfaceForLocation(location)));
  $('#year') && ($('#year').textContent = String(new Date().getFullYear()));
  updateCartCount();
  try { await loadConfig(); }
  catch (error) {
    setPage(`<div class="page-wrap"><div class="empty-state"><strong>GOKEYA is being configured.</strong>${escapeHtml(error.message)}<p>Please check your connection and try again, or contact the site administrator at <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a>.</p><p><a class="text-link" href="${location.pathname}">Try again →</a></p></div></div>`, { title: 'Configuration required | GOKEYA', description: 'GOKEYA is being configured.', path: location.pathname });
    return;
  }

  // Configure Supabase Auth (same backend, no second project)
  const callback = configureAuth({
    url: state.config.supabaseUrl,
    anonKey: state.config.supabaseAnonKey,
    redirectTo: `${location.origin}/account`,
  });
  // An OAuth redirect returns with a session but without emitting an auth
  // change to the listeners registered below, so capture its return intent.
  const oauthIntent = callback?.success ? consumeCheckoutIntent() : '';

  renderAuthHeader();
  onAuthStateChange(() => { renderAuthHeader(); if (isSignedIn() && !state.profile) loadProfile(); });
  if (callback?.error) toast(callback.error, 'error');
  // Ensure the profile is ready on a fresh reload before checkout prefill runs.
  if (isSignedIn() && !state.profile) await loadProfile();

  // Initialize motion system (non-blocking)
  ensureMotion().then(() => {
    initHeaderScroll();
    initButtonMagnetic();
    initQuantityButtons();
    initSearchAnimation();
    if (!state.motionInitialized || window.matchMedia('(prefers-reduced-motion: reduce)').matches) initFallbackReveals();
  });

  showConsentBanner();
  await renderRoute();
  if (oauthIntent) navigate(oauthIntent);

  // Delegated cart handlers survive auth-header re-renders.
  document.addEventListener('click', async (event) => {
    const opener = event.target.closest('#open-cart, #mobile-cart-open, #mobile-cart-open-customer');
    if (opener) {
      const dialog = $('#cart-dialog');
      if (dialog && !dialog.open) dialog.showModal();
      await renderCartDialog();
      return;
    }
    if (event.target.closest('#close-cart')) { $('#cart-dialog')?.close(); }
    if (event.target.closest('[data-bag-retry]')) { await renderCartDialog(); return; }
    if (event.target.closest('[data-bag-browse]')) $('#cart-dialog')?.close();
    const menuBtn = event.target.closest('#mobile-menu-open');
    if (menuBtn) {
      const menu = $('#mobile-menu');
      if (menu) {
        menu.hidden = !menu.hidden;
        menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
      }
      return;
    }
    if (event.target.closest('#mobile-menu a') || (event.target.tagName === 'A' && location.pathname === '/')) {
      const menu = $('#mobile-menu');
      if (menu) { menu.hidden = true; $('#mobile-menu-open')?.setAttribute('aria-expanded', 'false'); }
    }
  });
  $('#cart-checkout')?.addEventListener('click', (event) => {
    if (!state.cart || event.currentTarget.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
    // Same-origin checkout navigation keeps this document alive. Close the
    // modal so it cannot cover the checkout or its sign-in gate.
    $('#cart-dialog')?.close();
  });
  document.addEventListener('click', (event) => {
    // Category tiles apply a real category or search filter, then scroll to results.
    const tile = event.target.closest('.category-card');
    if (tile) {
      const category = tile.dataset.category || '';
      const search = tile.dataset.search || '';
      if (state.discovery) {
        // A new category starts a fresh result set: the old price, offer and
        // rating filters are cleared so the shopper sees that category.
        state.discovery.apply({ search, category, minPrice: null, maxPrice: null, onSale: false, minRating: null });
      } else {
        const nextUrl = new URL(location.href);
        writeCatalogFilters(nextUrl.searchParams, { search, category });
        history.replaceState(null, '', nextUrl);
      }
      document.getElementById('discover')?.scrollIntoView({ behavior: state.lenis ? 'smooth' : 'auto', block: 'start' });
      return;
    }
    const add = event.target.closest('.add-to-cart');
    if (add) { addProduct(add.dataset.productId).catch(err => console.error('addProduct failed', err)); return; }
    const wish = event.target.closest('[data-wishlist-id]');
    if (wish) { toggleWishlist(wish.dataset.wishlistId, wish); return; }
    const qty = event.target.closest('[data-qty]');
    if (qty) updateCartQuantity(qty.dataset.productId, Number(qty.dataset.qty));
  });

  // Header search runs inside the application instead of leaving the page.
  $('#header-search')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#header-search-input');
    const query = String(input?.value || '').trim();
    navigate(query ? `/discover?q=${encodeURIComponent(query)}` : '/discover');
  });

  // Same-origin links stay inside the customer application so the browser
  // back button, the address bar and the tab bar always agree.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
    let target;
    try { target = new URL(href, location.origin); } catch (_) { return; }
    if (target.origin !== location.origin) return;
    if (isMerchantWorkspacePath(target.pathname)) return;
    // A pure anchor jump on the current page is left to the browser.
    if (target.pathname === location.pathname && target.search === location.search && target.hash && target.hash !== '#discovery-facets') return;
    event.preventDefault();
    navigate(target.pathname + target.search + target.hash);
  });

  window.addEventListener('popstate', () => { renderAuthHeader(); renderRoute(); });
}

start().catch((error) => {
  console.error('GOKEYA page failed to load', error);
  const root = $('#app');
  if (root) root.innerHTML = '<div class="page-wrap"><div class="empty-state"><strong>Something went wrong.</strong>Please refresh the page and try again.</div></div>';
});
