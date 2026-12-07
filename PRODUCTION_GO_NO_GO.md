# Paxi Commerce production go/no-go

Current disposition: **NO-GO for paid advertising and live payments.** This reflects missing account deployment, owner-approved business policies and incomplete operational workflows, not a claim that the code changes are fully validated in production.

| Gate | Current status | Evidence / next action |
|---|---|---|
| Customer-facing website source | Implemented in release candidate | Deploy on Cloudflare Pages and test live custom domain |
| Server-rendered home/store/product routes | Local smoke test passed | Verify Pages Functions on deployed domain and in Search Console |
| Sale price display | Source updated; website smoke test passed | Run Flutter tests and compare UI total to server charge |
| Merchant self-approval RLS | **Applied (migration 0013)** | **Verify direct API denial on staging** |
| Public catalogue scope | **Applied (migration 0013)** | **Verify only approved merchants + active/in-stock products are public** |
| Checkout delivery/pickup and totals | Source updated | Run sandbox tests with delivery on/off, pickup on/off and altered requests |
| Flutterwave webhook signature and verification | Source updated; idempotency added | Test valid/invalid hash, duplicate events, amount/ref/currency mismatch |
| Flutterwave amount precision | Source guarded for integer NGN v3 amounts | Test whole-naira success and fractional-naira rejection in sandbox |
| Refund workflow | Backend initiation/reconciliation + atomic settlement + side effects (coupon/referral/stock) | Build protected staff UI; test partial/full refund and final provider status in sandbox |
| KYC reviewer console | **Private evidence storage added (migration 0020)** | Implement protected MFA staff workflow for case review |
| Notification delivery | **Worker deployed (send-notification Edge Function)** | Configure provider credentials (Resend, Twilio, Meta WhatsApp); schedule pg_cron |
| Native checkout abuse protection | Incomplete | Add durable server-side rate limits and abuse monitoring |
| Quantity inventory reservation | **Implemented (migration 0018)** | Test concurrent reservation, expiry cleanup, overselling prevention |
| Legal and support pages | Placeholders | Supply Paxi-approved company, privacy, terms, delivery/returns and support content |
| Real merchants/products | Not configured | Approve pilot merchant and publish real listings |
| Cloudflare staging preview | **Deployed** | `https://997ee135.paxi-commerce-live-test.pages.dev`; preview-only Supabase config. Production domain/DNS/env vars are not configured. |
| Supabase schema / Edge Functions | **Deployed to test project (migrations 0001–0022, 6 functions)** | Migrations 0001–0022 applied; 6 functions active on `ychrpqszowkdaywtfmca`; Flutterwave/Turnstile/Notification secrets and auth SMTP remain unconfigured. |
| Cloudflare production deployment/domain | Not done | Keep preview for testing; production deployment, custom domain, DNS and production env vars require owner approval. |
| Flutter build/test | Not run | Run Flutter SDK checks and release build |
| Browser/device E2E | Not run | Test customer and merchant journeys on Android/desktop browsers |
| Ads measurement | Consent-gated code added; no IDs configured | Verify consent, events, dedupe and confirmed-purchase attribution |
| Monitoring/operations | Incomplete | Schedule reconciliation, alerts and assign payment/order support owner |
| Connected backend identity | **RESOLVED** | Project `ychrpqszowkdaywtfmca` confirmed as staging; migrations 0001–0022 applied; 6 Edge Functions active. |
| Cloudflare Pages account | **RESOLVED** | Preview project `paxi-commerce-live-test` created and deployed. |
| Coupons and referrals | **Implemented (migrations 0016, 0017)** | Server-side validation, atomic redemption, referral attribution, commission lifecycle (PENDING→ELIGIBLE→APPROVED→PAID), REVERSED/REJECTED, audit ledger. |
| Merchant web dashboard | **Implemented (merchant-dashboard/)** | Browser-based dashboard with store, products, orders, coupons, referrals, analytics, settings. |
| Notification delivery | **Worker deployed** | Templates, provider configs, claim/record delivery RPCs, Resend/Twilio/Meta WhatsApp support. |
| Automated checkout abuse controls | Incomplete | Turnstile covers browser checkout; durable native checkout and public lookup rate limits not present. |
| Quantity inventory reservation | **Implemented** | Stock quantity, reserved quantity, TTL reservations, atomic confirm/release, pg_cron cleanup. |

## Go-live rule

Change this disposition to **GO** only after all critical/security/payment/legal/operations gates are evidenced as passed in staging, the production deployment is verified, real payment settlement and refund paths are confirmed, and the person responsible for daily orders/support is ready. Do not mark a gate passed solely because code exists or a mocked test succeeds.

## Current audit evidence (2026-11-26)

The Supabase project `ychrpqszowkdaywtfmca` (eu-west-1) has migrations 0001–0022 applied and 6 Edge Functions active: `create-flutterwave-payment`, `flutterwave-webhook`, `reconcile-flutterwave-payments`, `reconcile-flutterwave-refunds`, `refund-flutterwave`, `send-notification`, `upload-product-image`. The Cloudflare Pages preview `paxi-commerce-live-test` is deployed at `https://997ee135.paxi-commerce-live-test.pages.dev`. Website smoke tests and JS syntax checks pass.

**Major additions since last audit:**
- Migrations 0015–0022: RLS policy fixes, coupon system, referral commission system, inventory stock reservation, notification delivery support, identity evidence storage, webhook idempotency, order discount columns.
- Premium motion design: GSAP, ScrollTrigger, Lenis, custom CSS animations (cinematic entrance, scroll reveals, magnetic buttons, stagger animations).
- Merchant web dashboard: Complete browser-based dashboard (store, products, orders, coupons, referrals, analytics, settings).
- Edge Functions updated: checkout with stock reservation, coupon/referral discounts, webhook idempotency, reconciliation with stock/referral handling, refund with side effects.
- Upload product image Edge Function.