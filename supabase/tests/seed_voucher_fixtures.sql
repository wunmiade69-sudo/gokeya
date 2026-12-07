-- STAGING ONLY — voucher audit fixtures.
--
-- tool/test_voucher_flow.mjs proves that the server refuses a voucher that
-- belongs to another store and a voucher the customer has already used.
-- Both cases need a fixture that lives outside the test run, so they are
-- created here instead of by hand. The script is idempotent: running it twice
-- leaves the same rows.
--
-- The fixtures are deliberately obvious QA data. They are never enabled in
-- production, and nothing here writes to a customer-visible record beyond the
-- staging test accounts named below.
--
-- Apply with service-role privileges:
--   select ... from supabase/tests/seed_voucher_fixtures.sql
--
-- Clean up with:
--   supabase/tests/reset_audit_fixtures.sql

/* ------------------------------------------------------------------ */
/* 1. A second store, owned by the staging customer account.            */
/* ------------------------------------------------------------------ */
insert into public.merchants (
  merchant_id, owner_user_id, store_slug, display_name, category, state, lga,
  verification_status, delivery_enabled, pickup_enabled,
  default_delivery_fee_kobo
) values (
  '77777777-7777-4777-8777-777777777777',
  'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e',
  null,
  'GOKEYA audit second store',
  'fashion',
  'Lagos',
  'Ikeja',
  'draft',
  true,
  true,
  0
)
on conflict (merchant_id) do update set
  display_name = excluded.display_name,
  verification_status = excluded.verification_status;

/* ------------------------------------------------------------------ */
/* 2. A voucher that belongs to that second store.                     */
/*    A shopper in the approved store must not be able to use it.       */
/* ------------------------------------------------------------------ */
insert into public.merchant_coupons (
  coupon_id, merchant_id, code, name, description, discount_type,
  discount_value, min_purchase_kobo, per_customer_limit, applies_to,
  starts_at, expires_at, is_active, usage_count, created_by
) values (
  '88888888-8888-4888-8888-888888888888',
  '77777777-7777-4777-8777-777777777777',
  'QAWRONGSTORE',
  'Audit voucher from another store',
  'Created by the GOKEYA voucher audit suite.',
  'percentage',
  5000,
  0,
  1,
  'store',
  now(),
  now() + interval '7 days',
  true,
  0,
  'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e'
)
on conflict (coupon_id) do update set
  is_active = true,
  expires_at = now() + interval '7 days';

/* ------------------------------------------------------------------ */
/* 3. A voucher the customer has already used.                         */
/*    It belongs to the approved staging store and is redeemed against   */
/*    a fixture order, so the server refuses a second use.              */
/* ------------------------------------------------------------------ */
insert into public.merchant_coupons (
  coupon_id, merchant_id, code, name, description, discount_type,
  discount_value, min_purchase_kobo, per_customer_limit, applies_to,
  starts_at, expires_at, is_active, usage_count, created_by
) values (
  '99999999-9999-4999-8999-999999999999',
  '4995bb0d-3d52-4049-b31e-b36bc889a8c0',
  'QAREUSED',
  'Audit voucher already used by this customer',
  'Created by the GOKEYA voucher audit suite.',
  'percentage',
  1000,
  0,
  1,
  'store',
  now(),
  now() + interval '7 days',
  true,
  1,
  '3622828b-cf20-4f73-b763-76adcdc23985'
)
on conflict (coupon_id) do update set
  is_active = true,
  usage_count = 1,
  expires_at = now() + interval '7 days';

insert into public.orders (
  order_id, public_reference, merchant_id, customer_user_id, customer_full_name,
  customer_phone, customer_email, fulfilment_method, subtotal_kobo,
  delivery_fee_kobo, paxi_fee_kobo, total_kobo, status
) values (
  '66666666-6666-4666-8666-666666666666',
  'QA-AUDIT-FIXTURE-0001',
  '4995bb0d-3d52-4049-b31e-b36bc889a8c0',
  'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e',
  'GOKEYA Audit Customer',
  '08000000000',
  'paxitest2026@gmail.com',
  'pickup',
  1200000,
  0,
  0,
  1200000,
  'pending_payment'
)
on conflict (order_id) do update set
  status = 'pending_payment',
  updated_at = now();

insert into public.coupon_redemptions (
  redemption_id, coupon_id, order_id, customer_user_id, customer_email,
  customer_phone, discount_applied_kobo
) values (
  '9c245060-a995-4a11-9492-7d351dd9e4e5',
  '99999999-9999-4999-8999-999999999999',
  '66666666-6666-4666-8666-666666666666',
  'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e',
  'paxitest2026@gmail.com',
  '08000000000',
  120000
)
on conflict (redemption_id) do nothing;

select 'voucher fixtures seeded' as status;
