-- 0056_payment_checkout_atomicity.sql
--
-- This makes the GOKEYA checkout atomic and makes the payment state machine
-- safe to replay. It is applied to the STAGING project by hand.
--
-- What it does
-- ------------
--   1. adds public.payment_checkout_attempts: one row per checkout attempt.
--      The row is the creation-level idempotency anchor, so a customer who
--      taps "Pay" twice, or whose browser retries the request, never ends up
--      with two orders and two charges;
--   2. records the coupon that was applied on the order, so the coupon is
--      redeemed only after the payment has been verified instead of being
--      consumed by an abandoned checkout;
--   3. replaces "check and mark" webhook idempotency with claim / complete /
--      release, so an event is only marked as processed AFTER the processing
--      succeeded. A crash in the middle of a webhook no longer swallows the
--      event for good;
--   4. adds public.apply_verified_payment(): the payment intent and the
--      order move together in ONE transaction. Before this, a failure
--      between the two writes left an intent saying "successful" while the
--      order still said "pending_payment";
--   5. adds public.create_marketplace_checkout(): the order, its lines, the
--      per-store split, the commission, the payables, the ledger, the
--      payment intent and the payment attempt are created in ONE
--      transaction. A checkout can no longer leave half a split behind;
--   6. adds public.discard_unpaid_checkout(): the clean removal of an order
--      that never reached a successful payment, including the ledger rows
--      that the append-only guard would otherwise keep;
--   7. adds the coupon and referral discount rules that were missing:
--      a coupon is scoped to the store that issued it, a "joint" coupon must
--      state its split explicitly, and a GOKEYA-funded discount never
--      reduces a store's proceeds.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not enable a payment provider. Every provider stays disabled
--     until the owner approves it.
--   * It does not change the commission rate, the 48-hour waiting period or
--     any other financial setting.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/migrations/0056_payment_checkout_atomicity.sql
--   commit;

-- ===========================================================================
-- 1. The checkout attempt
-- ===========================================================================

create table if not exists public.payment_checkout_attempts (
  checkout_attempt_id text primary key,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null references public.payment_providers(provider) on delete restrict,
  status text not null default 'in_progress',
  order_id uuid references public.orders(order_id) on delete set null,
  public_reference text,
  payment_link text,
  attempt_number integer not null default 1,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_checkout_attempts_status_check
    check (status in ('in_progress', 'completed', 'failed'))
);

comment on table public.payment_checkout_attempts is
  'One row per checkout attempt. The primary key is the idempotency anchor: a repeated request with the same checkout_attempt_id returns the first result instead of creating a second order.';

create index if not exists payment_checkout_attempts_customer_idx
  on public.payment_checkout_attempts(customer_user_id, created_at desc);
create index if not exists payment_checkout_attempts_order_idx
  on public.payment_checkout_attempts(order_id);

alter table public.payment_checkout_attempts enable row level security;

create policy "customers read their own checkout attempts"
  on public.payment_checkout_attempts for select to authenticated
  using (customer_user_id = auth.uid());

create policy "service_role manages checkout attempts"
  on public.payment_checkout_attempts for all to service_role
  using (true) with check (true);

-- ===========================================================================
-- 2. The coupon that was applied
-- ===========================================================================

alter table public.orders
  add column if not exists applied_coupon_id uuid
    references public.merchant_coupons(coupon_id) on delete set null,
  add column if not exists applied_coupon_discount_kobo bigint not null default 0;

comment on column public.orders.applied_coupon_id is
  'The coupon this order used. The redemption is recorded only after the payment has been verified, so an abandoned checkout does not consume the coupon.';

-- ===========================================================================
-- 3. Webhook idempotency: claim, complete, release
-- ===========================================================================

alter table public.processed_webhook_events
  add column if not exists processing_state text not null default 'processed',
  add column if not exists claimed_at timestamptz;

comment on column public.processed_webhook_events.processing_state is
  'in_progress means the event has been claimed but its processing has not finished. It is only marked processed once the processing succeeded.';

create or replace function public.claim_webhook_event(
  p_provider text,
  p_provider_event_id text,
  p_provider_transaction_id bigint,
  p_event_type text,
  p_payload_hash text,
  p_payload jsonb default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state text;
begin
  if p_provider is null or length(trim(p_provider)) = 0
     or p_provider_event_id is null or length(trim(p_provider_event_id)) = 0 then
    raise exception 'A provider and an event id are required.';
  end if;

  insert into public.processed_webhook_events (
    provider, provider_event_id, provider_transaction_id, event_type,
    payload_hash, payload, processing_state, claimed_at, signature_verified
  ) values (
    p_provider, p_provider_event_id, p_provider_transaction_id, p_event_type,
    p_payload_hash, p_payload, 'in_progress', now(), true
  ) on conflict (provider, provider_event_id) do nothing;

  if found then
    return 'claimed';
  end if;

  select processing_state into v_state
    from public.processed_webhook_events
   where provider = p_provider and provider_event_id = p_provider_event_id
   for update;

  if v_state = 'processed' then
    return 'processed';
  end if;

  if v_state = 'in_progress' then
    -- A claim that has been open for more than five minutes is treated as
    -- abandoned (the worker died) and may be taken over.
    update public.processed_webhook_events
       set claimed_at = now()
     where provider = p_provider and provider_event_id = p_provider_event_id
       and processing_state = 'in_progress'
       and claimed_at < now() - interval '5 minutes';
    if found then
      return 'claimed';
    end if;
    return 'in_progress';
  end if;

  return 'ignored';
end;
$$;

revoke all on function public.claim_webhook_event(text, text, bigint, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.claim_webhook_event(text, text, bigint, text, text, jsonb)
  to service_role;
create or replace function public.complete_webhook_event(
  p_provider text,
  p_provider_event_id text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.processed_webhook_events
     set processing_state = 'processed',
         processed_at = now()
   where provider = p_provider
     and provider_event_id = p_provider_event_id
     and processing_state = 'in_progress';
  return found;
end;
$$;

revoke all on function public.complete_webhook_event(text, text)
  from public, anon, authenticated;
grant execute on function public.complete_webhook_event(text, text) to service_role;

create or replace function public.release_webhook_event(
  p_provider text,
  p_provider_event_id text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- The event is removed so the provider can deliver it again. Only an
  -- unfinished claim is removed: a finished event stays on the ledger.
  delete from public.processed_webhook_events
   where provider = p_provider
     and provider_event_id = p_provider_event_id
     and processing_state = 'in_progress';
  return found;
end;
$$;

revoke all on function public.release_webhook_event(text, text)
  from public, anon, authenticated;
grant execute on function public.release_webhook_event(text, text)
  to service_role;

-- ===========================================================================
-- 4. The payment intent and the order move together
-- ===========================================================================

create or replace function public.apply_verified_payment(
  p_payment_intent_id uuid,
  p_status text,
  p_provider_reference text default null,
  p_provider_transaction_id bigint default null,
  p_amount_kobo bigint default null,
  p_currency text default null,
  p_provider_fee_kobo bigint default null,
  p_reconciliation_status text default 'verified',
  p_provider_payload jsonb default null,
  p_paid_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_intent public.payment_intents%rowtype;
  v_order public.orders%rowtype;
  v_next_order_status text;
  v_previous_status text;
  v_applied boolean := false;
  v_reason text;
begin
  if p_status not in ('successful', 'failed', 'pending') then
    raise exception 'The payment status is not valid.';
  end if;

  select * into v_intent
    from public.payment_intents
   where payment_intent_id = p_payment_intent_id
   for update;
  if not found then
    raise exception 'The payment intent could not be found.';
  end if;

  select * into v_order
    from public.orders
   where order_id = v_intent.order_id
   for update;
  if not found then
    raise exception 'The order could not be found.';
  end if;

  -- A settled payment is never downgraded by a late or forged event.
  if v_intent.status in ('successful', 'refunded') and p_status <> 'successful' then
    return jsonb_build_object(
      'applied', false,
      'reason', 'The payment was already settled.',
      'payment_status', v_intent.status,
      'order_status', v_order.status);
  end if;

  -- The provider must agree with what GOKEYA recorded. A disagreement is
  -- recorded, never silently corrected.
  if p_amount_kobo is not null and p_amount_kobo <> v_intent.amount_kobo then
    update public.payment_intents
       set reconciliation_status = 'mismatch',
           last_reconciled_at = now(),
           provider_payload = coalesce(p_provider_payload, provider_payload),
           updated_at = now()
     where payment_intent_id = v_intent.payment_intent_id;

    return jsonb_build_object(
      'applied', false,
      'reason', 'The provider amount does not match the recorded amount.',
      'reconciliation_status', 'mismatch',
      'payment_status', v_intent.status,
      'order_status', v_order.status);
  end if;

  if p_currency is not null and p_currency <> v_intent.currency then
    update public.payment_intents
       set reconciliation_status = 'mismatch',
           last_reconciled_at = now(),
           provider_payload = coalesce(p_provider_payload, provider_payload),
           updated_at = now()
     where payment_intent_id = v_intent.payment_intent_id;

    return jsonb_build_object(
      'applied', false,
      'reason', 'The provider currency does not match the recorded currency.',
      'reconciliation_status', 'mismatch',
      'payment_status', v_intent.status,
      'order_status', v_order.status);
  end if;

  update public.payment_intents
     set status = p_status,
         provider_reference = coalesce(p_provider_reference, provider_reference),
         provider_transaction_id = coalesce(p_provider_transaction_id, provider_transaction_id),
         provider_fee_kobo = coalesce(p_provider_fee_kobo, provider_fee_kobo),
         reconciliation_status = p_reconciliation_status,
         last_reconciled_at = now(),
         provider_payload = coalesce(p_provider_payload, provider_payload),
         paid_at = case when p_status = 'successful'
                        then coalesce(p_paid_at, paid_at, now())
                        else paid_at end,
         updated_at = now()
   where payment_intent_id = v_intent.payment_intent_id;

  v_applied := true;

  -- The order only moves to a payment status when it is still waiting for
  -- the payment. An order that the store has already accepted, prepared,
  -- dispatched or delivered is never dragged backwards.
  v_next_order_status := v_order.status;
  if p_status = 'successful' and v_order.status in ('pending_payment', 'payment_failed') then
    v_next_order_status := 'paid';
  elsif p_status = 'failed' and v_order.status = 'pending_payment' then
    v_next_order_status := 'payment_failed';
  elsif p_status = 'pending' and v_order.status = 'payment_failed' then
    v_next_order_status := 'pending_payment';
  end if;

  if v_next_order_status <> v_order.status then
    v_previous_status := v_order.status;
    update public.orders
       set status = v_next_order_status, updated_at = now()
     where order_id = v_order.order_id;

    insert into public.order_status_events (
      order_id, previous_status, next_status, reason
    ) values (
      v_order.order_id, v_previous_status, v_next_order_status,
      case when p_status = 'successful'
           then 'The payment was independently verified with the provider.'
           when p_status = 'failed'
             then 'The provider reported that the payment failed.'
             else 'The provider reported that the payment is still pending.' end
    );
  end if;

  return jsonb_build_object(
    'applied', v_applied,
    'payment_status', p_status,
    'order_status', v_next_order_status,
    'previous_order_status', v_order.status);
end;
$$;

revoke all on function public.apply_verified_payment(
  uuid, text, text, bigint, bigint, text, bigint, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_verified_payment(
  uuid, text, text, bigint, bigint, text, bigint, text, jsonb, timestamptz)
  to service_role;

-- ===========================================================================
-- 5. One transaction creates the whole checkout
-- ===========================================================================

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

create or replace function public.discard_unpaid_checkout(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  select status into v_status
    from public.orders
   where order_id = p_order_id
   for update;
  if not found then
    return false;
  end if;

  -- An order that reached a successful payment is never removed.
  if v_status <> 'pending_payment' and v_status <> 'payment_failed' then
    raise exception 'This order has already been paid and cannot be discarded.';
  end if;

  -- The ledger rows are removed while the order is still unpaid. The
  -- append-only guard allows exactly this and refuses everything else.
  delete from public.ledger_entries where order_id = p_order_id;

  update public.payment_checkout_attempts
     set order_id = null, updated_at = now()
   where order_id = p_order_id;

  delete from public.orders where order_id = p_order_id;
  return true;
end;
$$;

revoke all on function public.discard_unpaid_checkout(uuid)
  from public, anon, authenticated;
grant execute on function public.discard_unpaid_checkout(uuid) to service_role;

-- ===========================================================================
-- 7. Claiming, completing and failing a checkout attempt
-- ===========================================================================

create or replace function public.claim_checkout_attempt(
  p_checkout_attempt_id text,
  p_customer_user_id uuid,
  p_provider text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.payment_checkout_attempts%rowtype;
begin
  if p_checkout_attempt_id is null or length(trim(p_checkout_attempt_id)) < 8
     or length(trim(p_checkout_attempt_id)) > 200 then
    raise exception 'The checkout attempt id is not valid.';
  end if;

  insert into public.payment_checkout_attempts (
    checkout_attempt_id, customer_user_id, provider, status, attempt_number
  ) values (
    trim(p_checkout_attempt_id), p_customer_user_id, p_provider, 'in_progress', 1
  ) on conflict (checkout_attempt_id) do nothing;

  if found then
    return jsonb_build_object('state', 'claimed', 'attempt_number', 1);
  end if;

  select * into v_attempt
    from public.payment_checkout_attempts
   where checkout_attempt_id = trim(p_checkout_attempt_id)
   for update;

  if not found then
    raise exception 'This checkout attempt was not started.';
  end if;

  if v_attempt.customer_user_id <> p_customer_user_id then
    raise exception 'This checkout attempt belongs to another account.';
  end if;

  if v_attempt.status = 'completed' then
    return jsonb_build_object(
      'state', 'replay',
      'order_id', v_attempt.order_id,
      'public_reference', v_attempt.public_reference,
      'payment_link', v_attempt.payment_link,
      'attempt_number', v_attempt.attempt_number);
  end if;

  if v_attempt.status = 'in_progress' then
    return jsonb_build_object(
      'state', 'in_progress',
      'order_id', v_attempt.order_id,
      'public_reference', v_attempt.public_reference,
      'attempt_number', v_attempt.attempt_number);
  end if;

  -- A failed attempt may be tried again. The attempt number goes up so the
  -- new payment attempt has its own idempotency key.
  update public.payment_checkout_attempts
     set status = 'in_progress',
         attempt_number = v_attempt.attempt_number + 1,
         failure_reason = null,
         order_id = null,
         public_reference = null,
         payment_link = null,
         updated_at = now()
   where checkout_attempt_id = trim(p_checkout_attempt_id);

  return jsonb_build_object(
    'state', 'claimed',
    'attempt_number', v_attempt.attempt_number + 1);
end;
$$;

revoke all on function public.claim_checkout_attempt(text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.claim_checkout_attempt(text, uuid, text)
  to service_role;

create or replace function public.complete_checkout_attempt(
  p_checkout_attempt_id text,
  p_order_id uuid,
  p_public_reference text,
  p_payment_link text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.payment_checkout_attempts
     set status = 'completed',
         order_id = p_order_id,
         public_reference = p_public_reference,
         payment_link = p_payment_link,
         updated_at = now()
   where checkout_attempt_id = p_checkout_attempt_id
     and status = 'in_progress';
  return found;
end;
$$;

revoke all on function public.complete_checkout_attempt(text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.complete_checkout_attempt(text, uuid, text, text)
  to service_role;

create or replace function public.fail_checkout_attempt(
  p_checkout_attempt_id text,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.payment_checkout_attempts
     set status = 'failed',
         failure_reason = left(coalesce(p_reason, 'The payment could not be started.'), 500),
         updated_at = now()
   where checkout_attempt_id = p_checkout_attempt_id
     and status = 'in_progress';
  return found;
end;
$$;

revoke all on function public.fail_checkout_attempt(text, text)
  from public, anon, authenticated;
grant execute on function public.fail_checkout_attempt(text, text)
  to service_role;

-- ===========================================================================
-- 8. Privileges
-- ===========================================================================

-- The catalogue tables stay readable by an anonymous visitor so the
-- storefront can show which payment methods exist. Every money table stays
-- closed to an anonymous visitor.
revoke all on public.payment_checkout_attempts from anon;
grant select on public.payment_checkout_attempts to authenticated;
grant all on public.payment_checkout_attempts to service_role;

grant all on public.processed_webhook_events to service_role;
