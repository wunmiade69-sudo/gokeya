-- 0057_payment_refunds_and_status.rollback.sql
--
-- Manual rollback for 0057_payment_refunds_and_status.sql.
--
-- Date: 2026-12-01.
--
-- This reverses the payment state machine migration on the STAGING project.
-- It is applied by hand only, and only when the owner asks for it. It is NOT
-- part of the automatic migration path.
--
-- READ THIS BEFORE YOU RUN IT. Two of the things this rollback removes are
-- load-bearing for the migrations that came after it, and the order of the
-- rollbacks matters.
--
-- What it does
-- ------------
--   * restores public.apply_verified_payment() to the definition migration
--     0056 wrote, exactly as 0056 wrote it: the coupon is not redeemed
--     there and the result no longer carries a 'coupon_redeemed' key;
--   * drops public.customer_can_pay(uuid), public.order_refund_state(uuid)
--     and public.get_order_payment_status(text, text);
--   * drops public.refund_items, the table that 0057 created, with its two
--     indexes and its two read policies;
--   * drops public.refunds.refund_type and the constraint
--     refunds_refund_type_check that 0057 added with it.
--
-- WARNING
-- -------
-- The state restored here is the state the platform was in before 0057.
-- It has three known defects:
--
--   * THE COUPON IS REDEEMED AT CHECKOUT, NOT AT PAYMENT. With the 0056
--     definition of apply_verified_payment nothing redeems the voucher when
--     the payment is verified. An abandoned checkout consumes the
--     customer's voucher, because the redemption happened when the order
--     was created.
--   * THE REFUND STATE IS NOT CUMULATIVE. public.order_refund_state() is
--     gone, so the refund screens and the refund Edge Function lose the
--     cumulative settled refund total. Two partial refunds that add up to
--     the full amount are no longer a full refund: the coupon is not
--     released, the referral commission is not reversed and the stock is not
--     restored.
--   * THE PAYMENT STATUS SCREEN LOSES ITS STATE.
--     public.get_order_payment_status() is gone, so the customer-facing
--     payment state (awaiting, processing, successful, refund_partial,
--     refund_completed, duplicate_prevention) is no longer available to the
--     customer.
--
-- Two live callers are affected:
--
--   * supabase/functions/refund-flutterwave/index.ts calls
--     order_refund_state. The call fails after this rollback and the
--     function throws on the state error, so a refund that the provider
--     has already accepted can stop half way: the money is back with the
--     customer and the database is not updated.
--   * supabase/functions/reconcile-flutterwave-refunds/index.ts calls
--     order_refund_state as well, with the same effect.
--
-- THE ORDER OF THE ROLLBACKS MATTERS. Migration 0058 wrote
-- admin_request_refund and admin_request_item_refund against
-- refunds.refund_type, and migration 0061 replaced
-- admin_request_item_refund. If those are still applied, dropping
-- refunds.refund_type leaves two refund RPCs that cannot run at all: they
-- insert into refunds.refund_type, which no longer exists. Roll back 0061
-- and 0058 first, then this one.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record. The
--     rows of public.refund_items are removed with the table, because 0057
--     created that table. No row of orders, payment_intents, refunds,
--     ledger_entries, payment_attempts, merchants or products is touched.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not drop public.refunds. Only the refund_type column and its
--     constraint are removed; every other refund column and every refund
--     row stays.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0057_payment_refunds_and_status.rollback.sql
--   commit;

-- -----------------------------------------------------------------------------
-- 1. The functions 0057 added
-- -----------------------------------------------------------------------------

revoke all on function public.get_order_payment_status(text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.order_refund_state(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.customer_can_pay(uuid)
  from public, anon, authenticated, service_role;

drop function if exists public.get_order_payment_status(text, text);
drop function if exists public.order_refund_state(uuid);
drop function if exists public.customer_can_pay(uuid);

-- -----------------------------------------------------------------------------
-- 2. apply_verified_payment goes back to the 0056 definition
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 3. The refund item table
-- -----------------------------------------------------------------------------

-- The policies are named one by one, so that the file says what it removes.
-- The block only runs while the table is still there, so that the script
-- can be run again after it has already been through once.
do $$
begin
  if to_regclass('public.refund_items') is not null then
    execute 'drop policy if exists "customers read their own refund items" on public.refund_items';
    execute 'drop policy if exists "service_role manages refund items" on public.refund_items';
  end if;
end;
$$;

-- The two indexes (refund_items_refund_idx and
-- refund_items_order_item_idx) go with the table.
drop table if exists public.refund_items;

-- -----------------------------------------------------------------------------
-- 4. The refund type column
-- -----------------------------------------------------------------------------

alter table public.refunds
  drop constraint if exists refunds_refund_type_check;

alter table public.refunds
  drop column if exists refund_type;

-- -----------------------------------------------------------------------------
-- Note
-- -----------------------------------------------------------------------------

-- This rollback was written but NOT executed against any database. psql is
-- installed here, but this environment holds no connection string and no
-- password for the staging project, and a manual rollback was not run
-- through the Supabase tooling either. The owner must read this script and
-- run it by hand.
