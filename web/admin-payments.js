/*
 * GOKEYA — admin payments workspace (self-contained ES module).
 *
 * Public API:
 *   renderAdminPayments(container, ctx) -> controller { destroy(), refresh(), ready }
 *
 * ctx (the same shape the other admin workspaces take):
 *   supabaseUrl, anonKey, navigate?, toast?, money?, escapeHtml?,
 *   getUser?, getSession?
 *
 * WHAT THIS SCREEN SHOWS
 *   - the payment intents GOKEYA recorded, with the reconciliation status;
 *   - the refund queue, with the amount and the reason;
 *   - the reconciliation records, including every mismatch;
 *   - the provider registry and the capability registry, so a senior staff
 *     member can see exactly what each provider is allowed to do.
 *
 * DATA INTEGRITY
 *   - Nothing here marks a payment as paid. Only the payment operations in
 *     the backend change a payment state, and this screen never writes one.
 *   - payment_intents and refunds have column-level grants. The raw provider
 *     payload and the customer payment link are service-role only, so every
 *     read below names the columns it renders.
 *   - Provider settings are written only by a super admin with MFA. The
 *     interface checks the session and the server checks the row again; the
 *     server is the one that decides.
 */

const SESSION_KEY = 'paxi-auth-session';

import { containAdminTables } from './admin-dashboard-ui.js';
import { hasVerifiedPayment } from './payments.js';

const PAYMENT_COLUMNS = [
  'payment_intent_id',
  'order_id',
  'provider',
  'provider_reference',
  'amount_kobo',
  'currency',
  'status',
  'created_at',
  'updated_at',
  'provider_transaction_id',
  'reconciliation_status',
  'refunded_kobo',
  'attempt_count',
  'receipt_number',
  'paid_at',
].join(',');

const REFUND_COLUMNS = [
  'refund_id',
  'order_id',
  'payment_intent_id',
  'amount_kobo',
  'currency',
  'reason',
  'status',
  'provider_refund_id',
  'requested_by',
  'requested_at',
  'updated_at',
  'last_error',
  'refund_type',
  'decision_reason',
].join(',');

const PROVIDER_COLUMNS = [
  'provider',
  'display_name',
  'is_enabled',
  'is_default',
  'environment',
  'supported_countries',
  'supported_currencies',
  'payment_methods',
  'notes',
  'updated_at',
].join(',');

const CAPABILITY_COLUMNS = [
  'capability_id',
  'provider',
  'capability',
  'status',
  'detail',
  'evidence',
  'evidence_url',
  'checked_at',
].join(',');

const CAPABILITY_STATUSES = ['confirmed', 'unsupported', 'awaiting_verification'];

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': `${String.fromCharCode(38)}amp;`,
    '<': `${String.fromCharCode(38)}lt;`,
    '>': `${String.fromCharCode(38)}gt;`,
    '"': `${String.fromCharCode(38)}quot;`,
    "'": `${String.fromCharCode(38)}#39;`,
  }[char]));
}

function shortId(value) {
  const text = String(value || '');
  return text ? `${text.slice(0, 8)}…` : '—';
}

function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-NG', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

function titleCase(value) {
  return String(value || '').replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

/** Summary labels must not imply a bank debit or verification from status alone. */
export function adminPaymentSummary(data, money) {
  const collected = data.payments.filter(hasVerifiedPayment)
    .reduce((sum, payment) => sum + (Number(payment.amount_kobo) || 0), 0);
  const pending = data.payments.filter((payment) => ['created', 'pending', 'processing'].includes(payment.status)).length;
  const failed = data.payments.filter((payment) => payment.status === 'failed').length;
  const refunds = data.refunds.filter((refund) => String(refund.status).toLowerCase() === 'successful')
    .reduce((sum, refund) => sum + (Number(refund.amount_kobo) || 0), 0);
  const mismatches = data.reconciliation.filter((record) => record.status === 'mismatch').length;
  const enabled = data.providers.filter((provider) => provider.is_enabled).length;
  const sandboxOnly = data.providers.length > 0 && data.providers.every((provider) => provider.environment === 'sandbox');
  return [
    ['Collected (gross)', money(collected), 'Verified captured payments; before refunds'],
    ['Payments pending', pending, 'Awaiting provider verification'],
    ['Payments failed', failed, 'Check provider records if a debit is reported'],
    ['Refunded', money(refunds), 'Settled refunds recorded'],
    ['Reconciliation mismatches', mismatches, 'Needs review'],
    ['Providers enabled', `${enabled} of ${data.providers.length}`, sandboxOnly ? 'Sandbox only' : 'See registry environments'],
  ];
}

/** The assurance level of a session, read from the token. A hint, never a grant. */
function assuranceLevel(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return '';
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    return String(claims?.aal || '');
  } catch (_) {
    return '';
  }
}

export function renderAdminPayments(container, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderAdminPayments requires a DOM container element.');
  }
  const base = String(ctx.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(ctx.anonKey || '');
  const esc = typeof ctx.escapeHtml === 'function'
    ? (value) => { try { return String(ctx.escapeHtml(value)); } catch (_) { return fallbackEscape(value); } }
    : fallbackEscape;
  const money = typeof ctx.money === 'function'
    ? (value) => ctx.money(value)
    : (value) => `₦${((Number(value) || 0) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
  const toast = (message, type = 'info') => {
    if (typeof ctx.toast === 'function') {
      try { ctx.toast(message, type); return; } catch (_) { /* fall through */ }
    }
  };

  let destroyed = false;

  function session() {
    try {
      if (typeof ctx.getSession === 'function' && ctx.getSession()?.access_token) return ctx.getSession();
    } catch (_) { /* fall through */ }
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.access_token ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  async function rest(path, { method = 'GET', body, prefer, auth = true } = {}) {
    const headers = { apikey: anonKey, Accept: 'application/json', 'Content-Type': 'application/json' };
    if (auth) {
      const token = session()?.access_token;
      if (!token) {
        const error = new Error('Your session has expired. Sign in again with MFA.');
        error.code = 'AUTH';
        throw error;
      }
      headers.Authorization = `Bearer ${token}`;
    }
    if (prefer) headers.Prefer = prefer;
    const response = await fetch(`${base}/rest/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const error = new Error(payload?.message || payload?.hint || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  async function rpc(name, params = {}) {
    const token = session()?.access_token;
    if (!token) throw new Error('Your session has expired. Sign in again.');
    const response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const error = new Error(payload?.message || payload?.hint || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  /** The badge colours used by the admin control centre. */
  function badge(value = '') {
    const text = String(value || '');
    const tone = /fail|reject|suspend|cancel|refund|mismatch|error|reversed|unsupported/i.test(text) ? 'bad'
      : /paid|delivered|approved|complete|success|matched|confirmed/i.test(text) ? 'ok'
        : /pending|processing|awaiting|eligible|review/i.test(text) ? 'warn' : '';
    return `<span class="adm-badge ${tone}">${esc(text.replaceAll('_', ' '))}</span>`;
  }

  function empty(message = 'No records yet') {
    return `<div class="adm-empty"><strong>${esc(message)}</strong>Data appears here when the records exist.</div>`;
  }

  async function canManageProviders() {
    const token = session()?.access_token;
    if (!token) return { allowed: false, reason: 'Sign in with MFA to manage providers.' };
    if (assuranceLevel(token) !== 'aal2') {
      return { allowed: false, reason: 'Provider settings need a session with multi-factor authentication (aal2).' };
    }
    try {
      const allowed = await rpc('is_staff', { required_role: 'super_admin' });
      if (allowed === true || (typeof allowed === 'string' && allowed.toLowerCase() === 'true')) {
        return { allowed: true, reason: '' };
      }
      return { allowed: false, reason: 'Only a super admin can change the provider registry.' };
    } catch (error) {
      return { allowed: false, reason: error.message || 'The server could not confirm your staff role.' };
    }
  }

  async function loadAll() {
    const [payments, refunds, orders, reconciliation, providers, capabilities] = await Promise.all([
      rest(`payment_intents?select=${PAYMENT_COLUMNS}&order=created_at.desc&limit=200`),
      rest(`refunds?select=${REFUND_COLUMNS}&order=requested_at.desc&limit=200`),
      rest('orders?select=order_id,public_reference,total_kobo,status,created_at&limit=300'),
      rest('payment_reconciliation_records?select=reconciliation_id,provider,provider_reference,payment_intent_id,check_type,expected_kobo,actual_kobo,difference_kobo,currency,status,detail,checked_at&order=checked_at.desc&limit=100'),
      rest(`payment_providers?select=${PROVIDER_COLUMNS}&order=provider`),
      rest(`provider_capabilities?select=${CAPABILITY_COLUMNS}&order=provider,capability`),
    ]);
    return { payments, refunds, orders, reconciliation, providers, capabilities };
  }

  function paymentsTable(data) {
    if (!data.payments.length) return empty('No payment intents yet');
    const orderById = new Map(data.orders.map((order) => [order.order_id, order]));
    const rows = data.payments.map((payment) => {
      const order = orderById.get(payment.order_id) || {};
      return `<tr>
        <td>${esc(order.public_reference || shortId(payment.order_id))}</td>
        <td>${esc(titleCase(payment.provider || '—'))}</td>
        <td>${money(payment.amount_kobo)}</td>
        <td>${badge(payment.status)}</td>
        <td>${badge(payment.reconciliation_status || 'unverified')}</td>
        <td>${esc(payment.receipt_number || '—')}</td>
        <td>${esc(formatDate(payment.paid_at || payment.created_at, true))}</td>
      </tr>`;
    }).join('');
    return `<table class="adm-table"><thead><tr><th>Order</th><th>Provider</th><th>Amount</th><th>Payment</th><th>Reconciliation</th><th>Receipt</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function refundsTable(data) {
    if (!data.refunds.length) return empty('No refund requests');
    const orderById = new Map(data.orders.map((order) => [order.order_id, order]));
    const rows = data.refunds.map((refund) => {
      const order = orderById.get(refund.order_id) || {};
      return `<tr>
        <td class="adm-mask">${esc(shortId(refund.refund_id))}</td>
        <td>${esc(order.public_reference || shortId(refund.order_id))}</td>
        <td>${money(refund.amount_kobo)}</td>
        <td>${badge(refund.status)}</td>
        <td>${esc(refund.refund_type || '—')}</td>
        <td>${esc(refund.reason || refund.decision_reason || '—')}</td>
        <td>${esc(formatDate(refund.requested_at, true))}</td>
      </tr>`;
    }).join('');
    return `<table class="adm-table"><thead><tr><th>Refund</th><th>Order</th><th>Amount</th><th>Status</th><th>Type</th><th>Reason</th><th>Requested</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function reconciliationTable(data) {
    if (!data.reconciliation.length) return empty('No reconciliation records');
    const rows = data.reconciliation.map((record) => `<tr>
      <td>${esc(titleCase(record.provider || '—'))}</td>
      <td>${esc(record.check_type || '—')}</td>
      <td>${money(record.expected_kobo)}</td>
      <td>${money(record.actual_kobo)}</td>
      <td>${money(record.difference_kobo)}</td>
      <td>${badge(record.status)}</td>
      <td>${esc(record.detail || '—')}</td>
      <td>${esc(formatDate(record.checked_at, true))}</td>
    </tr>`).join('');
    return `<table class="adm-table"><thead><tr><th>Provider</th><th>Check</th><th>Expected</th><th>Actual</th><th>Difference</th><th>Status</th><th>Detail</th><th>Checked</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function providerPanel(data, manage) {
    const rows = data.providers.map((provider) => {
      const toggle = manage.allowed
        ? `<button class="adm-btn ghost" data-adm-provider-toggle="${esc(provider.provider)}" data-adm-provider-enabled="${provider.is_enabled ? '1' : '0'}">${provider.is_enabled ? 'Disable' : 'Enable'}</button>`
        : `<span class="adm-mask">read only</span>`;
      return `<tr>
        <td>${esc(titleCase(provider.provider))}</td>
        <td>${esc(provider.display_name || '—')}</td>
        <td>${badge(provider.is_enabled ? 'enabled' : 'disabled')}</td>
        <td>${badge(provider.environment)}</td>
        <td>${esc((provider.supported_countries || []).join(', ') || '—')}</td>
        <td>${esc((provider.supported_currencies || []).join(', ') || '—')}</td>
        <td>${esc((provider.payment_methods || []).join(', ') || '—')}</td>
        <td>${toggle}</td>
      </tr>`;
    }).join('');

    const capabilityRows = data.capabilities.map((capability) => {
      const control = manage.allowed
        ? `<select data-adm-capability="${esc(capability.capability_id)}" data-adm-capability-status="${esc(capability.status)}">
            ${CAPABILITY_STATUSES.map((status) => `<option value="${esc(status)}" ${capability.status === status ? 'selected' : ''}>${esc(status.replace(/_/g, ' '))}</option>`).join('')}
          </select>`
        : badge(capability.status);
      return `<tr>
        <td>${esc(titleCase(capability.provider))}</td>
        <td>${esc(capability.capability)}</td>
        <td>${control}</td>
        <td>${esc(capability.detail || '—')}</td>
        <td>${esc(capability.evidence_url || '—')}</td>
        <td>${esc(formatDate(capability.checked_at))}</td>
      </tr>`;
    }).join('');

    const note = manage.allowed
      ? 'Your current session can request provider changes. The database checks authorization again for every write.'
      : `Provider settings are read only here: ${manage.reason}`;

    return `<div class="adm-note">${esc(note)}</div>
      <div class="adm-panel"><h2>Provider registry</h2>
        <table class="adm-table"><thead><tr><th>Provider</th><th>Name</th><th>State</th><th>Environment</th><th>Countries</th><th>Currencies</th><th>Methods</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table>
      </div>
      <div class="adm-panel"><h2>Capability registry</h2>
        <p class="adm-note">A capability is only ever confirmed, unsupported or awaiting verification. Nothing is assumed.</p>
        <table class="adm-table"><thead><tr><th>Provider</th><th>Capability</th><th>Status</th><th>Detail</th><th>Evidence</th><th>Checked</th></tr></thead><tbody>${capabilityRows}</tbody></table>
      </div>`;
  }

  async function paint() {
    if (destroyed) return;
    container.innerHTML = `<div class="adm-panel"><div class="adm-skel" style="width:60%"></div><div class="adm-skel" style="width:40%"></div><div class="adm-skel" style="width:75%"></div></div>`;
    let data;
    let manage;
    try {
      [data, manage] = await Promise.all([loadAll(), canManageProviders()]);
    } catch (error) {
      if (destroyed) return;
      container.innerHTML = `<div class="adm-panel"><div class="adm-empty"><strong>Could not load the payment records</strong>${esc(error.message)}</div></div>`;
      return;
    }
    if (destroyed) return;

    const cards = adminPaymentSummary(data, money);
    container.innerHTML = `
      <div class="adm-note">Payment state is changed only by the payment operations in the backend. This screen records what happened; it never marks a payment as paid.</div>
      <div class="adm-grid">${cards.map(([label, value, sub]) => `<article class="adm-card"><div class="adm-label">${esc(label)}</div><div class="adm-value">${esc(String(value))}</div><div class="adm-sub">${esc(sub)}</div></article>`).join('')}</div>
      <div class="adm-panel"><h2>Payments</h2>${paymentsTable(data)}</div>
      <div class="adm-panel"><h2>Refund queue</h2>${refundsTable(data)}</div>
      <div class="adm-panel"><h2>Reconciliation</h2>${reconciliationTable(data)}</div>
      ${providerPanel(data, manage)}`;
    containAdminTables(container);

    container.querySelectorAll('[data-adm-provider-toggle]').forEach((button) => {
      button.addEventListener('click', async () => {
        const provider = button.dataset.admProviderToggle;
        const enabled = button.dataset.admProviderEnabled !== '1';
        button.disabled = true;
        try {
          await rest(`payment_providers?provider=eq.${encodeURIComponent(provider)}`, {
            method: 'PATCH',
            body: { is_enabled: enabled },
            prefer: 'return=minimal',
          });
          toast(`${titleCase(provider)} is now ${enabled ? 'enabled' : 'disabled'}.`, 'success');
          await paint();
        } catch (error) {
          toast(error.message, 'error');
          button.disabled = false;
        }
      });
    });

    container.querySelectorAll('[data-adm-capability]').forEach((select) => {
      select.addEventListener('change', async () => {
        const capabilityId = select.dataset.admCapability;
        const status = select.value;
        select.disabled = true;
        try {
          await rest(`provider_capabilities?capability_id=eq.${encodeURIComponent(capabilityId)}`, {
            method: 'PATCH',
            body: { status, checked_at: new Date().toISOString() },
            prefer: 'return=minimal',
          });
          toast(`Capability recorded as ${status.replace(/_/g, ' ')}.`, 'success');
          await paint();
        } catch (error) {
          toast(error.message, 'error');
          select.disabled = false;
        }
      });
    });
  }

  paint();

  return {
    destroy() {
      destroyed = true;
    },
    refresh() {
      return paint();
    },
    get ready() {
      return Promise.resolve();
    },
  };
}
