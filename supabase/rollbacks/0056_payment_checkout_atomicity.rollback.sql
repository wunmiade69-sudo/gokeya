-- 0056_payment_checkout_atomicity.rollback.sql
--
-- Manual rollback for 0056_payment_checkout_atomicity.sql.
--
-- Date: 2026-12-01.
--
-- This reverses the checkout atomicity migration on the STAGING project. It
-- is applied by hand only, and only when the owner asks for it. It is NOT
-- part of the automatic migration path.
--
-- READ THIS BEFORE YOU RUN IT. Rolling back 0056 does not restore an older
-- version of the checkout: it removes the checkout altogether. The functions
-- that 0056 created did not exist before it, so there is no earlier
-- definition to put back. The only thing this rollback restores is the
-- privilege state of public.processed_webhook_events.
--
-- What it does
-- ------------
--   * drops public.payment_checkout_attempts, the table and the two indexes
--     that 0056 created, together with its two read policies;
--   * drops the two columns 0056 added to public.orders:
--     applied_coupon_id and applied_coupon_discount_kobo;
--   * drops the two columns 0056 added to
--     public.processed_webhook_events: processing_state and claimed_at;
--   * drops the nine functions 0056 created: claim_webhook_event,
--     complete_webhook_event, release_webhook_event, apply_verified_payment,
--     create_marketplace_checkout, discard_unpaid_checkout,
--     claim_checkout_attempt, complete_checkout_attempt and
--     fail_checkout_attempt;
--   * restores the default Supabase privileges on
--     public.processed_webhook_events, which is what that table carried
--     before 0056 added its explicit service_role grant.
--
-- WARNING
-- -------
-- The state restored here is the state the platform was in before 0056. It
-- has three known defects and one feature that stops working:
--
--   * THE CHECKOUT STOPS WORKING. The checkout Edge Function
--     (supabase/functions/_shared/payment/checkout.ts) calls
--     claim_checkout_attempt, create_marketplace_checkout,
--     complete_checkout_attempt, fail_checkout_attempt and
--     discard_unpaid_checkout. All five are dropped here, so every checkout
--     request fails with "function does not exist" instead of creating an
--     order.
--   * THE WEBHOOK STOPS WORKING. The Flutterwave webhook
--     (supabase/functions/flutterwave-webhook/index.ts) calls
--     claim_webhook_event, complete_webhook_event, release_webhook_event
--     and apply_verified_payment. All four are dropped here.
--   * THERE IS NO IDEMPOTENCY ANCHOR ANY MORE. A customer who taps "Pay"
--     twice, or whose browser retries the request, can end up with two
--     orders and two charges. Before 0056 the order, its lines, the split,
--     the commission, the payables and the ledger were written by separate
--     statements, so a failure in the middle left half a split behind.
--   * THE WEBHOOK LEDGER GOES BACK TO "CHECK AND MARK". An event is marked
--     as processed BEFORE it is processed, so a crash in the middle of a
--     webhook swallows the event for good.
--   * THE COUPON IS NO LONGER RECORDED ON THE ORDER. The two order columns
--     are dropped, so the redemption that 0057 moved into
--     apply_verified_payment has nothing to read.
--
-- The rollback also removes the fixes that came after 0056, because those
-- fixes live inside the same functions:
--
--   * 0057's coupon redemption and its 'coupon_redeemed' result key are
--     gone with apply_verified_payment.
--   * 0060's coupon-record fix is gone with create_marketplace_checkout.
--   * 0061's currency fix is gone with admin_request_item_refund, which
--     0058 added and this rollback does not touch.
--
-- If the owner wants the pre-0056 state, the rollbacks have to be run in
-- reverse order: 0062, 0061, 0060, 0059, 0058, 0057, then this one.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record. No
--     row of orders, payment_intents, refunds, ledger_entries,
--     payment_attempts, merchants or products is touched. The rows of
--     public.payment_checkout_attempts are removed with the table, because
--     0056 created that table.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not touch public.check_and_mark_webhook_processed. Migration
--     0021 created it, 0056 did not replace it, and it stays exactly as it
--     is.
--   * It does not drop public.processed_webhook_events itself. Only the
--     two columns 0056 added to it are dropped.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0056_payment_checkout_atomicity.rollback.sql
--   commit;

-- -----------------------------------------------------------------------------
-- 1. The functions 0056 created
-- -----------------------------------------------------------------------------

revoke all on function public.claim_webhook_event(text, text, bigint, text, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.complete_webhook_event(text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.release_webhook_event(text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.apply_verified_payment(
  uuid, text, text, bigint, bigint, text, bigint, text, jsonb, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.create_marketplace_checkout(
  text, uuid, text, text, text, text, text, jsonb, text, text,
  text, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.discard_unpaid_checkout(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.claim_checkout_attempt(text, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.complete_checkout_attempt(text, uuid, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.fail_checkout_attempt(text, text)
  from public, anon, authenticated, service_role;

drop function if exists public.claim_webhook_event(text, text, bigint, text, text, jsonb);
drop function if exists public.complete_webhook_event(text, text);
drop function if exists public.release_webhook_event(text, text);
drop function if exists public.apply_verified_payment(
  uuid, text, text, bigint, bigint, text, bigint, text, jsonb, timestamptz);
drop function if exists public.create_marketplace_checkout(
  text, uuid, text, text, text, text, text, jsonb, text, text,
  text, text, text, text, text, text, text);
drop function if exists public.discard_unpaid_checkout(uuid);
drop function if exists public.claim_checkout_attempt(text, uuid, text);
drop function if exists public.complete_checkout_attempt(text, uuid, text, text);
drop function if exists public.fail_checkout_attempt(text, text);

-- -----------------------------------------------------------------------------
-- 2. The checkout attempt table
-- -----------------------------------------------------------------------------

-- The policies are named one by one, so that the file says what it removes.
-- The block only runs while the table is still there, so that the script
-- can be run again after it has already been through once.
do $$
begin
  if to_regclass('public.payment_checkout_attempts') is not null then
    execute 'drop policy if exists "customers read their own checkout attempts" on public.payment_checkout_attempts';
    execute 'drop policy if exists "service_role manages checkout attempts" on public.payment_checkout_attempts';
  end if;
end;
$$;

-- The two indexes (payment_checkout_attempts_customer_idx and
-- payment_checkout_attempts_order_idx) go with the table.
drop table if exists public.payment_checkout_attempts;

-- -----------------------------------------------------------------------------
-- 3. The columns 0056 added
-- -----------------------------------------------------------------------------

alter table public.orders
  drop column if exists applied_coupon_id,
  drop column if exists applied_coupon_discount_kobo;

alter table public.processed_webhook_events
  drop column if exists processing_state,
  drop column if exists claimed_at;

-- -----------------------------------------------------------------------------
-- 4. The privilege state of the webhook ledger
-- -----------------------------------------------------------------------------

-- 0056 added an explicit "grant all ... to service_role" on the webhook
-- ledger. Before 0056 the table carried the default Supabase privileges,
-- which grant anon and authenticated every privilege on a table in public.
-- The RLS policy that 0021 wrote is the only thing that decides which rows
-- a person may read, and it is not changed here.
grant all on public.processed_webhook_events to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Note
-- -----------------------------------------------------------------------------

-- This rollback was written but NOT executed against any database. psql is
-- installed here, but this environment holds no connection string and no
-- password for the staging project, and a manual rollback was not run
-- through the Supabase tooling either. The owner must read this script and
-- run it by hand.
