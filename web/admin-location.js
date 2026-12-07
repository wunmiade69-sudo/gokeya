/*
 * GOKEYA - Admin location workspace (self-contained ES module).
 *
 * Public API:
 *   renderAdminLocation(container, ctx) -> controller { destroy(), refresh(), ready }
 *   createSchematicMapProvider(points)  -> abstract map provider (see contract below)
 *
 * ctx (same shape as the customer dashboard, plus optional staff overrides):
 *   supabaseUrl, anonKey, navigate?, toast?, money?, escapeHtml?,
 *   getUser?, getSession?, getProfile?,
 *   isStaff?(role), staffRoles?: string[], logAudit?(entry), mapProvider?
 *
 * DATA INTEGRITY
 *   - Every marker comes from a real lat/lng value returned by Supabase. No
 *     sample pins, no geocoding guess, no invented coordinates.
 *   - Client-side permission checks are advisory only. RLS must enforce the
 *     same rules on the server; this module never claims otherwise.
 *   - Precise coordinates are hidden until an explicit staff reveal, and a
 *     reveal is only performed when an audit record was written successfully.
 *
 * REQUIRED SCHEMA (these columns/tables may not exist yet - degrade gracefully):
 *   alter table public.merchants add column if not exists lat double precision;
 *   alter table public.merchants add column if not exists lng double precision;
 *   alter table public.merchants add column if not exists location_accuracy text;
 *   alter table public.merchants add column if not exists location_verified_at timestamptz;
 *   alter table public.merchants add column if not exists location_status text;
 *   alter table public.merchants add column if not exists owner_user_id uuid references auth.users(id);
 *   alter table public.orders add column if not exists delivery_lat double precision;
 *   alter table public.orders add column if not exists delivery_lng double precision;
 *   create table public.delivery_assignments (
 *     assignment_id uuid primary key default gen_random_uuid(),
 *     order_id uuid not null references public.orders(order_id),
 *     agent_user_id uuid references auth.users(id),
 *     status text not null default 'assigned',
 *     created_at timestamptz not null default now(),
 *     accepted_at timestamptz, started_at timestamptz, ended_at timestamptz
 *   );
 *   create table public.admin_audit_events (...) -- already in migration 0009;
 *     needs an append-only INSERT policy for staff (see note below).
 *   create table public.user_profiles (...) -- exists; staff read requires
 *     public.is_staff('support') (or service role for agent names).
 *
 *   public.is_staff(required_role text default null) already exists; it also
 *   requires AAL2 (MFA) and an active account_status. A staff member without
 *   MFA will be denied here by design.
 *
 *   REQUIRED RLS (server-side, not optional):
 *     merchants / orders / delivery_assignments: SELECT to authenticated staff.
 *     Precise lat/lng columns should be exposed only to a restrictive staff
 *     policy or a security-definer RPC; RLS, not this UI, is the real control.
 *     admin_audit_events: INSERT by staff with actor_user_id = auth.uid(),
 *     UPDATE/DELETE denied to everyone except service_role (append-only).
 *
 * ABSTRACT MAP PROVIDER CONTRACT
 *   A provider is any object with project(lat, lng) -> {x, y} | null.
 *   Coordinates returned by project() may be in any 2D viewBox; the schematic
 *   provider below uses a 1000x560 viewBox. A real geo provider (MapLibre,
 *   Leaflet, etc.) can be injected through ctx.mapProvider later without
 *   changing this module. No external SDK is loaded or required.
 */

const SESSION_KEY = 'paxi-auth-session';
const VIEW_W = 1000;
const VIEW_H = 560;

const STATUS_GROUPS = {
  awaiting: { label: 'Awaiting', tone: 'warn', statuses: ['pending_payment', 'paid', 'accepted'] },
  preparing: { label: 'Preparing', tone: 'info', statuses: ['preparing', 'ready_for_delivery'] },
  dispatched: { label: 'Dispatched', tone: 'accent', statuses: ['dispatched'] },
  delivered: { label: 'Delivered', tone: 'success', statuses: ['delivered'] },
  exceptions: { label: 'Exceptions', tone: 'danger', statuses: ['payment_failed', 'cancelled', 'refunded', 'delivery_failed'] },
};

const ICONS = {
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  truck: '<path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="19" r="2"/><circle cx="18.5" cy="19" r="2"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
};

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function isMissingTable(err) {
  return err?.status === 404 || err?.code === '42P01' || err?.code === '42703'
    || /42P01|42703|does not exist|schema cache|undefined column/i.test(String(err?.message || ''));
}

function normalizeError(err) {
  if (err?.code === 'AUTH') return err.message;
  if (isMissingTable(err)) return 'This table or column is not deployed yet. Apply the schema noted in this module header.';
  return err?.message || 'Something went wrong. Please try again.';
}

function shortId(value) {
  const str = String(value || '');
  return str ? `${str.slice(0, 8)}…` : '—';
}

function titleCase(value) {
  return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-NG', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Mask a street address down to its area/state components. Never invents text. */
function maskAddress(value) {
  const parts = String(value || '').split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return 'Address not on file';
  return parts.slice(-2).join(', ').replace(/^\d+\S*/, '•••');
}

function statusGroup(status) {
  const key = String(status || '').toLowerCase();
  const found = Object.entries(STATUS_GROUPS).find(([, group]) => group.statuses.includes(key));
  return found
    ? { key: found[0], ...found[1] }
    : { key: 'exceptions', label: 'Exception (unmapped status)', tone: 'danger' };
}

function validCoord(lat, lng) {
  // Null / empty values must never become a fake (0,0) pin.
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return false;
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

/**
 * Abstract, dependency-free map provider. It linearly projects real lat/lng
 * into a schematic SVG (there is no basemap, so nothing is implied to scale).
 */
export function createSchematicMapProvider(points = []) {
  const valid = (Array.isArray(points) ? points : []).filter((p) => p && validCoord(p.lat, p.lng));
  const lats = valid.map((p) => Number(p.lat));
  const lngs = valid.map((p) => Number(p.lng));
  const bounds = valid.length ? {
    minLat: Math.min(...lats), maxLat: Math.max(...lats),
    minLng: Math.min(...lngs), maxLng: Math.max(...lngs),
  } : null;
  const pad = 68;
  const width = VIEW_W - pad * 2;
  const height = VIEW_H - pad * 2;

  return {
    kind: 'schematic-svg',
    bounds,
    pointCount: valid.length,
    project(lat, lng) {
      if (!validCoord(lat, lng)) return null;
      if (!bounds) return { x: VIEW_W / 2, y: VIEW_H / 2 };
      const latSpan = bounds.maxLat - bounds.minLat;
      const lngSpan = bounds.maxLng - bounds.minLng;
      const x = lngSpan ? pad + ((Number(lng) - bounds.minLng) / lngSpan) * width : VIEW_W / 2;
      // Screen Y is inverted relative to latitude.
      const y = latSpan ? pad + ((bounds.maxLat - Number(lat)) / latSpan) * height : VIEW_H / 2;
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    },
  };
}

/* ------------------------------------------------------------------ */
/* Controller                                                          */
/* ------------------------------------------------------------------ */

function createLocationController(container, ctx = {}) {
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
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA location]', message);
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
      const fromCtx = typeof ctx.getUser === 'function' && ctx.getUser();
      if (fromCtx?.id) return fromCtx.id;
    } catch (_) { /* fall through */ }
    return session()?.user?.id || '';
  }

  async function rest(path, { method = 'GET', body, prefer, auth = true } = {}) {
    const headers = { apikey: anonKey, Accept: 'application/json', 'Content-Type': 'application/json' };
    if (auth) {
      const token = session()?.access_token;
      if (!token) {
        const err = new Error('Your session has expired. Sign in again with MFA.');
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
        headers: {
          apikey: anonKey, Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json', Accept: 'application/json',
        },
        body: JSON.stringify(params),
      });
    } catch (_) {
      throw new Error('Could not reach GOKEYA. Check your connection and try again.');
    }
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const err = new Error(payload?.message || payload?.hint || `Permission check failed (${response.status})`);
      err.status = response.status;
      throw err;
    }
    return payload;
  }

  async function audit(action, entityType, entityId, metadata = {}) {
    const entry = {
      actor_user_id: actorId(),
      action,
      entity_type: entityType,
      entity_id: entityId ? String(entityId) : null,
      metadata,
    };
    if (typeof ctx.logAudit === 'function') {
      await ctx.logAudit(entry);
      return;
    }
    await rest('admin_audit_events', { method: 'POST', body: entry, prefer: 'return=minimal' });
  }

  const state = {
    destroyed: false,
    loading: true,
    permissions: null,
    authError: '',
    errors: [],
    merchants: [],
    orders: [],
    assignments: [],
    profiles: new Map(),
    tab: 'merchants',
    filters: { state: '', lga: '', verification: '', category: '', account: '', status: '' },
    selected: null,
    revealed: new Set(),
    lastSync: null,
  };

  const icon = (name, extra = '') => `<svg class="aloc-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.pin}</svg>`;
  const chip = (label, tone = 'info') => `<span class="aloc-chip aloc-chip--${['info', 'success', 'warn', 'danger', 'accent', 'muted'].includes(tone) ? tone : 'muted'}">${esc(label)}</span>`;
  const field = (label, value) => `<div class="aloc-field"><span>${esc(label)}</span><strong>${esc(value === null || value === undefined || value === '' ? '—' : value)}</strong></div>`;

  /* ---------------------------- permissions ------------------------ */

  async function probeStaff(role) {
    const params = role ? { required_role: role } : {};
    try {
      const value = await rpc('is_staff', params);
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
    const keys = [['staff', null], ['admin', 'admin'], ['support', 'support'], ['reviewer', 'kyc_reviewer']];
    const settled = await Promise.all(keys.map(async ([key, role]) => {
      try { return [key, await probeStaff(role)]; }
      catch (err) { return [key, null, normalizeError(err)]; }
    }));
    const perms = {};
    settled.forEach(([key, value]) => { perms[key] = value; });
    const anyKnown = settled.some(([, value]) => value !== null);
    if (!anyKnown) {
      state.authError = settled.find(([, , message]) => message)?.[2]
        || 'Staff permissions could not be verified.';
      return null;
    }
    if (!perms.staff) return perms; // verified non-staff
    return {
      staff: true,
      precise: perms.admin === true,
      deliveries: perms.support === true || perms.admin === true,
      reviewer: perms.reviewer === true || perms.admin === true,
    };
  }

  /* ------------------------------ loaders -------------------------- */

  const MERCHANT_SELECT = [
    'merchant_id', 'owner_user_id', 'business_name', 'display_name', 'category',
    'verification_status', 'state', 'lga', 'business_address', 'lat:latitude', 'lng:longitude',
    'location_accuracy', 'location_verified_at', 'location_status', 'created_at',
  ].join(',');

  async function loadMerchants() {
    let rows;
    try {
      rows = await rest(`merchants?select=${MERCHANT_SELECT}&order=created_at.desc&limit=500`);
    } catch (err) {
      if (err?.code === '42703') {
        // account_status / owner_user_id may not exist in older deployments.
        rows = await rest('merchants?select=merchant_id,business_name,display_name,category,verification_status,state,lga,business_address,lat:latitude,lng:longitude,location_accuracy,location_verified_at,location_status,created_at&order=created_at.desc&limit=500');
      } else throw err;
    }
    return Array.isArray(rows) ? rows : [];
  }

  async function loadOrders() {
    const select = 'order_id,public_reference,merchant_id,customer_user_id,customer_full_name,fulfilment_method,delivery_lat:delivery_latitude,delivery_lng:delivery_longitude,status,created_at,house_address,state,lga';
    const rows = await rest(`orders?select=${select}&delivery_latitude=not.is.null&order=created_at.desc&limit=300`);
    return Array.isArray(rows) ? rows : [];
  }

  async function loadAssignments() {
    const rows = await rest('delivery_assignments?select=assignment_id,order_id,agent_user_id,status,created_at:assigned_at,accepted_at,started_at,ended_at&order=assigned_at.desc&limit=500');
    return Array.isArray(rows) ? rows : [];
  }

  async function loadProfiles(ids) {
    const unique = [...new Set(ids.filter(Boolean))].slice(0, 200);
    if (!unique.length) return;
    let rows;
    try {
      rows = await rest(`user_profiles?user_id=in.(${unique.join(',')})&select=user_id,full_name,display_name,account_status&limit=200`);
    } catch (_) { return; } // agent / account names are optional enrichment
    (Array.isArray(rows) ? rows : []).forEach((row) => state.profiles.set(row.user_id, row));
  }

  async function refresh() {
    if (state.destroyed) return;
    state.loading = true;
    state.errors = [];
    render();
    const failures = [];
    const results = await Promise.allSettled([loadMerchants(), loadOrders(), loadAssignments()]);
    state.merchants = results[0].status === 'fulfilled' ? results[0].value : [];
    state.orders = results[1].status === 'fulfilled' ? results[1].value : [];
    state.assignments = results[2].status === 'fulfilled' ? results[2].value : [];
    if (results[0].status === 'rejected') failures.push(`Merchant locations: ${normalizeError(results[0].reason)}`);
    if (results[1].status === 'rejected') failures.push(`Delivery destinations: ${normalizeError(results[1].reason)}`);
    if (results[2].status === 'rejected') failures.push(`Assignments: ${normalizeError(results[2].reason)}`);
    await loadProfiles([
      ...state.merchants.map((m) => m.owner_user_id),
      ...state.assignments.map((a) => a.agent_user_id),
    ]);
    state.errors = failures;
    state.loading = false;
    state.lastSync = new Date();
    render();
  }

  /* ------------------------------ filtering ------------------------ */

  function uniqueValues(rows, key) {
    return [...new Set(rows.map((row) => String(row[key] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }

  function filteredMerchants() {
    const f = state.filters;
    return state.merchants.filter((m) => {
      const account = m.account_status || state.profiles.get(m.owner_user_id)?.account_status || '';
      return (!f.state || m.state === f.state)
        && (!f.lga || m.lga === f.lga)
        && (!f.verification || m.verification_status === f.verification)
        && (!f.category || m.category === f.category)
        && (!f.account || account === f.account);
    });
  }

  function filteredOrders() {
    const f = state.filters;
    return state.orders.filter((order) => {
      const group = statusGroup(order.status).key;
      return !f.status || group === f.status;
    });
  }

  /* -------------------------------- render ------------------------- */

  function skeleton() {
    return `<div class="aloc-skeleton-wrap" role="status" aria-label="Loading location records">
      ${[1, 2, 3].map(() => '<div class="aloc-skeleton"><i></i><i></i><i></i></div>').join('')}
    </div>`;
  }

  function filterMarkup() {
    const defs = [
      { key: 'state', label: 'State', values: uniqueValues(state.merchants, 'state') },
      { key: 'lga', label: 'LGA', values: uniqueValues(state.merchants, 'lga') },
      { key: 'verification', label: 'Verification', values: uniqueValues(state.merchants, 'verification_status') },
      { key: 'category', label: 'Category', values: uniqueValues(state.merchants, 'category') },
      {
        key: 'account', label: 'Account status',
        values: uniqueValues(state.merchants.map((m) => ({ account_status: m.account_status || state.profiles.get(m.owner_user_id)?.account_status })), 'account_status'),
      },
      { key: 'status', label: 'Delivery status', values: Object.keys(STATUS_GROUPS) },
    ];
    return `<div class="aloc-filters" role="group" aria-label="Filter location records">
      ${defs.map((def) => `<label class="aloc-filter"><span>${esc(def.label)}</span>
        <select data-filter="${esc(def.key)}">
          <option value="">All</option>
          ${def.values.map((v) => `<option value="${esc(v)}"${state.filters[def.key] === v ? ' selected' : ''}>${esc(def.key === 'status' ? STATUS_GROUPS[v].label : titleCase(v))}</option>`).join('')}
        </select></label>`).join('')}
    </div>`;
  }

  function mapMarkup() {
    const merchants = filteredMerchants();
    const orders = filteredOrders();
    const points = [];
    merchants.forEach((m) => {
      if (validCoord(m.lat, m.lng)) points.push({ kind: 'merchant', id: m.merchant_id, lat: m.lat, lng: m.lng, label: m.display_name || m.business_name || 'Merchant' });
    });
    orders.forEach((o) => {
      if (state.permissions?.deliveries && validCoord(o.delivery_lat, o.delivery_lng)) {
        points.push({ kind: 'order', id: o.order_id, lat: o.delivery_lat, lng: o.delivery_lng, label: o.public_reference || 'Order' });
      }
    });
    const provider = (ctx.mapProvider && typeof ctx.mapProvider.project === 'function')
      ? ctx.mapProvider : createSchematicMapProvider(points);
    const projected = points.map((point) => ({ ...point, xy: provider.project(point.lat, point.lng) }))
      .filter((point) => point.xy && Number.isFinite(point.xy.x) && Number.isFinite(point.xy.y));
    const noCoords = merchants.filter((m) => !validCoord(m.lat, m.lng)).length
      + (state.permissions?.deliveries ? orders.filter((o) => !validCoord(o.delivery_lat, o.delivery_lng)).length : 0);
    const bounds = provider.bounds;

    return `<div class="aloc-map-card">
      <div class="aloc-map-head">
        <div><h3>Schematic location map</h3><p>Only records with real coordinates are plotted. Not to scale; no basemap or third-party SDK.</p></div>
        <span class="aloc-map-count">${projected.length} plotted</span>
      </div>
      <div class="aloc-map-canvas">
        <svg viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="Schematic plot of recorded coordinates" preserveAspectRatio="xMidYMid meet">
          <defs><pattern id="aloc-grid" width="100" height="70" patternUnits="userSpaceOnUse">
            <path d="M100 0H0V70" fill="none" stroke="#EDE9FE" stroke-width="1"/>
          </pattern></defs>
          <rect x="0" y="0" width="${VIEW_W}" height="${VIEW_H}" fill="#FAF8FF"/>
          <rect x="0" y="0" width="${VIEW_W}" height="${VIEW_H}" fill="url(#aloc-grid)"/>
          <path d="M0 ${VIEW_H / 2}H${VIEW_W} M${VIEW_W / 2} 0V${VIEW_H}" stroke="#DDD6FE" stroke-width="1" stroke-dasharray="6 8"/>
          ${projected.map((point) => {
            const r = point.kind === 'merchant' ? 11 : 8;
            return `<g class="aloc-marker aloc-marker--${point.kind}" data-action="select-${point.kind}" data-id="${esc(point.id)}"
                tabindex="0" role="button" aria-label="${esc(point.kind === 'merchant' ? 'Merchant' : 'Order')} ${esc(point.label)}">
              <title>${esc(point.label)}</title>
              <circle cx="${point.xy.x}" cy="${point.xy.y}" r="${r + 6}" class="aloc-marker-halo"/>
              <circle cx="${point.xy.x}" cy="${point.xy.y}" r="${r}" class="aloc-marker-dot"/>
            </g>`;
          }).join('')}
        </svg>
        ${projected.length ? '' : `<div class="aloc-map-empty">No plotted coordinates. ${noCoords ? `${esc(noCoords)} record(s) on file have no lat/lng.` : 'Adjust filters or load location data first.'}</div>`}
      </div>
      <div class="aloc-map-foot">
        <span class="aloc-legend"><i class="aloc-dot aloc-dot--merchant"></i> Merchant business</span>
        <span class="aloc-legend"><i class="aloc-dot aloc-dot--order"></i> Delivery destination</span>
        <span class="aloc-bounds">${bounds ? `Bounds: ${esc(bounds.minLat.toFixed(3))}..${esc(bounds.maxLat.toFixed(3))} lat, ${esc(bounds.minLng.toFixed(3))}..${esc(bounds.maxLng.toFixed(3))} lng` : 'No coordinate bounds available'}</span>
      </div>
    </div>`;
  }

  function detailMarkup() {
    if (!state.selected) {
      return `<div class="aloc-detail aloc-detail--empty">
        ${icon('pin')}<h3>Select a marker or record</h3>
        <p>Merchant and delivery summaries appear here. Precise GPS is only shown after an audited, explicit reveal.</p>
      </div>`;
    }
    const { kind, id } = state.selected;
    const revealed = state.revealed.has(`${kind}:${id}`);
    if (kind === 'merchant') {
      const m = state.merchants.find((row) => row.merchant_id === id);
      if (!m) return `<div class="aloc-detail"><p class="aloc-muted">This merchant is no longer in the loaded result set.</p></div>`;
      const account = m.account_status || state.profiles.get(m.owner_user_id)?.account_status;
      const lat = state.permissions?.precise && revealed && validCoord(m.lat, m.lng) ? String(m.lat) : '••••••';
      const lng = state.permissions?.precise && revealed && validCoord(m.lat, m.lng) ? String(m.lng) : '••••••';
      return `<div class="aloc-detail">
        <div class="aloc-detail-head"><div><span class="aloc-eyebrow">MERCHANT RECORD</span><h3>${esc(m.display_name || m.business_name || 'Unnamed merchant')}</h3></div>${chip(m.verification_status || 'unknown', m.verification_status === 'approved' ? 'success' : 'warn')}</div>
        <div class="aloc-field-grid">
          ${field('Business name', m.business_name)}
          ${field('Category', m.category)}
          ${field('State / LGA', [m.state, m.lga].filter(Boolean).join(' / '))}
          ${field('Account status', account)}
          ${field('Location status', m.location_status)}
          ${field('Accuracy', m.location_accuracy)}
          ${field('Verified at', formatDate(m.location_verified_at, true))}
          ${field('Address', revealed && state.permissions?.precise ? (m.business_address || '—') : maskAddress(m.business_address))}
          ${field('Latitude', lat)}${field('Longitude', lng)}
          ${field('Merchant ID', shortId(m.merchant_id))}
        </div>
        ${state.permissions?.precise
          ? `<button type="button" class="aloc-btn aloc-btn--primary" data-action="reveal" data-kind="merchant" data-id="${esc(m.merchant_id)}">${revealed ? 'Hide precise coordinates' : 'Reveal precise coordinates (audited)'}</button>`
          : `<p class="aloc-locked">${icon('lock')} Precise coordinates require admin permission.</p>`}
        <p class="aloc-fine">Access to precise GPS is logged to admin_audit_events.</p>
      </div>`;
    }
    const o = state.orders.find((row) => row.order_id === id);
    if (!o) return `<div class="aloc-detail"><p class="aloc-muted">This order is no longer in the loaded result set.</p></div>`;
    const assignment = state.assignments.find((a) => a.order_id === o.order_id);
    const merchant = state.merchants.find((m) => m.merchant_id === o.merchant_id);
    const agent = assignment && state.profiles.get(assignment.agent_user_id);
    const group = statusGroup(o.status);
    const hasCoords = validCoord(o.delivery_lat, o.delivery_lng);
    const lat = state.permissions?.precise && revealed && hasCoords ? String(o.delivery_lat) : '••••••';
    const lng = state.permissions?.precise && revealed && hasCoords ? String(o.delivery_lng) : '••••••';
    return `<div class="aloc-detail">
      <div class="aloc-detail-head"><div><span class="aloc-eyebrow">DELIVERY DESTINATION</span><h3>${esc(o.public_reference || shortId(o.order_id))}</h3></div>${chip(group.label, group.tone)}</div>
      <div class="aloc-field-grid">
        ${field('Merchant', merchant ? (merchant.display_name || merchant.business_name) : shortId(o.merchant_id))}
        ${field('Customer', o.customer_full_name)}
        ${field('Fulfilment', o.fulfilment_method)}
        ${field('Status', titleCase(o.status))}
        ${field('Masked address', [maskAddress(o.house_address), o.lga, o.state].filter(Boolean).join(', '))}
        ${field('Assigned agent', agent ? (agent.display_name || agent.full_name) : (assignment ? shortId(assignment.agent_user_id) : 'Unassigned'))}
        ${field('Assignment status', assignment ? titleCase(assignment.status) : 'No assignment')}
        ${field('Order date', formatDate(o.created_at, true))}
        ${field('Latitude', lat)}${field('Longitude', lng)}
      </div>
      ${state.permissions?.precise
        ? `<button type="button" class="aloc-btn aloc-btn--primary" data-action="reveal" data-kind="order" data-id="${esc(o.order_id)}">${revealed ? 'Hide precise coordinates' : 'Reveal precise coordinates (audited)'}</button>`
        : `<p class="aloc-locked">${icon('lock')} Precise coordinates require admin permission.</p>`}
      <p class="aloc-fine">Destination belongs to the customer. Sharing beyond authorised fulfilment staff requires consent and legal review.</p>
    </div>`;
  }

  function merchantRows() {
    const rows = filteredMerchants();
    if (!rows.length) {
      return `<div class="aloc-empty"><strong>No merchants match these filters.</strong><span>Change a filter or refresh to load the latest records.</span></div>`;
    }
    return `<div class="aloc-table" role="table" aria-label="Merchant locations">
      <div class="aloc-tr aloc-tr--head" role="row"><span>Merchant</span><span>Area</span><span>Verification</span><span>Location</span><span></span></div>
      ${rows.map((m) => {
        const account = m.account_status || state.profiles.get(m.owner_user_id)?.account_status;
        return `<div class="aloc-tr" role="row">
          <span><strong>${esc(m.display_name || m.business_name || 'Unnamed merchant')}</strong><small>${esc(m.category || 'No category')}${account ? ` · ${esc(titleCase(account))}` : ''}</small></span>
          <span>${esc([m.lga, m.state].filter(Boolean).join(', ') || 'Area not on file')}</span>
          <span>${chip(m.verification_status || 'unknown', m.verification_status === 'approved' ? 'success' : 'warn')}</span>
          <span>${validCoord(m.lat, m.lng) ? chip('Coordinates on file', 'info') : chip('No coordinates', 'muted')}</span>
          <span><button type="button" class="aloc-btn aloc-btn--ghost" data-action="select-merchant" data-id="${esc(m.merchant_id)}">View</button></span>
        </div>`;
      }).join('')}
    </div>`;
  }

  function deliveryRows() {
    if (!state.permissions?.deliveries) {
      return `<div class="aloc-empty"><strong>Delivery destinations are restricted.</strong><span>Support or admin permission is required to view order destinations.</span></div>`;
    }
    const rows = filteredOrders();
    if (!rows.length) {
      return `<div class="aloc-empty"><strong>No delivery destinations match these filters.</strong><span>Only orders with recorded delivery coordinates appear here.</span></div>`;
    }
    return `<div class="aloc-table" role="table" aria-label="Delivery destinations">
      <div class="aloc-tr aloc-tr--head" role="row"><span>Order</span><span>Customer / merchant</span><span>Address</span><span>Status</span><span></span></div>
      ${rows.map((o) => {
        const group = statusGroup(o.status);
        const merchant = state.merchants.find((m) => m.merchant_id === o.merchant_id);
        const assignment = state.assignments.find((a) => a.order_id === o.order_id);
        const agent = assignment && state.profiles.get(assignment.agent_user_id);
        return `<div class="aloc-tr" role="row">
          <span><strong>${esc(o.public_reference || shortId(o.order_id))}</strong><small>${esc(titleCase(o.fulfilment_method || 'unknown'))} · ${esc(formatDate(o.created_at))}</small></span>
          <span>${esc(o.customer_full_name || 'Customer on file')}<small>${esc(merchant ? (merchant.display_name || merchant.business_name) : shortId(o.merchant_id))}</small></span>
          <span>${esc(maskAddress(o.house_address))}<small>${esc([o.lga, o.state].filter(Boolean).join(', ') || 'Area not on file')}</small></span>
          <span>${chip(group.label, group.tone)}<small>${esc(agent ? (agent.display_name || agent.full_name) : (assignment ? `Agent ${shortId(assignment.agent_user_id)}` : 'Unassigned'))}</small></span>
          <span><button type="button" class="aloc-btn aloc-btn--ghost" data-action="select-order" data-id="${esc(o.order_id)}">View</button></span>
        </div>`;
      }).join('')}
    </div>`;
  }

  function render() {
    if (state.destroyed || !container) return;
    if (!base || !anonKey) {
      container.innerHTML = `<div class="aloc-bootstrap-error" role="alert"><strong>Locations page unavailable</strong><p>This page has not been set up yet. Refresh the page and try again.</p></div>`;
      return;
    }
    if (state.authError) {
      container.innerHTML = `<div class="aloc-bootstrap-error" role="alert"><strong>Staff verification failed</strong><p>${esc(state.authError)}</p><button type="button" class="aloc-btn aloc-btn--primary" data-action="refresh">Try again</button></div>`;
      return;
    }
    if (state.permissions === null) {
      container.innerHTML = `<div class="aloc-app">${skeleton()}</div>`;
      return;
    }
    if (!state.permissions.staff) {
      container.innerHTML = `<div class="aloc-bootstrap-error" role="alert"><strong>Staff access required</strong><p>Location records are restricted to verified staff with an active, MFA-enrolled session. Client-side checks are advisory; server policies are the real control.</p></div>`;
      return;
    }

    const merchants = filteredMerchants();
    const orders = filteredOrders();
    const groups = {};
    Object.keys(STATUS_GROUPS).forEach((key) => { groups[key] = state.orders.filter((o) => statusGroup(o.status).key === key).length; });

    container.innerHTML = `<section class="aloc-app" aria-label="Admin locations">
      <header class="aloc-head">
        <div><span class="aloc-eyebrow">GOKEYA / OPERATIONS</span><h1>Location oversight</h1>
          <p>Merchant business locations and customer delivery destinations, sourced only from recorded coordinates.</p></div>
        <div class="aloc-head-actions">
          <span class="aloc-sync">${state.lastSync ? `Synced ${esc(state.lastSync.toLocaleTimeString('en-NG'))}` : 'Not synced yet'}</span>
          <button type="button" class="aloc-btn aloc-btn--soft" data-action="refresh">${icon('refresh')} Refresh</button>
        </div>
      </header>

      <div class="aloc-notice" role="note">
        ${icon('shield')}
        <div><strong>Consent and legal review required.</strong> Precise GPS is sensitive personal data. Before production, confirm a lawful basis, obtain explicit consent from merchants and customers, define retention and access controls, and complete legal/privacy review. This screen does not grant consent.</div>
      </div>

      ${state.errors.length ? `<div class="aloc-error" role="alert"><strong>Some data could not be loaded</strong><ul>${state.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}

      <div class="aloc-stats" aria-label="Record counts">
        <div><strong>${merchants.length}</strong><span>Merchants in view</span></div>
        <div><strong>${state.permissions.deliveries ? orders.length : 0}</strong><span>Delivery destinations in view</span></div>
        <div><strong>${Object.values(groups).reduce((a, b) => a + b, 0)}</strong><span>Orders with coordinates</span></div>
      </div>

      <div class="aloc-groups" role="group" aria-label="Delivery status groups">
        ${Object.entries(STATUS_GROUPS).map(([key, group]) => `<button type="button" class="aloc-group ${state.filters.status === key ? 'is-active' : ''}" data-action="status" data-status="${esc(key)}">${esc(group.label)} <b>${groups[key]}</b></button>`).join('')}
        <button type="button" class="aloc-group ${!state.filters.status ? 'is-active' : ''}" data-action="status" data-status="">All statuses</button>
      </div>

      ${filterMarkup()}

      <div class="aloc-tabs" role="tablist" aria-label="Location records">
        <button type="button" role="tab" aria-selected="${state.tab === 'merchants'}" class="aloc-tab ${state.tab === 'merchants' ? 'is-active' : ''}" data-action="tab" data-tab="merchants">Merchant locations</button>
        <button type="button" role="tab" aria-selected="${state.tab === 'deliveries'}" class="aloc-tab ${state.tab === 'deliveries' ? 'is-active' : ''}" data-action="tab" data-tab="deliveries">Delivery destinations</button>
      </div>

      ${state.loading ? skeleton() : `<div class="aloc-grid">
        <div class="aloc-grid-main">${mapMarkup()}${state.tab === 'merchants' ? merchantRows() : deliveryRows()}</div>
        <aside class="aloc-grid-side">${detailMarkup()}</aside>
      </div>`}
    </section>`;
  }

  /* ------------------------------- actions ------------------------- */

  async function handleReveal(kind, id) {
    if (!state.permissions?.precise) {
      toast('Precise coordinates require admin permission.', 'error');
      return;
    }
    const key = `${kind}:${id}`;
    if (state.revealed.has(key)) {
      state.revealed.delete(key);
      render();
      return;
    }
    const actor = actorId();
    if (!actor) {
      toast('Your session has no user ID, so this access cannot be audited.', 'error');
      return;
    }
    try {
      // Fail closed: do not show coordinates if the access cannot be recorded.
      await audit('view_precise_location', kind === 'merchant' ? 'merchant' : 'order', id, {
        surface: 'admin-location', fields: ['lat', 'lng'], consent_required: true,
      });
    } catch (err) {
      toast(`Precise coordinates were not shown: audit write failed. ${normalizeError(err)}`, 'error');
      return;
    }
    state.revealed.add(key);
    render();
    toast('Precise coordinates revealed. Access recorded in admin_audit_events.', 'success');
  }

  async function handleClick(event) {
    const target = event.target.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    const action = target.dataset.action;
    if (action === 'refresh') { await refresh(); return; }
    if (action === 'tab') { state.tab = target.dataset.tab === 'deliveries' ? 'deliveries' : 'merchants'; render(); return; }
    if (action === 'status') {
      const next = target.dataset.status || '';
      state.filters.status = state.filters.status === next ? '' : next;
      render();
      return;
    }
    if (action === 'select-merchant' || action === 'select-order') {
      state.selected = { kind: action === 'select-merchant' ? 'merchant' : 'order', id: target.dataset.id };
      render();
      return;
    }
    if (action === 'reveal') { await handleReveal(target.dataset.kind, target.dataset.id); }
  }

  function handleKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    event.preventDefault();
    handleClick(event);
  }

  function handleChange(event) {
    const key = event.target?.dataset?.filter;
    if (!key) return;
    state.filters[key] = event.target.value || '';
    render();
  }

  container.addEventListener('click', handleClick);
  container.addEventListener('change', handleChange);
  container.addEventListener('keydown', handleKeydown);

  const controller = {
    destroy() {
      state.destroyed = true;
      container.removeEventListener('click', handleClick);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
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
export function renderAdminLocation(container, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderAdminLocation requires a DOM container element.');
  }
  return createLocationController(container, ctx || {});
}
