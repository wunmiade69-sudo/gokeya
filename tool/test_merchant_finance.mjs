#!/usr/bin/env node
import assert from 'node:assert/strict';

import { financialSplitMarkup, financialSplitRows } from '../merchant-dashboard/finance-view.js';

const summary = {
  total_sales_kobo: 10000,
  merchant_discounts_kobo: 500,
  commission_kobo: 475,
  processing_fees_kobo: 125,
  refund_adjustments_kobo: 250,
  delivery_proceeds_kobo: 800,
};
const money = (amount) => `₦${(Number(amount) / 100).toFixed(2)}`;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const rows = financialSplitRows(summary, 5);
assert.deepEqual(rows.map(([label, amount]) => [label, amount]), [
  ['Sales revenue', 10000],
  ['Store-funded discount', -500],
  ['GOKEYA commission (5%)', -475],
  ['Processing fees', -125],
  ['Refund adjustments', -250],
  ['Delivery proceeds', 800],
]);

const markup = financialSplitMarkup({ summary, commissionPercent: 5, money, escapeHtml });
assert.match(markup, /Processing fees/);
assert.match(markup, /−₦1\.25/);
assert.match(markup, /Refund adjustments[\s\S]*?−₦2\.50/);
assert.match(markup, /Delivery proceeds[\s\S]*?₦8\.00/);
assert.doesNotMatch(markup, /process_fees_kobo/);

console.log('PASS: merchant financial summary uses the backend processing-fee key and displays deductions with minus signs.');
