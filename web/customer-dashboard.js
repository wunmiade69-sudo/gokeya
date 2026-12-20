/*
 * GOKEYA — Customer dashboard (self-contained ES module).
 *
 * Every value shown here comes from the signed-in customer's own Supabase
 * rows via the REST API (bearer token from the GOKEYA auth session). Nothing is
 * seeded, demoed or invented. When a table is missing or a request fails the
 * UI says so instead of showing fake activity.
 *
 * Public API:
 *   renderCustomerDashboard(container, ctx) -> Promise<{ destroy(): void, refresh(): Promise<void> }>
 *
 * ctx = {
 *   supabaseUrl, anonKey,
 *   navigate(path), toast(message, type), money(kobo),
 *   escapeHtml(value), getUser(), getSession(), getProfile(), signOut()
 * }
 */

import { authSecurityNoticeHtml } from './auth-security.js';

/* ------------------------------------------------------------------ */
/* Static configuration                                                */
/* ------------------------------------------------------------------ */

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'orders', label: 'My orders', icon: 'bag' },
  { id: 'reviews', label: 'Reviews', icon: 'star' },
  { id: 'track', label: 'Track order', icon: 'truck' },
  { id: 'wishlist', label: 'Wishlist', icon: 'heart' },
  { id: 'addresses', label: 'Addresses', icon: 'pin' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'coupons', label: 'Coupons', icon: 'ticket' },
  { id: 'support', label: 'Support', icon: 'help' },
  { id: 'legal', label: 'Legal & privacy', icon: 'shield' },
  { id: 'settings', label: 'Profile & settings', icon: 'user' },
];

const ORDER_STATUS = {
  pending_payment: ['Awaiting payment', 'warn'],
  paid: ['Paid', 'info'],
  accepted: ['Accepted', 'info'],
  preparing: ['Preparing', 'info'],
  ready_for_delivery: ['Ready for collection', 'info'],
  out_for_delivery: ['Out for delivery', 'info'],
  dispatched: ['On the way', 'info'],
  delivered: ['Delivered', 'success'],
  payment_failed: ['Payment failed', 'danger'],
  cancelled: ['Cancelled', 'muted'],
  refunded: ['Refunded', 'muted'],
  delivery_failed: ['Delivery failed', 'danger'],
};

const OTP_STATUSES = new Set(['out_for_delivery', 'dispatched']);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TONES = new Set(['info', 'success', 'warn', 'danger', 'muted']);

const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  truck: '<path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="19" r="2"/><circle cx="18.5" cy="19" r="2"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  ticket: '<path d="M2 9a3 3 0 0 0 0 6v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a3 3 0 0 1 0-6V5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v14" stroke-dasharray="2 3"/>',
  help: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2" y="13" width="4" height="7" rx="2"/><rect x="18" y="13" width="4" height="7" rx="2"/><path d="M20 18a3 3 0 0 1-3 3h-3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-9 6-9-6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  spark: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 16l.7 1.8L21.5 18l-1.8.7L19 20.5l-.7-1.8L16.5 18l1.8-.2Z"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
};

/* ------------------------------------------------------------------ */
/* Local fallbacks (used only when a host helper is not supplied)     */
/* ------------------------------------------------------------------ */

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fallbackMoney(kobo) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency', currency: 'NGN', minimumFractionDigits: 2,
  }).format((Number(kobo) || 0) / 100);
}

/* ------------------------------------------------------------------ */
/* Dashboard factory                                                   */
/* ------------------------------------------------------------------ */

function createDashboard(container, ctx) {
  const base = String(ctx.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(ctx.anonKey || '');
  // Host escapeHtml wins, but never trust its output shape.
  const esc = (value) => {
    if (typeof ctx.escapeHtml === 'function') {
      try { return String(ctx.escapeHtml(value)); } catch (_) { /* fall through */ }
    }
    return fallbackEscape(value);
  };
  const money = (value) => {
    if (typeof ctx.money === 'function') {
      try { return String(ctx.money(value)); } catch (_) { /* fall through */ }
    }
    return fallbackMoney(value);
  };
  const toast = (message, type = 'info') => {
    if (typeof ctx.toast === 'function') {
      try { ctx.toast(message, type); return; } catch (_) { /* fall through */ }
    }
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA dashboard]', message);
  };
  const go = (path) => {
    if (typeof ctx.navigate === 'function') { ctx.navigate(path); return; }
    window.location.assign(path);
  };
  const currentSession = () => {
    try { return (typeof ctx.getSession === 'function' && ctx.getSession()) || null; }
    catch (_) { return null; }
  };
  const currentUser = () => {
    try {
      return (typeof ctx.getUser === 'function' && ctx.getUser())
        || currentSession()?.user
        || null;
    } catch (_) { return null; }
  };

  const bootSession = currentSession();
  const bootUser = currentUser();
  const uid = bootUser?.id ? encodeURIComponent(bootUser.id) : '';

  const state = {
    section: 'overview',
    renderToken: 0,
    user: bootUser,
    profile: null,
    cache: Object.create(null),
    pending: Object.create(null),
    errors: Object.create(null),
    destroyed: false,
    deliveryReveals: new Set(),
  };

  /* -------------------------- tiny helpers ------------------------- */

  const icon = (name, extra = '') => `<svg class="cd-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.spark}</svg>`;

  const safeUrl = (value) => {
    const str = String(value || '').trim();
    if (!str) return '';
    try {
      const url = new URL(str, window.location.origin);
      return url.protocol === 'https:' || (url.origin === window.location.origin && str.startsWith('/')) ? url.href : '';
    } catch (_) { return ''; }
  };

  const formatDate = (value, withTime = false) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-NG', withTime
      ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const titleCase = (value) => String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const chip = (label, tone = 'info') => `<span class="cd-chip cd-chip--${TONES.has(tone) ? tone : 'muted'}">${esc(label)}</span>`;

  const statusInfo = (status) => {
    const key = String(status || '').toLowerCase();
    const found = ORDER_STATUS[key];
    return found ? { label: found[0], tone: found[1] } : { label: titleCase(key || 'Unknown'), tone: 'muted' };
  };

  /**
   * The payment chip.
   *
   * The label comes from the backend payment state, never from the order
   * status: an order can be "delivered" and still be awaiting a refund, and
   * an order can be "paid" while the provider confirmation is still pending.
   */
  const paymentInfo = (order) => {
    const state = String(order?.payment_record?.payment_state || '').toLowerCase();
    if (!order?.payment_record) return { label: 'Payment status unavailable', tone: 'muted' };
    if (state === 'awaiting') return { label: 'Payment pending', tone: 'warn' };
    if (state === 'processing') return { label: 'Payment processing', tone: 'warn' };
    if (state === 'successful') return { label: 'Paid', tone: 'success' };
    if (state === 'failed') return { label: 'Payment failed', tone: 'danger' };
    if (state === 'cancelled') return { label: 'Not paid', tone: 'muted' };
    if (state === 'expired') return { label: 'Payment expired', tone: 'danger' };
    if (state === 'duplicate_prevention') return { label: 'Duplicate payment prevented', tone: 'warn' };
    if (state === 'refund_pending') return { label: 'Refund in progress', tone: 'warn' };
    if (state === 'refund_completed') return { label: 'Refunded', tone: 'muted' };
    if (state === 'refund_partial') return { label: 'Partly refunded', tone: 'warn' };
    return { label: 'Payment being checked', tone: 'muted' };
  };

  const priceMarkup = (product) => {
    if (!product) return '';
    const price = Number(product.price_kobo) || 0;
    const sale = product.sale_price_kobo === null || product.sale_price_kobo === undefined
      ? null : Number(product.sale_price_kobo);
    if (sale !== null && sale < price) {
      return `<span class="cd-price-now">${esc(money(sale))}</span> <s class="cd-price-old">${esc(money(price))}</s>`;
    }
    return `<span class="cd-price-now">${esc(money(price))}</span>`;
  };

  const displayName = () => {
    const p = state.profile || {};
    return p.display_name || p.full_name || state.user?.user_metadata?.full_name || 'there';
  };

  const avatarMarkup = (extra = '') => {
    const p = state.profile || {};
    const url = safeUrl(p.avatar_url);
    const initial = String(displayName()).trim().charAt(0).toUpperCase() || 'P';
    return `<span class="cd-avatar ${extra}" aria-hidden="true">${url
      ? `<img src="${esc(url)}" alt="" loading="lazy">`
      : esc(initial)}</span>`;
  };

  const heading = (title, subtitle, actions = '') => `
    <div class="cd-section-head">
      <div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
      ${actions ? `<div class="cd-section-actions">${actions}</div>` : ''}
    </div>`;

  const emptyState = (iconName, title, text, action = '') => `
    <div class="cd-empty">
      <span class="cd-empty-icon">${icon(iconName)}</span>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      ${action}
    </div>`;

  const errorState = (message) => `
    <div class="cd-error" role="alert">
      <span class="cd-error-icon">!</span>
      <div><strong>We could not load this section</strong><p>${esc(message)}</p>
        <button type="button" class="cd-btn cd-btn--soft" data-action="refresh">${icon('refresh')} Try again</button></div>
    </div>`;

  const skeleton = (kind = 'cards') => {
    const count = kind === 'list' ? 4 : 3;
    return `<div class="cd-skeleton-wrap" role="status" aria-label="Loading">
      ${Array.from({ length: count }, () => (kind === 'list'
        ? '<div class="cd-skeleton cd-skeleton--row"><i></i><i></i><i></i></div>'
        : '<div class="cd-skeleton cd-skeleton--card"><i></i><i></i><i></i></div>')).join('')}
    </div>`;
  };

  /* --------------------------- REST layer -------------------------- */

  const isMissingTable = (err) => err?.status === 404 || err?.code === '42P01'
    || /42P01|does not exist|schema cache/i.test(String(err?.message || ''));

  const normalizeError = (err) => {
    if (err?.code === 'AUTH') return err.message;
    if (isMissingTable(err)) return 'This feature is not set up on your account yet. Please contact support if you expected to see it here.';
    return err?.message || 'Something went wrong. Please try again.';
  };

  /**
   * Calls a database function.
   *
   * The session token is attached by default, because a function that is
   * granted to `authenticated` only — the delivery code, the saved-items
   * list, account closure — is rejected without it. A caller that genuinely
   * needs an anonymous request can ask for one with { auth: false }.
   */
  async function rpc(name, params = {}, { auth = true } = {}) {
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (auth) {
      const token = currentSession()?.access_token;
      if (!token) {
        const err = new Error('Your session has expired. Please sign in again.');
        err.code = 'AUTH';
        throw err;
      }
      headers.Authorization = `Bearer ${token}`;
    }
    let response;
    try {
      response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
    } catch (networkError) {
      const err = new Error('Could not reach GOKEYA. Check your connection and try again.');
      err.cause = networkError;
      throw err;
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) throw new Error(payload?.message || payload?.hint || 'That request could not be completed.');
    return payload;
  }

  async function rest(path, { method = 'GET', body, prefer, auth = true } = {}) {
    const headers = { apikey: anonKey, Accept: 'application/json', 'Content-Type': 'application/json' };
    if (auth) {
      const token = currentSession()?.access_token;
      if (!token) {
        const err = new Error('Your session has expired. Please sign in again.');
        err.code = 'AUTH';
        throw err;
      }
      headers.Authorization = `Bearer ${token}`;
    }
    if (prefer) headers.Prefer = prefer;
    let response;
    try {
      response = await fetch(`${base}/rest/v1/${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (networkError) {
      const err = new Error('Could not reach GOKEYA. Check your connection and try again.');
      err.cause = networkError;
      throw err;
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const err = new Error(payload?.message || payload?.detail || payload?.hint || `Request failed (${response.status})`);
      err.status = response.status;
      err.code = payload?.code || '';
      err.payload = payload;
      throw err;
    }
    return payload;
  }

  async function ensure(key, loader, { force = false } = {}) {
    if (!force && Object.prototype.hasOwnProperty.call(state.cache, key)) return state.cache[key];
    if (state.pending[key]) return state.pending[key];
    state.pending[key] = loader()
      .then((data) => {
        state.cache[key] = data;
        delete state.errors[key];
        return data;
      })
      .catch((err) => {
        state.errors[key] = normalizeError(err);
        state.cache[key] = null;
        throw err;
      })
      .finally(() => { delete state.pending[key]; });
    return state.pending[key];
  }

  const invalidate = (...keys) => {
    keys.forEach((key) => { delete state.cache[key]; delete state.errors[key]; });
  };

  /* ---------------------------- loaders ---------------------------- */

  async function loadProfile() {
    let profile = null;
    if (typeof ctx.getProfile === 'function') {
      try { profile = await ctx.getProfile(); } catch (_) { profile = null; }
    }
    if (!profile) {
      try {
        const rows = await rest(`user_profiles?user_id=eq.${uid}&select=*&limit=1`);
        profile = rows?.[0] || null;
      } catch (_) { profile = null; }
    }
    profile = profile || {};
    const meta = state.user?.user_metadata || {};
    const merged = {
      ...profile,
      full_name: profile.full_name || meta.full_name || '',
      display_name: profile.display_name || meta.full_name || '',
      username: profile.username || meta.username || '',
      email: profile.email || state.user?.email || '',
      phone_number: profile.phone_number || meta.phone_number || '',
      avatar_url: profile.avatar_url || meta.avatar_url || '',
      created_at: profile.created_at || state.user?.created_at || null,
      account_status: profile.account_status || 'active',
    };
    state.profile = merged;
    updateChrome();
    return merged;
  }

  /**
   * The payment state of each order, read from the backend.
   *
   * The order status says where an order is in the store's hands. The payment
   * state says whether the money arrived. They are different facts, so they
   * are read from different places and shown as two separate chips.
   */
  async function loadPaymentStates(orders) {
    const states = new Map();
    const list = (Array.isArray(orders) ? orders : [])
      .filter((order) => order?.public_reference && order?.customer_phone)
      .slice(0, 25);
    await Promise.all(list.map(async (order) => {
      try {
        const result = await rpc('get_order_payment_status', {
          p_public_reference: order.public_reference,
          p_customer_phone: order.customer_phone,
        });
        if (result) states.set(order.public_reference, result);
      } catch (_) { /* the payment state stays unavailable for this order */ }
    }));
    return states;
  }

  async function loadOrders() {
    const select = encodeURIComponent('*,order_items(*),merchants(display_name,store_slug)');
    let orders = [];
    try {
      const rows = await rest(`orders?customer_user_id=eq.${uid}&select=${select}&order=created_at.desc&limit=100`);
      orders = Array.isArray(rows) ? rows : [];
    } catch (err) {
      if (isMissingTable(err)) throw err;
      // Fallback: the relationship expansion can fail on some projects.
      const fallback = await rest(`orders?customer_user_id=eq.${uid}&order=created_at.desc&limit=100`);
      if (!Array.isArray(fallback) || !fallback.length) return [];
      const ids = fallback.map((o) => o.order_id).filter(Boolean);
      let items = [];
      let merchants = [];
      try { items = await rest(`order_items?order_id=in.(${ids.join(',')})&select=*&limit=500`) || []; } catch (_) { /* items stay empty */ }
      const merchantIds = [...new Set(fallback.map((o) => o.merchant_id).filter(Boolean))];
      if (merchantIds.length) {
        try { merchants = await rest(`merchants?merchant_id=in.(${merchantIds.join(',')})&select=merchant_id,display_name,store_slug`) || []; } catch (_) { /* optional */ }
      }
      orders = fallback.map((order) => ({
        ...order,
        order_items: items.filter((item) => item.order_id === order.order_id),
        merchants: merchants.find((m) => m.merchant_id === order.merchant_id) || null,
      }));
    }
    const payments = await loadPaymentStates(orders);
    return orders.map((order) => ({
      ...order,
      payment_record: payments.get(order.public_reference) || null,
    }));
  }

  /**
   * The signed-in customer's saved items.
   *
   * The list is read in one call by public.get_customer_wishlist(), a
   * function that is scoped to the caller inside the database. Assembling it
   * in the browser from public.products and public.merchants cannot work:
   * a store row is not readable by a shopper, so every saved item used to
   * arrive without a name, a price or a picture and was rendered as "No
   * longer available".
   */
  async function loadWishlist() {
    const rows = await rpc('get_customer_wishlist');
    return Array.isArray(rows) ? rows : [];
  }

  async function loadAddresses() {
    const rows = await rest(`customer_addresses?user_id=eq.${uid}&select=*&order=is_default.desc,created_at.desc&limit=100`);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadNotifications() {
    const rows = await rest(`notifications?user_id=eq.${uid}&select=*&order=created_at.desc&limit=50`);
    const list = Array.isArray(rows) ? rows : [];
    updateChrome();
    return list;
  }

  async function loadCoupons() {
    const select = encodeURIComponent('coupon_id,code,name,description,discount_type,discount_value,min_purchase_kobo,max_discount_kobo,usage_limit,usage_count,starts_at,expires_at,merchant_id,merchants(display_name,store_slug)');
    let rows;
    try {
      rows = await rest(`merchant_coupons?is_active=eq.true&select=${select}&order=created_at.desc&limit=24`);
    } catch (err) {
      if (isMissingTable(err)) throw err;
      rows = await rest(`merchant_coupons?is_active=eq.true&select=*&order=created_at.desc&limit=24`);
    }
    const now = Date.now();
    return (Array.isArray(rows) ? rows : []).filter((coupon) => {
      const start = coupon.starts_at ? new Date(coupon.starts_at).getTime() : 0;
      const end = coupon.expires_at ? new Date(coupon.expires_at).getTime() : Infinity;
      const used = Number(coupon.usage_count) || 0;
      const limit = coupon.usage_limit === null || coupon.usage_limit === undefined ? Infinity : Number(coupon.usage_limit);
      return start <= now && end > now && used < limit;
    });
  }

  async function loadTickets() {
    try {
      const rows = await rest(`support_tickets?user_id=eq.${uid}&select=ticket_id,subject,category,status,created_at&order=created_at.desc&limit=20`);
      return Array.isArray(rows) ? rows : [];
    } catch (_) { return []; }
  }

  async function loadReviews() {
    const rows = await rest(`product_reviews?user_id=eq.${uid}&select=review_id,product_id,order_id,rating,title,body,is_approved,verified_purchase,created_at&order=created_at.desc&limit=100`);
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return [];
    const ids = [...new Set(list.map((r) => r.product_id).filter(Boolean))];
    let products = [];
    if (ids.length) {
      try { products = await rest(`products?product_id=in.(${ids.join(',')})&select=product_id,name&limit=200`) || []; }
      catch (_) { products = []; }
    }
    const names = new Map(products.map((p) => [String(p.product_id), String(p.name || '')]));
    // Fallback for products the public catalogue cannot expose (e.g. a draft
    // listing): read the customer's own order-item name for that order.
    const missing = list.filter((r) => !names.get(String(r.product_id)) && r.order_id);
    if (missing.length) {
      const orderIds = [...new Set(missing.map((r) => r.order_id))];
      try {
        const items = await rest(`order_items?order_id=in.(${orderIds.join(',')})&select=order_id,product_id,product_name&limit=500`) || [];
        (Array.isArray(items) ? items : []).forEach((item) => {
          const match = list.find((r) => r.order_id === item.order_id && r.product_id === item.product_id);
          if (match && item.product_name) names.set(String(item.product_id), String(item.product_name));
        });
      } catch (_) { /* product name is optional; the review itself is still shown */ }
    }
    return list.map((review) => ({ ...review, product_name: names.get(String(review.product_id)) || '' }));
  }

  const isUnread = (notification) => Boolean(notification)
    && String(notification.status || '').toLowerCase() !== 'read'
    && !notification.read_at;

  const unreadCount = () => (state.cache.notifications || []).filter(isUnread).length;

  /* --------------------------- navigation -------------------------- */

  const view = () => container.querySelector('#cd-view');
  const appRoot = () => container.querySelector('.cd-app');
  const drawerMq = () => (typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 980px)') : { matches: false, addEventListener() {}, removeEventListener() {} });

  /* The mobile/tablet navigation drawer reuses the same section buttons as the
   * desktop sidebar; only its container changes. Desktop layout is untouched. */
  function openNav() {
    const app = appRoot();
    if (!app) return;
    app.classList.add('cd-nav-open');
    const backdrop = container.querySelector('.cd-nav-backdrop');
    if (backdrop) backdrop.hidden = false;
    const toggle = container.querySelector('.cd-nav-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
    // Focus must wait for the drawer to become visible: while the panel is
    // still `visibility: hidden` the close button cannot take focus.
    requestAnimationFrame(() => {
      const close = container.querySelector('.cd-nav-close');
      if (!close) return;
      close.focus({ preventScroll: true });
      if (document.activeElement !== close) {
        // The visibility transition starts on the next frame; retry once it has.
        setTimeout(() => close.focus({ preventScroll: true }), 80);
      }
    });
  }

  function closeNav({ returnFocus = true } = {}) {
    const app = appRoot();
    if (!app) return;
    app.classList.remove('cd-nav-open');
    const backdrop = container.querySelector('.cd-nav-backdrop');
    if (backdrop) backdrop.hidden = true;
    const toggle = container.querySelector('.cd-nav-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    if (returnFocus && drawerMq().matches) toggle?.focus({ preventScroll: true });
  }

  const navIsOpen = () => Boolean(appRoot()?.classList.contains('cd-nav-open'));

  function onDrawerKeydown(event) {
    if (!navIsOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeNav();
      return;
    }
    if (event.key !== 'Tab') return;
    const sidebar = container.querySelector('.cd-sidebar');
    if (!sidebar) return;
    const focusable = [...sidebar.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.disabled && el.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function onDrawerBreakpoint(event) {
    if (!event.matches) closeNav({ returnFocus: false });
  }

  document.addEventListener('keydown', onDrawerKeydown);
  const mq = drawerMq();
  mq.addEventListener?.('change', onDrawerBreakpoint);

  function updateChrome() {
    const greeting = container.querySelector('#cd-greeting');
    if (greeting) greeting.textContent = `Hello, ${displayName()}`;
    const avatarSlot = container.querySelector('#cd-avatar-slot');
    if (avatarSlot) avatarSlot.innerHTML = avatarMarkup();
    const count = unreadCount();
    const badge = container.querySelector('#cd-notif-badge');
    if (badge) {
      badge.textContent = String(count);
      badge.hidden = !count;
    }
    const navBadge = container.querySelector('#cd-nav-dot');
    if (navBadge) {
      navBadge.textContent = String(count);
      navBadge.hidden = !count;
    }
    const unreadLabel = count ? `${count} unread notification${count === 1 ? '' : 's'}` : 'No unread notifications';
    const notifButton = container.querySelector('#cd-notif-button');
    if (notifButton) notifButton.setAttribute('aria-label', `Open notifications. ${unreadLabel}`);
    const navNotif = container.querySelector('.cd-nav-item[data-section="notifications"]');
    if (navNotif) navNotif.setAttribute('aria-label', `Notifications. ${unreadLabel}`);
    const srLabel = container.querySelector('#cd-notif-sr');
    if (srLabel) srLabel.textContent = unreadLabel;
  }

  function renderShell() {
    container.innerHTML = `
      <div class="cd-app">
        <aside class="cd-sidebar" id="cd-sidebar" aria-label="Customer dashboard navigation">
          <div class="cd-side-head">
            <div class="cd-brand">
              <img class="cd-brand-mark" src="/assets/brand/gokeya-symbol.svg" alt="GOKEYA" width="40" height="40">
              <span class="cd-brand-text">GOKEYA <strong>account</strong><small>YOUR SHOPPING SPACE</small></span>
            </div>
            <button type="button" class="cd-nav-close" data-action="close-nav" aria-label="Close navigation menu">${icon('close')}</button>
          </div>
          <p class="cd-side-label">MY ACCOUNT</p>
          <nav class="cd-nav" aria-label="Dashboard sections">
            ${SECTIONS.map((section) => `
              <button type="button" class="cd-nav-item${section.id === state.section ? ' is-active' : ''}"
                data-section="${section.id}"${section.id === state.section ? ' aria-current="page"' : ''}>
                ${icon(section.icon)} <span>${esc(section.label)}</span>
                ${section.id === 'notifications'
                  ? `<span class="cd-nav-badge" id="cd-nav-dot" hidden aria-hidden="true">0</span><span class="cd-sr-only" id="cd-notif-sr">No unread notifications</span>`
                  : ''}
              </button>`).join('')}
          </nav>
          <div class="cd-side-foot">
            <strong>Need a hand?</strong>
            <p>Our customer care team is here for orders, payments and account help.</p>
            <button type="button" class="cd-text-btn" data-route="/support">Visit support ${icon('arrow')}</button>
          </div>
        </aside>
        <div class="cd-nav-backdrop" data-action="close-nav" hidden></div>
        <div class="cd-main">
          <header class="cd-topbar">
            <button type="button" class="cd-nav-toggle" data-action="toggle-nav"
              aria-label="Open navigation menu" aria-expanded="false" aria-controls="cd-sidebar">${icon('menu')}</button>
            <div>
              <span class="cd-eyebrow">WELCOME BACK</span>
              <h1 id="cd-greeting">Hello, ${esc(displayName())}</h1>
            </div>
            <div class="cd-topbar-actions">
              <button type="button" class="cd-icon-btn" id="cd-notif-button" data-section="notifications" aria-label="Open notifications">
                ${icon('bell')}<span class="cd-badge" id="cd-notif-badge" hidden>0</span>
              </button>
              <button type="button" class="cd-profile-btn" data-section="settings" aria-label="Open profile and settings">
                <span id="cd-avatar-slot">${avatarMarkup()}</span>
              </button>
            </div>
          </header>
          <div class="cd-alert" id="cd-alert" role="status" aria-live="polite" hidden>
            <span id="cd-alert-text"></span>
            <button type="button" class="cd-icon-btn cd-icon-btn--small" data-action="close-alert" aria-label="Dismiss message">×</button>
          </div>
          <div class="cd-view" id="cd-view" role="region" aria-label="Dashboard content" tabindex="-1"></div>
        </div>
      </div>`;
    updateChrome();
  }

  function showAlert(message, type = 'info') {
    const alert = container.querySelector('#cd-alert');
    const text = container.querySelector('#cd-alert-text');
    if (!alert || !text) return;
    text.textContent = String(message || '');
    alert.className = `cd-alert cd-alert--${['info', 'success', 'warn', 'danger'].includes(type) ? type : 'info'}`;
    alert.hidden = false;
  }

  function hideAlert() {
    const alert = container.querySelector('#cd-alert');
    if (alert) alert.hidden = true;
  }

  /* -------------------------- view renderers ----------------------- */

  function statCard(label, value, note, section, iconName) {
    return `<button type="button" class="cd-stat" data-section="${section}">
      <span class="cd-stat-top"><span class="cd-stat-icon">${icon(iconName)}</span><span class="cd-stat-label">${esc(label)}</span></span>
      <strong>${esc(value)}</strong><small>${esc(note)}</small>
    </button>`;
  }

  async function renderOverview() {
    const keys = ['profile', 'orders', 'notifications', 'wishlist', 'addresses', 'coupons'];
    const results = await Promise.allSettled(keys.map((key) => ensure(key, ({
      profile: loadProfile, orders: loadOrders, notifications: loadNotifications,
      wishlist: loadWishlist, addresses: loadAddresses, coupons: loadCoupons,
    })[key])));
    const data = {};
    results.forEach((result, index) => { data[keys[index]] = result.status === 'fulfilled' ? result.value : null; });

    const orders = data.orders || [];
    const notes = data.notifications || [];
    const wishes = data.wishlist || [];
    const addresses = data.addresses || [];
    const offers = data.coupons || [];
    const name = String(displayName()).split(' ')[0] || 'there';
    const memberSince = state.profile?.created_at
      ? formatDate(state.profile.created_at)
      : '—';

    const checklist = [];
    if (!state.profile?.display_name) checklist.push(`<li><span>${icon('user')}</span><div><strong>Complete your profile</strong><small>Add a display name so stores know who they are serving.</small></div><button type="button" class="cd-text-btn" data-section="settings">Open ${icon('arrow')}</button></li>`);
    if (!addresses.length) checklist.push(`<li><span>${icon('pin')}</span><div><strong>Save a delivery address</strong><small>Checkout is quicker when your details are ready.</small></div><button type="button" class="cd-text-btn" data-section="addresses">Add one ${icon('arrow')}</button></li>`);
    if (!wishes.length) checklist.push(`<li><span>${icon('heart')}</span><div><strong>Save something you love</strong><small>Tap the heart on any product to keep it here.</small></div><button type="button" class="cd-text-btn" data-route="/discover">Browse ${icon('arrow')}</button></li>`);

    return `
      <section class="cd-hero-card">
        <div>
          <span class="cd-eyebrow">GOKEYA ACCOUNT</span>
          <h2>Good to see you, ${esc(name)}.</h2>
          <p>Your orders, saved finds and account details — all in one calm place.</p>
          <div class="cd-hero-actions">
            <button type="button" class="cd-btn cd-btn--primary" data-route="/discover">Continue shopping ${icon('arrow')}</button>
            <button type="button" class="cd-btn cd-btn--ghost" data-section="track">Track an order</button>
          </div>
        </div>
        <div class="cd-hero-mark" aria-hidden="true">${icon('spark')}</div>
      </section>

      <div class="cd-stat-grid">
        ${statCard('Orders', data.orders === null ? '—' : String(orders.length), 'Your real order history', 'orders', 'bag')}
        ${statCard('Unread alerts', data.notifications === null ? '—' : String(notes.filter(isUnread).length), 'From your notifications', 'notifications', 'bell')}
        ${statCard('Saved items', data.wishlist === null ? '—' : String(wishes.length), 'On your wishlist', 'wishlist', 'heart')}
        ${statCard('Addresses', data.addresses === null ? '—' : String(addresses.length), 'Saved delivery details', 'addresses', 'pin')}
      </div>

      <div class="cd-overview-grid">
        <section class="cd-panel">
          ${heading('Recent orders', 'Your latest purchases, straight from your order history.', `<button type="button" class="cd-text-btn" data-section="orders">See all ${icon('arrow')}</button>`)}
          ${data.orders === null
            ? errorState(state.errors.orders || 'Orders could not be loaded.')
            : (orders.length
              ? `<div class="cd-mini-orders">${orders.slice(0, 3).map((order) => orderCard(order, true)).join('')}</div>`
              : emptyState('bag', 'No orders yet', 'When you place an order on GOKEYA, it will appear here with its live status.', '<button type="button" class="cd-btn cd-btn--primary" data-route="/discover">Explore the marketplace</button>'))}
        </section>
        <div class="cd-overview-side">
          <section class="cd-panel cd-panel--soft">
            ${heading('Your account', `Member since ${esc(memberSince)}`)}
            <div class="cd-member-row">${avatarMarkup('cd-avatar--lg')}
              <div><strong>${esc(displayName())}</strong><small>@${esc(state.profile?.username || 'username-not-set')}</small></div>
              ${chip(state.profile?.account_status || 'active', 'info')}
            </div>
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-section="settings">Edit profile ${icon('arrow')}</button>
          </section>
          <section class="cd-panel cd-panel--soft">
            ${heading('Offers from stores', 'Public offers currently running on GOKEYA.')}
            ${data.coupons === null
              ? `<p class="cd-muted">Offers are unavailable right now.</p>`
              : (offers.length
                ? `<div class="cd-offer-mini">${offers.slice(0, 2).map((coupon) => `<div><code>${esc(coupon.code)}</code><span>${esc(coupon.name || 'Store offer')}</span></div>`).join('')}</div><button type="button" class="cd-text-btn" data-section="coupons">All coupons ${icon('arrow')}</button>`
                : `<p class="cd-muted">No active offers at the moment.</p>`)}
          </section>
        </div>
      </div>

      ${checklist.length ? `<section class="cd-panel">
        ${heading('Make it yours', 'A few optional steps to get the most out of GOKEYA.')}
        <ul class="cd-checklist">${checklist.join('')}</ul>
      </section>` : ''}`;
  }

  function orderCard(order, compact = false) {
    const info = statusInfo(order.status);
    const payment = paymentInfo(order);
    const method = String(order.fulfilment_method || '').toLowerCase() === 'pickup' ? 'Pickup' : 'Delivery';
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    const merchant = Array.isArray(order.merchants) ? (order.merchants[0] || {}) : (order.merchants || {});
    const ref = order.public_reference || order.order_id || '';
    const supportSubject = encodeURIComponent(`Order help: ${ref}`);
    return `<article class="cd-order">
      <div class="cd-order-head">
        <div>
          <span class="cd-order-ref">#${esc(ref)}</span>
          <small>${esc(formatDate(order.created_at))}</small>
        </div>
        <div class="cd-order-chips">${chip(info.label, info.tone)}${chip(payment.label, payment.tone)}</div>
      </div>
      <div class="cd-order-meta">
        <span>${esc(merchant.display_name || 'GOKEYA store')}</span>
        <span>${esc(method)}</span>
        <strong>${esc(money(order.total_kobo))}</strong>
      </div>
      ${compact ? '' : `
      <div class="cd-order-body">
        <p><span class="cd-mini-label">Items</span> ${esc(items.length ? items.map((i) => `${i.quantity || 1}× ${i.product_name || 'Item'}`).join(', ') : 'Items are not available to display right now.')}</p>
        <p><span class="cd-mini-label">Delivery</span> ${esc([order.house_address, order.lga, order.state].filter(Boolean).join(', ') || (method === 'Pickup' ? 'Collect from the store' : 'Not provided'))}</p>
        <p><span class="cd-mini-label">Subtotal</span> ${esc(money(order.subtotal_kobo))} <span class="cd-mini-label">Delivery fee</span> ${esc(money(order.delivery_fee_kobo))}</p>
      </div>`}
      <div class="cd-order-foot">
        ${!compact && items.length ? `<details class="cd-details"><summary>${icon('bag')} View ${esc(items.length)} item${items.length === 1 ? '' : 's'}</summary>
          <ul>${items.map((item) => `<li><span>${esc(item.quantity || 1)}× ${esc(item.product_name || 'Item')}</span><strong>${esc(money(item.line_total_kobo))}</strong></li>`).join('')}</ul>
        </details>` : ''}
        ${!compact && method === 'Delivery' && OTP_STATUSES.has(order.status) ? `
        <div class="cd-otp-box" data-otp-box="${esc(order.order_id)}">
          <div><strong>Delivery confirmation code</strong><small>Share this code only when you physically receive your parcel.</small></div>
          <button type="button" class="cd-btn cd-btn--primary cd-btn--sm" data-action="reveal-otp" data-order="${esc(order.order_id)}">Show my code</button>
        </div>` : ''}
        <div class="cd-order-links">
          <button type="button" class="cd-text-btn" data-section="track">Track this order ${icon('arrow')}</button>
          ${order.public_reference ? `<a class="cd-text-btn" href="/payment-status?ref=${encodeURIComponent(order.public_reference)}">Payment status</a>` : ''}
          ${order.payment_record?.receipt_available && order.public_reference ? `<a class="cd-text-btn" href="/receipt/${encodeURIComponent(order.public_reference)}">Receipt</a>` : ''}
          <a class="cd-text-btn" href="mailto:paxisupport@gmail.com?subject=${esc(supportSubject)}">Order help</a>
        </div>
      </div>
    </article>`;
  }

  function renderOrders() {
    if (state.errors.orders) return errorState(state.errors.orders);
    const orders = state.cache.orders || [];
    if (!orders.length) {
      return heading('My orders', 'A record of every order you place on GOKEYA.')
        + emptyState('bag', 'No orders yet', 'Your orders will show up here once you check out. Nothing is shown until there is a real order.',
          '<button type="button" class="cd-btn cd-btn--primary" data-route="/discover">Find something to love</button>');
    }
    return `${heading('My orders', `${orders.length} order${orders.length === 1 ? '' : 's'} on your account.`, '<button type="button" class="cd-btn cd-btn--soft" data-section="track">Track an order</button>')}
      <div class="cd-order-list">${orders.map((order) => orderCard(order)).join('')}</div>`;
  }

  function reviewStars(rating) {
    const value = Number(rating) || 0;
    return `<span class="cd-stars" role="img" aria-label="${value} out of 5 stars">${
      Array.from({ length: 5 }, (_, i) => `<svg class="cd-star${i < Math.round(value) ? ' is-filled' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS.star}</svg>`).join('')
    }</span>`;
  }

  function renderReviews() {
    if (state.errors.reviews) return errorState(state.errors.reviews);
    const reviews = state.cache.reviews || [];
    const head = heading('Reviews', 'Product reviews you submitted for purchases on GOKEYA. Reviews appear publicly only after GOKEYA approves them.');
    if (!reviews.length) {
      return `${head}${emptyState('star', 'No reviews yet', 'After a delivered purchase you can write a review from the product page. Your reviews and their status will appear here.')}`;
    }
    return `${head}<div class="cd-review-list">${reviews.map((review) => {
      const approved = review.is_approved === true;
      return `<article class="cd-review">
        <div class="cd-review-head">
          <div><span class="cd-mini-label">Product</span><h3>${esc(review.product_name || 'Product')}</h3></div>
          <span>${chip(approved ? 'Approved' : 'Pending approval', approved ? 'success' : 'warn')}</span>
        </div>
        <div class="cd-review-meta">${reviewStars(review.rating)}
          <span>${esc(review.title || 'Product review')}</span>
          <span>${esc(formatDate(review.created_at))}</span>
          ${review.verified_purchase === true ? chip('Verified purchase', 'info') : ''}</div>
        <p class="cd-review-body">${esc(review.body || '')}</p>
        ${approved ? '' : `<div class="cd-review-actions">
          <button type="button" class="cd-text-btn" data-action="edit-review" data-id="${esc(review.review_id)}">${icon('edit')} Edit review</button>
        </div>
        <form data-form="edit-review" class="cd-form cd-review-form" id="cd-review-form-${esc(review.review_id)}" hidden>
          <input type="hidden" name="review_id" value="${esc(review.review_id)}">
          <div class="cd-field"><label for="cd-review-rating-${esc(review.review_id)}">Your rating</label>
            <div class="cd-review-rating" id="cd-review-rating-${esc(review.review_id)}">
              ${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${Number(review.rating) === n ? 'checked' : ''} required> ${n}</label>`).join('')}
            </div></div>
          <div class="cd-field"><label>Title</label><input name="title" value="${esc(review.title || '')}" required minlength="3" maxlength="120"></div>
          <div class="cd-field"><label>Your review</label><textarea name="body" rows="4" required minlength="10" maxlength="4000">${esc(review.body || '')}</textarea></div>
          <div class="cd-form-foot"><button type="submit" class="cd-btn cd-btn--primary">Save changes</button>
            <button type="button" class="cd-btn cd-btn--ghost" data-action="cancel-review">Cancel</button></div>
        </form>`}
      </article>`;
    }).join('')}</div>`;
  }

  function renderTrack() {
    const orders = state.cache.orders;
    const phone = state.profile?.phone_number || orders?.[0]?.customer_phone || '';
    const shortcuts = Array.isArray(orders) && orders.length
      ? `<div class="cd-track-shortcuts"><span class="cd-mini-label">Your recent references</span>
          ${orders.slice(0, 4).map((order) => `<button type="button" class="cd-pill" data-action="use-order" data-ref="${esc(order.public_reference || '')}" data-phone="${esc(order.customer_phone || phone)}">${esc(order.public_reference || 'Order')}</button>`).join('')}
        </div>`
      : '';
    return `${heading('Track an order', 'Enter the reference and phone number used at checkout.')}
      <div class="cd-track-grid">
        <section class="cd-panel">
          <form data-form="track" class="cd-form">
            <div class="cd-field"><label for="cd-track-ref">Order reference</label>
              <input id="cd-track-ref" name="reference" required autocomplete="off" placeholder="e.g. PX-AB12CD"></div>
            <div class="cd-field"><label for="cd-track-phone">Phone number used at checkout</label>
              <input id="cd-track-phone" name="phone" required inputmode="tel" autocomplete="tel" value="${esc(phone)}" placeholder="08012345678"></div>
            <button type="submit" class="cd-btn cd-btn--primary">${icon('truck')} Track order</button>
          </form>
          ${shortcuts}
        </section>
        <div class="cd-panel cd-panel--soft" id="cd-track-result" aria-live="polite">
          <div class="cd-empty cd-empty--inline"><span class="cd-empty-icon">${icon('truck')}</span>
            <h3>Ready when you are</h3><p>Enter your details to see the live status and history of an order.</p></div>
        </div>
      </div>`;
  }

  function trackResultHtml(result) {
    if (!result || !result.public_reference) {
      return emptyState('truck', 'No order found', 'We could not match those details. Check the reference and phone number, then try again.');
    }
    const info = statusInfo(result.status);
    const items = Array.isArray(result.items) ? result.items : [];
    const events = Array.isArray(result.events) ? result.events : [];
    return `<div class="cd-track-result">
      <div class="cd-track-result-head">
        <div><span class="cd-mini-label">ORDER</span><h3>#${esc(result.public_reference)}</h3>
          <small>${esc(result.merchant_name || 'GOKEYA store')} · ${esc(formatDate(result.created_at))}</small></div>
        ${chip(info.label, info.tone)}
      </div>
      <div class="cd-track-facts">
        <div><span class="cd-mini-label">Fulfilment</span><strong>${esc(titleCase(result.fulfilment_method || '—'))}</strong></div>
        <div><span class="cd-mini-label">Total</span><strong>${esc(money(result.total_kobo))}</strong></div>
        <div><span class="cd-mini-label">Location</span><strong>${esc([result.lga, result.state].filter(Boolean).join(', ') || '—')}</strong></div>
      </div>
      <div class="cd-track-block"><span class="cd-mini-label">Items</span>
        ${items.length ? `<ul class="cd-line-list">${items.map((item) => `<li><span>${esc(item.quantity || 1)}× ${esc(item.product_name || 'Item')}</span><strong>${esc(money(item.line_total_kobo))}</strong></li>`).join('')}</ul>` : '<p class="cd-muted">Item details are not available for this order.</p>'}
      </div>
      <div class="cd-track-block"><span class="cd-mini-label">Status history</span>
        ${events.length ? `<ol class="cd-timeline">${events.map((event) => `<li>${chip(statusInfo(event.next_status).label, statusInfo(event.next_status).tone)}<small>${esc(formatDate(event.created_at, true))}</small>${event.reason ? `<p>${esc(event.reason)}</p>` : ''}</li>`).join('')}</ol>` : '<p class="cd-muted">No status updates recorded yet.</p>'}
      </div>
      ${result.fulfilment_method === 'delivery' ? `<a class="cd-btn cd-btn--primary" href="/delivery-track?ref=${encodeURIComponent(result.public_reference)}">Follow courier &amp; package milestones</a><p class="cd-muted">Live location is private to the account that placed the order.</p>` : ''}
      <a class="cd-text-btn" href="mailto:paxisupport@gmail.com?subject=${encodeURIComponent(`Order help: ${result.public_reference}`)}">Need help with this order?</a>
    </div>`;
  }

  /**
   * The saved items now live on their own screen at /wishlist.
   *
   * The account page keeps a summary of the list and a link, so it still
   * answers "what did I save?" without a second copy of the saved-items
   * grid. The old address /account?section=wishlist redirects to the new
   * screen, so nothing that used to work is broken.
   */
  function renderWishlist() {
    if (state.errors.wishlist) return errorState(state.errors.wishlist);
    const items = state.cache.wishlist || [];
    const available = items.filter((item) => item.available);
    const gone = items.length - available.length;

    const head = heading('Wishlist', 'Products you saved for later.',
      '<a class="cd-btn cd-btn--primary" data-route="/wishlist">Open your wishlist</a>');

    if (!items.length) {
      return `${head}${emptyState('heart', 'Nothing saved yet', 'Open a product on GOKEYA and tap the heart to keep it here for later.',
        '<button type="button" class="cd-btn cd-btn--primary" data-route="/discover">Browse products</button>')}`;
    }

    const preview = available.slice(0, 4).map((item) => `
      <li class="cd-wish-preview-item">
        <a href="/product/${encodeURIComponent(item.product_id)}">${esc(item.name || 'Saved product')}</a>
        <span class="cd-muted">${esc(item.store_name || 'GOKEYA store')}</span>
        <strong>${esc(money(item.sale_price_kobo ?? item.price_kobo))}</strong>
      </li>`).join('');
    const more = available.length > 4
      ? `<li class="cd-wish-preview-more">and ${available.length - 4} more saved ${available.length - 4 === 1 ? 'item' : 'items'}</li>`
      : '';

    return `${head}
      <section class="cd-panel cd-wish-summary">
        <div class="cd-profile-facts">
          <div><span class="cd-mini-label">Saved items</span><strong>${esc(String(items.length))}</strong></div>
          <div><span class="cd-mini-label">Still available</span><strong>${esc(String(available.length))}</strong></div>
          <div><span class="cd-mini-label">No longer listed</span><strong>${esc(String(gone))}</strong></div>
        </div>
        ${preview ? `<ul class="cd-wish-preview">${preview}${more}</ul>` : ''}
        ${gone ? `<p class="cd-hint">${gone} saved ${gone === 1 ? 'item is' : 'items are'} no longer listed on GOKEYA. You can remove ${gone === 1 ? 'it' : 'them'} from the wishlist screen.</p>` : ''}
        <a class="cd-btn cd-btn--soft cd-btn--block" data-route="/wishlist">Manage your wishlist ${icon('arrow')}</a>
      </section>`;
  }

  const ADDRESS_FIELDS = [
    ['label', 'Label', 'e.g. Home or Office'],
    ['full_name', 'Full name', 'Recipient name'],
    ['phone', 'Phone number', '08012345678'],
    ['address_line1', 'Address line 1', 'Street address'],
    ['city', 'City', 'City or town'],
    ['state', 'State', 'State'],
    ['lga', 'LGA', 'Local government area'],
    ['postal_code', 'Postal code', 'Optional'],
  ];

  function addressForm() {
    const defaults = {
      full_name: state.profile?.full_name || '',
      phone: state.profile?.phone_number || '',
    };
    return `<form data-form="address" class="cd-form cd-address-form" id="cd-address-form" hidden>
      <input type="hidden" name="address_id" value="">
      <div class="cd-form-grid">
        ${ADDRESS_FIELDS.map(([name, label, placeholder]) => `
          <div class="cd-field${name === 'address_line1' ? ' cd-field--wide' : ''}">
            <label for="cd-addr-${name}">${esc(label)}${['full_name', 'phone', 'address_line1', 'city', 'state', 'lga'].includes(name) ? ' *' : ''}</label>
            <input id="cd-addr-${name}" name="${name}" value="${esc(defaults[name] || '')}" placeholder="${esc(placeholder)}" ${['full_name', 'phone', 'address_line1', 'city', 'state', 'lga'].includes(name) ? 'required' : ''}>
          </div>`).join('')}
      </div>
      <label class="cd-check"><input type="checkbox" name="is_default"> <span>Use as my default address</span></label>
      <div class="cd-form-foot">
        <button type="submit" class="cd-btn cd-btn--primary">Save address</button>
        <button type="button" class="cd-btn cd-btn--ghost" data-action="close-address">Cancel</button>
      </div>
    </form>`;
  }

  function renderAddresses() {
    if (state.errors.addresses) return errorState(state.errors.addresses);
    const addresses = state.cache.addresses || [];
    const head = heading('Addresses', 'Saved delivery details for a faster checkout.',
      `<button type="button" class="cd-btn cd-btn--soft" data-action="toggle-address-form">${icon('plus')} Add address</button>`);
    return `${head}${addressForm()}
      ${addresses.length ? `<div class="cd-address-grid">${addresses.map((address) => `
        <article class="cd-address">
          <div class="cd-address-head">
            <strong>${esc(address.label || 'Delivery address')}</strong>
            ${address.is_default ? chip('Default', 'success') : ''}
          </div>
          <p>${esc(address.full_name || '')}${address.phone ? ` · ${esc(address.phone)}` : ''}</p>
          <p>${esc([address.address_line1, address.city, address.lga, address.state, address.postal_code].filter(Boolean).join(', ') || 'No address details saved.')}</p>
          <div class="cd-address-actions">
            <button type="button" class="cd-text-btn" data-action="edit-address" data-id="${esc(address.address_id)}">Edit</button>
            ${address.is_default ? '' : `<button type="button" class="cd-text-btn" data-action="make-default" data-id="${esc(address.address_id)}">Make default</button>`}
            <button type="button" class="cd-text-btn cd-text-btn--danger" data-action="delete-address" data-id="${esc(address.address_id)}">Delete</button>
          </div>
        </article>`).join('')}</div>`
        : emptyState('pin', 'No addresses saved', 'Add a delivery address so checkout takes just a few taps. Your details stay private to your account.',
          '<button type="button" class="cd-btn cd-btn--primary" data-action="toggle-address-form">Add your first address</button>')}`;
  }

  function renderNotifications() {
    if (state.errors.notifications) return errorState(state.errors.notifications);
    const notes = state.cache.notifications || [];
    const unread = notes.filter(isUnread).length;
    const head = heading('Notifications', unread ? `${unread} unread message${unread === 1 ? '' : 's'}.` : 'You are all caught up.',
      unread ? '<button type="button" class="cd-btn cd-btn--soft" data-action="mark-all-read">Mark all as read</button>' : '');
    if (!notes.length) {
      return `${head}${emptyState('bell', 'No notifications yet', 'Order updates and important account messages will appear here when they are sent.')}`;
    }
    return `${head}<div class="cd-note-list">${notes.map((note) => {
      const unreadNote = isUnread(note);
      return `<article class="cd-note${unreadNote ? ' cd-note--unread' : ''}">
        <span class="cd-note-dot" aria-hidden="true"></span>
        <div class="cd-note-body">
          <div class="cd-note-head"><strong>${esc(note.title || 'Notification')}</strong>
            <small>${esc(formatDate(note.created_at, true))}</small></div>
          <p>${esc(note.body || '')}</p>
          <div class="cd-note-foot">${chip(titleCase(note.channel || 'in_app'), 'muted')}${chip(titleCase(note.status || 'queued'), unreadNote ? 'info' : 'muted')}
            ${unreadNote ? `<button type="button" class="cd-text-btn" data-action="mark-read" data-id="${esc(note.notification_id)}">Mark as read</button>` : ''}</div>
        </div>
      </article>`;
    }).join('')}</div>`;
  }

  function couponValue(coupon) {
    const value = Number(coupon.discount_value) || 0;
    return coupon.discount_type === 'percentage'
      ? `${esc(String(value / 100))}% off`
      : `${esc(money(value))} off`;
  }

  function renderCoupons() {
    if (state.errors.coupons) return errorState(state.errors.coupons);
    const coupons = state.cache.coupons || [];
    const head = heading('Coupons', 'Offers currently published by GOKEYA stores. Read-only — apply codes at checkout.');
    if (!coupons.length) {
      return `${head}${emptyState('ticket', 'No active offers', 'There are no public coupons running right now. Check back soon.')}`;
    }
    return `${head}<div class="cd-coupon-grid">${coupons.map((coupon) => {
      const merchant = Array.isArray(coupon.merchants) ? (coupon.merchants[0] || {}) : (coupon.merchants || {});
      return `<article class="cd-coupon">
        <div class="cd-coupon-value">${couponValue(coupon)}</div>
        <div class="cd-coupon-body">
          <strong>${esc(coupon.name || 'Store offer')}</strong>
          ${coupon.description ? `<p>${esc(coupon.description)}</p>` : ''}
          <small>${esc(merchant.display_name || 'GOKEYA store')}</small>
          ${Number(coupon.min_purchase_kobo) > 0 ? `<small>Minimum spend ${esc(money(coupon.min_purchase_kobo))}</small>` : ''}
          <small>${coupon.expires_at ? `Ends ${esc(formatDate(coupon.expires_at))}` : 'No end date listed'}</small>
        </div>
        <div class="cd-coupon-code">
          <code>${esc(coupon.code || '')}</code>
          <button type="button" class="cd-icon-btn cd-icon-btn--small" data-action="copy-code" data-code="${esc(coupon.code || '')}" aria-label="Copy code ${esc(coupon.code || '')}">${icon('copy')}</button>
        </div>
      </article>`;
    }).join('')}</div>`;
  }

  function renderSupport() {
    const tickets = state.cache.tickets || [];
    return `${heading('Support', 'Real people, ready to help with orders, payments and your account.')}
      <div class="cd-support-grid">
        <article class="cd-support-card">
          <span class="cd-support-icon">${icon('mail')}</span>
          <h3>Email our team</h3>
          <p>Write to us directly and include your order reference if your question is about a purchase.</p>
          <a class="cd-btn cd-btn--primary" href="mailto:paxisupport@gmail.com?subject=GOKEYA%20support%20request">paxisupport@gmail.com</a>
        </article>
        <article class="cd-support-card">
          <span class="cd-support-icon">${icon('help')}</span>
          <h3>Help &amp; guides</h3>
          <p>Find practical answers, or send a support request.</p>
          <button type="button" class="cd-btn cd-btn--soft" data-route="/help">Browse guides ${icon('arrow')}</button>
          <button type="button" class="cd-text-btn" data-route="/support">Contact support ${icon('arrow')}</button>
        </article>
      </div>
      <section class="cd-panel">
        ${heading('Your support requests', 'Messages you have sent to GOKEYA support.')}
        ${tickets.length ? `<div class="cd-mini-orders">${tickets.map((ticket) => `
          <div class="cd-ticket"><div><strong>${esc(ticket.subject || 'Support request')}</strong>
            <small>${esc(titleCase(ticket.category || 'general'))} · ${esc(formatDate(ticket.created_at))}</small></div>
            ${chip(titleCase(ticket.status || 'open'), ticket.status === 'resolved' ? 'success' : 'info')}</div>`).join('')}</div>`
          : emptyState('mail', 'No support requests yet', 'Messages you send to GOKEYA support will be listed here.')}
      </section>`;
  }

  function renderLegal() {
    const consent = localStorage.getItem('paxi-marketing-consent');
    const consentLabel = consent === 'yes' ? 'Allowed' : consent === 'no' ? 'Declined' : 'Not chosen yet';
    return `${heading('Legal & privacy', 'Your policies and your privacy choices, in one place.')}
      <div class="cd-settings-grid">
        <section class="cd-panel">
          <h3>Policies</h3>
          <p class="cd-hint">Read how GOKEYA handles your orders, payments and personal information.</p>
          <div class="cd-overview-side">
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-route="/privacy">Privacy policy</button>
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-route="/terms">Terms of service</button>
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-route="/shipping-returns">Shipping & returns</button>
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-route="/support">Customer support</button>
          </div>
        </section>
        <section class="cd-panel cd-panel--soft">
          ${heading('Your privacy choices', 'Optional analytics and advertising cookies. Essential cart storage always works.')}
          <p class="cd-hint">Analytics and advertising cookies: <strong>${esc(consentLabel)}</strong></p>
          <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-action="change-consent">Change my choice</button>
          <p class="cd-hint">Changing this reloads the page so tracking scripts stop or start as you asked.</p>
        </section>
      </div>`;
  }

  /**
   * Profile, sign-in, preferences and the account-closure area.
   *
   * The sections are arranged the way a shopper thinks about them: who you
   * are, how you sign in, what you want to hear about, where to get help,
   * and — clearly separated at the very bottom — the one action that cannot
   * be undone.
   */
  function renderSettings() {
    const p = state.profile || {};
    const email = p.email || state.user?.email || '';
    return `${heading('Profile & settings', 'Your details, your sign-in and your preferences.')}
      <div class="cd-settings-grid cd-settings-page">
        <section class="cd-panel">
          <h3 class="cd-panel-title">Your profile</h3>
          <p class="cd-muted cd-panel-lead">How you appear to stores and to other shoppers.</p>
          <div class="cd-profile-head">${avatarMarkup('cd-avatar--xl')}
            <div><h3>${esc(p.display_name || p.full_name || 'GOKEYA account')}</h3>
              <p>@${esc(p.username || 'username-not-set')}</p>
              <p class="cd-muted">${esc(email)}</p></div></div>
          <div class="cd-profile-facts">
            <div><span class="cd-mini-label">Member since</span><strong>${esc(formatDate(p.created_at))}</strong></div>
            <div><span class="cd-mini-label">Account status</span><strong>${esc(titleCase(p.account_status || 'active'))}</strong></div>
          </div>
          <form data-form="profile" class="cd-form">
            <div class="cd-field"><label for="cd-set-full">Full name</label><input id="cd-set-full" name="full_name" value="${esc(p.full_name || '')}" autocomplete="name"></div>
            <div class="cd-field"><label for="cd-set-display">Display name</label><input id="cd-set-display" name="display_name" value="${esc(p.display_name || '')}" autocomplete="nickname"></div>
            <div class="cd-field"><label for="cd-set-username">Username</label><input id="cd-set-username" name="username" value="${esc(p.username || '')}" autocomplete="username" autocapitalize="none" spellcheck="false"><p class="cd-hint">3–24 characters: lowercase letters, numbers or underscores. This is how other shoppers see you.</p></div>
            <div class="cd-field"><label for="cd-set-phone">Phone number</label><input id="cd-set-phone" name="phone_number" type="tel" value="${esc(p.phone_number || '')}" inputmode="tel" autocomplete="tel"></div>
            <button type="submit" class="cd-btn cd-btn--primary">Save changes</button>
            <p class="cd-form-feedback" data-form-feedback role="status" aria-live="polite" aria-atomic="true"></p>
          </form>
          <p class="cd-hint">Your account status is managed by GOKEYA support and cannot be changed here.</p>
        </section>
        <div class="cd-overview-side">
          <section class="cd-panel cd-panel--soft">
            ${heading('Sign-in details', 'The email address and password you use to sign in.')}
            <details class="cd-settings-disclosure">
              <summary><span><strong>Email address</strong><small>${esc(email)}</small></span></summary>
            <form data-form="email" class="cd-form">
              <div class="cd-field"><label for="cd-set-email">Email address</label><input id="cd-set-email" name="email" type="email" value="${esc(email)}" autocomplete="email" autocapitalize="none" spellcheck="false" required></div>
              <button type="submit" class="cd-btn cd-btn--soft cd-btn--block">Update email address</button>
              <p class="cd-hint">We send a confirmation link to the new address. The change applies once the link is used.</p>
              <p class="cd-form-feedback" data-form-feedback role="status" aria-live="polite" aria-atomic="true"></p>
            </form>
            </details>
            <details class="cd-settings-disclosure">
              <summary><span><strong>Password</strong><small>Choose a new password</small></span></summary>
            <form data-form="password" class="cd-form">
              <div class="cd-field"><label for="cd-set-password">New password</label><input id="cd-set-password" name="password" type="password" minlength="8" autocomplete="new-password" required></div>
              <div class="cd-field"><label for="cd-set-password-2">Confirm new password</label><input id="cd-set-password-2" name="password_confirm" type="password" minlength="8" autocomplete="new-password" aria-describedby="cd-password-feedback" required></div>
              <button type="submit" class="cd-btn cd-btn--soft cd-btn--block">Update password</button>
              <p class="cd-hint">Use at least 8 characters. You stay signed in on this device.</p>
              <p id="cd-password-feedback" class="cd-form-feedback" data-form-feedback role="status" aria-live="polite" aria-atomic="true"></p>
            </form>
            </details>
          </section>
          <section class="cd-panel cd-panel--soft">
            ${heading('Preferences', 'Choose what GOKEYA sends you and what it may share.')}
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-section="notifications">${icon('bell')} Notification preferences</button>
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-section="legal">${icon('shield')} Privacy, legal and consent</button>
            <p class="cd-hint">Your marketing choice is remembered on this device only. Order and account messages are always sent so you can shop safely.</p>
          </section>
          <section class="cd-panel cd-panel--soft">
            ${heading('Security', 'Keep access to your account safe.')}
            ${authSecurityNoticeHtml({ surface: 'dashboard' })}
            <button type="button" class="cd-btn cd-btn--soft cd-btn--block" data-route="/forgot-password">Reset password by email</button>
            <button type="button" class="cd-btn cd-btn--ghost cd-btn--block" data-action="signout">${icon('logout')} Sign out</button>
          </section>
          <section class="cd-panel cd-panel--soft">
            ${heading('Need help?', 'We can sort out account questions quickly.')}
            <a class="cd-btn cd-btn--soft cd-btn--block" href="mailto:paxisupport@gmail.com?subject=GOKEYA%20account%20help">Email support</a>
            <button type="button" class="cd-text-btn" data-route="/help?topic=account#help-account">Account help &amp; guides ${icon('arrow')}</button>
          </section>
        </div>
      </div>
      <section class="cd-panel cd-danger-zone">
        <h3 class="cd-panel-title">Close your account</h3>
        <p class="cd-panel-lead">Closing your account removes your personal details from GOKEYA. It cannot be undone by you.</p>
        <ul class="cd-danger-list">
          <li>Your saved addresses, wishlist, reviews, notifications and support requests are deleted.</li>
          <li>Your past orders stay on record for accounting and refunds, but your name, phone number, email address and delivery address are removed from them.</li>
          <li>Your sign-in account is disabled. You will not be able to sign in again with this email address.</li>
          <li>If you own a GOKEYA store, we will ask you to contact support so the store can be closed properly first.</li>
        </ul>
        <button type="button" class="cd-btn cd-btn--danger cd-btn--block" data-action="open-close-account">Close my account</button>
      </section>
      ${closeAccountDialog()}`;
  }

  /**
   * The account-closure confirmation.
   *
   * Two steps on purpose. The first asks the customer to type DELETE, so a
   * stray tap cannot close an account. The second asks for a plain "yes".
   * The destructive button is never the one the keyboard starts on.
   */
  function closeAccountDialog() {
    return `<dialog class="cd-dialog" id="cd-close-account" aria-labelledby="cd-close-title">
      <div class="cd-dialog__body">
        <div class="cd-dialog__step" id="cd-close-step-1">
          <h3 id="cd-close-title">Close your account</h3>
          <p class="cd-muted">This removes your saved addresses, wishlist, reviews, notifications and support requests. Your order history is kept for accounting, but your personal details are removed from it. You will not be able to sign in again.</p>
          <div class="cd-field">
            <label for="cd-close-confirm">Type <strong>DELETE</strong> to continue</label>
            <input id="cd-close-confirm" name="confirmation" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="DELETE">
          </div>
          <div class="cd-dialog__actions">
            <button type="button" class="cd-btn cd-btn--ghost" data-action="cancel-close-account">Keep my account</button>
            <button type="button" class="cd-btn cd-btn--soft" id="cd-close-continue" data-action="close-account-step" disabled>Continue</button>
          </div>
        </div>
        <div class="cd-dialog__step" id="cd-close-step-2" hidden>
          <h3>Are you sure?</h3>
          <p class="cd-muted">Your account will be closed and your personal details removed straight away. Support can help inside the record-retention window, but you cannot undo this yourself.</p>
          <p class="cd-dialog__error" id="cd-close-error" role="alert" hidden></p>
          <div class="cd-dialog__actions">
            <button type="button" class="cd-btn cd-btn--ghost" data-action="back-close-account">Go back</button>
            <button type="button" class="cd-btn cd-btn--danger" id="cd-close-confirm-button" data-action="confirm-close-account">Yes, close my account</button>
          </div>
        </div>
      </div>
    </dialog>`;
  }

  /* --------------------------- section flow ------------------------ */

  const RENDERERS = {
    overview: renderOverview,
    orders: renderOrders,
    reviews: renderReviews,
    track: renderTrack,
    wishlist: renderWishlist,
    addresses: renderAddresses,
    notifications: renderNotifications,
    coupons: renderCoupons,
    support: renderSupport,
    legal: renderLegal,
    settings: renderSettings,
  };

  const LOADERS = {
    overview: () => Promise.resolve(),
    orders: () => ensure('orders', loadOrders),
    reviews: () => ensure('reviews', loadReviews),
    track: () => ensure('profile', loadProfile).catch(() => null),
    wishlist: () => ensure('wishlist', loadWishlist),
    addresses: () => ensure('addresses', loadAddresses),
    notifications: () => ensure('notifications', loadNotifications),
    coupons: () => ensure('coupons', loadCoupons),
    support: () => ensure('tickets', loadTickets).catch(() => null),
    legal: () => Promise.resolve(),
    settings: () => ensure('profile', loadProfile),
  };

  async function showSection(id, { force = false } = {}) {
    if (state.destroyed || !RENDERERS[id]) return;
    if (force) {
      if (id === 'overview') invalidate('profile', 'orders', 'notifications', 'wishlist', 'addresses', 'coupons');
      else invalidate(id === 'settings' || id === 'track' ? 'profile' : id === 'support' ? 'tickets' : id);
    }
    state.section = id;
    // Only the most recent request may paint. Without this guard a shopper who
    // taps a section while the first page is still loading sees the first page
    // painted over their choice.
    const token = (state.renderToken || 0) + 1;
    state.renderToken = token;
    hideAlert();
    container.querySelectorAll('.cd-nav-item').forEach((button) => {
      const active = button.dataset.section === id;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const target = view();
    if (!target) return;
    target.innerHTML = skeleton(['orders', 'reviews', 'notifications', 'wishlist', 'addresses', 'coupons'].includes(id) ? 'list' : 'cards');
    try {
      await LOADERS[id]();
      if (state.destroyed || token !== state.renderToken) return;
      // renderOverview is async; never write a Promise object into innerHTML.
      const rendered = RENDERERS[id]();
      const html = rendered && typeof rendered.then === 'function' ? await rendered : rendered;
      if (state.destroyed || token !== state.renderToken) return;
      const live = view();
      if (!live) return;
      live.innerHTML = html;
      live.classList.remove('cd-view--in');
      void live.offsetWidth;
      live.classList.add('cd-view--in');
      updateChrome();
    } catch (err) {
      if (state.destroyed || token !== state.renderToken) return;
      const live = view();
      if (!live) return;
      live.innerHTML = errorState(normalizeError(err));
    }
  }

  /* --------------------------- interactions ------------------------ */

  /**
   * Closes the signed-in customer's own account.
   *
   * The work is done by public.close_customer_account(), which acts on
   * auth.uid() only — there is no way to ask it to close somebody else's
   * account. It removes the personal records, anonymises the order history
   * that accounting has to keep, and disables the sign-in account.
   */
  async function closeAccount() {
    const result = await rpc('close_customer_account', { p_confirmation: 'DELETE' });
    return result;
  }

  /* --------------------- account closure dialog --------------------- */

  /** Turns a backend refusal into something a customer can act on. */
  function friendlyCloseError(err) {
    const message = String(err?.message || '');
    if (/Type DELETE/i.test(message)) return 'Type DELETE to confirm that you want to close your account.';
    if (/Staff accounts/i.test(message)) return 'Staff accounts are managed by a GOKEYA administrator. Contact support to have this account closed.';
    if (/own a GOKEYA store/i.test(message)) return 'You own a GOKEYA store. Contact support to close your store and your account.';
    if (/must be signed in|session has expired/i.test(message)) return 'Your session has expired. Please sign in again.';
    if (/Could not reach/i.test(message)) return 'We could not reach GOKEYA. Check your connection and try again.';
    // Nothing raw from the database reaches the customer.
    return 'We could not close your account just now. Your account is unchanged. Please try again, or contact support.';
  }

  function resetCloseAccountDialog() {
    const input = container.querySelector('#cd-close-confirm');
    const continueButton = container.querySelector('#cd-close-continue');
    const error = container.querySelector('#cd-close-error');
    const confirmButton = container.querySelector('#cd-close-confirm-button');
    if (input) input.value = '';
    if (continueButton) continueButton.disabled = true;
    if (error) { error.hidden = true; error.textContent = ''; }
    if (confirmButton) { confirmButton.disabled = false; confirmButton.textContent = 'Yes, close my account'; }
    showCloseAccountStep(1);
  }

  function showCloseAccountStep(step) {
    const step1 = container.querySelector('#cd-close-step-1');
    const step2 = container.querySelector('#cd-close-step-2');
    if (step1) step1.hidden = step !== 1;
    if (step2) step2.hidden = step !== 2;
  }

  function openCloseAccount() {
    const dialog = container.querySelector('#cd-close-account');
    if (!dialog) return;
    resetCloseAccountDialog();
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
  }

  function closeCloseAccountDialog() {
    const dialog = container.querySelector('#cd-close-account');
    if (dialog?.open) dialog.close();
  }

  /** Enables the continue button only when the word matches exactly. */
  function handleInput(event) {
    const input = event.target.closest?.('#cd-close-confirm');
    if (!input) return;
    const continueButton = container.querySelector('#cd-close-continue');
    if (continueButton) {
      continueButton.disabled = String(input.value || '').trim().toUpperCase() !== 'DELETE';
    }
  }

  async function confirmCloseAccount() {
    const button = container.querySelector('#cd-close-confirm-button');
    const error = container.querySelector('#cd-close-error');
    if (button) { button.disabled = true; button.textContent = 'Closing your account…'; }
    try {
      await closeAccount();
    } catch (err) {
      if (button) { button.disabled = false; button.textContent = 'Yes, close my account'; }
      const message = friendlyCloseError(err);
      if (error) { error.textContent = message; error.hidden = false; }
      toast(message, 'error');
      return;
    }
    // The account really is closed. The session is no longer valid, so sign
    // out before anything else can fail.
    try { await ctx.signOut?.(); } catch (_) { /* the session is dead either way */ }
    ctx.navigate?.('/account/closed');
  }

  async function withBusy(form, task) {
    const button = form.querySelector('button[type="submit"]');
    if (!button || button.disabled) return;
    const originalHtml = button.innerHTML;
    button.disabled = true;
    button.textContent = 'Saving…';
    try { await task(); }
    finally {
      if (!state.destroyed) { button.disabled = false; button.innerHTML = originalHtml; }
    }
  }

  function formFeedback(form, message, type = 'info') {
    const feedback = form.querySelector('[data-form-feedback]');
    if (feedback) { feedback.textContent = message; feedback.dataset.tone = type; }
    toast(message, type);
  }

  async function runTrackLookup(form) {
    const reference = String(form.elements.reference?.value || '').trim();
    const phone = String(form.elements.phone?.value || '').trim();
    const resultSlot = container.querySelector('#cd-track-result');
    if (!resultSlot) return;
    if (!reference || !phone) {
      resultSlot.innerHTML = emptyState('truck', 'Missing details', 'Enter both the order reference and the phone number used at checkout.');
      return;
    }
    resultSlot.innerHTML = skeleton('list');
    try {
      const result = await rpc('lookup_public_order', {
        p_public_reference: reference,
        p_customer_phone: phone,
      });
      resultSlot.innerHTML = trackResultHtml(result);
    } catch (err) {
      resultSlot.innerHTML = errorState(normalizeError(err));
    }
  }

  async function copyCode(code) {
    if (!code) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(code);
      else {
        const input = document.createElement('input');
        input.value = code;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
      }
      toast('Coupon code copied.', 'success');
    } catch (_) {
      toast(`Copy this code: ${code}`);
    }
  }

  // Clear other defaults first so a unique "one default per customer" rule
  // cannot be tripped by setting the new default too early.
  async function applyDefaultAddress(targetId) {
    if (!targetId) return false;
    await rest(`customer_addresses?user_id=eq.${uid}&address_id=neq.${targetId}`, {
      method: 'PATCH', body: { is_default: false }, prefer: 'return=minimal',
    }).catch(() => null);
    await rest(`customer_addresses?address_id=eq.${targetId}&user_id=eq.${uid}`, {
      method: 'PATCH', body: { is_default: true }, prefer: 'return=minimal',
    });
    return true;
  }

  async function setDefaultAddress(id) {
    try {
      await applyDefaultAddress(id);
      invalidate('addresses');
      await showSection('addresses');
      toast('Default address updated.', 'success');
    } catch (err) {
      toast(normalizeError(err), 'error');
    }
  }

  async function deleteAddress(id) {
    if (!window.confirm('Remove this saved address? This cannot be undone.')) return;
    try {
      await rest(`customer_addresses?address_id=eq.${id}&user_id=eq.${uid}`, { method: 'DELETE', prefer: 'return=minimal' });
      invalidate('addresses');
      await showSection('addresses');
      toast('Address removed.', 'success');
    } catch (err) {
      toast(normalizeError(err), 'error');
    }
  }

  async function markRead(id) {
    try {
      await rest(`notifications?notification_id=eq.${id}&user_id=eq.${uid}`, {
        method: 'PATCH', body: { status: 'read', read_at: new Date().toISOString() }, prefer: 'return=minimal',
      });
      invalidate('notifications');
      await showSection('notifications');
      updateChrome();
    } catch (err) {
      toast(normalizeError(err), 'error');
    }
  }

  async function markAllRead() {
    const unread = (state.cache.notifications || []).filter(isUnread).map((n) => n.notification_id).filter(Boolean);
    if (!unread.length) return;
    try {
      await rest(`notifications?notification_id=in.(${unread.join(',')})&user_id=eq.${uid}`, {
        method: 'PATCH', body: { status: 'read', read_at: new Date().toISOString() }, prefer: 'return=minimal',
      });
      invalidate('notifications');
      await showSection('notifications');
      updateChrome();
      toast('Notifications marked as read.', 'success');
    } catch (err) {
      toast(normalizeError(err), 'error');
    }
  }

  function openAddressForm(address = null) {
    const form = container.querySelector('#cd-address-form');
    if (!form) return;
    form.reset();
    const hidden = form.elements.address_id;
    if (hidden) hidden.value = address?.address_id || '';
    if (address) {
      ADDRESS_FIELDS.forEach(([name]) => {
        const input = form.elements[name];
        if (input) input.value = String(address[name] ?? '');
      });
      const check = form.elements.is_default;
      if (check) check.checked = Boolean(address.is_default);
    }
    form.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const first = form.querySelector('input:not([type="hidden"])');
    if (first) first.focus({ preventScroll: true });
  }

  async function handleClick(event) {
    if (state.destroyed) return;
    const routeButton = event.target.closest('[data-route]');
    if (routeButton && container.contains(routeButton)) {
      event.preventDefault();
      if (navIsOpen()) closeNav({ returnFocus: false });
      go(routeButton.dataset.route);
      return;
    }
    const sectionButton = event.target.closest('[data-section]');
    if (sectionButton && container.contains(sectionButton)) {
      event.preventDefault();
      if (navIsOpen()) {
        closeNav({ returnFocus: false });
        view()?.focus({ preventScroll: true });
      }
      await showSection(sectionButton.dataset.section);
      return;
    }
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton || !container.contains(actionButton)) return;
    const { action, id, ref, phone, code } = actionButton.dataset;
    switch (action) {
      case 'refresh': await showSection(state.section, { force: true }); break;
      case 'close-alert': hideAlert(); break;
      case 'toggle-nav': navIsOpen() ? closeNav() : openNav(); break;
      case 'close-nav': closeNav(); break;
      case 'reveal-otp': {
        const orderId = actionButton.dataset.order;
        if (!orderId) {
          toast('We could not identify this order. Refresh and try again.', 'error');
          break;
        }
        if (state.deliveryReveals.has(orderId)) break;
        const selector = `[data-otp-box="${CSS.escape(orderId)}"]`;
        const box = container.querySelector(selector);
        const renderToken = state.renderToken;
        const actor = currentUser()?.id;
        const sessionToken = currentSession()?.access_token;
        const isCurrent = () => !state.destroyed && state.renderToken === renderToken
          && actor && actor === state.user?.id && currentUser()?.id === actor
          && sessionToken && currentSession()?.access_token === sessionToken
          && container.isConnected && actionButton.isConnected && box?.isConnected
          && container.contains(actionButton) && container.contains(box)
          && container.querySelector(selector) === box;
        if (!isCurrent()) break;
        state.deliveryReveals.add(orderId);
        const wasDisabled = actionButton.disabled;
        actionButton.disabled = true;
        try {
          const code = await rpc('customer_get_delivery_otp', { p_order_id: orderId });
          if (!isCurrent()) break;
          if (typeof code !== 'string' || code.length !== 6 || !/^[0-9]{6}$/.test(code)) {
            throw new Error('We could not read your delivery code. Refresh and try again.');
          }
          box.innerHTML = `<div><strong>Your delivery code</strong><small>Share it only when the parcel is handed to you. Do not share it earlier.</small>
            <div class="cd-otp-code">${esc(code)}</div></div>`;
          toast('Delivery code revealed.', 'success');
        } catch (error) {
          if (isCurrent()) toast(error.message || 'Your delivery code is not available yet.', 'error');
        } finally {
          state.deliveryReveals.delete(orderId);
          if (isCurrent()) actionButton.disabled = wasDisabled;
        }
        break;
      }
      case 'signin': go(`/login?next=${encodeURIComponent(window.location.pathname || '/account')}`); break;
      case 'signout':
        try { await ctx.signOut?.(); } catch (_) { /* sign out locally anyway */ }
        toast('Signed out.', 'success');
        go('/');
        break;
      case 'remove-wish': await showSection('wishlist', { force: true }); break;
      case 'open-close-account': openCloseAccount(); break;
      case 'cancel-close-account':
      case 'back-close-account': closeCloseAccountDialog(); break;
      case 'close-account-step': showCloseAccountStep(2); break;
      case 'confirm-close-account': await confirmCloseAccount(); break;
      case 'toggle-address-form': openAddressForm(); break;
      case 'close-address': {
        const form = container.querySelector('#cd-address-form');
        if (form) form.hidden = true;
        break;
      }
      case 'edit-address': {
        const address = (state.cache.addresses || []).find((item) => item.address_id === id);
        if (address) openAddressForm(address);
        break;
      }
      case 'delete-address': await deleteAddress(id); break;
      case 'make-default': await setDefaultAddress(id); break;
      case 'mark-read': await markRead(id); break;
      case 'mark-all-read': await markAllRead(); break;
      case 'edit-review': {
        const form = container.querySelector(`#cd-review-form-${CSS.escape(id)}`);
        if (form) {
          form.hidden = false;
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
          form.querySelector('input[name="title"]')?.focus({ preventScroll: true });
        }
        break;
      }
      case 'cancel-review': {
        const form = event.target.closest('form[data-form="edit-review"]');
        if (form) form.hidden = true;
        break;
      }
      case 'copy-code': await copyCode(code); break;
      case 'change-consent': {
        localStorage.removeItem('paxi-marketing-consent');
        location.reload();
        break;
      }
      case 'use-order': {
        const refInput = container.querySelector('#cd-track-ref');
        const phoneInput = container.querySelector('#cd-track-phone');
        if (refInput) refInput.value = ref || '';
        if (phoneInput) phoneInput.value = phone || '';
        const form = container.querySelector('[data-form="track"]');
        if (form) await runTrackLookup(form);
        break;
      }
      default: break;
    }
  }

  async function handleSubmit(event) {
    const form = event.target.closest('form[data-form]');
    if (!form || !container.contains(form)) return;
    event.preventDefault();
    const kind = form.dataset.form;
    if (kind === 'track') {
      await withBusy(form, () => runTrackLookup(form));
      return;
    }
    if (kind === 'profile') {
      await withBusy(form, async () => {
        const patch = {
          full_name: String(form.elements.full_name?.value || '').trim(),
          display_name: String(form.elements.display_name?.value || '').trim(),
          phone_number: String(form.elements.phone_number?.value || '').trim(),
        };
        const username = String(form.elements.username?.value || '').trim().toLowerCase();
        if (username) {
          if (!/^[a-z0-9_]{3,24}$/.test(username)) {
            toast('Choose a username of 3–24 lowercase letters, numbers or underscores.', 'error');
            return;
          }
          const current = String(state.profile?.username || '').toLowerCase();
          if (username !== current) {
            // The database keeps usernames unique; ask the backend before saving.
            const check = typeof ctx.checkUsername === 'function'
              ? await ctx.checkUsername(username)
              : { available: true };
            if (!check?.available) {
              toast(check?.reason || 'That username is already taken. Try another one.', 'error');
              return;
            }
          }
          patch.username = username;
        }
        try {
          const rows = await rest(`user_profiles?user_id=eq.${uid}`, {
            method: 'PATCH', body: patch, prefer: 'return=representation',
          });
          const updated = Array.isArray(rows) ? rows[0] : null;
          if (updated) state.profile = { ...(state.profile || {}), ...updated };
          else Object.assign(state.profile || {}, patch);
          invalidate('profile');
          updateChrome();
          formFeedback(form, 'Profile saved.', 'success');
        } catch (err) {
          formFeedback(form, normalizeError(err), 'error');
        }
      });
      return;
    }
    if (kind === 'email') {
      await withBusy(form, async () => {
        const email = String(form.elements.email?.value || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          formFeedback(form, 'Enter a valid email address.', 'error');
          return;
        }
        if (typeof ctx.updateUser !== 'function') {
          formFeedback(form, 'Email changes are not available right now. Please contact support.', 'error');
          return;
        }
        try {
          // The authentication service sends a confirmation link to the new
          // address. The current profile values travel with the request so the
          // account mirror never loses them.
          const user = await ctx.updateUser({
            email,
            data: {
              full_name: String(state.profile?.full_name || ''),
              phone_number: String(state.profile?.phone_number || ''),
              username: String(state.profile?.username || ''),
            },
          });
          if (state.user && user?.email) state.user.email = user.email;
          if (state.profile && user?.email) state.profile.email = user.email;
          formFeedback(form, user?.email === email
            ? 'Your email address has been updated.'
            : 'Check your inbox — we sent a confirmation link to your new address.', 'success');
          form.reset();
          form.elements.email.value = email;
        } catch (err) {
          const message = String(err?.message || '');
          if (/rate limit|email rate/i.test(message)) {
            formFeedback(form, 'We could not send the confirmation email right now. Try again later or contact support.', 'error');
          } else {
            formFeedback(form, normalizeError(err), 'error');
          }
        }
      });
      return;
    }
    if (kind === 'password') {
      await withBusy(form, async () => {
        form.elements.password_confirm?.removeAttribute('aria-invalid');
        const password = String(form.elements.password?.value || '');
        const confirm = String(form.elements.password_confirm?.value || '');
        if (password.length < 8) {
          formFeedback(form, 'Choose a password of at least 8 characters.', 'error');
          form.elements.password?.focus();
          return;
        }
        if (password !== confirm) {
          formFeedback(form, 'The two passwords do not match.', 'error');
          form.elements.password_confirm?.setAttribute('aria-invalid', 'true');
          form.elements.password_confirm?.focus();
          return;
        }
        if (typeof ctx.updateUser !== 'function') {
          formFeedback(form, 'Password changes are not available right now. Please contact support.', 'error');
          return;
        }
        try {
          await ctx.updateUser({ password });
          form.reset();
          formFeedback(form, 'Your password has been updated.', 'success');
        } catch (err) {
          formFeedback(form, normalizeError(err), 'error');
        }
      });
      return;
    }
    if (kind === 'address') {
      await withBusy(form, async () => {
        const id = String(form.elements.address_id?.value || '').trim();
        const payload = {
          label: String(form.elements.label?.value || '').trim(),
          full_name: String(form.elements.full_name?.value || '').trim(),
          phone: String(form.elements.phone?.value || '').trim(),
          address_line1: String(form.elements.address_line1?.value || '').trim(),
          city: String(form.elements.city?.value || '').trim(),
          state: String(form.elements.state?.value || '').trim(),
          lga: String(form.elements.lga?.value || '').trim(),
          postal_code: String(form.elements.postal_code?.value || '').trim(),
          is_default: Boolean(form.elements.is_default?.checked),
        };
        if (!payload.full_name || !payload.phone || !payload.address_line1 || !payload.city || !payload.state || !payload.lga) {
          toast('Complete the required address fields.', 'error');
          return;
        }
        try {
          const wantsDefault = payload.is_default;
          let savedId = id;
          if (id) {
            await rest(`customer_addresses?address_id=eq.${id}&user_id=eq.${uid}`, {
              method: 'PATCH', body: { ...payload, is_default: false }, prefer: 'return=minimal',
            });
          } else {
            const created = await rest('customer_addresses', {
              method: 'POST',
              body: { ...payload, is_default: false, user_id: state.user.id },
              prefer: 'return=representation',
            });
            savedId = Array.isArray(created) ? created?.[0]?.address_id : created?.address_id;
            if (!savedId) {
              // Representation may be blocked by RLS; read back the newest row.
              const rows = await rest(`customer_addresses?user_id=eq.${uid}&select=address_id&order=created_at.desc&limit=1`).catch(() => []);
              savedId = rows?.[0]?.address_id || '';
            }
          }
          if (wantsDefault) {
            const applied = await applyDefaultAddress(savedId);
            if (!applied) toast('Address saved, but the default preference could not be applied.', 'warn');
          }
          invalidate('addresses');
          await showSection('addresses');
          toast(id ? 'Address updated.' : 'Address saved.', 'success');
        } catch (err) {
          toast(normalizeError(err), 'error');
        }
      });
      return;
    }
    if (kind === 'edit-review') {
      await withBusy(form, async () => {
        const reviewId = String(form.elements.review_id?.value || '').trim();
        const rating = Number(form.elements.rating?.value);
        const title = String(form.elements.title?.value || '').trim();
        const body = String(form.elements.body?.value || '').trim();
        if (!UUID_RE.test(reviewId)) { toast('This review could not be identified. Refresh and try again.', 'error'); return; }
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) { toast('Choose a rating from 1 to 5.', 'error'); return; }
        if (title.length < 3 || title.length > 120) { toast('Title must be between 3 and 120 characters.', 'error'); return; }
        if (body.length < 10 || body.length > 4000) { toast('Review must be between 10 and 4000 characters.', 'error'); return; }
        // Safe fields only. is_approved, verified_purchase and merchant_id are
        // never sent; the database trigger also rejects any trust-field change.
        try {
          await rest(`product_reviews?review_id=eq.${reviewId}&user_id=eq.${uid}&is_approved=eq.false`, {
            method: 'PATCH',
            body: { rating, title, body },
            prefer: 'return=minimal',
          });
          invalidate('reviews');
          await showSection('reviews');
          toast('Review updated. It is still awaiting approval.', 'success');
        } catch (err) {
          toast(normalizeError(err), 'error');
        }
      });
    }
  }

  container.addEventListener('click', handleClick);
  container.addEventListener('submit', handleSubmit);
  container.addEventListener('input', handleInput);

  /* ------------------------------ boot ----------------------------- */

  const controller = {
    destroy() {
      state.destroyed = true;
      container.removeEventListener('click', handleClick);
      container.removeEventListener('submit', handleSubmit);
      container.removeEventListener('input', handleInput);
      document.removeEventListener('keydown', onDrawerKeydown);
      mq.removeEventListener?.('change', onDrawerBreakpoint);
    },
    async refresh() { await showSection(state.section, { force: true }); },
  };

  async function init() {
    if (!base || !anonKey) {
      container.innerHTML = `<div class="cd-bootstrap-error" role="alert">
        <strong>Dashboard unavailable</strong>
        <p>GOKEYA could not load your account configuration. Refresh the page and try again.</p>
      </div>`;
      return controller;
    }
    if (!state.user?.id || !bootSession?.access_token) {
      container.innerHTML = `<div class="cd-bootstrap-error" role="alert">
        <strong>Sign in to see your dashboard</strong>
        <p>Your orders, saved items and account details are private to your GOKEYA account.</p>
        <button type="button" class="cd-btn cd-btn--primary" data-action="signin">Sign in</button>
      </div>`;
      return controller;
    }
    renderShell();
    await showSection('overview');
    return controller;
  }

  controller.ready = init();
  return controller;
}

/* ------------------------------------------------------------------ */
/* Public export                                                       */
/* ------------------------------------------------------------------ */

export async function renderCustomerDashboard(container, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderCustomerDashboard requires a DOM container element.');
  }
  const dashboard = createDashboard(container, ctx || {});
  await dashboard.ready;
  return dashboard;
}
