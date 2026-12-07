-- 0062_payment_privilege_hardening.sql
-- A security fix: the grants on the four oldest payment tables were never
-- stated, so they still carried the default Supabase privileges.
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0062_payment_privilege_hardening.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0054 stated the privileges for the twelve tables that 0049
-- created. It did not cover the four tables that surround them:
--
--   payment_intents         created before 0049, so 0054 never listed it
--   refunds                 created before 0049, so 0054 never listed it
--   payment_checkout_attempts created by 0056, after 0054 had run
--   refund_items            created by 0058, after 0054 had run
--
-- Every table in public inherits the default Supabase privileges, which
-- grant anon and authenticated SELECT, INSERT, UPDATE, DELETE, TRUNCATE,
-- REFERENCES and TRIGGER. Because 0054 never revoked them, the live grants
-- were:
--
--   anon          every privilege on payment_intents and refunds
--   authenticated every privilege on payment_intents, refunds,
--                  payment_checkout_attempts and refund_items
--
-- Row-level security was enabled on all four tables, and none of them had
-- a single policy, so the tables returned no rows and refused every write.
-- Nothing has leaked today. But that is the wrong reason to be safe:
--
--   * The grant is the thing that is wrong. A GRANT only adds privileges, so
--     the default privileges were still there, and any future policy that
--     was written without care would have opened payment_intents and
--     refunds to the public in one line.
--   * payment_checkout_attempts is the idempotency record. It decides
--     whether a repeated checkout attempt starts a second charge or replays
--     the first one. Leaving INSERT and UPDATE in the hands of every
--     signed-in customer is the one privilege in this list that could have
--     caused a double charge.
--   * refund_items is the line-by-line record of an item refund. Leaving it
--     writable by a customer would have let a customer rewrite what was
--     refunded.
--
-- The fix
-- --------
--   anon          No access at all on the four tables.
--   authenticated Read only, and only the columns that are safe to show a
--                 customer or a store owner. The raw provider payloads and
--                 the customer payment link are service-role only:
--                   payment_intents  no provider_payload, no payment_link
--                   refunds          no provider_payload
--   service_role  Everything. The Edge Functions write these tables.
--
-- The read is also given a row-level policy, because a grant without a
-- policy reads nothing. Before this migration the admin refund queue and
-- the admin payment-intent list were silently empty, and the store order
-- screen could not show a payment status. The policies below give:
--
--   * staff with MFA (is_staff()) every row;
--   * a customer the rows of their own orders;
--   * a store owner the rows of the orders their store is part of.
--
-- The column grants deliberately exclude provider_payload and payment_link.
-- The raw provider payload can carry the customer's own payment details and
-- the payment link is a customer secret; neither belongs in a store owner's
-- browser, and the screens that show them already read them through the
-- verified receipt and payment-status functions.
--
-- One web call site was updated with this migration: web/admin-dashboard.js
-- asked for refunds with select=* , which a column grant would refuse
-- because it would include provider_payload. It now asks for the columns it
-- actually renders.
--
-- No row is changed, no amount moves and no payment state changes.

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------

-- An anonymous visitor has no access to any of the four tables. The
-- catalogue tables that the storefront needs (payment_providers,
-- provider_capabilities and gokeya_financial_settings) keep the SELECT
-- that 0054 gave them.
revoke all on
  public.payment_intents,
  public.refunds,
  public.payment_checkout_attempts,
  public.refund_items
from anon;

-- ---------------------------------------------------------------------------
-- authenticated
-- ---------------------------------------------------------------------------

-- The checkout-attempt table is the idempotency record and is used by the
-- SECURITY DEFINER functions only. No client reads it and no client may
-- write it.
revoke all on public.payment_checkout_attempts from authenticated;

-- The other three tables are read-only for a signed-in person.
revoke insert, update, delete, truncate, references, trigger on
  public.payment_intents,
  public.refunds,
  public.refund_items
from authenticated;

-- The column grants. The raw provider payload and the customer payment
-- link are deliberately absent.
revoke select on public.payment_intents from authenticated;
grant select (
  payment_intent_id,
  order_id,
  provider,
  provider_reference,
  amount_kobo,
  currency,
  status,
  created_at,
  updated_at,
  provider_transaction_id,
  reconciliation_status,
  last_reconciled_at,
  refunded_kobo,
  country_code,
  customer_country,
  provider_fee_kobo,
  provider_currency,
  exchange_rate,
  attempt_count,
  receipt_number,
  paid_at
) on public.payment_intents to authenticated;

revoke select on public.refunds from authenticated;
grant select (
  refund_id,
  order_id,
  payment_intent_id,
  amount_kobo,
  reason,
  status,
  provider_refund_id,
  requested_by,
  requested_at,
  updated_at,
  last_error,
  order_merchant_id,
  idempotency_key,
  currency,
  decided_by,
  decision_reason,
  provider_fee_refunded_kobo,
  refund_type
) on public.refunds to authenticated;

-- Every column of refund_items is safe to show.
revoke select on public.refund_items from authenticated;
grant select on public.refund_items to authenticated;

-- ---------------------------------------------------------------------------
-- service_role
-- ---------------------------------------------------------------------------

-- The Edge Functions own the writes.
grant all on
  public.payment_intents,
  public.refunds,
  public.payment_checkout_attempts,
  public.refund_items
to service_role;

-- ---------------------------------------------------------------------------
-- The row-level policies
-- ---------------------------------------------------------------------------
-- A grant without a policy reads nothing, so the read needs a policy. The
-- three tables keep row-level security enabled; the policies below decide
-- which rows each person may see.

-- payment_intents ------------------------------------------------------------

drop policy if exists "staff can read payment intents" on public.payment_intents;
create policy "staff can read payment intents"
  on public.payment_intents for select to authenticated
  using (public.is_staff());

drop policy if exists "customers can read their own payment intents" on public.payment_intents;
create policy "customers can read their own payment intents"
  on public.payment_intents for select to authenticated
  using (exists (
    select 1 from public.orders o
     where o.order_id = payment_intents.order_id
       and o.customer_user_id = auth.uid()
  ));

drop policy if exists "store owners can read their payment intents" on public.payment_intents;
create policy "store owners can read their payment intents"
  on public.payment_intents for select to authenticated
  using (exists (
    select 1 from public.order_merchants om
      join public.merchants m on m.merchant_id = om.merchant_id
     where om.order_id = payment_intents.order_id
       and m.owner_user_id = auth.uid()
  ));

-- refunds --------------------------------------------------------------------

drop policy if exists "staff can read refunds" on public.refunds;
create policy "staff can read refunds"
  on public.refunds for select to authenticated
  using (public.is_staff());

drop policy if exists "customers can read their own refunds" on public.refunds;
create policy "customers can read their own refunds"
  on public.refunds for select to authenticated
  using (exists (
    select 1 from public.orders o
     where o.order_id = refunds.order_id
       and o.customer_user_id = auth.uid()
  ));

drop policy if exists "store owners can read refunds on their orders" on public.refunds;
create policy "store owners can read refunds on their orders"
  on public.refunds for select to authenticated
  using (exists (
    select 1 from public.order_merchants om
      join public.merchants m on m.merchant_id = om.merchant_id
     where m.owner_user_id = auth.uid()
       and (
         (refunds.order_merchant_id is not null
              and om.order_merchant_id = refunds.order_merchant_id)
         or (refunds.order_merchant_id is null
              and om.order_id = refunds.order_id)
       )
  ));

-- refund_items ---------------------------------------------------------------
-- The refund table already carries the scoping, so the line items follow it.

drop policy if exists "staff can read refund items" on public.refund_items;
create policy "staff can read refund items"
  on public.refund_items for select to authenticated
  using (public.is_staff());

drop policy if exists "customers can read their own refund items" on public.refund_items;
create policy "customers can read their own refund items"
  on public.refund_items for select to authenticated
  using (exists (
    select 1 from public.refunds r
     where r.refund_id = refund_items.refund_id
  ));

drop policy if exists "store owners can read their refund items" on public.refund_items;
create policy "store owners can read their refund items"
  on public.refund_items for select to authenticated
  using (exists (
    select 1 from public.refunds r
     where r.refund_id = refund_items.refund_id
  ));
