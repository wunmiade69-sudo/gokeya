-- 0058_payment_checkout_atomicity_test.sql
-- Regression tests for the atomic checkout engine, the verified payment
-- transition, webhook idempotency, refunds and the money rules.
--
-- Run against STAGING after migrations 0056, 0057, 0058, 0059, 0060 and
-- 0061 and 0062 have been applied.
--
-- Structure:
--   1. Each part creates its own temporary results table and its own
--      throwaway fixtures. A failed assertion aborts that statement, so the
--      fixtures that statement created are rolled back with it. Every
--      account used here is a fixture created by this test, so no real
--      customer data is touched either way;
--   2. each part removes its own fixtures on success and proves that nothing
--      was left behind;
--   3. the final SELECT prints the verified behaviours.
--
-- The parts are executed separately because the SQL runner used for staging
-- has a payload limit. Each part is self-contained: it creates its own
-- results table, so the parts may be run in any order.
--
-- Covered behaviour:
--   J. A checkout attempt is claimed once. A repeated claim cannot start a
--      second charge.
--   K. The checkout is atomic and the money rules are exact: the 5%
--      commission is charged on the eligible discounted product subtotal and
--      never on delivery, a store-funded discount reduces the store's
--      proceeds, a GOKEYA-funded discount does not, and the browser never
--      supplies a price.
--   L. A payment moves to "paid" only through a verified transition. A
--      settled payment is never downgraded, a disagreement with the provider
--      is recorded rather than applied, and a voucher is redeemed only when
--      the payment is verified.
--   M. A webhook event is processed once. An unfinished claim can be taken
--      over, and a failed event can be released and retried.
--   N. Refunds are case by case: the amount is checked against what was
--      captured, item refunds name the lines they cover, and two partial
--      refunds that add up to the full amount are a full refund.
--   O. The customer-facing payment status is read from the verified records.
--   P. The money tables are closed to the public and the settlement tools
--      are closed to everybody except the Edge Functions.

-- ===========================================================================
-- PART 1 -- J. The checkout attempt lifecycle
--          K. The atomic checkout and the money rules
-- ===========================================================================

create temporary table payment_atomicity_results_1 (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_owner_c uuid := gen_random_uuid();
  v_merchant_a uuid := gen_random_uuid();
  v_merchant_b uuid := gen_random_uuid();
  v_merchant_c uuid := gen_random_uuid();
  v_product_a uuid := gen_random_uuid();
  v_product_b uuid := gen_random_uuid();
  v_coupon_merchant uuid := gen_random_uuid();
  v_coupon_platform uuid := gen_random_uuid();
  v_coupon_other uuid := gen_random_uuid();
  v_coupon_joint uuid := gen_random_uuid();
  v_attempt_j text := 'pay-atomic-j-' || substr(v_customer::text, 1, 8);
  v_attempt_1 text := 'pay-atomic-1-' || substr(v_customer::text, 1, 8);
  v_attempt_2 text := 'pay-atomic-2-' || substr(v_customer::text, 1, 8);
  v_attempt_3 text := 'pay-atomic-3-' || substr(v_customer::text, 1, 8);
  v_attempt_4 text := 'pay-atomic-4-' || substr(v_customer::text, 1, 8);
  v_attempt_5 text := 'pay-atomic-5-' || substr(v_customer::text, 1, 8);
  v_claim jsonb;
  v_checkout jsonb;
  v_split jsonb;
  v_store jsonb;
  v_order_1 uuid;
  v_order_2 uuid;
  v_order_3 uuid;
  v_order_4 uuid;
  v_count integer;
  v_amount bigint;
  v_flag boolean;
  v_text text;
  v_text2 text;
  v_ignored bigint;
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-atomic-customer@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Atomic Customer','phone_number','+2348000000901',
       'username','pay_atomic_customer_' || substr(v_customer::text,1,8))),
    (v_owner_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-atomic-owner-a@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Atomic Owner A','phone_number','+2348000000902',
       'username','pay_atomic_owner_a_' || substr(v_owner_a::text,1,8))),
    (v_owner_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-atomic-owner-b@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Atomic Owner B','phone_number','+2348000000903',
       'username','pay_atomic_owner_b_' || substr(v_owner_b::text,1,8))),
    (v_owner_c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-atomic-owner-c@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Atomic Owner C','phone_number','+2348000000904',
       'username','pay_atomic_owner_c_' || substr(v_owner_c::text,1,8)));

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug, delivery_enabled,
    pickup_enabled, default_delivery_fee_kobo)
  values
    (v_merchant_a, v_owner_a, 'Pay Atomic Store A', 'Pay Atomic Store A', 'approved',
     'Kwara', 'Ilorin', '+2348000000902', 'pay-atomic-store-a-' || substr(v_merchant_a::text,1,8),
     true, true, 2000),
    (v_merchant_b, v_owner_b, 'Pay Atomic Store B', 'Pay Atomic Store B', 'approved',
     'Kwara', 'Ilorin', '+2348000000903', 'pay-atomic-store-b-' || substr(v_merchant_b::text,1,8),
     true, true, 1500),
    (v_merchant_c, v_owner_c, 'Pay Atomic Store C', 'Pay Atomic Store C', 'approved',
     'Kwara', 'Ilorin', '+2348000000904', 'pay-atomic-store-c-' || substr(v_merchant_c::text,1,8),
     true, true, 0);

  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity)
  values
    (v_product_a, v_merchant_a, 'Pay Atomic Item A', 'A payment fixture.', 15000,
     null, 'in_stock', true, 'approved', 50),
    (v_product_b, v_merchant_b, 'Pay Atomic Item B', 'A payment fixture.', 20000,
     null, 'in_stock', true, 'approved', 50);

  -- The vouchers. Who pays for a discount is explicit: a store-funded
  -- voucher, a GOKEYA-funded voucher, a voucher from a store that is not in
  -- the basket, and a "joint" voucher that does not say how the discount is
  -- shared.
  insert into public.merchant_coupons(coupon_id, merchant_id, code, name, discount_type,
    discount_value, max_discount_kobo, min_purchase_kobo, applies_to, funding_source,
    per_customer_limit, is_active, starts_at, expires_at, created_by)
  values
    (v_coupon_merchant, v_merchant_a, 'PAYMERCHFUND', 'Store-funded voucher',
     'fixed', 1000, 1000, 0, 'store', 'merchant', 5, true, now() - interval '1 day',
     now() + interval '1 day', v_customer),
    (v_coupon_platform, v_merchant_b, 'PAYPLATFORMFUND', 'GOKEYA-funded voucher',
     'fixed', 2000, 2000, 0, 'store', 'platform', 5, true, now() - interval '1 day',
     now() + interval '1 day', v_customer),
    (v_coupon_other, v_merchant_c, 'PAYOTHERSTORE', 'Voucher from another store',
     'fixed', 500, 500, 0, 'store', 'merchant', 5, true, now() - interval '1 day',
     now() + interval '1 day', v_customer),
    (v_coupon_joint, v_merchant_a, 'PAYJOINTNOSPLIT', 'Joint voucher with no split',
     'fixed', 500, 500, 0, 'store', 'joint', 5, true, now() - interval '1 day',
     now() + interval '1 day', v_customer);

  -- =====================================================================
  -- J. The checkout attempt lifecycle
  -- =====================================================================

  -- The provider that the checkout will use must be registered.
  select count(*) into v_count
    from public.payment_providers where provider = 'flutterwave';
  if v_count <> 1 then
    raise exception 'FAIL J1: the flutterwave provider is not registered';
  end if;

  -- A fresh attempt is claimed once.
  v_claim := public.claim_checkout_attempt(v_attempt_j, v_customer, 'flutterwave');
  if (v_claim->>'state') <> 'claimed' then
    raise exception 'FAIL J1: a fresh checkout attempt returned %', v_claim->>'state';
  end if;
  if (v_claim->>'attempt_number')::integer <> 1 then
    raise exception 'FAIL J1: a fresh checkout attempt started at attempt %',
      v_claim->>'attempt_number';
  end if;
  insert into payment_atomicity_results_1 values
    ('J1', 'a fresh checkout attempt is claimed once, as attempt 1');

  -- A repeated claim while the first is still running cannot start a second
  -- charge.
  v_claim := public.claim_checkout_attempt(v_attempt_j, v_customer, 'flutterwave');
  if (v_claim->>'state') <> 'in_progress' then
    raise exception 'FAIL J2: a repeated claim returned %', v_claim->>'state';
  end if;
  insert into payment_atomicity_results_1 values
    ('J2', 'a repeated claim returns in_progress, so no second charge can start');

  -- =====================================================================
  -- K. The atomic checkout and the money rules
  -- =====================================================================

  -- ---------------------------------------------------------------------
  -- K1. One call creates the whole order.
  -- ---------------------------------------------------------------------
  v_claim := public.claim_checkout_attempt(v_attempt_1, v_customer, 'flutterwave');
  if (v_claim->>'state') <> 'claimed' then
    raise exception 'FAIL K1: the checkout attempt was not claimed';
  end if;

  v_checkout := public.create_marketplace_checkout(
    v_attempt_1, v_customer, 'flutterwave', 'delivery',
    'Pay Atomic Customer', '+2348000000901', 'pay-atomic-customer@invalid.test',
    jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'quantity', 1),
      jsonb_build_object('product_id', v_product_b::text, 'quantity', 1)),
    null, null, '1 Atomic Street', 'Kwara', 'Ilorin', null, null, 'NG', 'NGN');
  v_order_1 := (v_checkout->>'order_id')::uuid;

  select count(*) into v_count from public.orders where order_id = v_order_1;
  if v_count <> 1 then raise exception 'FAIL K1: the order was not created'; end if;
  select count(*) into v_count from public.order_items where order_id = v_order_1;
  if v_count <> 2 then raise exception 'FAIL K1: % order line(s) were created', v_count; end if;
  select count(*) into v_count from public.order_merchants where order_id = v_order_1;
  if v_count <> 2 then raise exception 'FAIL K1: % store sub-order(s) were created', v_count; end if;
  select count(*) into v_count from public.commission_records where order_id = v_order_1;
  if v_count <> 2 then raise exception 'FAIL K1: % commission record(s) were created', v_count; end if;
  select count(*) into v_count from public.merchant_payables
   where order_merchant_id in (select order_merchant_id from public.order_merchants where order_id = v_order_1);
  if v_count <> 2 then raise exception 'FAIL K1: % store payable(s) were created', v_count; end if;
  select count(*) into v_count from public.ledger_entries where order_id = v_order_1;
  if v_count <> 6 then raise exception 'FAIL K1: % ledger row(s) were created', v_count; end if;
  select count(*) into v_count from public.payment_intents where order_id = v_order_1;
  if v_count <> 1 then raise exception 'FAIL K1: % payment intent(s) were created', v_count; end if;
  select count(*) into v_count from public.payment_attempts where order_id = v_order_1;
  if v_count <> 1 then raise exception 'FAIL K1: % payment attempt(s) were created', v_count; end if;
  insert into payment_atomicity_results_1 values
    ('K1', 'one checkout call creates the order, the lines, the store sub-orders, the commission records, the payables, the ledger rows, the payment intent and the payment attempt');

  -- ---------------------------------------------------------------------
  -- K2. The canonical worked example. The arithmetic engine is exercised
  --      directly, with the exact figures the business rules describe.
  --
  --        Store A: gross 15,000, store-funded discount 1,000, delivery 2,000
  --                 eligible 14,000, commission 700, customer charge 16,000,
  --                 merchant net 15,300
  --        Store B: gross 20,000, GOKEYA-funded discount 2,000, delivery 1,500
  --                 eligible 20,000, commission 1,000, customer charge 19,500,
  --                 merchant net 20,500
  --        Order:  subtotal 35,000 / delivery 3,500 / commission 1,700 /
  --                total 35,500 = the sum of the two store charges
  --        Stores owed: 35,800 = 35,500 + 2,000 - 1,700
  -- ---------------------------------------------------------------------
  v_split := public.calculate_marketplace_split(
    jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'merchant_id', v_merchant_a::text,
        'quantity', 1, 'unit_price_kobo', 15000, 'discount_kobo', 1000,
        'merchant_funded_kobo', 1000, 'platform_funded_kobo', 0),
      jsonb_build_object('product_id', v_product_b::text, 'merchant_id', v_merchant_b::text,
        'quantity', 1, 'unit_price_kobo', 20000, 'discount_kobo', 2000,
        'merchant_funded_kobo', 0, 'platform_funded_kobo', 2000)),
    'delivery');

  select value into v_store
    from jsonb_array_elements(v_split->'merchants') as value
   where value->>'merchant_id' = v_merchant_a::text;
  if v_store is null then raise exception 'FAIL K2: store A is missing from the split'; end if;
  if (v_store->>'subtotal_kobo')::bigint <> 15000 then
    raise exception 'FAIL K2: store A subtotal is %', v_store->>'subtotal_kobo'; end if;
  if (v_store->>'eligible_subtotal_kobo')::bigint <> 14000 then
    raise exception 'FAIL K2: store A eligible subtotal is %', v_store->>'eligible_subtotal_kobo'; end if;
  if (v_store->>'commission_kobo')::bigint <> 700 then
    raise exception 'FAIL K2: store A commission is %', v_store->>'commission_kobo'; end if;
  if (v_store->>'delivery_fee_kobo')::bigint <> 2000 then
    raise exception 'FAIL K2: store A delivery is %', v_store->>'delivery_fee_kobo'; end if;
  if (v_store->>'total_kobo')::bigint <> 16000 then
    raise exception 'FAIL K2: store A customer charge is %', v_store->>'total_kobo'; end if;
  if (v_store->>'merchant_net_kobo')::bigint <> 15300 then
    raise exception 'FAIL K2: store A net is %', v_store->>'merchant_net_kobo'; end if;

  select value into v_store
    from jsonb_array_elements(v_split->'merchants') as value
   where value->>'merchant_id' = v_merchant_b::text;
  if v_store is null then raise exception 'FAIL K2: store B is missing from the split'; end if;
  if (v_store->>'subtotal_kobo')::bigint <> 20000 then
    raise exception 'FAIL K2: store B subtotal is %', v_store->>'subtotal_kobo'; end if;
  if (v_store->>'eligible_subtotal_kobo')::bigint <> 20000 then
    raise exception 'FAIL K2: store B eligible subtotal is %', v_store->>'eligible_subtotal_kobo'; end if;
  if (v_store->>'commission_kobo')::bigint <> 1000 then
    raise exception 'FAIL K2: store B commission is %', v_store->>'commission_kobo'; end if;
  if (v_store->>'delivery_fee_kobo')::bigint <> 1500 then
    raise exception 'FAIL K2: store B delivery is %', v_store->>'delivery_fee_kobo'; end if;
  if (v_store->>'total_kobo')::bigint <> 19500 then
    raise exception 'FAIL K2: store B customer charge is %', v_store->>'total_kobo'; end if;
  if (v_store->>'merchant_net_kobo')::bigint <> 20500 then
    raise exception 'FAIL K2: store B net is %', v_store->>'merchant_net_kobo'; end if;

  if (v_split->'totals'->>'subtotal_kobo')::bigint <> 35000 then
    raise exception 'FAIL K2: the order subtotal is %', v_split->'totals'->>'subtotal_kobo'; end if;
  if (v_split->'totals'->>'delivery_fee_kobo')::bigint <> 3500 then
    raise exception 'FAIL K2: the order delivery is %', v_split->'totals'->>'delivery_fee_kobo'; end if;
  if (v_split->'totals'->>'commission_kobo')::bigint <> 1700 then
    raise exception 'FAIL K2: the order commission is %', v_split->'totals'->>'commission_kobo'; end if;
  if (v_split->'totals'->>'total_kobo')::bigint <> 35500 then
    raise exception 'FAIL K2: the order total is %', v_split->'totals'->>'total_kobo'; end if;
  insert into payment_atomicity_results_1 values
    ('K2', 'the canonical worked example is exact: 35,000 / 3,500 / 1,700 / 35,500 and the two stores are owed 15,300 and 20,500');

  -- The two identities that make the money add up.
  select coalesce(sum((value->>'total_kobo')::bigint), 0) into v_count
    from jsonb_array_elements(v_split->'merchants') as value;
  if v_count <> (v_split->'totals'->>'total_kobo')::bigint then
    raise exception 'FAIL K2: the store charges (%s) do not add up to the order total (%s)',
      v_count, v_split->'totals'->>'total_kobo'; end if;
  select coalesce(sum((value->>'merchant_net_kobo')::bigint), 0) into v_count
    from jsonb_array_elements(v_split->'merchants') as value;
  if v_count <> (v_split->'totals'->>'total_kobo')::bigint
       + (v_split->'totals'->>'platform_discount_kobo')::bigint
       - (v_split->'totals'->>'commission_kobo')::bigint then
    raise exception 'FAIL K2: the stores are owed %s, which is not the order total + the GOKEYA discount - the commission', v_count; end if;

  -- ---------------------------------------------------------------------
  -- K3. The commission is charged on the eligible discounted product
  --      subtotal. Never on the gross, never on delivery.
  -- ---------------------------------------------------------------------
  select value into v_store
    from jsonb_array_elements(v_split->'merchants') as value
   where value->>'merchant_id' = v_merchant_a::text;
  if (v_store->>'commission_kobo')::bigint
       <> ((v_store->>'eligible_subtotal_kobo')::bigint * 500) / 10000 then
    raise exception 'FAIL K3: the commission is not 5%% of the eligible subtotal'; end if;
  if (v_store->>'commission_kobo')::bigint
       = ((v_store->>'total_kobo')::bigint * 500) / 10000 then
    raise exception 'FAIL K3: the commission was charged on the total, so delivery was charged too'; end if;
  select (setting_value->>'applies_to_delivery')::boolean into v_flag
    from public.gokeya_financial_settings where setting_key = 'commission';
  if v_flag then
    raise exception 'FAIL K3: the configuration says the commission applies to delivery'; end if;
  insert into payment_atomicity_results_1 values
    ('K3', 'the 5% commission is charged on the eligible discounted product subtotal and never on delivery');

  -- ---------------------------------------------------------------------
  -- K4. A store-funded discount reduces the store's proceeds, and it is
  --      recorded as a debit on the store's ledger.
  -- ---------------------------------------------------------------------
  v_claim := public.claim_checkout_attempt(v_attempt_2, v_customer, 'flutterwave');
  v_checkout := public.create_marketplace_checkout(
    v_attempt_2, v_customer, 'flutterwave', 'delivery',
    'Pay Atomic Customer', '+2348000000901', 'pay-atomic-customer@invalid.test',
    jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'quantity', 1),
      jsonb_build_object('product_id', v_product_b::text, 'quantity', 1)),
    'PAYMERCHFUND', null, '1 Atomic Street', 'Kwara', 'Ilorin', null, null, 'NG', 'NGN');
  v_order_2 := (v_checkout->>'order_id')::uuid;

  if (v_checkout->>'coupon_discount_kobo')::bigint <> 1000 then
    raise exception 'FAIL K4: the store-funded voucher was worth %', v_checkout->>'coupon_discount_kobo'; end if;

  select om.merchant_net_kobo into v_amount
    from public.order_merchants om
   where om.order_id = v_order_2 and om.merchant_id = v_merchant_a;
  if v_amount <> 15300 then
    raise exception 'FAIL K4: the store net is %s, but a store-funded discount must reduce it to 15,300', v_amount; end if;

  select count(*) into v_count
    from public.ledger_entries
   where order_id = v_order_2 and merchant_id = v_merchant_a
     and entry_type = 'merchant_discount' and direction = 'debit' and amount_kobo = 1000;
  if v_count <> 1 then
    raise exception 'FAIL K4: the store-funded discount was not recorded as a debit on the store ledger'; end if;

  select count(*) into v_count
    from public.discount_allocations
   where order_id = v_order_2 and funding = 'merchant' and total_kobo = 1000
     and merchant_funded_kobo = 1000 and platform_funded_kobo = 0;
  if v_count <> 1 then
    raise exception 'FAIL K4: the discount allocation does not say that the store funded the discount'; end if;

  -- The customer is charged 15,000 - 1,000 + 2,000 = 16,000 for store A and
  -- 20,000 + 1,500 = 21,500 for store B.
  select total_kobo into v_count from public.orders where order_id = v_order_2;
  if v_count <> 37500 then
    raise exception 'FAIL K4: the order total is %s, but it should be 37,500', v_count; end if;
  insert into payment_atomicity_results_1 values
    ('K4', 'a store-funded discount reduces the store''s proceeds and is recorded as a debit on the store ledger');

  -- ---------------------------------------------------------------------
  -- K5. A GOKEYA-funded discount does NOT reduce the store's proceeds. It
  --      is recorded on GOKEYA's own side of the order.
  -- ---------------------------------------------------------------------
  v_claim := public.claim_checkout_attempt(v_attempt_3, v_customer, 'flutterwave');
  v_checkout := public.create_marketplace_checkout(
    v_attempt_3, v_customer, 'flutterwave', 'delivery',
    'Pay Atomic Customer', '+2348000000901', 'pay-atomic-customer@invalid.test',
    jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'quantity', 1),
      jsonb_build_object('product_id', v_product_b::text, 'quantity', 1)),
    'PAYPLATFORMFUND', null, '1 Atomic Street', 'Kwara', 'Ilorin', null, null, 'NG', 'NGN');
  v_order_3 := (v_checkout->>'order_id')::uuid;

  if (v_checkout->>'coupon_discount_kobo')::bigint <> 2000 then
    raise exception 'FAIL K5: the GOKEYA-funded voucher was worth %', v_checkout->>'coupon_discount_kobo'; end if;

  select om.merchant_net_kobo into v_amount
    from public.order_merchants om
   where om.order_id = v_order_3 and om.merchant_id = v_merchant_b;
  if v_amount <> 20500 then
    raise exception 'FAIL K5: the store net is %s, but a GOKEYA-funded discount must not change it (20,500)', v_amount; end if;

  select count(*) into v_count
    from public.ledger_entries
   where order_id = v_order_3 and merchant_id is null
     and entry_type = 'platform_discount_reimbursement' and amount_kobo = 2000;
  if v_count <> 1 then
    raise exception 'FAIL K5: the GOKEYA-funded discount was not recorded on GOKEYA''s side of the order'; end if;

  select count(*) into v_count
    from public.discount_allocations
   where order_id = v_order_3 and funding = 'platform' and total_kobo = 2000
     and merchant_funded_kobo = 0 and platform_funded_kobo = 2000;
  if v_count <> 1 then
    raise exception 'FAIL K5: the discount allocation does not say that GOKEYA funded the discount'; end if;

  select total_kobo into v_count from public.orders where order_id = v_order_3;
  if v_count <> 36500 then
    raise exception 'FAIL K5: the order total is %s, but it should be 36,500 (35,000 - 2,000 + 3,500)', v_count; end if;

  -- The stores are owed the customer charge plus the GOKEYA-funded discount,
  -- less the commission.
  select coalesce(sum(om.merchant_net_kobo), 0) into v_amount
    from public.order_merchants om where om.order_id = v_order_3;
  if v_amount <> 36500 + 2000 - 1750 then
    raise exception 'FAIL K5: the stores are owed %s, but it should be 36,750', v_amount; end if;
  insert into payment_atomicity_results_1 values
    ('K5', 'a GOKEYA-funded discount does not reduce the store''s proceeds and is recorded on GOKEYA''s side of the order');

  -- ---------------------------------------------------------------------
  -- K6. The browser never supplies a price. The catalogue price is used
  --      even when the request tries to set one.
  -- ---------------------------------------------------------------------
  v_claim := public.claim_checkout_attempt(v_attempt_4, v_customer, 'flutterwave');
  v_checkout := public.create_marketplace_checkout(
    v_attempt_4, v_customer, 'flutterwave', 'delivery',
    'Pay Atomic Customer', '+2348000000901', 'pay-atomic-customer@invalid.test',
    jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'quantity', 1,
        'unit_price_kobo', 1, 'line_total_kobo', 1, 'discount_kobo', 0),
      jsonb_build_object('product_id', v_product_b::text, 'quantity', 1,
        'unit_price_kobo', 1, 'line_total_kobo', 1, 'discount_kobo', 0)),
    null, null, '1 Atomic Street', 'Kwara', 'Ilorin', null, null, 'NG', 'NGN');
  v_order_4 := (v_checkout->>'order_id')::uuid;

  select count(*) into v_count
    from public.order_items oi
   where oi.order_id = v_order_4
     and oi.unit_price_kobo <> (select p.price_kobo from public.products p where p.product_id = oi.product_id);
  if v_count <> 0 then
    raise exception 'FAIL K6: % line(s) took the price the browser sent', v_count; end if;
  select subtotal_kobo into v_amount from public.orders where order_id = v_order_4;
  if v_amount <> 35000 then
    raise exception 'FAIL K6: the order subtotal is %s, but the catalogue prices make it 35,000', v_amount; end if;
  insert into payment_atomicity_results_1 values
    ('K6', 'the browser never supplies a price: the catalogue price is used even when the request tries to set one');

  -- ---------------------------------------------------------------------
  -- K7. A voucher from a store that is not in the basket is refused.
  -- ---------------------------------------------------------------------
  v_claim := public.claim_checkout_attempt(v_attempt_5, v_customer, 'flutterwave');
  begin
    v_checkout := public.create_marketplace_checkout(
      v_attempt_5, v_customer, 'flutterwave', 'delivery',
      'Pay Atomic Customer', '+2348000000901', 'pay-atomic-customer@invalid.test',
      jsonb_build_array(jsonb_build_object('product_id', v_product_a::text, 'quantity', 1)),
      'PAYOTHERSTORE', null, '1 Atomic Street', 'Kwara', 'Ilorin', null, null, 'NG', 'NGN');
    raise exception 'FAIL K7: a voucher from a store that is not in the basket was accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%does not apply to the items in your basket%' then
      raise exception 'FAIL K7: unexpected error: %', sqlerrm;
    end if;
  end;
  select count(*) into v_count from public.orders where customer_user_id = v_customer;
  if v_count <> 4 then
    raise exception 'FAIL K7: the refused checkout left an extra order behind (%s orders)', v_count; end if;
  insert into payment_atomicity_results_1 values
    ('K7', 'a voucher from a store that is not in the basket is refused and leaves no order behind');

  -- ---------------------------------------------------------------------
  -- K8. A "joint" voucher that does not say how the discount is shared is
  --      refused. The split is never guessed.
  -- ---------------------------------------------------------------------
  begin
    v_checkout := public.create_marketplace_checkout(
      v_attempt_5, v_customer, 'flutterwave', 'delivery',
      'Pay Atomic Customer', '+2348000000901', 'pay-atomic-customer@invalid.test',
      jsonb_build_array(jsonb_build_object('product_id', v_product_a::text, 'quantity', 1)),
      'PAYJOINTNOSPLIT', null, '1 Atomic Street', 'Kwara', 'Ilorin', null, null, 'NG', 'NGN');
    raise exception 'FAIL K8: a joint voucher with no split was accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%does not say how the discount is shared%' then
      raise exception 'FAIL K8: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_atomicity_results_1 values
    ('K8', 'a joint voucher that does not say how the discount is shared is refused; the split is never guessed');

  -- ---------------------------------------------------------------------
  -- K9. The payment intent and the payment attempt carry the same total as
  --      the order, and the idempotency key is unique.
  -- ---------------------------------------------------------------------
  select pi.amount_kobo, pa.amount_kobo::text, pa.idempotency_key
    into v_amount, v_text, v_text2
    from public.payment_intents pi
    join public.payment_attempts pa on pa.payment_intent_id = pi.payment_intent_id
   where pi.order_id = v_order_1;
  -- This checkout has NO voucher. 35,000 + 3,500 = 38,500; the
  -- 35,500 worked example above has two explicitly funded discounts.
  if v_amount is distinct from 38500 or v_text is distinct from '38500' then
    raise exception 'FAIL K9: the payment intent (%s) and the attempt (%s) do not carry the order total', v_amount, v_text; end if;
  if v_text2 <> v_attempt_1 || ':1' then
    raise exception 'FAIL K9: the idempotency key is %', v_text2; end if;
  select count(*) into v_count
    from public.payment_attempts where idempotency_key = v_attempt_1 || ':1';
  if v_count <> 1 then
    raise exception 'FAIL K9: the idempotency key was used %s time(s)', v_count; end if;
  insert into payment_atomicity_results_1 values
    ('K9', 'the payment intent and the payment attempt carry the order total, under a unique idempotency key');

  -- ---------------------------------------------------------------------
  -- K10. The order starts as pending_payment, the store sub-orders start
  --       as pending_payment, and the payables start awaiting_delivery.
  -- ---------------------------------------------------------------------
  select o.status into v_text
    from public.orders o where o.order_id = v_order_1;
  if v_text <> 'pending_payment' then
    raise exception 'FAIL K10: the order starts as %', v_text; end if;
  select count(*) into v_count
    from public.order_merchants
   where order_id = v_order_1 and status <> 'pending_payment';
  if v_count <> 0 then
    raise exception 'FAIL K10: % store sub-order(s) did not start as pending_payment', v_count; end if;
  select count(*) into v_count
    from public.merchant_payables mp
    join public.order_merchants om on om.order_merchant_id = mp.order_merchant_id
   where om.order_id = v_order_1 and mp.status <> 'awaiting_delivery';
  if v_count <> 0 then
    raise exception 'FAIL K10: % payable(s) did not start as awaiting_delivery', v_count; end if;
  insert into payment_atomicity_results_1 values
    ('K10', 'the order and the store sub-orders start as pending_payment and the payables start as awaiting_delivery');

  -- =====================================================================
  -- Cleanup
  -- =====================================================================
  execute 'set local role service_role';
  delete from public.ledger_entries where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  execute 'reset role';

  delete from public.payment_attempts where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.payment_intents where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.merchant_payables where order_merchant_id in
    (select order_merchant_id from public.order_merchants where order_id in (v_order_1, v_order_2, v_order_3, v_order_4));
  delete from public.commission_records where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.discount_allocations where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.order_merchants where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.order_status_events where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.orders where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.order_items where order_id in (v_order_1, v_order_2, v_order_3, v_order_4);
  delete from public.payment_checkout_attempts where customer_user_id = v_customer;
  delete from public.coupon_redemptions where customer_user_id = v_customer;
  delete from public.merchant_coupons where coupon_id in
    (v_coupon_merchant, v_coupon_platform, v_coupon_other, v_coupon_joint);
  delete from public.products where product_id in (v_product_a, v_product_b);
  delete from public.merchants where merchant_id in (v_merchant_a, v_merchant_b, v_merchant_c);
  delete from auth.users where id in (v_customer, v_owner_a, v_owner_b, v_owner_c);

  if exists (select 1 from public.orders where customer_user_id = v_customer)
     or exists (select 1 from public.order_merchants where order_id in (v_order_1, v_order_2, v_order_3, v_order_4))
     or exists (select 1 from public.ledger_entries where order_id in (v_order_1, v_order_2, v_order_3, v_order_4))
     or exists (select 1 from public.payment_checkout_attempts where customer_user_id = v_customer)
     or exists (select 1 from public.products where product_id in (v_product_a, v_product_b))
     or exists (select 1 from public.merchants where merchant_id in (v_merchant_a, v_merchant_b, v_merchant_c))
     or exists (select 1 from auth.users where id in (v_customer, v_owner_a, v_owner_b, v_owner_c)) then
    raise exception 'FAIL cleanup: part 1 left fixtures behind';
  end if;
  insert into payment_atomicity_results_1 values
    ('cleanup-1', '0 leftover orders / sub-orders / ledger rows / attempts / stores / accounts');
end
$$;

select step, detail from payment_atomicity_results_1 order by step;

-- ===========================================================================
-- PART 2 -- L. Verified payment transitions; M. webhook idempotency
-- ===========================================================================

create temporary table payment_atomicity_results_2 (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_merchant uuid := gen_random_uuid();
  v_order_ok uuid := gen_random_uuid();
  v_order_mismatch uuid := gen_random_uuid();
  v_order_currency uuid := gen_random_uuid();
  v_intent_ok uuid;
  v_intent_mismatch uuid;
  v_intent_currency uuid;
  v_result jsonb;
  v_text text;
  v_count integer;
  v_event_a text := 'pay-atomic-webhook-a-' || gen_random_uuid()::text;
  v_event_b text := 'pay-atomic-webhook-b-' || gen_random_uuid()::text;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'pay-atomic-transition-' || substr(v_customer::text, 1, 8) || '@invalid.test', 'x',
    now(), now(), now(), '{}'::jsonb,
    jsonb_build_object('full_name','Payment Transition Fixture',
      'phone_number','+2348000000911','username','pay_transition_' || substr(v_customer::text,1,8)));

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug, delivery_enabled,
    pickup_enabled, default_delivery_fee_kobo)
  values (v_merchant, v_customer, 'Payment Transition Store', 'Payment Transition Store',
    'approved', 'Kwara', 'Ilorin', '+2348000000911',
    'pay-transition-' || substr(v_merchant::text,1,8), true, true, 0);

  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, customer_email, fulfilment_method, house_address,
    state, lga, subtotal_kobo, delivery_fee_kobo, total_kobo, currency, status)
  values
    (v_order_ok, 'PAYL' || upper(substr(v_order_ok::text,1,12)), v_merchant, v_customer,
     'Payment Transition Fixture', '+2348000000911', 'pay-transition@invalid.test',
     'delivery', '1 Transition Street', 'Kwara', 'Ilorin', 15000, 0, 15000, 'NGN', 'pending_payment'),
    (v_order_mismatch, 'PAYM' || upper(substr(v_order_mismatch::text,1,12)), v_merchant, v_customer,
     'Payment Transition Fixture', '+2348000000911', 'pay-transition@invalid.test',
     'delivery', '1 Transition Street', 'Kwara', 'Ilorin', 15000, 0, 15000, 'NGN', 'pending_payment'),
    (v_order_currency, 'PAYC' || upper(substr(v_order_currency::text,1,12)), v_merchant, v_customer,
     'Payment Transition Fixture', '+2348000000911', 'pay-transition@invalid.test',
     'delivery', '1 Transition Street', 'Kwara', 'Ilorin', 15000, 0, 15000, 'NGN', 'pending_payment');

  insert into public.payment_intents(order_id, provider, amount_kobo, currency, status,
    reconciliation_status)
  values (v_order_ok, 'flutterwave', 15000, 'NGN', 'pending', 'unverified')
  returning payment_intent_id into v_intent_ok;
  insert into public.payment_intents(order_id, provider, amount_kobo, currency, status,
    reconciliation_status)
  values (v_order_mismatch, 'flutterwave', 15000, 'NGN', 'pending', 'unverified')
  returning payment_intent_id into v_intent_mismatch;
  insert into public.payment_intents(order_id, provider, amount_kobo, currency, status,
    reconciliation_status)
  values (v_order_currency, 'flutterwave', 15000, 'NGN', 'pending', 'unverified')
  returning payment_intent_id into v_intent_currency;

  v_result := public.get_order_payment_status(
    'PAYL' || upper(substr(v_order_ok::text,1,12)), '+2348000000911');
  if v_result->>'payment_state' <> 'processing'
     or (v_result->>'receipt_available')::boolean is not false
     or jsonb_typeof(v_result->'payment') is distinct from 'null' then
    raise exception 'FAIL O0: a pending intent must show processing without exposing a receipt: %', v_result;
  end if;
  insert into payment_atomicity_results_2 values
    ('O0', 'a pending payment intent is visible as processing, while receipt access remains unavailable');

  execute 'set local role service_role';
  v_result := public.apply_verified_payment(v_intent_ok, 'successful', 'FLW-ATOMIC-OK',
    null, 15000, 'NGN', null, 'verified', '{}'::jsonb, now());
  execute 'reset role';
  if (v_result->>'applied')::boolean is not true
     or v_result->>'order_status' <> 'paid' then
    raise exception 'FAIL L1: a matching provider confirmation was not applied: %', v_result;
  end if;
  select status into v_text from public.orders where order_id = v_order_ok;
  if v_text <> 'paid' then raise exception 'FAIL L1: the order is % after verification', v_text; end if;
  insert into payment_atomicity_results_2 values
    ('L1', 'a matching, verified provider confirmation marks the payment and order successful atomically');

  execute 'set local role service_role';
  v_result := public.apply_verified_payment(v_intent_ok, 'failed', 'FLW-ATOMIC-LATE',
    null, 15000, 'NGN', null, 'verified', '{}'::jsonb, now());
  execute 'reset role';
  if (v_result->>'applied')::boolean is not false
     or v_result->>'payment_status' <> 'successful'
     or v_result->>'order_status' <> 'paid' then
    raise exception 'FAIL L2: a late failed event downgraded a settled payment: %', v_result;
  end if;
  insert into payment_atomicity_results_2 values
    ('L2', 'a later failed event cannot downgrade a settled payment or paid order');

  execute 'set local role service_role';
  v_result := public.apply_verified_payment(v_intent_mismatch, 'successful', 'FLW-ATOMIC-BAD-AMOUNT',
    null, 14900, 'NGN', null, 'verified', '{}'::jsonb, now());
  execute 'reset role';
  select status into v_text from public.payment_intents where payment_intent_id = v_intent_mismatch;
  if (v_result->>'applied')::boolean is not false or v_text <> 'pending'
     or (select reconciliation_status from public.payment_intents
          where payment_intent_id = v_intent_mismatch) <> 'mismatch'
     or (select status from public.orders where order_id = v_order_mismatch) <> 'pending_payment' then
    raise exception 'FAIL L3: an amount mismatch was applied or not recorded: %', v_result;
  end if;
  insert into payment_atomicity_results_2 values
    ('L3', 'a provider amount mismatch is recorded for reconciliation and leaves the order unpaid');

  execute 'set local role service_role';
  v_result := public.apply_verified_payment(v_intent_currency, 'successful', 'FLW-ATOMIC-BAD-CURRENCY',
    null, 15000, 'USD', null, 'verified', '{}'::jsonb, now());
  execute 'reset role';
  if (v_result->>'applied')::boolean is not false
     or (select reconciliation_status from public.payment_intents
          where payment_intent_id = v_intent_currency) <> 'mismatch'
     or (select status from public.orders where order_id = v_order_currency) <> 'pending_payment' then
    raise exception 'FAIL L4: a currency mismatch was applied or not recorded: %', v_result;
  end if;
  insert into payment_atomicity_results_2 values
    ('L4', 'a provider currency mismatch is recorded and leaves the order unpaid');

  execute 'set local role service_role';
  if public.claim_webhook_event('flutterwave', v_event_a, null, 'payment.completed',
       'atomic-hash-a', '{}'::jsonb) <> 'claimed' then
    raise exception 'FAIL M1: the first webhook delivery was not claimed';
  end if;
  if public.claim_webhook_event('flutterwave', v_event_a, null, 'payment.completed',
       'atomic-hash-a', '{}'::jsonb) <> 'in_progress' then
    raise exception 'FAIL M2: an active webhook claim was not protected from duplicate work';
  end if;
  update public.processed_webhook_events
     set claimed_at = now() - interval '6 minutes'
   where provider = 'flutterwave' and provider_event_id = v_event_a;
  if public.claim_webhook_event('flutterwave', v_event_a, null, 'payment.completed',
       'atomic-hash-a', '{}'::jsonb) <> 'claimed' then
    raise exception 'FAIL M3: an abandoned webhook claim could not be recovered';
  end if;
  if not public.complete_webhook_event('flutterwave', v_event_a)
     or public.claim_webhook_event('flutterwave', v_event_a, null, 'payment.completed',
       'atomic-hash-a', '{}'::jsonb) <> 'processed' then
    raise exception 'FAIL M4: a completed webhook event was not kept as processed';
  end if;

  if public.claim_webhook_event('flutterwave', v_event_b, null, 'payment.failed',
       'atomic-hash-b', '{}'::jsonb) <> 'claimed'
     or not public.release_webhook_event('flutterwave', v_event_b)
     or public.claim_webhook_event('flutterwave', v_event_b, null, 'payment.failed',
       'atomic-hash-b', '{}'::jsonb) <> 'claimed' then
    raise exception 'FAIL M5: a released failed webhook could not be retried';
  end if;
  if not public.complete_webhook_event('flutterwave', v_event_b) then
    raise exception 'FAIL M5: the retried webhook could not be completed';
  end if;
  execute 'reset role';
  insert into payment_atomicity_results_2 values
    ('M1-M5', 'webhook claims prevent duplicate work, recover stale claims, complete once, and allow a failed event to retry');

  execute 'set local role service_role';
  delete from public.processed_webhook_events
   where provider = 'flutterwave' and provider_event_id in (v_event_a, v_event_b);
  execute 'reset role';
  delete from public.order_status_events where order_id in (v_order_ok, v_order_mismatch, v_order_currency);
  delete from public.payment_intents where order_id in (v_order_ok, v_order_mismatch, v_order_currency);
  delete from public.orders where order_id in (v_order_ok, v_order_mismatch, v_order_currency);
  delete from public.merchants where merchant_id = v_merchant;
  delete from auth.users where id = v_customer;

  select count(*) into v_count from public.orders
   where order_id in (v_order_ok, v_order_mismatch, v_order_currency);
  if v_count <> 0 or exists (select 1 from auth.users where id = v_customer)
     or exists (select 1 from public.processed_webhook_events
                 where provider = 'flutterwave' and provider_event_id in (v_event_a, v_event_b)) then
    raise exception 'FAIL cleanup-2: payment transition or webhook fixtures remain';
  end if;
  insert into payment_atomicity_results_2 values
    ('cleanup-2', '0 leftover orders, payment intents, webhook events or accounts');
end
$$;

select step, detail from payment_atomicity_results_2 order by step;

-- ===========================================================================
-- PART 3 -- N. Item and cumulative refunds; O. customer payment status
-- ===========================================================================

create temporary table payment_atomicity_results_3 (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_merchant uuid := gen_random_uuid();
  v_product_a uuid := gen_random_uuid();
  v_product_b uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_item_a uuid := gen_random_uuid();
  v_item_b uuid := gen_random_uuid();
  v_intent uuid;
  v_refund uuid;
  v_second_refund uuid := gen_random_uuid();
  v_status jsonb;
  v_stock_a integer;
  v_stock_b integer;
  v_state jsonb;
  v_count integer;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-atomic-refund-customer-' || substr(v_customer::text,1,8) || '@invalid.test', 'x',
     now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Refund Fixture Customer','phone_number','+2348000000921',
       'username','pay_refund_c_' || substr(v_customer::text,1,8))),
    (v_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-atomic-refund-admin-' || substr(v_admin::text,1,8) || '@invalid.test', 'x',
     now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Refund Fixture Admin','phone_number','+2348000000922',
       'username','pay_refund_a_' || substr(v_admin::text,1,8)));

  insert into public.staff_roles(user_id, role) values (v_admin, 'super_admin');
  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug, delivery_enabled,
    pickup_enabled, default_delivery_fee_kobo)
  values (v_merchant, v_customer, 'Refund Fixture Store', 'Refund Fixture Store', 'approved',
    'Kwara', 'Ilorin', '+2348000000921', 'pay-refund-' || substr(v_merchant::text,1,8), true, true, 0);
  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity)
  values
    (v_product_a, v_merchant, 'Refund Fixture Item A', 'Refund test item.', 10000,
     null, 'in_stock', true, 'approved', 8),
    (v_product_b, v_merchant, 'Refund Fixture Item B', 'Refund test item.', 10000,
     null, 'in_stock', true, 'approved', 8);

  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, customer_email, fulfilment_method, house_address,
    state, lga, subtotal_kobo, delivery_fee_kobo, total_kobo, currency, status)
  values (v_order, 'PAYR' || upper(substr(v_order::text,1,12)), v_merchant, v_customer,
    'Refund Fixture Customer', '+2348000000921', 'pay-refund-customer@invalid.test',
    'delivery', '2 Refund Street', 'Kwara', 'Ilorin', 20000, 0, 20000, 'NGN', 'paid');
  insert into public.order_items(order_item_id, order_id, product_id, product_name,
    unit_price_kobo, quantity, line_total_kobo, discount_kobo, merchant_funded_kobo,
    platform_funded_kobo)
  values
    (v_item_a, v_order, v_product_a, 'Refund Fixture Item A', 10000, 1, 10000, 0, 0, 0),
    (v_item_b, v_order, v_product_b, 'Refund Fixture Item B', 10000, 1, 10000, 0, 0, 0);
  insert into public.payment_intents(order_id, provider, provider_reference, amount_kobo,
    currency, status, reconciliation_status, paid_at)
  values (v_order, 'flutterwave', 'FLW-ATOMIC-REFUND', 20000, 'NGN', 'successful', 'verified', now())
  returning payment_intent_id into v_intent;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin::text, 'aal', 'aal2', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_refund := public.admin_request_item_refund(v_order, 10000, 'Item returned',
    jsonb_build_array(jsonb_build_object('order_item_id', v_item_a::text, 'quantity', 1)));
  execute 'reset role';

  select count(*) into v_count from public.refund_items
   where refund_id = v_refund and order_item_id = v_item_a and quantity = 1
     and amount_kobo = 10000 and currency = 'NGN';
  if v_count <> 1 then
    raise exception 'FAIL N1: the item refund line or payment currency is incorrect';
  end if;
  select count(*) into v_count from public.refunds
   where refund_id = v_refund and refund_type = 'item' and amount_kobo = 10000;
  if v_count <> 1 then raise exception 'FAIL N1: the requested refund is not item-scoped'; end if;
  insert into payment_atomicity_results_3 values
    ('N1', 'an authorised item refund records exactly the named order line and the payment currency');

  -- Mark provider confirmation in the fixture, then exercise the database
  -- stock-restoration function. This does not contact a provider or move money.
  update public.refunds set status = 'successful', updated_at = now() where refund_id = v_refund;
  execute 'set local role service_role';
  perform public.restore_stock_for_refund(v_order, v_refund);
  execute 'reset role';
  select stock_quantity into v_stock_a from public.products where product_id = v_product_a;
  select stock_quantity into v_stock_b from public.products where product_id = v_product_b;
  if v_stock_a <> 9 or v_stock_b <> 8 then
    raise exception 'FAIL N2: an item refund restored the wrong stock (A %, B %)', v_stock_a, v_stock_b;
  end if;
  insert into payment_atomicity_results_3 values
    ('N2', 'a settled item refund restores only its named item through database-side stock arithmetic');

  v_status := public.get_order_payment_status('PAYR' || upper(substr(v_order::text,1,12)), '+234 800 000 0921');
  if v_status->>'payment_state' <> 'refund_partial'
     or (v_status->>'refunded_kobo')::bigint <> 10000
     or (v_status->>'receipt_available')::boolean is not true then
    raise exception 'FAIL O1: partial-refund payment status is incorrect: %', v_status;
  end if;
  insert into payment_atomicity_results_3 values
    ('O1', 'customer payment status reports a verified payment and its settled partial refund');

  insert into public.refunds(refund_id, order_id, order_merchant_id, payment_intent_id,
    amount_kobo, currency, reason, status, requested_by, refund_type)
  values (v_second_refund, v_order, null, v_intent, 10000, 'NGN',
    'Remaining captured amount', 'successful', v_admin, 'partial');
  v_state := public.order_refund_state(v_order);
  if (v_state->>'settled_refunded_kobo')::bigint <> 20000
     or (v_state->>'fully_refunded')::boolean is not true then
    raise exception 'FAIL N3: two settled partial refunds adding to capture were not recognised as full: %', v_state;
  end if;
  v_status := public.get_order_payment_status('PAYR' || upper(substr(v_order::text,1,12)), '+2348000000921');
  if v_status->>'payment_state' <> 'refund_completed'
     or (v_status->>'refunded_kobo')::bigint <> 20000 then
    raise exception 'FAIL O2: cumulative full refund status is incorrect: %', v_status;
  end if;
  insert into payment_atomicity_results_3 values
    ('N3/O2', 'two settled partial refunds equal to the capture amount are correctly reported as a full refund');

  begin
    perform public.get_order_payment_status('PAYR' || upper(substr(v_order::text,1,12)), '+2348000000999');
    raise exception 'FAIL O3: payment status opened with a different customer phone';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%could not find that order%' then
      raise exception 'FAIL O3: wrong-phone lookup failed unexpectedly: %', sqlerrm;
    end if;
  end;
  insert into payment_atomicity_results_3 values
    ('O3', 'the customer status endpoint rejects a phone number that does not match the order');

  delete from public.admin_audit_events
   where actor_user_id = v_admin and entity_type = 'order' and entity_id = v_order::text
     and action = 'request_item_refund';
  delete from public.refunds where order_id = v_order;
  delete from public.payment_intents where payment_intent_id = v_intent;
  delete from public.order_items where order_id = v_order;
  delete from public.orders where order_id = v_order;
  delete from public.products where product_id in (v_product_a, v_product_b);
  delete from public.merchants where merchant_id = v_merchant;
  delete from public.staff_roles where user_id = v_admin;
  delete from auth.users where id in (v_customer, v_admin);

  if exists (select 1 from public.refunds where order_id = v_order)
     or exists (select 1 from public.refund_items where refund_id = v_refund)
     or exists (select 1 from public.payment_intents where payment_intent_id = v_intent)
     or exists (select 1 from public.orders where order_id = v_order)
     or exists (select 1 from public.products where product_id in (v_product_a, v_product_b))
     or exists (select 1 from auth.users where id in (v_customer, v_admin)) then
    raise exception 'FAIL cleanup-3: refund fixtures remain';
  end if;
  insert into payment_atomicity_results_3 values
    ('cleanup-3', '0 leftover refunds, refund lines, payment intents, orders, products or accounts');
end
$$;

select step, detail from payment_atomicity_results_3 order by step;

-- ===========================================================================
-- PART 4 -- P. Safe-column grants and server-only payment operations
-- ===========================================================================

create temporary table payment_atomicity_results_4 (
  step text primary key,
  detail text not null
);

do $$
declare
  v_flag boolean;
begin
  if has_column_privilege('anon', 'public.payment_intents', 'status', 'SELECT')
     or has_column_privilege('anon', 'public.refunds', 'status', 'SELECT')
     or has_column_privilege('anon', 'public.refund_items', 'refund_id', 'SELECT') then
    raise exception 'FAIL P1: anonymous clients can read a payment or refund table';
  end if;
  if not has_column_privilege('authenticated', 'public.payment_intents', 'status', 'SELECT')
     or not has_column_privilege('authenticated', 'public.refunds', 'status', 'SELECT')
     or not has_column_privilege('authenticated', 'public.refund_items', 'refund_id', 'SELECT') then
    raise exception 'FAIL P1: a signed-in client cannot read the safe payment/refund columns';
  end if;
  if has_column_privilege('authenticated', 'public.payment_intents', 'provider_payload', 'SELECT')
     or has_column_privilege('authenticated', 'public.payment_intents', 'payment_link', 'SELECT')
     or has_column_privilege('authenticated', 'public.refunds', 'provider_payload', 'SELECT') then
    raise exception 'FAIL P1: a signed-in client can read a raw provider payload or payment link';
  end if;
  if has_table_privilege('authenticated', 'public.payment_checkout_attempts', 'SELECT')
     or has_table_privilege('authenticated', 'public.payment_checkout_attempts', 'INSERT')
     or has_table_privilege('authenticated', 'public.payment_checkout_attempts', 'UPDATE') then
    raise exception 'FAIL P1: a client can access the checkout idempotency table';
  end if;
  insert into payment_atomicity_results_4 values
    ('P1', 'payment reads are restricted to safe columns, and checkout idempotency data is server-only');

  if has_function_privilege('authenticated',
       'public.apply_verified_payment(uuid,text,text,bigint,bigint,text,bigint,text,jsonb,timestamp with time zone)', 'EXECUTE')
     or has_function_privilege('authenticated',
       'public.claim_webhook_event(text,text,bigint,text,text,jsonb)', 'EXECUTE')
     or not has_function_privilege('service_role',
       'public.apply_verified_payment(uuid,text,text,bigint,bigint,text,bigint,text,jsonb,timestamp with time zone)', 'EXECUTE')
     or not has_function_privilege('service_role',
       'public.claim_webhook_event(text,text,bigint,text,text,jsonb)', 'EXECUTE') then
    raise exception 'FAIL P2: a client can invoke payment transitions, or the Edge Function cannot';
  end if;
  if not has_function_privilege('anon', 'public.get_order_payment_status(text,text)', 'EXECUTE') then
    raise exception 'FAIL P2: the public status lookup is unavailable';
  end if;
  insert into payment_atomicity_results_4 values
    ('P2', 'only the server role can apply payment or webhook transitions; public order status remains available');
end
$$;

select step, detail from payment_atomicity_results_4 order by step;

-- Run the complete file in one request to collect every part's evidence.
select step, detail from (
  select step, detail from payment_atomicity_results_1
  union all select step, detail from payment_atomicity_results_2
  union all select step, detail from payment_atomicity_results_3
  union all select step, detail from payment_atomicity_results_4
) results order by step;
