# Paxi Commerce repository audit

Audit date: 2026-11-26 (updated with major feature completion)

## Repository findings

- **Frontend (web/):** Cloudflare Pages storefront with SSR home/store/product, SPA cart/checkout/order-track. Pages Functions for API routes. Premium motion design with GSAP, ScrollTrigger, Lenis, custom CSS animations.
- **Merchant web dashboard (merchant-dashboard/):** Browser-based dashboard with store settings, product management, order management, coupons, referrals, analytics, settings. Cloudflare Pages deployable.
- **Merchant application (lib/):** Flutter/Dart app with GoRouter, Riverpod, supabase_flutter. Email OTP auth, merchant profile/KYC, product/catalogue management, fulfilment settings, merchant orders, storefront browsing, payment checkout. Aggregate admin metrics page.
- **Backend contract:** Supabase migrations 0001–0022 define auth/profile, merchants/KYC, catalog, orders/payments, admin/fees, fulfilment, image storage, notification outbox, reconciliation/refunds, public catalogue RPCs, merchant self-approval hardening, **coupon system, referral commission system, inventory stock reservation, notification delivery support, identity evidence storage, webhook idempotency, order discount columns**.
- **Edge Functions (7 deployed):** `create-flutterwave-payment`, `flutterwave-webhook`, `reconcile-flutterwave-payments`, `reconcile-flutterwave-refunds`, `refund-flutterwave`, `send-notification`, `upload-product-image`.
- **Environment/deployment:** Cloudflare Pages preview deployed for web storefront. Merchant dashboard ready for deployment. Supabase staging project configured with all migrations and functions.
- **Tests:** Flutter unit tests in `test/`; `tool/website_smoke_test.mjs` exercises mocked SSR routes. No coupon/referral/inventory tests or real integration/E2E tests yet.

## Connected backend comparison

The Supabase project `ychrpqszowkdaywtfmca` (eu-west-1) has **migrations 0001–0022 applied** and **7 Edge Functions active**. This matches the repository contract. The Cloudflare Pages preview `paxi-commerce-live-test` is deployed at `https://997ee135.paxi-commerce-live-test.pages.dev`.

Security advisor findings: 5 public RPCs flagged as SECURITY DEFINER callable by `anon` (intended — they are public catalogue endpoints). 2 tables (`admin_audit_events`, `notification_outbox`) had RLS enabled but no policies — **FIXED by migration 0015**.

## Gaps found against the production directive

- ~~Merchant web console and staff KYC/refund operations UI are absent~~ — **IMPLEMENTED (merchant-dashboard/)**
- ~~Merchant coupon and referral campaign/commission infrastructure is absent~~ — **IMPLEMENTED (migrations 0016, 0017)**
- ~~Notification outbox records exist, but a delivery/retry worker is absent~~ — **IMPLEMENTED (migration 0019, send-notification Edge Function)**
- ~~Durable checkout/order-lookup rate limiting and quantity-level inventory reservation are absent~~ — **INVENTORY IMPLEMENTED (migration 0018); RATE LIMITING PENDING**
- Wishlist and customer account/order-history web routes are absent; public tracking is reference-plus-phone based.
- Legal/support pages intentionally remain owner-content placeholders.
- No product imagery is stored in this repository; product images must come from approved merchant records.
- **Flutter app provider caching issues** (account state survives sign-out, checkout not idempotent, cached totals vs server totals) — documented in subagent review.

## Implementation checklist

- [x] Inspect existing architecture, code, migration files, functions, tests, environment examples, and launch documentation.
- [x] Inspect connected Supabase project, Cloudflare Pages projects, and integration availability read-only.
- [x] Run the available website smoke test and JavaScript syntax checks.
- [x] Document a reusable code-level visual system and add mobile navigation/responsive product details.
- [x] Confirm the intended Supabase project reference and staging access; its initial migration history and public schema were empty.
- [x] Apply migrations `0001`–`0013` to the confirmed new staging project and verify the resulting schema.
- [x] Add and apply `0014_restrict_security_definer_rpc.sql`; verify API-role execute privileges on every current security-definer routine.
- [x] Deploy the five existing Edge Functions with JWT verification enabled for customer checkout/refund and custom authorization retained for webhook/reconciliation.
- [x] Create a Cloudflare Pages project and deploy a preview from `web/`.
- [x] Probe live preview routes and verify public configuration points to the confirmed Supabase project without returning secret fields.
- [x] Add coupon/referral schema and server-authoritative validation/calculation against the intended staging schema (migrations 0016, 0017).
- [x] Implement quantity reservation/release and notification delivery with provider-backed retry policy (migrations 0018, 0019).
- [x] Build protected merchant/staff browser workflows (merchant-dashboard/).
- [x] Configure a dedicated Cloudflare Pages staging project and validate routes and preview environment bindings.
- [x] Apply migrations 0015–0022 (RLS fixes, coupons, referrals, inventory, notifications, identity evidence, webhook idempotency, order discounts).
- [x] Deploy additional Edge Functions: `send-notification`, `upload-product-image`.
- [x] Update existing Edge Functions with stock reservation, coupon/referral discounts, webhook idempotency, reconciliation side effects.
- [ ] Run Flutter analysis/tests/build on a Flutter-enabled environment and run Supabase/Edge Function integration checks on staging.
- [ ] Obtain owner-approved policy/contact content, payment launch policy, and consent copy before live payments or advertising.
- [ ] Add durable rate limits for native checkout and public order lookup.
- [ ] Configure email/WhatsApp provider credentials (Resend, Twilio, Meta WhatsApp) in provider_configs table.
- [ ] Set up pg_cron jobs for: cleanup_expired_stock_reservations, cleanup_expired_identity_evidence, notification worker scheduling.
- [ ] Complete sandbox and live-like tests for merchant approval, product pricing, delivery/pickup, payments, webhook replay, failed payment, partial/full refunds, coupon/referral discounts, inventory reservation, and order tracking.
- [ ] Deploy merchant dashboard to Cloudflare Pages.