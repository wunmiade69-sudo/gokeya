/*
 * GOKEYA — Referrals workspace (self-contained ES module).
 *
 * Every code, campaign, attribution, order event, ledger entry and audit row
 * shown here comes from the signed-in user's Supabase rows via the REST API
 * (Bearer token from the GOKEYA auth session). Nothing is seeded, demoed or
 * invented. Missing tables, columns, RPCs and permissions are reported in the
 * UI instead of being replaced with sample activity.
 *
 * Payouts are intentionally DISABLED pending marketplace-owner approval. This
 * screen never moves funds and never calls public.pay_referral_commission().
 *
 * Public API:
 *   renderReferrals(container, ctx) -> Promise<{ destroy(): void, refresh(): Promise<void> }>
 *
 * ctx = {
 *   supabaseUrl, anonKey,
 *   navigate(path), toast(message, type), money(kobo),
 *   escapeHtml(value), getUser(), getSession(), getProfile()
 * }
 * Optional ctx overrides: isAdmin(boolean), merchantId(uuid), merchantIds(uuid[])
 *
 * ---------------------------------------------------------------------------
 * HOW EXISTING FIELDS ARE USED
 * ---------------------------------------------------------------------------
 *   Customer code      -> referral_codes (referrer_user_id = current user, referrer_type='customer')
 *   Share link         -> location.origin + '/r/' + code  (never a hard-coded domain)
 *   Merchant campaign  -> merchant_referral_campaigns (commission_bps, customer_discount_bps,
 *                         max_commission_kobo, min_order_kobo, applies_to, product_ids, category_ids)
 *   Fixed reward       -> additive fixed_commission_kobo (documented below); disabled until present
 *   Attribution        -> referral_attributions (existing status lifecycle)
 *   Timeline           -> referral_attributions + orders + order_status_events, additive timestamps
 *   Commission ledger  -> commission_ledger (entry types and statuses from real rows)
 *   Abuse signals      -> derived, read-only from real attributions/codes; no automatic penalties
 *
 * REQUIRED ADDITIVE SCHEMA (safe, additive only — no destructive changes):
 *
 * alter table public.referral_attributions
 *   add column if not exists link_opened_at timestamptz,
 *   add column if not exists registered_at timestamptz,
 *   add column if not exists verified_at timestamptz,
 *   add column if not exists payment_verified_at timestamptz,
 *   add column if not exists first_order_at timestamptz,
 *   add column if not exists is_self_referral boolean not null default false;
 *
 * alter table public.merchant_referral_campaigns
 *   add column if not exists fixed_commission_kobo bigint
 *     check (fixed_commission_kobo is null or fixed_commission_kobo > 0);
 *
 * create table if not exists public.referral_commission_audit (
 *   audit_id uuid primary key default gen_random_uuid(),
 *   merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
 *   attribution_id uuid not null references public.referral_attributions(attribution_id) on delete cascade,
 *   action text not null check (action in ('APPROVE','REJECT','REVERSE','PAY')),
 *   reason text,
 *   actor_user_id uuid references auth.users(id) on delete set null,
 *   created_at timestamptz not null default now()
 * );
 *
 * create or replace function public.admin_review_referral_commission(
 *   p_attribution_id uuid, p_action text, p_reason text default null
 * ) returns boolean language plpgsql security definer set search_path = public as $$
 * declare ok boolean := false; begin
 *   if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
 *   if p_action = 'APPROVE' then ok := public.approve_referral_commission(p_attribution_id);
 *   elsif p_action = 'REJECT' then ok := public.reject_referral_commission(p_attribution_id, p_reason);
 *   elsif p_action = 'REVERSE' then ok := public.reverse_referral_commission(p_attribution_id, p_reason);
 *   else raise exception 'Unsupported action'; end if;
 *   if ok then
 *     insert into public.referral_commission_audit(merchant_id, attribution_id, action, reason, actor_user_id)
 *     select c.merchant_id, p_attribution_id, p_action, p_reason, auth.uid()
 *     from public.referral_attributions ra
 *     join public.merchant_referral_campaigns c on c.campaign_id = ra.campaign_id
 *     where ra.attribution_id = p_attribution_id;
 *   end if;
 *   return ok;
 * end; $$;
 * grant execute on function public.admin_review_referral_commission(uuid,text,text) to authenticated;
 * -- Note: public.reverse_referral_commission is granted only to service_role in 0017;
 * -- grant it to authenticated (inside the audited wrapper) for admin reversals.
 *
 * -- RLS additions needed for complete visibility:
 * --   staff read referral_attributions / commission_ledger / referral_commission_audit;
 * --   referrers and staff read order_status_events for attributed orders.
 */

/* ------------------------------------------------------------------ */
/* Static configuration                                                */
/* ------------------------------------------------------------------ */

const SECTIONS = [
  { id: 'overview', label: 'My referrals', icon: 'share' },
  { id: 'campaigns', label: 'Campaigns', icon: 'spark' },
  { id: 'timeline', label: 'Attribution timeline', icon: 'route' },
  { id: 'ledger', label: 'Commission ledger', icon: 'book' },
];

const COMMISSION_STATUS = {
  PENDING: ['Pending', 'warn'],
  ELIGIBLE: ['Eligible', 'info'],
  APPROVED: ['Approved', 'success'],
  PAID: ['Paid', 'success'],
  REVERSED: ['Reversed', 'danger'],
  REJECTED: ['Rejected', 'muted'],
};

const LEDGER_ENTRY = {
  COMMISSION_EARNED: ['Commission earned', 'success'],
  COMMISSION_REVERSED: ['Commission reversed', 'danger'],
  COMMISSION_PAID: ['Commission paid', 'info'],
  COMMISSION_ADJUSTED: ['Commission adjusted', 'warn'],
};

const PAID_ORDER_STATUSES = new Set(['paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered']);
const TONES = new Set(['info', 'success', 'warn', 'danger', 'muted']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ATTR_TIME_COLS = ['link_opened_at', 'registered_at', 'verified_at', 'payment_verified_at', 'first_order_at', 'is_self_referral'];
const CAMPAIGN_EXTRA_COLS = ['fixed_commission_kobo'];
const REWARD_TYPES = ['percentage', 'fixed'];
const APPLIES_TO = ['store', 'product', 'category'];

const ICONS = {
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  spark: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 16l.7 1.8L21.5 18l-1.8.7L19 20.5l-.7-1.8L16.5 18l1.8-.2Z"/>',
  route: '<circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M6 16V8a4 4 0 0 1 4-4h5"/><path d="m13 2 3 2-3 2"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
};

const SCHEMA_NOTE = `The referrals page needs a server update:

-- Attribution lifecycle timestamps (missing steps are labelled "Not tracked")
alter table public.referral_attributions
  add column if not exists link_opened_at timestamptz,
  add column if not exists registered_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists first_order_at timestamptz,
  add column if not exists is_self_referral boolean not null default false;

-- Fixed referrer rewards (percentage rewards already use commission_bps)
alter table public.merchant_referral_campaigns
  add column if not exists fixed_commission_kobo bigint;

-- Admin review audit log
create table if not exists public.referral_commission_audit (
  audit_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  attribution_id uuid not null references public.referral_attributions(attribution_id) on delete cascade,
  action text not null, reason text,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Audited admin wrapper (approve / reject / reverse). The UI calls this first
-- and falls back to the core RPCs only when it is not deployed.
create or replace function public.admin_review_referral_commission(
  p_attribution_id uuid, p_action text, p_reason text default null
) returns boolean language plpgsql security definer set search_path=public as $$
declare ok boolean := false; begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_action='APPROVE' then ok := public.approve_referral_commission(p_attribution_id);
  elsif p_action='REJECT' then ok := public.reject_referral_commission(p_attribution_id,p_reason);
  elsif p_action='REVERSE' then ok := public.reverse_referral_commission(p_attribution_id,p_reason);
  else raise exception 'Unsupported action'; end if;
  if ok then
    insert into public.referral_commission_audit(merchant_id,attribution_id,action,reason,actor_user_id)
    select c.merchant_id,p_attribution_id,p_action,p_reason,auth.uid()
    from public.referral_attributions ra
    join public.merchant_referral_campaigns c on c.campaign_id=ra.campaign_id
    where ra.attribution_id=p_attribution_id;
  end if;
  return ok;
end; $$;
grant execute on function public.admin_review_referral_commission(uuid,text,text) to authenticated;
grant execute on function public.reverse_referral_commission(uuid,text) to authenticated;

-- RLS additions: staff read attributions / ledger / audit rows; referrers and
-- staff read order_status_events for orders attributed to their codes.
-- Payouts remain DISABLED in this UI pending explicit owner approval.`;

/* ------------------------------------------------------------------ */
/* Local fallbacks                                                     */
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

function createReferrals(container, ctx) {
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
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA referrals]', message);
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
    caps: { events: false, audit: false, attr: Object.create(null), campaign: Object.create(null) },
    cache: Object.create(null),
    pending: Object.create(null),
    errors: Object.create(null),
    destroyed: false,
    aborter: new AbortController(),
    modal: null,
  };
  const signal = state.aborter.signal;

  /* --------------------------- tiny helpers ------------------------ */

  const icon = (name, extra = '') => `<svg class="ref-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.spark}</svg>`;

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
  const shortId = (value) => (value ? String(value).slice(0, 8) : '—');
  const chip = (label, tone = 'info') => `<span class="ref-chip ref-chip--${TONES.has(tone) ? tone : 'muted'}">${esc(label)}</span>`;
  const opt = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;

  const inList = (values) => {
    const ids = (Array.isArray(values) ? values : []).filter((v) => UUID_RE.test(String(v)));
    return ids.length ? `in.(${ids.join(',')})` : null;
  };

  const koboToInput = (kobo) => ((Number(kobo) || 0) / 100).toFixed(2);
  const inputToKobo = (value) => {
    const naira = Number(String(value ?? '').trim());
    if (!Number.isFinite(naira) || naira < 0) return null;
    return Math.round(naira * 100);
  };

  const shareLink = (code) => `${window.location.origin.replace(/\/+$/, '')}/r/${encodeURIComponent(String(code || ''))}`;

  const statusInfo = (status) => {
    const key = String(status || 'PENDING').toUpperCase();
    const found = COMMISSION_STATUS[key];
    return found ? { label: found[0], tone: found[1] } : { label: titleCase(key || 'Unknown'), tone: 'muted' };
  };

  const entryInfo = (entryType) => {
    const found = LEDGER_ENTRY[String(entryType || '')];
    return found ? { label: found[0], tone: found[1] } : { label: titleCase(entryType || 'Entry'), tone: 'muted' };
  };

  /* ---------------------------- REST layer ------------------------- */

  const isMissingTable = (err) => err?.status === 404 || err?.code === '42P01'
    || /42P01|does not exist|schema cache/i.test(String(err?.message || ''));
  const isMissingColumn = (err) => err?.code === '42703'
    || /42703|undefined_column|could not find the|does not exist/i.test(String(err?.message || ''));
  const isMissingRpc = (err) => err?.status === 404 || /42883|function .* does not exist|could not find the function/i.test(String(err?.message || ''));

  const normalizeError = (err) => {
    if (err?.code === 'AUTH') return err.message;
    if (isMissingTable(err)) return 'This referral feature is not set up on your account yet. See the schema requirements below.';
    if (isMissingColumn(err)) return 'A tracking field is not available in your database yet. See the schema requirements below.';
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
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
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
      const err = new Error(payload?.message || payload?.hint || `Request failed (${response.status})`);
      err.status = response.status;
      err.code = payload?.code || '';
      throw err;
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

  /* ---------------------------- loaders ---------------------------- */

  async function loadCapabilities() {
    await Promise.all(ATTR_TIME_COLS.map(async (column) => {
      try {
        await rest(`referral_attributions?select=${column}&limit=1`);
        state.caps.attr[column] = true;
      } catch (err) {
        state.caps.attr[column] = isMissingTable(err) ? false : !isMissingColumn(err);
      }
    }));
    await Promise.all(CAMPAIGN_EXTRA_COLS.map(async (column) => {
      try {
        await rest(`merchant_referral_campaigns?select=${column}&limit=1`);
        state.caps.campaign[column] = true;
      } catch (err) {
        state.caps.campaign[column] = isMissingTable(err) ? false : !isMissingColumn(err);
      }
    }));
    try { await rest('order_status_events?select=order_status_event_id&limit=1'); state.caps.events = true; }
    catch (_) { state.caps.events = false; }
    try { await rest('referral_commission_audit?select=audit_id&limit=1'); state.caps.audit = true; }
    catch (_) { state.caps.audit = false; }

    if (typeof ctx.isAdmin === 'boolean') state.isAdmin = ctx.isAdmin === true;
    else {
      try { state.isAdmin = (await rpc('is_staff', { required_role: 'admin' })) === true; }
      catch (_) { state.isAdmin = false; }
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
    const found = state.merchants.find((m) => String(m.merchant_id) === String(id));
    return found?.display_name || found?.business_name || (id ? 'Store' : 'Platform');
  };

  async function loadCampaigns() {
    let filter;
    if (state.isAdmin && !state.merchantId) filter = '';
    else if (state.isAdmin && state.merchantId) filter = `merchant_id=eq.${encodeURIComponent(state.merchantId)}`;
    else {
      const scope = inList(ownedIds());
      if (!scope) {
        // Customers with no store still need active public campaigns so they
        // can generate a personal referral code. RLS limits this to campaigns
        // of approved merchants.
        const publicRows = await rest('merchant_referral_campaigns?select=*&is_active=eq.true&order=created_at.desc&limit=100').catch(() => []);
        return Array.isArray(publicRows) ? publicRows : [];
      }
      filter = `merchant_id=${scope}`;
    }
    const rows = await rest(`merchant_referral_campaigns?select=*${filter ? `&${filter}` : ''}&order=created_at.desc&limit=200`).catch(() => []);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadCodes() {
    const sets = [];
    if (uid) {
      sets.push(rest(`referral_codes?referrer_user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.desc&limit=100`).catch(() => []));
    }
    const campaignIds = (state.cache.campaigns || []).map((c) => c.campaign_id);
    const scope = inList(campaignIds);
    if (scope) sets.push(rest(`referral_codes?campaign_id=${scope}&select=*&order=created_at.desc&limit=300`).catch(() => []));
    const results = await Promise.all(sets);
    const map = new Map();
    results.forEach((rows) => (Array.isArray(rows) ? rows : []).forEach((row) => map.set(String(row.referral_code_id), row)));
    return Array.from(map.values());
  }

  async function loadAttributions() {
    const queries = [];
    const codeScope = inList((state.cache.codes || []).map((c) => c.referral_code_id));
    const campaignScope = inList((state.cache.campaigns || []).map((c) => c.campaign_id));
    if (state.isAdmin) {
      queries.push(rest('referral_attributions?select=*&order=created_at.desc&limit=500').catch(() => []));
    } else {
      if (codeScope) queries.push(rest(`referral_attributions?referral_code_id=${codeScope}&select=*&order=created_at.desc&limit=300`).catch(() => []));
      if (campaignScope) queries.push(rest(`referral_attributions?campaign_id=${campaignScope}&select=*&order=created_at.desc&limit=300`).catch(() => []));
      if (uid) queries.push(rest(`referral_attributions?referred_customer_user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.desc&limit=300`).catch(() => []));
    }
    const results = await Promise.all(queries);
    const map = new Map();
    results.forEach((rows) => (Array.isArray(rows) ? rows : []).forEach((row) => map.set(String(row.attribution_id), row)));
    return Array.from(map.values());
  }

  async function loadOrders() {
    const scope = inList((state.cache.attributions || []).map((a) => a.order_id));
    if (!scope) return [];
    const rows = await rest(`orders?order_id=${scope}&select=order_id,public_reference,status,total_kobo,created_at,updated_at,customer_email,customer_phone&limit=300`).catch(() => []);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadOrderEvents() {
    if (!state.caps.events) return [];
    const scope = inList((state.cache.attributions || []).map((a) => a.order_id));
    if (!scope) return [];
    const rows = await rest(`order_status_events?order_id=${scope}&select=order_id,previous_status,next_status,reason,created_at&order=created_at.asc&limit=500`).catch(() => []);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadLedger() {
    const scope = inList(ownedIds());
    if (!scope && !state.isAdmin) return [];
    const filter = state.isAdmin && !scope ? '' : (state.isAdmin && state.merchantId ? `merchant_id=eq.${encodeURIComponent(state.merchantId)}` : `merchant_id=${scope}`);
    const rows = await rest(`commission_ledger?select=*${filter ? `&${filter}` : ''}&order=created_at.desc&limit=500`).catch(() => []);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadAudit() {
    if (!state.caps.audit) return [];
    // The audit relates to an attribution, not directly to a merchant. Keep
    // merchant scoping through the loaded campaigns; RLS still decides access.
    let filter = '';
    if (!state.isAdmin || state.merchantId) {
      const merchants = new Set(ownedIds().map(String));
      const campaigns = new Set((state.cache.campaigns || [])
        .filter((campaign) => merchants.has(String(campaign.merchant_id)))
        .map((campaign) => String(campaign.campaign_id)));
      const scope = inList((state.cache.attributions || [])
        .filter((attribution) => campaigns.has(String(attribution.campaign_id)))
        .map((attribution) => attribution.attribution_id));
      if (!scope) return [];
      filter = `&attribution_id=${scope}`;
    }
    const rows = await rest(`referral_commission_audit?select=*${filter}&order=created_at.desc&limit=200`);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadCatalog() {
    const merchantId = state.merchantId || ownedIds()[0] || '';
    if (!merchantId) return { products: [], categories: [] };
    const [products, categories] = await Promise.all([
      rest(`products?merchant_id=eq.${encodeURIComponent(merchantId)}&select=product_id,name&is_active=eq.true&order=name.asc&limit=300`).catch(() => []),
      rest(`categories?merchant_id=eq.${encodeURIComponent(merchantId)}&select=category_id,name&order=name.asc&limit=300`).catch(() => []),
    ]);
    return { products: Array.isArray(products) ? products : [], categories: Array.isArray(categories) ? categories : [] };
  }

  async function loadSectionData(section) {
    await ensure('merchants', loadMerchants, { force: !state.merchants.length });
    if (section === 'campaigns') {
      await ensure('campaigns', loadCampaigns);
      await ensure('codes', loadCodes);
      return true;
    }
    if (section === 'timeline') {
      await ensure('campaigns', loadCampaigns).catch(() => null);
      await ensure('codes', loadCodes).catch(() => null);
      await ensure('attributions', loadAttributions);
      await ensure('orders', loadOrders).catch(() => null);
      await ensure('order_events', loadOrderEvents).catch(() => null);
      return true;
    }
    if (section === 'ledger') {
      await ensure('campaigns', loadCampaigns).catch(() => null);
      await ensure('codes', loadCodes).catch(() => null);
      await ensure('attributions', loadAttributions).catch(() => null);
      await ensure('orders', loadOrders).catch(() => null);
      await ensure('ledger', loadLedger);
      await ensure('audit', loadAudit);
      return true;
    }
    await ensure('campaigns', loadCampaigns).catch(() => null);
    await ensure('codes', loadCodes).catch(() => null);
    await ensure('attributions', loadAttributions).catch(() => null);
    await ensure('ledger', loadLedger).catch(() => null);
    return true;
  }

  /* --------------------------- derived data ------------------------ */

  const maps = () => ({
    codes: new Map((state.cache.codes || []).map((c) => [String(c.referral_code_id), c])),
    campaigns: new Map((state.cache.campaigns || []).map((c) => [String(c.campaign_id), c])),
    orders: new Map((state.cache.orders || []).map((o) => [String(o.order_id), o])),
  });

  const eventTime = (orderId, predicate) => {
    const events = (state.cache.order_events || []).filter((e) => String(e.order_id) === String(orderId));
    const found = events.find(predicate);
    return found?.created_at || null;
  };

  const timelineSteps = (attr) => {
    const a = state.caps.attr;
    const order = maps().orders.get(String(attr.order_id));
    const paymentEvent = eventTime(attr.order_id, (e) => PAID_ORDER_STATUSES.has(String(e.next_status || '').toLowerCase()));
    const deliveredEvent = eventTime(attr.order_id, (e) => String(e.next_status || '').toLowerCase() === 'delivered')
      || (order?.status === 'delivered' ? order.updated_at : null);
    const step = (label, at, available, note) => ({
      label, at: available ? (at || null) : null,
      done: Boolean(available && at),
      reason: available ? (at ? '' : (note || 'Not recorded')) : (note || 'Not tracked — additive field required'),
    });
    return [
      step('Link opened', attr.link_opened_at, a.link_opened_at, 'Requires link_opened_at'),
      step('Registered', attr.registered_at, a.registered_at, 'Requires registered_at'),
      step('Verified', attr.verified_at, a.verified_at, 'Requires verified_at'),
      step('First order', attr.first_order_at || attr.created_at, true, 'No order date on record'),
      step('Payment verified', attr.payment_verified_at || paymentEvent, a.payment_verified_at || state.caps.events,
        state.caps.events ? 'No verified payment event' : 'Order events unavailable'),
      step('Delivered', deliveredEvent, state.caps.events,
        order?.status === 'delivered' ? 'Delivered — date not recorded' : (state.caps.events ? 'Not delivered yet' : 'Order events unavailable')),
      step('Reward eligible', attr.qualified_at, true, 'Not qualified yet'),
    ];
  };

  const customerCodes = () => (state.cache.codes || []).filter((c) => String(c.referrer_user_id) === uid);
  const activeCustomerCode = () => customerCodes().find((c) => c.is_active !== false) || null;

  const codeForAttribution = (attr) => maps().codes.get(String(attr.referral_code_id));
  const campaignForAttribution = (attr) => maps().campaigns.get(String(attr.campaign_id));

  const attributionStats = () => {
    const attributions = state.cache.attributions || [];
    const refCodes = customerCodes().map((c) => String(c.referral_code_id));
    const mine = attributions.filter((a) => refCodes.includes(String(a.referral_code_id)));
    const countWith = (field) => mine.filter((a) => Boolean(a[field])).length;
    const statusCount = (status) => attributions.filter((a) => String(a.status || '').toUpperCase() === status).length;
    return {
      invited: mine.length,
      registered: countWith('registered_at'),
      verified: countWith('verified_at'),
      eligible: mine.filter((a) => a.qualified_at || ['ELIGIBLE', 'APPROVED', 'PAID'].includes(String(a.status || '').toUpperCase())).length,
      pending: statusCount('PENDING'),
      approved: statusCount('APPROVED'),
      paid: statusCount('PAID'),
      reversed: statusCount('REVERSED'),
      rejected: statusCount('REJECTED'),
    };
  };

  /* ----------------------------- markup ---------------------------- */

  const skeleton = (kind = 'cards') => {
    const count = kind === 'list' ? 5 : 3;
    return `<div class="ref-skeleton-wrap" role="status" aria-label="Loading">
      ${Array.from({ length: count }, () => (kind === 'list'
        ? '<div class="ref-skeleton ref-skeleton--row"><i></i><i></i><i></i></div>'
        : '<div class="ref-skeleton ref-skeleton--card"><i></i><i></i><i></i></div>')).join('')}
    </div>`;
  };

  const emptyState = (title, text, action = '') => `
    <div class="ref-empty"><span class="ref-empty-icon">${icon('share')}</span>
      <h3>${esc(title)}</h3><p>${esc(text)}</p>${action ? `<div class="ref-empty-action">${action}</div>` : ''}</div>`;

  const errorState = (message) => `
    <div class="ref-error" role="alert"><span class="ref-error-icon">!</span>
      <div><strong>We could not load this section</strong><p>${esc(message)}</p>
        <button type="button" class="ref-btn ref-btn--soft" data-action="refresh">${icon('refresh')} Try again</button></div></div>`;

  const notice = (message, tone = 'info') => `<div class="ref-notice ref-notice--${TONES.has(tone) ? tone : 'info'}">${esc(message)}</div>`;

  const heading = (title, subtitle, actions = '') => `
    <div class="ref-section-head"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
      ${actions ? `<div class="ref-section-actions">${actions}</div>` : ''}</div>`;

  const btn = (action, label, extra = '', tone = 'primary') => `<button type="button" class="ref-btn ref-btn--${tone}" data-action="${esc(action)}" ${extra}>${label}</button>`;

  function storeSelector() {
    if (!state.merchants.length) return '';
    return `<label class="ref-field ref-field--inline"><span>Store</span><select data-action="change-store">
      ${state.isAdmin ? opt('', 'All stores', !state.merchantId) : ''}
      ${state.merchants.map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(m.merchant_id) === String(state.merchantId))).join('')}
    </select></label>`;
  }

  /* --------------------------- section views ----------------------- */

  function shareCardMarkup() {
    const code = activeCustomerCode();
    if (!code) {
      const campaigns = (state.cache.campaigns || []).filter((c) => c.is_active !== false);
      return `<div class="ref-share ref-share--empty">
        ${emptyState('No active referral code yet',
          'An active referral code assigned to your account will appear here. If a campaign is available you can generate one below.',
          campaigns.length ? `<select class="ref-inline-select" id="ref-code-campaign">${campaigns.map((c) => opt(String(c.campaign_id), c.name, false)).join('')}</select>${btn('generate-my-code', `${icon('plus')} Generate my code`)}` : '')}
      </div>`;
    }
    const link = shareLink(code.code);
    const webShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    return `<div class="ref-share">
      <div class="ref-share-head"><span class="ref-eyebrow">YOUR REFERRAL LINK</span>${chip(code.is_active === false ? 'Inactive' : 'Active', code.is_active === false ? 'muted' : 'success')}</div>
      <code class="ref-code">${esc(code.code)}</code>
      <div class="ref-link-row"><input id="ref-share-link" readonly value="${esc(link)}" aria-label="Your referral link">
        ${btn('copy-link', `${icon('copy')} Copy`)}
        ${webShare ? btn('web-share', icon('share') + ' Share', 'aria-label="Share referral link"', 'soft') : ''}
      </div>
      <p class="ref-hint">Share this link with friends. Rewards are only calculated by GOKEYA after an eligible order is verified. We do not set or guarantee rewards here.</p>
    </div>`;
  }

  function renderOverview() {
    const stats = attributionStats();
    const attributions = state.cache.attributions || [];
    const ledger = state.cache.ledger || [];
    const pendingBalance = ledger.reduce((sum, row) => {
      const entry = String(row.entry_type || '');
      return sum + (Number(row.amount_kobo) || 0) * (entry === 'COMMISSION_EARNED' ? 1 : (entry === 'COMMISSION_REVERSED' || entry === 'COMMISSION_PAID') ? -1 : 0);
    }, 0);
    const cards = [
      { label: 'Invited', value: String(stats.invited), note: 'Attributions on your codes' },
      { label: 'Registered', value: String(stats.registered), note: state.caps.attr.registered_at ? 'From recorded registration time' : 'Requires registered_at field' },
      { label: 'Verified', value: String(stats.verified), note: state.caps.attr.verified_at ? 'From recorded verification time' : 'Requires verified_at field' },
      { label: 'First eligible purchase', value: String(stats.eligible), note: 'Qualified or eligible status' },
      { label: 'Pending rewards', value: String(stats.pending), note: 'Attributions with PENDING status' },
    ];
    return `
      ${shareCardMarkup()}
      ${cards.map((card) => `<div class="ref-stat"><span>${esc(card.label)}</span><strong>${card.value}</strong><small>${esc(card.note)}</small></div>`).join('')}
      <section class="ref-panel">
        ${heading('Reward status', 'Counts come from referral_attributions.status. No projections are shown.', btn('goto-ledger', 'View ledger', '', 'soft'))}
        <div class="ref-status-grid">
          ${[['Approved', stats.approved, 'success'], ['Paid', stats.paid, 'success'], ['Reversed', stats.reversed, 'danger'], ['Rejected', stats.rejected, 'muted']]
            .map(([label, value, tone]) => `<div class="ref-status-box">${chip(label, tone)}<strong>${value}</strong></div>`).join('')}
        </div>
        <p class="ref-hint">Ledger balance from recorded entries: <strong>${esc(money(pendingBalance))}</strong>. This is informational only.</p>
        ${notice('Payouts are disabled pending marketplace-owner approval. No funds move from this screen.', 'warn')}
        <button type="button" class="ref-btn ref-btn--locked" disabled>${icon('shield')} Pay commission — disabled pending owner approval</button>
      </section>
      <section class="ref-panel">
        ${heading('Abuse signals', 'Read-only indicators from real referral data. No automatic penalties are applied here.')}
        ${signalsMarkup(attributions)}
      </section>
      <section class="ref-panel">
        ${heading('Schema requirements', 'Tracking fields and audit features are labelled unavailable until applied.')}
        <details class="ref-schema"><summary>View required additive schema</summary><pre>${esc(SCHEMA_NOTE)}</pre></details>
      </section>`;
  }

  function signalsMarkup(attributions) {
    const codeMap = maps().codes;
    const selfReferrals = attributions.filter((a) => {
      const code = codeMap.get(String(a.referral_code_id));
      return a.is_self_referral === true || (code && uid && String(code.referrer_user_id) === String(uid) && String(a.referred_customer_user_id) === String(uid));
    });
    const groups = new Map();
    attributions.forEach((a) => {
      const key = String(a.referred_customer_email || a.referred_customer_phone || '').trim().toLowerCase();
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    });
    const duplicates = Array.from(groups.entries()).filter(([, rows]) => rows.length > 1);
    if (!selfReferrals.length && !duplicates.length) {
      return emptyState('No signals detected', 'Self-referral and duplicate indicators will appear here if found. This is not a guarantee of absence.');
    }
    return `<div class="ref-signals">
      <div class="ref-signal"><strong>${selfReferrals.length}</strong><span>Self-referral signal${selfReferrals.length === 1 ? '' : 's'}</span>
        <small>${selfReferrals.length ? selfReferrals.map((a) => esc(shortId(a.attribution_id))).join(', ') : 'None'}</small></div>
      <div class="ref-signal"><strong>${duplicates.length}</strong><span>Duplicate identity signal${duplicates.length === 1 ? '' : 's'}</span>
        <small>${duplicates.length ? duplicates.map(([key]) => esc(key)).join(', ') : 'None'}</small></div>
    </div>
    ${notice('Signals are informational. No account is penalised, reversed or blocked by this screen.', 'info')}`;
  }

  function campaignPerformance(campaign) {
    const attributions = (state.cache.attributions || []).filter((a) => String(a.campaign_id) === String(campaign.campaign_id));
    const codes = (state.cache.codes || []).filter((c) => String(c.campaign_id) === String(campaign.campaign_id));
    const commission = attributions.reduce((sum, a) => sum + (Number(a.commission_kobo) || 0), 0);
    const byStatus = (status) => attributions.filter((a) => String(a.status || '').toUpperCase() === status).length;
    return { attributions: attributions.length, codes: codes.length, commission, eligible: byStatus('ELIGIBLE'), approved: byStatus('APPROVED'), paid: byStatus('PAID') };
  }

  function renderCampaigns() {
    const campaigns = state.cache.campaigns || [];
    const canCreate = state.merchants.length > 0 || state.isAdmin;
    return `
      ${storeSelector()}
      ${!state.caps.campaign.fixed_commission_kobo ? notice('Fixed referrer rewards require the additive fixed_commission_kobo column. Percentage rewards use the existing commission_bps field.', 'warn') : ''}
      <section class="ref-panel">
        ${heading('Referral campaigns', `${campaigns.length} campaign${campaigns.length === 1 ? '' : 's'} in scope`,
          canCreate ? btn('new-campaign', `${icon('plus')} New campaign`) : '')}
        ${campaigns.length ? `<div class="ref-campaign-list">${campaigns.map((campaign) => {
          const perf = campaignPerformance(campaign);
          const codes = (state.cache.codes || []).filter((c) => String(c.campaign_id) === String(campaign.campaign_id));
          const reward = campaign.fixed_commission_kobo
            ? `${esc(money(campaign.fixed_commission_kobo))} fixed`
            : `${(Number(campaign.commission_bps) || 0) / 100}% commission`;
          return `<article class="ref-campaign">
            <div class="ref-campaign-head">
              <div><h3>${esc(campaign.name)}</h3><small>${esc(merchantName(campaign.merchant_id))} · ${reward}${campaign.customer_discount_bps ? ` · ${(Number(campaign.customer_discount_bps) / 100).toFixed(2)}% customer discount` : ''}</small></div>
              <div class="ref-campaign-actions">${chip(campaign.is_active === false ? 'Paused' : 'Active', campaign.is_active === false ? 'muted' : 'success')}
                ${btn(`edit-campaign:${esc(campaign.campaign_id)}`, icon('edit'), 'aria-label="Edit campaign" title="Edit campaign"', 'ghost')}
              </div>
            </div>
            <div class="ref-campaign-metrics">
              <span><strong>${perf.codes}</strong> codes</span>
              <span><strong>${perf.attributions}</strong> attributions</span>
              <span><strong>${esc(money(perf.commission))}</strong> commission attributed</span>
              <span><strong>${perf.eligible}</strong> eligible · <strong>${perf.approved}</strong> approved · <strong>${perf.paid}</strong> paid</span>
            </div>
            ${codes.length ? `<div class="ref-code-list">${codes.map((code) => {
              const link = shareLink(code.code);
              return `<div class="ref-code"><code>${esc(code.code)}</code>
                <span>${Number(code.usage_count) || 0}${code.usage_limit ? ` / ${esc(String(code.usage_limit))}` : ''} uses</span>
                <input readonly value="${esc(link)}" aria-label="Referral link for ${esc(code.code)}">
                ${btn(`copy-code:${esc(code.code)}`, icon('copy'), 'aria-label="Copy link" title="Copy link"', 'ghost')}
              </div>`;
            }).join('')}</div>` : emptyState('No codes generated', 'Generate a shareable code for this campaign.')}
            ${canManage(campaign.merchant_id) ? btn(`generate-code:${esc(campaign.campaign_id)}`, `${icon('plus')} Generate code`, '', 'soft') : ''}
          </article>`;
        }).join('')}</div>`
          : emptyState('No referral campaigns', 'Create a campaign to generate referral codes and track commissions.',
            canCreate ? btn('new-campaign', `${icon('plus')} New campaign`) : '')}
      </section>`;
  }

  function timelineMarkup() {
    const attributions = state.cache.attributions || [];
    return `<section class="ref-panel">
      ${heading('Attribution timeline', `${attributions.length} attribution${attributions.length === 1 ? '' : 's'} from real records`)}
      ${!state.caps.events ? notice('Order status events are unavailable, so payment-verified and delivered steps are shown as unavailable.', 'warn') : ''}
      ${attributions.length ? `<div class="ref-timeline-list">${attributions.map((attr) => {
        const code = codeForAttribution(attr);
        const campaign = campaignForAttribution(attr);
        const order = maps().orders.get(String(attr.order_id));
        const status = statusInfo(attr.status);
        return `<article class="ref-timeline">
          <div class="ref-timeline-head">
            <div><strong>${esc(order?.public_reference || shortId(attr.order_id))}</strong>
              <small>${esc(campaign?.name || 'Campaign unavailable')} · ${esc(code?.code || 'Code unavailable')}</small></div>
            ${chip(status.label, status.tone)}
          </div>
          <ol class="ref-steps">${timelineSteps(attr).map((step, index) => `<li class="ref-step ${step.done ? 'is-done' : ''}">
            <span class="ref-step-dot">${step.done ? icon('check') : index + 1}</span>
            <div><strong>${esc(step.label)}</strong><small>${step.done ? esc(formatDate(step.at, true)) : esc(step.reason)}</small></div>
          </li>`).join('')}</ol>
          <div class="ref-timeline-foot">
            <span>Order: ${esc(money(attr.order_kobo))}</span>
            <span>Commission: ${esc(money(attr.commission_kobo))}</span>
            ${attr.rejection_reason ? `<span>Reason: ${esc(attr.rejection_reason)}</span>` : ''}
          </div>
        </article>`;
      }).join('')}</div>`
        : emptyState('No attributions yet', 'Referral attributions created at checkout will appear here with their tracked milestones.')}
    </section>`;
  }

  function ledgerMarkup() {
    const ledger = state.cache.ledger || [];
    const attributions = state.cache.attributions || [];
    const attrMap = new Map(attributions.map((a) => [String(a.attribution_id), a]));
    const audit = state.cache.audit || [];
    return `
      <section class="ref-panel">
        ${heading('Commission ledger', `${ledger.length} entry${ledger.length === 1 ? '' : 'ies'} from commission_ledger`)}
        ${ledger.length ? `<div class="ref-table-wrap"><table class="ref-table">
          <thead><tr><th>Date</th><th>Entry</th><th>Amount</th><th>Balance after</th><th>Status</th><th>Traceability</th><th>Beneficiary</th><th>Actions</th></tr></thead>
          <tbody>${ledger.map((row) => {
            const attr = attrMap.get(String(row.attribution_id));
            const code = attr ? codeForAttribution(attr) : null;
            const campaign = attr ? campaignForAttribution(attr) : null;
            const order = attr ? maps().orders.get(String(attr.order_id)) : null;
            const entry = entryInfo(row.entry_type);
            const status = statusInfo(attr?.status);
            const canReview = state.isAdmin && attr && ['ELIGIBLE', 'APPROVED', 'PENDING'].includes(String(attr.status || '').toUpperCase());
            const actions = [
              canReview && String(attr.status || '').toUpperCase() === 'ELIGIBLE' ? btn(`review-approve:${esc(row.attribution_id)}`, 'Approve', '', 'soft') : '',
              canReview && ['PENDING', 'ELIGIBLE'].includes(String(attr.status || '').toUpperCase()) ? btn(`review-reject:${esc(row.attribution_id)}`, 'Reject', '', 'ghost') : '',
              canReview && ['ELIGIBLE', 'APPROVED'].includes(String(attr.status || '').toUpperCase()) ? btn(`review-reverse:${esc(row.attribution_id)}`, 'Reverse', '', 'ghost') : '',
            ].filter(Boolean).join('');
            return `<tr>
              <td>${esc(formatDate(row.created_at, true))}</td>
              <td>${chip(entry.label, entry.tone)}</td>
              <td>${esc(money(row.amount_kobo))}</td>
              <td>${esc(money(row.balance_after_kobo))}</td>
              <td>${attr ? chip(status.label, status.tone) : '—'}</td>
              <td><small>Campaign: ${esc(campaign?.name || '—')}<br>Code: ${esc(code?.code || '—')}<br>Order: ${esc(order?.public_reference || shortId(attr?.order_id))}</small></td>
              <td><small>Referrer: ${esc(code && String(code.referrer_user_id) === uid ? 'You' : shortId(code?.referrer_user_id))}<br>Customer: ${esc(attr?.referred_customer_email || attr?.referred_customer_phone || shortId(attr?.referred_customer_user_id))}</small></td>
              <td><div class="ref-row-actions">${actions || '—'}
                <button type="button" class="ref-btn ref-btn--locked" disabled title="Payouts disabled pending owner approval">Pay — disabled</button>
              </div></td>
            </tr>`;
          }).join('')}</tbody></table></div>`
          : emptyState('No commission entries', 'Commission entries created by verified referrals will appear here.')}
        ${notice('Payouts are explicitly DISABLED pending marketplace-owner approval. No payout RPC is called from this screen.', 'warn')}
      </section>
      <section class="ref-panel">
        ${heading('Review audit log', state.caps.audit ? `${audit.length} action${audit.length === 1 ? '' : 's'} recorded` : 'Requires the referral_commission_audit table')}
        ${!state.caps.audit ? notice('Add the audit table and admin_review_referral_commission RPC documented in Overview to record review actions.', 'warn') : ''}
        ${state.caps.audit && audit.length ? `<div class="ref-table-wrap"><table class="ref-table">
          <thead><tr><th>Date</th><th>Action</th><th>Attribution</th><th>Reason</th><th>Actor</th></tr></thead>
          <tbody>${audit.map((row) => `<tr>
            <td>${esc(formatDate(row.created_at, true))}</td><td>${esc(String(row.action || '').toUpperCase())}</td>
            <td><code>${esc(shortId(row.attribution_id))}</code></td>
            <td>${esc(row.reason || '—')}</td><td>${esc(shortId(row.actor_user_id))}</td>
          </tr>`).join('')}</tbody></table></div>`
          : state.caps.audit ? emptyState('No review actions yet', 'Admin approvals, rejections and reversals will be logged here.') : ''}
      </section>`;
  }

  /* ---------------------------- rendering -------------------------- */

  function shell() {
    container.innerHTML = `<div class="ref-app">
      <aside class="ref-sidebar">
        <div class="ref-brand"><span class="ref-brand-mark">G</span><span class="ref-brand-text"><strong>Referrals</strong><small>GOKEYA</small></span></div>
        <p class="ref-side-label">Menu</p>
        <nav class="ref-nav" aria-label="Referral sections">
          ${SECTIONS.map((s) => `<button type="button" class="ref-nav-item" data-action="section" data-id="${s.id}">${icon(s.icon)}<span>${esc(s.label)}</span></button>`).join('')}
        </nav>
        <div class="ref-side-foot">${state.isAdmin ? chip('Admin', 'success') : chip('Member', 'info')}
          <small>Payouts disabled pending owner approval.</small></div>
      </aside>
      <main class="ref-main"><div class="ref-topbar">
        <div><span class="ref-eyebrow">GROWTH</span><h1>${esc(SECTIONS.find((s) => s.id === state.section)?.label || 'Referrals')}</h1></div>
        <button type="button" class="ref-btn ref-btn--ghost" data-action="refresh">${icon('refresh')} Refresh</button>
      </div><div class="ref-content" id="ref-content"></div></main>
    </div>`;
    syncNav();
  }

  function syncNav() {
    container.querySelectorAll('.ref-nav-item').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.id === state.section);
    });
    const headingEl = container.querySelector('.ref-topbar h1');
    if (headingEl) headingEl.textContent = SECTIONS.find((s) => s.id === state.section)?.label || 'Referrals';
  }

  async function renderActiveSection() {
    const content = container.querySelector('#ref-content');
    if (!content || state.destroyed) return;
    content.innerHTML = skeleton(state.section === 'timeline' || state.section === 'ledger' ? 'list' : 'cards');
    try { await loadSectionData(state.section); }
    catch (error) {
      if (!state.destroyed) { content.innerHTML = errorState(error.message); syncNav(); }
      return;
    }
    if (state.destroyed) return;
    if (state.section !== 'overview' && state.errors[state.section] && !state.cache[state.section]) {
      content.innerHTML = errorState(state.errors[state.section]);
      return;
    }
    let html;
    if (state.section === 'overview') html = renderOverview();
    else if (state.section === 'campaigns') html = renderCampaigns();
    else if (state.section === 'timeline') html = timelineMarkup();
    else html = ledgerMarkup();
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
    overlay.className = 'ref-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.innerHTML = `<div class="ref-modal-card">
      <div class="ref-modal-head"><h2>${esc(title)}</h2>
        <button type="button" class="ref-icon-btn" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button></div>
      <div class="ref-modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="ref-modal-foot">${footerHtml}</div>` : ''}
    </div>`;
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeModal(); }, { signal });
    document.body.appendChild(overlay);
    state.modal = overlay;
    const first = overlay.querySelector('input, select, textarea, button');
    if (first && typeof first.focus === 'function') first.focus();
    return overlay;
  }

  /* ------------------------- campaign editor ----------------------- */

  function campaignEditorMarkup(campaign) {
    const c = campaign || {};
    const fixed = Boolean(c.fixed_commission_kobo && state.caps.campaign.fixed_commission_kobo);
    const rewardType = fixed ? 'fixed' : 'percentage';
    const rewardValue = fixed ? koboToInput(c.fixed_commission_kobo) : ((Number(c.commission_bps) || 0) / 100).toFixed(2);
    const applies = c.applies_to || 'store';
    const catalog = state.cache.catalog || { products: [], categories: [] };
    const selectedProducts = new Set(Array.isArray(c.product_ids) ? c.product_ids.map(String) : []);
    const selectedCategories = new Set(Array.isArray(c.category_ids) ? c.category_ids.map(String) : []);
    const merchantOptions = state.isAdmin
      ? state.merchants.map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(c.merchant_id || state.merchantId) === String(m.merchant_id))).join('')
      : state.merchants.filter((m) => canManage(m.merchant_id)).map((m) => opt(String(m.merchant_id), m.display_name || m.business_name || 'Store', String(c.merchant_id || state.merchantId) === String(m.merchant_id))).join('');

    return `<form id="ref-campaign-form" class="ref-form" novalidate>
      <div class="ref-form-grid">
        <label class="ref-field"><span>Store <em>*</em></span><select name="merchant_id" ${campaign ? 'disabled' : ''}>${merchantOptions}</select></label>
        <label class="ref-field"><span>Campaign name <em>*</em></span><input name="name" maxlength="120" value="${esc(c.name || '')}" placeholder="e.g. Refer a friend"></label>
        <label class="ref-field ref-field--wide"><span>Description</span><textarea name="description" rows="2" maxlength="500">${esc(c.description || '')}</textarea></label>
        <label class="ref-field"><span>Reward type <em>*</em></span><select name="reward_type">${REWARD_TYPES.map((t) => opt(t, t === 'percentage' ? 'Percentage commission' : 'Fixed amount', rewardType === t && (t !== 'fixed' || state.caps.campaign.fixed_commission_kobo))).join('')}</select></label>
        <label class="ref-field"><span>Reward value <em>*</em></span><input name="reward_value" inputmode="decimal" value="${esc(rewardValue)}" placeholder="Percent or amount in Naira"></label>
        <label class="ref-field"><span>Customer discount (%)</span><input name="customer_discount" inputmode="decimal" value="${((Number(c.customer_discount_bps) || 0) / 100).toFixed(2)}" placeholder="0"></label>
        <label class="ref-field"><span>Minimum order (₦)</span><input name="min_order" inputmode="decimal" value="${koboToInput(c.min_order_kobo || 0)}" placeholder="0"></label>
        <label class="ref-field"><span>Maximum commission (₦)</span><input name="max_commission" inputmode="decimal" value="${c.max_commission_kobo ? koboToInput(c.max_commission_kobo) : ''}" placeholder="Optional cap"></label>
        <label class="ref-field"><span>Applies to <em>*</em></span><select name="applies_to">${APPLIES_TO.map((a) => opt(a, a === 'store' ? 'Store / whole order' : a === 'product' ? 'Selected products' : 'Selected categories', a === applies)).join('')}</select></label>
        <label class="ref-field"><span>Starts at</span><input type="datetime-local" name="starts_at" value="${esc(toLocalInput(c.starts_at))}"></label>
        <label class="ref-field"><span>Ends at</span><input type="datetime-local" name="ends_at" value="${esc(toLocalInput(c.expires_at))}"></label>
        <label class="ref-field"><span>Code usage limit</span><input name="usage_limit" inputmode="numeric" value="" placeholder="Applied to generated codes"></label>
      </div>
      <fieldset class="ref-fieldset"><legend>Campaign options</legend>
        <label class="ref-check"><input type="checkbox" name="is_active" ${c.is_active !== false ? 'checked' : ''}> Active</label>
      </fieldset>
      <fieldset class="ref-fieldset" data-scope="product" ${applies === 'product' ? '' : 'hidden'}><legend>Eligible products</legend>
        ${catalog.products.length ? `<div class="ref-check-list">${catalog.products.map((p) => `<label class="ref-check"><input type="checkbox" name="product_ids" value="${esc(p.product_id)}" ${selectedProducts.has(String(p.product_id)) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div>` : '<p class="ref-hint">No active products found for this store.</p>'}
      </fieldset>
      <fieldset class="ref-fieldset" data-scope="category" ${applies === 'category' ? '' : 'hidden'}><legend>Eligible categories</legend>
        ${catalog.categories.length ? `<div class="ref-check-list">${catalog.categories.map((cat) => `<label class="ref-check"><input type="checkbox" name="category_ids" value="${esc(cat.category_id)}" ${selectedCategories.has(String(cat.category_id)) ? 'checked' : ''}> ${esc(cat.name)}</label>`).join('')}</div>` : '<p class="ref-hint">No categories found for this store.</p>'}
      </fieldset>
      <p class="ref-form-error" id="ref-campaign-error" role="alert" hidden></p>
    </form>`;
  }

  function openCampaignEditor(campaign) {
    if (!state.merchants.length && !state.isAdmin) {
      toast('Select a store before creating a campaign.', 'warn');
      return;
    }
    ensure('catalog', loadCatalog, { force: true }).catch(() => ({ products: [], categories: [] })).then((catalog) => {
      state.cache.catalog = catalog;
      if (state.destroyed) return;
      const overlay = openModal(campaign ? `Edit campaign · ${campaign.name}` : 'New referral campaign',
        campaignEditorMarkup(campaign),
        `<button type="button" class="ref-btn ref-btn--soft" data-action="close-modal">Cancel</button>
         <button type="submit" form="ref-campaign-form" class="ref-btn ref-btn--primary">${campaign ? 'Save changes' : 'Create campaign'}</button>`);
      const form = overlay.querySelector('#ref-campaign-form');
      const errorEl = overlay.querySelector('#ref-campaign-error');
      const applies = form.querySelector('[name="applies_to"]');
      const syncScope = () => form.querySelectorAll('[data-scope]').forEach((fieldset) => { fieldset.hidden = fieldset.dataset.scope !== applies.value; });
      applies.addEventListener('change', syncScope, { signal });
      form.addEventListener('submit', (eventObj) => {
        eventObj.preventDefault();
        errorEl.hidden = true;
        const value = (name) => String(form.elements[name]?.value ?? '').trim();
        const merchantId = campaign ? String(campaign.merchant_id) : value('merchant_id');
        if (!UUID_RE.test(merchantId) || !canManage(merchantId)) { errorEl.textContent = 'Select a store you can manage.'; errorEl.hidden = false; return; }
        const name = value('name');
        if (name.length < 2 || name.length > 120) { errorEl.textContent = 'Enter a campaign name between 2 and 120 characters.'; errorEl.hidden = false; return; }
        const rewardType = value('reward_type');
        if (rewardType === 'fixed' && !state.caps.campaign.fixed_commission_kobo) { errorEl.textContent = 'Fixed rewards require the additive fixed_commission_kobo column.'; errorEl.hidden = false; return; }
        const rewardValue = Number(value('reward_value'));
        if (!Number.isFinite(rewardValue) || rewardValue <= 0) { errorEl.textContent = 'Enter a reward value greater than zero.'; errorEl.hidden = false; return; }
        if (rewardType === 'percentage' && rewardValue > 100) { errorEl.textContent = 'Commission percentage cannot exceed 100%.'; errorEl.hidden = false; return; }
        const customerDiscount = Number(value('customer_discount') || '0');
        if (!Number.isFinite(customerDiscount) || customerDiscount < 0 || customerDiscount > 100) { errorEl.textContent = 'Customer discount must be between 0 and 100%.'; errorEl.hidden = false; return; }
        const minOrder = inputToKobo(value('min_order') || '0');
        if (minOrder === null) { errorEl.textContent = 'Minimum order must be a valid amount.'; errorEl.hidden = false; return; }
        const maxRaw = value('max_commission');
        const maxCommission = maxRaw ? inputToKobo(maxRaw) : null;
        if (maxRaw && (!maxCommission || maxCommission <= 0)) { errorEl.textContent = 'Maximum commission must be greater than zero.'; errorEl.hidden = false; return; }
        const startsAt = value('starts_at');
        const endsAt = value('ends_at');
        const start = startsAt ? new Date(startsAt) : null;
        const end = endsAt ? new Date(endsAt) : null;
        if (start && Number.isNaN(start.getTime())) { errorEl.textContent = 'Start date is invalid.'; errorEl.hidden = false; return; }
        if (end && Number.isNaN(end.getTime())) { errorEl.textContent = 'End date is invalid.'; errorEl.hidden = false; return; }
        if (start && end && end <= start) { errorEl.textContent = 'End date must be after the start date.'; errorEl.hidden = false; return; }
        const appliesTo = value('applies_to');
        const productIds = Array.from(form.querySelectorAll('input[name="product_ids"]:checked')).map((el) => el.value).filter((v) => UUID_RE.test(v));
        const categoryIds = Array.from(form.querySelectorAll('input[name="category_ids"]:checked')).map((el) => el.value).filter((v) => UUID_RE.test(v));
        if (appliesTo === 'product' && !productIds.length) { errorEl.textContent = 'Select at least one eligible product.'; errorEl.hidden = false; return; }
        if (appliesTo === 'category' && !categoryIds.length) { errorEl.textContent = 'Select at least one eligible category.'; errorEl.hidden = false; return; }

        const payload = {
          merchant_id: merchantId,
          name,
          description: value('description') || null,
          commission_bps: rewardType === 'percentage' ? Math.round(rewardValue * 100) : 0,
          customer_discount_bps: Math.round(customerDiscount * 100),
          max_commission_kobo: maxCommission,
          min_order_kobo: minOrder,
          applies_to: appliesTo,
          product_ids: appliesTo === 'product' ? productIds : [],
          category_ids: appliesTo === 'category' ? categoryIds : [],
          is_active: Boolean(form.elements.is_active?.checked),
          starts_at: start ? start.toISOString() : new Date().toISOString(),
          expires_at: end ? end.toISOString() : null,
          updated_at: new Date().toISOString(),
        };
        if (state.caps.campaign.fixed_commission_kobo) payload.fixed_commission_kobo = rewardType === 'fixed' ? inputToKobo(String(rewardValue)) : null;
        if (!campaign) payload.created_by = uid;
        const usageLimitRaw = value('usage_limit');
        const usageLimit = usageLimitRaw ? Number(usageLimitRaw) : null;
        if (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1)) { errorEl.textContent = 'Code usage limit must be at least 1.'; errorEl.hidden = false; return; }

        const submit = async () => {
          const btn = overlay.querySelector('[type="submit"]');
          if (btn) btn.disabled = true;
          try {
            let saved;
            if (campaign) {
              const scope = state.isAdmin ? '' : `&merchant_id=eq.${encodeURIComponent(String(campaign.merchant_id))}`;
              saved = (await rest(`merchant_referral_campaigns?campaign_id=eq.${encodeURIComponent(campaign.campaign_id)}${scope}`, {
                method: 'PATCH', body: payload, prefer: 'return=representation',
              }))?.[0];
            } else {
              saved = (await rest('merchant_referral_campaigns', { method: 'POST', body: payload, prefer: 'return=representation' }))?.[0];
            }
            if (!campaign && saved?.campaign_id) {
              try {
                const generated = await rpc('generate_referral_code', {
                  p_campaign_id: saved.campaign_id,
                  p_referrer_user_id: uid,
                  p_referrer_type: 'merchant',
                  p_referrer_merchant_id: merchantId,
                });
                if (generated && generated.success === false) {
                  toast(`Campaign created, but the first code could not be generated: ${generated.error || 'unknown error'}.`, 'warn');
                }
                // The existing RPC has no limit parameter; apply the optional
                // per-code limit directly to the generated row when requested.
                if (usageLimit && generated?.referral_code_id) {
                  try {
                    await rest(`referral_codes?referral_code_id=eq.${encodeURIComponent(generated.referral_code_id)}`, {
                      method: 'PATCH', body: { usage_limit: usageLimit }, prefer: 'return=representation',
                    });
                  } catch (_) {
                    toast('Code created, but its usage limit could not be saved.', 'warn');
                  }
                }
              } catch (codeErr) {
                toast(`Campaign created, but the first code could not be generated: ${normalizeError(codeErr)}`, 'warn');
              }
            }
            closeModal();
            invalidate('campaigns', 'codes', 'attributions', 'ledger');
            await renderActiveSection();
            toast(campaign ? 'Campaign updated.' : 'Campaign created.', 'success');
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

  /* ---------------------------- actions ---------------------------- */

  async function copyLink(code) {
    const link = shareLink(code);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        toast('Referral link copied.', 'success');
        return;
      }
    } catch (_) { /* fall through to manual selection */ }
    const input = container.querySelector('#ref-share-link') || document.activeElement;
    if (input && typeof input.select === 'function') {
      input.select();
      toast('Link selected — copy it with your keyboard.', 'info');
    } else {
      toast(`Copy this link: ${link}`, 'info');
    }
  }

  async function webShare() {
    const code = activeCustomerCode();
    if (!code || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({ title: 'Join me on GOKEYA', text: 'Use my referral link on GOKEYA', url: shareLink(code.code) });
    } catch (err) {
      if (err?.name !== 'AbortError') toast('Sharing was not completed.', 'warn');
    }
  }

  async function generateCode(campaignId, forSelf = false) {
    const campaign = (state.cache.campaigns || []).find((c) => String(c.campaign_id) === String(campaignId));
    if (!campaign) return;
    if (!canManage(campaign.merchant_id) && !forSelf) { toast('You cannot manage codes for that campaign.', 'danger'); return; }
    try {
      const result = await rpc('generate_referral_code', {
        p_campaign_id: campaign.campaign_id,
        p_referrer_user_id: uid,
        p_referrer_type: forSelf ? 'customer' : 'merchant',
        p_referrer_merchant_id: forSelf ? null : campaign.merchant_id,
      });
      if (result && result.success === false) throw new Error(result.error || 'Code could not be generated.');
      invalidate('codes');
      await renderActiveSection();
      toast(result?.code ? `Code ${result.code} created.` : 'Referral code created.', 'success');
    } catch (err) { toast(normalizeError(err), 'danger'); }
  }

  function openReview(attributionId, action) {
    const attr = (state.cache.attributions || []).find((a) => String(a.attribution_id) === String(attributionId));
    if (!attr || !state.isAdmin) return;
    const labels = { approve: 'Approve commission', reject: 'Reject commission', reverse: 'Reverse commission' };
    const body = `<form id="ref-review-form" class="ref-form" novalidate>
      <p class="ref-hint">Attribution <code>${esc(shortId(attr.attribution_id))}</code> · ${esc(money(attr.commission_kobo))} · current status ${esc(statusInfo(attr.status).label)}.</p>
      <label class="ref-field"><span>Reason ${action !== 'approve' ? '<em>*</em>' : '(optional)'}</span>
        <textarea name="reason" rows="3" maxlength="500" placeholder="Explain this decision"></textarea></label>
      ${state.caps.audit ? '' : notice('The audit table is not available. This action will use the core RPC and will not be logged here.', 'warn')}
      <p class="ref-form-error" id="ref-review-error" role="alert" hidden></p>
    </form>`;
    const overlay = openModal(labels[action] || 'Review commission', body,
      `<button type="button" class="ref-btn ref-btn--soft" data-action="close-modal">Cancel</button>
       <button type="submit" form="ref-review-form" class="ref-btn ref-btn--primary">Confirm ${esc((labels[action] || 'review').toLowerCase())}</button>`);
    const form = overlay.querySelector('#ref-review-form');
    const errorEl = overlay.querySelector('#ref-review-error');
    form.addEventListener('submit', (eventObj) => {
      eventObj.preventDefault();
      errorEl.hidden = true;
      const reason = String(form.elements.reason?.value || '').trim();
      if (action !== 'approve' && !reason) { errorEl.textContent = 'A reason is required for this action.'; errorEl.hidden = false; return; }
      const run = async () => {
        const btn = overlay.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        let audited = false;
        try {
          try {
            await rpc('admin_review_referral_commission', {
              p_attribution_id: attr.attribution_id, p_action: action.toUpperCase(), p_reason: reason || null,
            });
            audited = true;
          } catch (rpcErr) {
            if (!isMissingRpc(rpcErr)) throw rpcErr;
            // Fallback to the core RPCs deployed in migration 0017.
            if (action === 'approve') await rpc('approve_referral_commission', { p_attribution_id: attr.attribution_id });
            else if (action === 'reject') await rpc('reject_referral_commission', { p_attribution_id: attr.attribution_id, p_reason: reason });
            else await rpc('reverse_referral_commission', { p_attribution_id: attr.attribution_id, p_reason: reason });
          }
          closeModal();
          invalidate('attributions', 'ledger', 'orders', 'order_events', 'audit');
          await renderActiveSection();
          toast(audited ? 'Decision recorded and audited.' : 'Decision recorded (audit RPC unavailable).', audited ? 'success' : 'warn');
        } catch (err) {
          errorEl.textContent = normalizeError(err);
          errorEl.hidden = false;
          if (btn) btn.disabled = false;
        }
      };
      run();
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
    } else if (action === 'goto-ledger') {
      state.section = 'ledger';
      syncNav();
      renderActiveSection();
    } else if (action === 'copy-link') {
      const code = activeCustomerCode();
      if (code) copyLink(code.code);
    } else if (action === 'web-share') {
      webShare();
    } else if (action === 'generate-my-code') {
      const select = container.querySelector('#ref-code-campaign');
      if (!select?.value) { toast('Select a campaign first.', 'warn'); return; }
      generateCode(select.value, true);
    } else if (action === 'new-campaign') {
      openCampaignEditor(null);
    } else if (action.startsWith('edit-campaign:')) {
      const found = (state.cache.campaigns || []).find((c) => String(c.campaign_id) === action.slice('edit-campaign:'.length));
      if (found) openCampaignEditor(found);
    } else if (action.startsWith('generate-code:')) {
      generateCode(action.slice('generate-code:'.length));
    } else if (action.startsWith('copy-code:')) {
      copyLink(action.slice('copy-code:'.length));
    } else if (action.startsWith('review-approve:')) {
      openReview(action.slice('review-approve:'.length), 'approve');
    } else if (action.startsWith('review-reject:')) {
      openReview(action.slice('review-reject:'.length), 'reject');
    } else if (action.startsWith('review-reverse:')) {
      openReview(action.slice('review-reverse:'.length), 'reverse');
    } else if (action === 'close-modal') {
      closeModal();
    }
  }

  function onChange(event) {
    const target = event.target;
    if (target?.matches?.('[data-action="change-store"]')) {
      state.merchantId = target.value;
      invalidate('campaigns', 'codes', 'attributions', 'orders', 'order_events', 'ledger', 'audit', 'catalog');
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

export function renderReferrals(container, ctx) {
  if (!container) throw new Error('renderReferrals requires a container element.');
  return Promise.resolve(createReferrals(container, ctx || {}));
}
