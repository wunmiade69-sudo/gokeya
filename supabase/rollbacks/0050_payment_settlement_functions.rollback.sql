-- 0050_payment_settlement_functions.rollback.sql
-- Manual rollback for 0050_payment_settlement_functions.sql.
--
-- This reverses the settlement functions on the STAGING project. It is
-- applied by hand only, and only when the owner asks for it. It is NOT part
-- of the automatic migration path.
--
-- What it does
-- ------------
--   * drops calculate_marketplace_split, record_marketplace_split,
--     record_verified_delivery, refresh_payout_eligibility and
--     get_order_financial_summary;
--   * removes the joint_merchant_bps column from public.merchant_coupons.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, ledger row, payable, payout,
--     commission record or discount allocation. The tables created by 0049
--     stay exactly as they are, with the data they hold.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not touch the append-only ledger guard.
--
-- WARNING
-- -------
-- The commission and the split stop being calculated once these functions
-- are gone, because 0049's tables have no other way to be filled. If a
-- checkout is running while this rollback is applied, the checkout will
-- fail rather than calculate the wrong amount. Stop checkouts first.
--
-- The joint_merchant_bps column is dropped only when no merchant coupon
-- uses it. The statement below refuses to drop a column that still carries
-- data instead of silently discarding it.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0050_payment_settlement_functions.rollback.sql
--   commit;

-- ===========================================================================
-- 1. Functions
-- ===========================================================================

revoke all on function public.calculate_marketplace_split(jsonb, text, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.record_marketplace_split(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.record_verified_delivery(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.refresh_payout_eligibility(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.get_order_financial_summary(uuid)
  from public, anon, authenticated, service_role;

drop function if exists public.get_order_financial_summary(uuid);
drop function if exists public.refresh_payout_eligibility(uuid);
drop function if exists public.record_verified_delivery(uuid, timestamptz);
drop function if exists public.record_marketplace_split(uuid, jsonb);
drop function if exists public.calculate_marketplace_split(jsonb, text, integer);

-- ===========================================================================
-- 2. The joint coupon column
-- ===========================================================================
-- A "joint" coupon says who pays for the discount. If a coupon still uses
-- that column, dropping it would throw away the funding split. The DO block
-- refuses instead.

do $$
declare
  v_in_use integer;
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'merchant_coupons'
       and column_name = 'joint_merchant_bps'
  ) then
    select count(*) into v_in_use
      from public.merchant_coupons
     where joint_merchant_bps is not null;

    if v_in_use > 0 then
      raise exception 'ROLLBACK REFUSED: % merchant coupon(s) still use joint_merchant_bps. Clear or move them first.', v_in_use;
    end if;

    alter table public.merchant_coupons drop column joint_merchant_bps;
  end if;
end;
$$;

-- ===========================================================================
-- 3. What is left
-- ===========================================================================
-- The tables from 0049 remain, with their data:
--   public.order_merchants
--   public.discount_allocations
--   public.commission_records
--   public.merchant_payables
--   public.merchant_payouts
--   public.ledger_entries
--   public.payment_attempts
--   public.payment_disputes
--   public.payment_reconciliation_records
--   public.gokeya_financial_settings
--   public.payment_providers
--   public.provider_capabilities
--
-- To remove them as well, run
-- supabase/rollbacks/0049_payment_architecture.rollback.sql afterwards.
