/*
 * GOKEYA — payment view helpers.
 *
 * The markup used by the checkout summary, the payment status screen and the
 * receipt. They all show the same money in the same order, so a shopper can
 * read one and understand the next.
 *
 * Money is an integer number of minor units. It is divided by 100 once, in
 * the formatting helper that is passed in.
 */

function escapeText(value = '') {
<<<<<<< HEAD
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
=======
  return String(value ?? '').replace(/[&<>"']/g,
    (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      '"': '&#39;',
    }[char]));
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}

/** A small status pill. The tone carries the colour and the words carry the meaning. */
export function statusChip(label, tone = 'muted') {
  const safeTone = ['success', 'pending', 'danger', 'muted'].includes(tone) ? tone : 'muted';
  return `<span class="pay-chip pay-chip--${safeTone}">${escapeText(label)}</span>`;
}

/**
 * The money lines of an order.
 *
 * `rows` is a list of { label, amount, tone, strong, note }. A negative
 * amount is shown as a reduction. `total` is drawn as the closing line.
 */
export function breakdownMarkup({ money, rows = [], total = null, note = '' }) {
  const line = (row) => {
    const amount = Number(row.amount) || 0;
    const value = amount < 0 ? `-${money(Math.abs(amount))}` : money(amount);
    const allowedTones = ['credit', 'debit', 'muted', 'success', 'pending', 'danger'];
    const tone = allowedTones.includes(row.tone)
      ? ` pay-breakdown__value--${row.tone}`
      : '';
    const strong = row.strong ? ' pay-breakdown__row--strong' : '';
    const noteMarkup = row.note ? `<small>${escapeText(row.note)}</small>` : '';
    return `<div class="pay-breakdown__row${strong}"><span>${escapeText(row.label)}${noteMarkup}</span><strong class="pay-breakdown__value${tone}">${escapeText(value)}</strong></div>`;
  };
  const body = rows.map(line).join('');
  const totalMarkup = total
    ? `<div class="pay-breakdown__row pay-breakdown__row--total"><span>${escapeText(total.label)}</span><strong class="pay-breakdown__value">${escapeText(money(Number(total.amount) || 0))}</strong></div>`
    : '';
  const noteMarkup = note ? `<p class="pay-breakdown__note">${escapeText(note)}</p>` : '';
  return `<div class="pay-breakdown">${body}${totalMarkup}${noteMarkup}</div>`;
}

/**
 * The customer-facing per-store charges of an order.
 *
 * `stores` is a list of {
 *   store_name, subtotal_kobo, discount_kobo, delivery_fee_kobo, total_kobo, status
 * }.
 *
 * Only genuine discounts reduce the customer's total. Merchant commission
 * and net proceeds belong in merchant Finance, never in this breakdown.
 */
export function storeSplitMarkup({ money, stores = [], totalLabel = 'Charged for this store', note = '' }) {
  if (!stores.length) return '';
  const cards = stores.map((store) => {
    const subtotal = Number(store.subtotal_kobo) || 0;
    const discount = Number(store.discount_kobo) || 0;
    const delivery = Number(store.delivery_fee_kobo) || 0;
    const total = Number(store.total_kobo) || 0;
    const rows = [
      { label: 'Product subtotal', amount: subtotal },
      ...(discount > 0 ? [{ label: 'Discount', amount: -discount, tone: 'credit' }] : []),
      { label: 'Delivery', amount: delivery },
    ];
    const head = `<div class="pay-store__head"><strong>${escapeText(store.store_name || 'GOKEYA store')}</strong>${store.status ? statusChip(String(store.status).replace(/_/g, ' '), 'muted') : ''}</div>`;
    const body = breakdownMarkup({ money, rows, total: { label: totalLabel, amount: total } });
    return `<article class="pay-store">${head}${body}</article>`;
  }).join('');
  const noteMarkup = note ? `<p class="pay-breakdown__note">${escapeText(note)}</p>` : '';
  return `<div class="pay-stores">${cards}</div>${noteMarkup}`;
}

/** The line items of an order. */
export function itemLinesMarkup({ money, items = [] }) {
  if (!items.length) return '<p class="pay-empty">No line items are recorded for this order yet.</p>';
  const rows = items.map((item) => {
    const quantity = Number(item.quantity) || 1;
    const name = item.variant_name ? `${item.product_name} (${item.variant_name})` : item.product_name;
    return `<div class="pay-item"><span>${quantity} × ${escapeText(name)}</span><strong>${escapeText(money(item.line_total_kobo))}</strong></div>`;
  }).join('');
  return `<div class="pay-items">${rows}</div>`;
}
