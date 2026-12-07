#!/usr/bin/env node
import assert from 'node:assert/strict';
import { adminPaymentSummary } from '../web/admin-payments.js';

import {
  errorCodeToUiState,
  forgetPaymentLink,
  hasVerifiedPayment,
  isAllowedPaymentLink,
  paymentStateMeta,
  rememberPaymentLink,
  storedPaymentLink,
} from '../web/payments.js';
import {
  breakdownMarkup,
  itemLinesMarkup,
  statusChip,
  storeSplitMarkup,
} from '../web/payment-views.js';

const money = (amount) => `₦${(Number(amount) / 100).toFixed(2)}`;

assert.match(statusChip('<img src=x onerror=alert(1)>'), /&lt;img/);
assert.doesNotMatch(statusChip('Paid', 'success" onmouseover="alert(1)'), /onmouseover/);

const breakdown = breakdownMarkup({
  money,
  rows: [{ label: '<script>alert(1)</script>', amount: 12500, note: '<img src=x>' }],
  total: { label: 'Total', amount: 12500 },
  note: '<svg onload=alert(1)>',
});
assert.match(breakdown, /&lt;script&gt;/);
assert.match(breakdown, /&lt;img src=x&gt;/);
assert.match(breakdown, /&lt;svg onload=alert\(1\)&gt;/);
assert.doesNotMatch(breakdown, /<script|<img|<svg/);

const stores = storeSplitMarkup({
  money,
  stores: [{
    store_name: '<iframe srcdoc=x>',
    subtotal_kobo: 10000,
    discount_kobo: 0,
    platform_discount_kobo: 0,
    commission_kobo: 500,
    delivery_fee_kobo: 0,
    total_kobo: 10000,
    net_kobo: 9500,
    status: 'paid',
  }],
});
assert.match(stores, /&lt;iframe/);
assert.doesNotMatch(stores, /<iframe/);
assert.match(stores, /Charged for this store/);
assert.doesNotMatch(stores, /commission|net proceeds|discount|95\.00|5\.00/i);

const unpaidStores = storeSplitMarkup({
  money,
  totalLabel: 'Order total for this store',
  stores: [{ subtotal_kobo: 10000, total_kobo: 10000, status: 'pending_payment' }],
});
assert.match(unpaidStores, /Order total for this store/);
assert.doesNotMatch(unpaidStores, /Charged for this store/);
assert.doesNotMatch(unpaidStores, /commission|net proceeds/i);

const discountedStores = storeSplitMarkup({
  money,
  stores: [{ subtotal_kobo: 10000, discount_kobo: 1500, platform_discount_kobo: 500,
    commission_kobo: 450, delivery_fee_kobo: 2000, total_kobo: 10500, net_kobo: 10550 }],
});
assert.match(discountedStores, /Discount/);
assert.match(discountedStores, /-₦15\.00/);
assert.match(discountedStores, /₦105\.00/);
assert.doesNotMatch(discountedStores, /commission|net proceeds|4\.50|105\.50/i);

// A successful-looking redirect, intent or receipt flag is never proof of
// payment. Keep this safety guard testable without Chromium or staging access.
for (const status of ['successful', 'refunded']) {
  assert.equal(hasVerifiedPayment({ status, reconciliation_status: 'verified' }), true);
  for (const reconciliation of [undefined, null, '', 'pending', 'unverified', 'mismatch']) {
    assert.equal(hasVerifiedPayment({ status, reconciliation_status: reconciliation }), false);
  }
}
for (const status of ['created', 'pending', 'processing', 'failed', 'cancelled', 'expired', 'unknown', '']) {
  assert.equal(hasVerifiedPayment({ status, reconciliation_status: 'verified' }), false);
}
for (const payment of [null, undefined, false, {}, { receipt_available: true }]) {
  assert.equal(hasVerifiedPayment(payment), false);
}
assert.doesNotMatch(paymentStateMeta('processing').detail, /provider has taken|funds (?:were |have been )?captured/i);
assert.match(paymentStateMeta('processing').detail, /does not confirm|checking/i);
assert.doesNotMatch(errorCodeToUiState('unexpected_code').message, /nothing was charged|no money was taken/i);
assert.equal(errorCodeToUiState('payment_link_invalid').retryable, false);

const items = itemLinesMarkup({
  money,
  items: [{ product_name: '<svg/onload=alert(1)>', quantity: 1, line_total_kobo: 100 }],
});
assert.match(items, /&lt;svg/);
assert.doesNotMatch(items, /<svg/);

assert.equal(isAllowedPaymentLink('https://checkout.flutterwave.com/pay/abc', 'flutterwave'), true);
assert.equal(isAllowedPaymentLink('https://checkout-v2.dev-flutterwave.com/v3/hosted/pay/test', 'flutterwave'), true);
for (const link of [
  'http://checkout-v2.dev-flutterwave.com/pay/test',
  'https://checkout-v2.dev-flutterwave.com:8443/pay/test',
  'https://user@checkout-v2.dev-flutterwave.com/pay/test',
  'https://checkout-v2.dev-flutterwave.com.attacker.test/pay/test',
  'https://attacker.checkout-v2.dev-flutterwave.com/pay/test',
  'https://other.dev-flutterwave.com/pay/test',
  'https://dev-flutterwave.com/pay/test',
]) assert.equal(isAllowedPaymentLink(link, 'flutterwave'), false, link);
assert.equal(isAllowedPaymentLink('https://checkout-v2.dev-flutterwave.com/pay/test', 'paystack'), false);
assert.equal(isAllowedPaymentLink('https://checkout-v2.dev-flutterwave.com/pay/test', 'unknown'), false);
assert.equal(isAllowedPaymentLink('https://checkout.paystack.com/abc', 'paystack'), true);
assert.equal(isAllowedPaymentLink('http://checkout.paystack.com/abc', 'paystack'), false);
assert.equal(isAllowedPaymentLink('https://paystack.com.attacker.test/abc', 'paystack'), false);
assert.equal(isAllowedPaymentLink('https://attacker.test/abc', 'unknown'), false);
assert.equal(isAllowedPaymentLink('https://paystack.com:8443/abc', 'paystack'), false);
assert.equal(isAllowedPaymentLink('https://user@paystack.com/abc', 'paystack'), false);

const storage = new Map();
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
rememberPaymentLink('ORDER-1', 'https://paystack.com/pay/test', 'paystack');
assert.equal(storedPaymentLink('ORDER-1'), 'https://paystack.com/pay/test');
assert.equal(storedPaymentLink('ORDER-2'), '');
assert.equal(storedPaymentLink('ORDER-1', 'flutterwave'), '');
rememberPaymentLink('ORDER-SANDBOX', 'https://checkout-v2.dev-flutterwave.com/pay/test', 'flutterwave');
assert.equal(storedPaymentLink('ORDER-SANDBOX', 'flutterwave'), 'https://checkout-v2.dev-flutterwave.com/pay/test');
assert.equal(storedPaymentLink('ORDER-SANDBOX', 'paystack'), '');
storage.set('paxi-payment-link', JSON.stringify({
  reference: 'ORDER-1',
  provider: 'paystack',
  link: 'https://attacker.test/',
}));
assert.equal(storedPaymentLink('ORDER-1'), '');
forgetPaymentLink('ORDER-1');
assert.equal(storedPaymentLink('ORDER-1'), '');

const adminData = {
  payments: [
    { status: 'successful', reconciliation_status: 'verified', amount_kobo: 10000 },
    { status: 'refunded', reconciliation_status: 'verified', amount_kobo: 5000 },
    { status: 'successful', reconciliation_status: 'mismatch', amount_kobo: 90000 },
    { status: 'successful', reconciliation_status: 'unverified', amount_kobo: 80000 },
    { status: 'successful', amount_kobo: 70000 },
    ...['created', 'pending', 'processing', 'failed', 'cancelled'].map(status => ({ status, reconciliation_status: 'verified', amount_kobo: 60000 })),
  ],
  refunds: [{ status: 'successful', amount_kobo: 5000 }, { status: 'pending', amount_kobo: 3000 }],
  reconciliation: [{ status: 'mismatch' }],
  providers: [{ is_enabled: false, environment: 'sandbox' }],
};
const adminCards = adminPaymentSummary(adminData, money);
assert.deepEqual(adminCards.map(([label, value]) => [label, value]), [
  ['Collected (gross)', '₦150.00'], ['Payments pending', 3], ['Payments failed', 1],
  ['Refunded', '₦50.00'], ['Reconciliation mismatches', 1], ['Providers enabled', '0 of 1'],
]);
assert.doesNotMatch(JSON.stringify(adminCards), /No money taken|Nothing was charged/i);
assert.match(adminCards[0][2], /before refunds/);
assert.match(adminCards[5][2], /Sandbox only/);
assert.equal(adminPaymentSummary({ ...adminData, providers: [{ is_enabled: false, environment: 'live' }] }, money)[5][2], 'See registry environments');
assert.equal(adminPaymentSummary({ ...adminData, providers: [] }, money)[5][2], 'See registry environments');

console.log('PASS: payment escaping, verified-payment/summary guards, honest pending/failed copy, unpaid labels, provider URL allowlist, and session links.');
