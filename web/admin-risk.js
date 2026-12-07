/*
 * GOKEYA - Admin risk queue and read-only signal detection (self-contained ES module).
 *
 * Public API:
 *   renderAdminRisk(container, ctx) -> controller { destroy(), refresh(), ready }
 *
 * ctx: supabaseUrl, anonKey, navigate?, toast?, escapeHtml?, getUser?, getSession?,
 *      isStaff?(role), staffRoles?: string[], logAudit?(entry)
 *
 * IMPORTANT
 *   A risk signal is an investigation aid, NOT proof of misconduct. Nothing here
 *   auto-penalises a user, merchant or order. A risk_events row is created only
 *   when a staff member explicitly confirms a flag and supplies a reason.
 *   Client-side role checks are advisory; RLS must enforce the same rules.
 *
 * REQUIRED SCHEMA (may not exist yet - the UI degrades with clear empty/error states):
 *   create table public.risk_events (
 *     event_id uuid primary key default gen_random_uuid(),
 *     user_id uuid, merchant_id uuid, order_id uuid,
 *     event_type text not null,
 *     risk_level text not null check (risk_level in ('low','medium','high')),
 *     reason text not null,
 *     status text not null default 'open',
 *     assigned_reviewer uuid,
 *     resolution_notes text,
 *     created_at timestamptz not null default now()
 *   );
 *   create table public.admin_audit_events (...) -- migration 0009; needs INSERT for staff.
 *   Read-only signal sources (already in migrations, if deployed):
 *     payment_intents, orders, user_profiles, referral_codes, referral_attributions,
 *     coupon_redemptions, merchant_coupons, refunds, merchants, orders(delivery_lat/lng).
 *   RLS: SELECT on all signal sources to authenticated staff; SELECT/UPDATE on
 *     risk_events to staff reviewers; INSERT on admin_audit_events append-only.
 *
 *   public.is_staff(required_role text default null) enforces AAL2 + active
 *   account_status. Review actions require admin or kyc_reviewer; support can
 *   read the queue but cannot change it.
 *
 * SIGNAL THRESHOLDS
 *   Defaults are listed in THRESHOLDS below. They are heuristic starting points,
 *   not evidence. Every scan is read-only, bounded by a row limit, and reports
 *   its sample size so staff can judge coverage.
 */

const SESSION_KEY = 'paxi-auth-session';

const THRESHOLDS = {
  failedPaymentsPerCustomer: 3,
  checkoutsPerUserPerHour: 5,
  refundsPerCustomer: 2,
  couponUsesPerCustomer: 1, // compared with the coupon's per_customer_limit
  accountsPerPhone: 2,
  accountsPerEmailDomain: 3,
  deliveryDistanceKm: 100,
  sampleLimit: 500,
};

const LEVELS = ['low', 'medium', 'high'];
const EVENT_STATUSES = ['open', 'investigating', 'resolved', 'rejected'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ICONS = {
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M3 12h18"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  flag: '<path d="M4 21V4M4 4h13l-2 4 2 4H4"/>',
};

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function normalizeError(err) {
  if (err?.code === 'AUTH') return err.message;
  if (err?.status === 404 || err?.status === 400 || /42P01|42703|does not exist|schema cache/i.test(String(err?.message || ''))) {
    return 'A required table or column is not deployed yet. See the schema note in this module header.';
  }
  return err?.message || 'Something went wrong. Please try again.';
}

function shortId(value) {
  const str = String(value || '');
  return str ? `${str.slice(0, 8)}…` : '—';
}

function titleCase(value) {
  return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value, withTime = true) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-NG', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

function maskPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 4 ? `•••• ${digits.slice(-4)}` : '—';
}

function emailDomain(value) {
  const str = String(value || '');
  const at = str.lastIndexOf('@');
  return at > 0 ? str.slice(at + 1).toLowerCase() : '';
}

function hasCoord(lat, lng) {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return false;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

function inFilter(ids) {
  const clean = [...new Set(ids.filter((id) => UUID_RE.test(String(id))))];
  return clean.length ? `in.(${clean.join(',')})` : '';
}

function toneForLevel(level) {
  return level === 'high' ? 'danger' : level === 'medium' ? 'warn' : 'info';
}

/** Haversine distance in km, using only coordinates returned by the database. */
function distanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (n) => (n * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function createRiskController(container, ctx = {}) {
  const base = String(ctx.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(ctx.anonKey || '');
  const esc = (value) => {
    if (typeof ctx.escapeHtml === 'function') {
      try { return String(ctx.escapeHtml(value)); } catch (_) { /* fall through */ }
    }
    return fallbackEscape(value);
  };
  const toast = (message, type = 'info') => {
    if (typeof ctx.toast === 'function') {
      try { ctx.toast(message, type); return; } catch (_) { /* fall through */ }
    }
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA risk]', message);
  };

  function session() {
    try { if (typeof ctx.getSession === 'function' && ctx.getSession()?.access_token) return ctx.getSession(); }
    catch (_) { /* fall through */ }
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SESSION_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.access_token ? parsed : null;
    } catch (_) { return null; }
  }

  function actorId() {
    try {
      const user = typeof ctx.getUser === 'function' && ctx.getUser();
      if (user?.id) return user.id;
    } catch (_) { /* fall through */ }
    return session()?.user?.id || '';
  }

  async function rest(path, { method = 'GET', body, prefer } = {}) {
    const token = session()?.access_token;
    if (!token) throw Object.assign(new Error('Your session has expired. Sign in again with MFA.'), { code: 'AUTH' });
    const headers = {
      apikey: anonKey, Authorization: `Bearer ${token}`,
      Accept: 'application/json', 'Content-Type': 'application/json',
    };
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
      throw err;
    }
    return payload;
  }

  async function rpc(name, params = {}) {
    const token = session()?.access_token;
    if (!token) throw Object.assign(new Error('Your session has expired. Sign in again.'), { code: 'AUTH' });
    let response;
    try {
      response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(params),
      });
    } catch (_) {
      throw new Error('Could not reach GOKEYA. Check your connection and try again.');
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) throw new Error(payload?.message || `Permission check failed (${response.status})`);
    return payload;
  }

  async function audit(action, entityType, entityId, metadata = {}) {
    const entry = {
      actor_user_id: actorId(), action, entity_type: entityType,
      entity_id: entityId ? String(entityId) : null, metadata,
    };
    if (typeof ctx.logAudit === 'function') { await ctx.logAudit(entry); return; }
    await rest('admin_audit_events', { method: 'POST', body: entry, prefer: 'return=minimal' });
  }

  const state = {
    destroyed: false,
    loading: true,
    permissions: null,
    authError: '',
    events: [],
    profiles: new Map(),
    filters: { status: '', level: '', type: '' },
    form: null,          // { mode: 'assign'|'reject'|'resolve'|'confirm', id, flag }
    signals: null,       // null = never scanned
    scanning: false,
    signalsError: '',
    error: '',
    lastSync: null,
  };

  const icon = (name, extra = '') => `<svg class="ark-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.shield}</svg>`;
  const chip = (label, tone = 'info') => `<span class="ark-chip ark-chip--${['info', 'success', 'warn', 'danger', 'muted'].includes(tone) ? tone : 'muted'}">${esc(label)}</span>`;
  const field = (label, value) => `<div class="ark-field"><span>${esc(label)}</span><strong>${esc(value === null || value === undefined || value === '' ? '—' : value)}</strong></div>`;

  /* --------------------------- permissions ------------------------- */

  async function probeStaff(role) {
    try {
      const value = await rpc('is_staff', role ? { required_role: role } : {});
      return value === true || value === 'true';
    } catch (err) {
      if (typeof ctx.isStaff === 'function') {
        try { return Boolean(ctx.isStaff(role || null)); } catch (_) { /* fall through */ }
      }
      if (Array.isArray(ctx.staffRoles)) {
        const roles = ctx.staffRoles.map((r) => String(r).toLowerCase());
        return role ? roles.includes(String(role).toLowerCase()) || roles.includes('admin') : roles.length > 0;
      }
      throw err;
    }
  }

  async function loadPermissions() {
    const keys = [['staff', null], ['admin', 'admin'], ['reviewer', 'kyc_reviewer']];
    const settled = await Promise.all(keys.map(async ([key, role]) => {
      try { return [key, await probeStaff(role)]; }
      catch (err) { return [key, null, normalizeError(err)]; }
    }));
    const perms = {};
    settled.forEach(([key, value]) => { perms[key] = value; });
    if (!settled.some(([, value]) => value !== null)) {
      state.authError = settled.find(([, , message]) => message)?.[2] || 'Staff permissions could not be verified.';
      return null;
    }
    if (!perms.staff) return perms;
    return { staff: true, review: perms.reviewer === true || perms.admin === true };
  }

  /* ------------------------------ loaders -------------------------- */

  async function loadProfiles(ids) {
    const filter = inFilter(ids);
    if (!filter) return;
    let rows;
    try {
      rows = await rest(`user_profiles?user_id=${filter}&select=user_id,full_name,display_name,email,phone_number&limit=200`);
    } catch (_) { return; }
    (Array.isArray(rows) ? rows : []).forEach((row) => state.profiles.set(row.user_id, row));
  }

  async function refresh() {
    if (state.destroyed) return;
    state.loading = true;
    state.error = '';
    render();
    try {
      const rows = await rest('risk_events?select=*&order=created_at.desc&limit=300');
      state.events = Array.isArray(rows) ? rows : [];
      await loadProfiles([
        ...state.events.map((e) => e.user_id),
        ...state.events.map((e) => e.assigned_reviewer),
      ]);
      state.lastSync = new Date();
    } catch (err) {
      state.events = [];
      state.error = normalizeError(err);
    } finally {
      state.loading = false;
      render();
    }
  }

  /* -------------------------- read-only signals -------------------- */

  async function fetchSet(paths) {
    const results = await Promise.all(paths.map(async (path) => {
      try {
        const rows = await rest(`${path}&limit=${THRESHOLDS.sampleLimit}`);
        return Array.isArray(rows) ? rows : [];
      } catch (_) { return null; }
    }));
    return results;
  }

  function signalResult(id, title, rows, flags, note = '') {
    return {
      id, title, flags,
      available: rows.every((set) => set !== null),
      sampleSize: rows.reduce((sum, set) => sum + (Array.isArray(set) ? set.length : 0), 0),
      note,
    };
  }

  async function detectFailedPayments() {
    const [payments, orders] = await fetchSet([
      'payment_intents?select=order_id,status,created_at&status=eq.failed',
      'orders?select=order_id,customer_user_id,merchant_id,public_reference&status=in.(pending_payment,payment_failed)',
    ]);
    if (!payments || !orders) return signalResult('repeated_failed_payments', 'Repeated failed payments', [payments, orders], [], 'Requires payment_intents and orders.');
    const orderById = new Map(orders.map((o) => [o.order_id, o]));
    const counts = new Map();
    payments.forEach((p) => {
      const order = orderById.get(p.order_id);
      const key = order?.customer_user_id || p.order_id;
      if (!key) return;
      const current = counts.get(key) || { count: 0, refs: [], orders: [] };
      current.count += 1;
      if (order) {
        current.refs.push({ user_id: order.customer_user_id, merchant_id: order.merchant_id, order_id: order.order_id });
        current.orders.push(order.public_reference || shortId(order.order_id));
      }
      counts.set(key, current);
    });
    const flags = [...counts.entries()]
      .filter(([, value]) => value.count >= THRESHOLDS.failedPaymentsPerCustomer)
      .map(([key, value]) => ({
        key: `fp:${key}`, signalId: 'repeated_failed_payments', title: 'Repeated failed payment attempts',
        level: value.count >= 6 ? 'high' : 'medium', count: value.count,
        detail: `${value.count} failed payment intent(s) recorded. Orders: ${value.orders.slice(0, 3).join(', ')}.`,
        refs: value.refs[0] || {}, evidence: `customer=${shortId(key)}; failed_intents=${value.count}`,
      }));
    return signalResult('repeated_failed_payments', 'Repeated failed payments', [payments, orders], flags, `Flag threshold: ${THRESHOLDS.failedPaymentsPerCustomer} failed intents per customer. Payment retries can be innocent.`);
  }

  async function detectCheckoutFrequency() {
    const [orders] = await fetchSet(['orders?select=order_id,customer_user_id,public_reference,created_at']);
    if (!orders) return signalResult('unusual_checkout_frequency', 'Unusual checkout frequency', [orders], []);
    const buckets = new Map();
    orders.forEach((o) => {
      if (!o.customer_user_id || !o.created_at) return;
      const hour = String(o.created_at).slice(0, 13);
      const key = `${o.customer_user_id}|${hour}`;
      const current = buckets.get(key) || { count: 0, orders: [], refs: {} };
      current.count += 1;
      current.orders.push(o.public_reference || shortId(o.order_id));
      current.refs = { user_id: o.customer_user_id, order_id: o.order_id, merchant_id: o.merchant_id };
      buckets.set(key, current);
    });
    const flags = [...buckets.entries()]
      .filter(([, value]) => value.count >= THRESHOLDS.checkoutsPerUserPerHour)
      .map(([key, value]) => ({
        key: `cf:${key}`, signalId: 'unusual_checkout_frequency', title: 'High checkout frequency',
        level: value.count >= 10 ? 'high' : 'medium', count: value.count,
        detail: `${value.count} order(s) in one UTC hour (${esc(String(key).split('|')[1])}). Sample refs: ${value.orders.slice(0, 3).join(', ')}.`,
        refs: value.refs, evidence: `hour_bucket=${String(key).split('|')[1]}; orders=${value.count}`,
      }));
    return signalResult('unusual_checkout_frequency', 'Unusual checkout frequency', [orders], flags, `Flag threshold: ${THRESHOLDS.checkoutsPerUserPerHour} orders per user per UTC hour. Bulk legitimate buying is possible.`);
  }

  async function detectSelfReferral() {
    const [attributions, codes] = await fetchSet([
      'referral_attributions?select=attribution_id,referred_customer_user_id,referred_customer_email,referred_customer_phone,referral_code_id,order_id',
      'referral_codes?select=referral_code_id,referrer_user_id,code',
    ]);
    if (!attributions || !codes) return signalResult('self_referral', 'Self-referral attempts', [attributions, codes], [], 'Requires referral_attributions and referral_codes.');
    const codeById = new Map(codes.map((c) => [c.referral_code_id, c]));
    await loadProfiles([...codes.map((c) => c.referrer_user_id), ...attributions.map((a) => a.referred_customer_user_id)]);
    const flags = attributions.filter((a) => {
      const code = codeById.get(a.referral_code_id);
      if (!code) return false;
      if (code.referrer_user_id && code.referrer_user_id === a.referred_customer_user_id) return true;
      const referrer = state.profiles.get(code.referrer_user_id);
      const referred = state.profiles.get(a.referred_customer_user_id);
      const samePhone = referrer?.phone_number && referrer.phone_number === (a.referred_customer_phone || referred?.phone_number);
      const sameEmail = referrer?.email && referrer.email === (a.referred_customer_email || referred?.email);
      return Boolean(samePhone || sameEmail);
    }).map((a) => {
      const code = codeById.get(a.referral_code_id);
      return {
        key: `sr:${a.attribution_id}`, signalId: 'self_referral', title: 'Possible self-referral',
        level: 'medium', count: 1,
        detail: `Referral code ${esc(code?.code || shortId(a.referral_code_id))} attributed to the referrer's own identity or contact details.`,
        refs: { user_id: a.referred_customer_user_id, order_id: a.order_id },
        evidence: `attribution=${shortId(a.attribution_id)}; phone=${maskPhone(a.referred_customer_phone)}`,
      };
    });
    return signalResult('self_referral', 'Self-referral attempts', [attributions, codes], flags, 'Match is based on identical user ID, phone or email only. Shared household contact details are not proof.');
  }

  async function detectDuplicateCoupons() {
    const [redemptions, coupons] = await fetchSet([
      'coupon_redemptions?select=redemption_id,coupon_id,customer_user_id,order_id,created_at',
      'merchant_coupons?select=coupon_id,code,merchant_id,per_customer_limit',
    ]);
    if (!redemptions || !coupons) return signalResult('duplicate_coupon_usage', 'Duplicate coupon usage', [redemptions, coupons], [], 'Requires coupon_redemptions and merchant_coupons.');
    const couponById = new Map(coupons.map((c) => [c.coupon_id, c]));
    const groups = new Map();
    redemptions.forEach((r) => {
      const key = `${r.coupon_id}|${r.customer_user_id || r.order_id}`;
      const current = groups.get(key) || { count: 0, refs: {}, orders: [] };
      current.count += 1;
      current.refs = { user_id: r.customer_user_id, order_id: r.order_id, merchant_id: couponById.get(r.coupon_id)?.merchant_id };
      current.orders.push(shortId(r.order_id));
      groups.set(key, current);
    });
    const flags = [...groups.entries()].filter(([key, value]) => {
      const limit = Number(couponById.get(String(key).split('|')[0])?.per_customer_limit ?? THRESHOLDS.couponUsesPerCustomer);
      return value.count > limit;
    }).map(([key, value]) => {
      const coupon = couponById.get(String(key).split('|')[0]);
      return {
        key: `dc:${key}`, signalId: 'duplicate_coupon_usage', title: 'Coupon limit exceeded',
        level: 'medium', count: value.count,
        detail: `${value.count} redemption(s) against a per-customer limit of ${Number(coupon?.per_customer_limit ?? THRESHOLDS.couponUsesPerCustomer)} for code ${esc(coupon?.code || 'unknown')}.`,
        refs: value.refs, evidence: `orders=${value.orders.slice(0, 5).join(',')}`,
      };
    });
    return signalResult('duplicate_coupon_usage', 'Duplicate coupon usage', [redemptions, coupons], flags, 'Compared with each coupon\'s recorded per_customer_limit. Above-limit use may be authorised by staff.');
  }

  async function detectRefundPatterns() {
    const [refunds, orders] = await fetchSet([
      'refunds?select=refund_id,order_id,amount_kobo,reason,status,requested_at',
      'orders?select=order_id,customer_user_id,merchant_id,public_reference',
    ]);
    if (!refunds || !orders) return signalResult('unusual_refund_patterns', 'Unusual refund patterns', [refunds, orders], [], 'Requires refunds and orders.');
    const orderById = new Map(orders.map((o) => [o.order_id, o]));
    const groups = new Map();
    refunds.forEach((r) => {
      const order = orderById.get(r.order_id);
      const key = order?.customer_user_id || r.order_id;
      const current = groups.get(key) || { count: 0, total: 0, refs: {} };
      current.count += 1;
      current.total += Number(r.amount_kobo) || 0;
      current.refs = { user_id: order?.customer_user_id, order_id: r.order_id, merchant_id: order?.merchant_id };
      groups.set(key, current);
    });
    const flags = [...groups.entries()]
      .filter(([, value]) => value.count >= THRESHOLDS.refundsPerCustomer)
      .map(([key, value]) => ({
        key: `rf:${key}`, signalId: 'unusual_refund_patterns', title: 'Repeated refunds',
        level: value.count >= 4 ? 'high' : 'medium', count: value.count,
        detail: `${value.count} refund record(s) for one customer. Total amount: ₦${(value.total / 100).toLocaleString('en-NG')}.`,
        refs: value.refs, evidence: `customer=${shortId(key)}; refunds=${value.count}`,
      }));
    return signalResult('unusual_refund_patterns', 'Unusual refund patterns', [refunds, orders], flags, `Flag threshold: ${THRESHOLDS.refundsPerCustomer} refund records per customer. Legitimate returns are common.`);
  }

  async function detectSharedAccounts() {
    const [profiles] = await fetchSet(['user_profiles?select=user_id,full_name,email,phone_number,account_status,created_at']);
    if (!profiles) return signalResult('shared_identity', 'Accounts sharing phone / email domain', [profiles], []);
    const byPhone = new Map();
    const byDomain = new Map();
    profiles.forEach((p) => {
      const phone = String(p.phone_number || '').replace(/\D/g, '');
      const domain = emailDomain(p.email);
      if (phone) {
        const list = byPhone.get(phone) || [];
        list.push(p);
        byPhone.set(phone, list);
      }
      if (domain) {
        const list = byDomain.get(domain) || [];
        list.push(p);
        byDomain.set(domain, list);
      }
    });
    const flags = [];
    [...byPhone.entries()].filter(([, list]) => list.length >= THRESHOLDS.accountsPerPhone).forEach(([phone, list]) => {
      flags.push({
        key: `sh:p:${phone}`, signalId: 'shared_identity', title: 'Accounts sharing a phone number',
        level: 'medium', count: list.length,
        detail: `${list.length} account(s) share phone ${maskPhone(phone)}.`,
        refs: { user_id: list[0].user_id }, evidence: `accounts=${list.length}; phone=${maskPhone(phone)}`,
      });
    });
    [...byDomain.entries()].filter(([, list]) => list.length >= THRESHOLDS.accountsPerEmailDomain).forEach(([domain, list]) => {
      flags.push({
        key: `sh:d:${domain}`, signalId: 'shared_identity', title: 'Accounts sharing an email domain',
        level: 'low', count: list.length,
        detail: `${list.length} account(s) use the email domain ${esc(domain)}.`,
        refs: { user_id: list[0].user_id },
        evidence: `accounts=${list.length}; domain=${domain}`,
      });
    });
    return signalResult('shared_identity', 'Accounts sharing phone / email domain', [profiles], flags,
      `Thresholds: ${THRESHOLDS.accountsPerPhone} accounts per phone, ${THRESHOLDS.accountsPerEmailDomain} per email domain. Shared domains (e.g. webmail) are expected; no full email or phone is shown.`);
  }

  async function detectLocationInconsistency() {
    if (!state.permissions?.precise) {
      return {
        id: 'location_inconsistency', title: 'Order / delivery location inconsistency',
        flags: [], available: false, sampleSize: 0,
        note: 'Requires admin location permission; merchant coordinates are sensitive.',
      };
    }
    const [orders, merchants] = await fetchSet([
      'orders?select=order_id,customer_user_id,merchant_id,public_reference,delivery_lat,delivery_lng&delivery_lat=not.is.null',
      'merchants?select=merchant_id,business_name,lat,lng',
    ]);
    if (!orders || !merchants) return signalResult('location_inconsistency', 'Order / delivery location inconsistency', [orders, merchants], [], 'Requires order delivery coordinates and merchant coordinates.');
    const merchantById = new Map(merchants.map((m) => [m.merchant_id, m]));
    const flags = [];
    orders.forEach((o) => {
      const m = merchantById.get(o.merchant_id);
      if (!m || !hasCoord(m.lat, m.lng) || !hasCoord(o.delivery_lat, o.delivery_lng)) return;
      const km = distanceKm(o.delivery_lat, o.delivery_lng, m.lat, m.lng);
      if (km > THRESHOLDS.deliveryDistanceKm) {
        flags.push({
          key: `li:${o.order_id}`, signalId: 'location_inconsistency', title: 'Delivery far from merchant location',
          level: 'low', count: 1,
          detail: `Recorded delivery point is ${km.toFixed(0)} km from the merchant's recorded business location for order ${esc(o.public_reference || shortId(o.order_id))}.`,
          refs: { user_id: o.customer_user_id, merchant_id: o.merchant_id, order_id: o.order_id },
          evidence: `distance_km=${km.toFixed(1)}; threshold=${THRESHOLDS.deliveryDistanceKm}`,
        });
      }
    });
    return signalResult('location_inconsistency', 'Order / delivery location inconsistency', [orders, merchants], flags, `Flag threshold: > ${THRESHOLDS.deliveryDistanceKm} km between recorded points. Business addresses and long-distance delivery are legitimate.`);
  }

  async function detectMerchantIrregularities() {
    const [merchants] = await fetchSet(['merchants?select=merchant_id,business_name,verification_status,state,lga,business_address,lat,lng,location_status,location_verified_at']);
    if (!merchants) return signalResult('merchant_irregularity', 'Merchant irregularities', [merchants], []);
    const flags = merchants.filter((m) => {
      const approved = String(m.verification_status || '') === 'approved';
      const noAddress = !String(m.business_address || '').trim();
      const noCoords = !hasCoord(m.lat, m.lng);
      const badLocation = ['unverified', 'mismatch', 'failed'].includes(String(m.location_status || '').toLowerCase());
      return approved && (noAddress || noCoords || badLocation);
    }).map((m) => {
      const reasons = [];
      if (!String(m.business_address || '').trim()) reasons.push('missing address');
      if (!hasCoord(m.lat, m.lng)) reasons.push('missing coordinates');
      const loc = String(m.location_status || '').toLowerCase();
      if (['unverified', 'mismatch', 'failed'].includes(loc)) reasons.push(`location_status=${loc}`);
      return {
        key: `mi:${m.merchant_id}`, signalId: 'merchant_irregularity', title: 'Verified merchant with incomplete location record',
        level: 'low', count: 1,
        detail: `${esc(m.business_name || shortId(m.merchant_id))}: ${esc(reasons.join(', '))}.`,
        refs: { merchant_id: m.merchant_id }, evidence: reasons.join('; '),
      };
    });
    return signalResult('merchant_irregularity', 'Merchant irregularities', [merchants], flags, 'Flags are data-quality prompts for review, not findings of fraud.');
  }

  const DETECTORS = [
    detectFailedPayments, detectCheckoutFrequency, detectSelfReferral, detectDuplicateCoupons,
    detectRefundPatterns, detectSharedAccounts, detectLocationInconsistency, detectMerchantIrregularities,
  ];

  async function runSignals() {
    if (state.destroyed || state.scanning) return;
    state.scanning = true;
    state.signalsError = '';
    render();
    try {
      const settled = await Promise.all(DETECTORS.map(async (fn) => {
        try { return await fn(); }
        catch (err) { return { id: fn.name, title: titleCase(fn.name.replace('detect', '')), flags: [], available: false, sampleSize: 0, note: normalizeError(err) }; }
      }));
      // Refresh profiles loaded during detection without wiping the queue.
      state.signals = settled;
    } catch (err) {
      state.signalsError = normalizeError(err);
    } finally {
      state.scanning = false;
      render();
    }
  }

  /* ------------------------------ actions -------------------------- */

  async function createEvent(flag, reason) {
    const actor = actorId();
    if (!actor) { toast('Your session has no user ID, so this action cannot be audited.', 'error'); return false; }
    const body = {
      event_type: flag.signalId,
      risk_level: LEVELS.includes(flag.level) ? flag.level : 'low',
      reason: `${reason.trim()}\nEvidence (read-only signal): ${flag.evidence}`,
      status: 'open',
      assigned_reviewer: null,
      resolution_notes: null,
      user_id: flag.refs.user_id || null,
      merchant_id: flag.refs.merchant_id || null,
      order_id: flag.refs.order_id || null,
    };
    let created;
    try {
      created = await rest('risk_events', { method: 'POST', body, prefer: 'return=representation' });
    } catch (err) {
      toast(`Could not create the risk event: ${normalizeError(err)}`, 'error');
      return false;
    }
    try {
      await audit('create_risk_event', 'risk_event', created?.[0]?.event_id || null, {
        signal: flag.signalId, surface: 'admin-risk', source: 'staff_confirmation',
      });
    } catch (err) {
      toast('Risk event created, but the audit write failed. Escalate to an administrator.', 'error');
    }
    state.form = null;
    toast('Risk event created for investigation. No action was taken against the account.', 'success');
    await refresh();
    return true;
  }

  async function updateEvent(event, mode, notes) {
    const actor = actorId();
    if (!actor) { toast('Your session has no user ID, so this action cannot be audited.', 'error'); return; }
    const status = mode === 'assign' ? 'investigating' : mode === 'resolve' ? 'resolved' : 'rejected';
    const body = {
      status,
      assigned_reviewer: mode === 'assign' ? actor : (event.assigned_reviewer || actor),
      resolution_notes: notes.trim(),
    };
    try {
      await rest(`risk_events?event_id=eq.${encodeURIComponent(event.event_id)}`, {
        method: 'PATCH', body, prefer: 'return=minimal',
      });
    } catch (err) {
      toast(`Could not update the event: ${normalizeError(err)}`, 'error');
      return;
    }
    try {
      await audit(`${mode}_risk_event`, 'risk_event', event.event_id, {
        status, surface: 'admin-risk', reviewer: actor,
      });
    } catch (err) {
      toast('Event updated, but the audit write failed. Escalate to an administrator.', 'error');
    }
    state.form = null;
    toast(`Event marked ${status}.`, 'success');
    await refresh();
  }

  /* -------------------------------- render ------------------------- */

  function skeleton() {
    return `<div class="ark-skeleton-wrap" role="status" aria-label="Loading risk events">
      ${[1, 2, 3].map(() => '<div class="ark-skeleton"><i></i><i></i><i></i></div>').join('')}
    </div>`;
  }

  function filteredEvents() {
    return state.events.filter((e) => (!state.filters.status || e.status === state.filters.status)
      && (!state.filters.level || e.risk_level === state.filters.level)
      && (!state.filters.type || e.event_type === state.filters.type));
  }

  function filterValues(key) {
    return [...new Set(state.events.map((e) => String(e[key] ?? '').trim()).filter(Boolean))].sort();
  }

  function queueMarkup() {
    const rows = filteredEvents();
    const filters = [
      { key: 'status', label: 'Status', values: filterValues('status') },
      { key: 'level', label: 'Risk level', values: filterValues('level') },
      { key: 'type', label: 'Event type', values: filterValues('type') },
    ];
    return `<section class="ark-card">
      <div class="ark-card-head"><div><h2>Investigation queue</h2><p>${rows.length} of ${state.events.length} event(s) in view.</p></div></div>
      <div class="ark-filters">${filters.map((f) => `<label class="ark-filter"><span>${esc(f.label)}</span>
        <select data-filter="${esc(f.key)}"><option value="">All</option>
        ${f.values.map((v) => `<option value="${esc(v)}"${state.filters[f.key] === v ? ' selected' : ''}>${esc(titleCase(v))}</option>`).join('')}
        </select></label>`).join('')}</div>
      ${state.loading ? skeleton() : !state.events.length
        ? `<div class="ark-empty"><strong>No risk events on file.</strong><span>Run the read-only signal scan below and confirm a flag to open an investigation. Nothing is created automatically.</span></div>`
        : !rows.length
          ? `<div class="ark-empty"><strong>No events match these filters.</strong><span>Clear a filter to see the full queue.</span></div>`
          : `<div class="ark-events">${rows.map((e) => eventMarkup(e)).join('')}</div>`}
    </section>`;
  }

  function eventMarkup(e) {
    const reviewer = state.profiles.get(e.assigned_reviewer);
    const isForm = state.form?.id === e.event_id;
    return `<article class="ark-event">
      <div class="ark-event-top">
        <div><span class="ark-eyebrow">${esc(titleCase(e.event_type || 'risk event'))}</span>
          <h3>${esc(e.reason || 'No reason recorded')}</h3></div>
        ${chip(`${titleCase(e.risk_level || 'unknown')} risk`, toneForLevel(e.risk_level))}
        ${chip(titleCase(e.status || 'open'), e.status === 'resolved' ? 'success' : e.status === 'rejected' ? 'muted' : 'warn')}
      </div>
      <div class="ark-field-grid">
        ${field('Event ID', shortId(e.event_id))}
        ${field('Created', formatDate(e.created_at))}
        ${field('User', e.user_id ? shortId(e.user_id) : '—')}
        ${field('Merchant', e.merchant_id ? shortId(e.merchant_id) : '—')}
        ${field('Order', e.order_id ? shortId(e.order_id) : '—')}
        ${field('Reviewer', reviewer ? (reviewer.display_name || reviewer.full_name) : (e.assigned_reviewer ? shortId(e.assigned_reviewer) : 'Unassigned'))}
        ${field('Resolution notes', e.resolution_notes)}
      </div>
      ${isForm ? formMarkup(e) : ''}
      ${state.permissions?.review && !isForm ? `<div class="ark-event-actions">
        <button type="button" class="ark-btn ark-btn--soft" data-action="open-form" data-mode="assign" data-event-id="${esc(e.event_id)}">Assign to me</button>
        <button type="button" class="ark-btn ark-btn--ghost" data-action="open-form" data-mode="reject" data-event-id="${esc(e.event_id)}">Reject</button>
        <button type="button" class="ark-btn ark-btn--primary" data-action="open-form" data-mode="resolve" data-event-id="${esc(e.event_id)}">Resolve</button>
      </div>` : !state.permissions?.review ? `<p class="ark-locked">${icon('shield')} Read-only: reviewer permission is required to change events.</p>` : ''}
    </article>`;
  }

  function formMarkup(event) {
    const mode = state.form?.mode;
    const label = mode === 'assign' ? 'Assignment note (optional)' : mode === 'reject' ? 'Reason for rejection (required)' : 'Resolution notes (required)';
    return `<form class="ark-form" data-form="event-action">
      <label>${esc(label)}<textarea name="notes" rows="3"${mode === 'assign' ? '' : ' required'}></textarea></label>
      <div class="ark-form-actions">
        <button type="submit" class="ark-btn ark-btn--primary">Confirm ${esc(mode)}</button>
        <button type="button" class="ark-btn ark-btn--ghost" data-action="close-form">Cancel</button>
      </div>
      <input type="hidden" name="event_id" value="${esc(event.event_id)}">
      <input type="hidden" name="mode" value="${esc(mode)}">
    </form>`;
  }

  function signalMarkup() {
    const flags = (state.signals || []).flatMap((s) => s.flags || []);
    return `<section class="ark-card ark-signals">
      <div class="ark-card-head"><div><h2>Detect signals</h2>
        <p>Read-only queries over recorded data. Nothing is changed and no risk event is created until you confirm a flag.</p></div>
        <button type="button" class="ark-btn ark-btn--primary" data-action="scan" ${state.scanning ? 'disabled' : ''}>${icon('scan')} ${state.scanning ? 'Scanning…' : 'Run scan'}</button>
      </div>
      <div class="ark-disclaimer" role="note">${icon('shield')}<div><strong>Risk score is an investigation aid, not proof.</strong> Flags are heuristics derived from limited samples. Always review source records and give the subject a fair chance to respond before any decision.</div></div>
      ${state.signalsError ? `<div class="ark-error" role="alert">${esc(state.signalsError)}</div>` : ''}
      ${state.signals === null
        ? `<div class="ark-empty"><strong>No scan has been run.</strong><span>Run a scan to inspect signals. Results are read-only and come from live Supabase rows.</span></div>`
        : `<div class="ark-signal-summary"><strong>${flags.length}</strong><span>flag(s) across ${state.signals.filter((s) => s.available).length} of ${state.signals.length} available signals</span></div>
          ${state.signals.map((signal) => `<article class="ark-signal ${signal.available ? '' : 'is-unavailable'}">
            <div class="ark-signal-head"><h3>${esc(signal.title)}</h3><span>${signal.available ? `${signal.sampleSize} row(s) sampled` : 'Unavailable'}</span></div>
            <p class="ark-signal-note">${esc(signal.note || 'No additional note.')}</p>
            ${signal.flags?.length ? `<ul class="ark-flags">${signal.flags.map((flag) => `<li>
              <div><strong>${esc(flag.title)}</strong><span>${esc(flag.detail)}</span></div>
              ${chip(`${flag.count} record(s)`, toneForLevel(flag.level))}
              ${state.permissions?.review
                ? `<button type="button" class="ark-btn ark-btn--ghost" data-action="confirm-flag" data-key="${esc(flag.key)}">Confirm &amp; create event</button>`
                : `<span class="ark-muted">Reviewer permission required</span>`}
              ${state.form?.mode === 'confirm' && state.form.flag?.key === flag.key ? confirmFormMarkup(flag) : ''}
            </li>`).join('')}</ul>` : `<p class="ark-muted">No flags in the sampled rows.</p>`}
          </article>`).join('')}`}
    </section>`;
  }

  function confirmFormMarkup(flag) {
    return `<form class="ark-form ark-form--inline" data-form="confirm-flag">
      <label>Why are you confirming this flag? (required)
        <textarea name="reason" rows="2" required placeholder="State your independent reason for opening an investigation."></textarea></label>
      <input type="hidden" name="key" value="${esc(flag.key)}">
      <div class="ark-form-actions">
        <button type="submit" class="ark-btn ark-btn--primary">Create risk event</button>
        <button type="button" class="ark-btn ark-btn--ghost" data-action="close-form">Cancel</button>
      </div>
      <p class="ark-fine">Confirming creates a risk_events row for review only. It does not suspend, debit or penalise anyone.</p>
    </form>`;
  }

  function render() {
    if (state.destroyed || !container) return;
    if (!base || !anonKey) {
      container.innerHTML = `<div class="ark-bootstrap-error" role="alert"><strong>Risk checks unavailable</strong><p>This page has not been set up yet. Refresh and try again.</p></div>`;
      return;
    }
    if (state.authError) {
      container.innerHTML = `<div class="ark-bootstrap-error" role="alert"><strong>Staff verification failed</strong><p>${esc(state.authError)}</p><button type="button" class="ark-btn ark-btn--primary" data-action="refresh">Try again</button></div>`;
      return;
    }
    if (state.permissions === null) { container.innerHTML = `<div class="ark-app">${skeleton()}</div>`; return; }
    if (!state.permissions.staff) {
      container.innerHTML = `<div class="ark-bootstrap-error" role="alert"><strong>Staff access required</strong><p>Risk records are restricted to verified staff with an active, MFA-enrolled session.</p></div>`;
      return;
    }

    const counts = {
      open: state.events.filter((e) => e.status === 'open').length,
      investigating: state.events.filter((e) => e.status === 'investigating').length,
      resolved: state.events.filter((e) => e.status === 'resolved').length,
      rejected: state.events.filter((e) => e.status === 'rejected').length,
    };

    container.innerHTML = `<section class="ark-app" aria-label="Admin risk checks">
      <header class="ark-head">
        <div><span class="ark-eyebrow">GOKEYA / TRUST &amp; SAFETY</span><h1>Risk &amp; investigations</h1>
          <p>Review reported events, then confirm read-only signals into investigations when warranted.</p></div>
        <div class="ark-head-actions"><span class="ark-sync">${state.lastSync ? `Synced ${esc(state.lastSync.toLocaleTimeString('en-NG'))}` : 'Not synced yet'}</span>
          <button type="button" class="ark-btn ark-btn--soft" data-action="refresh">${icon('refresh')} Refresh</button></div>
      </header>
      <div class="ark-notice" role="note">${icon('flag')}<div><strong>Investigation aid, not proof.</strong> Risk levels and flags are signals for human review. Never auto-penalise a user or merchant from this screen.</div></div>
      ${state.error ? `<div class="ark-error" role="alert"><strong>Risk events could not be loaded</strong><span>${esc(state.error)}</span></div>` : ''}
      <div class="ark-stats">
        ${EVENT_STATUSES.map((status) => `<div><strong>${counts[status]}</strong><span>${esc(titleCase(status))}</span></div>`).join('')}
      </div>
      <div class="ark-columns"><div class="ark-main">${queueMarkup()}</div><div class="ark-side">${signalMarkup()}</div></div>
    </section>`;
  }

  /* ----------------------------- handlers -------------------------- */

  function findFlag(key) {
    for (const signal of state.signals || []) {
      const flag = (signal.flags || []).find((f) => f.key === key);
      if (flag) return flag;
    }
    return null;
  }

  async function handleClick(event) {
    const target = event.target.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    const action = target.dataset.action;
    if (action === 'refresh') { await refresh(); return; }
    if (action === 'scan') { await runSignals(); return; }
    if (action === 'close-form') { state.form = null; render(); return; }
    if (action === 'open-form') {
      if (!state.permissions?.review) { toast('Reviewer permission required.', 'error'); return; }
      state.form = { mode: target.dataset.mode, id: target.dataset.eventId, flag: null };
      render();
      return;
    }
    if (action === 'confirm-flag') {
      if (!state.permissions?.review) { toast('Reviewer permission required.', 'error'); return; }
      const flag = findFlag(target.dataset.key);
      if (!flag) return;
      state.form = { mode: 'confirm', id: null, flag };
      render();
    }
  }

  async function handleSubmit(event) {
    const form = event.target;
    if (!form?.dataset?.form || !container.contains(form)) return;
    event.preventDefault();
    if (form.dataset.form === 'event-action') {
      const notes = form.elements.notes?.value || '';
      const mode = form.elements.mode?.value;
      const id = form.elements.event_id?.value;
      const eventRow = state.events.find((e) => e.event_id === id);
      if (!eventRow || !['assign', 'reject', 'resolve'].includes(mode)) return;
      if (mode !== 'assign' && !notes.trim()) { toast('A reason is required.', 'error'); return; }
      await updateEvent(eventRow, mode, notes);
      return;
    }
    if (form.dataset.form === 'confirm-flag') {
      const reason = form.elements.reason?.value || '';
      const flag = findFlag(form.elements.key?.value);
      if (!flag) return;
      if (!reason.trim()) { toast('A reason is required to confirm a flag.', 'error'); return; }
      await createEvent(flag, reason);
    }
  }

  function handleChange(event) {
    const key = event.target?.dataset?.filter;
    if (!key) return;
    state.filters[key] = event.target.value || '';
    render();
  }

  container.addEventListener('click', handleClick);
  container.addEventListener('submit', handleSubmit);
  container.addEventListener('change', handleChange);

  const controller = {
    destroy() {
      state.destroyed = true;
      container.removeEventListener('click', handleClick);
      container.removeEventListener('submit', handleSubmit);
      container.removeEventListener('change', handleChange);
    },
    refresh,
  };

  controller.ready = (async () => {
    if (!base || !anonKey) { render(); return controller; }
    state.permissions = await loadPermissions();
    render();
    if (state.permissions?.staff) await refresh();
    return controller;
  })();

  return controller;
}

/** Synchronous controller return; await controller.ready for the first load. */
export function renderAdminRisk(container, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderAdminRisk requires a DOM container element.');
  }
  return createRiskController(container, ctx || {});
}
