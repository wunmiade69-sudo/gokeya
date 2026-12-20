import { createProductImages } from './product-images.js';
import { createAnalytics } from './analytics.js';
import { financialSplitMarkup } from './finance-view.js';
import { uploadToBucket, safeFileName } from './storage.js';
import { mountDialog } from './dialog.js';
import { mountCourierSelector } from './courier-selector.js';
import { merchantMountPath, merchantRoutePath, merchantHref, normalizeMerchantLinks } from './paths.js';

const workspaceMount = merchantMountPath(location.pathname);

const SESSION_KEY = 'paxi-merchant-session';
const SUPPORT_EMAIL = 'paxisupport@gmail.com';
const state = {
  config: null,
  user: null,
  merchant: null,
  currentRoute: '/',
  products: [],
  categories: [],
  session: (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } })(),
};

let productImagesView = null;
let analyticsView = null;

// Route epoch. Every route change invalidates the render that is in flight,
// so a slow response from a page the merchant has already left can never
// replace the page they are looking at now.
let routeEpoch = 0;

const NAV_ROUTES = [
  { path: '/dashboard', label: 'Dashboard', icon: '📊' },
  { path: '/store', label: 'Store', icon: '🏪' },
  { path: '/products', label: 'Products', icon: '📦' },
  { path: '/orders', label: 'Orders', icon: '🧾' },
  { path: '/finance', label: 'Finance', icon: '💳' },
  { path: '/coupons', label: 'Coupons', icon: '🎟️' },
  { path: '/referrals', label: 'Referrals', icon: '🔗' },
  { path: '/analytics', label: 'Analytics', icon: '📈' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
  { path: '#product-review', label: 'Product review', icon: '✅', external: true },
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const money = (kobo) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 2,
}).format((Number(kobo) || 0) / 100);
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const formatDate = (iso) => new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
// A moment that is not there is shown as a dash, never as an invalid date.
const formatWhen = (iso) => (iso ? formatDate(iso) : '—');
// The forms work in naira; the tables store kobo. Convert exactly once, on
// the way into a form and on the way out. Nothing else touches money.
const koboToNaira = (kobo) => (kobo === null || kobo === undefined || kobo === '' ? '' : Number(kobo) / 100);
// A timestamp the database returns is not a value a datetime-local input
// accepts, so it is trimmed to the form the browser expects.
const toDateTimeLocal = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const supportLink = () => `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;

// The marketplace lives on a different origin from this standalone dashboard.
// Prefer the configured URL; fall back to the local main site (8788) in dev,
// then to this origin when both apps are deployed under the same domain.
function customerSiteBase() {
  const configured = String(state.config?.customerSiteUrl || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(configured)) return configured;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    const port = location.port === '8789' ? '8788' : location.port;
    return `${location.protocol}//${location.hostname}${port ? `:${port}` : ''}`;
  }
  return location.origin;
}

function customerSiteUrl(path = '') {
  return `${customerSiteBase()}/${String(path).replace(/^\/+/, '')}`;
}

// Unapproved merchants keep access to their dashboard data, but they cannot
// sell on the marketplace. The backend enforces this; the UI states it clearly.
function sellingBlockedNotice(merchant) {
  const status = merchant?.verification_status || 'draft';
  if (status === 'approved') return '';
  const label = VERIFICATION_LABELS[status] || status;
  return `<div class="notice warning"><strong>Your store is not live yet (${escapeHtml(label)}).</strong> You can manage your data here, but products will not appear in the marketplace until GOKEYA completes verification. Questions? ${supportLink()}.</div>`;
}

function loadingPage(title, cards = 4) {
  setPage(`
    <div class="dashboard-page">
      <div class="page-header"><h1>${escapeHtml(title)}</h1></div>
      <div class="stats-grid">${Array.from({ length: cards }, () => '<div class="skeleton skeleton-stat"></div>').join('')}</div>
      <div class="skeleton skeleton-panel"></div>
    </div>
  `, { title });
}

function emptyState(message, action = '') {
  return `<div class="empty-state"><span class="empty-icon">◌</span><p>${message}</p>${action}</div>`;
}

const VERIFICATION_STEPS = [
  { key: 'draft', label: 'Account created' },
  { key: 'submitted', label: 'Application submitted' },
  { key: 'under_review', label: 'Under review' },
  { key: 'approved', label: 'Approved' },
];

const VERIFICATION_LABELS = {
  draft: 'Draft', submitted: 'Submitted', under_review: 'Under review',
  needs_more_information: 'More information needed', approved: 'Approved',
  rejected: 'Rejected', suspended: 'Suspended', expired: 'Expired',
};

function verificationProgress(merchant) {
  const status = merchant?.verification_status || 'draft';
  const label = VERIFICATION_LABELS[status] || status;
  const isProblem = ['rejected', 'suspended', 'expired', 'needs_more_information'].includes(status);
  const completedCount = status === 'approved' ? 4 : status === 'under_review' ? 3 : status === 'submitted' ? 2 : 1;
  return `
    <section class="section-card verification-card ${isProblem ? 'verification-problem' : ''}">
      <div class="section-header"><h2>Verification progress</h2><span class="status-badge ${status === 'approved' ? 'approved' : isProblem ? 'rejected' : 'pending'}">${escapeHtml(label)}</span></div>
      ${isProblem ? `<div class="notice">${status === 'approved' ? '' : `Your application needs attention (${escapeHtml(label)}). Check the GOKEYA app for details or contact support at ${supportLink()}.`}</div>` : ''}
      <ol class="progress-steps">
        ${VERIFICATION_STEPS.map((step, index) => `
          <li class="${index + 1 < completedCount || status === 'approved' ? 'done' : index + 1 === completedCount ? 'current' : ''}">
            <span class="step-dot">${index + 1}</span><span>${step.label}</span>
          </li>
        `).join('')}
      </ol>
      ${status === 'approved' ? '<p class="form-hint">Your store is live. Branding changes appear on your storefront.</p>' : '<p class="form-hint">Complete your merchant verification in the GOKEYA mobile app to publish your store. Need help? ' + supportLink() + '.</p>'}
    </section>
  `;
}

function isLowStock(product) {
  const stock = Number(product.stock_quantity) || 0;
  const reserved = Number(product.reserved_quantity) || 0;
  const threshold = Number(product.low_stock_threshold);
  const limit = Number.isFinite(threshold) ? threshold : 5;
  return Math.max(0, stock - reserved) <= limit;
}

function toast(message, type = 'info') {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast show ${type}`;
  window.clearTimeout(toast.timeout);
  toast.timeout = window.setTimeout(() => el.classList.remove('show'), 3000);
}

/**
 * Reads the public configuration the portal needs.
 *
 * The request is given a time limit, so a connection that never completes
 * cannot leave the merchant looking at a blank page. A timeout is reported in
 * the same words as any other network failure.
 */
async function loadConfig() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response;
  try {
    response = await fetch(`${workspaceMount}/api/config`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (error) {
    const message = String(error?.message || '').toLowerCase();
    if (error instanceof TypeError || error?.name === 'AbortError'
      || message.includes('failed to fetch') || message.includes('networkerror')
      || message.includes('load failed') || message.includes('network request failed')
      || message.includes('aborted')) {
      throw new Error('We could not reach GOKEYA. Check your connection and try again.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
  const config = await response.json().catch(() => ({}));
  if (!response.ok || !config.supabaseUrl || !config.supabaseAnonKey) {
    throw new Error(config.error || 'Dashboard not configured.');
  }
  state.config = config;
}

function authHeaders(extra = {}) {
  const token = state.session?.access_token || state.config?.supabaseAnonKey;
  return {
    apikey: state.config.supabaseAnonKey,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra,
  };
}

function saveSession(session) {
  state.session = session || null;
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

async function rpc(name, params = {}) {
  const response = await fetch(`${state.config.supabaseUrl}/rest/v1/rpc/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(params),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.message || payload?.hint || 'Request failed.');
  return payload;
}

async function supabaseRequest(method, path, body = null) {
  const response = await fetch(`${state.config.supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: authHeaders({ Prefer: 'return=representation' }),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(err.message || err.hint || 'Request failed');
  }
  if (response.status === 204) return null;
  return response.json();
}

async function getSession() {
  if (!state.session?.access_token) return null;
  const response = await fetch(`${state.config.supabaseUrl}/auth/v1/user`, {
    headers: authHeaders(),
  });
  if (!response.ok) { saveSession(null); return null; }
  const user = await response.json();
  // Callers expect a session-shaped object with a `user` property.
  return user?.id ? { ...state.session, user } : null;
}

async function signOut() {
  try {
    await fetch(`${state.config.supabaseUrl}/auth/v1/logout`, {
      method: 'POST',
      headers: authHeaders(),
    });
  } catch (_) {}
  saveSession(null);
  state.user = null;
  state.merchant = null;
  navigate('/login');
}

function setPage(html, { title } = {}) {
  const root = $('#app');
  root.innerHTML = html;
  normalizeMerchantLinks(root, workspaceMount);
  root.querySelectorAll('.table-responsive').forEach((table, index) => {
    table.tabIndex = 0;
    table.setAttribute('role', 'region');
    table.setAttribute('aria-label', table.closest('.section-card')?.querySelector('h2,h3')?.textContent || `Scrollable records ${index + 1}`);
  });
  if (title) document.title = `${title} | GOKEYA Merchant Portal`;
  window.scrollTo(0, 0);
}

function renderNav() {
  const markup = NAV_ROUTES.map((r) => {
    if (r.external) {
      const href = customerSiteUrl('/merchant/products/review');
      return `<a href="${escapeHtml(href)}" class="nav-link" data-external="1" data-customer-link="merchant/products/review" target="_blank" rel="noopener noreferrer">
        <span class="nav-icon">${r.icon}</span> <span class="nav-label">${r.label}</span>
      </a>`;
    }
    return `
    <a href="${r.path}" class="nav-link ${state.currentRoute.startsWith(r.path) ? 'active' : ''}" data-path="${r.path}" aria-current="${state.currentRoute.startsWith(r.path) ? 'page' : 'false'}">
      <span class="nav-icon">${r.icon}</span> <span class="nav-label">${r.label}</span>
    </a>
  `;
  }).join('');
  const desktop = $('#desktop-nav');
  const mobile = $('#mobile-nav');
  if (desktop) desktop.innerHTML = markup;
  if (mobile) {
    mobile.innerHTML = `<div class="mobile-nav-head"><strong>Menu</strong><button type="button" class="mobile-nav-close" data-menu-close aria-label="Close navigation menu">✕</button></div>` + markup;
  }
  if (desktop) normalizeMerchantLinks(desktop, workspaceMount);
  if (mobile) normalizeMerchantLinks(mobile, workspaceMount);
}

let menuBackground = [];
function setMenu(open) {
  const drawer = $('#mobile-nav');
  const backdrop = $('#nav-backdrop');
  const toggle = $('#menu-toggle');
  const wasOpen = drawer?.classList.contains('open');
  drawer?.classList.toggle('open', !!open);
  if (drawer) {
    drawer.inert = !open;
    drawer.setAttribute('aria-hidden', String(!open));
  }
  if (open && !wasOpen) {
    menuBackground = [$('.dashboard-header'), $('#app'), $('.dashboard-footer')].filter(el => el && !el.inert);
    menuBackground.forEach(el => { el.inert = true; });
    requestAnimationFrame(() => drawer?.querySelector('[data-menu-close]')?.focus({ preventScroll: true }));
  } else if (!open && wasOpen) {
    menuBackground.forEach(el => { el.inert = false; });
    menuBackground = [];
    toggle?.focus({ preventScroll: true });
  }
  if (backdrop) {
    backdrop.hidden = !open;
    backdrop.classList.toggle('show', !!open);
  }
  toggle?.setAttribute('aria-expanded', String(!!open));
  toggle?.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  document.body.classList.toggle('nav-open', !!open);
}

document.addEventListener('keydown', event => {
  const drawer = $('#mobile-nav');
  if (!drawer?.classList.contains('open')) return;
  if (event.key === 'Escape') { event.preventDefault(); setMenu(false); return; }
  if (event.key !== 'Tab') return;
  const controls = [...drawer.querySelectorAll('button,a[href]')].filter(el => !el.disabled && el.getClientRects().length);
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
    event.preventDefault(); last?.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) {
    event.preventDefault(); first?.focus();
  }
});
window.matchMedia('(max-width:1100px)').addEventListener('change', event => { if (!event.matches) setMenu(false); });

function renderUserMenu() {
  const menu = $('#user-menu');
  const signedIn = Boolean(state.user);
  const hasMerchant = signedIn && Boolean(state.merchant);
  const showNavigation = hasMerchant && state.currentRoute !== '/login';
  for (const selector of ['#desktop-nav', '#menu-toggle']) {
    const element = $(selector);
    if (element) element.hidden = !showNavigation;
  }
  const signOutButton = $('#sign-out');
  if (signOutButton) signOutButton.hidden = !signedIn;
  if (!menu) return;
  menu.hidden = !hasMerchant;
  if (!hasMerchant) { menu.innerHTML = ''; return; }
  const name = state.merchant.display_name || state.merchant.business_name || 'Merchant';
  menu.innerHTML = `
    <div class="user-avatar">${escapeHtml(name)[0].toUpperCase()}</div>
    <div class="user-info">
      <strong>${escapeHtml(name)}</strong>
      <small>${escapeHtml(VERIFICATION_LABELS[state.merchant.verification_status] || state.merchant.verification_status)}</small>
    </div>
  `;
}

function navigate(path) {
  setMenu(false);
  const route = merchantRoutePath(path, workspaceMount);
  history.pushState(null, '', merchantHref(route, workspaceMount));
  handleRoute(route);
}

window.addEventListener('popstate', () => { setMenu(false); handleRoute(location.pathname); });

async function handleRoute(path) {
  path = merchantRoutePath(path, workspaceMount);
  // Invalidate any render that is still in flight for the previous route.
  routeEpoch += 1;
  state.currentRoute = path;
  renderNav();
  setMenu(false);
  renderUserMenu();

  if (path === '/login') {
    renderLogin();
    return;
  }

  if (!state.user) {
    try {
      const session = await getSession();
      if (!session?.user) {
        navigate('/login');
        return;
      }
      state.user = session.user;
      await loadMerchant();
    } catch {
      navigate('/login');
      return;
    }
  }

  if (!state.merchant) {
    loadingPage('Loading merchant', 2);
    await loadMerchant();
    if (!state.merchant) {
      navigate('/login');
      return;
    }
  }

  renderUserMenu();

  switch (true) {
    case path === '/dashboard':
      renderDashboard();
      break;
    case path === '/store':
      renderStore();
      break;
    case path === '/products':
      renderProducts();
      break;
    case path === '/orders':
      renderOrders();
      break;
    case path === '/finance':
      renderFinance();
      break;
    case path === '/coupons':
      renderCoupons();
      break;
    case path === '/referrals':
      renderReferrals();
      break;
    case path === '/analytics':
      renderAnalytics();
      break;
    case path === '/settings':
      renderSettings();
      break;
    default:
      navigate('/dashboard');
  }
}

async function loadMerchant() {
  try {
    const merchants = await supabaseRequest('GET', `merchants?owner_user_id=eq.${encodeURIComponent(state.user.id)}&select=*`);
    if (merchants && merchants.length > 0) {
      state.merchant = merchants[0];
    }
  } catch (e) {
    console.error('Failed to load merchant', e);
  }
}

function renderLogin() {
  setPage(`
    <div class="login-page">
      <div class="login-card">
        <div class="login-header">
          <img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA — Marketplace by GOKE" class="brand-img">
          <h1>Sign in to your dashboard</h1>
          <p>Use your merchant account email to continue.</p>
        </div>
        <form id="login-form" class="login-form">
          <div class="form-group">
            <label for="email">Email</label>
            <input type="email" id="email" name="email" autocomplete="email" required placeholder="you@example.com">
          </div>
          <div class="form-group">
            <label for="password">Password</label>
            <input type="password" id="password" name="password" autocomplete="current-password" required placeholder="••••••••">
          </div>
          <button type="submit" class="btn btn-primary btn-block">Sign in</button>
        </form>
        <p class="login-note">Need help? <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a>. <a data-customer-link href="${escapeHtml(customerSiteUrl('/join/merchant'))}">Merchant joining information</a>. Creating a GOKEYA account does not open a store; business onboarding and approval are separate.</p>
      </div>
    </div>
  `, { title: 'Sign in' });

  $('#login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    const btn = $('#login-form button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      const response = await fetch(`${state.config.supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: state.config.supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error_description || data.msg || 'Sign in failed');
      saveSession({ access_token: data.access_token, refresh_token: data.refresh_token, expires_in: data.expires_in });
      state.user = data.user;
      await loadMerchant();
      renderUserMenu();
      if (state.merchant) {
        navigate('/dashboard');
      } else {
        toast('No merchant profile found for this account.', 'error');
        btn.disabled = false;
        btn.textContent = 'Sign in';
      }
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  });
}

async function renderDashboard() {
  const epoch = routeEpoch;
  loadingPage('Dashboard');
  const merchantId = state.merchant.merchant_id;
  const [metricsResult, ordersResult, productsResult] = await Promise.allSettled([
    rpc('merchant_dashboard_metrics', { p_merchant_id: merchantId }),
    supabaseRequest('GET', `orders?merchant_id=eq.${merchantId}&order=created_at.desc&limit=5`),
    supabaseRequest('GET', `products?merchant_id=eq.${merchantId}&order=created_at.desc&limit=5`),
  ]);

  // Fall back to real REST aggregates when the metrics RPC is unavailable.
  let stats = metricsResult.status === 'fulfilled' ? (metricsResult.value || {}) : {};
  if (metricsResult.status === 'rejected') {
    try {
      const allOrders = await supabaseRequest('GET', `orders?merchant_id=eq.${merchantId}&select=order_id,total_kobo,status`);
      const paid = (allOrders || []).filter((o) => ['paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered'].includes(o.status));
      stats = {
        product_count: (productsResult.status === 'fulfilled' ? (productsResult.value || []) : []).length,
        open_orders: (allOrders || []).filter((o) => ['paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched'].includes(o.status)).length,
        paid_orders: paid.length,
        gross_sales_kobo: paid.reduce((sum, o) => sum + (Number(o.total_kobo) || 0), 0),
      };
    } catch (_) { /* show zeros with the note below */ }
  }
  const orders = ordersResult.status === 'fulfilled' ? (ordersResult.value || []) : [];
  const products = productsResult.status === 'fulfilled' ? (productsResult.value || []) : [];

  if (epoch !== routeEpoch) return;

  setPage(`
    <div class="dashboard-page">
      <div class="page-header">
        <h1>${escapeHtml(state.merchant.display_name || state.merchant.business_name)}</h1>
        <span class="status-badge ${state.merchant.verification_status === 'approved' ? 'approved' : 'pending'}">${escapeHtml(VERIFICATION_LABELS[state.merchant.verification_status] || state.merchant.verification_status)}</span>
      </div>
      ${verificationProgress(state.merchant)}
      ${sellingBlockedNotice(state.merchant)}
      <div class="stats-grid">
        <article class="stat-card"><span class="stat-icon">📦</span><div><strong>${Number(stats.product_count) || 0}</strong><span>Active Products</span></div></article>
        <article class="stat-card"><span class="stat-icon">🧾</span><div><strong>${Number(stats.open_orders) || 0}</strong><span>Open Orders</span></div></article>
        <article class="stat-card"><span class="stat-icon">✅</span><div><strong>${Number(stats.paid_orders) || 0}</strong><span>Paid Orders</span></div></article>
        <article class="stat-card"><span class="stat-icon">💰</span><div><strong>${money(stats.gross_sales_kobo || 0)}</strong><span>Gross Sales</span></div></article>
      </div>
      ${metricsResult.status === 'rejected' ? '<p class="data-note">Summary figures are calculated from your orders and products because the dashboard metrics RPC is unavailable.</p>' : ''}
      <div class="dashboard-sections">
        <section class="section-card">
          <div class="section-header"><h2>Recent Orders</h2><a href="/orders" class="btn btn-link">View all</a></div>
          ${orders.length ? `
            <div class="table-responsive"><table class="data-table"><thead><tr><th>Reference</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead><tbody>
              ${orders.map((o) => `<tr><td>${escapeHtml(o.public_reference)}</td><td>${escapeHtml(o.customer_full_name)}</td><td>${money(o.total_kobo)}</td><td><span class="status ${escapeHtml(o.status)}">${escapeHtml(o.status)}</span></td><td>${formatDate(o.created_at)}</td></tr>`).join('')}
            </tbody></table></div>
          ` : emptyState('No orders yet. Share your store link to get your first order.', '<a href="/orders" class="btn btn-primary">View orders</a>')}
        </section>
        <section class="section-card">
          <div class="section-header"><h2>Recent Products</h2><a href="/products" class="btn btn-link">View all</a></div>
          ${products.length ? `
            <div class="product-grid">${products.map((p) => `
              <article class="product-card">${p.image_url ? `<img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.style.display='none'">` : '<div class="product-no-image">No image</div>'}<div><strong>${escapeHtml(p.name)}</strong><span>${money(p.price_kobo)}</span><span class="status ${escapeHtml(p.stock_status)}">${escapeHtml(p.stock_status)}</span></div></article>
            `).join('')}</div>
          ` : emptyState('No products yet. Add your first product to start selling.', '<a href="/products" class="btn btn-primary">Add your first product</a>')}
        </section>
      </div>
    </div>
  `, { title: 'Dashboard' });
}

function brandingBlock(kind, url, label, hint) {
  const inputId = `branding-${kind}-input`;
  return `
    <article class="branding-block">
      <div class="branding-preview ${kind}-preview">
        ${url ? `<img src="${escapeHtml(url)}" alt="${label}" loading="lazy" onerror="this.style.display='none'">` : `<span class="preview-placeholder">${kind === 'logo' ? '◎' : '▤'}</span>`}
      </div>
      <div class="branding-controls">
        <strong>${label}</strong>
        <p class="form-hint">${hint}</p>
        <label class="btn btn-secondary upload-label" for="${inputId}">Choose image<input type="file" id="${inputId}" accept="image/*" hidden></label>
        ${url ? `<button type="button" class="btn btn-sm btn-danger" data-branding-remove="${kind}">Remove</button>` : ''}
        <div class="branding-status" data-branding-status="${kind}" hidden><div class="branding-bar"><div class="branding-bar-fill"></div></div><small></small></div>
      </div>
    </article>
  `;
}

function bindBrandingEvents() {
  ['logo', 'cover'].forEach((kind) => {
    $('#branding-' + kind + '-input')?.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      const statusBox = $(`[data-branding-status="${kind}"]`);
      const column = kind === 'logo' ? 'store_logo_url' : 'store_cover_url';
      const path = `${state.merchant.merchant_id}/${kind}/${Date.now()}-${safeFileName(file.name)}`;
      try {
        if (statusBox) {
          statusBox.hidden = false;
          statusBox.querySelector('small').textContent = 'Uploading 0%';
        }
        const uploaded = await uploadToBucket({
          supabaseUrl: state.config.supabaseUrl,
          accessToken: state.session?.access_token || state.config.supabaseAnonKey,
          anonKey: state.config.supabaseAnonKey,
          bucket: 'store-assets',
          path,
          file,
          onProgress: (percent) => {
            if (statusBox) {
              statusBox.querySelector('.branding-bar-fill').style.width = `${percent}%`;
              statusBox.querySelector('small').textContent = `Uploading ${percent}%`;
            }
          },
        });
        if (statusBox) statusBox.querySelector('small').textContent = 'Saving to store profile…';
        await supabaseRequest('PATCH', `merchants?merchant_id=eq.${state.merchant.merchant_id}`, { [column]: uploaded.publicUrl });
        state.merchant[column] = uploaded.publicUrl;
        toast(`Store ${kind} updated.`);
        renderStore();
      } catch (err) {
        if (statusBox) {
          statusBox.querySelector('small').textContent = err.message;
          statusBox.classList.add('branding-error');
        }
        toast(err.message, 'error');
      }
    });
  });

  $$('[data-branding-remove]').forEach((button) => {
    button.addEventListener('click', async () => {
      const column = button.dataset.brandingRemove === 'logo' ? 'store_logo_url' : 'store_cover_url';
      try {
        await supabaseRequest('PATCH', `merchants?merchant_id=eq.${state.merchant.merchant_id}`, { [column]: null });
        state.merchant[column] = null;
        toast('Branding image removed.');
        renderStore();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

async function renderStore() {
  loadingPage('Store Settings', 1);
  try {
    const merchant = state.merchant;
    setPage(`
      <div class="dashboard-page">
        <div class="page-header"><h1>Store Settings</h1></div>
        ${verificationProgress(state.merchant)}
        <section class="section-card branding-card">
          <div class="section-header"><h2>Store Branding</h2><span class="badge-soft">store-assets</span></div>
          <div class="branding-grid">
            ${brandingBlock('logo', state.merchant.store_logo_url, 'Store logo', 'Square image recommended, max 10MB. Shown on your storefront.')}
            ${brandingBlock('cover', state.merchant.store_cover_url, 'Cover image', 'Wide image recommended, max 10MB. Shown at the top of your store.')}
          </div>
          <p class="form-hint">Uploads go to the <strong>store-assets</strong> bucket under your merchant ID and the public URLs are saved on your merchant profile. Image/* files only, 10MB maximum. ${state.merchant.verification_status === 'approved' ? 'If saving is blocked by verification rules, contact ' + supportLink() + '.' : ''}</p>
        </section>
        <form id="store-form" class="form-card">
          <section><h3>Basic Information</h3>
            <div class="form-grid">
              <div class="form-group"><label>Business Name</label><input name="business_name" value="${escapeHtml(merchant.business_name)}" required></div>
              <div class="form-group"><label>Display Name</label><input name="display_name" value="${escapeHtml(merchant.display_name)}" required></div>
              <div class="form-group"><label>Category</label><select name="category">${['fashion','food','beauty','electronics','services','mixed_retail'].map(c => `<option value="${c}" ${merchant.category===c?'selected':''}>${c}</option>`).join('')}</select></div>
              <div class="form-group"><label>Store Slug</label><input name="store_slug" value="${escapeHtml(merchant.store_slug || '')}" placeholder="my-store" pattern="[a-z0-9-]+"></div>
            </div>
          </section>
          <section><h3>Contact & Address</h3>
            <div class="form-grid">
              <div class="form-group"><label>Business Phone</label><input name="business_phone" type="tel" value="${escapeHtml(merchant.business_phone)}"></div>
              <div class="form-group"><label>Business Address</label><textarea name="business_address">${escapeHtml(merchant.business_address)}</textarea></div>
              <div class="form-group"><label>State</label><input name="state" value="${escapeHtml(merchant.state)}"></div>
              <div class="form-group"><label>LGA</label><input name="lga" value="${escapeHtml(merchant.lga)}"></div>
            </div>
          </section>
          <section><h3>Fulfilment</h3>
            <div class="form-grid">
              <div class="form-group checkbox-group"><label><input type="checkbox" name="delivery_enabled" ${merchant.delivery_enabled?'checked':''}> Enable Delivery</label></div>
              <div class="form-group checkbox-group"><label><input type="checkbox" name="pickup_enabled" ${merchant.pickup_enabled?'checked':''}> Enable Pickup</label></div>
            </div>
            <div class="form-grid" id="delivery-fields" ${merchant.delivery_enabled?'':'hidden'}>
              <div class="form-group"><label>Default Delivery Fee (₦)</label><input name="default_delivery_fee_kobo" type="number" min="0" value="${(Number(merchant.default_delivery_fee_kobo) || 0) / 100}"></div>
              <div class="form-group"><label>Delivery Terms</label><textarea name="delivery_terms">${escapeHtml(merchant.delivery_terms)}</textarea></div>
            </div>
            <div class="form-group" id="pickup-fields" ${merchant.pickup_enabled?'':'hidden'}><label>Pickup Instructions</label><textarea name="pickup_instructions">${escapeHtml(merchant.pickup_instructions)}</textarea></div>
          </section>
          <button type="submit" class="btn btn-primary">Save Store Settings</button>
        </form>
      </div>
    `, { title: 'Store Settings' });

    $('#store-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        const data = Object.fromEntries(new FormData(form));
        await rpc('merchant_update_fulfilment_settings', {
          p_merchant_id: merchant.merchant_id,
          p_delivery_enabled: data.delivery_enabled === 'on',
          p_pickup_enabled: data.pickup_enabled === 'on',
          p_delivery_terms: data.delivery_terms || '',
          p_pickup_instructions: data.pickup_instructions || '',
          p_default_delivery_fee_kobo: Math.round((Number(data.default_delivery_fee_kobo) || 0) * 100),
        });
        // Core profile details use REST. Row-level security only permits owner
        // edits while a merchant is editable, so report that outcome honestly
        // instead of claiming the whole form was saved.
        let profileNote = '';
        try {
          await supabaseRequest('PATCH', `merchants?merchant_id=eq.${merchant.merchant_id}`, {
            business_name: data.business_name,
            display_name: data.display_name,
            category: data.category,
            store_slug: data.store_slug,
            business_phone: data.business_phone,
            business_address: data.business_address,
            state: data.state,
            lga: data.lga,
          });
          await loadMerchant();
        } catch (profileErr) {
          profileNote = ` Delivery preferences were saved, but profile details could not be updated: ${profileErr.message}. Contact ${SUPPORT_EMAIL} if your store is approved.`;
        }
        toast(`Store settings saved.${profileNote}`, profileNote ? 'info' : 'success');
        renderStore();
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save Store Settings';
      }
    });

    // Toggle fulfilment fields (the inputs use name, not id — selecting by id
    // threw a TypeError on every checkbox change and broke the Store page).
    const syncFulfilmentFields = () => {
      const delivery = $('input[name="delivery_enabled"]');
      const pickup = $('input[name="pickup_enabled"]');
      if ($('#delivery-fields')) $('#delivery-fields').hidden = !delivery?.checked;
      if ($('#pickup-fields')) $('#pickup-fields').hidden = !pickup?.checked;
    };
    $$('input[name="delivery_enabled"], input[name="pickup_enabled"]').forEach(input => {
      input.addEventListener('change', syncFulfilmentFields);
    });
    syncFulfilmentFields();
    bindBrandingEvents();
  } catch (e) {
    setPage(`<div class="error-state"><strong>Failed to load store</strong><p>${escapeHtml(e.message)}</p></div>`);
  }
}

async function renderProducts() {
  const epoch = routeEpoch;
  loadingPage('Products', 1);
  try {
    const merchantId = state.merchant.merchant_id;
    const [products, categories] = await Promise.all([
      supabaseRequest('GET', `products?merchant_id=eq.${merchantId}&order=created_at.desc`),
      supabaseRequest('GET', `categories?merchant_id=eq.${merchantId}&order=name`).catch(() => []),
    ]);
    // The merchant may have navigated away while the data was loading.
    if (epoch !== routeEpoch) return;
    state.products = products || [];
    state.categories = categories || [];
    const lowStockCount = state.products.filter(isLowStock).length;
    setPage(`
      <div class="dashboard-page">
        <div class="page-header"><h1>Products</h1><button class="btn btn-primary" id="add-product-btn">Add Product</button></div>
        ${sellingBlockedNotice(state.merchant)}
        ${lowStockCount ? `<div class="notice warning">${lowStockCount} product${lowStockCount === 1 ? '' : 's'} are at or below their low-stock threshold. Update stock below.</div>` : ''}
        <div class="toolbar"><input type="search" id="product-search" placeholder="Search products..."><select id="category-filter"><option value="">All Categories</option>${state.categories.map((c) => `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
        <div class="table-responsive"><table class="data-table"><thead><tr><th>Image</th><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead><tbody id="product-table-body">
          ${state.products.map((p) => {
            const available = Math.max(0, (Number(p.stock_quantity) || 0) - (Number(p.reserved_quantity) || 0));
            const low = isLowStock(p);
            return `<tr data-id="${p.product_id}"><td>${p.image_url ? `<img src="${escapeHtml(p.image_url)}" alt="" class="thumb" loading="lazy" onerror="this.style.display='none'">` : '<span class="thumb-placeholder">—</span>'}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(state.categories.find((c) => c.category_id === p.category_id)?.name || '—')}</td><td>${money(p.price_kobo)}${p.sale_price_kobo && p.sale_price_kobo < p.price_kobo ? `<span class="sale">${money(p.sale_price_kobo)}</span>` : ''}</td><td><div class="stock-cell ${low ? 'low' : ''}"><strong>${available} available</strong><small>${Number(p.stock_quantity) || 0} on hand · ${Number(p.reserved_quantity) || 0} reserved</small>${low ? '<span class="stock-warning">Low stock</span>' : ''}</div></td><td><span class="status ${p.is_active ? 'active' : 'inactive'}">${p.is_active ? 'Active' : 'Archived'}</span></td><td class="actions-cell"><button class="btn btn-sm btn-edit" data-id="${p.product_id}">Edit</button><button class="btn btn-sm btn-image" data-id="${p.product_id}">Images</button><button class="btn btn-sm btn-stock" data-id="${p.product_id}">Stock</button><button class="btn btn-sm btn-${p.is_active ? 'archive' : 'restore'}" data-id="${p.product_id}">${p.is_active ? 'Archive' : 'Restore'}</button></td></tr>`;
          }).join('') || `<tr><td colspan="7">${emptyState('No products yet. Add your first product to start selling.', '<a href="/store" class="btn btn-primary">Set up your store</a>')}</td></tr>`}
        </tbody></table></div>
        <p class="data-note">Reserved quantities come from active checkouts and cannot be edited. Paid order item quantities are immutable.</p>
      </div>
    `, { title: 'Products' });

    $('#add-product-btn')?.addEventListener('click', () => openProductModal());
    $('#product-table-body')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.classList.contains('btn-edit')) openProductModal(id);
      else if (btn.classList.contains('btn-image')) productImagesView?.open(id, state.products.find((p) => p.product_id === id));
      else if (btn.classList.contains('btn-stock')) openStockModal(id);
      else if (btn.classList.contains('btn-archive')) archiveProduct(id);
      else if (btn.classList.contains('btn-restore')) restoreProduct(id);
    });

    // Existing toolbar filtering (search + category).
    const tbody = $('#product-table-body');
    const rows = Array.from(tbody?.querySelectorAll('tr[data-id]') || []);
    const filter = () => {
      const term = ($('#product-search')?.value || '').toLowerCase().trim();
      const category = $('#category-filter')?.value || '';
      rows.forEach((row) => {
        const product = state.products.find((p) => p.product_id === row.dataset.id);
        const matchesTerm = !term || product?.name.toLowerCase().includes(term);
        const matchesCategory = !category || product?.category_id === category;
        row.hidden = !(matchesTerm && matchesCategory);
      });
    };
    $('#product-search')?.addEventListener('input', filter);
    $('#category-filter')?.addEventListener('change', filter);
  } catch (e) {
    if (epoch !== routeEpoch) return;
    setPage(`<div class="error-state"><strong>Failed to load products</strong><p>${escapeHtml(e.message)}</p></div>`);
  }
}

function openProductModal(productId = null) {
  const isEdit = !!productId;
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal"><div class="modal-header"><h3>${isEdit?'Edit':'Add'} Product</h3><button class="modal-close" aria-label="Close">&times;</button></div>
    <form id="product-form" class="modal-body">
      <input type="hidden" name="product_id" value="${productId||''}">
      <div class="form-grid">
        <div class="form-group"><label>Name *</label><input name="name" required></div>
        <div class="form-group"><label>Category</label><select name="category_id">${(state.categories||[]).map(c => `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`).join('')}<option value="">None</option></select></div>
      </div>
      <div class="form-group"><label>Description</label><textarea name="description" rows="3"></textarea></div>
      <div class="form-grid">
        <div class="form-group"><label>Price (₦) *</label><input name="price_kobo" type="number" step="0.01" min="0" required></div>
        <div class="form-group"><label>Sale Price (₦)</label><input name="sale_price_kobo" type="number" step="0.01" min="0"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>Stock Quantity</label><input name="stock_quantity" type="number" min="0" value="0"></div>
        <div class="form-group"><label>Low Stock Threshold</label><input name="low_stock_threshold" type="number" min="0" value="5"></div>
      </div>
      <div class="form-group"><label>SKU</label><input name="sku"></div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary modal-close">Cancel</button><button type="submit" class="btn btn-primary">${isEdit?'Update':'Create'}</button></div>
    </form></div>
  `;
  document.body.append(modal);
  mountDialog(modal);

  if (isEdit) {
    // Load product data. The form works in naira and the table stores kobo,
    // so every money field is converted exactly once on the way in. A sale
    // price that was never set stays empty; it must never become 0.
    supabaseRequest('GET', `products?product_id=eq.${encodeURIComponent(productId)}`).then(([p]) => {
      if (!p) return;
      Object.entries(p).forEach(([k,v]) => { const input = modal.querySelector(`[name="${k}"]`); if (input) input.value = v; });
      const priceInput = modal.querySelector('[name="price_kobo"]');
      if (priceInput && p.price_kobo !== null && p.price_kobo !== undefined) priceInput.value = koboToNaira(p.price_kobo);
      const saleInput = modal.querySelector('[name="sale_price_kobo"]');
      if (saleInput) saleInput.value = koboToNaira(p.sale_price_kobo);
    });
  }

  modal.querySelector('#product-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    const payload = {
      merchant_id: state.merchant.merchant_id,
      name: data.name,
      description: data.description,
      price_kobo: Math.round(Number(data.price_kobo) * 100),
      sale_price_kobo: data.sale_price_kobo ? Math.round(Number(data.sale_price_kobo) * 100) : null,
      stock_quantity: Number(data.stock_quantity) || 0,
      low_stock_threshold: Number(data.low_stock_threshold) || 5,
      sku: data.sku,
      category_id: data.category_id || null,
      is_active: true,
    };
    try {
      if (isEdit) {
        await supabaseRequest('PATCH', `products?product_id=eq.${productId}`, payload);
      } else {
        await supabaseRequest('POST', 'products', payload);
      }
      toast(`Product ${isEdit?'updated':'created'}.`);
      modal.remove();
      renderProducts();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

function openStockModal(productId) {
  const product = state.products.find((p) => p.product_id === productId);
  if (!product) return;
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal"><div class="modal-header"><h3>Update Stock · ${escapeHtml(product.name)}</h3><button class="modal-close" aria-label="Close">&times;</button></div>
    <form id="stock-form" class="modal-body">
      <div class="mini-stats">
        <div><strong>${Number(product.stock_quantity) || 0}</strong><span>On hand</span></div>
        <div><strong>${Number(product.reserved_quantity) || 0}</strong><span>Reserved</span></div>
        <div><strong>${Math.max(0, (Number(product.stock_quantity) || 0) - (Number(product.reserved_quantity) || 0))}</strong><span>Available</span></div>
      </div>
      <div class="form-group"><label for="stock-quantity">New stock quantity (on hand)</label><input id="stock-quantity" name="stock_quantity" type="number" min="0" step="1" value="${Number(product.stock_quantity) || 0}" required></div>
      <div class="form-group"><label for="low-stock-threshold">Low-stock alert threshold</label><input id="low-stock-threshold" name="low_stock_threshold" type="number" min="0" step="1" value="${Number.isFinite(Number(product.low_stock_threshold)) ? Number(product.low_stock_threshold) : 5}"></div>
      <p class="form-hint">Reserved stock is held by active checkouts and is managed by GOKEYA. Quantities on paid orders cannot be edited here; issue a refund instead.</p>
      <div class="modal-footer"><button type="button" class="btn btn-secondary modal-close">Cancel</button><button type="submit" class="btn btn-primary">Save stock</button></div>
    </form></div>
  `;
  document.body.append(modal);
  mountDialog(modal);
  modal.querySelector('#stock-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await supabaseRequest('PATCH', `products?product_id=eq.${encodeURIComponent(productId)}`, {
        stock_quantity: Math.max(0, Math.floor(Number(form.stock_quantity.value) || 0)),
        low_stock_threshold: Math.max(0, Math.floor(Number(form.low_stock_threshold.value) || 0)),
      });
      toast('Stock updated.');
      modal.remove();
      renderProducts();
    } catch (err) {
      toast(err.message, 'error');
      button.disabled = false;
    }
  });
}

async function archiveProduct(id) {
  if (!confirm('Archive this product? It will be hidden from the storefront.')) return;
  try {
    await supabaseRequest('PATCH', `products?product_id=eq.${id}`, { is_active: false });
    toast('Product archived.');
    renderProducts();
  } catch (err) { toast(err.message, 'error'); }
}

async function restoreProduct(id) {
  try {
    await supabaseRequest('PATCH', `products?product_id=eq.${id}`, { is_active: true });
    toast('Product restored.');
    renderProducts();
  } catch (err) { toast(err.message, 'error'); }
}

async function renderOrders() {
  const epoch = routeEpoch;
  loadingPage('Orders', 1);
  try {
    const orders = await supabaseRequest('GET', `orders?merchant_id=eq.${state.merchant.merchant_id}&order=created_at.desc&limit=100`);
    // The merchant may have navigated away while the data was loading.
    if (epoch !== routeEpoch) return;
    const list = orders || [];
    setPage(`
      <div class="dashboard-page">
        <div class="page-header"><h1>Orders</h1></div>
        <div class="toolbar"><input type="search" id="order-search" placeholder="Search by reference, customer, phone..."></div>
        <div class="table-responsive"><table class="data-table"><thead><tr><th>Reference</th><th>Customer</th><th>Phone</th><th>Method</th><th>Total</th><th>Status</th><th>Tracking</th><th>Date</th><th>Actions</th></tr></thead><tbody id="order-table-body">
          ${list.map((o) => `<tr><td>${escapeHtml(o.public_reference)}</td><td>${escapeHtml(o.customer_full_name)}</td><td>${escapeHtml(o.customer_phone)}</td><td>${escapeHtml(o.fulfilment_method)}</td><td>${money(o.total_kobo)}</td><td><span class="status ${escapeHtml(o.status)}">${escapeHtml(o.status)}</span></td><td>${o.tracking_reference ? `<code>${escapeHtml(o.tracking_reference)}</code>` : '<span class="muted">—</span>'}</td><td>${formatDate(o.created_at)}</td><td><button class="btn btn-sm btn-view" data-id="${o.order_id}">View</button></td></tr>`).join('') || `<tr><td colspan="9">${emptyState('No orders yet. Share your store link to receive an order.')}</td></tr>`}
        </tbody></table></div>
        <p class="data-note">Payment status is set automatically by GOKEYA and cannot be changed manually. Fulfilment questions? Contact ${supportLink()}.</p>
      </div>
    `, { title: 'Orders' });

    $('#order-table-body')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-view');
      if (btn) openOrderModal(btn.dataset.id);
    });
    $('#order-search')?.addEventListener('input', (e) => {
      const term = e.target.value.toLowerCase().trim();
      $$('#order-table-body tr').forEach((row) => {
        row.hidden = !!term && !row.textContent.toLowerCase().includes(term);
      });
    });
  } catch (e) {
    if (epoch !== routeEpoch) return;
    setPage(`<div class="error-state"><strong>Failed to load orders</strong><p>${escapeHtml(e.message)}</p></div>`);
  }
}

/* ------------------------------------------------------------------ */
/* Finance — a read-only view of what GOKEYA owes the store             */
/* ------------------------------------------------------------------ */

// The settlement states a payable can be in, with the words a store owner
// needs. "eligible" is the state that is most often misread, so it says
// plainly that it does not mean the money has moved.
const PAYABLE_STATES = {
  awaiting_delivery: {
    label: 'Awaiting delivery',
    tone: 'pending',
    detail: 'The order has not been verified as delivered.',
  },
  waiting_period: {
    label: 'Waiting period',
    tone: 'pending',
    detail: 'Delivered. The settlement waiting period has not finished yet.',
  },
  eligible: {
    label: 'Eligible',
    tone: 'approved',
    detail: 'GOKEYA may pay this. The money has not been transferred.',
  },
  on_hold: {
    label: 'On hold',
    tone: 'rejected',
    detail: 'This needs attention before it can be paid.',
  },
  payout_processing: {
    label: 'Payout processing',
    tone: 'pending',
    detail: 'A payout has been requested and it is moving.',
  },
  paid: {
    label: 'Paid',
    tone: 'approved',
    detail: 'The payout was settled.',
  },
  reversed: {
    label: 'Reversed',
    tone: 'rejected',
    detail: 'The amount was reversed after it was recorded.',
  },
};

// The states a payout request can be in.
const PAYOUT_STATES = {
  requested: { label: 'Requested', tone: 'pending' },
  blocked: { label: 'Blocked', tone: 'rejected' },
  processing: { label: 'Processing', tone: 'pending' },
  paid: { label: 'Paid', tone: 'approved' },
  failed: { label: 'Failed', tone: 'rejected' },
  reversed: { label: 'Reversed', tone: 'rejected' },
};

// The words for a movement in the ledger.
const LEDGER_LABELS = {
  sale: 'Sale',
  commission: 'Commission',
  merchant_discount: 'Store discount',
  platform_discount_reimbursement: 'GOKEYA discount',
  processing_fee: 'Processing fee',
  refund: 'Refund',
  refund_reversal: 'Refund reversal',
  delivery_proceeds: 'Delivery',
  payout: 'Payout',
  payout_reversal: 'Payout reversal',
  adjustment: 'Adjustment',
};

const payableState = (status) => PAYABLE_STATES[String(status || '')] || {
  label: String(status || 'unknown').replace(/_/g, ' '),
  tone: 'inactive',
  detail: '',
};
const payoutState = (status) => PAYOUT_STATES[String(status || '')] || {
  label: String(status || 'unknown').replace(/_/g, ' '),
  tone: 'inactive',
};

// A row with no human reference of its own is shown by a short code, never
// by a reference that was made up.
const shortRef = (value) => {
  const text = String(value || '');
  return text ? text.slice(0, 8) : '—';
};

async function renderFinance() {
  const epoch = routeEpoch;
  loadingPage('Finance', 4);
  const merchantId = state.merchant.merchant_id;

  // The summary, the rules and the records are read together. A failure in
  // one of them must not hide the others, so every request is settled on its
  // own and the page says plainly what it could not read.
  const [summaryResult, rulesResult, payablesResult, payoutsResult, ledgerResult, subOrdersResult] = await Promise.allSettled([
    rpc('get_merchant_financial_summary', { p_merchant_id: merchantId }),
    rpc('get_financial_rules', {}),
    supabaseRequest('GET', `merchant_payables?merchant_id=eq.${encodeURIComponent(merchantId)}&select=payable_id,order_merchant_id,gross_sales_kobo,merchant_discount_kobo,commission_kobo,processing_fee_kobo,refund_adjustment_kobo,delivery_proceeds_kobo,net_kobo,currency,status,eligible_at,hold_reason,payout_id,created_at&order=created_at.desc&limit=200`),
    supabaseRequest('GET', `merchant_payouts?merchant_id=eq.${encodeURIComponent(merchantId)}&select=payout_id,amount_kobo,currency,status,provider,provider_reference,requested_at,settled_at,failure_reason&order=requested_at.desc&limit=100`),
    supabaseRequest('GET', `ledger_entries?merchant_id=eq.${encodeURIComponent(merchantId)}&select=ledger_entry_id,order_id,entry_type,direction,amount_kobo,currency,running_balance_kobo,description,created_at&order=created_at.desc&limit=200`),
    supabaseRequest('GET', `order_merchants?merchant_id=eq.${encodeURIComponent(merchantId)}&select=order_merchant_id,order_id,status,delivered_at,payout_eligible_at&limit=300`),
  ]);
  if (epoch !== routeEpoch) return;

  const payables = payablesResult.status === 'fulfilled' ? (payablesResult.value || []) : [];
  const payouts = payoutsResult.status === 'fulfilled' ? (payoutsResult.value || []) : [];
  const ledger = ledgerResult.status === 'fulfilled' ? (ledgerResult.value || []) : [];
  const subOrders = subOrdersResult.status === 'fulfilled' ? (subOrdersResult.value || []) : [];

  // The human reference of every order this store took part in. A store that
  // is not the lead merchant of an order may not be allowed to read the
  // order row, so a reference that is not visible is shown as a dash rather
  // than guessed.
  const orderIds = [...new Set(subOrders.map((row) => row.order_id).filter(Boolean))];
  let orderReferences = new Map();
  if (orderIds.length) {
    try {
      const rows = await supabaseRequest('GET', `orders?order_id=in.(${orderIds.join(',')})&select=order_id,public_reference&limit=300`);
      if (epoch !== routeEpoch) return;
      orderReferences = new Map((rows || []).map((row) => [row.order_id, row.public_reference]));
    } catch (_) { /* the reference is a nicety, not a fact we need */ }
  }
  const subOrderById = new Map(subOrders.map((row) => [row.order_merchant_id, row]));
  const referenceOf = (orderId) => (orderId ? (orderReferences.get(orderId) || '—') : '—');

  // The money rules come from the database. The fallbacks are only used when
  // the rules cannot be read, and the page says so when that happens.
  const rules = rulesResult.status === 'fulfilled' ? (rulesResult.value || {}) : {};
  const commissionBps = Number(rules?.commission?.commission_bps);
  const commissionPercent = Number.isFinite(commissionBps) ? commissionBps / 100 : 5;
  const waitingHours = Number(rules?.settlement?.waiting_period_hours);
  const waitingHoursLabel = Number.isFinite(waitingHours) ? `${waitingHours} hour wait` : 'settlement waiting period';

  // The summary from the database is the authority. When it cannot be read,
  // the same figures are calculated from the payable rows instead, so the
  // page still shows the backend's own numbers.
  let summary = summaryResult.status === 'fulfilled' ? (summaryResult.value || null) : null;
  let summarySource = 'database';
  if (!summary) {
    summarySource = 'payables';
    const sum = (key) => payables.reduce((total, row) => total + (Number(row[key]) || 0), 0);
    const byStatus = (status) => payables
      .filter((row) => row.status === status)
      .reduce((total, row) => total + (Number(row.net_kobo) || 0), 0);
    summary = {
      currency: payables[0]?.currency || 'NGN',
      total_sales_kobo: sum('gross_sales_kobo'),
      commission_kobo: sum('commission_kobo'),
      processing_fees_kobo: sum('processing_fee_kobo'),
      merchant_discounts_kobo: sum('merchant_discount_kobo'),
      refund_adjustments_kobo: sum('refund_adjustment_kobo'),
      delivery_proceeds_kobo: sum('delivery_proceeds_kobo'),
      awaiting_delivery_kobo: byStatus('awaiting_delivery'),
      waiting_period_kobo: byStatus('waiting_period'),
      on_hold_kobo: byStatus('on_hold'),
      eligible_kobo: byStatus('eligible'),
      payout_processing_kobo: byStatus('payout_processing'),
      paid_kobo: byStatus('paid'),
      reversed_kobo: byStatus('reversed'),
      net_proceeds_kobo: sum('net_kobo'),
    };
  }

  const currency = String(summary.currency || 'NGN').toUpperCase();
  const salesRevenue = Number(summary.total_sales_kobo) || 0;
  const netProceeds = Number(summary.net_proceeds_kobo) || 0;

  const cards = [
    ['Sales revenue', money(salesRevenue), 'Product sales before discounts'],
    ['Net proceeds', money(netProceeds), 'What GOKEYA owes your store'],
    ['Awaiting delivery', money(summary.awaiting_delivery_kobo), 'Not delivered yet'],
    [`Waiting period (${waitingHoursLabel})`, money(summary.waiting_period_kobo), 'Delivered, waiting to settle'],
    ['On hold', money(summary.on_hold_kobo), 'Needs attention'],
    ['Eligible', money(summary.eligible_kobo), 'May be paid, not yet paid'],
    ['Payout processing', money(summary.payout_processing_kobo), 'A payout is moving'],
    ['Paid', money(summary.paid_kobo), 'The payout was settled'],
    ['Reversed', money(summary.reversed_kobo), 'Taken back after the fact'],
  ];

  const cardMarkup = cards.map(([label, value, note]) => `
    <article class="stat-card fin-stat">
      <div>
        <span class="fin-stat__label">${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
        <span class="fin-stat__note">${escapeHtml(note)}</span>
      </div>
    </article>`).join('');

  // Where the money is, and what each state actually means.
  const stateRows = [
    ['awaiting_delivery', summary.awaiting_delivery_kobo],
    ['waiting_period', summary.waiting_period_kobo],
    ['on_hold', summary.on_hold_kobo],
    ['eligible', summary.eligible_kobo],
    ['payout_processing', summary.payout_processing_kobo],
    ['paid', summary.paid_kobo],
    ['reversed', summary.reversed_kobo],
  ].map(([key, amount]) => {
    const meta = payableState(key);
    return `<tr>
      <td><span class="status-badge ${meta.tone}">${escapeHtml(meta.label)}</span></td>
      <td>${money(amount)}</td>
      <td>${escapeHtml(meta.detail)}</td>
    </tr>`;
  }).join('');

  // How sales revenue becomes what the store is owed.
  const splitMarkup = financialSplitMarkup({
    summary,
    commissionPercent,
    money,
    escapeHtml,
  });

  const payableRows = payables.map((row) => {
    const meta = payableState(row.status);
    const sub = subOrderById.get(row.order_merchant_id);
    const reference = referenceOf(sub?.order_id);
    return `<tr>
      <td>${escapeHtml(formatWhen(row.created_at))}</td>
      <td>${escapeHtml(reference !== '—' ? reference : shortRef(row.order_merchant_id))}</td>
      <td>${money(row.gross_sales_kobo)}</td>
      <td>${money(row.merchant_discount_kobo)}</td>
      <td>${money(row.commission_kobo)}</td>
      <td>${money(row.delivery_proceeds_kobo)}</td>
      <td>${money(row.net_kobo)}</td>
      <td><span class="status-badge ${meta.tone}" title="${escapeHtml(meta.detail)}">${escapeHtml(meta.label)}</span>${row.hold_reason ? `<small class="fin-hold">${escapeHtml(row.hold_reason)}</small>` : ''}</td>
      <td>${escapeHtml(formatWhen(row.eligible_at))}</td>
    </tr>`;
  }).join('');

  const payoutRows = payouts.map((row) => {
    const meta = payoutState(row.status);
    return `<tr>
      <td>${escapeHtml(formatWhen(row.requested_at))}</td>
      <td>${escapeHtml(row.provider || '—')}</td>
      <td>${escapeHtml(row.provider_reference || '—')}</td>
      <td>${money(row.amount_kobo)}</td>
      <td><span class="status-badge ${meta.tone}">${escapeHtml(meta.label)}</span></td>
      <td>${escapeHtml(formatWhen(row.settled_at))}</td>
      <td>${escapeHtml(row.failure_reason || '—')}</td>
    </tr>`;
  }).join('');

  const ledgerRows = ledger.map((row) => {
    const label = LEDGER_LABELS[String(row.entry_type || '')] || String(row.entry_type || 'Movement').replace(/_/g, ' ');
    const credit = String(row.direction || '').toLowerCase() === 'credit';
    return `<tr>
      <td>${escapeHtml(formatWhen(row.created_at))}</td>
      <td>${escapeHtml(referenceOf(row.order_id))}</td>
      <td>${escapeHtml(label)}</td>
      <td><span class="status-badge ${credit ? 'approved' : 'rejected'}">${escapeHtml(credit ? 'Credit' : 'Debit')}</span></td>
      <td>${money(row.amount_kobo)}</td>
      <td>${money(row.running_balance_kobo)}</td>
      <td>${escapeHtml(row.description || '—')}</td>
    </tr>`;
  }).join('');

  const unavailable = [];
  if (payablesResult.status === 'rejected') unavailable.push('the payable records');
  if (payoutsResult.status === 'rejected') unavailable.push('the payout records');
  if (ledgerResult.status === 'rejected') unavailable.push('the ledger');

  setPage(`
    <div class="dashboard-page">
      <div class="page-header">
        <h1>Finance</h1>
        <span class="badge-soft">Read only</span>
      </div>
      <p class="page-subtitle">What GOKEYA owes your store, and where each amount is right now. All amounts are in ${escapeHtml(currency)}.</p>

      <div class="notice warning">
        <strong>Eligible is not paid.</strong> An eligible amount is one GOKEYA may pay. The money only reaches your bank account when a payout is recorded and settled, and that needs a payment provider arrangement GOKEYA has confirmed. This screen never marks an amount as paid.
      </div>

      <div class="stats-grid">${cardMarkup}</div>
      ${summarySource === 'payables' ? '<p class="data-note">The financial summary function was unavailable, so these totals were calculated from your payable records instead.</p>' : ''}
      ${rulesResult.status === 'rejected' ? '<p class="data-note">The financial rules could not be read, so the commission rate and the waiting period shown here are the standard ones.</p>' : ''}

      <section class="section-card">
        <div class="section-header"><h2>Where your money is</h2></div>
        <div class="table-responsive"><table class="data-table"><thead><tr><th>State</th><th>Amount</th><th>What it means</th></tr></thead><tbody>${stateRows}</tbody></table></div>
        <p class="data-note">These states are set by GOKEYA from verified delivery and settlement records. They cannot be changed from this dashboard.</p>
      </section>

      <section class="section-card">
        <div class="section-header"><h2>How sales revenue becomes net proceeds</h2></div>
        <div class="fin-split">
          ${splitMarkup}
          <div class="fin-split__row fin-split__row--total">
            <span>Net proceeds<small>What GOKEYA owes your store</small></span>
            <strong>${escapeHtml(money(netProceeds))}</strong>
          </div>
        </div>
        <p class="data-note">The GOKEYA commission is ${escapeHtml(String(commissionPercent))}% of eligible product sales after store-funded discounts, including every unit sold. It is deducted from your proceeds, not added to the customer's bill or given as a customer discount. Delivery charges are excluded from the commission and belong to your store. Every figure here is a record GOKEYA holds, not a calculation this page made up.</p>
      </section>

      <section class="section-card">
        <div class="section-header"><h2>Payables</h2><span class="muted">${payables.length} record${payables.length === 1 ? '' : 's'}</span></div>
        ${payables.length ? `
          <div class="table-responsive"><table class="data-table"><thead><tr><th>Date</th><th>Order</th><th>Sales</th><th>Store discount</th><th>Commission</th><th>Delivery</th><th>Net</th><th>State</th><th>Eligible at</th></tr></thead><tbody>${payableRows}</tbody></table></div>
        ` : emptyState('No payables yet. A payable is created for each order after the payment is verified.')}
        ${payablesResult.status === 'rejected' ? `<p class="data-note">The payable records could not be read: ${escapeHtml(payablesResult.reason?.message || 'the request failed')}.</p>` : ''}
      </section>

      <section class="section-card">
        <div class="section-header"><h2>Payouts</h2><span class="muted">${payouts.length} request${payouts.length === 1 ? '' : 's'}</span></div>
        ${payouts.length ? `
          <div class="table-responsive"><table class="data-table"><thead><tr><th>Requested</th><th>Provider</th><th>Reference</th><th>Amount</th><th>State</th><th>Settled</th><th>Failure reason</th></tr></thead><tbody>${payoutRows}</tbody></table></div>
        ` : emptyState('No payouts have been requested for your store yet.')}
        ${payoutsResult.status === 'rejected' ? `<p class="data-note">The payout records could not be read: ${escapeHtml(payoutsResult.reason?.message || 'the request failed')}.</p>` : ''}
      </section>

      <section class="section-card">
        <div class="section-header"><h2>Ledger</h2><span class="muted">${ledger.length} entr${ledger.length === 1 ? 'y' : 'ies'}</span></div>
        ${ledger.length ? `
          <div class="table-responsive"><table class="data-table"><thead><tr><th>Date</th><th>Order</th><th>Type</th><th>Direction</th><th>Amount</th><th>Balance</th><th>Description</th></tr></thead><tbody>${ledgerRows}</tbody></table></div>
        ` : emptyState('The ledger is empty. It records every movement of what GOKEYA owes your store.')}
        ${ledgerResult.status === 'rejected' ? `<p class="data-note">The ledger could not be read: ${escapeHtml(ledgerResult.reason?.message || 'the request failed')}.</p>` : ''}
      </section>

      ${unavailable.length ? `<p class="data-note">Some records could not be read on this visit (${escapeHtml(unavailable.join(', '))}). The rest of the page still shows the records that were available.</p>` : ''}
      <p class="data-note">This screen is read only. Payouts are requested and recorded by GOKEYA. Questions about an amount? Contact ${supportLink()}.</p>
    </div>
  `, { title: 'Finance' });
}

// Transitions mirror merchant_update_order_status exactly. Payment states
// (pending_payment, paid, payment_failed, refunded) are never set here, and
// 'delivered' can only be reached through OTP verification or an audited staff override.
const pendingOrderActions = new Set();

function getEligibleTransitions(status) {
  const map = {
    paid: ['accepted', 'cancelled'],
    accepted: ['preparing', 'cancelled'],
    preparing: ['ready_for_delivery', 'cancelled'],
    ready_for_delivery: ['out_for_delivery', 'cancelled'],
    out_for_delivery: ['cancelled'],
    dispatched: ['cancelled'],
  };
  return map[status] || [];
}

function openOrderModal(orderId) {
  const epoch = routeEpoch, actorId = state.user?.id, merchantId = state.merchant?.merchant_id;
  const current = () => epoch === routeEpoch && actorId === state.user?.id && merchantId === state.merchant?.merchant_id;
  Promise.all([
    supabaseRequest('GET', `orders?order_id=eq.${encodeURIComponent(orderId)}`),
    supabaseRequest('GET', `order_items?order_id=eq.${encodeURIComponent(orderId)}`),
  ]).then(([orderRows, items]) => {
    const order = orderRows?.[0];
    if (!order || !current()) return;
    const transitions = getEligibleTransitions(order.status);
    const otpReady = ['out_for_delivery', 'dispatched'].includes(order.status);
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal large"><div class="modal-header"><h3>Order ${escapeHtml(order.public_reference)}</h3><button class="modal-close" aria-label="Close">&times;</button></div>
      <div class="modal-body">
        <div class="order-detail-grid">
          <div><strong>Customer</strong><p>${escapeHtml(order.customer_full_name)}</p></div>
          <div><strong>Phone</strong><p>${escapeHtml(order.customer_phone)}</p></div>
          <div><strong>Email</strong><p>${escapeHtml(order.customer_email || '—')}</p></div>
          <div><strong>Method</strong><p>${escapeHtml(order.fulfilment_method)}</p></div>
          <div><strong>Total</strong><p>${money(order.total_kobo)}</p></div>
          <div><strong>Status</strong><p><span class="status ${escapeHtml(order.status)}">${escapeHtml(order.status)}</span></p></div>
          ${order.fulfilment_method === 'delivery' ? `<div class="full-width"><strong>Address</strong><p>${escapeHtml([order.house_address, order.landmark, order.lga, order.state].filter(Boolean).join(', '))}</p></div>` : ''}
          ${order.delivery_note ? `<div class="full-width"><strong>Note</strong><p>${escapeHtml(order.delivery_note)}</p></div>` : ''}
        </div>
        <hr>
        <h4>Items</h4>
        <div class="table-responsive"><table class="data-table"><thead><tr><th>Product</th><th>Qty</th><th>Unit Price</th><th>Total</th></tr></thead><tbody>
          ${(items || []).map((i) => `<tr><td>${escapeHtml(i.product_name)}</td><td>${i.quantity}</td><td>${money(i.unit_price_kobo)}</td><td>${money(i.line_total_kobo)}</td></tr>`).join('')}
        </tbody></table></div>
        <hr>
        ${order.fulfilment_method === 'delivery' && ['paid', 'accepted', 'preparing', 'ready_for_delivery', 'out_for_delivery', 'dispatched'].includes(order.status) ? '<section class="order-tools" id="merchant-courier-selector"></section><hr>' : ''}
        <section class="order-tools">
          <h4>Tracking reference</h4>
          <form id="tracking-form" class="inline-form">
            <input id="tracking-reference" name="tracking_reference" value="${escapeHtml(order.tracking_reference || '')}" placeholder="e.g. courier waybill / tracking number" maxlength="120">
            <button type="submit" class="btn btn-primary">Save tracking</button>
          </form>
          <p class="form-hint">Only the tracking reference is written. Payment status is managed by GOKEYA and cannot be changed manually.</p>
        </section>
        ${otpReady ? `
          <section class="order-tools otp-tools">
            <h4>Confirm delivery</h4>
            <p class="form-hint">The customer shares their private 6-digit code only when the parcel is handed to them. Your delivery person relays it to you; GOKEYA verifies it. You cannot view the stored code.</p>
            <form id="otp-form" class="inline-form">
              <input id="delivery-otp" name="delivery_otp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" minlength="6" placeholder="6-digit code" autocomplete="one-time-code" required>
              <button type="submit" class="btn btn-primary">Verify and complete</button>
              <button type="button" class="btn btn-secondary" id="otp-regenerate">Issue new code</button>
            </form>
            <p class="form-hint">Five incorrect attempts temporarily lock verification. An expired or locked code can be replaced here.</p>
          </section>
        ` : ''}
        ${transitions.length ? `
          <section class="order-tools">
            <h4>Update fulfilment status</h4>
            <div class="transition-list">
              ${transitions.map((next) => `<button type="button" class="btn ${next === 'cancelled' ? 'btn-danger' : 'btn-primary'}" data-next="${next}">Mark as ${next}</button>`).join('')}
            </div>
            <p class="form-hint">Statuses are validated by the merchant_update_order_status RPC; unavailable transitions are hidden.</p>
          </section>
        ` : '<p class="form-hint">No further fulfilment status changes are available for this order.</p>'}
        <p class="error-message" role="alert" data-order-action-error hidden></p>
        <p class="data-note">Need help with this order? Contact support at ${supportLink()}.</p>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary modal-close">Close</button></div>
    </div>
  `;
    let closed = false, needsRefresh = false, courierController = null;
    const active = () => !closed && modal.isConnected && current();
    function closeModal() {
      closed = true;
      courierController?.destroy();
      modal.remove();
    }
    function setActionButtons(disabled) {
      modal.querySelectorAll('button[type="submit"], #otp-regenerate, [data-next]').forEach((button) => { button.disabled = disabled; });
    }
    function beginAction() {
      if (!active() || needsRefresh || pendingOrderActions.has(orderId)) return false;
      const notice = modal.querySelector('[data-order-action-error]');
      if (notice) { notice.hidden = true; notice.textContent = ''; }
      pendingOrderActions.add(orderId); setActionButtons(true); return true;
    }
    function endAction() {
      pendingOrderActions.delete(orderId);
      if (active()) setActionButtons(needsRefresh);
    }
    function actionError(message) {
      const notice = modal.querySelector('[data-order-action-error]');
      if (notice) { notice.textContent = message; notice.hidden = false; }
      toast(message, 'error');
    }
    async function mutateOrder(name, params, success, prefix, { complete = false, confirmation = false } = {}) {
      if (!beginAction()) return;
      try {
        const result = await rpc(name, params);
        if (!active()) return;
        if (confirmation && result === false) {
          modal.querySelector('#delivery-otp').value = '';
          actionError('That code is incorrect. Check the code and try again.');
          return;
        }
        if (result !== true) throw new Error('The server did not confirm this change.');
        toast(success);
        if (complete) { closeModal(); renderOrders(); }
      } catch (err) {
        if (!active()) return;
        needsRefresh = true;
        if (confirmation) modal.querySelector('#delivery-otp').value = '';
        actionError(`${prefix}: ${err.message} Close this dialog, refresh the order and reopen it before trying another action.`);
      } finally { endAction(); }
    }
    document.body.append(modal);
    mountDialog(modal, { onClose: closeModal });

    const courierSlot = modal.querySelector('#merchant-courier-selector');
    const courierRpc = async (name, params) => {
      const requireActive = () => {
        if (active()) return;
        courierController?.destroy();
        throw new Error('Refresh the order before using delivery partner actions.');
      };
      requireActive();
      const result = await rpc(name, params).catch((err) => { requireActive(); throw err; });
      requireActive();
      return result;
    };
    if (courierSlot) courierController = mountCourierSelector(courierSlot, {
      rpc: courierRpc, merchantId, orderId, escapeHtml,
      toast: (message) => { if (active()) toast(message); },
    });

    modal.querySelector('#tracking-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!beginAction()) return;
      const value = modal.querySelector('#tracking-reference').value.trim();
      try {
        // Deliberately limited to the tracking field — status is never patched here.
        await supabaseRequest('PATCH', `orders?order_id=eq.${encodeURIComponent(orderId)}`, { tracking_reference: value || null });
        if (!active()) return;
        toast('Tracking reference saved.');
        closeModal();
        renderOrders();
      } catch (err) {
        if (active()) {
          needsRefresh = true;
          actionError(`Tracking could not be saved: ${err.message}. Close this dialog, refresh the order and reopen it before trying another action.`);
        }
      } finally { endAction(); }
    });

    modal.querySelector('#otp-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = modal.querySelector('#delivery-otp').value.trim();
      await mutateOrder('merchant_confirm_delivery_otp', { p_order_id: orderId, p_otp: value },
        'Delivery code verified. Order marked as delivered.', 'Delivery could not be confirmed', { complete: true, confirmation: true });
    });

    modal.querySelector('#otp-regenerate')?.addEventListener('click', async () => {
      await mutateOrder('merchant_regenerate_delivery_otp', { p_order_id: orderId },
        'A new delivery code has been created. The customer can reveal it in their order.', 'Could not issue a new code');
    });

    modal.querySelectorAll('[data-next]').forEach((button) => {
      button.addEventListener('click', async () => {
        if (!active() || needsRefresh || pendingOrderActions.has(orderId)) return;
        const next = button.dataset.next;
        let reason = null;
        if (next === 'cancelled') {
          reason = prompt('Reason for cancellation (optional):', '') || null;
        }
        await mutateOrder('merchant_update_order_status', { p_order_id: orderId, p_next_status: next, p_reason: reason },
          `Order marked as ${next}.`, 'Status could not be updated', { complete: true });
      });
    });
  }).catch((err) => { if (current()) toast(err.message, 'error'); });
}

async function renderCoupons() {
  const epoch = routeEpoch;
  setPage('<div class="loading">Loading coupons...</div>');
  try {
    const coupons = await supabaseRequest('GET', `merchant_coupons?merchant_id=eq.${state.merchant.merchant_id}&order=created_at.desc`);
    // The merchant may have navigated away while the data was loading.
    if (epoch !== routeEpoch) return;
    setPage(`
      <div class="dashboard-page">
        <div class="page-header"><h1>Coupons</h1><button class="btn btn-primary" id="add-coupon-btn">Create Coupon</button></div>
        <div class="table-responsive"><table class="data-table"><thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Value</th><th>Min Purchase</th><th>Max Discount</th><th>Usage</th><th>Status</th><th>Expires</th><th>Actions</th></tr></thead><tbody id="coupon-table-body">
          ${(coupons||[]).map(c => `<tr><td>${escapeHtml(c.code)}</td><td>${escapeHtml(c.name)}</td><td>${c.discount_type}</td><td>${c.discount_type==='percentage'?c.discount_value/100+'%':money(c.discount_value)}</td><td>${money(c.min_purchase_kobo)}</td><td>${c.max_discount_kobo?money(c.max_discount_kobo):'—'}</td><td>${c.usage_count}/${c.usage_limit||'∞'}</td><td><span class="status ${c.is_active?'active':'inactive'}">${c.is_active?'Active':'Inactive'}</span></td><td>${c.expires_at?formatDate(c.expires_at):'Never'}</td><td><button class="btn btn-sm btn-edit" data-id="${c.coupon_id}">Edit</button><button class="btn btn-sm btn-${c.is_active?'deactivate':'activate'}" data-id="${c.coupon_id}">${c.is_active?'Deactivate':'Activate'}</button></td></tr>`).join('') || '<tr><td colspan="11" class="empty-state">No coupons yet.</td></tr>'}
        </tbody></table></div>
      </div>
    `, { title: 'Coupons' });

    $('#add-coupon-btn')?.addEventListener('click', () => openCouponModal());
    $('#coupon-table-body')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.classList.contains('btn-edit')) openCouponModal(id);
      else if (btn.classList.contains('btn-deactivate')) toggleCoupon(id, false);
      else if (btn.classList.contains('btn-activate')) toggleCoupon(id, true);
    });
  } catch (e) {
    if (epoch !== routeEpoch) return;
    setPage(`<div class="error-state"><strong>Failed to load coupons</strong><p>${escapeHtml(e.message)}</p></div>`);
  }
}

function openCouponModal(couponId = null) {
  const isEdit = !!couponId;
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal"><div class="modal-header"><h3>${isEdit?'Edit':'Create'} Coupon</h3><button class="modal-close" aria-label="Close">&times;</button></div>
    <form id="coupon-form" class="modal-body">
      <input type="hidden" name="coupon_id" value="${couponId||''}">
      <div class="form-grid">
        <div class="form-group"><label>Code *</label><input name="code" ${isEdit?'readonly':''} required placeholder="SUMMER20"></div>
        <div class="form-group"><label>Name *</label><input name="name" required placeholder="Summer Sale"></div>
      </div>
      <div class="form-group"><label>Description</label><textarea name="description" rows="2"></textarea></div>
      <div class="form-grid">
        <div class="form-group"><label>Discount Type *</label><select name="discount_type" required><option value="percentage">Percentage</option><option value="fixed">Fixed Amount</option></select></div>
        <div class="form-group"><label>Discount Value *</label><input name="discount_value" type="number" step="0.01" min="0.01" required placeholder="e.g., 20 for 20% or 5000 for ₦50"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>Min Purchase (₦)</label><input name="min_purchase_kobo" type="number" step="0.01" min="0" value="0" placeholder="0"></div>
        <div class="form-group"><label>Max Discount (₦)</label><input name="max_discount_kobo" type="number" step="0.01" min="0" placeholder="Optional"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>Usage Limit</label><input name="usage_limit" type="number" min="1" placeholder="Optional"></div>
        <div class="form-group"><label>Per Customer Limit</label><input name="per_customer_limit" type="number" min="1" value="1"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>Applies To</label><select name="applies_to"><option value="store">Store-wide</option><option value="product">Specific Products</option><option value="category">Specific Categories</option></select></div>
      </div>
      <div class="form-grid" id="product-fields" hidden>
        <div class="form-group"><label>Product IDs (comma-separated UUIDs)</label><input name="product_ids" placeholder="uuid1,uuid2,uuid3"></div>
      </div>
      <div class="form-grid" id="category-fields" hidden>
        <div class="form-group"><label>Category IDs (comma-separated UUIDs)</label><input name="category_ids" placeholder="uuid1,uuid2,uuid3"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>Starts At</label><input name="starts_at" type="datetime-local" value="${new Date().toISOString().slice(0,16)}"></div>
        <div class="form-group"><label>Expires At</label><input name="expires_at" type="datetime-local"></div>
      </div>
      <div class="form-group checkbox-group"><label><input type="checkbox" name="is_active" ${!isEdit?'checked':''}> Active</label></div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary modal-close">Cancel</button><button type="submit" class="btn btn-primary">${isEdit?'Update':'Create'}</button></div>
    </form></div>
  `;
  document.body.append(modal);
  mountDialog(modal);

  if (isEdit) {
    // Load the coupon. The form works in naira and percentage points; the
    // table stores kobo and basis points. Convert exactly once on the way
    // in, and keep a missing cap empty rather than turning it into 0.
    supabaseRequest('GET', `merchant_coupons?coupon_id=eq.${encodeURIComponent(couponId)}`).then(([c]) => {
      if (!c) return;
      Object.entries(c).forEach(([k,v]) => { const input = modal.querySelector(`[name="${k}"]`); if (input) input.value = v; });
      const valueInput = modal.querySelector('[name="discount_value"]');
      if (valueInput && c.discount_value !== null && c.discount_value !== undefined) {
        // A percentage is stored in basis points, a fixed discount in kobo.
        valueInput.value = c.discount_type === 'percentage' ? Number(c.discount_value) / 100 : koboToNaira(c.discount_value);
      }
      const minInput = modal.querySelector('[name="min_purchase_kobo"]');
      if (minInput) minInput.value = koboToNaira(c.min_purchase_kobo);
      const maxInput = modal.querySelector('[name="max_discount_kobo"]');
      if (maxInput) maxInput.value = koboToNaira(c.max_discount_kobo);
      const startsInput = modal.querySelector('[name="starts_at"]');
      if (startsInput) startsInput.value = toDateTimeLocal(c.starts_at);
      const expiresInput = modal.querySelector('[name="expires_at"]');
      if (expiresInput) expiresInput.value = toDateTimeLocal(c.expires_at);
      modal.querySelector('#product-fields').hidden = c.applies_to !== 'product';
      modal.querySelector('#category-fields').hidden = c.applies_to !== 'category';
    });
  }

  modal.querySelector('[name="applies_to"]')?.addEventListener('change', (e) => {
    modal.querySelector('#product-fields').hidden = e.target.value !== 'product';
    modal.querySelector('#category-fields').hidden = e.target.value !== 'category';
  });

  modal.querySelector('#coupon-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    const payload = {
      merchant_id: state.merchant.merchant_id,
      code: data.code.toUpperCase(),
      name: data.name,
      description: data.description,
      discount_type: data.discount_type,
      discount_value: data.discount_type === 'percentage' ? Math.round(Number(data.discount_value) * 100) : Math.round(Number(data.discount_value) * 100),
      min_purchase_kobo: Math.round((Number(data.min_purchase_kobo) || 0) * 100),
      max_discount_kobo: data.max_discount_kobo ? Math.round(Number(data.max_discount_kobo) * 100) : null,
      usage_limit: data.usage_limit ? Number(data.usage_limit) : null,
      per_customer_limit: Number(data.per_customer_limit) || 1,
      applies_to: data.applies_to,
      product_ids: data.applies_to === 'product' ? data.product_ids.split(',').map(s => s.trim()).filter(Boolean) : [],
      category_ids: data.applies_to === 'category' ? data.category_ids.split(',').map(s => s.trim()).filter(Boolean) : [],
      starts_at: data.starts_at ? new Date(data.starts_at).toISOString() : new Date().toISOString(),
      expires_at: data.expires_at ? new Date(data.expires_at).toISOString() : null,
      is_active: data.is_active === 'on',
      created_by: state.user.id,
    };
    try {
      if (isEdit) {
        await supabaseRequest('PATCH', `merchant_coupons?coupon_id=eq.${couponId}`, payload);
      } else {
        await supabaseRequest('POST', 'merchant_coupons', payload);
      }
      toast(`Coupon ${isEdit?'updated':'created'}.`);
      modal.remove();
      renderCoupons();
    } catch (err) { toast(err.message, 'error'); }
  });
}

async function toggleCoupon(id, active) {
  try {
    await supabaseRequest('PATCH', `merchant_coupons?coupon_id=eq.${id}`, { is_active: active });
    toast(`Coupon ${active?'activated':'deactivated'}.`);
    renderCoupons();
  } catch (err) { toast(err.message, 'error'); }
}

async function renderReferrals() {
  const epoch = routeEpoch;
  setPage('<div class="loading">Loading referrals...</div>');
  try {
    const campaigns = await supabaseRequest('GET', `merchant_referral_campaigns?merchant_id=eq.${state.merchant.merchant_id}&order=created_at.desc`);
    // The merchant may have navigated away while the data was loading.
    if (epoch !== routeEpoch) return;
    setPage(`
      <div class="dashboard-page">
        <div class="page-header"><h1>Referral Program</h1><button class="btn btn-primary" id="add-campaign-btn">Create Campaign</button></div>
        ${(campaigns||[]).map(c => `
          <section class="section-card campaign-card">
            <div class="campaign-header"><h3>${escapeHtml(c.name)}</h3><span class="status ${c.is_active?'active':'inactive'}">${c.is_active?'Active':'Inactive'}</span></div>
            <p>${escapeHtml(c.description||'')}</p>
            <div class="campaign-stats">
              <div><strong>${c.commission_bps/100}%</strong> commission</div>
              <div><strong>${c.customer_discount_bps/100}%</strong> customer discount</div>
              ${c.max_commission_kobo?`<div>Max ₦${money(c.max_commission_kobo)} per order</div>`:''}
              <div>Min order: ${money(c.min_order_kobo)}</div>
            </div>
            <div class="campaign-actions">
              <button class="btn btn-secondary" data-action="codes" data-campaign="${c.campaign_id}">Manage Codes</button>
              <button class="btn btn-secondary" data-action="attributions" data-campaign="${c.campaign_id}">View Attributions</button>
              <button class="btn btn-${c.is_active?'secondary':'primary'}" data-action="toggle" data-campaign="${c.campaign_id}">${c.is_active?'Deactivate':'Activate'}</button>
            </div>
          </section>
        `).join('') || '<p class="empty-state">No campaigns yet. Create one to start earning from referrals.</p>'}
      </div>
    `, { title: 'Referrals' });

    $('#add-campaign-btn')?.addEventListener('click', () => openCampaignModal());
    $$('[data-action="codes"]').forEach(btn => btn.addEventListener('click', () => openCodesModal(btn.dataset.campaign)));
    $$('[data-action="attributions"]').forEach(btn => btn.addEventListener('click', () => openAttributionsModal(btn.dataset.campaign)));
    $$('[data-action="toggle"]').forEach(btn => btn.addEventListener('click', () => toggleCampaign(btn.dataset.campaign)));
  } catch (e) {
    if (epoch !== routeEpoch) return;
    setPage(`<div class="error-state"><strong>Failed to load referrals</strong><p>${escapeHtml(e.message)}</p></div>`);
  }
}

function openCampaignModal(campaignId = null) {
  const isEdit = !!campaignId;
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal"><div class="modal-header"><h3>${isEdit?'Edit':'Create'} Referral Campaign</h3><button class="modal-close" aria-label="Close">&times;</button></div>
    <form id="campaign-form" class="modal-body">
      <input type="hidden" name="campaign_id" value="${campaignId||''}">
      <div class="form-group"><label>Name *</label><input name="name" required placeholder="Summer Referral Program"></div>
      <div class="form-group"><label>Description</label><textarea name="description" rows="2"></textarea></div>
      <div class="form-grid">
        <div class="form-group"><label>Commission (%) *</label><input name="commission_bps" type="number" step="0.01" min="0" max="100" required placeholder="e.g., 5 for 5%"></div>
        <div class="form-group"><label>Customer Discount (%)</label><input name="customer_discount_bps" type="number" step="0.01" min="0" max="100" value="0" placeholder="e.g., 10 for 10%"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>Max Commission per Order (₦)</label><input name="max_commission_kobo" type="number" step="0.01" min="0" placeholder="Optional"></div>
        <div class="form-group"><label>Min Order Value (₦)</label><input name="min_order_kobo" type="number" step="0.01" min="0" value="0"></div>
      </div>
      <div class="form-group"><label>Applies To</label><select name="applies_to"><option value="store">Store-wide</option><option value="product">Specific Products</option><option value="category">Specific Categories</option></select></div>
      <div class="form-grid" id="campaign-product-fields" hidden><div class="form-group"><label>Product IDs (comma-separated)</label><input name="product_ids" placeholder="uuid1,uuid2"></div></div>
      <div class="form-grid" id="campaign-category-fields" hidden><div class="form-group"><label>Category IDs (comma-separated)</label><input name="category_ids" placeholder="uuid1,uuid2"></div></div>
      <div class="form-grid">
        <div class="form-group"><label>Starts At</label><input name="starts_at" type="datetime-local" value="${new Date().toISOString().slice(0,16)}"></div>
        <div class="form-group"><label>Expires At</label><input name="expires_at" type="datetime-local"></div>
      </div>
      <div class="form-group checkbox-group"><label><input type="checkbox" name="is_active" ${!isEdit?'checked':''}> Active</label></div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary modal-close">Cancel</button><button type="submit" class="btn btn-primary">${isEdit?'Update':'Create'}</button></div>
    </form></div>
  `;
  document.body.append(modal);
  mountDialog(modal);

  if (isEdit) {
    // Load the campaign. The form works in percentage points and naira; the
    // table stores basis points and kobo. Convert exactly once on the way in.
    supabaseRequest('GET', `merchant_referral_campaigns?campaign_id=eq.${encodeURIComponent(campaignId)}`).then(([c]) => {
      if (!c) return;
      Object.entries(c).forEach(([k,v]) => { const input = modal.querySelector(`[name="${k}"]`); if (input) input.value = v; });
      const commissionInput = modal.querySelector('[name="commission_bps"]');
      if (commissionInput && c.commission_bps !== null && c.commission_bps !== undefined) commissionInput.value = Number(c.commission_bps) / 100;
      const discountInput = modal.querySelector('[name="customer_discount_bps"]');
      if (discountInput && c.customer_discount_bps !== null && c.customer_discount_bps !== undefined) discountInput.value = Number(c.customer_discount_bps) / 100;
      const maxInput = modal.querySelector('[name="max_commission_kobo"]');
      if (maxInput) maxInput.value = koboToNaira(c.max_commission_kobo);
      const minInput = modal.querySelector('[name="min_order_kobo"]');
      if (minInput) minInput.value = koboToNaira(c.min_order_kobo);
      const startsInput = modal.querySelector('[name="starts_at"]');
      if (startsInput) startsInput.value = toDateTimeLocal(c.starts_at);
      const expiresInput = modal.querySelector('[name="expires_at"]');
      if (expiresInput) expiresInput.value = toDateTimeLocal(c.expires_at);
      modal.querySelector('#campaign-product-fields').hidden = c.applies_to !== 'product';
      modal.querySelector('#campaign-category-fields').hidden = c.applies_to !== 'category';
    });
  }

  modal.querySelector('[name="applies_to"]')?.addEventListener('change', (e) => {
    modal.querySelector('#campaign-product-fields').hidden = e.target.value !== 'product';
    modal.querySelector('#campaign-category-fields').hidden = e.target.value !== 'category';
  });

  modal.querySelector('#campaign-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    const payload = {
      merchant_id: state.merchant.merchant_id,
      name: data.name,
      description: data.description,
      commission_bps: Math.round(Number(data.commission_bps) * 100),
      customer_discount_bps: Math.round((Number(data.customer_discount_bps) || 0) * 100),
      max_commission_kobo: data.max_commission_kobo ? Math.round(Number(data.max_commission_kobo) * 100) : null,
      min_order_kobo: Math.round((Number(data.min_order_kobo) || 0) * 100),
      applies_to: data.applies_to,
      product_ids: data.applies_to === 'product' ? data.product_ids.split(',').map(s => s.trim()).filter(Boolean) : [],
      category_ids: data.applies_to === 'category' ? data.category_ids.split(',').map(s => s.trim()).filter(Boolean) : [],
      starts_at: data.starts_at ? new Date(data.starts_at).toISOString() : new Date().toISOString(),
      expires_at: data.expires_at ? new Date(data.expires_at).toISOString() : null,
      is_active: data.is_active === 'on',
      created_by: state.user.id,
    };
    try {
      if (isEdit) {
        await supabaseRequest('PATCH', `merchant_referral_campaigns?campaign_id=eq.${campaignId}`, payload);
      } else {
        const result = await supabaseRequest('POST', 'merchant_referral_campaigns', payload);
        // Generate first referral code for the merchant
        const code = await rpc('generate_referral_code', {
          p_campaign_id: result[0].campaign_id,
          p_referrer_user_id: state.user.id,
          p_referrer_type: 'merchant',
          p_referrer_merchant_id: state.merchant.merchant_id,
        });
        if (code && code.success === false) {
          toast(`Campaign created, but the first code could not be generated: ${code.error || 'unknown error'}.`, 'error');
        }
      }
      toast(`Campaign ${isEdit?'updated':'created'}.`);
      modal.remove();
      renderReferrals();
    } catch (err) { toast(err.message, 'error'); }
  });
}

async function toggleCampaign(id) {
  const campaign = (await supabaseRequest('GET', `merchant_referral_campaigns?campaign_id=eq.${id}`))[0];
  if (!campaign) return;
  try {
    await supabaseRequest('PATCH', `merchant_referral_campaigns?campaign_id=eq.${id}`, { is_active: !campaign.is_active });
    toast(`Campaign ${!campaign.is_active?'activated':'deactivated'}.`);
    renderReferrals();
  } catch (err) { toast(err.message, 'error'); }
}

function openCodesModal(campaignId) {
  supabaseRequest('GET', `referral_codes?campaign_id=eq.${campaignId}&order=created_at.desc`).then(codes => {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal large"><div class="modal-header"><h3>Referral Codes</h3><button class="modal-close" aria-label="Close">&times;</button></div>
      <div class="modal-body">
        <div class="modal-footer" style="justify-content:flex-start"><button class="btn btn-primary" id="generate-code">Generate Code</button></div>
        <div class="table-responsive"><table class="data-table"><thead><tr><th>Code</th><th>Referrer</th><th>Usage</th><th>Limit</th><th>Status</th><th>Created</th></tr></thead><tbody>
          ${(codes||[]).map(c => `<tr><td>${escapeHtml(c.code)}</td><td>${c.referrer_type} (${c.referrer_user_id})</td><td>${c.usage_count}</td><td>${c.usage_limit||'∞'}</td><td><span class="status ${c.is_active?'active':'inactive'}">${c.is_active?'Active':'Inactive'}</span></td><td>${formatDate(c.created_at)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty-state">No codes yet.</td></tr>'}
        </tbody></table></div>
      </div></div>
    `;
    document.body.append(modal);
    mountDialog(modal);
    modal.querySelector('#generate-code')?.addEventListener('click', async () => {
      try {
        const result = await rpc('generate_referral_code', {
          p_campaign_id: campaignId,
          p_referrer_user_id: state.user.id,
          p_referrer_type: 'merchant',
          p_referrer_merchant_id: state.merchant.merchant_id,
        });
        if (result.success) {
          toast(`Code generated: ${result.code}`);
          modal.remove();
          openCodesModal(campaignId);
        } else {
          toast(result.error, 'error');
        }
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

function openAttributionsModal(campaignId) {
  supabaseRequest('GET', `referral_attributions?campaign_id=eq.${campaignId}&order=created_at.desc`).then(attrs => {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal large"><div class="modal-header"><h3>Referral Attributions</h3><button class="modal-close" aria-label="Close">&times;</button></div>
      <div class="modal-body">
        <div class="table-responsive"><table class="data-table"><thead><tr><th>Customer</th><th>Order</th><th>Order Value</th><th>Commission</th><th>Discount</th><th>Status</th><th>Qualified</th></tr></thead><tbody>
          ${(attrs||[]).map(a => `<tr><td>${escapeHtml(a.referred_customer_email||a.referred_customer_user_id)}</td><td>${escapeHtml(a.order_id)}</td><td>${money(a.order_kobo)}</td><td>${money(a.commission_kobo)}</td><td>${money(a.customer_discount_kobo)}</td><td><span class="status ${escapeHtml(String(a.status).toLowerCase())}">${escapeHtml(a.status)}</span></td><td>${a.qualified_at?formatDate(a.qualified_at):'—'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty-state">No attributions yet.</td></tr>'}
        </tbody></table></div>
      </div></div>
    `;
    document.body.append(modal);
    mountDialog(modal);
  });
}

function renderAnalytics() {
  if (analyticsView) analyticsView.render();
  else setPage('<div class="error-state"><strong>Analytics is unavailable.</strong><p>Please refresh the page.</p></div>');
}

function detailRow(label, value) {
  const text = value == null || value === '' ? '—' : String(value);
  return `<div class="detail-row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(text)}</dd></div>`;
}

async function renderSettings() {
  const merchant = state.merchant || {};
  const status = merchant.verification_status || 'draft';
  const label = VERIFICATION_LABELS[status] || status;
  const badgeClass = status === 'approved' ? 'approved'
    : ['rejected', 'suspended', 'expired', 'needs_more_information'].includes(status) ? 'rejected' : 'pending';
  const storeLink = (path, text) => `<a class="btn btn-secondary" href="${escapeHtml(customerSiteUrl(path))}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`;

  setPage(`
    <div class="dashboard-page">
      <div class="page-header">
        <h1>Settings</h1>
        <span class="status-badge ${badgeClass}">${escapeHtml(label)}</span>
      </div>
      ${sellingBlockedNotice(merchant)}
      ${verificationProgress(merchant)}
      <div class="settings-grid">
        <section class="section-card">
          <div class="section-header"><h2>Store details</h2><a href="/store" data-path="/store" class="btn btn-link">Edit in Store</a></div>
          <dl class="detail-list">
            ${detailRow('Business name', merchant.business_name)}
            ${detailRow('Display name', merchant.display_name)}
            ${detailRow('Category', merchant.category)}
            ${detailRow('Store slug', merchant.store_slug)}
            ${detailRow('Business phone', merchant.business_phone)}
            ${detailRow('Business address', merchant.business_address)}
            ${detailRow('State / LGA', [merchant.state, merchant.lga].filter(Boolean).join(' / '))}
            ${detailRow('Store logo', merchant.store_logo_url ? 'Uploaded' : 'Not uploaded')}
            ${detailRow('Cover image', merchant.store_cover_url ? 'Uploaded' : 'Not uploaded')}
            ${detailRow('Merchant ID', merchant.merchant_id)}
          </dl>
          <p class="form-hint">Editable profile fields are saved on the Store page. When your merchant record is not owner-editable, that page reports the restriction instead of silently discarding changes.</p>
        </section>
        <section class="section-card">
          <div class="section-header"><h2>Privacy & verification</h2></div>
          <dl class="detail-list">
            ${detailRow('Verification status', label)}
            ${detailRow('Decision owner', 'GOKEYA verification staff')}
            ${detailRow('Business location shared publicly', merchant.business_location_public ? 'Yes' : 'No')}
            ${detailRow('Location verification', merchant.location_status || 'unverified')}
            ${detailRow('Record created', merchant.created_at ? formatDate(merchant.created_at) : '')}
            ${detailRow('Last updated', merchant.updated_at ? formatDate(merchant.updated_at) : '')}
          </dl>
          <p class="form-hint">Verification status and sensitive KYC information are never written by this dashboard. Location visibility is read from your merchant record; contact support to request a change. Marketplace privacy and consent preferences are managed on the main GOKEYA site.</p>
          <div class="settings-links">
            ${storeLink('/privacy', 'Privacy policy')}
            ${storeLink('/support', 'Support centre')}
          </div>
        </section>
      </div>
      <form id="settings-delivery-form" class="form-card">
        <section><h3>Delivery preferences</h3>
          <p class="form-hint">These values are read from and saved to your merchant record with the <code>merchant_update_fulfilment_settings</code> RPC on the same Supabase backend. Payment status is never changed here.</p>
          <div class="form-grid">
            <div class="form-group checkbox-group"><label><input type="checkbox" name="delivery_enabled" ${merchant.delivery_enabled ? 'checked' : ''}> Enable delivery</label></div>
            <div class="form-group checkbox-group"><label><input type="checkbox" name="pickup_enabled" ${merchant.pickup_enabled ? 'checked' : ''}> Enable pickup</label></div>
            <div class="form-group"><label>Default delivery fee (₦)</label><input name="default_delivery_fee_kobo" type="number" min="0" step="0.01" value="${(Number(merchant.default_delivery_fee_kobo) || 0) / 100}"></div>
          </div>
          <div class="form-grid">
            <div class="form-group"><label>Delivery terms</label><textarea name="delivery_terms">${escapeHtml(merchant.delivery_terms || '')}</textarea></div>
            <div class="form-group"><label>Pickup instructions</label><textarea name="pickup_instructions">${escapeHtml(merchant.pickup_instructions || '')}</textarea></div>
          </div>
          <div class="settings-actions"><button type="submit" class="btn btn-primary">Save delivery preferences</button><a href="/store" data-path="/store" class="btn btn-link">More store settings</a></div>
        </section>
      </form>
      <div class="settings-grid">
        <section class="section-card">
          <div class="section-header"><h2>Account</h2></div>
          <dl class="detail-list">
            ${detailRow('Email', state.user?.email)}
            ${detailRow('User ID', state.user?.id)}
          </dl>
          <div class="settings-actions"><button class="btn btn-danger" id="sign-out-btn" type="button">Sign Out</button></div>
        </section>
        <section class="section-card">
          <div class="section-header"><h2>Support contact</h2></div>
          <p class="form-hint">Need help with verification, orders or your store? Email ${supportLink()} or open a support request on the main site.</p>
          <div class="settings-links">${storeLink('/support', 'Open support request')}</div>
        </section>
        <section class="section-card">
          <div class="section-header"><h2>Danger zone</h2></div>
          <p class="form-hint">Merchant accounts cannot be deleted from this dashboard. Contact ${supportLink()} for account closure requests.</p>
        </section>
      </div>
    </div>
  `, { title: 'Settings' });

  $('#sign-out-btn')?.addEventListener('click', signOut);
  $('#settings-delivery-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = 'Saving...';
    try {
      const data = Object.fromEntries(new FormData(event.target));
      const saved = {
        delivery_enabled: data.delivery_enabled === 'on',
        pickup_enabled: data.pickup_enabled === 'on',
        delivery_terms: data.delivery_terms || '',
        pickup_instructions: data.pickup_instructions || '',
        default_delivery_fee_kobo: Math.round((Number(data.default_delivery_fee_kobo) || 0) * 100),
      };
      await rpc('merchant_update_fulfilment_settings', {
        p_merchant_id: merchant.merchant_id,
        p_delivery_enabled: saved.delivery_enabled,
        p_pickup_enabled: saved.pickup_enabled,
        p_delivery_terms: saved.delivery_terms,
        p_pickup_instructions: saved.pickup_instructions,
        p_default_delivery_fee_kobo: saved.default_delivery_fee_kobo,
      });
      Object.assign(state.merchant, saved);
      renderSettings();
      toast('Delivery preferences saved.', 'success');
    } catch (err) {
      toast(`Delivery preferences could not be saved: ${err.message}`, 'error');
      button.disabled = false;
      button.textContent = 'Save delivery preferences';
    }
  });
}

async function start() {
  const brand = document.querySelector('.dashboard-header .brand');
  if (brand) brand.href = merchantHref('/', workspaceMount);
  $('#year') && ($('#year').textContent = String(new Date().getFullYear()));
  try { await loadConfig(); }
  catch (e) {
    setPage(`<div class="error-state"><strong>Configuration Error</strong><p>${escapeHtml(e.message)}</p><p><a href="${location.pathname}" style="text-decoration:underline">Try again</a></p></div>`);
    return;
  }

  productImagesView = createProductImages({
    config: () => state.config,
    token: () => state.session?.access_token || state.config?.supabaseAnonKey,
    merchantId: () => state.merchant?.merchant_id,
    request: supabaseRequest,
    toast,
    escapeHtml,
    getProduct: (id) => state.products.find((p) => p.product_id === id),
    onChanged: () => {}, // product gallery changes do not require a full page reload
  });
  analyticsView = createAnalytics({
    state,
    request: supabaseRequest,
    setPage,
    escapeHtml,
    money,
    toast,
  });

  // Delegated navigation works for the desktop nav, the hamburger drawer and
  // inline page links, including after renderNav() re-renders the lists.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target.closest('[data-menu-close]')) { setMenu(false); return; }
    if (event.target.closest('a[data-customer-link]')) { setMenu(false); return; }
    const link = event.target.closest('a[data-path]');
    if (!link) return;
    event.preventDefault();
    navigate(link.dataset.path);
    window.scrollTo(0, 0);
  });
  $('#menu-toggle')?.addEventListener('click', () => setMenu(!$('#mobile-nav')?.classList.contains('open')));
  $('#nav-backdrop')?.addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setMenu(false); });
  $('#sign-out')?.addEventListener('click', signOut);
  handleRoute(location.pathname);
}

start().catch((e) => {
  console.error('Dashboard failed to load', e);
  $('#app').innerHTML = '<div class="error-state"><strong>Something went wrong.</strong>Please refresh and try again.</div>';
});
