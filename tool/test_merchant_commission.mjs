#!/usr/bin/env node
// Local contracts against the actual view modules and checkout functions.
// All transport and money fixtures here are synthetic. The separate read-only
// SQL regression exercises the deployed authoritative split, not a JS copy.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';
import vm from 'node:vm';
import { renderReceipt } from '../web/receipt.js';
import { renderPaymentStatus } from '../web/payment-status.js';
import { financialSplitRows } from '../merchant-dashboard/finance-view.js';

const source = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const start = source.indexOf('    function updateTotals() {');
const end = source.indexOf('    fulfilmentInputs.forEach(', start);
assert.ok(start > 0 && end > start, 'locate the real checkout total updater');
const money = (kobo) => `₦${(Number(kobo) / 100).toFixed(2)}`;
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function checkout({ subtotal, discount = 0, delivery = 0, method = 'pickup' }) {
  const nodes = new Map();
  function $(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      value: method, textContent: '', hidden: false,
      querySelector: (child) => $(`${selector} ${child}`),
    });
    return nodes.get(selector);
  }
  const sandbox = vm.createContext({ $, money, subtotal,
    appliedVoucher: discount ? { discountKobo: discount } : null,
    store: { delivery_enabled: true, default_delivery_fee_kobo: delivery },
    voucherSummaryRow: $('#voucher-summary-row'), voucherSummary: $('#voucher-summary'),
  });
  vm.runInContext(source.slice(start, end) + '\nupdateTotals();', sandbox);
  return { total: $('#checkout-total').textContent, nodes };
}

test('₦10,000 product stays ₦10,000 at checkout, with no automatic 5% off or surcharge', () => {
  const { total, nodes } = checkout({ subtotal: 1000000 });
  assert.equal(total, '₦10000.00');
  assert.equal(nodes.get('#voucher-summary-row').hidden, true);
  assert.equal(nodes.has('#checkout-commission'), false);
  assert.equal(nodes.has('#checkout-store-net'), false);
});

test('actual basket subtotal includes every unit of each product', () => {
  const lineStart = source.indexOf('    const lines = state.cart.items.map', source.indexOf('async function renderCheckout()'));
  const lineEnd = source.indexOf('    trackEvent(', lineStart);
  assert.ok(lineStart > 0 && lineEnd > lineStart);
  const context = vm.createContext({
    state: { cart: { items: [{ productId: 'A', quantity: 2 }, { productId: 'B', quantity: 3 }] } },
    products: new Map([['A', { name: 'A', price_kobo: 1000000 }],
      ['B', { name: 'B', price_kobo: 500000, sale_price_kobo: 400000 }]]),
  });
  vm.runInContext(source.slice(lineStart, lineEnd) + '\nglobalThis.checkedSubtotal = subtotal;', context);
  assert.equal(context.checkedSubtotal, 3200000);
  assert.equal(checkout({ subtotal: context.checkedSubtotal }).total, '₦32000.00');
});

test('customer pays product price plus delivery, without commission on either line', () => {
  const { total, nodes } = checkout({ subtotal: 1000000, delivery: 100000, method: 'delivery' });
  assert.equal(total, '₦11000.00');
  assert.equal(nodes.get('#delivery-summary').textContent, '₦1000.00');
});

test('only a separately validated voucher reduces the checkout preview', () => {
  const { total, nodes } = checkout({ subtotal: 1000000, discount: 100000, delivery: 100000, method: 'delivery' });
  assert.equal(total, '₦10000.00');
  assert.equal(nodes.get('#voucher-summary').textContent, '−₦1000.00');
  assert.equal(nodes.get('#voucher-summary-row').hidden, false);
});

test('merchant Finance shows the actual ₦500 deduction and ₦9,500 product proceeds', () => {
  const rows = financialSplitRows({ total_sales_kobo: 1000000, commission_kobo: 50000 }, 5);
  assert.equal(rows.find(([label]) => label === 'GOKEYA commission (5%)')[1], -50000);
  assert.equal(rows.reduce((total, [, amount]) => total + amount, 0), 950000);
  assert.match(rows.find(([label]) => label === 'GOKEYA commission (5%)')[2], /not charged to the customer/);
});

const previous = Object.fromEntries(['fetch', 'document', 'sessionStorage'].map((key) => [key, globalThis[key]]));
after(() => {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});
globalThis.document = { getElementById: () => null };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };

const ORDER = 'eeeeeeee-1111-4111-8111-111111111111';
const STORE = 'eeeeeeee-2222-4222-8222-222222222222';
const fixtures = [
  { name: 'one product', subtotal: 1000000, total: 1000000, commission: 50000 },
  { name: 'three units', subtotal: 3000000, total: 3000000, commission: 150000 },
  { name: 'delivery', subtotal: 1000000, delivery: 100000, total: 1100000, commission: 50000 },
  { name: 'explicit voucher and referral', subtotal: 1000000, coupon: 100000, referral: 50000,
    total: 850000, commission: 45000 },
];

async function renderFixture(render, f, signedIn) {
  const requests = [], pages = [];
  const payment = { status: 'successful', reconciliation_status: 'verified', amount_kobo: f.total,
    receipt_number: 'SYNTHETIC-RECEIPT', provider: 'synthetic', paid_at: '2026-12-05T12:00:00Z' };
  const store = { merchant_id: STORE, order_merchant_id: STORE, store_name: 'Synthetic Store',
    subtotal_kobo: f.subtotal, discount_kobo: (f.coupon || 0) + (f.referral || 0),
    commission_kobo: f.commission, merchant_net_kobo: f.subtotal - (f.coupon || 0) - f.commission + (f.delivery || 0),
    delivery_fee_kobo: f.delivery || 0, total_kobo: f.total, status: 'paid' };
  const order = { ...store, order_id: ORDER, public_reference: 'SYNTHETICORDER01',
    coupon_discount_kobo: f.coupon || 0, referral_discount_kobo: f.referral || 0,
    paxi_fee_kobo: f.commission, payment, merchants: [store], items: [], refunds: [],
    payment_state: 'successful', receipt_available: true };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, method: options?.method || 'GET' });
    const pathname = new URL(url).pathname;
    let payload;
    if (pathname === '/rest/v1/rpc/get_order_receipt' || pathname === '/rest/v1/rpc/get_public_order_receipt' ||
        pathname === '/rest/v1/rpc/get_order_payment_status') payload = order;
    else if (pathname === '/rest/v1/orders') payload = [order];
    else if (pathname === '/rest/v1/order_merchants') payload = [store];
    else if (pathname === '/rest/v1/merchants') payload = [{ merchant_id: STORE, display_name: 'Synthetic Store' }];
    else throw new Error(`Unexpected request ${pathname}`);
    return { ok: true, json: async () => structuredClone(payload) };
  };
  const view = render({ supabaseUrl: 'https://synthetic.invalid', anonKey: 'synthetic-not-a-key',
    reference: order.public_reference, phone: '+2340000000000',
    getSession: () => signedIn ? { access_token: 'synthetic-not-a-token' } : null,
    getUser: () => signedIn ? { id: ORDER } : null,
    setPage: (html) => pages.push(html), money, escapeHtml, toast() {}, navigate() {},
  });
  try { await view.ready; } finally { view.destroy(); }
  return { html: pages.at(-1), requests };
}

for (const f of fixtures) {
  test(`actual receipt renderer: ${f.name} has customer charges only`, async () => {
    const { html, requests } = await renderFixture(renderReceipt, f, true);
    assert.match(html, /Payment Receipt/);
    assert.match(html, /Charges by store/);
    assert.ok(html.includes(`Total charged</span><strong class="pay-breakdown__value">${money(f.total)}`));
    assert.doesNotMatch(html, /commission|store proceeds|net proceeds|5%/i);
    assert.equal(requests.length, 1, 'receipt must not fetch merchant accounting for the customer');
    if (f.coupon) assert.ok(html.includes(`-${money(f.coupon)}`));
    if (f.referral) assert.ok(html.includes(`-${money(f.referral)}`));
    if (!f.coupon && !f.referral) assert.doesNotMatch(html, /discount/i);
  });
  test(`actual payment status renderer: ${f.name} has no merchant commission credit`, async () => {
    const { html, requests } = await renderFixture(renderPaymentStatus, f, true);
    assert.match(html, /Total charged/);
    assert.ok(html.includes(money(f.total)));
    assert.doesNotMatch(html, /commission|store proceeds|net proceeds|5%/i);
    assert.ok(requests.every(({ url }) => !/commission_kobo|merchant_net_kobo|paxi_fee_kobo/.test(url)));
    if (f.coupon) assert.ok(html.includes(`-${money(f.coupon)}`));
    if (f.referral) assert.ok(html.includes(`-${money(f.referral)}`));
    if (!f.coupon && !f.referral) assert.doesNotMatch(html, /discount/i);
  });
}

test('public verified receipt has the same customer-only total without an account', async () => {
  const { html, requests } = await renderFixture(renderReceipt, fixtures[0], false);
  assert.match(html, /Total charged/);
  assert.ok(html.includes('₦10000.00'));
  assert.doesNotMatch(html, /commission|net proceeds|discount/i);
  assert.ok(requests[0].url.endsWith('/get_public_order_receipt'));
});

test('native customer checkout, receipt and PDF source keep merchant commission out of charge rows', () => {
  for (const file of ['storefront/presentation/checkout_page.dart',
    'payments/presentation/payment_receipt_page.dart', 'payments/presentation/payment_receipt_pdf.dart']) {
    const dart = readFileSync(new URL(`../lib/features/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(dart, /commissionKobo|'GOKEYA commission'/, file);
    assert.match(dart, /[Vv]oucher/);
    assert.match(dart, /Referral discount/);
  }
  const nativeReceipt = readFileSync(new URL('../lib/features/payments/presentation/payment_receipt_page.dart', import.meta.url), 'utf8');
  const nativePdf = readFileSync(new URL('../lib/features/payments/presentation/payment_receipt_pdf.dart', import.meta.url), 'utf8');
  assert.match(nativeReceipt, /_amountRow\('Discount', -merchant\.discountKobo\)/);
  assert.match(nativePdf, /_storeRow\('Discount', -merchant\.discountKobo/);
  // These are source guards only: Flutter/Dart execution is a separate blocked check.
});
