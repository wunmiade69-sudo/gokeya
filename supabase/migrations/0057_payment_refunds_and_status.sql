-- 0057_payment_refunds_and_status.sql
--
-- This completes the payment state machine on the STAGING project.
--
-- What it does
-- ------------
--   1. re-creates public.apply_verified_payment() so that the coupon is
--      redeemed in the SAME transaction that marks the payment successful.
--      Before this, the coupon was redeemed when the checkout was created,
--      so an abandoned checkout consumed the customer's voucher;
--   2. adds public.customer_can_pay(): the checkout refuses an account that
--      is suspended, closed or banned;
--   3. adds item-level refunds: public.refunds gains a refund_type and
--      public.refund_items says which items a refund covers, so the stock
--      of exactly those items goes back to the catalogue;
--   4. adds public.get_order_payment_status(): the customer-facing payment
--      state, with every state the payment screens have to show;
--   5. adds public.order_refund_state(): the CUMULATIVE settled refund
--      total. The refund functions now decide whether an order is fully
--      refunded from the cumulative total, not from the amount of the
--      refund that happened to settle last. Two partial refunds that add
--      up to the full amount are a full refund.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not enable a payment provider.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/migrations/0057_payment_refunds_and_status.sql
--   commit;

-- ===========================================================================
-- 1. Item-level refunds
-- ===========================================================================

alter table public.refunds
  add column if not exists refund_type text not null default 'partial';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.refunds'::regclass
       and conname = 'refunds_refund_type_check'
  ) then
    alter table public.refunds
      add constraint refunds_refund_type_check
      check (refund_type in ('full', 'partial', 'item'));
  end if;
end;
$$;

comment on column public.refunds.refund_type is
  'full: the whole captured amount. partial: an amount with no item list. item: an amount that covers named items only.';

create table if not exists public.refund_items (
  refund_item_id uuid primary key default gen_random_uuid(),
  refund_id uuid not null references public.refunds(refund_id) on delete cascade,
  order_item_id uuid not null references public.order_items(order_item_id) on delete restrict,
  quantity integer not null check (quantity > 0),
  amount_kobo bigint not null check (amount_kobo >= 0),
  currency text not null default 'NGN',
  created_at timestamptz not null default now(),
  unique (refund_id, order_item_id)
);

comment on table public.refund_items is
  'The items a refund covers. When a refund is item-level, only these items go back to the catalogue.';

create index if not exists refund_items_refund_idx on public.refund_items(refund_id);
create index if not exists refund_items_order_item_idx on public.refund_items(order_item_id);

alter table public.refund_items enable row level security;

create policy "customers read their own refund items"
  on public.refund_items for select to authenticated
  using (
    exists (
      select 1
        from public.refunds r
        join public.orders o on o.order_id = r.order_id
       where r.refund_id = refund_items.refund_id
         and o.customer_user_id = auth.uid()
    )
  );

create policy "service_role manages refund items"
  on public.refund_items for all to service_role
  using (true) with check (true);

-- ===========================================================================
-- 2. The account that is allowed to pay
-- ===========================================================================

create or replace function public.customer_can_pay(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account_status text;
  v_banned_until timestamptz;
  v_deleted_at timestamptz;
begin
  if p_user_id is null then
    return false;
  end if;

  select up.account_status into v_account_status
    from public.user_profiles up
   where up.user_id = p_user_id;

  if v_account_status is distinct from 'active' then
    return false;
  end if;

  select au.banned_until, au.deleted_at
    into v_banned_until, v_deleted_at
    from auth.users au
   where au.id = p_user_id;

  if not found then
    return false;
  end if;
  if v_deleted_at is not null then
    return false;
  end if;
  if v_banned_until is not null and v_banned_until > now() then
    return false;
  end if;

  return true;
end;
$$;

revoke all on function public.customer_can_pay(uuid) from public, anon;
grant execute on function public.customer_can_pay(uuid) to service_role;

-- ===========================================================================
-- 3. The coupon is redeemed when the payment is verified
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
  v_coupon_redeemed boolean := false;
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

  if v_intent.status in ('successful', 'refunded') and p_status <> 'successful' then
    return jsonb_build_object(
      'applied', false,
      'reason', 'The payment was already settled.',
      'payment_status', v_intent.status,
      'order_status', v_order.status);
  end if;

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

  -- The coupon is redeemed here, in the same transaction that confirms the
  -- payment. An abandoned checkout never consumes a voucher.
  if p_status = 'successful'
     and v_order.applied_coupon_id is not null
     and v_order.applied_coupon_discount_kobo > 0 then
    v_coupon_redeemed := public.redeem_coupon(
      v_order.applied_coupon_id,
      v_order.order_id,
      v_order.customer_user_id,
      v_order.customer_email,
      v_order.customer_phone,
      v_order.applied_coupon_discount_kobo
    );
  end if;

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
    'previous_order_status', v_order.status,
    'coupon_redeemed', v_coupon_redeemed);
end;
$$;

revoke all on function public.apply_verified_payment(
  uuid, text, text, bigint, bigint, text, bigint, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_verified_payment(
  uuid, text, text, bigint, bigint, text, bigint, text, jsonb, timestamptz)
  to service_role;

-- ===========================================================================
-- 4. The cumulative refund state of an order
-- ===========================================================================

create or replace function public.order_refund_state(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment record;
  v_settled bigint := 0;
  v_pending bigint := 0;
  v_successful_refunds integer := 0;
  v_total bigint := 0;
begin
  select pi.payment_intent_id, pi.amount_kobo, pi.currency, pi.status, pi.refunded_kobo
    into v_payment
    from public.payment_intents pi
   where pi.order_id = p_order_id
   order by pi.created_at desc
   limit 1;

  if v_payment.payment_intent_id is null then
    return jsonb_build_object(
      'has_payment', false,
      'captured_kobo', 0,
      'settled_refunded_kobo', 0,
      'pending_refunded_kobo', 0,
      'fully_refunded', false,
      'partially_refunded', false,
      'successful_refunds', 0);
  end if;

  select coalesce(sum(r.amount_kobo) filter (where r.status = 'successful'), 0),
         coalesce(sum(r.amount_kobo) filter (where r.status in ('requested', 'processing')), 0),
         count(*) filter (where r.status = 'successful')
    into v_settled, v_pending, v_successful_refunds
    from public.refunds r
   where r.payment_intent_id = v_payment.payment_intent_id;

  select coalesce(sum(r.amount_kobo) filter (where r.status = 'successful'), 0)
    into v_total
    from public.refunds r
   where r.order_id = p_order_id;

  return jsonb_build_object(
    'has_payment', true,
    'payment_intent_id', v_payment.payment_intent_id,
    'captured_kobo', v_payment.amount_kobo,
    'currency', v_payment.currency,
    'payment_status', v_payment.status,
    'settled_refunded_kobo', v_settled,
    'pending_refunded_kobo', v_pending,
    'order_refunded_kobo', v_total,
    'successful_refunds', v_successful_refunds,
    'fully_refunded', v_settled >= v_payment.amount_kobo and v_payment.amount_kobo > 0,
    'partially_refunded', v_settled > 0 and v_settled < v_payment.amount_kobo,
    'refund_pending', v_pending > 0);
end;
$$;

revoke all on function public.order_refund_state(uuid) from public, anon, authenticated;
grant execute on function public.order_refund_state(uuid) to service_role;

-- ===========================================================================
-- 5. The customer-facing payment state
-- ===========================================================================

create or replace function public.get_order_payment_status(
  p_public_reference text,
  p_customer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_payment jsonb;
  v_refunds jsonb;
  v_state text;
  v_attempts integer := 0;
  v_order_refunded bigint := 0;
  v_refund_pending boolean := false;
begin
  select * into v_order
    from public.orders
   where public_reference = upper(trim(p_public_reference))
     and regexp_replace(coalesce(customer_phone, ''), '[^0-9]', '', 'g')
       = regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');

  if not found then
    raise exception 'We could not find that order.';
  end if;

  select jsonb_build_object(
    'payment_intent_id', pi.payment_intent_id,
    'status', pi.status,
    'provider', pi.provider,
    'provider_reference', pi.provider_reference,
    'amount_kobo', pi.amount_kobo,
    'currency', pi.currency,
    'provider_fee_kobo', pi.provider_fee_kobo,
    'reconciliation_status', pi.reconciliation_status,
    'paid_at', pi.paid_at,
    'receipt_number', coalesce(pi.receipt_number, 'PAX-' || v_order.public_reference)
  )
  into v_payment
  from public.payment_intents pi
   where pi.order_id = v_order.order_id
     and pi.status in ('successful', 'refunded')
     and pi.reconciliation_status = 'verified'
   order by pi.paid_at desc nulls last, pi.created_at desc, pi.payment_intent_id desc
   limit 1;

  select count(*) into v_attempts
    from public.payment_attempts pa
   where pa.order_id = v_order.order_id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'refund_id', r.refund_id,
      'amount_kobo', r.amount_kobo,
      'status', r.status,
      'reason', r.reason,
      'refund_type', r.refund_type,
      'requested_at', r.requested_at
    ) order by r.requested_at), '[]'::jsonb)
  into v_refunds
  from public.refunds r
   where r.order_id = v_order.order_id;

  select coalesce(sum(r.amount_kobo) filter (where r.status = 'successful'), 0),
         coalesce(bool_or(r.status in ('requested', 'processing')), false)
    into v_order_refunded, v_refund_pending
    from public.refunds r
   where r.order_id = v_order.order_id;

  -- The state the payment screen shows.
  if v_payment is null then
    if v_order.status = 'payment_failed' then
      v_state := 'failed';
    elsif v_order.status = 'cancelled' then
      v_state := 'cancelled';
    elsif v_attempts > 1 then
      v_state := 'duplicate_prevention';
    else
      v_state := 'awaiting';
    end if;
  elsif v_refund_pending then
    v_state := 'refund_pending';
  elsif v_order_refunded > 0 and v_order_refunded >= (v_payment->>'amount_kobo')::bigint then
    v_state := 'refund_completed';
  elsif v_order_refunded > 0 then
    v_state := 'refund_partial';
  elsif (v_payment->>'status') = 'successful' then
    v_state := 'successful';
  elsif (v_payment->>'status') = 'pending' then
    v_state := 'processing';
  else
    v_state := (v_payment->>'status');
  end if;

  return jsonb_build_object(
    'order_id', v_order.order_id,
    'public_reference', v_order.public_reference,
    'order_status', v_order.status,
    'payment_state', v_state,
    'currency', v_order.currency,
    'total_kobo', v_order.total_kobo,
    'payment', v_payment,
    'refunds', v_refunds,
    'refunded_kobo', v_order_refunded,
    'attempt_count', v_attempts,
    'receipt_available', v_payment is not null,
    'receipt_number', case when v_payment is not null
                           then v_payment->>'receipt_number'
                           else null end
  );
end;
$$;

revoke all on function public.get_order_payment_status(text, text)
  from public, anon, authenticated;
grant execute on function public.get_order_payment_status(text, text)
  to anon, authenticated, service_role;

-- ===========================================================================
-- 6. Privileges
-- ===========================================================================

revoke all on public.refund_items from anon;
grant select on public.refund_items to authenticated;
grant all on public.refund_items to service_role;
