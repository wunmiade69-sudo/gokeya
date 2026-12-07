/*
 * GOKEYA - Admin delivery operations (self-contained ES module).
 *
 * Public API:
 *   renderAdminDelivery(container, ctx)            -> controller { destroy(), refresh(), ready }
 *   renderCustomerDeliveryProgress(container, ctx, options) -> controller { destroy(), refresh(), ready }
 *
 * ctx: supabaseUrl, anonKey, navigate?, toast?, escapeHtml?, money?,
 *      getUser?, getSession?,
 *      pollIntervalMs?: number (default 30000; set 0 to disable polling)
 *
 * Legacy schema notes below describe the original scaffold. The authoritative
 * courier contract, privacy guards and end triggers are now in the additive
 * courier migration and docs/gokeya/29-courier-backend.md. In particular,
 * completed is the terminal assignment status, coordinates use latitude /
 * longitude, and only the assigned courier can record package milestones.
 * Customer GPS uses the owner-scoped get_delivery_tracking RPC after consent
 * and collection, not a direct read of location pings.
 * ORIGINAL SCAFFOLD (historical, not migration instructions):
 *   create table public.delivery_assignments (
 *     assignment_id uuid primary key default gen_random_uuid(),
 *     order_id uuid not null references public.orders(order_id),
 *     agent_user_id uuid references auth.users(id),
 *     status text not null default 'assigned'
 *       check (status in ('assigned','accepted','started','in_progress','ended','cancelled')),
 *     created_at timestamptz not null default now(),
 *     accepted_at timestamptz, started_at timestamptz, ended_at timestamptz
 *   );
 *   create table public.delivery_location_pings (
 *     ping_id uuid primary key default gen_random_uuid(),
 *     assignment_id uuid not null references public.delivery_assignments(assignment_id) on delete cascade,
 *     agent_user_id uuid references auth.users(id),
 *     lat double precision not null, lng double precision not null,
 *     captured_at timestamptz not null default now()
 *   );
 *   alter table public.orders add column if not exists delivery_lat double precision;
 *   alter table public.orders add column if not exists delivery_lng double precision;
 *
 * REQUIRED RPCs (documented, not created by this module):
 *   admin_assign_delivery(order_id uuid, agent_user_id uuid) returns delivery_assignments
 *     - security definer; requires public.is_staff('support') / admin; prevents
 *       double-assignment and blocks terminal orders; writes admin_audit_events.
 *   delivery_accept(assignment_id uuid) returns delivery_assignments
 *   delivery_start(assignment_id uuid) returns delivery_assignments
 *   delivery_end(assignment_id uuid)   returns delivery_assignments
 *     - each verifies auth.uid() = assignment.agent_user_id and that the
 *       assignment is active. The web UI exposes these for authorised ops use;
 *       the normal caller is the Flutter agent app.
 *   This client calls them through POST /rest/v1/rpc/<name> with a bearer token.
 *   If a deployment uses p_-prefixed parameters, the client retries with them.
 *
 * REQUIRED AUTOMATIC END (implement as a DB trigger or Edge Function, not here):
 *   create or replace function public.auto_end_delivery_on_terminal_order()
 *   returns trigger language plpgsql security definer set search_path = public as $$
 *   begin
 *     if new.status in ('delivered','cancelled','refunded','delivery_failed')
 *        and new.status is distinct from old.status then
 *       update public.delivery_assignments
 *          set status = 'ended', ended_at = now()
 *        where order_id = new.order_id and status not in ('ended','cancelled');
 *       insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
 *       values (auth.uid(), 'auto_end_delivery', 'order', new.order_id::text,
 *               jsonb_build_object('trigger', 'terminal_order_status', 'status', new.status));
 *     end if;
 *     return new;
 *   end; $$;
 *   create trigger trg_auto_end_delivery after update of status on public.orders
 *     for each row execute function public.auto_end_delivery_on_terminal_order();
 *   An Edge Function alternative: the Flutterwave webhook / order-status updater
 *   must call the same end RPC in the same transaction when an order reaches a
 *   terminal status, and must stop accepting pings immediately afterwards.
 *
 * PRIVACY / FLUTTER FOREGROUND SERVICE
 *   Agent apps must use a foreground location service (Android) and the
 *   appropriate background location entitlement (iOS), with a persistent,
 *   visible notification while tracking. Location must only be captured during
 *   an active accepted/started/in_progress assignment and must stop when the
 *   assignment ends. This admin UI shows pings only while the session is active;
 *   historical pings are deliberately not replayed.
 *   CONSENT COPY: "To dispatch your order, the delivery agent's device shares
 *   its precise location with GOKEYA only while the delivery is active. The agent
 *   must consent before tracking starts; tracking can be revoked, and pings are
 *   retained only for the operational period required by our privacy notice."
 *   Customers see active-trip movement only through the owner-scoped tracking
 *   RPC, after collection and explicit courier consent. Never via public lookup.
 *
 * DATA INTEGRITY: every row, ping, timestamp and count comes from Supabase.
 * No simulated movement, no invented ETA and no fake agent positions.
 */

import { courierMilestonesMarkup, courierLocationMarkup, renderCourierTracking } from './courier-tracking.js';

const SESSION_KEY = 'paxi-auth-session';
const ACTIVE_STATUSES = new Set(['accepted', 'started', 'in_progress']);
const CUSTOMER_STEPS = [
  { key: 'placed', label: 'Order placed', statuses: ['pending_payment', 'paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered'] },
  { key: 'preparing', label: 'Preparing', statuses: ['preparing', 'ready_for_delivery', 'dispatched', 'delivered'] },
  { key: 'dispatched', label: 'Out for delivery', statuses: ['dispatched', 'delivered'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ICONS = {
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  truck: '<path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="19" r="2"/><circle cx="18.5" cy="19" r="2"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
};

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function normalizeError(err) {
  if (err?.code === 'AUTH') return err.message;
  if (err?.status === 404 || err?.status === 400 || /42P01|42703|does not exist|schema cache/i.test(String(err?.message || ''))) {
    return 'A required table, column or RPC is not deployed yet. See the schema note in this module header.';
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

function maskAddress(order) {
  const parts = String(order?.house_address || '').split(',').map((p) => p.trim()).filter(Boolean);
  const area = [order?.lga, order?.state].filter(Boolean).join(', ');
  return parts.length ? `${parts.slice(-2).join(', ').replace(/^\d+\S*/, '•••')}${area ? ` · ${area}` : ''}` : (area || 'Address not on file');
}

function hasCoord(lat, lng) {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return false;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

function isActive(assignment) {
  return Boolean(assignment && ACTIVE_STATUSES.has(String(assignment.status || '').toLowerCase()));
}

function inFilter(ids) {
  const clean = [...new Set(ids.filter((id) => UUID_RE.test(String(id))))];
  return clean.length ? `in.(${clean.join(',')})` : '';
}

/* --------------------------- shared REST layer ---------------------- */

function createApi(ctx) {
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
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA delivery]', message);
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
    if (!token) throw Object.assign(new Error('Your session has expired. Sign in again.'), { code: 'AUTH' });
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
    const call = async (body) => {
      const response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await response.text().catch(() => '');
      let payload = null;
      try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
      if (!response.ok) {
        const err = new Error(payload?.message || payload?.hint || `RPC failed (${response.status})`);
        err.status = response.status;
        throw err;
      }
      return payload;
    };
    try { return await call(params); }
    catch (err) {
      // Some deployments use p_-prefixed parameter names.
      const prefixed = Object.fromEntries(Object.keys(params).map((key) => [`p_${key}`, params[key]]));
      if (/named parameter|does not exist|function/i.test(String(err?.message || ''))) return call(prefixed);
      throw err;
    }
  }
  async function audit(action, entityType, entityId, metadata = {}) {
    const entry = {
      actor_user_id: actorId(), action, entity_type: entityType,
      entity_id: entityId ? String(entityId) : null, metadata,
    };
    if (typeof ctx.logAudit === 'function') { await ctx.logAudit(entry); return; }
    await rest('admin_audit_events', { method: 'POST', body: entry, prefer: 'return=minimal' });
  }
  return { base, anonKey, esc, toast, session, actorId, rest, rpc, audit };
}

/* --------------------- customer-visible progress view ---------------- */

function progressMarkup(api, order, assignment, merchant) {
  const status = String(order.status || '').toLowerCase();
  const exception = ['payment_failed', 'cancelled', 'refunded', 'delivery_failed'].includes(status);
  const currentIndex = CUSTOMER_STEPS.reduce((acc, step, index) => (step.statuses.includes(status) ? index : acc), -1);
  return `<div class="adel-progress" role="group" aria-label="Delivery progress">
    <div class="adel-progress-head">
      <div><span class="adel-eyebrow">ORDER ${api.esc(order.public_reference || shortId(order.order_id))}</span>
        <h3>${api.esc(merchant?.display_name || merchant?.business_name || 'Your order')}</h3></div>
      <span class="adel-chip ${exception ? 'adel-chip--danger' : status === 'delivered' ? 'adel-chip--success' : 'adel-chip--info'}">${api.esc(titleCase(status || 'unknown'))}</span>
    </div>
    ${assignment ? courierMilestonesMarkup(assignment) : '<p>Courier milestones appear after assignment.</p>'}
    <div class="adel-progress-meta">
      <span>${api.esc(titleCase(order.fulfilment_method || 'delivery'))} · ${api.esc(maskAddress(order))}</span>
      <span>Assignment: ${assignment ? api.esc(titleCase(assignment.status)) : 'Not assigned yet'}</span>
      ${assignment?.started_at ? `<span>Tracking began ${api.esc(formatDate(assignment.started_at))}</span>` : ''}
      ${assignment?.ended_at ? `<span>Tracking ended ${api.esc(formatDate(assignment.ended_at))}</span>` : ''}
    </div>
    <p class="adel-fine">The signed-in order owner can see active courier movement after collection, with courier consent. Location is hidden when sharing stops, becomes stale, or the delivery ends.</p>
  </div>`;
}

/**
 * Read-only, customer-visible progress component. Uses the signed-in customer's
 * owner-scoped tracking RPC; public reference/phone lookup never exposes GPS.
 * options = { orderId?, publicReference?, pollIntervalMs? }
 */
export function renderCustomerDeliveryProgress(container, ctx = {}, options = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderCustomerDeliveryProgress requires a DOM container element.');
  }
  return renderCourierTracking(container, ctx, options);
}

/* --------------------------- admin controller ----------------------- */

function createDeliveryController(container, ctx = {}) {
  const api = createApi(ctx);
  const esc = api.esc;
  const state = {
    destroyed: false,
    loading: true,
    permissions: null,
    authError: '',
    errors: [],
    assignments: [],
    orders: [],
    merchants: new Map(),
    profiles: new Map(),
    pings: new Map(),
    agents: [],
    agentsByMerchant: new Map(),
    filter: '',
    lastSync: null,
    timer: null,
    freshnessTimer: null,
    busy: '',
  };

  const icon = (name, extra = '') => `<svg class="adel-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.truck}</svg>`;
  const chip = (label, tone = 'info') => `<span class="adel-chip adel-chip--${['info', 'success', 'warn', 'danger', 'muted'].includes(tone) ? tone : 'muted'}">${esc(label)}</span>`;
  const field = (label, value) => `<div class="adel-field"><span>${esc(label)}</span><strong>${esc(value === null || value === undefined || value === '' ? '—' : value)}</strong></div>`;

  async function probeStaff(role) {
    // Frontend role hints cannot substitute for the authoritative MFA check.
    const value = await api.rpc('is_staff', role ? { required_role: role } : {});
    return value === true || value === 'true';
  }

  async function loadPermissions() {
    const keys = [['staff', null], ['admin', 'admin'], ['fulfilment', 'fulfilment_manager'], ['operations', 'operations_admin']];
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
    return { staff: true, ops: perms.fulfilment === true || perms.operations === true || perms.admin === true,
      override: perms.operations === true || perms.admin === true, admin: perms.admin === true };
  }

  async function loadAssignments() {
    const rows = await api.rest('delivery_assignments?select=assignment_id,order_id,merchant_id,agent_user_id,status,courier_milestone,created_at:assigned_at,assigned_at,accepted_at,started_at,collected_at,on_the_way_at,arriving_at,ended_at,location_consent_at,location_revoked_at&order=assigned_at.desc&limit=300');
    return Array.isArray(rows) ? rows : [];
  }

  async function loadOrders() {
    const rows = await api.rest('orders?fulfilment_method=eq.delivery&select=order_id,public_reference,merchant_id,customer_user_id,customer_full_name,fulfilment_method,house_address,state,lga,status,created_at&order=created_at.desc&limit=300');
    return Array.isArray(rows) ? rows : [];
  }

  async function loadEnrichment() {
    const merchantIds = [...state.orders.map((o) => o.merchant_id), ...state.assignments.map((a) => a.merchant_id)];
    state.merchants.clear(); state.profiles.clear();
    const merchantFilter = inFilter(merchantIds);
    if (merchantFilter) {
      try {
        const rows = await api.rest(`merchants?merchant_id=${merchantFilter}&select=merchant_id,display_name,business_name,state,lga&limit=200`);
        (Array.isArray(rows) ? rows : []).forEach((m) => state.merchants.set(m.merchant_id, m));
      } catch (_) { /* names are optional enrichment */ }
    }
    const people = [...state.assignments.map((a) => a.agent_user_id)];
    const peopleFilter = inFilter(people);
    if (peopleFilter) {
      try {
        const rows = await api.rest(`user_profiles?user_id=${peopleFilter}&select=user_id,full_name,display_name,account_status&limit=200`);
        (Array.isArray(rows) ? rows : []).forEach((p) => state.profiles.set(p.user_id, p));
      } catch (_) { /* names are optional enrichment */ }
    }
  }

  async function loadAgentDirectory() {
    state.agents = [];
    state.agentsByMerchant = new Map();
    if (!state.permissions?.ops) return;
    const ids = [...new Set(state.orders.filter((order) => ['paid', 'accepted', 'preparing', 'ready_for_delivery'].includes(order.status)).map((order) => order.merchant_id))].slice(0, 30);
    for (const merchantId of ids) {
      try {
        const rows = await api.rpc('merchant_find_couriers', { p_merchant_id: merchantId, p_query: '', p_nearby_only: false });
        state.agentsByMerchant.set(merchantId, Array.isArray(rows) ? rows : []);
      } catch (error) { state.errors.push(`Courier directory: ${normalizeError(error)}`); break; }
    }
  }

  async function loadPings() {
    const activeIds = state.assignments.filter(isActive).map((a) => a.assignment_id);
    state.pings = new Map();
    const filter = inFilter(activeIds);
    if (!filter) return;
    try {
      const rows = await api.rest(`delivery_location_pings?assignment_id=${filter}&captured_at=gte.${encodeURIComponent(new Date(Date.now() - 120000).toISOString())}&select=ping_id,assignment_id,agent_user_id,lat:latitude,lng:longitude,accuracy,captured_at&order=captured_at.desc&limit=200`);
      const activeSet = new Set(activeIds);
      (Array.isArray(rows) ? rows : []).forEach((ping) => {
        // Defense in depth: never keep a ping for a session that ended.
        if (!activeSet.has(ping.assignment_id)) return;
        if (!hasCoord(ping.lat, ping.lng)) return;
        const list = state.pings.get(ping.assignment_id) || [];
        if (list.length < 20) list.push(ping);
        state.pings.set(ping.assignment_id, list);
      });
    } catch (err) {
      state.errors.push(`Location pings: ${normalizeError(err)}`);
    }
  }

  async function refresh() {
    if (state.destroyed || state.refreshing) return;
    state.refreshing = true;
    state.loading = true;
    state.errors = [];
    if (!state.permissions?.staff) {
      state.authError = '';
      state.permissions = await loadPermissions();
      if (!state.permissions?.staff) {
        state.loading = false; state.refreshing = false; render(); return;
      }
    }
    render();
    const results = await Promise.allSettled([loadAssignments(), loadOrders()]);
    state.assignments = results[0].status === 'fulfilled' ? results[0].value : [];
    state.orders = results[1].status === 'fulfilled' ? results[1].value : [];
    if (results[0].status === 'rejected') state.errors.push(`Assignments: ${normalizeError(results[0].reason)}`);
    if (results[1].status === 'rejected') state.errors.push(`Orders: ${normalizeError(results[1].reason)}`);
    await Promise.allSettled([loadEnrichment(), loadAgentDirectory(), loadPings()]);
    state.loading = false;
    state.lastSync = new Date();
    state.refreshing = false;
    render();
  }

  function orderFor(assignment) {
    return state.orders.find((o) => o.order_id === assignment.order_id) || null;
  }

  function adminLocationMarkup(assignment) {
    const order = orderFor(assignment);
    const terminal = order && ['delivered', 'cancelled', 'refunded', 'payment_failed', 'delivery_failed'].includes(order.status);
    const consent = assignment.location_consent_at && (!assignment.location_revoked_at
      || new Date(assignment.location_consent_at) > new Date(assignment.location_revoked_at));
    const trail = (state.pings.get(assignment.assignment_id) || []).map((ping) => ({
      latitude: Number(ping.lat), longitude: Number(ping.lng), accuracy: ping.accuracy, captured_at: ping.captured_at,
    })).sort((a, b) => new Date(a.captured_at) - new Date(b.captured_at));
    const active = isActive(assignment) && !terminal;
    return courierLocationMarkup({ status: assignment.status,
      location_state: !active ? 'inactive' : !consent ? 'not_shared' : trail.length ? 'live' : 'stale',
      location: active && consent ? trail[trail.length - 1] || null : null,
      trail: active && consent ? trail : [],
    });
  }

  function filteredAssignments() {
    return state.assignments.filter((a) => !state.filter || String(a.status || '').toLowerCase() === state.filter);
  }

  function staleMinutes() {
    const configured = Number(ctx.staleAfterMinutes ?? 10);
    return Number.isFinite(configured) && configured > 0 ? configured : 10;
  }

  function isStale(assignment) {
    if (!isActive(assignment)) return false;
    const reference = assignment.started_at || assignment.accepted_at || assignment.created_at;
    if (!reference) return false;
    const pings = state.pings.get(assignment.assignment_id) || [];
    const lastPing = pings.reduce((latest, ping) => {
      const time = new Date(ping.captured_at).getTime();
      return Number.isFinite(time) && time > latest ? time : latest;
    }, 0);
    const baseTime = lastPing || new Date(reference).getTime();
    if (!Number.isFinite(baseTime)) return false;
    return (Date.now() - baseTime) / 60000 > staleMinutes();
  }

  function stats() {
    const assignments = state.assignments;
    const count = (statuses) => assignments.filter((a) => statuses.includes(String(a.status || '').toLowerCase())).length;
    return {
      total: assignments.length,
      active: assignments.filter(isActive).length,
      ended: count(['completed']),
      exceptions: count(['cancelled', 'delivery_failed']),
      stale: assignments.filter(isStale).length,
    };
  }

  function skeleton() {
    return `<div class="adel-skeleton-wrap" role="status" aria-label="Loading delivery assignments">
      ${[1, 2, 3].map(() => '<div class="adel-skeleton"><i></i><i></i><i></i></div>').join('')}
    </div>`;
  }

  function assignmentMarkup(a) {
    const order = orderFor(a);
    const agent = state.profiles.get(a.agent_user_id);
    const merchant = state.merchants.get(a.merchant_id || order?.merchant_id);
    const active = isActive(a);
    const pings = state.pings.get(a.assignment_id) || [];
    const lastPing = pings[0];
    const statusKey = String(a.status || '').toLowerCase();
    const tone = active ? 'info' : statusKey === 'completed' ? 'success' : statusKey === 'cancelled' ? 'muted' : 'warn';
    const terminalOrder = order && ['delivered', 'cancelled', 'refunded', 'delivery_failed'].includes(String(order.status || ''));
    return `<article class="adel-assignment ${isStale(a) ? 'is-stale' : ''}">
      <div class="adel-assignment-head">
        <div><span class="adel-eyebrow">${api.esc(merchant ? (merchant.display_name || merchant.business_name) : shortId(order?.merchant_id))}</span>
          <h3>${api.esc(order?.public_reference || shortId(a.order_id))}</h3></div>
        <div>${chip(titleCase(a.status || 'unknown'), tone)}${isStale(a) ? chip('No recent ping', 'warn') : ''}</div>
      </div>
      <div class="adel-field-grid">
        ${field('Assignment', shortId(a.assignment_id))}
        ${field('Agent', agent ? (agent.display_name || agent.full_name) : (a.agent_user_id ? `Agent ${shortId(a.agent_user_id)}` : 'Unassigned'))}
        ${field('Customer', order?.customer_full_name)}
        ${field('Order status', order ? titleCase(order.status) : 'Not loaded')}
        ${field('Destination', order ? maskAddress(order) : '—')}
        ${field('Accepted', formatDate(a.accepted_at))}
        ${field('Started', formatDate(a.started_at))}
        ${field('Ended', formatDate(a.ended_at))}
        ${field('Last ping', active && lastPing ? formatDate(lastPing.captured_at) : active ? 'No ping recorded' : 'Not shown (session inactive)')}
        ${field('Pings this session', active ? String(pings.length) : '—')}
      </div>
      ${terminalOrder && active ? `<p class="adel-warning">Order status is ${esc(titleCase(order.status))} but the assignment is still active. The automatic-end trigger/RPC is required.</p>` : ''}
      ${courierMilestonesMarkup(a)}
      ${active ? `<div class="adel-ping-box"><strong>Active session location</strong><div data-admin-courier-location="${esc(a.assignment_id)}">${adminLocationMarkup(a)}</div></div>` : ''}
      <p class="adel-fine">Package milestones are recorded by the assigned courier, not by staff impersonating them. Completion remains OTP-verified or an audited operations override.</p>
    </article>`;
  }

  function unassignedMarkup() {
    const assignedOrders = new Set(state.assignments.filter((a) => a.status !== 'cancelled').map((a) => a.order_id));
    const candidates = state.orders.filter((o) => !assignedOrders.has(o.order_id)
      && ['paid', 'accepted', 'preparing', 'ready_for_delivery'].includes(String(o.status || '')));
    if (!candidates.length) {
      return `<div class="adel-empty"><strong>No unassigned delivery orders.</strong><span>Orders awaiting an agent appear here when present.</span></div>`;
    }
    return `<div class="adel-table" role="table" aria-label="Unassigned delivery orders">
      <div class="adel-tr adel-tr--head" role="row"><span>Order</span><span>Customer / destination</span><span>Assign agent</span></div>
      ${candidates.map((o) => {
        const merchant = state.merchants.get(o.merchant_id);
        const agents = state.agentsByMerchant.get(o.merchant_id) || [];
        return `<div class="adel-tr" role="row">
          <span><strong>${esc(o.public_reference || shortId(o.order_id))}</strong><small>${esc(merchant ? (merchant.display_name || merchant.business_name) : shortId(o.merchant_id))}</small></span>
          <span>${esc(o.customer_full_name || 'Customer on file')}<small>${esc(maskAddress(o))}</small></span>
          <span>${agents.length
            ? `<select class="adel-select" data-agent-for="${esc(o.order_id)}" aria-label="Delivery agent for ${esc(o.public_reference || shortId(o.order_id))}"><option value="">Choose agent…</option>${agents.map((p) => `<option value="${esc(p.user_id)}">${esc(p.display_name || p.full_name || shortId(p.user_id))}</option>`).join('')}</select>
               <button type="button" class="adel-btn adel-btn--primary" data-action="assign" data-order-id="${esc(o.order_id)}">Assign</button>`
             : `<small>No KYC-approved, available courier found. Couriers register at /courier.</small>`}</span>
        </div>`;
      }).join('')}
    </div>`;
  }

  function exceptionMarkup() {
    const pending = state.orders.filter((o) => ['out_for_delivery', 'dispatched', 'ready_for_delivery', 'delivery_failed'].includes(String(o.status || '')));
    if (!pending.length) {
      return `<div class="adel-empty"><strong>No delivery exceptions.</strong><span>Orders awaiting confirmation appear here when present.</span></div>`;
    }
    return `<div class="adel-table" role="table" aria-label="Delivery exceptions">
      <div class="adel-tr adel-tr--head" role="row"><span>Order</span><span>Status</span><span>Support override</span></div>
      ${pending.map((o) => `<div class="adel-tr" role="row">
        <span><strong>${esc(o.public_reference || shortId(o.order_id))}</strong><small>${esc(o.customer_full_name || 'Customer on file')}</small></span>
        <span><span class="status ${esc(o.status)}">${esc(o.status)}</span></span>
        <span>${state.permissions?.override
          ? `<button type="button" class="adel-btn adel-btn--danger" data-action="delivery-override" data-order-id="${esc(o.order_id)}" ${state.busy === o.order_id ? 'disabled' : ''}>Mark delivered</button>`
          : `<small>Restricted to operations staff.</small>`}</span>
      </div>`).join('')}
    </div><p class="adel-note">Overrides require a detailed reason and MFA (aal2), and are written to the audit log. They do not reveal or bypass the customer's code.</p>`;
  }

  function render() {
    if (state.destroyed || !container) return;
    if (!api.base || !api.anonKey) {
      container.innerHTML = `<div class="adel-bootstrap-error" role="alert"><strong>Delivery page unavailable</strong><p>This page has not been set up yet. Refresh and try again.</p></div>`;
      return;
    }
    if (state.authError) {
      container.innerHTML = `<div class="adel-bootstrap-error" role="alert"><strong>Staff verification failed</strong><p>${esc(state.authError)}</p><button type="button" class="adel-btn adel-btn--primary" data-action="refresh">Try again</button></div>`;
      return;
    }
    if (state.permissions === null) { container.innerHTML = `<div class="adel-app">${skeleton()}</div>`; return; }
    if (!state.permissions.staff) {
      container.innerHTML = `<div class="adel-bootstrap-error" role="alert"><strong>Staff access required</strong><p>Delivery operations are restricted to verified staff with an active, MFA-enrolled session.</p></div>`;
      return;
    }
    const stat = stats();
    container.innerHTML = `<section class="adel-app" aria-label="Admin deliveries">
      <header class="adel-head">
        <div><span class="adel-eyebrow">GOKEYA / FULFILMENT</span><h1>Live delivery tracking</h1>
          <p>Assign agents, monitor active sessions, and review recorded location pings. Nothing here is simulated.</p></div>
        <div class="adel-head-actions"><span class="adel-sync">${state.lastSync ? `Synced ${esc(state.lastSync.toLocaleTimeString('en-NG'))}` : 'Not synced yet'}</span>
           <a class="adel-btn adel-btn--soft" href="/admin/couriers">Review courier KYC</a><button type="button" class="adel-btn adel-btn--soft" data-action="refresh">${icon('refresh')} Refresh</button></div>
      </header>
      <div class="adel-notice" role="note">${icon('shield')}<div><strong>Consent-based active-delivery tracking.</strong> Couriers start GPS sharing in /courier. Their browser must stay open in the foreground; this is not a native background location service. Locations older than two minutes are hidden. Precise GPS and identity-evidence retention require operational/privacy approval before production.</div></div>
      ${state.errors.length ? `<div class="adel-error" role="alert"><strong>Some data could not be loaded</strong><ul>${state.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      <div class="adel-stats">
        <div><strong>${stat.total}</strong><span>Assignments</span></div>
        <div><strong>${stat.active}</strong><span>Active sessions</span></div>
        <div><strong>${stat.ended}</strong><span>Ended</span></div>
        <div><strong>${stat.exceptions}</strong><span>Exceptions</span></div>
        <div><strong>${stat.stale}</strong><span>No recent ping (&gt; ${esc(staleMinutes())} min)</span></div>
      </div>
      <div class="adel-columns">
        <div class="adel-main">
          <section class="adel-card"><div class="adel-card-head"><div><h2>Assignments</h2><p>Live session data only.</p></div>
            <div class="adel-filter-group" role="group" aria-label="Filter assignments">
              ${[['', 'All'], ['assigned', 'Assigned'], ['accepted', 'Accepted'], ['in_progress', 'In progress'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(([value, label]) => `<button type="button" class="adel-filter ${state.filter === value ? 'is-active' : ''}" data-action="filter" data-status="${esc(value)}">${esc(label)}</button>`).join('')}
            </div></div>
            ${state.loading ? skeleton() : filteredAssignments().length ? `<div class="adel-assignments">${filteredAssignments().map(assignmentMarkup).join('')}</div>` : `<div class="adel-empty"><strong>No assignments${state.filter ? ' with this status' : ''}.</strong><span>Assign an agent below or refresh to load recorded assignments.</span></div>`}
          </section>
          <section class="adel-card"><div class="adel-card-head"><div><h2>Awaiting assignment</h2><p>Paid or preparing delivery orders without an assignment.</p></div></div>
            ${state.permissions?.ops ? unassignedMarkup() : `<div class="adel-empty"><strong>Assignment controls are restricted.</strong><span>Fulfilment or operations permission is required.</span></div>`}
          </section>
          <section class="adel-card"><div class="adel-card-head"><div><h2>Delivery exceptions</h2><p>Codes, expiries and support fallbacks for orders awaiting confirmation.</p></div></div>
            ${exceptionMarkup()}
          </section>
        </div>
        <aside class="adel-side">
          <section class="adel-card"><div class="adel-card-head"><div><h2>Customer progress preview</h2><p>Package milestones. The customer’s private tracking page adds consent-based active-trip movement.</p></div></div>
            <div id="adel-customer-preview" class="adel-preview"></div>
          </section>
          <section class="adel-card"><div class="adel-card-head"><div><h2>Operations notes</h2><p>Required server-side behaviour.</p></div></div>
            <ul class="adel-notes">
              <li><strong>Automatic end:</strong> courier migration triggers end assignments and revoke location when an order or shipment reaches a terminal status.</li>
              <li><strong>Courier identity:</strong> assignments require approved KYC and fresh availability. Only the assigned courier records collection and journey milestones.</li>
              <li><strong>Location privacy:</strong> only fresh pings from consenting, active sessions are shown here. Customers see GPS only after collection and only for their own orders.</li>
              <li><strong>Server enforcement:</strong> RLS and security-definer RPCs, not this UI, are the real permission boundary.</li>
            </ul>
          </section>
        </aside>
      </div>
    </section>`;
    renderPreview();
  }

  function renderPreview() {
    const host = container.querySelector('#adel-customer-preview');
    if (!host) return;
    const first = filteredAssignments()[0];
    const order = first && orderFor(first);
    if (!order) {
      host.innerHTML = `<div class="adel-empty"><strong>No preview available.</strong><span>Select an assignment with a loaded order to preview the customer view.</span></div>`;
      return;
    }
    host.innerHTML = progressMarkup(api, order, first, state.merchants.get(order.merchant_id) || null)
      + `<button type="button" class="adel-btn adel-btn--ghost adel-preview-note" data-action="preview-note">About customer visibility</button>`;
  }

  /* ----------------------------- actions --------------------------- */

  async function callAction(action, payload) {
    const names = {
      assign: 'admin_assign_delivery',
      'delivery-override': 'admin_override_delivery',
    };
    const name = names[action];
    if (!name) return;
    if (action === 'delivery-override') {
      payload = { p_order_id: payload.order_id, p_reason: payload.reason };
    }
    const permitted = action === 'delivery-override' ? state.permissions?.override : state.permissions?.ops;
    if (!permitted) {
      api.toast(action === 'delivery-override' ? 'Operations or admin permission is required.' : 'Fulfilment or operations permission is required.', 'error');
      return;
    }
    const entityId = payload.assignment_id || payload.order_id || payload.p_order_id || name;
    state.busy = entityId;
    render();
    try {
      const result = await api.rpc(name, payload);
      if (result === false || result === null) throw new Error('The server did not confirm the change. Refresh before retrying.');
      // These checked RPCs write their authoritative audit entry atomically.
      api.toast('Delivery state updated.', 'success');
      await refresh();
    } catch (err) {
      api.toast(normalizeError(err), 'error');
    } finally {
      state.busy = '';
      render();
    }
  }

  async function handleClick(event) {
    const target = event.target.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    const action = target.dataset.action;
    if (state.busy && action !== 'preview-note') return;
    if (action === 'refresh') { await refresh(); return; }
    if (action === 'filter') { state.filter = target.dataset.status || ''; render(); return; }
    if (action === 'preview-note') {
      api.toast('Only the signed-in order owner can see active courier movement, after collection and courier consent. Public order lookup never exposes GPS.', 'info');
      return;
    }
    if (action === 'assign') {
      const orderId = target.dataset.orderId;
      const select = container.querySelector(`[data-agent-for="${orderId}"]`);
      const agentId = select?.value || '';
      if (!UUID_RE.test(agentId)) { api.toast('Choose a delivery agent first.', 'error'); return; }
      await callAction('assign', { p_order_id: orderId, p_agent_user_id: agentId });
      return;
    }
    if (action === 'delivery-override') {
      const orderId = target.dataset.orderId;
      const reason = typeof window !== 'undefined' && window.prompt
        ? window.prompt('Give a detailed, auditable reason for overriding delivery confirmation (at least 10 characters):', '')
        : '';
      if (!reason || reason.trim().length < 10) {
        api.toast('A detailed reason of at least 10 characters is required.', 'error');
        return;
      }
      await callAction('delivery-override', { order_id: orderId, reason: reason.trim() });
      return;
    }
  }

  container.addEventListener('click', handleClick);
  const interval = Number(ctx.pollIntervalMs ?? 30000);
  const controller = {
    destroy() {
      state.destroyed = true;
      container.removeEventListener('click', handleClick);
      if (state.timer) { clearInterval(state.timer); state.timer = null; }
      if (state.freshnessTimer) { clearInterval(state.freshnessTimer); state.freshnessTimer = null; }
    },
    refresh,
  };
  if (interval >= 5000) {
    state.timer = setInterval(() => {
      if (state.destroyed || typeof document !== 'undefined' && document.hidden) return;
      refresh();
    }, interval);
  }
  state.freshnessTimer = setInterval(() => {
    if (state.destroyed || document.hidden) return;
    container.querySelectorAll('[data-admin-courier-location]').forEach((slot) => {
      const assignment = state.assignments.find((a) => a.assignment_id === slot.dataset.adminCourierLocation);
      if (assignment) slot.innerHTML = adminLocationMarkup(assignment);
    });
  }, 5000);

  controller.ready = (async () => {
    if (!api.base || !api.anonKey) { render(); return controller; }
    state.permissions = await loadPermissions();
    render();
    if (state.permissions?.staff) await refresh();
    return controller;
  })();

  return controller;
}

/** Synchronous controller return; await controller.ready for the first load. */
export function renderAdminDelivery(container, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderAdminDelivery requires a DOM container element.');
  }
  return createDeliveryController(container, ctx || {});
}
