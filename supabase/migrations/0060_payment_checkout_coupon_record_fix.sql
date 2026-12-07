-- 0060_payment_checkout_coupon_record_fix.sql
--
-- A correctness fix to public.create_marketplace_checkout().
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0060_payment_checkout_coupon_record_fix.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0056 created public.create_marketplace_checkout(). At the end
-- of the function it recorded the coupon that had been applied:
--
--   applied_coupon_id = case when v_coupon_discount > 0
--                         then v_coupon.coupon_id else null end
--
-- "v_coupon" is a PL/pgSQL RECORD. When a checkout has NO voucher code the
-- SELECT INTO never runs, so the record is never assigned, and PostgreSQL
-- raises:
--
--   55000: record "v_coupon" is not assigned yet
--
-- The CASE expression does not save it: PL/pgSQL substitutes the record
-- field as a parameter and the record has no known tuple structure until it
-- has been assigned once.
--
-- In other words EVERY checkout without a voucher code failed, after the
-- order, the lines, the split, the commission, the payables and the ledger
-- rows had already been written. The whole transaction rolled back, so no
-- money was left behind, but no customer could check out without a code.
-- The regression suite for 0056 found this.
--
-- The fix
-- --------
-- The coupon id and the coupon code are copied into plain scalar
-- variables (v_coupon_id, v_coupon_code) at the moment the coupon is read.
-- The function then only ever refers to those scalars, so a checkout
-- without a voucher is a normal checkout.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not change the commission rate, the 48-hour waiting period or
--     any other financial setting.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/migrations/0060_payment_checkout_coupon_record_fix.sql
--   commit;

create or replace function public.create_marketplace_checkout(
  p_checkout_attempt_id text,
  p_customer_user_id uuid,
  p_provider text,
  p_fulfilment_method text,
  p_customer_full_name text,
  p_customer_phone text,
  p_customer_email text,
  p_items jsonb,
  p_coupon_code text default null,
  p_referral_code text default null,
  p_house_address text default null,
  p_state text default null,
  p_lga text default null,
  p_landmark text default null,
  p_delivery_note text default null,
  p_country_code text default 'NG',
  p_currency text default 'NGN'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.payment_checkout_attempts%rowtype;
  v_method text := lower(coalesce(p_fulfilment_method, 'delivery'));
  v_item jsonb;
  v_product record;
  v_merchant record;
  v_primary_merchant uuid;
  v_public_reference text;
  v_order_id uuid;
  v_subtotal bigint := 0;
  v_coupon record;
  v_coupon_id uuid;
  v_coupon_code text;
  v_coupon_discount bigint := 0;
  v_coupon_funding text;
  v_coupon_merchant_bps integer;
  v_coupon_merchant_funded bigint := 0;
  v_coupon_platform_funded bigint := 0;
  v_coupon_store uuid;
  v_referral_result jsonb;
  v_referral_discount bigint := 0;
  v_referral_store uuid;
  v_referral_store_subtotal bigint := 0;
  v_allocations jsonb := '[]'::jsonb;
  v_split jsonb;
  v_intent_id uuid;
  v_payment_attempt_id uuid;
  v_warnings jsonb := '[]'::jsonb;
  v_basket jsonb := '[]'::jsonb;
  v_line jsonb;
  v_store_subtotal jsonb;
  v_store_discount bigint;
begin
  if v_method not in ('delivery', 'pickup') then
    raise exception 'The fulfilment method is not valid.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Your basket is empty.';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Your basket has too many items.';
  end if;

  -- The attempt must already have been claimed by the caller.
  select * into v_attempt
    from public.payment_checkout_attempts
   where checkout_attempt_id = p_checkout_attempt_id
   for update;
  if not found then
    raise exception 'This checkout attempt was not started.';
  end if;
  if v_attempt.customer_user_id <> p_customer_user_id then
    raise exception 'This checkout attempt belongs to another account.';
  end if;
  if v_attempt.status <> 'in_progress' then
    raise exception 'This checkout attempt is no longer open.';
  end if;

  -- ---------------------------------------------------------------------
  -- 5a. Read the basket from the catalogue. The browser never supplies a
  --      price: the price comes from the product record.
  -- ---------------------------------------------------------------------
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'quantity', '') !~ '^[0-9]+$'
       or (v_item->>'quantity')::integer < 1
       or (v_item->>'quantity')::integer > 20 then
      raise exception 'One of the items in your basket has an invalid quantity.';
    end if;

    select p.product_id, p.merchant_id, p.name, p.category_id, p.price_kobo,
           p.sale_price_kobo, p.stock_status, p.is_active, p.approval_status,
           p.image_url
      into v_product
      from public.products p
     where p.product_id = (v_item->>'product_id')::uuid;

    if not found or not v_product.is_active
       or v_product.approval_status <> 'approved' then
      raise exception 'One of the products in your basket is no longer available.';
    end if;

    if v_product.stock_status = 'out_of_stock' then
      raise exception 'A product in your basket is no longer available.';
    end if;

    select m.merchant_id, m.display_name, m.business_name, m.verification_status,
           m.delivery_enabled, m.pickup_enabled, m.default_delivery_fee_kobo
      into v_merchant
      from public.merchants m
     where m.merchant_id = v_product.merchant_id;

    if not found or v_merchant.verification_status <> 'approved' then
      raise exception 'One of the stores in your basket is not currently accepting orders.';
    end if;

    if v_method = 'delivery' and not v_merchant.delivery_enabled then
      raise exception 'One of the stores in your basket does not offer delivery.';
    end if;
    if v_method = 'pickup' and not v_merchant.pickup_enabled then
      raise exception 'One of the stores in your basket does not offer pickup.';
    end if;

    if v_primary_merchant is null then
      v_primary_merchant := v_product.merchant_id;
    end if;

    v_subtotal := v_subtotal
      + coalesce(v_product.sale_price_kobo, v_product.price_kobo)
        * (v_item->>'quantity')::integer;

    v_line := jsonb_build_object(
      'product_id', v_product.product_id,
      'merchant_id', v_product.merchant_id,
      'product_name', v_product.name,
      'category_id', v_product.category_id,
      'image_url', v_product.image_url,
      'variant_name', null,
      'original_unit_price_kobo', v_product.price_kobo,
      'unit_price_kobo', coalesce(v_product.sale_price_kobo, v_product.price_kobo),
      'quantity', (v_item->>'quantity')::integer,
      'line_total_kobo', coalesce(v_product.sale_price_kobo, v_product.price_kobo)
        * (v_item->>'quantity')::integer,
      'discount_kobo', 0,
      'merchant_funded_kobo', 0,
      'platform_funded_kobo', 0
    );
    v_basket := v_basket || jsonb_build_array(v_line);
  end loop;

  if v_subtotal <= 0 then
    raise exception 'Your basket total is invalid.';
  end if;

  -- ---------------------------------------------------------------------
  -- 5b. Create the order. The totals are finalised by the split below.
  -- ---------------------------------------------------------------------
  v_public_reference := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 18));

  insert into public.orders (
    public_reference, merchant_id, customer_user_id, customer_full_name,
    customer_phone, customer_email, fulfilment_method, house_address, state,
    lga, landmark, delivery_note, subtotal_kobo, coupon_discount_kobo,
    referral_discount_kobo, paxi_fee_kobo, delivery_fee_kobo, total_kobo,
    currency, status, created_at, updated_at
  ) values (
    v_public_reference, v_primary_merchant, p_customer_user_id,
    trim(p_customer_full_name), trim(p_customer_phone), trim(p_customer_email),
    v_method,
    case when v_method = 'delivery' then nullif(trim(coalesce(p_house_address, '')), '') else null end,
    case when v_method = 'delivery' then nullif(trim(coalesce(p_state, '')), '') else null end,
    case when v_method = 'delivery' then nullif(trim(coalesce(p_lga, '')), '') else null end,
    nullif(trim(coalesce(p_landmark, '')), ''),
    nullif(trim(coalesce(p_delivery_note, '')), ''),
    v_subtotal, 0, 0, 0, 0, 0,
    p_currency, 'pending_payment', now(), now()
  ) returning order_id into v_order_id;

  insert into public.order_items (
    order_id, product_id, product_name, variant_name, image_url,
    unit_price_kobo, original_unit_price_kobo, quantity, line_total_kobo,
    discount_kobo, merchant_funded_kobo, platform_funded_kobo
  )
  select v_order_id,
         (line->>'product_id')::uuid,
         line->>'product_name',
         line->>'variant_name',
         line->>'image_url',
         (line->>'unit_price_kobo')::bigint,
         (line->>'original_unit_price_kobo')::bigint,
         (line->>'quantity')::integer,
         (line->>'line_total_kobo')::bigint,
         0, 0, 0
    from jsonb_array_elements(v_basket) as line;

  -- ---------------------------------------------------------------------
  -- 5c. The coupon. It belongs to one store, so it is scoped to that
  --      store's own subtotal. A coupon can never discount the whole
  --      basket of a multi-store checkout.
  -- ---------------------------------------------------------------------
  if nullif(trim(coalesce(p_coupon_code, '')), '') is not null then
    select * into v_coupon
      from public.merchant_coupons
     where code = upper(trim(p_coupon_code))
       and is_active = true
       and (expires_at is null or expires_at > now())
       and starts_at <= now()
     order by merchant_id
     limit 1;

    if not found then
      raise exception 'That voucher code is not valid.';
    end if;

    -- The store that issued the coupon must be part of this basket.
    select coalesce(sum((line->>'line_total_kobo')::bigint), 0)
      into v_referral_store_subtotal
      from jsonb_array_elements(v_basket) as line
     where (line->>'merchant_id')::uuid = v_coupon.merchant_id;

    if v_referral_store_subtotal <= 0 then
      raise exception 'That voucher code does not apply to the items in your basket.';
    end if;

    select (validated.value->>'discount_applied_kobo')::bigint
      into v_coupon_discount
      from public.validate_coupon(
        v_coupon.code,
        v_coupon.merchant_id,
        v_referral_store_subtotal,
        array(select (line->>'product_id')::uuid from jsonb_array_elements(v_basket) as line
               where (line->>'merchant_id')::uuid = v_coupon.merchant_id),
        array(select (line->>'category_id')::uuid from jsonb_array_elements(v_basket) as line
               where (line->>'merchant_id')::uuid = v_coupon.merchant_id
                 and nullif(line->>'category_id', '') is not null),
        p_customer_user_id,
        trim(p_customer_email),
        trim(p_customer_phone)
      ) as validated(value)
     where (validated.value->>'valid')::boolean;

    if not found then
      raise exception 'That voucher code could not be applied to your basket.';
    end if;

    if v_coupon_discount is null or v_coupon_discount <= 0 then
      raise exception 'That voucher code could not be applied to your basket.';
    end if;

    -- Who pays for the discount is explicit. A "joint" discount must state
    -- its split; it is never guessed.
    v_coupon_funding := lower(coalesce(nullif(trim(v_coupon.funding_source), ''), 'merchant'));
    v_coupon_store := v_coupon.merchant_id;
    v_coupon_id := v_coupon.coupon_id;
    v_coupon_code := v_coupon.code;

    if v_coupon_funding = 'merchant' then
      v_coupon_merchant_funded := v_coupon_discount;
      v_coupon_platform_funded := 0;
    elsif v_coupon_funding = 'platform' then
      v_coupon_merchant_funded := 0;
      v_coupon_platform_funded := v_coupon_discount;
    elsif v_coupon_funding = 'joint' then
      v_coupon_merchant_bps := v_coupon.joint_merchant_bps;
      if v_coupon_merchant_bps is null then
        raise exception 'That voucher does not say how the discount is shared, so it cannot be used.';
      end if;
      v_coupon_merchant_funded :=
        round(v_coupon_discount::numeric * v_coupon_merchant_bps::numeric / 10000)::bigint;
      v_coupon_platform_funded := v_coupon_discount - v_coupon_merchant_funded;
    else
      raise exception 'That voucher has an unknown funding source, so it cannot be used.';
    end if;

    v_allocations := v_allocations || jsonb_build_array(jsonb_build_object(
      'merchant_id', v_coupon_store,
      'source', 'coupon',
      'code', v_coupon.code,
      'funding', v_coupon_funding,
      'total_kobo', v_coupon_discount,
      'merchant_funded_kobo', v_coupon_merchant_funded,
      'platform_funded_kobo', v_coupon_platform_funded
    ));
  end if;

  -- ---------------------------------------------------------------------
  -- 5d. The referral. It is funded by GOKEYA, so it never reduces a
  --      store's proceeds.
  -- ---------------------------------------------------------------------
  if nullif(trim(coalesce(p_referral_code, '')), '') is not null
     and p_customer_user_id is not null then
    v_referral_result := public.create_referral_attribution(
      trim(p_referral_code),
      v_order_id,
      p_customer_user_id,
      trim(p_customer_email),
      trim(p_customer_phone),
      v_subtotal
    )::jsonb;

    if coalesce((v_referral_result->>'success')::boolean, false) then
      v_referral_discount := coalesce((v_referral_result->>'customer_discount_kobo')::bigint, 0);
      select c.merchant_id into v_referral_store
        from public.referral_codes rc
        join public.merchant_referral_campaigns c on c.campaign_id = rc.campaign_id
       where rc.code = upper(trim(p_referral_code))
       limit 1;

      select coalesce(sum((line->>'line_total_kobo')::bigint), 0)
        into v_referral_store_subtotal
        from jsonb_array_elements(v_basket) as line
       where (line->>'merchant_id')::uuid = v_referral_store;

      if v_referral_store is null or v_referral_store_subtotal <= 0 then
        -- The referral belongs to a store that is not in this basket, so
        -- the discount cannot be given.
        v_referral_discount := 0;
        v_warnings := v_warnings || jsonb_build_array(
          'This referral code does not apply to the stores in your basket, so it was not applied.');
      elsif v_referral_discount > v_referral_store_subtotal then
        v_referral_discount := v_referral_store_subtotal;
      end if;

      if v_referral_discount > 0 then
        v_allocations := v_allocations || jsonb_build_array(jsonb_build_object(
          'merchant_id', v_referral_store,
          'source', 'referral',
          'code', upper(trim(p_referral_code)),
          'funding', 'platform',
          'total_kobo', v_referral_discount,
          'merchant_funded_kobo', 0,
          'platform_funded_kobo', v_referral_discount
        ));
      end if;
    else
      v_warnings := v_warnings || jsonb_build_array(
        coalesce(v_referral_result->>'error', 'This referral code could not be applied.'));
    end if;
  end if;

  -- ---------------------------------------------------------------------
  -- 5e. Spread each store's discount over that store's own lines. The
  --      lines are filled in order and the store totals are exact.
  -- ---------------------------------------------------------------------
  if jsonb_array_length(v_allocations) > 0 then
    with line_caps as (
      select oi.order_item_id,
             p.merchant_id,
             oi.line_total_kobo,
             sum(oi.line_total_kobo) over (
               partition by p.merchant_id order by oi.product_id
             ) as capacity_cumulative
        from public.order_items oi
        join public.products p on p.product_id = oi.product_id
       where oi.order_id = v_order_id
    ),
    store_allocations as (
      select allocation.merchant_id,
             sum(allocation.total_kobo)::bigint as store_discount,
             sum(allocation.merchant_funded_kobo)::bigint as store_merchant_funded
        from jsonb_to_recordset(v_allocations) as allocation(
          merchant_id uuid, total_kobo bigint,
          merchant_funded_kobo bigint, platform_funded_kobo bigint)
       group by allocation.merchant_id
    ),
    distributed as (
      select lc.order_item_id,
             lc.merchant_id,
             greatest(0::bigint,
               least(lc.capacity_cumulative, sa.store_discount)
               - least(lc.capacity_cumulative - lc.line_total_kobo, sa.store_discount)
             ) as discount_kobo,
             sa.store_discount,
             sa.store_merchant_funded
        from line_caps lc
        join store_allocations sa on sa.merchant_id = lc.merchant_id
    ),
    with_cumulative as (
      select d.*,
             sum(d.discount_kobo) over (
               partition by d.merchant_id order by d.order_item_id
             ) as discount_cumulative
        from distributed d
    ),
    merchant_cumulative as (
      select w.*,
             case when w.store_discount > 0
                  then round(w.store_merchant_funded::numeric
                             * w.discount_cumulative::numeric
                             / w.store_discount::numeric)::bigint
                  else 0::bigint end as merchant_funded_cumulative
        from with_cumulative w
    ),
    final_lines as (
      select m.order_item_id,
             m.discount_kobo,
             (m.merchant_funded_cumulative - coalesce(
                lag(m.merchant_funded_cumulative) over (
                  partition by m.merchant_id order by m.order_item_id
                ), 0::bigint))::bigint as merchant_funded_kobo
        from merchant_cumulative m
    )
    update public.order_items oi
       set discount_kobo = f.discount_kobo,
           merchant_funded_kobo = f.merchant_funded_kobo,
           platform_funded_kobo = f.discount_kobo - f.merchant_funded_kobo
      from final_lines f
     where oi.order_item_id = f.order_item_id;
  end if;

  -- ---------------------------------------------------------------------
  -- 5f. The split: one sub-order, one commission record, one payable and
  --      the ledger rows per store. The database does the arithmetic.
  -- ---------------------------------------------------------------------
  v_split := public.record_marketplace_split(v_order_id, v_allocations);

  update public.orders
     set coupon_discount_kobo = v_coupon_discount,
         referral_discount_kobo = v_referral_discount,
         applied_coupon_id = case when v_coupon_discount > 0 then v_coupon_id else null end,
         applied_coupon_discount_kobo = v_coupon_discount,
         updated_at = now()
   where order_id = v_order_id;

  -- ---------------------------------------------------------------------
  -- 5g. The payment intent and the payment attempt.
  -- ---------------------------------------------------------------------
  insert into public.payment_intents (
    order_id, provider, provider_reference, amount_kobo, currency, status,
    reconciliation_status, country_code, customer_country, provider_currency,
    attempt_count, created_at, updated_at
  ) values (
    v_order_id, p_provider, null,
    (v_split->'totals'->>'total_kobo')::bigint, p_currency, 'created',
    'unverified', upper(coalesce(p_country_code, 'NG')),
    upper(coalesce(p_country_code, 'NG')), p_currency,
    1, now(), now()
  ) returning payment_intent_id into v_intent_id;

  insert into public.payment_attempts (
    order_id, payment_intent_id, provider, idempotency_key, attempt_number,
    amount_kobo, currency, status, created_by, created_at, updated_at
  ) values (
    v_order_id, v_intent_id, p_provider,
    p_checkout_attempt_id || ':' || v_attempt.attempt_number::text,
    v_attempt.attempt_number,
    (v_split->'totals'->>'total_kobo')::bigint, p_currency, 'created',
    p_customer_user_id, now(), now()
  ) returning attempt_id into v_payment_attempt_id;

  update public.payment_checkout_attempts
     set order_id = v_order_id,
         public_reference = v_public_reference,
         updated_at = now()
   where checkout_attempt_id = p_checkout_attempt_id;

  insert into public.order_status_events (
    order_id, previous_status, next_status, reason
  ) values (
    v_order_id, 'pending_payment', 'pending_payment',
    'Order created; awaiting payment.'
  );

  return jsonb_build_object(
    'order_id', v_order_id,
    'public_reference', v_public_reference,
    'payment_intent_id', v_intent_id,
    'payment_attempt_id', v_payment_attempt_id,
    'idempotency_key', p_checkout_attempt_id || ':' || v_attempt.attempt_number::text,
    'attempt_number', v_attempt.attempt_number,
    'currency', p_currency,
    'country_code', upper(coalesce(p_country_code, 'NG')),
    'split', v_split,
    'coupon_code', case when v_coupon_discount > 0 then v_coupon_code else null end,
    'coupon_discount_kobo', v_coupon_discount,
    'referral_discount_kobo', v_referral_discount,
    'warnings', v_warnings
  );
end;
$$;

revoke all on function public.create_marketplace_checkout(
  text, uuid, text, text, text, text, text, jsonb, text, text,
  text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_marketplace_checkout(
  text, uuid, text, text, text, text, text, jsonb, text, text,
  text, text, text, text, text, text, text)
  to service_role;

-- ===========================================================================
-- 6. Removing a checkout that never reached a payment
-- ===========================================================================

