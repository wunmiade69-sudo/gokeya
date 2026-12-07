-- 0062_payment_privilege_hardening.rollback.sql
-- Manual rollback for 0062_payment_privilege_hardening.sql.
--
-- This reverses the privilege fix on the STAGING project. It is applied by
-- hand only, and only when the owner asks for it. It is NOT part of the
-- automatic migration path.
--
-- What it does
-- ------------
--   * restores the default Supabase privileges on the four tables that 0062
--     closed: anon and authenticated hold every privilege on payment_intents,
--     refunds, payment_checkout_attempts and refund_items again, exactly as
--     they did before 0062.
--   * removes the read policies that 0062 added to payment_intents, refunds
--     and refund_items.
--
-- WARNING
-- -------
-- The state restored here is the defect 0062 fixed. Rolling back puts it
-- back:
--
--   * anon holds SELECT, INSERT, UPDATE and DELETE on
--     public.payment_intents and public.refunds. Row-level security stops
--     the rows from being read or written, but the grants themselves are
--     wrong: any later change to a policy could expose a payment intent or
--     a refund to the public.
--   * authenticated holds INSERT, UPDATE and DELETE on
--     public.payment_checkout_attempts. That table is the idempotency record
--     that decides whether a repeated checkout attempt starts a second charge
--     or replays the first one. Leaving it writable by a signed-in customer
--     is the privilege in this list that could have caused a double charge.
--   * authenticated holds INSERT, UPDATE and DELETE on
--     public.refund_items, which would let a customer rewrite the line items
--     of a refund.
--   * the raw provider payload and the customer payment link become readable
--     by any signed-in person.
--
-- Keeping the fixed privileges is safer. If the payment tables are not used
-- by the application yet, the right answer is normally to do nothing at all.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any row, table, function or column.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0062_payment_privilege_hardening.rollback.sql
--   commit;

-- -----------------------------------------------------------------------------
-- The read policies that 0062 added
-- -----------------------------------------------------------------------------

drop policy if exists "staff can read payment intents" on public.payment_intents;
drop policy if exists "customers can read their own payment intents" on public.payment_intents;
drop policy if exists "store owners can read their payment intents" on public.payment_intents;

drop policy if exists "staff can read refunds" on public.refunds;
drop policy if exists "customers can read their own refunds" on public.refunds;
drop policy if exists "store owners can read refunds on their orders" on public.refunds;

drop policy if exists "staff can read refund items" on public.refund_items;
drop policy if exists "customers can read their own refund items" on public.refund_items;
drop policy if exists "store owners can read their refund items" on public.refund_items;

-- -----------------------------------------------------------------------------
-- The default Supabase privileges
-- -----------------------------------------------------------------------------

grant all on
  public.payment_intents,
  public.refunds,
  public.payment_checkout_attempts,
  public.refund_items
to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Note
-- -----------------------------------------------------------------------------
-- This rollback was written but NOT executed against any database. There is
-- no psql path to the staging project from this environment, and the owner
-- must review it before it is run.
