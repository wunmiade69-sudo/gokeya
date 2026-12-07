-- 0052_payment_payout_eligibility_hold_fix.rollback.sql
-- Manual rollback for 0052_payment_payout_eligibility_hold_fix.sql.
--
-- This reverses the payout eligibility fix on the STAGING project. It is
-- applied by hand only, and only when the owner asks for it. It is NOT part
-- of the automatic migration path.
--
-- What it does
-- ------------
--   * restores refresh_payout_eligibility() exactly as migration 0050 wrote
--     it.
--
-- WARNING
-- -------
-- The definition restored here has three known defects. Rolling back to it
-- puts them back:
--
--   1. The hold step assigns the generic reason 'This amount is on hold.'
--      to every amount, so every waiting or eligible amount is held on every
--      refresh, whether or not anything is wrong.
--   2. The release step only looks at 'waiting_period', so an amount that
--      was held can never be released, even after the dispute or refund
--      request that held it was resolved.
--   3. The reconciliation check refers to pay.order_id, but
--      public.merchant_payables has no order_id column: a payable points at
--      its order through order_merchant_id. With this definition the
--      function cannot run at all, so refresh_payout_eligibility() fails on
--      its first use.
--
-- This rollback exists for completeness and to undo an unwanted change. It
-- is not recommended: keeping the fixed function is safer. If the function
-- is not running in production yet, the right answer is normally to do
-- nothing at all.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any payable, payout, order or ledger row.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0052_payment_payout_eligibility_hold_fix.rollback.sql
--   commit;

create or replace function public.refresh_payout_eligibility(p_merchant_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_moved integer := 0;
  v_held integer := 0;
  v_released integer := 0;
begin
  -- Awaiting delivery -> waiting period, once the delivery is verified.
  update public.merchant_payables p
     set status = 'waiting_period',
         eligible_at = om.payout_eligible_at,
         updated_at = now()
    from public.order_merchants om
   where om.order_merchant_id = p.order_merchant_id
     and p.status = 'awaiting_delivery'
     and om.delivered_at is not null
     and om.payout_eligible_at is not null
     and (p_merchant_id is null or p.merchant_id = p_merchant_id);
  get diagnostics v_moved = row_count;

  -- Eligible -> on hold, when something is wrong with the money.
  update public.merchant_payables p
     set status = 'on_hold',
         hold_reason = hold.reason,
         updated_at = now()
    from (
      select distinct pay.order_merchant_id,
        case
          when exists (select 1 from public.payment_disputes d
                        where d.order_merchant_id = pay.order_merchant_id
                          and d.status in ('open', 'under_review'))
            then 'An open dispute is holding this amount.'
          when exists (select 1 from public.refunds r
                        where r.order_merchant_id = pay.order_merchant_id
                          and r.status in ('requested', 'processing'))
            then 'A refund request is holding this amount.'
          when exists (select 1 from public.payment_intents pi
                        where pi.order_id = pay.order_id
                          and pi.reconciliation_status in ('mismatch', 'error'))
            then 'The payment could not be reconciled with the provider.'
          else 'This amount is on hold.'
        end as reason
      from public.merchant_payables pay
      where pay.status in ('waiting_period', 'eligible')
        and (p_merchant_id is null or pay.merchant_id = p_merchant_id)
    ) hold
   where p.order_merchant_id = hold.order_merchant_id
     and p.status in ('waiting_period', 'eligible');
  get diagnostics v_held = row_count;

  -- Waiting period -> eligible, once the waiting period has passed and
  -- nothing is holding the amount.
  update public.merchant_payables p
     set status = 'eligible',
         hold_reason = null,
         updated_at = now()
   where p.status = 'waiting_period'
     and p.eligible_at is not null
     and p.eligible_at <= now()
     and (p_merchant_id is null or p.merchant_id = p_merchant_id)
     and not exists (select 1 from public.payment_disputes d
                      where d.order_merchant_id = p.order_merchant_id
                        and d.status in ('open', 'under_review'))
     and not exists (select 1 from public.refunds r
                      where r.order_merchant_id = p.order_merchant_id
                        and r.status in ('requested', 'processing'));
  get diagnostics v_released = row_count;

  return jsonb_build_object(
    'moved_to_waiting_period', v_moved,
    'moved_to_hold', v_held,
    'moved_to_eligible', v_released);
end;
$$;

revoke all on function public.refresh_payout_eligibility(uuid) from public;
revoke all on function public.refresh_payout_eligibility(uuid) from anon;
revoke all on function public.refresh_payout_eligibility(uuid) from authenticated;
grant execute on function public.refresh_payout_eligibility(uuid) to service_role;
