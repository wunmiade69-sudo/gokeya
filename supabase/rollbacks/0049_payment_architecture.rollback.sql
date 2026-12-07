-- 0049_payment_architecture.rollback.sql
-- Manual rollback for 0049_payment_architecture.sql.
--
-- This reverses the multi-provider payment architecture on the STAGING
-- project. It is applied by hand only, and only when the owner asks for it.
-- It is NOT part of the automatic migration path.
--
-- What it does
-- ------------
--   * drops the twelve new financial tables;
--   * drops the five new functions and the ledger guard trigger;
--   * removes the nineteen new RLS policies;
--   * removes the new columns from payment_intents, order_items, refunds
--     and processed_webhook_events;
--   * restores the UNIQUE constraint on payment_intents(order_id) that
--     0049 removed so that a retry could be recorded.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record. The
--     pre-existing tables are untouched apart from the columns and the
--     constraint listed above.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not delete data that was created while the architecture was
--     live. Before running it, export public.ledger_entries,
--     public.merchant_payables, public.merchant_payouts,
--     public.commission_records, public.discount_allocations,
--     public.order_merchants and public.payment_attempts if the owner wants
--     to keep the audit trail.
--
-- WARNING
-- -------
-- The UNIQUE constraint on payment_intents(order_id) can only be restored if
-- no order currently has more than one payment intent. If a retry was
-- recorded while the architecture was live, the constraint statement below
-- will fail and the rollback will stop there. In that case, delete or merge
-- the duplicate payment intents deliberately first — do not force it.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0049_payment_architecture.rollback.sql
--   commit;

-- ===========================================================================
-- 1. Functions
-- ===========================================================================

revoke all on function public.gokeya_build_order_receipt(uuid) from public, anon, authenticated, service_role;
revoke all on function public.get_public_order_receipt(text, text) from public, anon, authenticated, service_role;
revoke all on function public.get_order_receipt(text) from public, anon, authenticated, service_role;
revoke all on function public.get_merchant_financial_summary(uuid) from public, anon, authenticated, service_role;
revoke all on function public.get_available_payment_methods(text, text) from public, anon, authenticated, service_role;
revoke all on function public.get_financial_rules() from public, anon, authenticated, service_role;

drop function if exists public.gokeya_build_order_receipt(uuid);
drop function if exists public.get_public_order_receipt(text, text);
drop function if exists public.get_order_receipt(text);
drop function if exists public.get_merchant_financial_summary(uuid);
drop function if exists public.get_available_payment_methods(text, text);
drop function if exists public.get_financial_rules();

-- ===========================================================================
-- 2. The ledger guard
-- ===========================================================================

drop trigger if exists ledger_entries_append_only on public.ledger_entries;
revoke all on function public.gokeya_ledger_is_append_only() from public, anon, authenticated, service_role;
drop function if exists public.gokeya_ledger_is_append_only();

-- ===========================================================================
-- 3. Policies
-- ===========================================================================

drop policy if exists "anyone can read the financial settings" on public.gokeya_financial_settings;
drop policy if exists "anyone can read the payment providers" on public.payment_providers;
drop policy if exists "staff manage the payment providers" on public.payment_providers;
drop policy if exists "anyone can read the provider capabilities" on public.provider_capabilities;
drop policy if exists "staff manage the provider capabilities" on public.provider_capabilities;
drop policy if exists "customers can read their payment attempts" on public.payment_attempts;
drop policy if exists "store owners can read their payment attempts" on public.payment_attempts;
drop policy if exists "customers can read their order sub-orders" on public.order_merchants;
drop policy if exists "store owners can read their order sub-orders" on public.order_merchants;
drop policy if exists "customers can read their discount allocations" on public.discount_allocations;
drop policy if exists "store owners can read their discount allocations" on public.discount_allocations;
drop policy if exists "customers can read their commission records" on public.commission_records;
drop policy if exists "store owners can read their commission records" on public.commission_records;
drop policy if exists "store owners can read their payables" on public.merchant_payables;
drop policy if exists "store owners can read their payouts" on public.merchant_payouts;
drop policy if exists "store owners can read their ledger" on public.ledger_entries;
drop policy if exists "customers can read their disputes" on public.payment_disputes;
drop policy if exists "staff read the payment disputes" on public.payment_disputes;
drop policy if exists "staff read the reconciliation records" on public.payment_reconciliation_records;

-- ===========================================================================
-- 4. The new tables
-- ===========================================================================

drop table if exists public.payment_reconciliation_records;
drop table if exists public.payment_disputes;
drop table if exists public.ledger_entries;
drop table if exists public.merchant_payables;
drop table if exists public.merchant_payouts;
drop table if exists public.commission_records;
drop table if exists public.discount_allocations;
drop table if exists public.order_merchants;
drop table if exists public.payment_attempts;
drop table if exists public.provider_capabilities;
drop table if exists public.payment_providers;
drop table if exists public.gokeya_financial_settings;

-- ===========================================================================
-- 5. The added columns
-- ===========================================================================

alter table public.processed_webhook_events
  drop column if exists signature_verified,
  drop column if exists payload,
  drop column if exists received_at;

alter table public.refunds
  drop column if exists order_merchant_id,
  drop column if exists idempotency_key,
  drop column if exists currency,
  drop column if exists decided_by,
  drop column if exists decision_reason,
  drop column if exists provider_fee_refunded_kobo;

alter table public.order_items
  drop column if exists order_merchant_id,
  drop column if exists original_unit_price_kobo,
  drop column if exists discount_kobo,
  drop column if exists variant_name,
  drop column if exists image_url,
  drop column if exists merchant_funded_kobo,
  drop column if exists platform_funded_kobo;

alter table public.payment_intents
  drop column if exists country_code,
  drop column if exists customer_country,
  drop column if exists provider_fee_kobo,
  drop column if exists provider_currency,
  drop column if exists exchange_rate,
  drop column if exists attempt_count,
  drop column if exists receipt_number,
  drop column if exists paid_at;

-- ===========================================================================
-- 6. Restore the one payment intent per order constraint
-- ===========================================================================

drop index if exists public.payment_intents_order_idx;

do $$
begin
  if exists (
    select 1 from public.payment_intents
    group by order_id having count(*) > 1
  ) then
    raise exception
      'Cannot restore payment_intents_order_id_key: at least one order has more than one payment intent. Merge or delete the duplicates deliberately first.';
  end if;
end;
$$;

alter table public.payment_intents
  add constraint payment_intents_order_id_key unique (order_id);
