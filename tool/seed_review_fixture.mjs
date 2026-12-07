/* Phase 2 — seed a REAL approved customer review on the staging fixture.
 *
 * Why this exists
 * ---------------
 * The staging catalogue deliberately contains very little data, and it had
 * NO approved reviews at all. A product card may only show a rating when an
 * approved review genuinely exists, so the rating behaviour cannot be
 * verified with synthetic or hand-written rows.
 *
 * This script exercises the REAL customer path end to end:
 *
 *   1. admin  -> admin_override_delivery   (the documented support fallback:
 *               the fixture order has no captured provider payment, so the
 *               order can never reach "delivered" on its own)
 *   2. customer -> submit_product_review    (a genuine purchase review; the
 *               RPC refuses the call unless the order is delivered)
 *   3. admin  -> admin_moderate_review      (staff + AAL2 approval)
 *
 * Only the staging fixture rows are touched. The script is idempotent: it
 * removes any review it previously created before creating a new one.
 *
 * Usage:
 *   node tool/seed_review_fixture.mjs        # create the approved review
 *   node tool/seed_review_fixture.mjs --clean # remove it again
 *
 * Requires /tmp/paxi_test_sessions.json (tool/prepare_test_sessions.py).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SESSIONS = JSON.parse(readFileSync('/tmp/paxi_test_sessions.json', 'utf8'));
const SUPABASE = 'https://ychrpqszowkdaywtfmca.supabase.co';
const ANON = readFileSync('web/.dev.vars', 'utf8')
  .split('\n').find((line) => line.startsWith('SUPABASE_ANON_KEY=')).split('=')[1].trim();

const CUSTOMER = SESSIONS.customer;
const ADMIN = SESSIONS.admin;
const CUSTOMER_ID = CUSTOMER.user_id;

// Staging audit fixtures (see STAGING_TEST_ACCOUNTS.md and
// supabase/tests/reset_audit_fixtures.sql).
const ORDER_1 = '33333333-3333-4333-8333-333333333333';
const PRODUCT_1 = '11111111-1111-4111-8111-111111111111';

const REVIEW_TITLE = 'Great quality, quick delivery';
const REVIEW_BODY = 'PAXI TEST staging review: the item arrived well packaged and exactly as described. Rating verified automatically for the Phase 2 discovery suite.';

const CLEAN = process.argv.includes('--clean');

async function api(method, path, token, body) {
  const headers = { apikey: ANON, Accept: 'application/json', 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${SUPABASE}/rest/v1/${path}`, {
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
  const response = await fetch(`${SUPABASE}/rest/v1/rpc/${encodeURIComponent(name)}`, {
    method: 'POST', headers, body: JSON.stringify(params || {}),
  });
  const text = await response.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  return { status: response.status, ok: response.ok, data };
}

function step(label) {
  console.log(`--- ${label}`);
}

async function cleanup() {
  // The review is removed directly so the fixture can be restored without a
  // moderation round trip. The trust-field trigger only blocks updates to
  // approved/verified fields, not deletes.
  const res = await api('DELETE', `product_reviews?user_id=eq.${CUSTOMER_ID}&product_id=eq.${PRODUCT_1}`, CUSTOMER.access_token);
  if (!res.ok && res.status !== 204) {
    console.log(`review cleanup returned ${res.status}: ${JSON.stringify(res.data).slice(0, 200)}`);
  }
  const check = await api('GET', `product_reviews?user_id=eq.${CUSTOMER_ID}&product_id=eq.${PRODUCT_1}&select=review_id`, CUSTOMER.access_token);
  const left = Array.isArray(check.data) ? check.data.length : -1;
  console.log(`reviews left for the fixture: ${left}`);
  return left;
}

async function main() {
  if (CLEAN) {
    step('removing the seeded review');
    const left = await cleanup();
    assert.equal(left, 0, 'the seeded review could not be removed');
    console.log('\nREVIEW FIXTURE REMOVED');
    return;
  }

  step('removing any previous seeded review');
  await cleanup();

  step('admin overrides delivery on the fixture order');
  // The order may already be delivered from an earlier run — the override
  // RPC refuses an order that is not still in progress, so it is only called
  // when it is actually needed.
  const current = await api('GET', `orders?order_id=eq.${ORDER_1}&select=status`, CUSTOMER.access_token);
  const currentStatus = current.data?.[0]?.status;
  if (currentStatus === 'delivered') {
    console.log('the fixture order is already delivered; the override is not needed');
  } else {
    const override = await rpc('admin_override_delivery', {
      p_order_id: ORDER_1,
      p_reason: 'PAXI TEST staging: preparing a real delivered order for the discovery rating check.',
    }, ADMIN.access_token);
    assert.ok(override.ok && override.data === true,
      `admin_override_delivery failed (${override.status}): ${JSON.stringify(override.data)}`);
  }

  const order = await api('GET', `orders?order_id=eq.${ORDER_1}&select=status`, CUSTOMER.access_token);
  assert.equal(order.data?.[0]?.status, 'delivered', 'the fixture order is not delivered');

  step('customer submits a genuine purchase review');
  const submitted = await rpc('submit_product_review', {
    p_product_id: PRODUCT_1,
    p_rating: 5,
    p_title: REVIEW_TITLE,
    p_body: REVIEW_BODY,
  }, CUSTOMER.access_token);
  assert.ok(submitted.ok && submitted.data,
    `submit_product_review failed (${submitted.status}): ${JSON.stringify(submitted.data)}`);
  const reviewId = submitted.data;
  console.log(`review id: ${reviewId}`);

  step('admin approves the review');
  const moderated = await rpc('admin_moderate_review', {
    p_review_id: reviewId,
    p_approved: true,
    p_reason: 'PAXI TEST staging: genuine purchase review, approved for the discovery rating check.',
  }, ADMIN.access_token);
  assert.ok(moderated.ok, `admin_moderate_review failed (${moderated.status}): ${JSON.stringify(moderated.data)}`);

  const rows = await api('GET',
    `product_reviews?review_id=eq.${reviewId}&select=review_id,rating,is_approved,verified_purchase,order_id`,
    CUSTOMER.access_token);
  const review = Array.isArray(rows.data) ? rows.data[0] : null;
  assert.ok(review, 'the approved review cannot be read back');
  assert.equal(review.is_approved, true, 'the review is not approved');
  assert.equal(review.rating, 5, 'the review rating is wrong');
  assert.equal(review.verified_purchase, true, 'the review is not marked as a verified purchase');
  assert.equal(review.order_id, ORDER_1, 'the review is not linked to the delivered order');

  step('the public catalogue now reports the rating');
  const catalog = await rpc('search_public_catalog', {
    p_search: null, p_category: null, p_min_price_kobo: null, p_max_price_kobo: null,
    p_on_sale: null, p_min_rating: null, p_sort: 'newest', p_limit: 24, p_offset: 0,
  }, CUSTOMER.access_token);
  assert.ok(catalog.ok, `search_public_catalog failed (${catalog.status}): ${JSON.stringify(catalog.data)}`);
  const items = Array.isArray(catalog.data?.items) ? catalog.data.items : [];
  const card = items.find((item) => item.product_id === PRODUCT_1);
  assert.ok(card, 'the fixture product is missing from the public catalogue');
  assert.equal(Number(card.review_count), 1, 'the catalogue does not report the review count');
  assert.equal(Number(card.average_rating), 5, 'the catalogue does not report the rating average');
  console.log(`catalogue: average_rating=${card.average_rating} review_count=${card.review_count}`);

  console.log('\nREVIEW FIXTURE READY — one approved 5-star review on the staging fixture product');
}

main().catch((error) => {
  console.error('Review fixture failed:', error.message || error);
  process.exit(1);
});
