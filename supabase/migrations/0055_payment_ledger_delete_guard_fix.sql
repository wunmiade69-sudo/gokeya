-- 0055_payment_ledger_delete_guard_fix.sql
-- A correctness fix to the append-only ledger guard.
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0055_payment_ledger_delete_guard_fix.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0051 gave the ledger guard this branch:
--
--   if current_user = 'service_role'
--      or coalesce(current_setting('role', true), '') = 'service_role' then
--     return new;
--   end if;
--
-- In a BEFORE trigger, returning NEW is what tells PostgreSQL to carry on
-- with the operation. For a DELETE, however, NEW is NULL, and returning NULL
-- from a BEFORE DELETE trigger means "skip this row": the deletion is
-- silently cancelled.
--
-- So the branch intended to say "the service role may remove a ledger row"
-- did the opposite. Every service-role DELETE on public.ledger_entries was
-- silently dropped, and the rows stayed. The guard's own test suite could
-- not clean up its fixtures, and a real correction made by the Edge
-- Functions would have looked successful while changing nothing.
--
-- The guard also refused to let a row be removed while its order was still
-- awaiting payment, which is the opposite of what it was written to allow.
--
-- The fix
-- --------
-- The service-role branch now returns OLD for a delete and NEW for every
-- other operation, which is the correct way to say "let this happen".
-- Every other branch is unchanged: a non-service-role caller still gets the
-- exception, and a pre-payment correction is still allowed.
--
-- No table, column, grant or policy is changed by this migration. Only the
-- guard function is replaced. No money moves and no provider is contacted.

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
  --
  -- A BEFORE DELETE trigger must return OLD to allow the row to go. Returning
  -- NEW (which is NULL for a delete) would silently cancel the deletion.
  if current_user = 'service_role'
     or coalesce(current_setting('role', true), '') = 'service_role' then
    if tg_op = 'DELETE' then
      return old;
    end if;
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
