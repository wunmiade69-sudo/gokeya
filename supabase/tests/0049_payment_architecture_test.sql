-- 0049_payment_architecture_test.sql
-- Regression tests for the multi-provider payment architecture.
-- Run against STAGING after migrations 0049, 0050 and 0051.
--
-- Structure (mirrors supabase/tests/0048_customer_account_closure_test.sql):
--   1. a temporary results table collects one row per verified behaviour;
--   2. a single DO block performs the checks. Any failed assertion aborts the
--      statement, PostgreSQL rolls every fixture back automatically, and the
--      block explicitly removes the fixtures it created on success. Every
--      account used here is a throwaway fixture created by this test, so no
--      real customer data is touched either way;
--   3. the final SELECT prints the verified behaviours.
--
-- Covered behaviour:
--   A. The provider registry and the capability registry tell the truth.
--   B. get_available_payment_methods never offers a method that is not
--      available, and only a senior staff member may change a provider.
--   C. The 5% commission is calculated on the eligible discounted product
--      subtotal, never on delivery, and the funding of a discount is
--      explicit.
--   D. The ledger is append-only and a correction is a reversal.
--   E. A store's money moves through awaiting delivery, the 48-hour waiting
--      period, eligible, and on hold, and eligibility is never a transfer.
--   F. A receipt is only released for a verified payment.
--   G. Authorisation: the financial records are readable only by the people
--      they belong to.
--   H. Idempotency: a retry cannot create a second charge or refund.
--   I. The financial rules are configuration, not code.

create temporary table payment_architecture_results (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_staff uuid := gen_random_uuid();
  v_merchant_a uuid := gen_random_uuid();
  v_merchant_b uuid := gen_random_uuid();
  v_product_a uuid := gen_random_uuid();
  v_product_b uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_ref text := 'PAYTMTEST00001';
  v_split jsonb;
  v_om_a uuid;
  v_om_b uuid;
  v_intent uuid;
  v_intent_refund uuid;
  v_count integer;
  v_flag boolean;
  v_text text;
  v_text2 text;
  v_json jsonb;
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-test-customer@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Test Customer','phone_number','+2348000000990','username','pay_test_customer_' || substr(v_customer::text,1,8))),
    (v_other, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-test-other@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Test Other','phone_number','+2348000000994','username','pay_test_other_' || substr(v_other::text,1,8))),
    (v_owner_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-test-owner-a@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Test Owner A','phone_number','+2348000000991','username','pay_test_owner_a_' || substr(v_owner_a::text,1,8))),
    (v_owner_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-test-owner-b@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Test Owner B','phone_number','+2348000000992','username','pay_test_owner_b_' || substr(v_owner_b::text,1,8))),
    (v_staff, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-test-staff@invalid.test', 'x', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Pay Test Staff','phone_number','+2348000000993','username','pay_test_staff_' || substr(v_staff::text,1,8)));

  insert into public.staff_roles(user_id, role) values (v_staff, 'super_admin');

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug, delivery_enabled,
    pickup_enabled, default_delivery_fee_kobo)
  values
    (v_merchant_a, v_owner_a, 'Pay Test Store A', 'Pay Test Store A', 'approved',
     'Kwara', 'Ilorin', '+2348000000991', 'pay-test-store-a-' || substr(v_merchant_a::text,1,8),
     true, true, 2000),
    (v_merchant_b, v_owner_b, 'Pay Test Store B', 'Pay Test Store B', 'approved',
     'Kwara', 'Ilorin', '+2348000000992', 'pay-test-store-b-' || substr(v_merchant_b::text,1,8),
     true, true, 1500);

  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity)
  values
    (v_product_a, v_merchant_a, 'Pay Test Item A', 'A payment fixture.', 15000,
     null, 'in_stock', true, 'approved', 5),
    (v_product_b, v_merchant_b, 'Pay Test Item B', 'A payment fixture.', 20000,
     null, 'in_stock', true, 'approved', 5);

  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, customer_email, fulfilment_method, house_address,
    state, lga, subtotal_kobo, delivery_fee_kobo, total_kobo, status)
  values (v_order, v_ref, v_merchant_a, v_customer, 'Pay Test Customer', '+2348000000990',
    'pay-test-customer@invalid.test', 'delivery', '1 Payment Street', 'Kwara', 'Ilorin',
    35000, 3500, 35500, 'pending_payment');

  insert into public.order_items(order_id, product_id, product_name, unit_price_kobo,
    quantity, line_total_kobo, discount_kobo, merchant_funded_kobo, platform_funded_kobo)
  values
    (v_order, v_product_a, 'Pay Test Item A', 15000, 1, 15000, 1000, 1000, 0),
    (v_order, v_product_b, 'Pay Test Item B', 20000, 1, 20000, 2000, 0, 2000);

  -- =====================================================================
  -- A. The provider registry tells the truth
  -- =====================================================================

  -- No provider is switched on: the owner has not approved live payments.
  select count(*) into v_count
    from public.payment_providers where is_enabled;
  if v_count <> 0 then
    raise exception 'FAIL A1: % provider(s) are enabled before owner approval', v_count;
  end if;
  insert into payment_architecture_results values ('A1', 'no payment provider is enabled before the owner approves');

  -- Every provider is in the sandbox.
  select count(*) into v_count
    from public.payment_providers where environment <> 'sandbox';
  if v_count <> 0 then
    raise exception 'FAIL A2: % provider(s) are not in the sandbox', v_count;
  end if;
  insert into payment_architecture_results values ('A2', 'every provider is registered in sandbox mode only');

  -- Paystack: nothing is claimed. Not one capability is "confirmed".
  select count(*) into v_count
    from public.provider_capabilities
   where provider = 'paystack' and status <> 'awaiting_verification';
  if v_count <> 0 then
    raise exception 'FAIL A3: % paystack capability claim(s) were made without evidence', v_count;
  end if;
  select count(*) into v_count
    from public.provider_capabilities where provider = 'paystack';
  if v_count = 0 then
    raise exception 'FAIL A3: paystack has no capability rows at all';
  end if;
  insert into payment_architecture_results values ('A3', 'Paystack has no confirmed capability: every one is awaiting verification');

  -- Flutterwave: the marketplace capabilities stay unconfirmed. They are the
  -- ones GOKEYA must NOT claim without written confirmation.
  select count(*) into v_count
    from public.provider_capabilities
   where provider = 'flutterwave'
     and capability in ('split_settlement', 'delayed_payout', 'payout_status',
                        'merchant_subaccount', 'fx_conversion')
     and status <> 'awaiting_verification';
  if v_count <> 0 then
    raise exception 'FAIL A4: % marketplace capability claim(s) were made without confirmation', v_count;
  end if;
  insert into payment_architecture_results values ('A4', 'the Flutterwave marketplace capabilities stay awaiting verification');

  -- Only the three honest statuses exist.
  select count(*) into v_count
    from public.provider_capabilities
   where status not in ('confirmed', 'unsupported', 'awaiting_verification');
  if v_count <> 0 then
    raise exception 'FAIL A5: % capability row(s) carry an unknown status', v_count;
  end if;
  insert into payment_architecture_results values ('A5', 'every capability carries confirmed, unsupported or awaiting_verification');

  -- =====================================================================
  -- B. The payment options the customer is offered
  -- =====================================================================

  -- Nothing is enabled, so nothing is offered.
  select (public.get_available_payment_methods('NG', 'NGN')->'providers')
    into v_json;
  if jsonb_array_length(v_json) <> 0 then
    raise exception 'FAIL B1: % provider(s) are offered while every provider is disabled', jsonb_array_length(v_json);
  end if;
  insert into payment_architecture_results values ('B1', 'a disabled provider is never offered to a customer');

  -- A senior staff member may enable a provider for new transactions.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_staff::text, 'aal', 'aal2', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.payment_providers set is_enabled = true where provider = 'flutterwave';
  execute 'reset role';

  select (public.get_available_payment_methods('NG', 'NGN')->'providers')
    into v_json;
  if jsonb_array_length(v_json) <> 1 or v_json->0->>'provider' <> 'flutterwave' then
    raise exception 'FAIL B2: enabling Flutterwave did not offer it to a Nigerian customer in naira (%)', v_json::text;
  end if;
  insert into payment_architecture_results values ('B2', 'an enabled provider is offered to a customer in a supported country and currency');

  -- A country the provider does not serve gets nothing.
  select (public.get_available_payment_methods('ZZ', 'NGN')->'providers')
    into v_json;
  if jsonb_array_length(v_json) <> 0 then
    raise exception 'FAIL B3: a provider was offered in a country it does not support';
  end if;
  insert into payment_architecture_results values ('B3', 'a provider is not offered in a country it does not support');

  -- A currency the provider does not take gets nothing.
  select (public.get_available_payment_methods('NG', 'JPY')->'providers')
    into v_json;
  if jsonb_array_length(v_json) <> 0 then
    raise exception 'FAIL B3: a provider was offered in a currency it does not take';
  end if;
  insert into payment_architecture_results values ('B4', 'a provider is not offered in a currency it does not take');

  -- A store owner may NOT switch a provider on.
  --
  -- Row-level security refuses this write in one of two ways: it either
  -- raises (the row is visible but the policy forbids the change) or it
  -- silently filters the row out of the result set, so the statement
  -- affects zero rows. Both are a refusal. What matters is the effect, not
  -- the mechanism: the row must be unchanged afterwards.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_a::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.payment_providers set is_enabled = false where provider = 'flutterwave';
  exception when others then
    -- An error is an acceptable refusal too.
    null;
  end;
  execute 'reset role';

  select case when is_enabled then 1 else 0 end into v_count
    from public.payment_providers where provider = 'flutterwave';
  if v_count <> 1 then
    raise exception 'FAIL B5: a store owner changed a payment provider';
  end if;
  insert into payment_architecture_results values ('B5', 'a store owner cannot enable or disable a payment provider');

  -- Put the provider back the way it was.
  update public.payment_providers set is_enabled = false where provider = 'flutterwave';

  -- =====================================================================
  -- C. The money rules
  -- =====================================================================

  v_split := public.record_marketplace_split(v_order, jsonb_build_array(
    jsonb_build_object('merchant_id', v_merchant_a::text, 'source', 'coupon', 'code', 'PAYSAVE',
      'funding', 'merchant', 'total_kobo', 1000,
      'merchant_funded_kobo', 1000, 'platform_funded_kobo', 0),
    jsonb_build_object('merchant_id', v_merchant_b::text, 'source', 'referral', 'code', null,
      'funding', 'platform', 'total_kobo', 2000,
      'merchant_funded_kobo', 0, 'platform_funded_kobo', 2000)
  ));

  select order_merchant_id into v_om_a from public.order_merchants
   where order_id = v_order and merchant_id = v_merchant_a;
  select order_merchant_id into v_om_b from public.order_merchants
   where order_id = v_order and merchant_id = v_merchant_b;

  if v_om_a is null or v_om_b is null then
    raise exception 'FAIL C1: the order was not split into one part per store';
  end if;
  insert into payment_architecture_results values ('C1', 'one checkout across two stores creates one sub-order per store');

  -- Store A: 15,000 gross, 1,000 store-funded discount, 2,000 delivery.
  -- The commission basis is 14,000 and the commission is 5% of 14,000 = 700.
  select subtotal_kobo into v_count from public.order_merchants where order_merchant_id = v_om_a;
  if v_count <> 15000 then
    raise exception 'FAIL C2: the store subtotal is wrong (%)', v_count;
  end if;
  select discount_kobo into v_count from public.order_merchants where order_merchant_id = v_om_a;
  if v_count <> 1000 then
    raise exception 'FAIL C2: the store-funded discount was not recorded (%)', v_count;
  end if;
  select commission_kobo into v_count from public.order_merchants where order_merchant_id = v_om_a;
  if v_count <> 700 then
    raise exception 'FAIL C2: the commission is not 5%% of the eligible discounted subtotal (%)', v_count;
  end if;
  select delivery_fee_kobo into v_count from public.order_merchants where order_merchant_id = v_om_a;
  if v_count <> 2000 then
    raise exception 'FAIL C2: the delivery charge was not recorded separately (%)', v_count;
  end if;
  select total_kobo into v_count from public.order_merchants where order_merchant_id = v_om_a;
  if v_count <> 16000 then
    raise exception 'FAIL C2: the customer total for the store is wrong (%)', v_count;
  end if;
  select merchant_net_kobo into v_count from public.order_merchants where order_merchant_id = v_om_a;
  if v_count <> 15300 then
    raise exception 'FAIL C2: the store proceeds are wrong (%)', v_count;
  end if;
  insert into payment_architecture_results values ('C2', 'the commission is 5% of the eligible discounted product subtotal; delivery is recorded separately and never enters the basis');

  -- Store B: 20,000 gross, a GOKEYA-funded 2,000 discount, 1,500 delivery.
  -- The store keeps its full 20,000, so the commission is 5% of 20,000 = 1,000.
  select commission_kobo into v_count from public.order_merchants where order_merchant_id = v_om_b;
  if v_count <> 1000 then
    raise exception 'FAIL C3: a GOKEYA-funded discount reduced the commission basis (%)', v_count;
  end if;
  select platform_discount_kobo into v_count from public.order_merchants where order_merchant_id = v_om_b;
  if v_count <> 2000 then
    raise exception 'FAIL C3: the GOKEYA-funded discount was not recorded separately (%)', v_count;
  end if;
  select total_kobo into v_count from public.order_merchants where order_merchant_id = v_om_b;
  if v_count <> 19500 then
    raise exception 'FAIL C3: the customer charge for the store is wrong (%)', v_count;
  end if;
  -- The store is made whole for the discount GOKEYA funded: it is owed its
  -- full gross, less its commission, plus its delivery proceeds. That is
  -- 20,000 - 1,000 + 1,500 = 20,500, which is 2,000 more than the customer
  -- paid for this store and 1,000 more than the gross (its commission).
  select merchant_net_kobo into v_count from public.order_merchants where order_merchant_id = v_om_b;
  if v_count <> 20500 then
    raise exception 'FAIL C3: a GOKEYA-funded discount reduced the store proceeds (%)', v_count;
  end if;
  insert into payment_architecture_results values ('C3', 'a GOKEYA-funded discount is recorded separately and does not reduce the store proceeds');

  -- The commission basis is recorded, and it never includes delivery.
  select basis_kobo into v_count from public.commission_records where order_merchant_id = v_om_a;
  if v_count <> 14000 then
    raise exception 'FAIL C4: the commission basis is wrong (%)', v_count;
  end if;
  select rate_bps into v_count from public.commission_records where order_merchant_id = v_om_a;
  if v_count <> 500 then
    raise exception 'FAIL C4: the commission rate is not 500 basis points (%)', v_count;
  end if;
  insert into payment_architecture_results values ('C4', 'the commission record carries its basis and its 500 basis-point rate');

  -- The order total is the sum of the store totals.
  select total_kobo into v_count from public.orders where order_id = v_order;
  if v_count <> 35500 then
    raise exception 'FAIL C5: the order total is wrong (%)', v_count;
  end if;
  select coalesce(sum(total_kobo), 0) into v_count from public.order_merchants where order_id = v_order;
  if v_count <> 35500 then
    raise exception 'FAIL C5: the store totals do not add up to the order total (%)', v_count;
  end if;
  -- The whole order reconciles: what the customer paid, plus the discount
  -- GOKEYA funded, less GOKEYA's commission, is exactly what the stores
  -- are owed. 35,500 + 2,000 - 1,700 = 35,800.
  select coalesce(sum(merchant_net_kobo), 0) into v_count
    from public.order_merchants where order_id = v_order;
  if v_count <> 35800 then
    raise exception 'FAIL C5: the stores are not owed the reconciled amount (%)', v_count;
  end if;
  insert into payment_architecture_results values ('C5', 'the order total is exactly the sum of the per-store totals, and the stores'' proceeds reconcile with it');

  -- The discount funding is explicit.
  select count(*) into v_count from public.discount_allocations
   where order_id = v_order and funding = 'merchant' and merchant_funded_kobo = 1000;
  if v_count <> 1 then
    raise exception 'FAIL C6: the store-funded discount allocation is missing';
  end if;
  select count(*) into v_count from public.discount_allocations
   where order_id = v_order and funding = 'platform' and platform_funded_kobo = 2000;
  if v_count <> 1 then
    raise exception 'FAIL C6: the GOKEYA-funded discount allocation is missing';
  end if;
  insert into payment_architecture_results values ('C6', 'who funded each discount is recorded, never guessed');

  -- A discount whose funding does not add up is refused.
  begin
    perform public.record_marketplace_split(v_order, jsonb_build_array(
      jsonb_build_object('merchant_id', v_merchant_a::text, 'source', 'coupon', 'code', 'BAD',
        'funding', 'joint', 'total_kobo', 1000,
        'merchant_funded_kobo', 600, 'platform_funded_kobo', 300)));
    raise exception 'FAIL C7: a discount allocation that does not add up was accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%does not add up%' then
      raise exception 'FAIL C7: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('C7', 'a discount allocation whose split does not add up is refused');

  -- A discount larger than the line is refused.
  begin
    perform public.calculate_marketplace_split(jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'merchant_id', v_merchant_a::text,
        'quantity', 1, 'unit_price_kobo', 10000,
        'discount_kobo', 20000, 'merchant_funded_kobo', 20000, 'platform_funded_kobo', 0)), 'delivery');
    raise exception 'FAIL C8: a discount larger than the line was accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%invalid price or quantity%' then
      raise exception 'FAIL C8: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('C8', 'a discount larger than the line it belongs to is refused');

  -- A store that cannot deliver cannot take part in a delivery order.
  begin
    perform public.calculate_marketplace_split(jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'merchant_id', v_merchant_a::text,
        'quantity', 1, 'unit_price_kobo', 10000,
        'discount_kobo', 0, 'merchant_funded_kobo', 0, 'platform_funded_kobo', 0)), 'delivery');
    update public.merchants set delivery_enabled = false where merchant_id = v_merchant_a;
    perform public.calculate_marketplace_split(jsonb_build_array(
      jsonb_build_object('product_id', v_product_a::text, 'merchant_id', v_merchant_a::text,
        'quantity', 1, 'unit_price_kobo', 10000,
        'discount_kobo', 0, 'merchant_funded_kobo', 0, 'platform_funded_kobo', 0)), 'delivery');
    raise exception 'FAIL C9: a store that cannot deliver was accepted for a delivery order';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%cannot fulfil this order as delivery%' then
      raise exception 'FAIL C9: unexpected error: %', sqlerrm;
    end if;
  end;
  update public.merchants set delivery_enabled = true where merchant_id = v_merchant_a;
  insert into payment_architecture_results values ('C9', 'a store that does not offer delivery cannot take part in a delivery order');

  -- =====================================================================
  -- D. The ledger
  -- =====================================================================

  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'sale';
  if v_count <> 1 then
    raise exception 'FAIL D1: the sale was not written to the ledger';
  end if;
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'commission';
  if v_count <> 1 then
    raise exception 'FAIL D1: the commission was not written to the ledger';
  end if;
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'delivery_proceeds';
  if v_count <> 1 then
    raise exception 'FAIL D1: the delivery proceeds were not written to the ledger';
  end if;
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'merchant_discount';
  if v_count <> 1 then
    raise exception 'FAIL D1: the store-funded discount was not written to the ledger';
  end if;
  insert into payment_architecture_results values ('D1', 'every movement of money is a ledger entry');

  -- The ledger balance is the store's proceeds.
  --
  -- It is computed from the signed entries rather than from the last row,
  -- because every row written in one transaction shares the same timestamp,
  -- so "the last row" is not a stable choice.
  select coalesce(sum(case when direction = 'credit' then amount_kobo else -amount_kobo end), 0)
    into v_count
    from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a;
  if v_count <> 15300 then
    raise exception 'FAIL D2: the ledger balance does not equal the store proceeds (%)', v_count;
  end if;
  insert into payment_architecture_results values ('D2', 'the ledger balance equals what the store is owed');

  -- And the ledger for the whole order reconciles with what the stores are
  -- owed: 15,300 + 20,500 = 35,800.
  select coalesce(sum(balance), 0) into v_count from (
    select merchant_id,
           sum(case when direction = 'credit' then amount_kobo else -amount_kobo end) as balance
      from public.ledger_entries
     where order_id = v_order and merchant_id is not null
     group by merchant_id) store_balances;
  if v_count <> 35800 then
    raise exception 'FAIL D2: the ledger does not reconcile with what the stores are owed (%)', v_count;
  end if;
  insert into payment_architecture_results values ('D2b', 'the ledger for the whole order reconciles with the stores'' proceeds');

  -- A GOKEYA-funded discount is recorded on GOKEYA's side, not as a charge
  -- against the store.
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id is null
     and entry_type = 'platform_discount_reimbursement' and amount_kobo = 2000;
  if v_count <> 1 then
    raise exception 'FAIL D3: the GOKEYA-funded discount was not recorded on GOKEYA''s side';
  end if;
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_b and direction = 'debit';
  if v_count <> 1 then
    raise exception 'FAIL D3: the GOKEYA-funded discount was charged against the store (%)', v_count;
  end if;
  insert into payment_architecture_results values ('D3', 'a GOKEYA-funded discount is never charged against the store');

  -- Once the order is paid, the ledger cannot be edited or deleted.
  update public.orders set status = 'paid' where order_id = v_order;
  begin
    update public.ledger_entries set amount_kobo = 1
     where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'sale';
    raise exception 'FAIL D4: a ledger row of a paid order was edited';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%append-only%' then
      raise exception 'FAIL D4: unexpected error: %', sqlerrm;
    end if;
  end;
  begin
    delete from public.ledger_entries
     where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'sale';
    raise exception 'FAIL D4: a ledger row of a paid order was deleted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%append-only%' then
      raise exception 'FAIL D4: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('D4', 'a ledger row of a paid order cannot be edited or deleted');

  -- A correction is a new row that references the row it reverses.
  update public.orders set status = 'pending_payment' where order_id = v_order;
  select ledger_entry_id into v_text from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a and entry_type = 'sale' limit 1;
  insert into public.ledger_entries (
    merchant_id, order_id, order_merchant_id, entry_type, direction, amount_kobo,
    currency, running_balance_kobo, reversal_of, description)
  values (v_merchant_a, v_order, v_om_a, 'refund_reversal', 'debit', 1000, 'NGN', 14300,
    v_text::uuid, 'A correction that reverses the sale entry');
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and reversal_of = v_text::uuid;
  if v_count <> 1 then
    raise exception 'FAIL D5: a correction was not recorded as a reversal';
  end if;
  insert into payment_architecture_results values ('D5', 'a correction is a reversal that references the entry it reverses');

  -- =====================================================================
  -- E. The settlement states
  -- =====================================================================

  update public.orders set status = 'paid' where order_id = v_order;

  -- Before delivery, the money is awaiting delivery.
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'awaiting_delivery' then
    raise exception 'FAIL E1: the payable did not start in awaiting_delivery (%)', v_text;
  end if;
  insert into payment_architecture_results values ('E1', 'a store''s money starts in awaiting_delivery');

  -- Delivery is verified: the 48-hour waiting period starts.
  perform public.record_verified_delivery(v_om_a, now());
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'waiting_period' then
    raise exception 'FAIL E2: the payable did not enter the waiting period (%)', v_text;
  end if;
  select status into v_text from public.order_merchants where order_merchant_id = v_om_a;
  if v_text <> 'delivered' then
    raise exception 'FAIL E2: the sub-order was not marked delivered (%)', v_text;
  end if;
  select count(*) into v_count
    from public.merchant_payables p
    join public.order_merchants om on om.order_merchant_id = p.order_merchant_id
   where p.order_merchant_id = v_om_a
     and p.eligible_at = om.payout_eligible_at
     and p.eligible_at between now() + interval '47 hours 55 minutes' and now() + interval '48 hours 5 minutes';
  if v_count <> 1 then
    raise exception 'FAIL E2: the 48-hour waiting period was not applied';
  end if;
  insert into payment_architecture_results values ('E2', 'a backend-verified delivery starts the 48-hour waiting period');

  -- The money is not eligible yet.
  perform public.refresh_payout_eligibility();
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'waiting_period' then
    raise exception 'FAIL E3: the amount became eligible before the 48 hours passed (%)', v_text;
  end if;
  insert into payment_architecture_results values ('E3', 'the amount is not eligible before the 48 hours have passed');

  -- Once the 48 hours have passed, the amount is eligible.
  perform public.record_verified_delivery(v_om_a, now() - interval '49 hours');
  perform public.refresh_payout_eligibility();
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'eligible' then
    raise exception 'FAIL E4: the amount did not become eligible after the waiting period (%)', v_text;
  end if;
  insert into payment_architecture_results values ('E4', 'the amount becomes eligible once the waiting period has passed');

  -- An open dispute holds the amount.
  insert into public.payment_disputes (order_id, order_merchant_id, payment_intent_id,
    merchant_id, provider, reason, amount_kobo, status)
  values (v_order, v_om_a, null, v_merchant_a, 'flutterwave', 'Customer says the item never arrived.', 15300, 'open');
  perform public.refresh_payout_eligibility();
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'on_hold' then
    raise exception 'FAIL E5: an open dispute did not hold the amount (%)', v_text;
  end if;
  select hold_reason into v_text2 from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text2 not like '%dispute%' then
    raise exception 'FAIL E5: the hold reason does not mention the dispute (%)', v_text2;
  end if;
  insert into payment_architecture_results values ('E5', 'an open dispute holds the affected amount');

  -- A resolved dispute releases it again.
  update public.payment_disputes set status = 'won', resolved_at = now()
   where order_id = v_order and order_merchant_id = v_om_a;
  perform public.refresh_payout_eligibility();
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'eligible' then
    raise exception 'FAIL E6: the amount was not released after the dispute was resolved (%)', v_text;
  end if;
  insert into payment_architecture_results values ('E6', 'a resolved dispute releases the amount again');

  -- =====================================================================
  -- F1. No receipt before the payment is verified.
  --
  -- This check lives here, before the refund fixture below creates a
  -- payment intent, because a receipt legitimately opens once a verified
  -- payment exists. Asserting it later would be asserting against the
  -- fixture's own payment rather than against an unpaid order.
  -- =====================================================================
  begin
    perform public.get_public_order_receipt(v_ref, '+2348000000990');
    raise exception 'FAIL F1: a receipt was released before the payment was verified';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%once the payment has been confirmed%' then
      raise exception 'FAIL F1: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('F1', 'no receipt is released before the backend has verified the payment');

  -- A refund request holds the amount.
  --
  -- A refund must point at the payment it is against, so the fixture
  -- creates the payment it is refunding.
  insert into public.payment_intents (order_id, provider, provider_reference, amount_kobo,
    currency, status, reconciliation_status, receipt_number, paid_at)
  values (v_order, 'flutterwave', 'FLW-TEST-R-' || substr(v_order::text, 1, 8), 35500, 'NGN',
    'successful', 'verified', 'PAX-' || v_ref || '-R', now())
  returning payment_intent_id into v_intent_refund;

  insert into public.refunds (order_id, order_merchant_id, payment_intent_id, amount_kobo,
    reason, status, requested_by)
  values (v_order, v_om_a, v_intent_refund, 5000, 'A customer asked for a refund.', 'requested',
    v_customer);
  perform public.refresh_payout_eligibility();
  select status into v_text from public.merchant_payables where order_merchant_id = v_om_a;
  if v_text <> 'on_hold' then
    raise exception 'FAIL E7: a refund request did not hold the amount (%)', v_text;
  end if;
  update public.refunds set status = 'successful' where order_id = v_order and order_merchant_id = v_om_a;
  perform public.refresh_payout_eligibility();
  insert into payment_architecture_results values ('E7', 'a refund request holds the affected amount');

  -- Eligibility is not a transfer. Nothing has moved.
  select count(*) into v_count from public.merchant_payouts
   where merchant_id in (v_merchant_a, v_merchant_b);
  if v_count <> 0 then
    raise exception 'FAIL E8: % payout(s) were created by the settlement functions', v_count;
  end if;
  insert into payment_architecture_results values ('E8', 'becoming eligible never creates a payout and never claims that money moved');

  -- =====================================================================
  -- F. The receipt
  --
  -- F1 (no receipt before the payment is verified) was asserted above,
  -- before the refund fixture created a payment intent.
  -- =====================================================================

  -- A verified payment: the receipt opens with the reference and the phone.
  insert into public.payment_intents (order_id, provider, provider_reference, amount_kobo,
    currency, status, reconciliation_status, receipt_number, paid_at)
  values (v_order, 'flutterwave', 'FLW-TEST-' || substr(v_order::text, 1, 8), 35500, 'NGN',
    'successful', 'verified', 'PAX-' || v_ref, now())
  returning payment_intent_id into v_intent;

  v_json := public.get_public_order_receipt(v_ref, '+2348000000990');
  if (v_json->'payment'->>'status') <> 'successful' then
    raise exception 'FAIL F2: the receipt does not carry the verified payment';
  end if;
  if (v_json->>'total_kobo')::bigint <> 35500 then
    raise exception 'FAIL F2: the receipt total does not match the verified order total';
  end if;
  if jsonb_array_length(v_json->'merchants') <> 2 then
    raise exception 'FAIL F2: the receipt does not group both stores';
  end if;
  if jsonb_array_length(v_json->'items') <> 2 then
    raise exception 'FAIL F2: the receipt does not carry both items';
  end if;
  insert into payment_architecture_results values ('F2', 'the receipt is built from the verified backend records, grouped by store');

  -- A later failed attempt does not change the receipt. The receipt must
  -- carry the payment that actually settled the order, and two receipts of
  -- the same order must be identical.
  insert into public.payment_intents (order_id, provider, provider_reference, amount_kobo,
    currency, status, reconciliation_status)
  values (v_order, 'flutterwave', 'FLW-TEST-FAILED-' || substr(v_order::text, 1, 8), 35500, 'NGN',
    'failed', 'error');

  v_json := public.get_public_order_receipt(v_ref, '+2348000000990');
  if (v_json->'payment'->>'status') <> 'successful' then
    raise exception 'FAIL F5: a later failed attempt replaced the verified payment on the receipt';
  end if;
  if (v_json->'payment'->>'reconciliation_status') <> 'verified' then
    raise exception 'FAIL F5: the receipt carries a payment the backend did not verify';
  end if;
  insert into payment_architecture_results values ('F5', 'a later failed attempt never replaces the verified payment on a receipt');

  -- The wrong phone number does not open it.
  begin
    perform public.get_public_order_receipt(v_ref, '+2348000000000');
    raise exception 'FAIL F3: a receipt opened with the wrong phone number';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%could not find that order%' then
      raise exception 'FAIL F3: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('F3', 'a receipt cannot be opened with the wrong order details');

  -- A customer cannot open somebody else's receipt through the signed-in path.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_b::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.get_order_receipt(v_ref);
    raise exception 'FAIL F4: another customer opened a receipt that was not theirs';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%only open a receipt for your own order%' then
      raise exception 'FAIL F4: unexpected error: %', sqlerrm;
    end if;
  end;
  execute 'reset role';
  insert into payment_architecture_results values ('F4', 'a customer cannot open another customer''s receipt');

  -- =====================================================================
  -- G. Authorisation
  -- =====================================================================

  -- The settlement tools are not available to an anonymous visitor.
  select has_function_privilege('anon', 'public.calculate_marketplace_split(jsonb,text,integer)', 'EXECUTE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can call the split calculator';
  end if;
  select has_function_privilege('anon', 'public.record_marketplace_split(uuid,jsonb)', 'EXECUTE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can record a market split';
  end if;
  select has_function_privilege('anon', 'public.gokeya_build_order_receipt(uuid)', 'EXECUTE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can call the receipt builder';
  end if;
  select has_function_privilege('authenticated', 'public.record_marketplace_split(uuid,jsonb)', 'EXECUTE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: a signed-in customer can record a market split';
  end if;
  select has_table_privilege('anon', 'public.ledger_entries', 'SELECT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can read the financial ledger';
  end if;
  select has_table_privilege('anon', 'public.ledger_entries', 'INSERT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can add to the financial ledger';
  end if;
  select has_table_privilege('anon', 'public.ledger_entries', 'UPDATE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can change the financial ledger';
  end if;
  select has_table_privilege('anon', 'public.ledger_entries', 'DELETE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can delete from the financial ledger';
  end if;
  select has_table_privilege('anon', 'public.merchant_payables', 'SELECT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can read the store payables';
  end if;
  select has_table_privilege('anon', 'public.payment_attempts', 'SELECT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can read the payment attempts';
  end if;
  select has_table_privilege('anon', 'public.order_merchants', 'SELECT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: an anonymous visitor can read the store sub-orders';
  end if;

  -- A signed-in person may READ the financial tables, where the row-level
  -- policies decide which rows they see, but they may never WRITE them.
  -- The Edge Functions write them as the service role.
  select has_table_privilege('authenticated', 'public.ledger_entries', 'INSERT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: a signed-in customer can add to the financial ledger';
  end if;
  select has_table_privilege('authenticated', 'public.ledger_entries', 'UPDATE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: a signed-in customer can change the financial ledger';
  end if;
  select has_table_privilege('authenticated', 'public.ledger_entries', 'DELETE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: a signed-in customer can delete from the financial ledger';
  end if;
  select has_table_privilege('authenticated', 'public.merchant_payables', 'INSERT')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: a signed-in customer can add to the store payables';
  end if;
  select has_table_privilege('authenticated', 'public.commission_records', 'UPDATE')
    into v_flag;
  if v_flag then
    raise exception 'FAIL G1: a signed-in customer can change the commission records';
  end if;
  insert into payment_architecture_results values ('G1', 'the settlement functions and the ledger are closed to customers and visitors');

  -- A customer cannot read another customer's payment attempt.
  insert into public.payment_attempts (order_id, payment_intent_id, provider, idempotency_key,
    attempt_number, amount_kobo, currency, status, provider_reference, created_by)
  values (v_order, v_intent, 'flutterwave', 'pay-test-key-1', 1, 35500, 'NGN',
    'successful', 'FLW-TEST-1', v_customer);

  -- A customer who is not part of the order cannot read its payment attempt.
  --
  -- The second store owner of the SAME order is not used here: that owner
  -- owns a part of this order, so seeing the attempt is correct.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_other::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.payment_attempts;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL G2: another customer read a payment attempt (%)', v_count;
  end if;
  insert into payment_architecture_results values ('G2', 'a customer cannot read another customer''s payment attempt');

  -- The customer who paid can read it.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.payment_attempts;
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL G2: the customer who paid cannot read their own payment attempt (%)', v_count;
  end if;
  insert into payment_architecture_results values ('G3', 'the customer who paid can read their own payment attempt');

  -- A store owner reads their own payables and nobody else's.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_a::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.merchant_payables;
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL G4: a store owner cannot read their own payable (%)', v_count;
  end if;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_b::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.merchant_payables where merchant_id = v_merchant_a;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL G4: a store owner read another store''s payable (%)', v_count;
  end if;
  insert into payment_architecture_results values ('G4', 'a store owner reads their own payables and nobody else''s');

  -- The ledger is readable only by the store that earned it.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.ledger_entries where order_id = v_order;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL G5: a customer read the store ledger (%)', v_count;
  end if;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_a::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a;
  execute 'reset role';
  if v_count = 0 then
    raise exception 'FAIL G5: a store owner cannot read their own ledger';
  end if;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_b::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_a;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL G5: a store owner read another store''s ledger (%)', v_count;
  end if;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner_b::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.ledger_entries
   where order_id = v_order and merchant_id = v_merchant_b;
  execute 'reset role';
  if v_count = 0 then
    raise exception 'FAIL G5: a store owner cannot read their own ledger';
  end if;
  insert into payment_architecture_results values ('G5', 'the ledger is readable only by the store that earned it');

  -- =====================================================================
  -- H. Idempotency
  -- =====================================================================

  -- A second attempt with the same idempotency key is refused.
  begin
    insert into public.payment_attempts (order_id, payment_intent_id, provider, idempotency_key,
      attempt_number, amount_kobo, currency, status, created_by)
    values (v_order, v_intent, 'flutterwave', 'pay-test-key-1', 2, 35500, 'NGN', 'created', v_customer);
    raise exception 'FAIL H1: a duplicate idempotency key was accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%duplicate key%' then
      raise exception 'FAIL H1: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('H1', 'a second payment attempt with the same idempotency key is refused');

  -- A second attempt for the same order with a new key IS allowed: a retry
  -- must be recordable, and the old unique constraint on
  -- payment_intents(order_id) is gone.
  insert into public.payment_attempts (order_id, payment_intent_id, provider, idempotency_key,
    attempt_number, amount_kobo, currency, status, created_by)
  values (v_order, v_intent, 'flutterwave', 'pay-test-key-2', 2, 35500, 'NGN', 'created', v_customer);
  select count(*) into v_count from public.payment_attempts where order_id = v_order;
  if v_count <> 2 then
    raise exception 'FAIL H2: a retry could not be recorded (%)', v_count;
  end if;
  insert into payment_architecture_results values ('H2', 'a retry can be recorded without risking a second charge');

  -- A refund carries its own idempotency key.
  begin
    insert into public.refunds (order_id, order_merchant_id, payment_intent_id, amount_kobo,
      reason, status, idempotency_key, requested_by)
    values (v_order, v_om_a, v_intent, 1000, 'First request.', 'requested', 'pay-refund-key-1',
      v_customer);
    insert into public.refunds (order_id, order_merchant_id, payment_intent_id, amount_kobo,
      reason, status, idempotency_key, requested_by)
    values (v_order, v_om_a, v_intent, 1000, 'The same request again.', 'requested', 'pay-refund-key-1',
      v_customer);
    raise exception 'FAIL H3: a duplicate refund idempotency key was accepted';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%duplicate key%' then
      raise exception 'FAIL H3: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into payment_architecture_results values ('H3', 'a refund request carries its own idempotency key');

  -- =====================================================================
  -- I. The rules are configuration
  -- =====================================================================

  v_json := public.get_financial_rules();
  if (v_json->'commission'->>'commission_bps')::integer <> 500 then
    raise exception 'FAIL I1: the commission rate is not 500 basis points';
  end if;
  if (v_json->'commission'->>'applies_to_delivery')::boolean then
    raise exception 'FAIL I1: the commission is configured to apply to delivery';
  end if;
  if (v_json->'settlement'->>'waiting_period_hours')::integer <> 48 then
    raise exception 'FAIL I1: the waiting period is not 48 hours';
  end if;
  if not (v_json->'settlement'->>'eligibility_is_not_payment')::boolean then
    raise exception 'FAIL I1: the configuration does not say that eligibility is not a payment';
  end if;
  insert into payment_architecture_results values ('I1', 'the commission rate, the delivery rule and the waiting period are configuration, not code');

  -- =====================================================================
  -- Cleanup
  -- =====================================================================
  -- The ledger is cleaned up as the service role, which is the only role
  -- allowed to remove a ledger row.
  --
  -- The reversal row goes first: it points at the sale row it reverses, and
  -- that reference is RESTRICT, so the sale row cannot go while the
  -- reversal still points at it.
  execute 'set local role service_role';
  delete from public.ledger_entries where order_id = v_order and reversal_of is not null;
  delete from public.ledger_entries where order_id = v_order;
  execute 'reset role';

  delete from public.payment_attempts where order_id = v_order;
  delete from public.refunds where order_id = v_order;
  delete from public.payment_disputes where order_id = v_order;
  delete from public.payment_reconciliation_records
   where payment_intent_id in (v_intent, v_intent_refund);
  delete from public.payment_intents where order_id = v_order;
  delete from public.merchant_payables where order_merchant_id in
    (select order_merchant_id from public.order_merchants where order_id = v_order);
  delete from public.commission_records where order_id = v_order;
  delete from public.discount_allocations where order_id = v_order;
  delete from public.order_merchants where order_id = v_order;
  delete from public.order_status_events where order_id = v_order;
  delete from public.orders where order_id = v_order;
  delete from public.order_items where order_id = v_order;
  delete from public.products where product_id in (v_product_a, v_product_b);
  delete from public.merchants where merchant_id in (v_merchant_a, v_merchant_b);
  delete from public.staff_roles where user_id = v_staff;
  delete from auth.users where id in (v_customer, v_other, v_owner_a, v_owner_b, v_staff);

  if exists (select 1 from public.orders where order_id = v_order)
     or exists (select 1 from public.order_merchants where order_id = v_order)
     or exists (select 1 from public.merchant_payables where order_merchant_id in
                  (select order_merchant_id from public.order_merchants where order_id = v_order))
     or exists (select 1 from public.ledger_entries where order_id = v_order)
     or exists (select 1 from public.products where product_id in (v_product_a, v_product_b))
     or exists (select 1 from public.merchants where merchant_id in (v_merchant_a, v_merchant_b))
     or exists (select 1 from auth.users where id in (v_customer, v_other, v_owner_a, v_owner_b, v_staff)) then
    raise exception 'FAIL cleanup: payment fixtures are still present';
  end if;
  insert into payment_architecture_results values ('cleanup', '0 leftover orders / sub-orders / payables / ledger rows / stores / accounts');
end
$$;

select step, detail from payment_architecture_results order by step;
