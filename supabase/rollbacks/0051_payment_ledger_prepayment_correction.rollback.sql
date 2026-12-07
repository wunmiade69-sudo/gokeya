-- 0051_payment_ledger_prepayment_correction.rollback.sql
-- Manual rollback for 0051_payment_ledger_prepayment_correction.sql.
--
-- This reverses the pre-payment correction in the ledger guard on the
-- STAGING project. It is applied by hand only, and only when the owner asks
-- for it. It is NOT part of the automatic migration path.
--
-- What it does
-- ------------
--   * restores the append-only guard exactly as migration 0049 wrote it:
--     a ledger row may not be updated or deleted by anybody, the service
--     role included.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any ledger row, order or payment. The rows that
--     exist stay exactly as they are.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- WARNING
-- -------
-- The guard 0051 added is what lets a checkout rewrite a split while the
-- order has NOT been paid. Without it, a checkout that is retried after the
-- first attempt created a split fails with "The financial ledger is
-- append-only."
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0051_payment_ledger_prepayment_correction.rollback.sql
--   commit;

create or replace function public.gokeya_ledger_is_append_only()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- Only the service role (the Edge Functions) may amend or remove a ledger
  -- row. Everyone else gets an exception, including a customer or a store
  -- owner who somehow has INSERT.
  if current_user = 'service_role'
     or coalesce(current_setting('role', true), '') = 'service_role' then
    return new;
  end if;

  raise exception 'The financial ledger is append-only.';
end;
$$;

revoke all on function public.gokeya_ledger_is_append_only() from public, anon, authenticated;
grant execute on function public.gokeya_ledger_is_append_only() to service_role;
