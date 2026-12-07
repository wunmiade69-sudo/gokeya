/*
 * GOKEYA — payment status screen.
 *
 * This screen answers one question: what does GOKEYA's backend know about
 * this payment?
 *
 * It never says a payment succeeded because the browser came back from the
 * payment provider. A redirect is not proof. The state on this screen comes
 * from public.get_order_payment_status(), which only reports a verified
 * payment, and it is refreshed on its own while a payment is still moving.
 */

import {
  paymentStateMeta,
  refundStateMeta,
  hasVerifiedPayment,
  normaliseReference,
  storedPaymentLink,
  HTML_AMP,
} from './payments.js';
import { statusChip, breakdownMarkup, storeSplitMarkup } from './payment-views.js';

const LAST_ORDER_KEY = 'paxi-last-order';
const POLL_INTERVAL_MS = 15000;

/** The phone number used at checkout, kept on this device only. */
function rememberOrder(reference, phone, storeName = '') {
  if (!reference || !phone) return;
  try {
    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify({
      reference,
      displayReference: `PAXI-${reference}`,
      phone,
      storeName,
    }));
  } catch (_) { /* private browsing */ }
}

function knownPhone(reference) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) || 'null');
    if (!stored) return '';
    if (stored.reference && normaliseReference(stored.reference) !== reference) return '';
    return String(stored.phone || '').trim();
  } catch (_) {
    return '';
  }
}

export function renderPaymentStatus(ctx) {
  const {
    supabaseUrl,
    anonKey,
    getSession,
    getUser,
    setPage,
    money,
    escapeHtml,
    toast,
    navigate,
  } = ctx;
  const esc = escapeHtml;
  let timer = null;
  let destroyed = false;
  let loadVersion = 0;

  let reference = normaliseReference(ctx.reference);
  let phone = String(ctx.phone || '').trim() || knownPhone(reference);

  function stopPolling() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedulePoll() {
    stopPolling();
    if (destroyed) return;
    timer = setTimeout(() => { load(reference, phone, { silent: true }); }, POLL_INTERVAL_MS);
  }

  function pageHead(title, description) {
    return `<div class="page-head"><span class="eyebrow">PAYMENT STATUS</span><h1>${esc(title)}</h1><p>${esc(description)}</p></div>`;
  }

  /** The form used when the reference or the phone number is missing. */
  function renderLookup(message = '', notice = '') {
    if (destroyed) return;
    const referenceValue = ctx.reference || '';
    setPage(`<div class="page-wrap">${pageHead('Check a payment.', 'Enter the order reference and the phone number used at checkout.')}
      <div class="form-card"><form id="pay-lookup-form" novalidate>
        <div class="field"><label for="pay-lookup-reference">Order reference</label><input id="pay-lookup-reference" required maxlength="40" placeholder="Your order reference" value="${esc(referenceValue)}"></div>
        <div class="field"><label for="pay-lookup-phone">Phone number used at checkout</label><input id="pay-lookup-phone" required inputmode="tel" maxlength="30" placeholder="Your phone number" value="${esc(phone)}"></div>
        <p id="pay-lookup-error" class="form-error" role="alert">${esc(message)}</p>
        <button class="button button-dark full-width" type="submit">Show payment status</button>
      </form>${notice}</div></div>`, {
      title: 'Payment status | GOKEYA',
      description: 'Check the confirmed payment status of your GOKEYA order.',
      path: '/payment-status',
    });
    const form = document.getElementById('pay-lookup-form');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const nextReference = normaliseReference(document.getElementById('pay-lookup-reference').value);
      const nextPhone = document.getElementById('pay-lookup-phone').value.trim();
      const errorBox = document.getElementById('pay-lookup-error');
      if (!nextReference) { errorBox.textContent = 'Enter the order reference from checkout.'; return; }
      if (!nextPhone) { errorBox.textContent = 'Enter the phone number used at checkout.'; return; }
      const query = `?ref=${encodeURIComponent(nextReference)}`;
      history.replaceState(null, '', `/payment-status${query}`);
      reference = nextReference;
      phone = nextPhone;
      rememberOrder(nextReference, nextPhone);
      load(nextReference, nextPhone);
    });
  }

  /** The money breakdown of the order, when the signed-in customer may read it. */
  async function loadOrderBreakdown(orderId) {
    const session = getSession?.();
    const token = session?.access_token || anonKey;
    if (!orderId || !session?.access_token) return null;
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/order_merchants?order_id=eq.${encodeURIComponent(orderId)}&select=order_merchant_id,merchant_id,subtotal_kobo,discount_kobo,delivery_fee_kobo,total_kobo,status`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      if (!response.ok) return null;
      const rows = await response.json().catch(() => []);
      if (!Array.isArray(rows) || !rows.length) return null;
      const merchantIds = [...new Set(rows.map((row) => row.merchant_id).filter(Boolean))];
      let names = new Map();
      if (merchantIds.length) {
        try {
          const nameResponse = await fetch(`${supabaseUrl}/rest/v1/merchants?merchant_id=in.(${merchantIds.map((id) => encodeURIComponent(id)).join(',')})&select=merchant_id,display_name,business_name`, {
            headers: { apikey: anonKey, Authorization: `Bearer ${token}`, Accept: 'application/json' },
          });
          if (nameResponse.ok) {
            const nameRows = await nameResponse.json().catch(() => []);
            if (Array.isArray(nameRows)) {
              names = new Map(nameRows.map((row) => [row.merchant_id, row.display_name || row.business_name || 'GOKEYA store']));
            }
          }
        } catch (_) { /* the store name is optional */ }
      }
      return rows.map((row) => ({ ...row, store_name: names.get(row.merchant_id) || 'GOKEYA store' }));
    } catch (_) {
      return null;
    }
  }

  /** The customer order header (subtotal, discounts, delivery, total). */
  async function loadOrderTotals(orderId) {
    const session = getSession?.();
    const token = session?.access_token || anonKey;
    if (!orderId || !session?.access_token) return null;
    const userId = getUser?.()?.id;
    if (!userId) return null;
    try {
      const query = `orders?order_id=eq.${encodeURIComponent(orderId)}${HTML_AMP}customer_user_id=eq.${encodeURIComponent(userId)}&select=order_id,subtotal_kobo,coupon_discount_kobo,referral_discount_kobo,delivery_fee_kobo,total_kobo,currency,fulfilment_method,status`;
      const response = await fetch(`${supabaseUrl}/rest/v1/${query}`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      if (!response.ok) return null;
      const rows = await response.json().catch(() => []);
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    } catch (_) {
      return null;
    }
  }

  function renderState(status, { order = null, stores = null } = {}) {
    if (destroyed) return;
    const reportedState = String(status.payment_state || '').toLowerCase();
    const confirmedState = ['successful', 'refund_pending', 'refund_partial', 'refund_completed'].includes(reportedState);
    const verified = confirmedState && hasVerifiedPayment(status.payment);
    const meta = paymentStateMeta(confirmedState && !verified ? 'unknown' : reportedState);
    const payment = verified ? status.payment : null;
    const totalLabel = verified ? 'Total charged' : 'Order total';
    const refunds = Array.isArray(status.refunds) ? status.refunds : [];
    const refunded = Number(status.refunded_kobo) || 0;

    const facts = [
      ['Order reference', status.public_reference || reference || '—'],
      [totalLabel, money(status.total_kobo || 0)],
      ['Payment method', payment?.provider ? String(payment.provider).replace(/_/g, ' ') : 'Not confirmed yet'],
      ['Payment attempts', String(Number(status.attempt_count) || 0)],
      ['Receipt number', verified && status.receipt_number ? status.receipt_number : 'Available once the payment is confirmed'],
    ];
    if (payment?.paid_at) facts.push(['Paid at', new Date(payment.paid_at).toLocaleString('en-NG')]);

    const factMarkup = facts.map(([label, value]) => `<div class="pay-facts__item"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');

    const rows = [];
    if (order) {
      rows.push({ label: 'Product subtotal', amount: order.subtotal_kobo });
      const coupon = Number(order.coupon_discount_kobo) || 0;
      const referral = Number(order.referral_discount_kobo) || 0;
      if (coupon) rows.push({ label: 'Voucher discount', amount: -coupon, tone: 'credit' });
      if (referral) rows.push({ label: 'Referral discount', amount: -referral, tone: 'credit' });
      rows.push({ label: 'Delivery', amount: order.delivery_fee_kobo });
    } else {
      rows.push({ label: totalLabel, amount: status.total_kobo });
    }
    const breakdown = breakdownMarkup({
      money,
      rows,
      total: order ? { label: totalLabel, amount: order.total_kobo } : null,
      note: order ? '' : 'Sign in with the account that placed the order to see the full breakdown.',
    });

    const storeMarkup = stores && stores.length
      ? storeSplitMarkup({
        money,
        totalLabel: verified ? 'Charged for this store' : 'Order total for this store',
        stores: stores.map((row) => ({
          store_name: row.store_name || 'GOKEYA store',
          subtotal_kobo: row.subtotal_kobo,
          discount_kobo: row.discount_kobo,
          delivery_fee_kobo: row.delivery_fee_kobo,
          total_kobo: row.total_kobo,
          status: row.status,
        })),
      })
      : '';

    const refundMarkup = refunds.length
      ? `<div class="pay-refunds">${refunds.map((refund) => {
        const refundMeta = refundStateMeta(refund.status);
        return `<div class="pay-refund"><div>${statusChip(refundMeta.label, refundMeta.tone)}<span>${esc(refund.reason || 'Refund')}</span></div><strong>${money(refund.amount_kobo)}</strong></div>`;
      }).join('')}</div>${refunded ? `<p class="pay-breakdown__note">${money(refunded)} refunded so far.</p>` : ''}`
      : '<p class="pay-empty">No refunds are recorded for this order.</p>';

    const receiptAction = verified && status.receipt_available === true
      ? `<a class="button button-dark" href="/receipt/${encodeURIComponent(status.public_reference || reference)}">View payment receipt</a>`
      : '';
    // The hosted payment link is a customer secret the backend does not let
    // the browser read back. This session still holds the one the checkout
    // received, so the shopper can carry on paying without starting again.
    const hostedLink = storedPaymentLink(
      status.public_reference || reference,
      payment?.provider,
    );
    const payAction = hostedLink && ['awaiting', 'processing'].includes(meta.key)
      ? `<a class="button button-dark" href="${esc(hostedLink)}" rel="noopener">Continue to payment</a>`
      : '';
    const paymentHelp = ['failed', 'cancelled', 'expired', 'duplicate_prevention', 'unknown'].includes(meta.key)
      ? '<a class="button button-light" href="/support">Get payment help</a>'
      : '';
    const trackAction = `<a class="button button-light" href="/order-track?ref=${encodeURIComponent(status.public_reference || reference)}">Track this order</a>`;

    const polling = ['awaiting', 'processing'].includes(meta.key)
      ? '<p class="pay-status__polling">This page checks the backend every 15 seconds while the payment is moving.</p>'
      : '';

    setPage(`<div class="page-wrap">${pageHead('Payment status', 'This page reads the payment record GOKEYA holds. A browser redirect alone never confirms a payment.')}
      <section class="pay-status" data-state="${esc(meta.key)}">
        <div class="pay-status__head">${statusChip(meta.label, meta.tone)}<h2>${esc(meta.headline)}</h2><p>${esc(meta.detail)}</p></div>
        <div class="pay-facts">${factMarkup}</div>
        <div class="pay-status__actions">${payAction}${receiptAction}${paymentHelp}${trackAction}</div>
        ${polling}
      </section>
      <div class="form-card"><h2 class="pay-section-title">Order money</h2>${breakdown}${storeMarkup}</div>
      <div class="form-card"><h2 class="pay-section-title">Refunds</h2>${refundMarkup}</div>
      <p class="pay-footnote">Nothing on this page is guessed. Every amount comes from the order and payment records GOKEYA stores.</p>
    </div>`, {
      title: `Payment status | ${status.public_reference || reference || 'GOKEYA'}`,
      description: 'The confirmed payment status of your GOKEYA order.',
      path: '/payment-status',
    });
  }

  async function load(activeReference, activePhone, { silent = false } = {}) {
    if (destroyed) return;
    const version = ++loadVersion;
    const isCurrent = () => !destroyed && version === loadVersion;
    stopPolling();
    if (!activeReference || !activePhone) {
      renderLookup();
      return;
    }
    if (!silent) {
      setPage(`<div class="page-wrap">${pageHead('Payment status', 'Checking the payment record GOKEYA holds.')}
        <div class="form-card"><p class="status-line">Asking GOKEYA about ${esc(activeReference)}…</p></div></div>`, {
        title: 'Payment status | GOKEYA',
        description: 'The confirmed payment status of your GOKEYA order.',
        path: '/payment-status',
      });
    }
    const session = getSession?.();
    const token = session?.access_token || anonKey;
    let status = null;
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_order_payment_status`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          p_public_reference: activeReference,
          p_customer_phone: activePhone,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!isCurrent()) return;
      if (!response.ok) {
        stopPolling();
        renderLookup('We could not find an order with that reference and phone number. Check them and try again.');
        return;
      }
      status = payload;
    } catch (_) {
      if (!isCurrent()) return;
      stopPolling();
      renderLookup('We could not reach GOKEYA. Check your connection and try again.');
      return;
    }
    if (!isCurrent()) return;
    if (!status || typeof status !== 'object' || Array.isArray(status)) {
      renderLookup('We could not read the payment status. Try again or contact support.');
      return;
    }

    rememberOrder(status.public_reference || activeReference, activePhone);

    const [order, stores] = await Promise.all([
      loadOrderTotals(status.order_id),
      loadOrderBreakdown(status.order_id),
    ]);
    if (!isCurrent()) return;

    renderState(status, { order, stores });

    if (['awaiting', 'processing'].includes(String(status.payment_state || '').toLowerCase())) {
      schedulePoll();
    } else {
      stopPolling();
    }
  }

  let ready = Promise.resolve();
  if (!reference || !phone) {
    renderLookup();
  } else {
    ready = load(reference, phone);
  }

  return {
    ready,
    destroy() {
      destroyed = true;
      loadVersion += 1;
      stopPolling();
    },
    refresh() {
      return load(reference, phone);
    },
  };
}
