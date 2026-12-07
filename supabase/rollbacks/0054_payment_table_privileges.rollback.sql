-- 0054_payment_table_privileges.rollback.sql
-- Manual rollback for 0054_payment_table_privileges.sql.
--
-- This reverses the privilege fix on the STAGING project. It is applied by
-- hand only, and only when the owner asks for it. It is NOT part of the
-- automatic migration path.
--
-- What it does
-- ------------
--   * restores the default Supabase privileges on the twelve financial
--     tables: anon and authenticated hold every privilege again, exactly as
--     they did before 0054.
--
-- WARNING
-- -------
-- The state restored here is the defect 0054 fixed. Rolling back puts it
-- back:
--
--   * anon holds SELECT, INSERT, UPDATE and DELETE on
--     public.ledger_entries, public.merchant_payables,
--     public.merchant_payouts, public.commission_records and the rest.
--     Row-level security stops the rows from being read or written, but the
--     grants themselves are wrong: any later change to a policy could expose
--     the financial ledger to the public.
--   * authenticated holds INSERT, UPDATE and DELETE on the financial tables.
--     Only the policies and the append-only trigger stand between a signed-
--     in customer and the money records.
--
-- Keeping the fixed privileges is safer. If the financial tables are not
-- used by the application yet, the right answer is normally to do nothing
-- at all.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any row, table, policy or function.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0054_payment_table_privileges.rollback.sql
--   commit;

grant all on
  public.gokeya_financial_settings,
  public.payment_providers,
  public.provider_capabilities,
  public.payment_attempts,
  public.order_merchants,
  public.discount_allocations,
  public.commission_records,
  public.merchant_payables,
  public.merchant_payouts,
  public.ledger_entries,
  public.payment_disputes,
  public.payment_reconciliation_records
to anon, authenticated, service_role;
