<<<<<<< HEAD
# Paxi Commerce implementation TODO

## Authentication and account ownership

- [x] Account registration collects full name, phone number, Gmail/email address, and username.
- [x] Supabase Auth sends a short-lived email ownership code through configured SMTP.
- [x] The app verifies the code with Supabase Auth and protects authenticated routes.
- [ ] Configure production Supabase Auth SMTP, redirect URLs, and rate limits.

## Merchant profile and manual KYC

- [x] A merchant can create one business profile with category, phone, business address, State, and LGA.
- [x] A merchant cannot sell or create payment-enabled checkout before manual verification.
- [x] KYC collects full name, phone, email, NIN or approved identity information, residential address, business motive, product sourcing, shipping plan, fulfilment time, and returns plan.
- [x] KYC states and restricted reviewer role are represented in Supabase.
- [x] Add private identity-evidence uploads to a protected Supabase Storage bucket (migration 0020).
- [ ] Add protected reviewer UI for case search, clarification messages, approve/reject/suspend, and audit history; current admin screen only shows aggregate metrics.
- [ ] Define and apply legal retention/deletion policy for NIN and identity evidence.

## Admin operations

- [x] Admin metrics RPC returns total/active users, approved merchants, pending KYC, and suspended merchants.
- [x] Admin dashboard renders aggregate metrics for authorized staff.
- [x] Add protected RPCs for searchable user, merchant, transaction, and KYC records.
- [x] Build a separate browser-based staff console for searchable users, merchants, transactions, and complete manual KYC evidence review (merchant-dashboard/).
- [x] Enforce admin AAL2/MFA in privileged RPCs.
- [ ] Build protected staff UI for refund initiation and KYC decisions; refund Edge Functions exist but no refund screen is included.

## Commerce

- [x] Add customer Cloudflare Pages website foundation with public marketplace, merchant store pages, product pages, checkout, and order lookup.
- [x] Add SEO metadata, structured data, canonical URLs, dynamic sitemap and robots route.
- [x] Add optional consent-gated Meta/GA4/Google Ads events; purchase events only after verified order lookup; add a consent-revocation control. Legal policy copy still requires Paxi approval.
- [x] Add Cloudflare Turnstile browser checkout gate (requires live keys and origin configuration).
- [x] Add migration 0013 for merchant self-approval RLS hardening and public catalogue RPCs.
- [x] Premium motion design upgrade: GSAP, ScrollTrigger, Lenis, custom CSS animations (web/styles.css, web/app.js).

- [x] Product catalog, categories, integer-kobo prices, and stock status foundation.
- [x] Product image uploads and product editing/archive flows.
- [ ] Merchant-controlled delivery zones and distance-based fee calculation (current release supports one default delivery fee and pickup/delivery enablement).
- [x] Customer storefront with SEO metadata, sitemap, and robots policy (public Cloudflare Pages site in `web/`; final legal/support text and live deployment still required).
- [x] Public storefront lookup by approved merchant slug.
- [x] Customer cart with merchant isolation and delivery/pickup checkout form.
- [x] Flutterwave hosted checkout Edge Function and webhook reconciliation foundation.
- [x] Order lifecycle UI (merchant dashboard orders page).
- [x] Flutterwave transaction verification, scheduled payment/refund reconciliation functions, and partial/full refund request foundations.
- [x] Merchant coupon engine: percentage/fixed discounts, custom codes, date ranges, usage limits, min purchase, max discount, product/category restrictions, store-wide coupons, atomic redemption (migration 0016).
- [x] Referral commission system: configurable campaigns, codes/links, attribution, PENDING→ELIGIBLE→APPROVED→PAID lifecycle, REVERSED/REJECTED, fraud prevention, audit ledger (migration 0017).
- [x] Inventory & atomic stock reservation: stock quantity, reserved quantity, TTL reservations, overselling prevention (migration 0018).
- [x] Webhook idempotency protection: processed_webhook_events table, check_and_mark_webhook_processed RPC (migration 0021).
- [x] Public order lookup requires the exact order reference and checkout phone number and returns status history without exposing the house address.
- [x] Configurable merchant defaults and per-product Paxi fee rules are calculated server-side and recorded on each order.
- [x] Server-side notification outbox records can be enqueued for email/WhatsApp/in-app events.
- [x] Notification delivery worker: templates, provider configs, claim/record delivery RPCs, Resend/Twilio/Meta WhatsApp support (migration 0019, send-notification Edge Function).
- [x] Identity evidence storage: private bucket, RLS policies, retention cleanup (migration 0020).
- [x] Coupon/referral discount columns on orders table (migration 0022).
- [x] Upload product image Edge Function.

## Production launch blockers (must complete before ads)

- [x] Apply migrations 0001–0022 in the confirmed staging Supabase project; verify internal function execution grants through SQL/API checks.
- [ ] Verify merchant self-approval denial with a real unprivileged test merchant account through direct API requests.
- [x] Add atomic quantity inventory reservation before high-volume campaigns (migration 0018).
- [ ] Configure `PUBLIC_WEB_ORIGIN`, `TURNSTILE_SECRET_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH`, `FLUTTERWAVE_REDIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NOTIFICATION_WORKER_TOKEN` as Supabase Edge Function secrets.
- [x] Configure preview Cloudflare Pages `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
- [ ] Configure Turnstile site/secret pair and exact `PUBLIC_WEB_ORIGIN` for the preview; add analytics IDs only after the privacy notice is approved.
- [x] Deploy a Cloudflare Pages live-test preview; production domain and Search Console submission remain outstanding.
- [ ] Replace the legal/support placeholders with approved company details, privacy policy, terms, delivery/returns policy and verified support contacts.
- [x] Deploy notification outbox processing and schedule both payment and refund reconciliation jobs (send-notification Edge Function).
- [ ] Complete sandbox and live-like tests for merchant approval, product pricing, delivery/pickup, payments, webhook replay, failed payment, partial/full refunds, coupon/referral discounts, inventory reservation, and order tracking.
- [ ] Run Flutter analysis/tests/build on a Flutter-enabled machine and browser end-to-end tests against a staging Supabase project.
- [ ] Deploy merchant dashboard (merchant-dashboard/) to Cloudflare Pages.
- [ ] Configure email/WhatsApp provider credentials (Resend, Twilio, Meta WhatsApp) in provider_configs table.
- [ ] Set up pg_cron jobs for: cleanup_expired_stock_reservations, cleanup_expired_identity_evidence, notification worker scheduling.
=======
# TODO

GOKEYA development tasks.
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
