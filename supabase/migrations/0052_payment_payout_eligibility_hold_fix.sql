-- 0052_payment_payout_eligibility_hold_fix.sql
-- A correctness fix to refresh_payout_eligibility().
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0052_payment_payout_eligibility_hold_fix.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0050 introduced refresh_payout_eligibility(), which moves a
-- store's money along its states:
--
--   awaiting_delivery -> waiting_period   (delivery verified)
--   waiting_period    -> eligible          (48 hours have passed)
--   eligible          -> on_hold           (a dispute, a refund request or a
--                                           failed verification appeared)
--   on_hold           -> eligible          (the hold was resolved)
--
-- Two defects made that description untrue.
--
-- 1. The "hold" step used a CASE whose final ELSE assigned the generic
--    reason 'This amount is on hold.'. A CASE without a matching WHEN
--    still produces a row, so the UPDATE matched EVERY payable in
--    'waiting_period' or 'eligible' and moved it to 'on_hold' on every
--    refresh, whether or not anything was actually wrong. The amount then
--    stayed on hold forever, because the release step only looked at
--    'waiting_period' and never at 'on_hold'.
--
-- 2. The release step therefore never released anything: once an amount
--    was on hold it could not return to 'eligible', even after the
--    dispute or refund request that held it had been resolved.
--
-- 3. The reconciliation check referred to pay.order_id, but
--    public.merchant_payables has no order_id column: a payable points at
--    its order through order_merchant_id. The statement could not run at
--    all, so refresh_payout_eligibility() failed on its first use.
--
-- The fix
-- --------
-- The hold step now assigns NO reason when there is nothing wrong, and
-- only rows with a real reason are moved to 'on_hold'. The release step now
-- also considers an 'on_hold' amount, so a hold that has been resolved
-- returns to 'eligible' by itself. The reconciliation check joins through
-- public.order_merchants to reach the order.
--
-- Nothing else changes: the 48-hour waiting period, the delivery trigger,
-- the ledger and the payables table are untouched. No money moves, no
-- provider is contacted, and no payout is created.
--
-- This migration replaces one function only.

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

  -- Eligible -> on hold, but ONLY when something is genuinely wrong.
  --
  -- The CASE has no ELSE branch, so a payable with no dispute, no refund
  -- request and no reconciliation problem gets a NULL reason and is left
  -- alone. That is the fix: previously the ELSE assigned a generic reason
  -- and every amount was held on every refresh.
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
          when exists (select 1 from public.order_merchants om
                        join public.payment_intents pi on pi.order_id = om.order_id
                       where om.order_merchant_id = pay.order_merchant_id
                         and pi.reconciliation_status in ('mismatch', 'error'))
            then 'The payment could not be reconciled with the provider.'
        end as reason
      from public.merchant_payables pay
      where pay.status in ('waiting_period', 'eligible')
        and (p_merchant_id is null or pay.merchant_id = p_merchant_id)
    ) hold
   where p.order_merchant_id = hold.order_merchant_id
     and p.status in ('waiting_period', 'eligible')
     and hold.reason is not null;
  get diagnostics v_held = row_count;

  -- Waiting period -> eligible, once the waiting period has passed and
  -- nothing is holding the amount.
  --
  -- An amount that is already 'on_hold' is included, so a hold that has
  -- been resolved releases the amount by itself.
  update public.merchant_payables p
     set status = 'eligible',
         hold_reason = null,
         updated_at = now()
   where p.status in ('waiting_period', 'on_hold')
     and p.eligible_at is not null
     and p.eligible_at <= now()
     and (p_merchant_id is null or p.merchant_id = p_merchant_id)
     and not exists (select 1 from public.payment_disputes d
                      where d.order_merchant_id = p.order_merchant_id
                        and d.status in ('open', 'under_review'))
     and not exists (select 1 from public.refunds r
                      where r.order_merchant_id = p.order_merchant_id
                        and r.status in ('requested', 'processing'))
     and not exists (select 1 from public.order_merchants om
                      join public.payment_intents pi on pi.order_id = om.order_id
                     where om.order_merchant_id = p.order_merchant_id
                       and pi.reconciliation_status in ('mismatch', 'error'));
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
