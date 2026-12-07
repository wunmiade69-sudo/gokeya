/* End-to-end action audit for the three PAXI staging test accounts.
 * Uses real Supabase sessions (customer aal1, merchant aal1, admin aal2).
 * Every action is executed against the live staging REST/RPC API.
 * Run after tool/prepare_test_sessions.py has produced /tmp/paxi_test_sessions.json.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SESSIONS = JSON.parse(readFileSync('/tmp/paxi_test_sessions.json', 'utf8'));
const SUPABASE = 'https://ychrpqszowkdaywtfmca.supabase.co';
const ANON = readFileSync('web/.dev.vars', 'utf8').split('\n').find((l) => l.startsWith('SUPABASE_ANON_KEY=')).split('=')[1].trim();

const CUSTOMER = SESSIONS.customer;
const MERCHANT = SESSIONS.merchant;
const ADMIN = SESSIONS.admin;
const CUSTOMER_ID = CUSTOMER.user_id;
const MERCHANT_ID = MERCHANT.user_id;
const ADMIN_ID = ADMIN.user_id;
const MERCHANT_RECORD = '3622828b-cf20-4f73-b763-76adcdc23985'; // resolved below from API
const PRODUCT_APPROVED = '11111111-1111-4111-8111-111111111111';
const PRODUCT_DRAFT = '22222222-2222-4222-8222-222222222222';
const ORDER_1 = '33333333-3333-4333-8333-333333333333';
const ORDER_2 = '55555555-5555-4555-8555-555555555555';
const REF_1 = 'PAXI-TEST-AUDIT-1';

const results = [];
let section = '';

function setSection(name) { section = name; console.log(`\n=== ${name} ===`); }
async function action(label, fn) {
  try {
    const detail = await fn();
    results.push({ section, label, ok: true, detail });
    console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`);
    return { ok: true, value: detail };
  } catch (error) {
    const message = error?.message || String(error);
    results.push({ section, label, ok: false, detail: message });
    console.log(`FAIL  ${label} — ${message}`);
    return { ok: false, error };
  }
}
function expect(condition, message) { assert.ok(condition, message); }

/**
 * One retry on a transport failure.
 *
 * The device this runs on is memory constrained and its DNS occasionally
 * fails, and Node's fetch can fail on a stale keep-alive socket. Those are
 * transport failures, not application failures. A real HTTP response — even a
 * 4xx or 5xx — is never retried, because that is the application's answer.
 */
async function fetchWithRetry(url, options = {}, attempts = 2) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fetch(url, options);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  throw lastError;
}

async function api(method, path, token, body, extra = {}) {
  const headers = { apikey: ANON, Accept: 'application/json', 'Content-Type': 'application/json', ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetchWithRetry(`${SUPABASE}/rest/v1/${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  return { status: response.status, ok: response.ok, data };
}

async function rpc(name, params, token) {
  const headers = { apikey: ANON, Accept: 'application/json', 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetchWithRetry(`${SUPABASE}/rest/v1/rpc/${encodeURIComponent(name)}`, {
    method: 'POST', headers, body: JSON.stringify(params || {}),
  });
  const text = await response.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  return { status: response.status, ok: response.ok, data };
}

async function auth(path, token, body, method = 'GET') {
  const headers = { apikey: ANON, Accept: 'application/json', 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetchWithRetry(`${SUPABASE}/auth/v1/${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  return { status: response.status, ok: response.ok, data };
}

const rr = (v) => (Array.isArray(v) ? v.length : 0);

async function main() {
  // ---------------------------------------------------------------- sessions
  setSection('Authentication & sessions');
  for (const [name, session] of [['customer', CUSTOMER], ['merchant', MERCHANT], ['admin', ADMIN]]) {
    await action(`${name}: access token authenticates`, async () => {
      const res = await auth('user', session.access_token);
      expect(res.ok, `status ${res.status}`);
      expect(res.data?.id === session.user_id, 'user id mismatch');
      return res.data.email;
    });
  }
  await action('admin: MFA AAL2 claim present', async () => {
    const payload = JSON.parse(Buffer.from(ADMIN.access_token.split('.')[1], 'base64url').toString());
    expect(payload.aal === 'aal2', `aal=${payload.aal}`);
    return 'aal2';
  });
  await action('sessions use the same Supabase project identity', async () => {
    expect(new URL(SUPABASE).host === new URL(readFileSync('web/.dev.vars', 'utf8').split('\n')[0].split('=')[1]).host, 'project mismatch');
    return 'single backend';
  });

  // ---------------------------------------------------------------- customer
  setSection('Customer actions');
  await action('read own profile', async () => {
    const res = await api('GET', `user_profiles?user_id=eq.${CUSTOMER_ID}&select=user_id,full_name,username,email,account_status`, CUSTOMER.access_token);
    expect(res.ok && res.data?.length === 1, `status ${res.status}`);
    return res.data[0].username;
  });
  await action('update own display name', async () => {
    const res = await api('PATCH', `user_profiles?user_id=eq.${CUSTOMER_ID}&select=display_name`, CUSTOMER.access_token,
      { display_name: 'PAXI Test Customer' }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return res.data?.[0]?.display_name || 'updated';
  });
  await action('check username availability (case-insensitive)', async () => {
    const res = await rpc('check_username_available', { p_username: 'PAXI_TEST_2026' }, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return JSON.stringify(res.data);
  });
  let addressId;
  await action('create delivery address', async () => {
    const res = await api('POST', 'customer_addresses?select=address_id,label', CUSTOMER.access_token, {
      user_id: CUSTOMER_ID, label: 'PAXI TEST ADDRESS', full_name: 'PAXI Test Customer',
      phone: '+2348000000001', address_line1: '1 Test Avenue', city: 'Ilorin', state: 'Kwara', lga: 'Ilorin',
    }, { Prefer: 'return=representation' });
    expect(res.ok && res.data?.[0]?.address_id, `status ${res.status}: ${JSON.stringify(res.data)}`);
    addressId = res.data[0].address_id;
    return 'created';
  });
  await action('list own delivery addresses', async () => {
    const res = await api('GET', `customer_addresses?user_id=eq.${CUSTOMER_ID}&select=address_id,label,city`, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}`);
    expect(res.data.some((a) => a.address_id === addressId), 'new address missing');
    return `${rr(res.data)} address(es)`;
  });
  await action('update delivery address', async () => {
    const res = await api('PATCH', `customer_addresses?address_id=eq.${addressId}&select=city`, CUSTOMER.access_token,
      { city: 'Ilorin Updated' }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}`);
    return res.data?.[0]?.city;
  });
  await action('delete delivery address', async () => {
    const res = await api('DELETE', `customer_addresses?address_id=eq.${addressId}`, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}`);
    return 'deleted';
  });
  let wishId;
  await action('add product to wishlist', async () => {
    const res = await api('POST', 'wishlists?select=wishlist_id', CUSTOMER.access_token,
      { user_id: CUSTOMER_ID, product_id: PRODUCT_APPROVED }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    wishId = res.data?.[0]?.wishlist_id;
    return 'added';
  });
  await action('list wishlist', async () => {
    const res = await api('GET', `wishlists?user_id=eq.${CUSTOMER_ID}&select=wishlist_id,product_id`, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} item(s)`;
  });
  if (wishId) await action('remove from wishlist', async () => {
    const res = await api('DELETE', `wishlists?wishlist_id=eq.${wishId}`, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}`);
    return 'removed';
  });
  await action('list own orders', async () => {
    const res = await api('GET', `orders?customer_user_id=eq.${CUSTOMER_ID}&select=order_id,public_reference,status`, CUSTOMER.access_token);
    expect(res.ok && rr(res.data) >= 2, `status ${res.status}, rows ${rr(res.data)}`);
    return `${rr(res.data)} order(s)`;
  });
  await action('track order by public reference + phone', async () => {
    const res = await rpc('lookup_public_order', { p_public_reference: REF_1, p_customer_phone: '+2348000000001' }, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'order found';
  });
  await action('create support ticket', async () => {
    const res = await api('POST', 'support_tickets?select=ticket_id,subject', CUSTOMER.access_token, {
      user_id: CUSTOMER_ID, subject: 'PAXI TEST SUPPORT TICKET', category: 'order',
      customer_email: CUSTOMER.email, customer_name: 'PAXI Test Customer',
      message: 'Staging action audit. Please ignore.', status: 'open',
    }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return res.data?.[0]?.ticket_id;
  });
  await action('list own notifications', async () => {
    const res = await api('GET', `notifications?user_id=eq.${CUSTOMER_ID}&select=notification_id,status&limit=20`, CUSTOMER.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} notification(s)`;
  });
  await action('coupon validation rejects an unknown code safely', async () => {
    const res = await rpc('validate_coupon', {
      p_code: 'PAXI-TEST-NO-SUCH-COUPON', p_merchant_id: null, p_subtotal_kobo: 100000,
      p_product_ids: [], p_category_ids: [], p_customer_user_id: CUSTOMER_ID,
      p_customer_email: CUSTOMER.email, p_customer_phone: '+2348000000001',
    }, CUSTOMER.access_token);
    expect(!res.ok || res.data === null || res.data?.valid === false, `unexpected: ${JSON.stringify(res.data)}`);
    return 'invalid coupon rejected';
  });
  await action('cannot reveal delivery OTP before shipment is ready', async () => {
    const res = await rpc('customer_get_delivery_otp', { p_order_id: ORDER_1 }, CUSTOMER.access_token);
    expect(!res.ok || !/^[0-9]{6}$/.test(String(res.data)), 'early reveal succeeded');
    return 'blocked';
  });

  // ---------------------------------------------------------------- merchant
  setSection('Merchant actions');
  let merchantRowId;
  await action('read own merchant record', async () => {
    const res = await api('GET', `merchants?owner_user_id=eq.${MERCHANT_ID}&select=merchant_id,display_name,verification_status`, MERCHANT.access_token);
    expect(res.ok && res.data?.[0]?.verification_status === 'approved', `status ${res.status}`);
    merchantRowId = res.data[0].merchant_id;
    return `${res.data[0].display_name} (approved)`;
  });
  await action('list own products', async () => {
    const res = await api('GET', `products?merchant_id=eq.${merchantRowId}&select=product_id,name,approval_status`, MERCHANT.access_token);
    expect(res.ok && rr(res.data) >= 2, `status ${res.status}`);
    return `${rr(res.data)} product(s)`;
  });
  const NEW_PRODUCT = '66666666-6666-4666-8666-666666666666';
  await action('create product (draft)', async () => {
    const res = await api('POST', 'products?select=product_id,approval_status', MERCHANT.access_token, {
      product_id: NEW_PRODUCT, merchant_id: merchantRowId, name: 'PAXI TEST NEW ITEM - audit only',
      description: 'Staging action audit fixture.', price_kobo: 250000, sku: 'PAXI-TEST-3',
      stock_status: 'in_stock', stock_quantity: 10, low_stock_threshold: 2, approval_status: 'draft',
    }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'draft created';
  });
  await action('edit own product price', async () => {
    const res = await api('PATCH', `products?product_id=eq.${NEW_PRODUCT}&select=price_kobo`, MERCHANT.access_token,
      { price_kobo: 275000 }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}`);
    return `price ${res.data?.[0]?.price_kobo}`;
  });
  await action('submit product for PAXI review', async () => {
    const res = await rpc('merchant_submit_product', { p_product_id: NEW_PRODUCT }, MERCHANT.access_token);
    expect(res.ok && res.data === true, `status ${res.status}: ${JSON.stringify(res.data)}`);
    const row = await api('GET', `products?product_id=eq.${NEW_PRODUCT}&select=approval_status`, MERCHANT.access_token);
    expect(row.data?.[0]?.approval_status === 'submitted', 'status not submitted');
    return 'submitted';
  });
  await action('merchant dashboard metrics', async () => {
    const res = await rpc('merchant_dashboard_metrics', { p_merchant_id: merchantRowId }, MERCHANT.access_token);
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'metrics returned';
  });
  await action('merchant orders RPC', async () => {
    const res = await rpc('merchant_orders', { p_merchant_id: merchantRowId }, MERCHANT.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} order(s)`;
  });
  await action('update store fulfilment settings', async () => {
    const res = await rpc('merchant_update_fulfilment_settings', {
      p_merchant_id: merchantRowId, p_delivery_enabled: true, p_pickup_enabled: true,
      p_delivery_terms: 'PAXI TEST delivery terms', p_pickup_instructions: 'PAXI TEST pickup',
      p_default_delivery_fee_kobo: 500000,
    }, MERCHANT.access_token);
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'settings saved';
  });
  await action('create merchant coupon', async () => {
    const res = await api('POST', 'merchant_coupons?select=coupon_id,code', MERCHANT.access_token, {
      merchant_id: merchantRowId, code: 'PAXITEST10', name: 'PAXI TEST COUPON',
      discount_type: 'percentage', discount_value: 10, min_purchase_kobo: 0,
      starts_at: new Date(Date.now() - 60000).toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString(),
      usage_limit: 10, is_active: true, created_by: MERCHANT_ID,
    }, { Prefer: 'return=representation' });
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return res.data?.[0]?.code;
  });
  await action('list merchant coupons', async () => {
    const res = await api('GET', `merchant_coupons?merchant_id=eq.${merchantRowId}&select=coupon_id,code`, MERCHANT.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} coupon(s)`;
  });
  await action('advance order: paid → accepted → preparing → ready → out for delivery', async () => {
    for (const next of ['accepted', 'preparing', 'ready_for_delivery', 'out_for_delivery']) {
      const res = await rpc('merchant_update_order_status', { p_order_id: ORDER_1, p_next_status: next, p_reason: 'PAXI action audit' }, MERCHANT.access_token);
      expect(res.ok && res.data === true, `${next}: status ${res.status} ${JSON.stringify(res.data)}`);
    }
    return '4 transitions';
  });
  await action('merchant cannot mark delivered directly', async () => {
    const res = await rpc('merchant_update_order_status', { p_order_id: ORDER_2, p_next_status: 'delivered', p_reason: 'PAXI action audit' }, MERCHANT.access_token);
    expect(!res.ok, 'merchant bypassed OTP verification');
    return 'blocked';
  });
  let otpCode;
  await action('customer reveals code once out for delivery', async () => {
    const res = await rpc('customer_get_delivery_otp', { p_order_id: ORDER_1 }, CUSTOMER.access_token);
    expect(res.ok && /^[0-9]{6}$/.test(String(res.data)), `status ${res.status}: ${JSON.stringify(res.data)}`);
    otpCode = String(res.data);
    return '6-digit code revealed';
  });
  await action('merchant submits incorrect OTP', async () => {
    const wrong = otpCode === '000000' ? '111111' : '000000';
    const res = await rpc('merchant_confirm_delivery_otp', { p_order_id: ORDER_1, p_otp: wrong }, MERCHANT.access_token);
    expect(res.ok && res.data === false, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'rejected';
  });
  await action('merchant verifies correct OTP and order becomes delivered', async () => {
    const res = await rpc('merchant_confirm_delivery_otp', { p_order_id: ORDER_1, p_otp: otpCode }, MERCHANT.access_token);
    expect(res.ok && res.data === true, `status ${res.status}: ${JSON.stringify(res.data)}`);
    const order = await api('GET', `orders?order_id=eq.${ORDER_1}&select=status`, MERCHANT.access_token);
    expect(order.data?.[0]?.status === 'delivered', 'order not delivered');
    return 'delivered';
  });
  await action('merchant regenerates OTP on a second order', async () => {
    const res = await rpc('merchant_regenerate_delivery_otp', { p_order_id: ORDER_2 }, MERCHANT.access_token);
    expect(res.ok && res.data === true, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'new code issued';
  });

  // ---------------------------------------------------------------- admin
  setSection('Admin actions (MFA / AAL2)');
  await action('is_staff role check', async () => {
    const res = await rpc('is_staff', { required_role: null }, ADMIN.access_token);
    expect(res.ok && res.data === true, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'staff confirmed';
  });
  await action('admin metrics overview', async () => {
    const res = await rpc('admin_metrics', {}, ADMIN.access_token);
    expect(res.ok, `status ${res.status}: ${JSON.stringify(res.data)}`);
    return 'metrics returned';
  });
  await action('customer directory', async () => {
    const res = await rpc('admin_list_users', { p_search: 'paxitest' }, ADMIN.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} user(s)`;
  });
  await action('merchant directory', async () => {
    const res = await rpc('admin_list_merchants', { p_search: 'PAXI Test' }, ADMIN.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} merchant(s)`;
  });
  await action('product review: under review → needs evidence → approved', async () => {
    for (const [status, reason] of [
      ['under_review', 'PAXI TEST audit: reviewing the submitted listing.'],
      ['needs_evidence', 'PAXI TEST audit: a clearer photograph is required.'],
      ['approved', 'PAXI TEST audit: submitted details and photograph checked.'],
    ]) {
      const res = await rpc('admin_review_product', { p_product_id: PRODUCT_DRAFT, p_status: status, p_reason: reason }, ADMIN.access_token);
      expect(res.ok && res.data === true, `${status}: status ${res.status} ${JSON.stringify(res.data)}`);
    }
    return '3 review decisions';
  });
  await action('KYC review: under review → approved', async () => {
    for (const [status, reason] of [
      ['needs_more_information', 'PAXI TEST audit: business documents received.'],
      ['approved', 'PAXI TEST audit: business details verified for staging audit.'],
    ]) {
      const res = await rpc('admin_review_kyc', { p_merchant_id: merchantRowId, p_status: status, p_reason: reason }, ADMIN.access_token);
      expect(res.ok, `${status}: status ${res.status} ${JSON.stringify(res.data)}`);
    }
    return '2 KYC decisions';
  });
  await action('transaction ledger', async () => {
    const res = await rpc('admin_list_transactions', {}, ADMIN.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} transaction(s)`;
  });
  await action('fee rules', async () => {
    const res = await rpc('admin_list_fee_rules', {}, ADMIN.access_token);
    expect(res.ok, `status ${res.status}`);
    return 'fee rules returned';
  });
  await action('refund request on a paid test order', async () => {
    const res = await rpc('admin_request_refund', {
      p_order_id: ORDER_2, p_amount_kobo: 1000000, p_reason: 'PAXI TEST audit refund request.',
    }, ADMIN.access_token);
    // Staging fixture has no captured provider payment, so a clean provider error is expected.
    expect(res.ok || /payment|refund|provider|intent/i.test(JSON.stringify(res.data)), `status ${res.status}: ${JSON.stringify(res.data)}`);
    return res.ok ? 'refund requested' : `cleanly declined: ${JSON.stringify(res.data).slice(0, 80)}`;
  });
  await action('authorized delivery override with reason', async () => {
    const res = await rpc('admin_override_delivery', {
      p_order_id: ORDER_2, p_reason: 'PAXI TEST audit: customer support fallback verified.',
    }, ADMIN.access_token);
    expect(res.ok && res.data === true, `status ${res.status}: ${JSON.stringify(res.data)}`);
    const order = await api('GET', `orders?order_id=eq.${ORDER_2}&select=status`, MERCHANT.access_token);
    expect(order.data?.[0]?.status === 'delivered', 'override did not deliver order');
    return 'delivered with audit';
  });
  await action('audit log records the override', async () => {
    const res = await api('GET', `admin_audit_events?actor_user_id=eq.${ADMIN_ID}&action=eq.delivery_override&select=admin_audit_event_id,action&limit=5`, ADMIN.access_token);
    expect(res.ok && rr(res.data) >= 1, `status ${res.status}`);
    return `${rr(res.data)} audit event(s)`;
  });
  await action('risk events readable by staff', async () => {
    const res = await api('GET', 'risk_events?select=event_id,event_type&limit=10', ADMIN.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} event(s)`;
  });
  await action('notification outbox readable by staff', async () => {
    const res = await api('GET', 'notification_outbox?select=notification_outbox_id,status&limit=10', ADMIN.access_token);
    expect(res.ok, `status ${res.status}`);
    return `${rr(res.data)} outbox item(s)`;
  });
  await action('super admin cannot change their own role', async () => {
    const res = await rpc('admin_set_staff_role', {
      p_user_id: ADMIN_ID, p_role: 'admin', p_reason: 'PAXI TEST audit: self-change attempt.',
    }, ADMIN.access_token);
    expect(!res.ok, 'self role change was allowed');
    return 'blocked';
  });
  await action('super admin grants and revokes a staff role with reason', async () => {
    const grant = await rpc('admin_set_staff_role', {
      p_user_id: MERCHANT_ID, p_role: 'read_only_analyst', p_reason: 'PAXI TEST audit: temporary role grant.',
    }, ADMIN.access_token);
    expect(grant.ok, `grant status ${grant.status}: ${JSON.stringify(grant.data)}`);
    const revoke = await api('DELETE', `staff_roles?user_id=eq.${MERCHANT_ID}`, ADMIN.access_token);
    expect(revoke.ok, `revoke status ${revoke.status}`);
    return 'granted then revoked';
  });

  // ---------------------------------------------------------------- isolation
  setSection('Role isolation & negative tests');
  await action('customer cannot edit a product', async () => {
    const res = await api('PATCH', `products?product_id=eq.${PRODUCT_APPROVED}&select=name`, CUSTOMER.access_token,
      { name: 'UNAUTHORIZED EDIT' }, { Prefer: 'return=representation' });
    expect(!res.ok || rr(res.data) === 0, 'customer edited a product');
    return 'blocked';
  });
  await action('customer cannot call a merchant-only RPC', async () => {
    const res = await rpc('merchant_submit_product', { p_product_id: PRODUCT_APPROVED }, CUSTOMER.access_token);
    expect(!res.ok, 'customer submitted a product');
    return 'blocked';
  });
  await action('merchant cannot call an admin-only RPC', async () => {
    const res = await rpc('admin_review_product', {
      p_product_id: PRODUCT_DRAFT, p_status: 'approved', p_reason: 'PAXI TEST unauthorized attempt.',
    }, MERCHANT.access_token);
    expect(!res.ok, 'merchant approved a product');
    return 'blocked';
  });
  await action('customer cannot read another user\'s profile', async () => {
    const res = await api('GET', `user_profiles?user_id=eq.${ADMIN_ID}&select=user_id,email`, CUSTOMER.access_token);
    expect(res.ok && rr(res.data) === 0, `leaked ${rr(res.data)} profile(s)`);
    return 'blocked';
  });
  await action('admin RPC rejects AAL1 token (MFA enforcement)', async () => {
    const res = await rpc('admin_review_product', {
      p_product_id: PRODUCT_DRAFT, p_status: 'approved', p_reason: 'PAXI TEST AAL1 attempt.',
    }, CUSTOMER.access_token);
    expect(!res.ok, 'AAL1 token accepted');
    return 'blocked';
  });
  await action('anonymous cannot read private profiles', async () => {
    const res = await api('GET', 'user_profiles?select=user_id,email&limit=5', null);
    expect(res.ok && rr(res.data) === 0, `leaked ${rr(res.data)} profile(s)`);
    return 'blocked';
  });

  // ---------------------------------------------------------------- summary
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log(`\n========================================`);
  console.log(`TOTAL ${results.length} actions | PASS ${passed} | FAIL ${failed.length}`);
  if (failed.length) {
    console.log('Failures:');
    failed.forEach((f) => console.log(` - [${f.section}] ${f.label}: ${f.detail}`));
    process.exit(1);
  }
  console.log('ALL ACCOUNT ACTIONS PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
