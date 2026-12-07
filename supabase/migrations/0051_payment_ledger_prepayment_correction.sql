-- 0051_payment_ledger_prepayment_correction.sql
-- A correctness fix to the append-only ledger guard.
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0051_payment_ledger_prepayment_correction.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0049 made public.ledger_entries append-only: a row may not be
-- updated or deleted, except by the service role. That is exactly right for
-- money that has moved.
--
-- It was also too strict in one place. The checkout writes the market split
-- with public.record_marketplace_split(), which is a SECURITY DEFINER
-- function: inside it the current role is the function owner, not the
-- service role, so the guard refused the function's own pre-payment
-- correction. A checkout that was retried after the first attempt had
-- created a split could not rewrite it.
--
-- The fix
-- --------
-- A ledger row may still be removed while the order it belongs to has NOT
-- been paid. No money has moved at that point, the split is still being
-- prepared, and there is nothing to reverse. Once the order is paid the
-- guard is absolute again: a row can only be amended by the service role,
-- and a correction is a new row that references the row it reverses.
--
-- No table, column, grant or policy is changed by this migration. Only the
-- guard function is replaced.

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
