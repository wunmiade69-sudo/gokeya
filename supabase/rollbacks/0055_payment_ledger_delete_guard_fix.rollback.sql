-- 0055_payment_ledger_delete_guard_fix.rollback.sql
-- Manual rollback for 0055_payment_ledger_delete_guard_fix.sql.
--
-- This reverses the ledger guard fix on the STAGING project. It is applied
-- by hand only, and only when the owner asks for it. It is NOT part of the
-- automatic migration path.
--
-- What it does
-- ------------
--   * restores gokeya_ledger_is_append_only() exactly as migration 0051
--     wrote it.
--
-- WARNING
-- -------
-- The definition restored here has a known defect. Rolling back to it puts
-- it back:
--
--   In a BEFORE trigger, returning NEW is what tells PostgreSQL to carry on
--   with the operation. For a DELETE, NEW is NULL, and returning NULL from
--   a BEFORE DELETE trigger means "skip this row": the deletion is silently
--   cancelled. The restored definition returns NEW in the service-role
--   branch, so every service-role DELETE on public.ledger_entries is
--   silently dropped and the rows stay.
--
-- In other words: a correction that the Edge Functions believe they made
-- would change nothing, and the ledger could never be cleaned up. Keeping
-- the fixed guard is safer.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any ledger row, order or payment.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0055_payment_ledger_delete_guard_fix.rollback.sql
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

  -- A pre-payment correction: the order has not been paid, so nothing has
  -- moved and the split can still be prepared.
  if tg_op = 'DELETE' and exists (
    select 1 from public.orders o
     where o.order_id = old.order_id
       and o.status = 'pending_payment'
  ) then
    return old;
  end if;

  raise exception 'The financial ledger is append-only.';
end;
$$;

revoke all on function public.gokeya_ledger_is_append_only() from public, anon, authenticated;
grant execute on function public.gokeya_ledger_is_append_only() to service_role;
