/*
 * GOKEYA — Promotions workspace (self-contained ES module).
 *
 * All figures, coupons, redemptions and events come from the signed-in user's
 * Supabase rows via the REST API (Bearer token from the GOKEYA auth session).
 * Nothing is seeded, demoed or invented. Missing tables, missing columns and
 * permission errors are reported in the UI instead of being hidden.
 *
 * Public API:
 *   renderPromotions(container, ctx) -> Promise<{ destroy(): void, refresh(): Promise<void> }>
 *
 * ctx = {
 *   supabaseUrl, anonKey,
 *   navigate(path), toast(message, type), money(kobo),
 *   escapeHtml(value), getUser(), getSession(), getProfile()
 * }
 *
 * Optional ctx overrides (useful for hosts that already resolved identity):
 *   isAdmin(boolean), merchantId(uuid), merchantIds(uuid[])
 *
 * ---------------------------------------------------------------------------
 * COUPON TYPE MAPPING (existing fields first, additive fields documented)
 * ---------------------------------------------------------------------------
 *   percentage    -> discount_type='percentage', discount_value in basis points (100 = 1%)
 *   fixed         -> discount_type='fixed', discount_value in kobo
 *   product-specific -> applies_to='product' + product_ids[]
 *   category      -> applies_to='category' + category_ids[]
 *   store-specific-> applies_to='store'  + merchant_id scope (RLS)
 *   order-wide    -> applies_to='store'  (existing "store" scope covers the whole order)
 *   delivery      -> additive `delivery_discount` boolean; maps to a fixed discount
 *   first-order   -> additive `new_customer_only` boolean
 *   event-based   -> additive `campaign` text + optional `event_id` FK
 *
 * Status is DERIVED, not stored: expired (expires_at < now) > paused
 * (!is_active) > scheduled (starts_at > now) > active.
 *
 * REQUIRED ADDITIVE SCHEMA (safe, additive only — no destructive changes):
 *
 * alter table public.merchant_coupons
 *   add column if not exists campaign text,
 *   add column if not exists funding_source text not null default 'merchant'
 *     check (funding_source in ('merchant','paxi','co_funded')),
 *   add column if not exists budget_limit_kobo bigint
 *     check (budget_limit_kobo is null or budget_limit_kobo > 0),
 *   add column if not exists combinable boolean not null default false,
 *   add column if not exists new_customer_only boolean not null default false,
 *   add column if not exists delivery_discount boolean not null default false,
 *   add column if not exists event_id uuid; -- FK added after promotion_events exists
 *
 * create table if not exists public.promotion_events (
 *   event_id uuid primary key default gen_random_uuid(),
 *   merchant_id uuid references public.merchants(merchant_id) on delete cascade,
 *   name text not null,
 *   slug text not null unique,
 *   campaign_type text not null default 'other'
 *     check (campaign_type in ('launch','black_friday','christmas','new_year',
 *                              'seasonal','limited_time','other')),
 *   description text,
 *   headline text,
 *   subheadline text,
 *   cta_label text,
 *   cta_href text,
 *   theme_accent text default '#6D28D9',
 *   starts_at timestamptz not null default now(),
 *   ends_at timestamptz,
 *   status text not null default 'scheduled'
 *     check (status in ('scheduled','active','paused','completed','cancelled')),
 *   is_public boolean not null default false,
 *   sort_order integer not null default 0,
 *   created_by uuid references auth.users(id) on delete set null,
 *   created_at timestamptz not null default now(),
 *   updated_at timestamptz not null default now()
 * );
 *
 * -- Merchants must be able to see how their coupons performed.
 * create policy "merchant owners and staff view coupon redemptions"
 *   on public.coupon_redemptions for select to authenticated
 *   using (exists (
 *     select 1 from public.merchant_coupons c
 *     join public.merchants m on m.merchant_id = c.merchant_id
 *     where c.coupon_id = coupon_redemptions.coupon_id
 *       and (m.owner_user_id = auth.uid() or public.is_staff('admin'))
 *   ));
 *
 * -- Admin override for cross-merchant writes (RLS currently owner-only).
 * -- Add equivalent admin branches to the existing merchant_coupons /
 * -- promotion_events policies using: or public.is_staff('admin').
 *
 * Server-authoritative calculation is assumed: public.validate_coupon() and
 * public.redeem_coupon() remain the only authorities for discount amounts.
 * This module only configures coupons; it never calculates a checkout price.
 */

/* ------------------------------------------------------------------ */
/* Static configuration                                                */
/* ------------------------------------------------------------------ */

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'coupons', label: 'Coupons', icon: 'ticket' },
  { id: 'redemptions', label: 'Redemptions', icon: 'list' },
  { id: 'events', label: 'Event campaigns', icon: 'spark' },
];

const COUPON_KINDS = [
  { id: 'percentage', label: 'Percentage discount', hint: '% off an eligible order', method: 'percentage', applies: 'store' },
  { id: 'fixed', label: 'Fixed amount discount', hint: 'A set amount off', method: 'fixed', applies: 'store' },
  { id: 'product', label: 'Product-specific', hint: 'Only selected products', method: 'percentage', applies: 'product' },
  { id: 'category', label: 'Category discount', hint: 'Only selected categories', method: 'percentage', applies: 'category' },
  { id: 'store', label: 'Store-specific', hint: 'One of your stores only', method: 'percentage', applies: 'store' },
  { id: 'order_wide', label: 'Order-wide', hint: 'Whole order at that store', method: 'percentage', applies: 'store' },
  { id: 'delivery', label: 'Delivery discount', hint: 'Offset delivery (additive field)', method: 'fixed', applies: 'store' },
  { id: 'first_order', label: 'First-order offer', hint: 'New customers only (additive)', method: 'percentage', applies: 'store' },
  { id: 'event', label: 'Event / campaign offer', hint: 'Tagged to a campaign (additive)', method: 'percentage', applies: 'store' },
];

const CAMPAIGN_TYPES = [
  { id: 'launch', label: 'Launch' },
  { id: 'black_friday', label: 'Black Friday' },
  { id: 'christmas', label: 'Christmas' },
  { id: 'new_year', label: 'New Year' },
  { id: 'seasonal', label: 'Seasonal' },
  { id: 'limited_time', label: 'Limited time' },
  { id: 'other', label: 'Other' },
];

const EVENT_STATUSES = ['scheduled', 'active', 'paused', 'completed', 'cancelled'];
const FUNDING_SOURCES = ['merchant', 'paxi', 'co_funded'];
const DISCOUNT_METHODS = ['percentage', 'fixed'];
const APPLIES_TO = ['store', 'product', 'category'];
const TONES = new Set(['info', 'success', 'warn', 'danger', 'muted']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const ADDITIVE_COLS = ['campaign', 'funding_source', 'budget_limit_kobo', 'combinable', 'new_customer_only', 'delivery_discount', 'event_id'];

const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  ticket: '<path d="M2 9a3 3 0 0 0 0 6v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a3 3 0 0 1 0-6V5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v14" stroke-dasharray="2 3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  spark: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 16l.7 1.8L21.5 18l-1.8.7L19 20.5l-.7-1.8L16.5 18l1.8-.2Z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  play: '<path d="m6 4 14 8-14 8Z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
};

const SCHEMA_NOTE = `Additive SQL required for the full feature set (apply via a migration):

-- Coupons: extra configuration fields
alter table public.merchant_coupons
  add column if not exists campaign text,
  add column if not exists funding_source text not null default 'merchant'
    check (funding_source in ('merchant','paxi','co_funded')),
  add column if not exists budget_limit_kobo bigint
    check (budget_limit_kobo is null or budget_limit_kobo > 0),
  add column if not exists combinable boolean not null default false,
  add column if not exists new_customer_only boolean not null default false,
  add column if not exists delivery_discount boolean not null default false,
  add column if not exists event_id uuid;

create table if not exists public.promotion_events (
  event_id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants(merchant_id) on delete cascade,
  name text not null, slug text not null unique,
  campaign_type text not null default 'other',
  description text, headline text, subheadline text,
  cta_label text, cta_href text, theme_accent text default '#6D28D9',
  starts_at timestamptz not null default now(), ends_at timestamptz,
  status text not null default 'scheduled', is_public boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Admin override + merchant redemption visibility
create policy "merchant owners and staff view coupon redemptions"
  on public.coupon_redemptions for select to authenticated
  using (exists (
    select 1 from public.merchant_coupons c
    join public.merchants m on m.merchant_id = c.merchant_id
    where c.coupon_id = coupon_redemptions.coupon_id
      and (m.owner_user_id = auth.uid() or public.is_staff('admin'))));

-- Add "or public.is_staff('admin')" to merchant_coupons and
-- promotion_events write policies for admin cross-merchant management.

Until these are applied the affected fields and sections are disabled or shown
as unavailable above. Existing percentage/fixed, store/product/category, limits
and date controls use the current schema and need no migration.`;

/* ------------------------------------------------------------------ */
/* Local fallbacks (host helpers always win)                           */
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
/* Factory                                                             */
/* ------------------------------------------------------------------ */

function createPromotions(container, ctx) {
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
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA promotions]', message);
  };
  const currentSession = () => {
    try { return (typeof ctx.getSession === 'function' && ctx.getSession()) || null; }
    catch (_) { return null; }
  };
  const currentUser = () => {
    try {
      return (typeof ctx.getUser === 'function' && ctx.getUser()) || currentSession()?.user || null;
    } catch (_) { return null; }
  };

  const uid = currentUser()?.id ? String(currentUser().id) : '';
  const state = {
    section: 'overview',
    user: currentUser(),
    isAdmin: ctx.isAdmin === true,
    merchants: [],
    merchantId: ctx.merchantId || '',
    caps: { coupons: true, events: false, redemptions: false, additive: Object.create(null) },
    cache: Object.create(null),
    pending: Object.create(null),
    errors: Object.create(null),
    destroyed: false,
    aborter: new AbortController(),
    modal: null,
    timers: [],
  };
  const signal = state.aborter.signal;

  /* --------------------------- tiny helpers ------------------------ */

  const icon = (name, extra = '') => `<svg class="prom-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.spark}</svg>`;

  const formatDate = (value, withTime = false) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-NG', withTime
      ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const toLocalInput = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const titleCase = (value) => String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const chip = (label, tone = 'info') => `<span class="prom-chip prom-chip--${TONES.has(tone) ? tone : 'muted'}">${esc(label)}</span>`;

  const safeUrl = (value) => {
    const str = String(value || '').trim();
    if (!str) return '';
    try {
      const url = new URL(str, window.location.origin);
      return (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : '';
    } catch (_) { return ''; }
  };

  const koboToInput = (kobo) => ((Number(kobo) || 0) / 100).toFixed(2);
  const inputToKobo = (value) => {
    const naira = Number(String(value ?? '').trim());
    if (!Number.isFinite(naira) || naira < 0) return null;
    return Math.round(naira * 100);
  };

  const inList = (values) => {
    const ids = (Array.isArray(values) ? values : []).filter((v) => UUID_RE.test(String(v)));
    if (!ids.length) return null;
    return `in.(${ids.join(',')})`;
  };

  const opt = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;

  /* ---------------------------- REST layer ------------------------- */

  const isMissingTable = (err) => err?.status === 404 || err?.code === '42P01'
    || /42P01|does not exist|schema cache/i.test(String(err?.message || ''));
  const isMissingColumn = (err) => err?.code === '42703'
    || /42703|undefined_column|could not find the|does not exist/i.test(String(err?.message || ''));

  const normalizeError = (err) => {
    if (err?.code === 'AUTH') return err.message;
    if (isMissingTable(err)) return 'This feature is not set up on your account yet. See the schema requirements below.';
    if (isMissingColumn(err)) return 'A configuration field is not available in your database yet. See the schema requirements below.';
    return err?.message || 'Something went wrong. Please try again.';
  };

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

  async function rpc(name, params = {}) {
    const token = currentSession()?.access_token;
    const headers = { apikey: anonKey, Accept: 'application/json', 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
        method: 'POST', headers, body: JSON.stringify(params),
      });
    } catch (_) {
      throw new Error('Could not reach GOKEYA. Check your connection and try again.');
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      throw new Error(payload?.message || payload?.hint || `Lookup failed (${response.status})`);
    }
    return payload;
  }

  async function ensure(key, loader, { force = false } = {}) {
    if (!force && Object.prototype.hasOwnProperty.call(state.cache, key)) return state.cache[key];
    if (state.pending[key]) return state.pending[key];
    state.pending[key] = loader()
      .then((data) => { state.cache[key] = data; delete state.errors[key]; return data; })
      .catch((err) => { state.errors[key] = normalizeError(err); state.cache[key] = null; throw err; })
      .finally(() => { delete state.pending[key]; });
    return state.pending[key];
  }

  const invalidate = (...keys) => {
    if (!keys.length) state.cache = Object.create(null);
    else keys.forEach((key) => { delete state.cache[key]; delete state.errors[key]; });
  };

  /* --------------------------- permissions ------------------------- */

  const ownedIds = () => state.merchants.map((m) => String(m.merchant_id)).filter((id) => UUID_RE.test(id));

  const canManage = (merchantId) => Boolean(state.isAdmin || (merchantId && ownedIds().includes(String(merchantId))));

  const listScope = () => {
    if (state.isAdmin && !state.merchantId) return '';
    if (state.isAdmin && state.merchantId) return `merchant_id=eq.${encodeURIComponent(state.merchantId)}`;
    const ids = ownedIds();
    if (!ids.length) return `merchant_id=eq.00000000-0000-0000-0000-000000000000`;
    return `merchant_id=${inList(ids)}`;
  };

  const writeScope = (merchantId) => {
    if (!canManage(merchantId)) throw new Error('You do not have permission to manage that store.');
    return state.isAdmin ? '' : `&merchant_id=eq.${encodeURIComponent(String(merchantId))}`;
  };

  /* ---------------------------- loaders ---------------------------- */

  async function loadCapabilities() {
    const caps = state.caps;
    try {
      await Promise.all(ADDITIVE_COLS.map(async (column) => {
        try {
          await rest(`merchant_coupons?select=${column}&limit=1`);
          caps.additive[column] = true;
        } catch (err) {
          caps.additive[column] = isMissingTable(err) ? false : !isMissingColumn(err);
        }
      }));
    } catch (_) { /* individually handled */ }

    try { await rest('promotion_events?select=event_id&limit=1'); caps.events = true; }
    catch (_) { caps.events = false; }

    try { await rest('coupon_redemptions?select=redemption_id&limit=1'); caps.redemptions = true; }
    catch (_) { caps.redemptions = false; }

    if (typeof ctx.isAdmin === 'boolean') {
      state.isAdmin = ctx.isAdmin === true;
    } else {
      try {
        const result = await rpc('is_staff', { required_role: 'admin' });
        state.isAdmin = result === true;
      } catch (_) { state.isAdmin = false; }
    }
  }

  async function loadMerchants() {
    if (state.isAdmin) {
      state.merchants = await rest('merchants?select=merchant_id,business_name,display_name,store_slug,verification_status&order=display_name.asc&limit=200').catch(() => []);
    } else if (uid) {
      state.merchants = await rest(`merchants?owner_user_id=eq.${encodeURIComponent(uid)}&select=merchant_id,business_name,display_name,store_slug,verification_status&order=display_name.asc&limit=200`).catch(() => []);
    }
    if (!state.merchants.length) state.merchantId = '';
    else if (!state.merchantId || !ownedIds().includes(state.merchantId)) state.merchantId = ownedIds()[0];
    return state.merchants;
  }

  const merchantName = (id) => {
    const merchant = state.merchants.find((m) => String(m.merchant_id) === String(id));
    return merchant?.display_name || merchant?.business_name || 'Store';
  };

  async function loadCoupons() {
    const cols = ['*'];
    ADDITIVE_COLS.forEach((column) => { if (state.caps.additive[column]) cols.push(column); });
    const scope = listScope();
    const query = `merchant_coupons?select=${cols.join(',')}${scope ? `&${scope}` : ''}&order=created_at.desc&limit=300`;
    const rows = await rest(query);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadRedemptions() {
    if (!state.caps.redemptions) return [];
    const coupons = state.cache.coupons || [];
    const couponScope = inList(coupons.map((c) => c.coupon_id));
    const query = `coupon_redemptions?select=*${couponScope ? `&coupon_id=${couponScope}` : ''}&order=created_at.desc&limit=300`;
    const rows = await rest(query).catch(() => []);
    const orderScope = inList((Array.isArray(rows) ? rows : []).map((r) => r.order_id));
    let orders = [];
    if (orderScope) {
      orders = await rest(`orders?order_id=${orderScope}&select=order_id,public_reference,status,total_kobo,created_at&limit=300`).catch(() => []);
    }
    const orderMap = new Map((Array.isArray(orders) ? orders : []).map((o) => [String(o.order_id), o]));
    const couponMap = new Map(coupons.map((c) => [String(c.coupon_id), c]));
    return (Array.isArray(rows) ? rows : []).map((row) => ({
      ...row,
      coupon_code: couponMap.get(String(row.coupon_id))?.code || '',
      order: orderMap.get(String(row.order_id)) || null,
    }));
  }

  async function loadEvents() {
    if (!state.caps.events) return [];
    let filter = '';
    if (state.isAdmin && !state.merchantId) filter = '';
    else {
      const ids = ownedIds();
      if (!ids.length) return [];
      filter = state.isAdmin && state.merchantId
        ? `merchant_id=eq.${encodeURIComponent(state.merchantId)}`
        : `or=(merchant_id.is.null,merchant_id=${inList(ids)})`;
    }
    return await rest(`promotion_events?select=*${filter ? `&${filter}` : ''}&order=sort_order.asc,starts_at.desc&limit=200`).catch(() => []);
  }

  async function loadCatalog() {
    const merchantId = state.merchantId || (ownedIds()[0] || '');
    if (!merchantId) return { products: [], categories: [] };
    const [products, categories] = await Promise.all([
      rest(`products?merchant_id=eq.${encodeURIComponent(merchantId)}&select=product_id,name&is_active=eq.true&order=name.asc&limit=300`).catch(() => []),
      rest(`categories?merchant_id=eq.${encodeURIComponent(merchantId)}&select=category_id,name&order=name.asc&limit=300`).catch(() => []),
    ]);
    return { products: Array.isArray(products) ? products : [], categories: Array.isArray(categories) ? categories : [] };
  }

  async function loadSectionData(section) {
    if (section === 'coupons') {
      await ensure('merchants', loadMerchants, { force: !state.merchants.length });
      return ensure('coupons', loadCoupons);
    }
    if (section === 'redemptions') {
      await ensure('merchants', loadMerchants, { force: !state.merchants.length });
      await ensure('coupons', loadCoupons);
      return ensure('redemptions', loadRedemptions);
    }
    if (section === 'events') {
      await ensure('merchants', loadMerchants, { force: !state.merchants.length });
      return ensure('events', loadEvents);
    }
    await ensure('merchants', loadMerchants, { force: !state.merchants.length });
    await ensure('coupons', loadCoupons).catch(() => null);
    await Promise.all([
      ensure('events', loadEvents).catch(() => null),
      ensure('redemptions', loadRedemptions).catch(() => null),
    ]);
    return true;
  }

  /* --------------------------- derived data ------------------------ */

  const couponStatus = (coupon) => {
    const now = Date.now();
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now) return { label: 'Expired', tone: 'muted' };
    if (!coupon.is_active) return { label: 'Paused', tone: 'warn' };
    if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) return { label: 'Scheduled', tone: 'info' };
    return { label: 'Active', tone: 'success' };
  };

  const discountLabel = (coupon) => {
    const value = Number(coupon.discount_value) || 0;
    if (coupon.discount_type === 'percentage') return `${(value / 100).toFixed(value % 100 === 0 ? 0 : 2)}% off`;
    return `${esc(money(value))} off`;
  };

  const metricCards = (coupons, redemptions) => {
    const active = coupons.filter((c) => couponStatus(c).label === 'Active').length;
    const scheduled = coupons.filter((c) => couponStatus(c).label === 'Scheduled').length;
    const inactive = coupons.length - active - scheduled;
    const totalDiscount = redemptions.reduce((sum, r) => sum + (Number(r.discount_applied_kobo) || 0), 0);
    const usageFromCoupons = coupons.reduce((sum, c) => sum + (Number(c.usage_count) || 0), 0);
    const redemptionCount = state.caps.redemptions ? redemptions.length : usageFromCoupons;
    const redemptionLabel = state.caps.redemptions ? 'Recorded redemptions' : 'Redemptions (usage count)';
    return [
      { label: 'Active coupons', value: String(active), note: `${coupons.length} total` },
      { label: 'Scheduled', value: String(scheduled), note: 'Start date in the future' },
      { label: 'Paused / expired', value: String(inactive), note: 'Not currently redeemable' },
      { label: redemptionLabel, value: String(redemptionCount), note: state.caps.redemptions ? 'From coupon_redemptions' : 'From coupon usage counters' },
      { label: 'Discount given', value: esc(money(totalDiscount)), note: state.caps.redemptions ? 'Sum of applied discounts' : 'Requires redemption read access' },
    ];
  };

  /* ----------------------------- markup ---------------------------- */

  const skeleton = (kind = 'cards') => {
    const count = kind === 'list' ? 5 : 3;
    return `<div class="prom-skeleton-wrap" role="status" aria-label="Loading">
      ${Array.from({ length: count }, () => (kind === 'list'
        ? '<div class="prom-skeleton prom-skeleton--row"><i></i><i></i><i></i></div>'
        : '<div class="prom-skeleton prom-skeleton--card"><i></i><i></i><i></i></div>')).join('')}
    </div>`;
  };

  const emptyState = (title, text, action = '') => `
    <div class="prom-empty">
      <span class="prom-empty-icon">${icon('ticket')}</span>
      <h3>${esc(title)}</h3><p>${esc(text)}</p>${action ? `<div class="prom-empty-action">${action}</div>` : ''}
    </div>`;

  const errorState = (message) => `
    <div class="prom-error" role="alert">
      <span class="prom-error-icon">!</span>
      <div><strong>We could not load this section</strong><p>${esc(message)}</p>
        <button type="button" class="prom-btn prom-btn--soft" data-action="refresh">${icon('refresh')} Try again</button></div>
    </div>`;

  const notice = (message, tone = 'info') => `<div class="prom-notice prom-notice--${TONES.has(tone) ? tone : 'info'}">${esc(message)}</div>`;

  const heading = (title, subtitle, actions = '') => `
    <div class="prom-section-head">
      <div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
      ${actions ? `<div class="prom-section-actions">${actions}</div>` : ''}
    </div>`;

  const baseBtn = (action, label, extra = '', tone = 'primary') => `<button type="button" class="prom-btn prom-btn--${tone}" data-action="${esc(action)}" ${extra}>${label}</button>`;

  function storeSelector() {
    if (!state.merchants.length) return '';
    return `<label class="prom-field prom-field--inline"><span>Store</span>
      <select data-action="change-store">
        ${state.isAdmin ? opt('', 'All stores', !state.merchantId) : ''}
        ${state.merchants.map((m) => opt(String(m.merchant_id), `${m.display_name || m.business_name || 'Store'}${m.verification_status ? ` · ${titleCase(m.verification_status)}` : ''}`, String(m.merchant_id) === String(state.merchantId))).join('')}
      </select></label>`;
  }

  function previewMarkup(events) {
    const now = Date.now();
    const visible = (Array.isArray(events) ? events : []).filter((e) => {
      if (!e.is_public) return false;
      const status = String(e.status || '').toLowerCase();
      if (status === 'cancelled' || status === 'completed') return false;
      const started = !e.starts_at || new Date(e.starts_at).getTime() <= now;
      const notEnded = !e.ends_at || new Date(e.ends_at).getTime() > now;
      return started && notEnded;
    });
    if (!visible.length) {
      return emptyState('No live promotion section', 'Active public event campaigns will appear here as a website landing preview.');
    }
    return `<div class="prom-preview-grid">${visible.map((event) => {
      const href = safeUrl(event.cta_href);
      const accent = HEX_RE.test(String(event.theme_accent || '')) ? event.theme_accent : '#6D28D9';
      return `<article class="prom-preview" style="--prom-accent:${esc(accent)}">
        <span class="prom-preview-tag">${esc(titleCase(event.campaign_type || 'campaign'))} · ${esc(titleCase(event.status || 'scheduled'))}</span>
        <h3>${esc(event.headline || event.name || 'Promotion')}</h3>
        ${event.subheadline ? `<p>${esc(event.subheadline)}</p>` : ''}
        ${event.description ? `<p class="prom-preview-desc">${esc(event.description)}</p>` : ''}
        ${href && event.cta_label ? `<a class="prom-btn prom-btn--ghost" href="${esc(href)}">${esc(event.cta_label)} →</a>` : ''}
        <small>${esc(event.starts_at ? formatDate(event.starts_at) : 'Starts immediately')}${event.ends_at ? ` → ${esc(formatDate(event.ends_at))}` : ''}</small>
      </article>`;
    }).join('')}</div>`;
  }

  /* --------------------------- section views ----------------------- */

  function renderOverview() {
    const coupons = state.cache.coupons || [];
    const redemptions = state.cache.redemptions || [];
    const events = state.cache.events || [];
    const cards = metricCards(coupons, redemptions);
    const topCoupons = [...coupons].sort((a, b) => (Number(b.usage_count) || 0) - (Number(a.usage_count) || 0)).slice(0, 5);
    return `
      ${storeSelector()}
      ${cards.map((card) => `<div class="prom-stat"><span>${esc(card.label)}</span><strong>${card.value}</strong><small>${esc(card.note)}</small></div>`).join('')}
      <section class="prom-panel">
        ${heading('Active promotion section', 'Live public event campaigns rendered as a website preview.')}
        ${previewMarkup(events)}
      </section>
      <section class="prom-panel">
        ${heading('Coupon performance', 'Ranked by recorded usage count. No estimates are shown.', baseBtn('goto-coupons', 'Manage coupons', '', 'soft'))}
        ${topCoupons.length ? `<div class="prom-table-wrap"><table class="prom-table">
          <thead><tr><th>Code</th><th>Name</th><th>Discount</th><th>Uses</th><th>Limit</th><th>Status</th></tr></thead>
          <tbody>${topCoupons.map((c) => `<tr>
            <td><code>${esc(c.code)}</code></td><td>${esc(c.name)}</td><td>${discountLabel(c)}</td>
            <td>${Number(c.usage_count) || 0}</td><td>${c.usage_limit ? esc(String(c.usage_limit)) : '∞'}</td>
            <td>${chip(couponStatus(c).label, couponStatus(c).tone)}</td>
          </tr>`).join('')}</tbody></table></div>`
          : emptyState('No coupons yet', 'Create a coupon to start tracking performance.')}
      </section>
      <section class="prom-panel">
        ${heading('Schema requirements', 'Features that need additive database changes are disabled or marked until applied.')}
        ${notice('All data above is read from Supabase. Missing tables or fields are reported rather than replaced with sample data.', 'info')}
        <details class="prom-schema"><summary>View required additive schema</summary><pre>${esc(SCHEMA_NOTE)}</pre></details>
      </section>`;
  }

  function renderCoupons() {
    const coupons = state.cache.coupons || [];
    const redemptions = state.cache.redemptions || [];
    const canCreate = state.merchants.length > 0 || state.isAdmin;
    return `
      ${storeSelector()}
      <section class="prom-panel">
        ${heading('Coupons', `${coupons.length} coupon${coupons.length === 1 ? '' : 's'} in scope`,
          canCreate ? baseBtn('new-coupon', `${icon('plus')} New coupon`) : '')}
        ${!state.caps.additive.campaign || !state.caps.additive.new_customer_only || !state.caps.additive.delivery_discount
          ? notice('Campaign, new-customer and delivery fields require the additive coupon columns documented in Overview. Those controls are disabled in the editor until applied.', 'warn') : ''}
        ${coupons.length ? `<div class="prom-table-wrap"><table class="prom-table">
          <thead><tr><th>Code</th><th>Name / store</th><th>Type</th><th>Value</th><th>Usage</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${coupons.map((c) => {
            const status = couponStatus(c);
            const uses = state.caps.redemptions
              ? redemptions.filter((r) => String(r.coupon_id) === String(c.coupon_id)).length
              : (Number(c.usage_count) || 0);
            const typeLabel = c.discount_type === 'percentage' ? 'Percentage' : 'Fixed';
            const scopeLabel = c.applies_to === 'product' ? 'Products' : c.applies_to === 'category' ? 'Categories' : 'Store / order';
            return `<tr>
              <td><code>${esc(c.code)}</code></td>
              <td><strong>${esc(c.name)}</strong><small>${esc(merchantName(c.merchant_id))} · ${esc(scopeLabel)}</small></td>
              <td>${esc(typeLabel)}${c.delivery_discount ? ` · ${esc('Delivery')}` : ''}${c.new_customer_only ? ` · ${esc('New customers')}` : ''}</td>
              <td>${discountLabel(c)}<small>Min ${esc(money(c.min_purchase_kobo))}${c.max_discount_kobo ? ` · Cap ${esc(money(c.max_discount_kobo))}` : ''}</small></td>
              <td>${uses} / ${c.usage_limit ? esc(String(c.usage_limit)) : '∞'}<small>${c.per_customer_limit ? `max ${esc(String(c.per_customer_limit))}/customer` : ''}</small></td>
              <td>${chip(status.label, status.tone)}</td>
              <td class="prom-row-actions">
                ${baseBtn(`edit-coupon:${esc(c.coupon_id)}`, icon('edit'), 'aria-label="Edit coupon" title="Edit coupon"', 'ghost')}
                ${baseBtn(`toggle-coupon:${esc(c.coupon_id)}`, icon(c.is_active ? 'pause' : 'play'), `aria-label="${c.is_active ? 'Pause' : 'Activate'} coupon" title="${c.is_active ? 'Pause' : 'Activate'}"`, 'ghost')}
              </td>
            </tr>`;
          }).join('')}</tbody></table></div>`
          : emptyState('No coupons found', 'Create a coupon or switch stores to see coupons for another store.',
            canCreate ? baseBtn('new-coupon', `${icon('plus')} New coupon`) : '')}
      </section>`;
  }

  function renderRedemptions() {
    const rows = state.cache.redemptions || [];
    if (!state.caps.redemptions) {
      return `<section class="prom-panel">
        ${heading('Redemptions')}
        ${notice('Redemption history is not readable with the current database policies. Add the merchant/staff SELECT policy documented in Overview, then refresh.', 'warn')}
      </section>`;
    }
    return `<section class="prom-panel">
      ${heading('Redemptions', `${rows.length} redemption record${rows.length === 1 ? '' : 's'} (most recent first)`)}
      ${rows.length ? `<div class="prom-table-wrap"><table class="prom-table">
        <thead><tr><th>Coupon</th><th>Order</th><th>Order status</th><th>Discount</th><th>Customer</th><th>Date</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td><code>${esc(r.coupon_code || '—')}</code></td>
          <td>${esc(r.order?.public_reference || String(r.order_id || '').slice(0, 8))}</td>
          <td>${r.order ? chip(titleCase(r.order.status || 'unknown'), 'info') : '—'}</td>
          <td>${esc(money(r.discount_applied_kobo))}</td>
          <td>${esc(r.customer_email || r.customer_phone || (r.customer_user_id ? String(r.customer_user_id).slice(0, 8) : 'Guest'))}</td>
          <td>${esc(formatDate(r.created_at, true))}</td>
        </tr>`).join('')}</tbody></table></div>`
        : emptyState('No redemptions yet', 'Coupon redemptions recorded at checkout will appear here.')}
    </section>`;
  }

  function renderEvents() {
    const events = state.cache.events || [];
    const canCreate = state.merchants.length > 0 || state.isAdmin;
    return `
      ${storeSelector()}
      ${!state.caps.events ? notice('The promotion_events table is not available. Event campaigns need the additive schema documented in Overview.', 'warn') : ''}
      <section class="prom-panel">
        ${heading('Scheduled campaigns', `${events.length} campaign${events.length === 1 ? '' : 's'}`,
          canCreate && state.caps.events ? baseBtn('new-event', `${icon('plus')} New event`) : '')}
        ${events.length ? `<div class="prom-event-list">${events.map((event) => {
          const accent = HEX_RE.test(String(event.theme_accent || '')) ? event.theme_accent : '#6D28D9';
          const status = String(event.status || 'scheduled');
          const tone = status === 'active' ? 'success' : status === 'paused' ? 'warn' : status === 'cancelled' ? 'danger' : 'muted';
          return `<article class="prom-event" style="--prom-accent:${esc(accent)}">
            <div class="prom-event-main">
              <div class="prom-event-top"><span class="prom-event-type">${esc(titleCase(event.campaign_type || 'campaign'))}</span>${chip(titleCase(status), tone)}</div>
              <h3>${esc(event.headline || event.name)}</h3>
              ${event.subheadline ? `<p>${esc(event.subheadline)}</p>` : ''}
              <small>${esc(merchantName(event.merchant_id))}${event.merchant_id ? '' : ' · Platform-wide'} · ${esc(event.starts_at ? formatDate(event.starts_at) : 'Immediate')}${event.ends_at ? ` → ${esc(formatDate(event.ends_at))}` : ''}</small>
            </div>
            <div class="prom-event-side">
              ${event.is_public ? chip('Public', 'info') : chip('Private', 'muted')}
              ${baseBtn(`edit-event:${esc(event.event_id)}`, icon('edit'), 'aria-label="Edit event" title="Edit event"', 'ghost')}
            </div>
          </article>`;
        }).join('')}</div>`
          : emptyState(state.caps.events ? 'No event campaigns yet' : 'Event campaigns unavailable',
            state.caps.events ? 'Schedule a launch, seasonal or limited-time campaign with a website preview.' : 'Apply the promotion_events migration to enable this section.')}
      </section>
      <section class="prom-panel">
        ${heading('Website promotion section', 'Live preview of public campaigns currently in their active window.')}
        ${previewMarkup(events)}
      </section>`;
  }

  /* ---------------------------- rendering -------------------------- */

  function shell() {
    container.innerHTML = `<div class="prom-app">
      <aside class="prom-sidebar">
        <div class="prom-brand"><span class="prom-brand-mark">G</span><span class="prom-brand-text"><strong>Promotions</strong><small>GOKEYA</small></span></div>
        <p class="prom-side-label">Menu</p>
        <nav class="prom-nav" aria-label="Promotions sections">
          ${SECTIONS.map((s) => `<button type="button" class="prom-nav-item" data-action="section" data-id="${s.id}">${icon(s.icon)}<span>${esc(s.label)}</span></button>`).join('')}
        </nav>
        <div class="prom-side-foot">${state.isAdmin ? chip('Admin', 'success') : chip('Merchant', 'info')}
          <small>Server validates all discounts at checkout.</small></div>
      </aside>
      <main class="prom-main"><div class="prom-topbar">
        <div><span class="prom-eyebrow">MARKETING</span><h1>${esc(SECTIONS.find((s) => s.id === state.section)?.label || 'Promotions')}</h1></div>
        <button type="button" class="prom-btn prom-btn--ghost" data-action="refresh">${icon('refresh')} Refresh</button>
      </div><div class="prom-content" id="prom-content"></div></main>
    </div>`;
    syncNav();
  }

  function syncNav() {
    container.querySelectorAll('.prom-nav-item').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.id === state.section);
    });
    const title = SECTIONS.find((s) => s.id === state.section)?.label || 'Promotions';
    const headingEl = container.querySelector('.prom-topbar h1');
    if (headingEl) headingEl.textContent = title;
  }

  async function renderActiveSection({ force = false } = {}) {
    const content = container.querySelector('#prom-content');
    if (!content || state.destroyed) return;
    content.innerHTML = skeleton(state.section === 'redemptions' ? 'list' : 'cards');
    try {
      await loadSectionData(state.section);
    } catch (_) {
      // Error detail is kept per key; renderError handles it below.
    }
    if (state.destroyed) return;
    if (state.section !== 'overview' && state.errors[state.section] && !state.cache[state.section]) {
      content.innerHTML = errorState(state.errors[state.section]);
      return;
    }
    let html;
    if (state.section === 'overview') html = renderOverview();
    else if (state.section === 'coupons') html = renderCoupons();
    else if (state.section === 'redemptions') html = renderRedemptions();
    else html = renderEvents();
    if (state.section === 'overview') {
      const warnings = Object.values(state.errors).filter(Boolean);
      if (warnings.length) html = warnings.map((message) => notice(message, 'warn')).join('') + html;
    }
    content.innerHTML = html;
    syncNav();
  }

  /* ------------------------------ modal ---------------------------- */

  function closeModal() {
    if (state.modal && state.modal.parentNode) state.modal.parentNode.removeChild(state.modal);
    state.modal = null;
  }

  function openModal(title, bodyHtml, footerHtml = '') {
    closeModal();
    const overlay = document.createElement('div');
    overlay.className = 'prom-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.innerHTML = `<div class="prom-modal-card">
      <div class="prom-modal-head"><h2>${esc(title)}</h2>
        <button type="button" class="prom-icon-btn" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button></div>
      <div class="prom-modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="prom-modal-foot">${footerHtml}</div>` : ''}
    </div>`;
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeModal(); }, { signal });
    document.body.appendChild(overlay);
    state.modal = overlay;
    const first = overlay.querySelector('input, select, textarea, button');
    if (first && typeof first.focus === 'function') first.focus();
    return overlay;
  }

  /* -------------------------- coupon editor ------------------------ */

  function couponEditorMarkup(coupon) {
    const edit = Boolean(coupon);
    const c = coupon || {};
    const kind = edit ? (c.delivery_discount ? 'delivery' : c.new_customer_only ? 'first_order' : c.campaign ? 'event' : c.applies_to === 'product' ? 'product' : c.applies_to === 'category' ? 'category' : c.discount_type === 'fixed' ? 'fixed' : 'percentage') : 'percentage';
    const method = c.discount_type || (COUPON_KINDS.find((k) => k.id === kind)?.method || 'percentage');
    const applies = c.applies_to || (COUPON_KINDS.find((k) => k.id === kind)?.applies || 'store');
    const catalog = state.cache.catalog || { products: [], categories: [] };
    const selectedProducts = new Set(Array.isArray(c.product_ids) ? c.product_ids.map(String) : []);
    const selectedCategories = new Set(Array.isArray(c.category_ids) ? c.category_ids.map(String) : []);
    const caps = state.caps.additive;
    const merchantOptions = state.isAdmin
      ? state.merchants.map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(c.merchant_id || state.merchantId) === String(m.merchant_id))).join('')
      : state.merchants.filter((m) => canManage(m.merchant_id)).map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(c.merchant_id || state.merchantId) === String(m.merchant_id))).join('');

    return `<form id="prom-coupon-form" class="prom-form" novalidate>
      <div class="prom-form-grid">
        <label class="prom-field"><span>Store <em>*</em></span><select name="merchant_id" ${edit ? 'disabled' : ''}>${merchantOptions}</select></label>
        <label class="prom-field"><span>Coupon type <em>*</em></span><select name="kind">${COUPON_KINDS.map((k) => opt(k.id, k.label, k.id === kind)).join('')}</select></label>
        <label class="prom-field"><span>Coupon name <em>*</em></span><input name="name" maxlength="120" value="${esc(c.name || '')}" placeholder="e.g. Welcome offer"></label>
        <label class="prom-field"><span>Code <em>*</em></span><input name="code" maxlength="40" value="${esc(c.code || '')}" placeholder="SAVE10" autocapitalize="characters"></label>
        <label class="prom-field prom-field--wide"><span>Description</span><textarea name="description" rows="2" maxlength="500" placeholder="Shown to customers where the coupon is accepted">${esc(c.description || '')}</textarea></label>
        <label class="prom-field"><span>Discount method <em>*</em></span><select name="discount_type">${DISCOUNT_METHODS.map((m) => opt(m, m === 'percentage' ? 'Percentage' : 'Fixed amount', m === method)).join('')}</select></label>
        <label class="prom-field"><span>Value <em>*</em></span><input name="value" inputmode="decimal" value="${method === 'percentage' ? (Number(c.discount_value) || 0) / 100 : koboToInput(c.discount_value)}" placeholder="10 for 10%, or amount in Naira"></label>
        <label class="prom-field"><span>Applies to <em>*</em></span><select name="applies_to">${APPLIES_TO.map((a) => opt(a, a === 'store' ? 'Store / whole order' : a === 'product' ? 'Selected products' : 'Selected categories', a === applies)).join('')}</select></label>
        <label class="prom-field"><span>Maximum discount (₦)</span><input name="max_discount" inputmode="decimal" value="${c.max_discount_kobo ? koboToInput(c.max_discount_kobo) : ''}" placeholder="Optional cap"></label>
        <label class="prom-field"><span>Minimum order (₦)</span><input name="min_purchase" inputmode="decimal" value="${koboToInput(c.min_purchase_kobo || 0)}" placeholder="0"></label>
        <label class="prom-field"><span>Starts at</span><input type="datetime-local" name="starts_at" value="${esc(toLocalInput(c.starts_at))}"></label>
        <label class="prom-field"><span>Expires at</span><input type="datetime-local" name="expires_at" value="${esc(toLocalInput(c.expires_at))}"></label>
        <label class="prom-field"><span>Total usage limit</span><input name="usage_limit" inputmode="numeric" value="${esc(c.usage_limit ?? '')}" placeholder="Blank = unlimited"></label>
        <label class="prom-field"><span>Per-customer limit <em>*</em></span><input name="per_customer_limit" inputmode="numeric" value="${esc(c.per_customer_limit ?? 1)}"></label>
        <label class="prom-field"><span>Campaign tag</span><input name="campaign" maxlength="120" value="${esc(c.campaign || '')}" placeholder="${caps.campaign ? 'e.g. Black Friday 2026' : 'Requires additive column'}" ${caps.campaign ? '' : 'disabled'}></label>
        <label class="prom-field"><span>Funding source</span><select name="funding_source" ${caps.funding_source ? '' : 'disabled'}>${FUNDING_SOURCES.map((f) => opt(f, titleCase(f), (c.funding_source || 'merchant') === f)).join('')}</select></label>
        <label class="prom-field"><span>Budget limit (₦)</span><input name="budget_limit" inputmode="decimal" value="${c.budget_limit_kobo ? koboToInput(c.budget_limit_kobo) : ''}" placeholder="Optional cap" ${caps.budget_limit_kobo ? '' : 'disabled'}></label>
        <label class="prom-field"><span>Linked event</span><select name="event_id" ${caps.event_id && state.caps.events ? '' : 'disabled'}>
          <option value="">None</option>
          ${(state.cache.events || []).map((e) => opt(String(e.event_id), e.name, String(c.event_id || '') === String(e.event_id))).join('')}
        </select></label>
      </div>
      <fieldset class="prom-fieldset"><legend>Eligibility & options</legend>
        <label class="prom-check"><input type="checkbox" name="new_customer_only" ${c.new_customer_only ? 'checked' : ''} ${caps.new_customer_only ? '' : 'disabled'}> First order / new customers only</label>
        <label class="prom-check"><input type="checkbox" name="delivery_discount" ${c.delivery_discount ? 'checked' : ''} ${caps.delivery_discount ? '' : 'disabled'}> Delivery discount</label>
        <label class="prom-check"><input type="checkbox" name="combinable" ${c.combinable ? 'checked' : ''} ${caps.combinable ? '' : 'disabled'}> Combinable with other promotions</label>
        <label class="prom-check"><input type="checkbox" name="is_active" ${c.is_active !== false ? 'checked' : ''}> Active (uncheck to pause)</label>
      </fieldset>
      <fieldset class="prom-fieldset" data-scope="product" ${applies === 'product' ? '' : 'hidden'}><legend>Eligible products</legend>
        ${catalog.products.length ? `<div class="prom-check-list">${catalog.products.map((p) => `<label class="prom-check"><input type="checkbox" name="product_ids" value="${esc(p.product_id)}" ${selectedProducts.has(String(p.product_id)) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div>` : '<p class="prom-hint">No active products found for this store.</p>'}
      </fieldset>
      <fieldset class="prom-fieldset" data-scope="category" ${applies === 'category' ? '' : 'hidden'}><legend>Eligible categories</legend>
        ${catalog.categories.length ? `<div class="prom-check-list">${catalog.categories.map((cat) => `<label class="prom-check"><input type="checkbox" name="category_ids" value="${esc(cat.category_id)}" ${selectedCategories.has(String(cat.category_id)) ? 'checked' : ''}> ${esc(cat.name)}</label>`).join('')}</div>` : '<p class="prom-hint">No categories found for this store.</p>'}
      </fieldset>
      <p class="prom-form-error" id="prom-coupon-error" role="alert" hidden></p>
    </form>`;
  }

  function openCouponEditor(coupon) {
    if (!state.merchants.length && !state.isAdmin) {
      toast('Add or select a store before creating a coupon.', 'warn');
      return;
    }
    const catalogPromise = ensure('catalog', loadCatalog, { force: true }).catch(() => ({ products: [], categories: [] }));
    catalogPromise.then((catalog) => {
      state.cache.catalog = catalog;
      if (state.destroyed) return;
      const overlay = openModal(coupon ? `Edit coupon · ${coupon.code}` : 'New coupon',
        couponEditorMarkup(coupon),
        `<button type="button" class="prom-btn prom-btn--soft" data-action="close-modal">Cancel</button>
         <button type="submit" form="prom-coupon-form" class="prom-btn prom-btn--primary">${coupon ? 'Save changes' : 'Create coupon'}</button>`);
      const form = overlay.querySelector('#prom-coupon-form');
      const errorEl = overlay.querySelector('#prom-coupon-error');
      const kindSelect = form.querySelector('[name="kind"]');
      const methodSelect = form.querySelector('[name="discount_type"]');
      const appliesSelect = form.querySelector('[name="applies_to"]');
      kindSelect.addEventListener('change', () => {
        const kind = COUPON_KINDS.find((k) => k.id === kindSelect.value);
        if (!kind) return;
        methodSelect.value = kind.method;
        appliesSelect.value = kind.applies;
        syncScope();
      }, { signal });
      appliesSelect.addEventListener('change', syncScope, { signal });
      function syncScope() {
        form.querySelectorAll('[data-scope]').forEach((fieldset) => {
          fieldset.hidden = fieldset.dataset.scope !== appliesSelect.value;
        });
      }
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        errorEl.hidden = true;
        const parsed = parseCouponForm(form, coupon);
        if (parsed.error) { errorEl.textContent = parsed.error; errorEl.hidden = false; return; }
        const submit = async () => {
          const btn = overlay.querySelector('[type="submit"]');
          if (btn) btn.disabled = true;
          try {
            await saveCoupon(parsed.payload, coupon);
            closeModal();
            invalidate('coupons', 'redemptions', 'catalog');
            await renderActiveSection({ force: true });
            toast(coupon ? 'Coupon updated.' : 'Coupon created.', 'success');
          } catch (err) {
            errorEl.textContent = normalizeError(err);
            errorEl.hidden = false;
            if (btn) btn.disabled = false;
          }
        };
        submit();
      }, { signal });
    });
  }

  function parseCouponForm(form, coupon) {
    const value = (name) => {
      const el = form.elements[name];
      return el ? String(el.value ?? '').trim() : '';
    };
    const checked = (name) => Boolean(form.elements[name]?.checked);
    const caps = state.caps.additive;
    const merchantId = coupon ? String(coupon.merchant_id) : value('merchant_id');
    if (!UUID_RE.test(merchantId)) return { error: 'Select a store for this coupon.' };
    if (!canManage(merchantId)) return { error: 'You cannot manage coupons for that store.' };

    const name = value('name');
    if (name.length < 2 || name.length > 120) return { error: 'Enter a coupon name between 2 and 120 characters.' };
    const code = value('code').toUpperCase().replace(/\s+/g, '-');
    if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(code)) return { error: 'Code must be 2–40 uppercase letters, numbers, hyphens or underscores.' };

    const method = value('discount_type');
    if (!DISCOUNT_METHODS.includes(method)) return { error: 'Choose a valid discount method.' };
    const rawValue = Number(value('value'));
    if (!Number.isFinite(rawValue) || rawValue <= 0) return { error: 'Enter a discount value greater than zero.' };
    let discountValue;
    if (method === 'percentage') {
      if (rawValue > 100) return { error: 'Percentage cannot exceed 100%.' };
      discountValue = Math.round(rawValue * 100); // basis points, matches validate_coupon()
    } else {
      discountValue = inputToKobo(String(rawValue));
      if (!discountValue || discountValue <= 0) return { error: 'Enter a valid fixed amount.' };
    }

    const applies = value('applies_to');
    if (!APPLIES_TO.includes(applies)) return { error: 'Choose what this coupon applies to.' };
    const minPurchase = inputToKobo(value('min_purchase') || '0');
    if (minPurchase === null) return { error: 'Minimum order must be a valid amount.' };
    const maxDiscountRaw = value('max_discount');
    const maxDiscount = maxDiscountRaw ? inputToKobo(maxDiscountRaw) : null;
    if (maxDiscount !== null && (!maxDiscount || maxDiscount <= 0)) return { error: 'Maximum discount must be greater than zero.' };
    if (maxDiscount !== null && minPurchase > 0 && maxDiscount > minPurchase) {
      // Not an error — cap can exceed the minimum order; intentionally allowed.
    }

    const startsAt = value('starts_at');
    const expiresAt = value('expires_at');
    const startsDate = startsAt ? new Date(startsAt) : null;
    const expiresDate = expiresAt ? new Date(expiresAt) : null;
    if (startsDate && Number.isNaN(startsDate.getTime())) return { error: 'Start date is invalid.' };
    if (expiresDate && Number.isNaN(expiresDate.getTime())) return { error: 'End date is invalid.' };
    if (startsDate && expiresDate && expiresDate <= startsDate) return { error: 'End date must be after the start date.' };

    const usageLimitRaw = value('usage_limit');
    const usageLimit = usageLimitRaw ? Number(usageLimitRaw) : null;
    if (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1)) return { error: 'Total usage limit must be a whole number of at least 1.' };
    const perCustomer = Number(value('per_customer_limit'));
    if (!Number.isInteger(perCustomer) || perCustomer < 1) return { error: 'Per-customer limit must be at least 1.' };

    const productIds = Array.from(form.querySelectorAll('input[name="product_ids"]:checked')).map((el) => el.value).filter((v) => UUID_RE.test(v));
    const categoryIds = Array.from(form.querySelectorAll('input[name="category_ids"]:checked')).map((el) => el.value).filter((v) => UUID_RE.test(v));
    if (applies === 'product' && !productIds.length) return { error: 'Select at least one eligible product.' };
    if (applies === 'category' && !categoryIds.length) return { error: 'Select at least one eligible category.' };

    const payload = {
      merchant_id: merchantId,
      code,
      name,
      description: value('description') || null,
      discount_type: method,
      discount_value: discountValue,
      min_purchase_kobo: minPurchase,
      max_discount_kobo: maxDiscount,
      usage_limit: usageLimit,
      per_customer_limit: perCustomer,
      applies_to: applies,
      product_ids: applies === 'product' ? productIds : [],
      category_ids: applies === 'category' ? categoryIds : [],
      starts_at: startsDate ? startsDate.toISOString() : (coupon?.starts_at ? coupon.starts_at : new Date().toISOString()),
      expires_at: expiresDate ? expiresDate.toISOString() : null,
      is_active: checked('is_active'),
      updated_at: new Date().toISOString(),
    };
    if (!coupon) payload.created_by = uid;

    if (caps.campaign && value('campaign')) payload.campaign = value('campaign');
    if (caps.funding_source) payload.funding_source = value('funding_source') || 'merchant';
    if (caps.budget_limit_kobo) {
      const budgetRaw = value('budget_limit');
      const budget = budgetRaw ? inputToKobo(budgetRaw) : null;
      if (budgetRaw && (!budget || budget <= 0)) return { error: 'Budget limit must be greater than zero.' };
      payload.budget_limit_kobo = budget;
    }
    if (caps.combinable) payload.combinable = checked('combinable');
    if (caps.new_customer_only) payload.new_customer_only = checked('new_customer_only');
    if (caps.delivery_discount) payload.delivery_discount = checked('delivery_discount');
    if (caps.event_id && state.caps.events && UUID_RE.test(value('event_id'))) payload.event_id = value('event_id');
    return { payload };
  }

  async function saveCoupon(payload, coupon) {
    const scope = writeScope(payload.merchant_id);
    if (coupon) {
      await rest(`merchant_coupons?coupon_id=eq.${encodeURIComponent(coupon.coupon_id)}${scope}`, {
        method: 'PATCH', body: payload, prefer: 'return=representation',
      });
    } else {
      await rest('merchant_coupons', { method: 'POST', body: payload, prefer: 'return=representation' });
    }
  }

  async function toggleCoupon(id) {
    const coupon = (state.cache.coupons || []).find((c) => String(c.coupon_id) === String(id));
    if (!coupon) return;
    const scope = writeScope(coupon.merchant_id);
    try {
      await rest(`merchant_coupons?coupon_id=eq.${encodeURIComponent(id)}${scope}`, {
        method: 'PATCH',
        body: { is_active: !coupon.is_active, updated_at: new Date().toISOString() },
        prefer: 'return=representation',
      });
      invalidate('coupons');
      await renderActiveSection({ force: true });
      toast(coupon.is_active ? 'Coupon paused.' : 'Coupon activated.', 'success');
    } catch (err) { toast(normalizeError(err), 'danger'); }
  }

  /* --------------------------- event editor ------------------------ */

  function eventEditorMarkup(event) {
    const e = event || {};
    const merchantOptions = state.isAdmin
      ? `<option value="">Platform-wide</option>${state.merchants.map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(e.merchant_id || '') === String(m.merchant_id))).join('')}`
      : state.merchants.filter((m) => canManage(m.merchant_id)).map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(e.merchant_id || state.merchantId) === String(m.merchant_id))).join('');
    return `<form id="prom-event-form" class="prom-form" novalidate>
      <div class="prom-form-grid">
        <label class="prom-field"><span>Store</span><select name="merchant_id" ${state.isAdmin ? '' : 'disabled'}>${merchantOptions}</select></label>
        <label class="prom-field"><span>Campaign type <em>*</em></span><select name="campaign_type">${CAMPAIGN_TYPES.map((t) => opt(t.id, t.label, (e.campaign_type || 'launch') === t.id)).join('')}</select></label>
        <label class="prom-field"><span>Internal name <em>*</em></span><input name="name" maxlength="120" value="${esc(e.name || '')}" placeholder="e.g. Christmas sale 2026"></label>
        <label class="prom-field"><span>Slug <em>*</em></span><input name="slug" maxlength="120" value="${esc(e.slug || '')}" placeholder="christmas-sale-2026"></label>
        <label class="prom-field prom-field--wide"><span>Description</span><textarea name="description" rows="2" maxlength="500">${esc(e.description || '')}</textarea></label>
        <label class="prom-field prom-field--wide"><span>Landing headline</span><input name="headline" maxlength="160" value="${esc(e.headline || '')}" placeholder="Big savings, just for the holidays"></label>
        <label class="prom-field prom-field--wide"><span>Landing subheading</span><input name="subheadline" maxlength="240" value="${esc(e.subheadline || '')}"></label>
        <label class="prom-field"><span>Button label</span><input name="cta_label" maxlength="60" value="${esc(e.cta_label || '')}" placeholder="Shop the sale"></label>
        <label class="prom-field"><span>Button link</span><input name="cta_href" maxlength="400" value="${esc(e.cta_href || '')}" placeholder="/search?event=christmas"></label>
        <label class="prom-field"><span>Theme accent</span><input name="theme_accent" value="${esc(e.theme_accent || '#6D28D9')}" placeholder="#6D28D9"></label>
        <label class="prom-field"><span>Starts at</span><input type="datetime-local" name="starts_at" value="${esc(toLocalInput(e.starts_at))}"></label>
        <label class="prom-field"><span>Ends at</span><input type="datetime-local" name="ends_at" value="${esc(toLocalInput(e.ends_at))}"></label>
        <label class="prom-field"><span>Status</span><select name="status">${EVENT_STATUSES.map((s) => opt(s, titleCase(s), (e.status || 'scheduled') === s)).join('')}</select></label>
        <label class="prom-field"><span>Sort order</span><input name="sort_order" inputmode="numeric" value="${esc(e.sort_order ?? 0)}"></label>
      </div>
      <fieldset class="prom-fieldset"><legend>Visibility</legend>
        <label class="prom-check"><input type="checkbox" name="is_public" ${e.is_public ? 'checked' : ''}> Show in the website promotion section</label>
      </fieldset>
      <p class="prom-form-error" id="prom-event-error" role="alert" hidden></p>
    </form>`;
  }

  function openEventEditor(event) {
    if (!state.merchants.length && !state.isAdmin) {
      toast('Select a store before creating an event.', 'warn');
      return;
    }
    const overlay = openModal(event ? `Edit event · ${event.name}` : 'New event campaign',
      eventEditorMarkup(event),
      `<button type="button" class="prom-btn prom-btn--soft" data-action="close-modal">Cancel</button>
       <button type="submit" form="prom-event-form" class="prom-btn prom-btn--primary">${event ? 'Save changes' : 'Create event'}</button>`);
    const form = overlay.querySelector('#prom-event-form');
    const errorEl = overlay.querySelector('#prom-event-error');
    form.addEventListener('submit', (eventObj) => {
      eventObj.preventDefault();
      errorEl.hidden = true;
      const value = (name) => String(form.elements[name]?.value ?? '').trim();
      const name = value('name');
      const slug = value('slug').toLowerCase();
      if (name.length < 2 || name.length > 120) { errorEl.textContent = 'Enter a name between 2 and 120 characters.'; errorEl.hidden = false; return; }
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) { errorEl.textContent = 'Slug may only contain lowercase letters, numbers and single hyphens.'; errorEl.hidden = false; return; }
      const href = value('cta_href');
      if (href) {
        try {
          const url = new URL(href, window.location.origin);
          if (!['https:', 'http:'].includes(url.protocol)) throw new Error('bad protocol');
        } catch (_) { errorEl.textContent = 'Button link must be a valid http(s) or site-relative link.'; errorEl.hidden = false; return; }
      }
      const accent = value('theme_accent');
      if (!HEX_RE.test(accent)) { errorEl.textContent = 'Theme accent must be a 6-digit hex colour such as #6D28D9.'; errorEl.hidden = false; return; }
      const startsAt = value('starts_at');
      const endsAt = value('ends_at');
      const start = startsAt ? new Date(startsAt) : null;
      const end = endsAt ? new Date(endsAt) : null;
      if (start && Number.isNaN(start.getTime())) { errorEl.textContent = 'Start date is invalid.'; errorEl.hidden = false; return; }
      if (end && Number.isNaN(end.getTime())) { errorEl.textContent = 'End date is invalid.'; errorEl.hidden = false; return; }
      if (start && end && end <= start) { errorEl.textContent = 'End date must be after the start date.'; errorEl.hidden = false; return; }
      const merchantId = state.isAdmin ? (value('merchant_id') || null) : (event?.merchant_id || state.merchantId);
      if (merchantId && !canManage(merchantId)) { errorEl.textContent = 'You cannot manage events for that store.'; errorEl.hidden = false; return; }
      const sortOrder = Number(value('sort_order'));
      if (!Number.isInteger(sortOrder) || sortOrder < 0) { errorEl.textContent = 'Sort order must be a whole number of at least 0.'; errorEl.hidden = false; return; }

      const payload = {
        merchant_id: merchantId,
        name, slug,
        campaign_type: value('campaign_type'),
        description: value('description') || null,
        headline: value('headline') || null,
        subheadline: value('subheadline') || null,
        cta_label: value('cta_label') || null,
        cta_href: href || null,
        theme_accent: accent,
        starts_at: start ? start.toISOString() : new Date().toISOString(),
        ends_at: end ? end.toISOString() : null,
        status: value('status'),
        is_public: Boolean(form.elements.is_public?.checked),
        sort_order: sortOrder,
        updated_at: new Date().toISOString(),
      };
      if (!event) payload.created_by = uid;
      const submit = async () => {
        const btn = overlay.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          if (event) {
            await rest(`promotion_events?event_id=eq.${encodeURIComponent(event.event_id)}${state.isAdmin ? '' : `&merchant_id=eq.${encodeURIComponent(String(event.merchant_id))}`}`, {
              method: 'PATCH', body: payload, prefer: 'return=representation',
            });
          } else {
            await rest('promotion_events', { method: 'POST', body: payload, prefer: 'return=representation' });
          }
          closeModal();
          invalidate('events');
          await renderActiveSection({ force: true });
          toast(event ? 'Event updated.' : 'Event created.', 'success');
        } catch (err) {
          errorEl.textContent = normalizeError(err);
          errorEl.hidden = false;
          if (btn) btn.disabled = false;
        }
      };
      submit();
    }, { signal });
  }

  /* -------------------------- event delegation --------------------- */

  function onClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target || !container.contains(target)) return;
    const action = target.dataset.action;
    if (action === 'section') {
      state.section = target.dataset.id || 'overview';
      syncNav();
      renderActiveSection();
    } else if (action === 'refresh') {
      invalidate();
      renderActiveSection();
    } else if (action === 'goto-coupons') {
      state.section = 'coupons';
      syncNav();
      renderActiveSection();
    } else if (action === 'new-coupon') {
      openCouponEditor(null);
    } else if (action.startsWith('edit-coupon:')) {
      const coupon = (state.cache.coupons || []).find((c) => String(c.coupon_id) === action.slice('edit-coupon:'.length));
      if (coupon) openCouponEditor(coupon);
    } else if (action.startsWith('toggle-coupon:')) {
      toggleCoupon(action.slice('toggle-coupon:'.length));
    } else if (action === 'new-event') {
      openEventEditor(null);
    } else if (action.startsWith('edit-event:')) {
      const found = (state.cache.events || []).find((e) => String(e.event_id) === action.slice('edit-event:'.length));
      if (found) openEventEditor(found);
    } else if (action === 'close-modal') {
      closeModal();
    }
  }

  function onChange(event) {
    const target = event.target;
    if (target?.matches?.('[data-action="change-store"]')) {
      state.merchantId = target.value;
      invalidate('coupons', 'redemptions', 'events', 'catalog');
      renderActiveSection();
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.modal) closeModal();
  }

  container.addEventListener('click', onClick, { signal });
  container.addEventListener('change', onChange, { signal });
  document.addEventListener('keydown', onKeydown, { signal });

  /* ------------------------------ controller ----------------------- */

  async function init() {
    shell();
    try {
      await loadCapabilities();
      await loadMerchants();
    } catch (_) { /* sections report their own errors */ }
    if (state.destroyed) return;
    await renderActiveSection();
  }

  function destroy() {
    if (state.destroyed) return;
    state.destroyed = true;
    state.aborter.abort();
    state.timers.forEach((timer) => clearTimeout(timer));
    closeModal();
    container.innerHTML = '';
  }

  async function refresh() {
    if (state.destroyed) return;
    invalidate();
    await renderActiveSection();
  }

  init();
  return { destroy, refresh };
}

export function renderPromotions(container, ctx) {
  if (!container) throw new Error('renderPromotions requires a container element.');
  return Promise.resolve(createPromotions(container, ctx || {}));
}
