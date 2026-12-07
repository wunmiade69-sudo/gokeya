/*
 * GOKEYA — payment receipt.
 *
 * A receipt is a record of what GOKEYA's backend has verified, nothing else.
 * It is built from the verified receipt function in the database, so a
 * receipt can never exist for a payment that was not confirmed.
 *
 * A signed-in customer opens their own receipt with their order reference.
 * Anyone else needs the phone number used at checkout, which is the same
 * pair of facts the public order tracker already uses.
 */

import {
  refundStateMeta,
  hasVerifiedPayment,
  normaliseReference,
} from './payments.js';
import { statusChip, breakdownMarkup, storeSplitMarkup, itemLinesMarkup } from './payment-views.js';

const LAST_ORDER_KEY = 'paxi-last-order';

/** Partly hidden email, so a printed receipt does not spread an address. */
function maskEmail(value) {
  const email = String(value || '').trim();
  if (!email || !email.includes('@')) return 'Not provided';
  const [local, domain] = email.split('@');
  const head = local.slice(0, 1);
  return `${head}${'*'.repeat(Math.max(2, Math.min(6, local.length - 1)))}@${domain}`;
}

/** Show only the final four characters of a provider transaction reference. */
function maskProviderReference(value) {
  const reference = String(value || '').trim();
  if (!reference) return 'Not recorded';
  if (reference.length <= 4) return '•'.repeat(reference.length);
  return `${'•'.repeat(reference.length - 4)}${reference.slice(-4)}`;
}

function rememberPhone(reference, phone) {
  if (!reference || !phone) return;
  try {
    const stored = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) || 'null');
    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify({
      ...(stored && typeof stored === 'object' ? stored : {}),
      reference,
      displayReference: `PAXI-${reference}`,
      phone,
    }));
  } catch (_) { /* private browsing */ }
}

export function renderReceipt(ctx) {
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
  let destroyed = false;
  let loadVersion = 0;

  const reference = normaliseReference(ctx.reference);
  let phone = String(ctx.phone || '').trim();

  function pageHead(title, description) {
    return `<div class="page-head"><span class="eyebrow">ORDER DOCUMENTS</span><h1>${esc(title)}</h1><p>${esc(description)}</p></div>`;
  }

  async function callReceipt(name, params) {
    const session = getSession?.();
    const token = session?.access_token || anonKey;
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(params || {}),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(payload?.message || 'We could not open that receipt.');
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function renderLookup(message = '') {
    if (destroyed) return;
    setPage(`<div class="page-wrap">${pageHead('Find your receipt.', 'Enter the phone number used at checkout to check whether a verified receipt is available.')}
      <div class="form-card"><form id="receipt-lookup-form" novalidate>
        <div class="field"><label for="receipt-reference">Order reference</label><input id="receipt-reference" readonly value="${esc(reference)}"></div>
        <div class="field"><label for="receipt-phone">Phone number used at checkout</label><input id="receipt-phone" required inputmode="tel" maxlength="30" placeholder="Your phone number" value="${esc(phone)}"></div>
        <p id="receipt-lookup-error" class="form-error" role="alert">${esc(message)}</p>
        <button class="button button-dark full-width" type="submit">Open receipt</button>
      </form>
      <p class="pay-footnote">A receipt is only released once GOKEYA has verified the payment with the payment provider.</p>
      </div></div>`, {
      title: 'Receipt lookup | GOKEYA',
      description: 'Check whether a verified payment receipt is available for your GOKEYA order.',
      path: `/receipt/${reference}`,
    });
    document.getElementById('receipt-lookup-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const nextPhone = document.getElementById('receipt-phone').value.trim();
      const errorBox = document.getElementById('receipt-lookup-error');
      if (!nextPhone) { errorBox.textContent = 'Enter the phone number used at checkout.'; return; }
      phone = nextPhone;
      rememberPhone(reference, phone);
      load(reference, phone);
    });
  }

  function renderReceiptDocument(receipt) {
    if (destroyed || !hasVerifiedPayment(receipt.payment)) return;
    const payment = receipt.payment || null;
    const stores = (receipt.merchants || []).map((store) => {
      return {
        store_name: store.store_name || 'GOKEYA store',
        subtotal_kobo: store.subtotal_kobo,
        discount_kobo: store.discount_kobo,
        delivery_fee_kobo: store.delivery_fee_kobo,
        total_kobo: store.total_kobo,
        status: store.status,
      };
    });

    const coupon = Number(receipt.coupon_discount_kobo) || 0;
    const referral = Number(receipt.referral_discount_kobo) || 0;
    const rows = [
      { label: 'Product subtotal', amount: receipt.subtotal_kobo },
      ...(coupon > 0 ? [{ label: 'Voucher discount', amount: -coupon, tone: 'credit' }] : []),
      ...(referral > 0 ? [{ label: 'Referral discount', amount: -referral, tone: 'credit' }] : []),
      { label: 'Delivery', amount: receipt.delivery_fee_kobo },
    ];

    const refunded = (receipt.refunds || []).filter((refund) => String(refund.status).toLowerCase() === 'successful')
      .reduce((sum, refund) => sum + (Number(refund.amount_kobo) || 0), 0);

    const refundMarkup = (receipt.refunds || []).length
      ? `<div class="pay-refunds">${receipt.refunds.map((refund) => {
        const meta = refundStateMeta(refund.status);
        return `<div class="pay-refund"><div>${statusChip(meta.label, meta.tone)}<span>${esc(refund.reason || 'Refund')}</span></div><strong>${money(refund.amount_kobo)}</strong></div>`;
      }).join('')}</div>${refunded ? `<p class="pay-breakdown__note">${money(refunded)} refunded.</p>` : ''}`
      : '<p class="pay-empty">No refunds are recorded for this order.</p>';

    const fulfilment = String(receipt.fulfilment_method || '').toLowerCase() === 'pickup'
      ? 'Collect from the store'
      : [receipt.house_address, receipt.lga, receipt.state].filter(Boolean).join(', ') || 'Delivery';

    const address = [
      receipt.customer_name,
      maskEmail(receipt.customer_email),
      fulfilment,
    ].filter(Boolean).join(' · ');

    const paymentRows = [
      ['Payment method', payment?.provider ? String(payment.provider).replace(/_/g, ' ') : 'Not recorded'],
      ['Provider reference', maskProviderReference(payment?.provider_reference)],
      ['Amount charged', money(payment?.amount_kobo ?? receipt.total_kobo)],
      ['Paid at', payment?.paid_at ? new Date(payment.paid_at).toLocaleString('en-NG') : 'Not recorded'],
      ['Payment status', payment?.status ? String(payment.status).replace(/_/g, ' ') : 'Not recorded'],
    ].map(([label, value]) => `<div class="pay-facts__item"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');

    const itemMarkup = itemLinesMarkup({ money, items: receipt.items || [] });

    setPage(`<div class="page-wrap receipt-page">
      <div class="pay-receipt" id="pay-receipt">
        <header class="pay-receipt__head">
          <div>
            <span class="eyebrow">GOKEYA</span>
            <h1>Payment Receipt</h1>
            <p class="pay-receipt__ref">Receipt ${esc(payment?.receipt_number || `PAX-${receipt.public_reference}`)} · Order ${esc(receipt.public_reference)}</p>
          </div>
          <div class="pay-receipt__stamp">${statusChip(payment?.status ? String(payment.status).replace(/_/g, ' ') : 'Verified', payment?.status === 'successful' || payment?.status === 'refunded' ? 'success' : 'muted')}</div>
        </header>

        <div class="pay-receipt__meta">
          <div><span>Issued</span><strong>${esc(new Date(receipt.created_at || Date.now()).toLocaleString('en-NG'))}</strong></div>
          <div><span>Billed to</span><strong>${esc(address)}</strong></div>
          <div><span>Order status</span><strong>${esc(String(receipt.status || '').replace(/_/g, ' '))}</strong></div>
        </div>

        <section class="pay-receipt__section">
          <h2>Items</h2>
          ${itemMarkup}
        </section>

        <section class="pay-receipt__section">
          <h2>Payment</h2>
          <div class="pay-facts">${paymentRows}</div>
        </section>

        <section class="pay-receipt__section">
          <h2>Money</h2>
          ${breakdownMarkup({
            money,
            rows,
            total: { label: 'Total charged', amount: receipt.total_kobo },
          })}
          <h3 class="pay-subtitle">Charges by store</h3>
          ${storeSplitMarkup({
            money,
            stores,
          })}
        </section>

        <section class="pay-receipt__section">
          <h2>Refunds</h2>
          ${refundMarkup}
        </section>

        <footer class="pay-receipt__foot">
          <p>This receipt was produced from the payment record GOKEYA verified with the payment provider. Amounts are shown in Nigerian naira.</p>
        </footer>
      </div>

      <div class="pay-receipt__actions">
        <button class="button button-dark" type="button" id="receipt-print">Print receipt</button>
        <button class="button button-light" type="button" id="receipt-share">Share receipt</button>
        <a class="button button-light" href="/payment-status?ref=${encodeURIComponent(receipt.public_reference)}">Payment status</a>
        <a class="button button-light" href="/account?section=orders">My orders</a>
      </div>
    </div>`, {
      title: `Payment Receipt ${payment?.receipt_number || receipt.public_reference} | GOKEYA`,
      description: 'The verified payment receipt for a GOKEYA order.',
      path: `/receipt/${receipt.public_reference}`,
    });

    document.getElementById('receipt-print')?.addEventListener('click', () => window.print());
    document.getElementById('receipt-share')?.addEventListener('click', async () => {
      const url = `${location.origin}/receipt/${encodeURIComponent(receipt.public_reference)}`;
      const shareData = {
        title: 'GOKEYA payment receipt',
        text: `Payment receipt for order ${receipt.public_reference}`,
        url,
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
          return;
        } catch (_) { /* the shopper closed the share sheet */ }
      }
      try {
        await navigator.clipboard.writeText(url);
        toast('Receipt link copied.', 'success');
      } catch (_) {
        toast('Copy this link to share the receipt: ' + url);
      }
    });
  }

  async function load(activeReference, activePhone) {
    if (destroyed) return;
    const version = ++loadVersion;
    const isCurrent = () => !destroyed && version === loadVersion;
    if (!activeReference) {
      renderLookup('This receipt link is missing an order reference.');
      return;
    }
    setPage(`<div class="page-wrap">${pageHead('Checking receipt availability.', 'Checking the payment record before opening a receipt.')}
      <div class="form-card"><p class="status-line" role="status">Checking order ${esc(activeReference)}…</p></div></div>`, {
      title: 'Checking receipt | GOKEYA',
      description: 'Checking whether a verified receipt is available for your GOKEYA order.',
      path: `/receipt/${activeReference}`,
    });

    let receipt = null;
    const session = getSession?.();
    if (session?.access_token) {
      try {
        receipt = await callReceipt('get_order_receipt', { p_public_reference: activeReference });
        if (!isCurrent()) return;
      } catch (error) {
        if (!isCurrent()) return;
        const message = String(error.message || '');
        if (!activePhone && /own order/i.test(message)) {
          renderLookup();
          return;
        }
        if (/confirmed/i.test(message)) {
          renderUnavailable(activeReference, message);
          return;
        }
        if (!activePhone) {
          renderLookup(message);
          return;
        }
      }
    }
    if (!receipt && activePhone) {
      try {
        receipt = await callReceipt('get_public_order_receipt', {
          p_public_reference: activeReference,
          p_customer_phone: activePhone,
        });
        if (!isCurrent()) return;
        rememberPhone(activeReference, activePhone);
      } catch (error) {
        if (!isCurrent()) return;
        renderLookup(error.message || 'We could not open that receipt.');
        return;
      }
    }
    if (!receipt) {
      renderLookup('We could not open that receipt.');
      return;
    }
    if (!hasVerifiedPayment(receipt.payment)) {
      renderUnavailable(activeReference, 'GOKEYA has not recorded a verified payment for this receipt. Check the payment status or contact support before paying again.');
      return;
    }
    renderReceiptDocument(receipt);
  }

  function renderUnavailable(activeReference, message) {
    if (destroyed) return;
    setPage(`<div class="page-wrap">${pageHead('Receipt not available yet.', 'A receipt is released once the payment has been confirmed.')}
      <div class="form-card">
        <div class="empty-state"><strong>No receipt yet.</strong>${esc(message || 'The payment for this order has not been confirmed.')}</div>
        <a class="button button-dark full-width" href="/payment-status?ref=${encodeURIComponent(activeReference)}">Check the payment status</a>
      </div></div>`, {
      title: 'Receipt unavailable | GOKEYA',
      description: 'Check the payment status before opening a verified receipt for your GOKEYA order.',
      path: `/receipt/${activeReference}`,
    });
  }

  let ready = Promise.resolve();
  if (!reference) {
    renderLookup('This receipt link is missing an order reference.');
  } else if (!phone && !getSession?.()?.access_token) {
    renderLookup();
  } else {
    ready = load(reference, phone);
  }

  return {
    ready,
    destroy() { destroyed = true; loadVersion += 1; },
    refresh() { return load(reference, phone); },
  };
}
