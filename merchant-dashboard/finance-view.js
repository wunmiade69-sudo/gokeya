/** Build the merchant-facing financial summary lines from backend totals. */
export function financialSplitRows(summary = {}, commissionPercent = 5) {
  return [
    ['Sales revenue', Number(summary.total_sales_kobo) || 0, 'Product sales at the listed price'],
    ['Store-funded discount', -(Number(summary.merchant_discounts_kobo) || 0), 'A discount your store paid for'],
    [`GOKEYA commission (${commissionPercent}%)`, -(Number(summary.commission_kobo) || 0), 'Deducted from your eligible product sales, not charged to the customer; delivery is excluded'],
    ['Processing fees', -(Number(summary.processing_fees_kobo) || 0), 'Charged by the payment provider'],
    ['Refund adjustments', -(Number(summary.refund_adjustments_kobo) || 0), 'Money returned to a customer'],
    ['Delivery proceeds', Number(summary.delivery_proceeds_kobo) || 0, 'Delivery charges belong to your store'],
  ];
}

/** Render the signed financial breakdown without changing the backend values. */
export function financialSplitMarkup({ summary, commissionPercent = 5, money, escapeHtml }) {
  return financialSplitRows(summary, commissionPercent).map(([label, amount, note]) => {
    const value = amount < 0 ? `−${money(Math.abs(amount))}` : money(amount);
    return `
      <div class="fin-split__row">
        <span>${escapeHtml(label)}<small>${escapeHtml(note)}</small></span>
        <strong>${escapeHtml(value)}</strong>
      </div>`;
  }).join('');
}
