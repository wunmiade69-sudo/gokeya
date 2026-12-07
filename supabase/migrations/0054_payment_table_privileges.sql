-- 0054_payment_table_privileges.sql
-- A security fix: the financial tables were created with the default
-- Supabase privileges, which grant EVERY privilege on a new public table to
-- anon, authenticated and service_role.
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0054_payment_table_privileges.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0049 created twelve financial tables and then granted the
-- privileges it wanted:
--
--   grant select on public.ledger_entries to authenticated;
--   ...
--
-- But a GRANT only adds privileges. It never removes the ones the table
-- already inherited, so after 0049 every one of the twelve tables still
-- carried:
--
--   anon          SELECT INSERT UPDATE DELETE ...
--   authenticated SELECT INSERT UPDATE DELETE ...
--
-- Row-level security was enabled on all twelve tables, so a row that the
-- policies do not cover still returned no rows. That is not the same as
-- having no access:
--
--   * anon held SELECT on public.ledger_entries, the append-only financial
--     ledger. The only SELECT policy is for store owners, so anon read
--     nothing, but the grant itself was wrong and any later policy change
--     would have exposed the ledger to the public.
--   * anon and authenticated held INSERT, UPDATE and DELETE on the ledger,
--     the payables, the commission records and the rest. The append-only
--     trigger and the policies were the only things standing between the
--     public and the financial records.
--   * The tables were created with the default privileges, so the defaults
--     would have applied again to any future table in the same shape.
--
-- The fix
-- --------
-- The privileges are now stated explicitly, in the smallest form that
-- still works:
--
--   anon          SELECT only on the three catalogue tables that a
--                 customer needs before signing in: the financial settings,
--                 the provider registry and the capability registry.
--                 Nothing at all on the nine tables that hold money.
--
--   authenticated SELECT on the financial tables, where the row-level
--                 policies decide which rows a person may see: a customer
--                 sees their own, a store owner sees their own, staff see
--                 what their role allows. Write privileges only on the two
--                 tables a senior staff member administers (the provider
--                 registry and the capability registry), where the policy
--                 already demands super_admin and MFA.
--
--   service_role  Everything. The Edge Functions write these tables.
--
-- No row is changed, no policy is changed, no function is changed and no
-- money moves. This migration only removes privileges that were never
-- meant to exist.
--
-- Why the write privileges stay on payment_providers and
-- provider_capabilities
-- ------------------------------------------------------------------
-- The admin portal switches a provider on and off and records what the
-- provider is known to support. Those two tables carry the policy
-- "staff manage ...", which requires is_staff('super_admin'), and
-- is_staff() itself requires an active account at assurance level aal2
-- (MFA). Removing the table privilege would silently break the admin
-- portal, and keeping it without the policy would be the opposite of safe.
-- The policy is the control; the privilege only allows the control to be
-- reached.

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------

-- The catalogue a customer may read before signing in.
revoke all on public.gokeya_financial_settings from anon;
revoke all on public.payment_providers from anon;
revoke all on public.provider_capabilities from anon;
grant select on public.gokeya_financial_settings to anon;
grant select on public.payment_providers to anon;
grant select on public.provider_capabilities to anon;

-- The tables that hold money: an anonymous visitor has no access at all.
revoke all on
  public.payment_attempts,
  public.order_merchants,
  public.discount_allocations,
  public.commission_records,
  public.merchant_payables,
  public.merchant_payouts,
  public.ledger_entries,
  public.payment_disputes,
  public.payment_reconciliation_records
from anon;

-- ---------------------------------------------------------------------------
-- authenticated
-- ---------------------------------------------------------------------------

-- Read access to the financial tables. The row-level policies decide which
-- rows a signed-in person may see; the privilege only allows the request
-- to reach the policies.
grant select on
  public.payment_attempts,
  public.order_merchants,
  public.discount_allocations,
  public.commission_records,
  public.merchant_payables,
  public.merchant_payouts,
  public.ledger_entries,
  public.payment_disputes,
  public.payment_reconciliation_records
to authenticated;

-- No signed-in customer, store owner or member of staff may write the
-- financial tables directly. The Edge Functions write them as the service
-- role, and the financial settings are changed by the service role too.
revoke insert, update, delete on
  public.payment_attempts,
  public.order_merchants,
  public.discount_allocations,
  public.commission_records,
  public.merchant_payables,
  public.merchant_payouts,
  public.ledger_entries,
  public.payment_disputes,
  public.payment_reconciliation_records,
  public.gokeya_financial_settings
from authenticated;

-- The two tables a senior staff member administers. The privilege is
-- granted; the policy decides who may use it, and the policy demands
-- super_admin with MFA.
grant insert, update, delete on
  public.payment_providers,
  public.provider_capabilities
to authenticated;

-- ---------------------------------------------------------------------------
-- service_role
-- ---------------------------------------------------------------------------

-- The Edge Functions own the writes.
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
to service_role;
