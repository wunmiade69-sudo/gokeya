/*
 * GOKEYA — Product verification / review workspace (self-contained ES module).
 *
 * PUBLIC API
 *   renderProductReview(container, ctx) -> Promise<{ destroy(): void, refresh(): Promise<void> }>
 *
 * ctx = {
 *   supabaseUrl, anonKey,
 *   getUser(), getSession(), toast(message, type), money(kobo),
 *   escapeHtml(value), navigate(path)
 * }
 * Optional overrides used by sibling workspaces are honoured too:
 *   ctx.isAdmin (boolean), ctx.isStaff(role) (function)
 *
 * DATA INTEGRITY
 *   - Every product, merchant, image, category and audit row comes from the
 *     signed-in user's Supabase REST responses. Nothing is seeded or invented.
 *   - Client-side role detection is advisory only. The real controls are the
 *     RLS policies and the two security-definer RPCs listed below.
 *   - Merchants can only PATCH the whitelisted fields below. This module never
 *     sends approval_status (or any other trust field) from merchant code.
 *   - "GOKEYA-Reviewed Listing" is rendered ONLY when approval_status='approved'.
 *     The review is a document / photo / price check, not a physical
 *     inspection, authenticity verification or laboratory test. That caveat is
 *     stated in the UI and is never softened.
 *   - Missing columns/tables/RPCs are reported in the UI instead of being
 *     filled with sample data.
 *
 * REQUIRED BACKEND CONTRACT (provided by the product-review migration)
 *   alter table public.products
 *     add column if not exists approval_status text not null default 'draft'
 *       check (approval_status in ('draft','submitted','under_review',
 *                                  'needs_evidence','approved','rejected','suspended')),
 *     add column if not exists review_notes text,
 *     add column if not exists reviewed_by uuid,
 *     add column if not exists reviewed_at timestamptz,
 *     add column if not exists submitted_at timestamptz;
 *   -- image_url on products is optional; product_images is used as a fallback.
 *
 *   create or replace function public.admin_review_product(
 *     p_product_id uuid, p_status text, p_reason text
 *   ) ... staff-only, sets review_notes/reviewed_by/reviewed_at and writes an
 *     admin_audit_events row (entity_type='product', entity_id=product id).
 *
 *   create or replace function public.merchant_submit_product(
 *     p_product_id uuid
 *   ) ... owner-only, sets submitted_at and approval_status='submitted'.
 *
 *   RLS: staff SELECT on products/merchants/product_images/admin_audit_events;
 *        merchant owners SELECT/UPDATE of their own products; public catalogue
 *        RPCs must filter approval_status='approved'.
 *
 * CSS: product-review.css (all selectors are pr- prefixed).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS = {
  draft: ['Draft', 'muted'],
  submitted: ['Submitted', 'info'],
  under_review: ['Under review', 'warn'],
  needs_evidence: ['Evidence needed', 'warn'],
  approved: ['Approved', 'success'],
  rejected: ['Rejected', 'danger'],
  suspended: ['Suspended', 'danger'],
};

const STOCK = {
  in_stock: 'In stock',
  low_stock: 'Low stock',
  out_of_stock: 'Out of stock',
  service: 'Service',
};

const ADMIN_ACTIONS = [
  { status: 'approved', label: 'Approve', icon: 'check', hint: 'Listing meets the review standard.' },
  { status: 'needs_evidence', label: 'Request evidence', icon: 'alert', hint: 'Ask the merchant for better proof or details.' },
  { status: 'rejected', label: 'Reject', icon: 'close', hint: 'Listing cannot be published as submitted.' },
  { status: 'suspended', label: 'Suspend', icon: 'lock', hint: 'Remove an approved listing from circulation.' },
];

const RESUBMIT_STATES = new Set(['draft', 'rejected', 'needs_evidence']);
const MIN_REASON = 10;

const ICONS = {
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  store: '<path d="M3 9 12 3l9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21V12h6v9"/>',
};

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function fallbackMoney(kobo) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })}`;
}

function titleCase(value) {
  return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-NG', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

function isMissingSchema(err) {
  return err?.status === 404 || err?.code === '42P01' || err?.code === '42703'
    || /42P01|42703|does not exist|schema cache|undefined column/i.test(String(err?.message || ''));
}

function normalizeError(err) {
  if (err?.code === 'AUTH') return err.message;
  if (isMissingSchema(err)) {
    return 'Product reviews are not fully available yet. Contact support for help.';
  }
  return err?.message || 'Something went wrong. Please try again.';
}

/** Reject non-http(s) URLs so a merchant-supplied string cannot become an active link target. */
function safeImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const origin = typeof location !== 'undefined' ? location.origin : 'https://localhost';
    const url = new URL(raw, origin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch (_) {
    return '';
  }
}

function inFilter(values) {
  return values.filter((v) => UUID_RE.test(String(v))).join(',');
}

function createProductReview(container, ctx = {}) {
  const base = String(ctx.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(ctx.anonKey || '');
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
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA product review]', message);
  };
  const session = () => {
    try { return (typeof ctx.getSession === 'function' && ctx.getSession()) || null; }
    catch (_) { return null; }
  };
  const user = () => {
    try { return (typeof ctx.getUser === 'function' && ctx.getUser()) || session()?.user || null; }
    catch (_) { return null; }
  };
  const token = () => session()?.access_token || '';
  const uid = () => {
    const id = user()?.id || session()?.user?.id;
    return id ? String(id) : '';
  };

  const aborter = new AbortController();
  const signal = aborter.signal;
  const state = {
    role: '', // 'admin' | 'merchant'
    destroyed: false,
    busy: false,
    products: [],
    merchants: [],
    merchantById: new Map(),
    images: new Map(),
    categoryById: new Map(),
    audit: new Map(),
    filters: { status: '', merchant: '', search: '' },
    selectedId: '',
    editingId: '',
    modal: null,
    notice: null,
    error: '',
    caps: { reviewColumns: true, imageColumn: false },
  };

  const icon = (name, extra = '') => `<svg class="pr-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.shield}</svg>`;

  /* --------------------------- network ---------------------------- */

  async function api(path, { method = 'GET', body, prefer } = {}) {
    const headers = {
      apikey: anonKey,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (token()) headers.Authorization = `Bearer ${token()}`;
    if (prefer) headers.Prefer = prefer;
    let response;
    try {
      response = await fetch(`${base}/rest/v1/${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal,
      });
    } catch (networkError) {
      if (state.destroyed) throw new Error('Cancelled');
      const err = new Error('Could not reach GOKEYA. Check your connection and try again.');
      err.cause = networkError;
      throw err;
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const err = new Error(payload?.message || payload?.hint || payload?.detail || `Request failed (${response.status})`);
      err.status = response.status;
      err.code = payload?.code || '';
      throw err;
    }
    return payload;
  }

  async function rpc(name, params = {}) {
    const headers = { apikey: anonKey, Accept: 'application/json', 'Content-Type': 'application/json' };
    if (token()) headers.Authorization = `Bearer ${token()}`;
    let response;
    try {
      response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
        method: 'POST', headers, body: JSON.stringify(params), signal,
      });
    } catch (networkError) {
      if (state.destroyed) throw new Error('Cancelled');
      const err = new Error('Could not reach GOKEYA. Check your connection and try again.');
      err.cause = networkError;
      throw err;
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const err = new Error(payload?.message || payload?.hint || payload?.detail || `RPC failed (${response.status})`);
      err.status = response.status;
      err.code = payload?.code || '';
      throw err;
    }
    return payload;
  }

  async function determineRole() {
    if (ctx.isAdmin === true) return 'admin';
    if (typeof ctx.isStaff === 'function') {
      try { if (ctx.isStaff(null) || ctx.isStaff('admin')) return 'admin'; } catch (_) { /* fall through */ }
    }
    if (!token()) return 'merchant';
    try {
      // public.is_staff(required_role text default null) -> true for any staff role.
      if ((await rpc('is_staff', {})) === true) return 'admin';
    } catch (_) {
      // If the probe is unavailable, RLS still decides what merchant rows are visible.
    }
    return 'merchant';
  }

  /* --------------------------- loading ---------------------------- */

  async function probeColumns() {
    state.caps = { reviewColumns: true, imageColumn: false };
    // image_url is optional, so probe it separately: its absence must never
    // disable the review workflow itself.
    try {
      await api('products?select=approval_status,review_notes,reviewed_by,reviewed_at,submitted_at&limit=1');
    } catch (err) {
      if (isMissingSchema(err)) {
        state.caps.reviewColumns = false;
        state.error = normalizeError(err);
      } else {
        throw err;
      }
    }
    if (!state.caps.reviewColumns) return;
    try {
      const rows = await api('products?select=*&limit=1');
      const sample = Array.isArray(rows) && rows.length ? rows[0] : null;
      state.caps.imageColumn = Boolean(sample && Object.prototype.hasOwnProperty.call(sample, 'image_url'));
    } catch (_) {
      state.caps.imageColumn = false;
    }
  }

  async function loadMerchants() {
    const select = 'merchant_id,display_name,business_name,store_slug,category';
    let rows;
    if (state.role === 'admin') {
      rows = await api(`merchants?select=${select}&order=display_name.asc&limit=500`);
    } else {
      const id = uid();
      if (!id) throw Object.assign(new Error('Sign in to see your products.'), { code: 'AUTH' });
      rows = await api(`merchants?owner_user_id=eq.${encodeURIComponent(id)}&select=${select}&limit=100`);
    }
    state.merchants = Array.isArray(rows) ? rows : [];
    state.merchantById = new Map(state.merchants.map((m) => [String(m.merchant_id), m]));
  }

  async function loadProducts() {
    let path;
    if (state.role === 'admin') {
      path = 'products?select=*&order=created_at.desc&limit=500';
    } else {
      const ids = inFilter(state.merchants.map((m) => m.merchant_id));
      if (!ids) { state.products = []; return; }
      path = `products?merchant_id=in.(${ids})&select=*&order=created_at.desc&limit=500`;
    }
    const rows = await api(path);
    state.products = Array.isArray(rows) ? rows : [];
  }

  async function loadImages() {
    state.images = new Map();
    const ids = inFilter(state.products.map((p) => p.product_id)).split(',').filter(Boolean).slice(0, 250);
    if (!ids.length) return;
    try {
      const rows = await api(`product_images?product_id=in.(${ids.join(',')})&select=product_id,image_url,position,is_primary&order=position.asc&limit=1000`);
      (Array.isArray(rows) ? rows : []).forEach((row) => {
        const key = String(row.product_id);
        if (!state.images.has(key)) state.images.set(key, []);
        state.images.get(key).push(row);
      });
    } catch (_) {
      // product_images is optional; products.image_url may be used instead.
    }
  }

  async function loadCategories() {
    state.categoryById = new Map();
    const ids = inFilter(state.merchants.map((m) => m.merchant_id)).split(',').filter(Boolean);
    if (!ids.length) return;
    try {
      const rows = await api(`categories?merchant_id=in.(${ids.join(',')})&select=category_id,name&limit=500`);
      (Array.isArray(rows) ? rows : []).forEach((row) => state.categoryById.set(String(row.category_id), row.name));
    } catch (_) {
      // Category names are a nicety; the raw category_id is never shown as a name.
    }
  }

  async function loadAudit(productId) {
    if (state.role !== 'admin' || !UUID_RE.test(String(productId))) return [];
    try {
      const rows = await api(`admin_audit_events?entity_type=eq.product&entity_id=eq.${encodeURIComponent(productId)}&select=action,metadata,created_at&order=created_at.desc&limit=5`);
      const list = Array.isArray(rows) ? rows : [];
      state.audit.set(String(productId), list);
      return list;
    } catch (_) {
      state.audit.set(String(productId), null);
      return [];
    }
  }

  async function reloadData() {
    state.error = '';
    await probeColumns();
    await loadMerchants();
    await loadProducts();
    await loadImages();
    await loadCategories();
    state.audit = new Map();
    if (state.selectedId) await loadAudit(state.selectedId);
  }

  /* --------------------------- rendering -------------------------- */

  function statusOf(product) {
    const value = String(product?.approval_status || 'draft');
    return STATUS[value] ? value : 'draft';
  }

  function statusChip(product) {
    const value = statusOf(product);
    const [label, tone] = STATUS[value];
    return `<span class="pr-chip pr-chip--${tone}">${esc(label)}</span>`;
  }

  function trustBadge(product) {
    if (statusOf(product) !== 'approved') return '';
    return `<span class="pr-reviewed" title="GOKEYA reviewed the submitted listing information, photos and price.">${icon('check')} GOKEYA-Reviewed Listing</span>`;
  }

  function imageFor(product) {
    const direct = safeImageUrl(product?.image_url);
    if (direct) return direct;
    const images = state.images.get(String(product?.product_id)) || [];
    const preferred = images.find((img) => img.is_primary) || images[0];
    return preferred ? safeImageUrl(preferred.image_url) : '';
  }

  function merchantName(product) {
    const merchant = state.merchantById.get(String(product?.merchant_id));
    return merchant?.display_name || merchant?.business_name || '';
  }

  function categoryName(product) {
    return state.categoryById.get(String(product?.category_id)) || '';
  }

  function priceMarkup(product) {
    const price = money(product.price_kobo);
    const sale = Number(product.sale_price_kobo);
    if (Number.isFinite(sale) && sale > 0 && sale < Number(product.price_kobo)) {
      return `<strong>${esc(money(product.sale_price_kobo))}</strong> <s>${esc(price)}</s>`;
    }
    return `<strong>${esc(price)}</strong>`;
  }

  function imageMarkup(product, large = false) {
    const src = imageFor(product);
    if (!src) {
      return `<div class="pr-photo pr-photo--empty ${large ? 'pr-photo--large' : ''}">${icon('image')}<span>No photo supplied</span></div>`;
    }
    return `<div class="pr-photo ${large ? 'pr-photo--large' : ''}"><img src="${esc(src)}" alt="${esc(product.name || 'Product image')}" loading="lazy"></div>`;
  }

  function loadingShell() {
    container.innerHTML = `<div class="pr-app">
      ${headerMarkup(true)}
      <div class="pr-loading" role="status" aria-label="Loading product reviews">
        ${[1, 2, 3, 4].map(() => `<div class="pr-skel-card"><div class="pr-skel pr-skel--photo"></div><div class="pr-skel-lines"><div class="pr-skel" style="width:70%"></div><div class="pr-skel" style="width:45%"></div><div class="pr-skel" style="width:85%"></div></div></div>`).join('')}
      </div>
    </div>`;
  }

  function headerMarkup(disabled = false) {
    return `<header class="pr-head">
      <div>
        <span class="pr-eyebrow">CATALOGUE ASSURANCE</span>
        <h1>Product review</h1>
        <p>${state.role === 'admin'
          ? 'Check submitted listing information and record a decision for each product.'
          : 'Track your submissions, respond to review notes and resubmit updated listings.'}</p>
      </div>
      <div class="pr-head-actions">
        <span class="pr-head-count">${state.products.length} ${state.products.length === 1 ? 'product' : 'products'}</span>
        <button type="button" class="pr-btn pr-btn--soft" data-action="refresh" ${disabled ? 'disabled' : ''}>${icon('refresh')} Refresh</button>
      </div>
    </header>`;
  }

  function shell() {
    const statusOptions = Object.entries(STATUS).map(([value, [label]]) =>
      `<option value="${value}" ${state.filters.status === value ? 'selected' : ''}>${esc(label)}</option>`).join('');
    const merchantOptions = state.merchants.map((m) =>
      `<option value="${esc(m.merchant_id)}" ${state.filters.merchant === String(m.merchant_id) ? 'selected' : ''}>${esc(m.display_name || m.business_name || 'Unnamed store')}</option>`).join('');

    container.innerHTML = `<div class="pr-app pr-app--${state.role === 'admin' ? 'admin' : 'merchant'}">
      ${headerMarkup()}
      <div class="pr-trust" role="note">
        <span class="pr-trust-icon">${icon('shield')}</span>
        <div><strong>What a review means</strong>
          <p>GOKEYA checks the documents, listing photos and stated price submitted by the merchant. A review is <b>not</b> a physical inspection, an authenticity check or laboratory testing, and it is not a guarantee of product quality. The label “GOKEYA-Reviewed Listing” is shown only when a listing has been approved.</p>
        </div>
      </div>
      <div id="pr-banners"></div>
      <div class="pr-body">
        <section class="pr-list" aria-label="Product list">
          <div class="pr-filters" role="group" aria-label="Filter products">
            <label class="pr-field pr-field--search"><span>Search by product name</span>
              <span class="pr-input-wrap">${icon('search')}<input type="search" id="pr-search" placeholder="e.g. leather bag" value="${esc(state.filters.search)}" autocomplete="off"></span>
            </label>
            <label class="pr-field"><span>Status</span>
              <select id="pr-status-filter"><option value="">All statuses</option>${statusOptions}</select>
            </label>
            ${state.role === 'admin' ? `<label class="pr-field"><span>Merchant</span>
              <select id="pr-merchant-filter"><option value="">All merchants</option>${merchantOptions}</select>
            </label>` : ''}
          </div>
          <div id="pr-results"></div>
        </section>
        <section id="pr-detail" class="pr-detail" aria-label="Product details"></section>
      </div>
      <div id="pr-modal-root"></div>
    </div>`;
  }

  function renderBanners() {
    const root = container.querySelector('#pr-banners');
    if (!root) return;
    const parts = [];
    if (state.error) {
      parts.push(`<div class="pr-banner pr-banner--error" role="alert">${icon('alert')}<div><strong>Could not complete the request</strong><p>${esc(state.error)}</p></div></div>`);
    }
    if (state.notice) {
      parts.push(`<div class="pr-banner pr-banner--${esc(state.notice.type || 'info')}" role="status">
        ${icon(state.notice.type === 'success' ? 'check' : 'clock')}
        <div><strong>${esc(state.notice.title)}</strong><p>${esc(state.notice.text)}</p></div>
        <button type="button" class="pr-banner-close" data-action="dismiss-notice" aria-label="Dismiss message">${icon('close')}</button>
      </div>`);
    }
    if (!state.caps.reviewColumns) {
      parts.push(`<div class="pr-banner pr-banner--warn" role="alert">${icon('alert')}<div><strong>Review columns are not deployed yet</strong><p>Apply the product-review migration to enable review actions.</p></div></div>`);
    }
    root.innerHTML = parts.join('');
  }

  function filteredProducts() {
    const { status, merchant, search } = state.filters;
    const query = String(search || '').trim().toLowerCase();
    return state.products
      .filter((product) => {
        if (status && statusOf(product) !== status) return false;
        if (merchant && String(product.merchant_id) !== merchant) return false;
        if (query && !String(product.name || '').toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => String(b.submitted_at || b.created_at || '').localeCompare(String(a.submitted_at || a.created_at || '')));
  }

  function renderResults() {
    const root = container.querySelector('#pr-results');
    if (!root) return;
    const rows = filteredProducts();
    if (!state.products.length) {
      root.innerHTML = `<div class="pr-empty"><strong>${state.role === 'admin' ? 'No products to review yet' : 'You have no products yet'}</strong>
        <p>${state.role === 'admin'
          ? 'Products appear here once merchants create them in their dashboards.'
          : 'Add a product in your merchant dashboard, then submit it here for review.'}</p></div>`;
      return;
    }
    if (!rows.length) {
      root.innerHTML = `<div class="pr-empty"><strong>No products match these filters.</strong><p>Change the status, merchant or name search to see more listings.</p></div>`;
      return;
    }
    root.innerHTML = `<div class="pr-table" role="table" aria-label="Products">
      <div class="pr-tr pr-tr--head" role="row"><span>Product</span><span>Store</span><span>Price</span><span>Stock</span><span>Submitted</span><span>Status</span><span></span></div>
      ${rows.map((product) => {
        const selected = String(product.product_id) === state.selectedId;
        const canSubmit = state.role === 'merchant' && RESUBMIT_STATES.has(statusOf(product));
        return `<article class="pr-tr pr-row ${selected ? 'is-selected' : ''}" role="button" tabindex="0"
            aria-label="View ${esc(product.name || 'product')}" data-action="select" data-id="${esc(product.product_id)}">
          <span class="pr-cell-pr">${imageMarkup(product)}<span class="pr-cell-text"><strong>${esc(product.name || 'Unnamed product')}</strong><small>${esc(categoryName(product) || (product.sku ? `SKU ${product.sku}` : 'Product listing'))}</small></span></span>
          <span class="pr-cell" data-label="Store">${esc(merchantName(product) || '—')}</span>
          <span class="pr-cell pr-cell--price" data-label="Price">${priceMarkup(product)}</span>
          <span class="pr-cell" data-label="Stock"><span class="pr-stock ${product.stock_status === 'out_of_stock' ? 'pr-stock--off' : ''}">${esc(STOCK[product.stock_status] || titleCase(product.stock_status) || 'Unknown')}</span></span>
          <span class="pr-cell pr-cell--date" data-label="Submitted">${esc(formatDate(product.submitted_at || product.created_at))}</span>
          <span class="pr-cell" data-label="Status">${statusChip(product)}${trustBadge(product)}</span>
          <span class="pr-cell pr-cell--actions">
            ${state.role === 'admin'
              ? `<button type="button" class="pr-btn pr-btn--tiny ${selected ? 'pr-btn--primary' : 'pr-btn--soft'}" data-action="select" data-id="${esc(product.product_id)}">Review</button>`
              : `${canSubmit ? `<button type="button" class="pr-btn pr-btn--tiny pr-btn--primary" data-action="submit" data-id="${esc(product.product_id)}">${statusOf(product) === 'draft' ? 'Submit' : 'Resubmit'}</button>` : ''}
                 <button type="button" class="pr-btn pr-btn--tiny pr-btn--soft" data-action="select" data-id="${esc(product.product_id)}">Details</button>`}
          </span>
        </article>`;
      }).join('')}
      <p class="pr-table-foot">Showing ${rows.length} of ${state.products.length} products loaded.</p>
    </div>`;
  }

  function reviewNotes(product) {
    const notes = String(product?.review_notes || '').trim();
    if (!notes) return '<p class="pr-muted">No review notes on file.</p>';
    return `<p class="pr-notes ${['rejected', 'needs_evidence'].includes(statusOf(product)) ? 'pr-notes--warn' : ''}">${esc(notes)}</p>`;
  }

  function auditMarkup(product) {
    const events = state.audit.get(String(product.product_id));
    if (events === null || events === undefined) {
      return '<p class="pr-muted">The audit trail could not be loaded here. GOKEYA records every review decision on the server.</p>';
    }
    if (!events.length) return '<p class="pr-muted">No review decisions recorded for this product yet.</p>';
    return `<ul class="pr-audit">${events.map((event) => {
      const metadata = event.metadata && typeof event.metadata === 'object' ? event.metadata : {};
      const reason = metadata.reason ? ` — ${esc(metadata.reason)}` : '';
      const newStatus = metadata.status ? ` → ${esc(String(metadata.status).replaceAll('_', ' '))}` : '';
      return `<li><strong>${esc(titleCase(event.action))}${newStatus}</strong>${reason}<small>${esc(formatDate(event.created_at, true))}</small></li>`;
    }).join('')}</ul>`;
  }

  function editForm(product) {
    const priceNaira = (Number(product.price_kobo) / 100).toFixed(2);
    const saleNaira = product.sale_price_kobo === null || product.sale_price_kobo === undefined || product.sale_price_kobo === ''
      ? '' : (Number(product.sale_price_kobo) / 100).toFixed(2);
    const imageValue = state.caps.imageColumn ? String(product.image_url || '') : '';
    return `<form id="pr-edit-form" class="pr-edit" novalidate>
      <h3>Update and resubmit</h3>
      <p class="pr-muted">Only listing details can be changed here. Review status is always set by GOKEYA after you submit.</p>
      <div class="pr-form-grid">
        <label class="pr-field"><span>Product name *</span><input name="name" required maxlength="160" value="${esc(product.name || '')}"></label>
        <label class="pr-field"><span>Price (₦) *</span><input name="price_kobo" type="number" min="0" step="0.01" required value="${esc(priceNaira)}"></label>
        <label class="pr-field"><span>Sale price (₦)</span><input name="sale_price_kobo" type="number" min="0" step="0.01" value="${esc(saleNaira)}" placeholder="Optional"></label>
        <label class="pr-field"><span>Stock status</span><select name="stock_status">
          ${Object.entries(STOCK).map(([value, label]) => `<option value="${value}" ${product.stock_status === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select></label>
        ${state.caps.imageColumn ? `<label class="pr-field pr-field--wide"><span>Image URL</span><input name="image_url" type="url" value="${esc(imageValue)}" placeholder="https://…"></label>` : ''}
        <label class="pr-field pr-field--wide"><span>Description</span><textarea name="description" rows="4" maxlength="4000">${esc(product.description || '')}</textarea></label>
      </div>
      <p class="pr-form-error" id="pr-edit-error" role="alert"></p>
      <div class="pr-form-actions">
        <button type="button" class="pr-btn pr-btn--soft" data-action="cancel-edit">Cancel</button>
        <button type="submit" class="pr-btn pr-btn--primary" data-role="save-edit">${icon('send')} Save &amp; submit for review</button>
      </div>
    </form>`;
  }

  function renderDetail() {
    const root = container.querySelector('#pr-detail');
    if (!root) return;
    const product = state.products.find((p) => String(p.product_id) === state.selectedId);
    if (!product) {
      root.innerHTML = `<div class="pr-detail-empty">${icon('shield')}<strong>Select a product</strong><p>Choose a listing on the left to see its details and review history.</p></div>`;
      return;
    }
    const approved = statusOf(product) === 'approved';
    const reviewed = Boolean(product.reviewed_at);
    const canResubmit = state.role === 'merchant' && RESUBMIT_STATES.has(statusOf(product));
    root.innerHTML = `<div class="pr-detail-card">
      <div class="pr-detail-top">
        <span class="pr-eyebrow">PRODUCT DETAIL</span>
        <div class="pr-detail-heading"><h2>${esc(product.name || 'Unnamed product')}</h2>${statusChip(product)}</div>
        <div class="pr-detail-badges">${trustBadge(product)}${approved ? '' : '<span class="pr-unreviewed">Not a GOKEYA-Reviewed Listing</span>'}</div>
      </div>
      ${imageMarkup(product, true)}
      ${(state.images.get(String(product.product_id)) || []).length > 1 ? `<div class="pr-thumbs">${state.images.get(String(product.product_id)).slice(0, 6).map((img, i) => {
        const src = safeImageUrl(img.image_url);
        return src && i > 0 ? `<button type="button" class="pr-thumb" data-action="image-thumb" data-src="${esc(src)}" aria-label="View image ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>` : '';
      }).join('')}</div>` : ''}
      <p class="pr-description">${esc(product.description || 'No description supplied by the merchant.')}</p>
      <dl class="pr-facts">
        <div><dt>Price</dt><dd>${priceMarkup(product)}</dd></div>
        <div><dt>Category</dt><dd>${esc(categoryName(product) || 'Not specified')}</dd></div>
        <div><dt>Stock</dt><dd>${esc(STOCK[product.stock_status] || titleCase(product.stock_status) || 'Unknown')}</dd></div>
        <div><dt>Merchant</dt><dd>${esc(merchantName(product) || 'Unknown store')}</dd></div>
        <div><dt>Submitted</dt><dd>${esc(formatDate(product.submitted_at))}</dd></div>
        <div><dt>Reviewed</dt><dd>${reviewed ? esc(formatDate(product.reviewed_at, true)) : 'Not yet reviewed'}</dd></div>
      </dl>
      <div class="pr-notes-block"><h3>Review notes</h3>${reviewNotes(product)}</div>
      ${state.role === 'admin' ? `<div class="pr-audit-block"><h3>Recent review decisions</h3>${auditMarkup(product)}</div>` : ''}
      ${state.role === 'admin' && state.caps.reviewColumns ? `<div class="pr-actions-block">
        <h3>Record a decision</h3>
        <p class="pr-muted">A reason is mandatory. It is saved as review notes and written to the audit trail.</p>
        <div class="pr-actions-grid">${ADMIN_ACTIONS.map((action) => `<button type="button" class="pr-btn pr-btn--decision pr-btn--${action.status}" data-action="open-review" data-id="${esc(product.product_id)}" data-status="${action.status}" data-label="${esc(action.label)}" title="${esc(action.hint)}">${icon(action.icon)} ${esc(action.label)}</button>`).join('')}</div>
      </div>` : ''}
      ${state.role === 'merchant' && state.caps.reviewColumns ? `<div class="pr-actions-block">
        ${canResubmit ? `<button type="button" class="pr-btn pr-btn--primary" data-action="submit" data-id="${esc(product.product_id)}">${icon('send')} ${statusOf(product) === 'draft' ? 'Submit for review' : 'Resubmit for review'}</button>
          ${state.editingId === String(product.product_id) ? editForm(product) : `<button type="button" class="pr-btn pr-btn--soft" data-action="edit" data-id="${esc(product.product_id)}">${icon('edit')} Edit details before resubmitting</button>`}` : `<p class="pr-muted">${approved ? 'This listing is approved. Contact GOKEYA support if you need to change published details.' : 'No action is available while this listing is at this stage.'}</p>`}
      </div>` : ''}
      ${merchantLink(product)}
    </div>`;
  }

  function merchantLink(product) {
    const slug = state.merchantById.get(String(product.merchant_id))?.store_slug;
    if (!slug || typeof ctx.navigate !== 'function') return '';
    return `<button type="button" class="pr-text-link" data-action="store" data-slug="${esc(slug)}">View store page →</button>`;
  }

  /* --------------------------- modals ----------------------------- */

  function closeModal() {
    state.modal = null;
    const root = container.querySelector('#pr-modal-root');
    if (root) root.innerHTML = '';
  }

  function openReviewModal(product, status, label) {
    if (!UUID_RE.test(String(product.product_id))) return;
    state.modal = { kind: 'review', productId: String(product.product_id), status };
    const root = container.querySelector('#pr-modal-root');
    if (!root) return;
    root.innerHTML = `<div class="pr-overlay" data-action="overlay">
      <div class="pr-modal" role="dialog" aria-modal="true" aria-labelledby="pr-modal-title">
        <button type="button" class="pr-modal-close" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button>
        <span class="pr-eyebrow">REVIEW DECISION</span>
        <h2 id="pr-modal-title">${esc(label)}: ${esc(product.name || 'product')}</h2>
        <p class="pr-muted">The reason is required. It becomes the merchant's review notes and is recorded with this decision in the GOKEYA audit trail.</p>
        <form id="pr-review-form" novalidate>
          <input type="hidden" name="product_id" value="${esc(product.product_id)}">
          <input type="hidden" name="status" value="${esc(status)}">
          <label class="pr-field"><span>Reason (required, at least ${MIN_REASON} characters)</span>
            <textarea id="pr-reason" name="reason" rows="4" required placeholder="Explain what you checked and why this decision was made."></textarea>
          </label>
          <p class="pr-form-error" id="pr-review-error" role="alert"></p>
          <div class="pr-modal-actions">
            <button type="button" class="pr-btn pr-btn--soft" data-action="close-modal">Cancel</button>
            <button type="submit" class="pr-btn pr-btn--primary" data-role="confirm-review">${icon('check')} Confirm ${esc(label.toLowerCase())}</button>
          </div>
        </form>
      </div>
    </div>`;
    const focusTarget = root.querySelector('#pr-reason');
    if (focusTarget) focusTarget.focus();
  }

  function setBusy(button, busy, busyText) {
    if (!button) return;
    button.disabled = busy;
    if (busy) button.dataset.originalText = button.innerHTML;
    button.innerHTML = busy ? `${icon('clock')} ${esc(busyText)}` : (button.dataset.originalText || button.innerHTML);
    if (!busy) delete button.dataset.originalText;
  }

  /* --------------------------- actions ---------------------------- */

  async function submitForReview(productId) {
    if (state.busy || !UUID_RE.test(String(productId))) return;
    state.busy = true;
    setNoticeBusy(true);
    try {
      await rpc('merchant_submit_product', { p_product_id: String(productId) });
      state.notice = {
        type: 'success', title: 'Submitted for review',
        text: 'Your listing is queued for a document, photo and price review. Review notes will appear here once GOKEYA records a decision.',
      };
      await refresh();
      toast('Product submitted for review.', 'success');
    } catch (err) {
      state.error = normalizeError(err);
      renderBanners();
      toast(state.error, 'error');
    } finally {
      state.busy = false;
      setNoticeBusy(false);
    }
  }

  function setNoticeBusy(busy) {
    container.querySelectorAll('[data-action="submit"]').forEach((button) => {
      button.disabled = busy;
    });
  }

  async function submitReview(form) {
    if (state.busy || !state.modal || state.modal.kind !== 'review') return;
    const values = new FormData(form);
    const reason = String(values.get('reason') || '').trim();
    const status = String(values.get('status') || '');
    const productId = String(values.get('product_id') || '');
    const errorBox = form.querySelector('#pr-review-error');
    if (!ADMIN_ACTIONS.some((a) => a.status === status)) {
      if (errorBox) errorBox.textContent = 'Unsupported decision.';
      return;
    }
    if (reason.length < MIN_REASON) {
      if (errorBox) errorBox.textContent = `A reason of at least ${MIN_REASON} characters is required.`;
      const field = form.querySelector('#pr-reason');
      if (field) field.focus();
      return;
    }
    state.busy = true;
    const button = form.querySelector('[data-role="confirm-review"]');
    setBusy(button, true, 'Recording…');
    try {
      await rpc('admin_review_product', {
        p_product_id: productId, p_status: status, p_reason: reason,
      });
      const events = await loadAudit(productId);
      const latest = events?.[0];
      state.notice = {
        type: 'success',
        title: `Decision recorded: ${STATUS[status]?.[0] || status}`,
        text: latest?.created_at
          ? `Saved as review notes and written to the GOKEYA audit trail at ${formatDate(latest.created_at, true)}.`
          : 'Saved as review notes and written to the GOKEYA audit trail.',
      };
      closeModal();
      await refresh();
      toast('Review decision recorded.', 'success');
    } catch (err) {
      if (errorBox) errorBox.textContent = normalizeError(err);
      toast(normalizeError(err), 'error');
    } finally {
      state.busy = false;
      if (button && button.isConnected) setBusy(button, false, '');
    }
  }

  async function submitEdit(form) {
    if (state.busy) return;
    const product = state.products.find((p) => String(p.product_id) === state.editingId);
    if (!product || !UUID_RE.test(String(product.product_id))) return;
    const values = new FormData(form);
    const errorBox = form.querySelector('#pr-edit-error');
    const name = String(values.get('name') || '').trim();
    const description = String(values.get('description') || '');
    const priceRaw = Number(values.get('price_kobo'));
    const saleRaw = String(values.get('sale_price_kobo') || '').trim();
    const saleValue = saleRaw === '' ? null : Number(saleRaw);
    const stockStatus = String(values.get('stock_status') || '');
    const imageUrl = state.caps.imageColumn ? String(values.get('image_url') || '').trim() : '';

    if (!name) { if (errorBox) errorBox.textContent = 'Product name is required.'; return; }
    if (!Number.isFinite(priceRaw) || priceRaw < 0) { if (errorBox) errorBox.textContent = 'Enter a valid price.'; return; }
    if (saleValue !== null && (!Number.isFinite(saleValue) || saleValue < 0 || saleValue >= priceRaw)) {
      if (errorBox) errorBox.textContent = 'Sale price must be greater than zero and lower than the price.';
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(STOCK, stockStatus)) {
      if (errorBox) errorBox.textContent = 'Choose a valid stock status.';
      return;
    }
    if (imageUrl && !safeImageUrl(imageUrl)) {
      if (errorBox) errorBox.textContent = 'Image URL must be an http(s) address.';
      return;
    }

    // Whitelist only merchant-owned listing fields. approval_status is NEVER sent.
    const patch = {
      name, description,
      price_kobo: Math.round(priceRaw * 100),
      sale_price_kobo: saleValue === null ? null : Math.round(saleValue * 100),
      stock_status: stockStatus,
    };
    if (state.caps.imageColumn) patch.image_url = imageUrl || null;

    state.busy = true;
    const button = form.querySelector('[data-role="save-edit"]');
    setBusy(button, true, 'Saving…');
    try {
      await api(`products?product_id=eq.${encodeURIComponent(String(product.product_id))}`, {
        method: 'PATCH', body: patch, prefer: 'return=representation',
      });
      try {
        await rpc('merchant_submit_product', { p_product_id: String(product.product_id) });
        state.editingId = '';
        state.notice = {
          type: 'success', title: 'Details saved and resubmitted',
          text: 'Your updated listing is back in the review queue. GOKEYA checks submitted documents, photos and the stated price; this is not a physical inspection or lab test.',
        };
        toast('Listing updated and resubmitted.', 'success');
      } catch (submitErr) {
        // The save succeeded but the submission did not. Never imply resubmission.
        state.editingId = '';
        state.notice = {
          type: 'warn', title: 'Details saved, submission failed',
          text: `${normalizeError(submitErr)} Your changes are saved; use “Submit for review” to try again.`,
        };
        toast('Details saved, but submission failed.', 'error');
      }
      await refresh();
    } catch (err) {
      const message = normalizeError(err);
      state.error = message;
      renderBanners();
      if (errorBox) errorBox.textContent = message;
      toast(message, 'error');
    } finally {
      state.busy = false;
      if (button && button.isConnected) setBusy(button, false, '');
    }
  }

  /* --------------------------- events ----------------------------- */

  function onClick(event) {
    const target = event.target?.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    const action = target.dataset.action;
    if (action === 'overlay' && event.target !== target) return;
    if (action === 'refresh' && !state.busy) { refresh(); return; }
    if (action === 'dismiss-notice') { state.notice = null; renderBanners(); return; }
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'select') {
      const id = target.dataset.id;
      if (!id) return;
      state.selectedId = id;
      state.editingId = '';
      renderResults();
      renderDetail();
      if (state.role === 'admin') loadAudit(id).then(renderDetail).catch(() => {});
      return;
    }
    if (action === 'open-review') {
      const product = state.products.find((p) => String(p.product_id) === target.dataset.id);
      if (product) openReviewModal(product, target.dataset.status, target.dataset.label);
      return;
    }
    if (action === 'submit') { submitForReview(target.dataset.id); return; }
    if (action === 'edit') {
      state.editingId = target.dataset.id;
      renderDetail();
      const field = container.querySelector('#pr-edit-form [name="name"]');
      if (field) field.focus();
      return;
    }
    if (action === 'cancel-edit') { state.editingId = ''; renderDetail(); return; }
    if (action === 'image-thumb') {
      const src = safeImageUrl(target.dataset.src);
      const detail = container.querySelector('#pr-detail .pr-photo img');
      if (src && detail) detail.src = src;
      return;
    }
    if (action === 'store' && typeof ctx.navigate === 'function') {
      ctx.navigate(`/store/${encodeURIComponent(target.dataset.slug || '')}`);
    }
  }

  function onInput(event) {
    if (event.target?.id === 'pr-search') {
      state.filters.search = event.target.value || '';
      renderResults();
    }
  }

  function onChange(event) {
    if (event.target?.id === 'pr-status-filter') {
      state.filters.status = event.target.value || '';
      renderResults();
    }
    if (event.target?.id === 'pr-merchant-filter') {
      state.filters.merchant = event.target.value || '';
      renderResults();
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.modal) { closeModal(); return; }
    if (event.target?.closest?.('button, input, select, textarea, a')) return;
    const row = event.target?.closest?.('.pr-row');
    if (row && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      state.selectedId = row.dataset.id;
      state.editingId = '';
      renderResults();
      renderDetail();
      if (state.role === 'admin') loadAudit(row.dataset.id).then(renderDetail).catch(() => {});
    }
  }

  function onSubmit(event) {
    const form = event.target;
    if (!form) return;
    if (form.id === 'pr-review-form') { event.preventDefault(); submitReview(form); }
    if (form.id === 'pr-edit-form') { event.preventDefault(); submitEdit(form); }
  }

  container.addEventListener('click', onClick, { signal });
  container.addEventListener('input', onInput, { signal });
  container.addEventListener('change', onChange, { signal });
  container.addEventListener('keydown', onKeydown, { signal });
  container.addEventListener('submit', onSubmit, { signal });

  /* --------------------------- controller ------------------------- */

  async function bootstrap() {
    loadingShell();
    state.error = '';
    if (!base || !anonKey) {
      container.innerHTML = `<div class="pr-bootstrap-error" role="alert"><strong>Reviews page unavailable</strong><p>This page has not been set up yet. Refresh the page and try again.</p></div>`;
      return;
    }
    try {
      state.role = await determineRole();
      await reloadData();
      if (state.destroyed) return;
      shell();
      renderBanners();
      renderResults();
      renderDetail();
      if (state.selectedId && state.role === 'admin') await loadAudit(state.selectedId);
      if (state.destroyed) return;
      renderDetail();
    } catch (err) {
      if (state.destroyed) return;
      container.innerHTML = `<div class="pr-bootstrap-error" role="alert"><strong>Could not load product reviews</strong><p>${esc(normalizeError(err))}</p></div>`;
    }
  }

  function destroy() {
    if (state.destroyed) return;
    state.destroyed = true;
    aborter.abort();
    closeModal();
    container.innerHTML = '';
  }

  async function refresh() {
    if (state.destroyed) return;
    await bootstrap();
  }

  bootstrap();
  return { destroy, refresh };
}

export async function renderProductReview(container, ctx = {}) {
  if (!container) throw new Error('renderProductReview requires a container element.');
  return createProductReview(container, ctx || {});
}
