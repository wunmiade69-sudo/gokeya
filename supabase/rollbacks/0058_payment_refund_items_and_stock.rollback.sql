-- 0058_payment_refund_items_and_stock.rollback.sql
--
-- Manual rollback for 0058_payment_refund_items_and_stock.sql.
--
-- Date: 2026-12-01.
--
-- This reverses the refund fix on the STAGING project. It is applied by hand
-- only, and only when the owner asks for it. It is NOT part of the
-- automatic migration path.
--
-- READ THIS BEFORE YOU RUN IT. The definition restored here has a known
-- defect, and one of the functions this rollback removes is the only thing
-- that puts stock back into the catalogue after a refund.
--
-- What it does
-- ------------
--   * restores public.admin_request_refund(uuid, bigint, text) to the
--     definition migration 0013 wrote, exactly as 0013 wrote it;
--   * drops public.admin_request_item_refund(uuid, bigint, text, jsonb),
--     which 0058 created and which 0061 later replaced;
--   * drops public.restore_stock_for_refund(uuid, uuid), which 0058
--     created.
--
-- WARNING
-- -------
-- The definition restored here is the defect 0058 fixed. Rolling back puts
-- it back:
--
--   * The restored admin_request_refund does not record whether the refund
--     is a full one or a partial one. Every refund it writes falls back to
--     the column default, so the refund queue can no longer tell a full
--     refund from a partial refund by the recorded type.
--   * The restored definition reads the payment intent without
--     "order by pi.created_at desc limit 1". An order with more than one
--     payment intent (a retry was recorded) no longer has a defined
--     payment intent, and the refund can be attached to the wrong one.
--   * The restored definition adds up the refunds of the whole ORDER rather
--     than the refunds of the payment intent, and it no longer records the
--     cumulative refunded amount or the captured amount in the audit event.
--
-- TWO FUNCTIONS DISAPPEAR, AND THE EDGE FUNCTION STILL CALLS THEM:
--
--   * admin_request_item_refund is dropped, so an item-level refund can no
--     longer be requested at all.
--     supabase/functions/refund-flutterwave/index.ts calls it, and answers
--     the admin with "Your refund request was not authorized."
--   * restore_stock_for_refund is dropped, so the stock never goes back to
--     the catalogue after a refund. Before 0058 the stock was put back by
--     the Edge Function with an update that wrote the string "undefined"
--     and failed; 0058 replaced that with the database arithmetic, and
--     this rollback removes it again. The Edge Function catches the error
--     and logs "Stock restore failed", so the refund still settles and the
--     stock stays wrong.
--
-- THE ORDER OF THE ROLLBACKS MATTERS. Migration 0061 replaced
-- admin_request_item_refund, and the 0061 version is what this rollback
-- drops. If the owner wants the pre-0058 state, roll back 0061 first, then
-- this one.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record. No
--     row of orders, payment_intents, refunds, ledger_entries,
--     payment_attempts, merchants or products is touched.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not drop public.refund_items. That table was created by
--     0057, and the rows it holds are left alone.
--   * It does not drop public.refunds.refund_type. That column was created
--     by 0057.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0058_payment_refund_items_and_stock.rollback.sql
--   commit;

-- -----------------------------------------------------------------------------
-- 1. The functions 0058 added
-- -----------------------------------------------------------------------------

revoke all on function public.admin_request_item_refund(uuid, bigint, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.restore_stock_for_refund(uuid, uuid)
  from public, anon, authenticated, service_role;

drop function if exists public.admin_request_item_refund(uuid, bigint, text, jsonb);
drop function if exists public.restore_stock_for_refund(uuid, uuid);

-- -----------------------------------------------------------------------------
-- 2. admin_request_refund goes back to the 0013 definition
-- -----------------------------------------------------------------------------

create or replace function public.admin_request_refund(p_order_id uuid, p_amount_kobo bigint, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  payment_row record;
  already_refunded bigint;
  new_refund uuid;
begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_amount_kobo < 10000
     or p_amount_kobo % 100 <> 0
     or p_amount_kobo / 100 > 2147483647
     or length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'refund must be at least NGN 100, in whole-naira amounts, with a valid reason';
  end if;

  select pi.payment_intent_id, pi.amount_kobo, pi.status, pi.refunded_kobo
    into payment_row
    from public.payment_intents pi
    where pi.order_id = p_order_id
    for update;
  if payment_row.payment_intent_id is null or payment_row.status <> 'successful' then
    raise exception 'payment is not refundable';
  end if;

  select coalesce(sum(r.amount_kobo) filter (where r.status in ('requested', 'processing', 'successful')), 0)
    into already_refunded
    from public.refunds r
    where r.order_id = p_order_id;
  if already_refunded + p_amount_kobo > payment_row.amount_kobo then
    raise exception 'refund exceeds captured payment';
  end if;

  insert into public.refunds(order_id, payment_intent_id, amount_kobo, reason, requested_by)
    values (p_order_id, payment_row.payment_intent_id, p_amount_kobo, trim(p_reason), auth.uid())
    returning refund_id into new_refund;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'request_refund', 'order', p_order_id::text,
      jsonb_build_object('refund_id', new_refund, 'amount_kobo', p_amount_kobo, 'reason', trim(p_reason)));
  return new_refund;
end;
$$;

-- 0014 revoked every privilege on this routine from public, anon,
-- authenticated and service_role, and then granted execute to authenticated
-- only. 0058 only re-granted it to authenticated, so this is the state the
-- function is put back into.
revoke all on function public.admin_request_refund(uuid, bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_request_refund(uuid, bigint, text)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Note
-- -----------------------------------------------------------------------------

-- This rollback was written but NOT executed against any database. psql is
-- installed here, but this environment holds no connection string and no
-- password for the staging project, and a manual rollback was not run
-- through the Supabase tooling either. The owner must read this script and
-- run it by hand.
