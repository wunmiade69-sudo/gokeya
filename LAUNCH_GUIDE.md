# Paxi Commerce — Production launch guide

This release candidate adds a customer-facing Cloudflare Pages storefront and hardens selected Supabase/Flutterwave paths. A new Supabase staging backend and Cloudflare Pages preview are now deployed for live testing. This is **not approved for paid advertising or live payments**.

## Current live-testing deployment

- **Supabase staging project:** `ychrpqszowkdaywtfmca` (`https://ychrpqszowkdaywtfmca.supabase.co`)
- **Database:** migrations `0001`–`0014` applied; migration `0014` restricts default `SECURITY DEFINER` grants.
- **Edge Functions:** all five Flutterwave functions are active.
- **Cloudflare Pages project:** `paxi-commerce-live-test`; preview branch `live-test`.
- **Preview URL:** <https://997ee135.paxi-commerce-live-test.pages.dev>
- **Preview variables:** Supabase URL and public anon key are set. Production variables, custom domain, and DNS remain untouched.
- **Payment testing:** blocked until matching Turnstile site/secret keys, `PUBLIC_WEB_ORIGIN`, Flutterwave test secret/webhook hash/redirect, and a pilot store/product are configured. Secrets must be entered in the relevant dashboards, not committed or pasted into code.

The live preview probes returned `200` for the homepage, public config, sitemap, and robots; invalid store/product paths returned `404`. The catalogue is empty until an approved test merchant publishes products.

## 1. What is included

- Existing Flutter merchant/customer app retained.
- Additive migration `0013_production_hardening_public_catalog.sql` for merchant approval RLS, public catalogue/detail/sitemap RPCs, and consistent `PAXI-` order-reference lookup/display.
- Sale-price handling in Flutter store/cart and the public website.
- Server-side checkout recalculation of product price and merchant delivery/pickup settings.
- Required customer email for Flutterwave hosted checkout.
- Mandatory webhook hash configuration and independent Flutterwave transaction verification.
- Refund state remains processing until a final provider status; a payment-row-locked database settlement RPC updates cumulative refunds atomically, and a refund reconciliation function is included.
- Flutterwave v3 checkout/refunds reject fractional-naira amounts rather than silently rounding; refunds enforce the documented ₦100 minimum.
- Customer website in `web/`, with server-rendered product/store/home routes, dynamic sitemap and robots, cart/checkout/tracking, consent-gated optional analytics/ad tags, and Turnstile checkout verification.

## 1A. Local website smoke test

With Node.js installed, run from the repository root:

```bash
node tool/website_smoke_test.mjs
```

This is a mocked route/configuration smoke test only. It does not replace a real Cloudflare Pages deployment or a live Supabase/payment test.

## 2. Before production deployment

1. Keep production Supabase and Cloudflare resources separate from the staging project above.
2. Confirm production migration history. Do not re-run or edit migrations already applied. Apply `0001`–`0014` in order to a fresh project, or reconcile the history before updating an existing project.
3. Back up production before applying migrations.
4. Select the actual public domain for the store, e.g. `https://shop.your-real-domain.tld`. Do not use a made-up production hostname.
5. Create a Cloudflare Turnstile widget for that exact domain and keep its secret key server-side.
6. Configure Flutterwave in test mode first. Never paste service-role keys, Flutterwave secrets, webhook hashes, or Turnstile secret keys into chat, browser code, Git, or the Flutter app.

## 3. Supabase database

From the project root:

```bash
supabase login
supabase link --project-ref YOUR_STAGING_PROJECT_REF
supabase migration list
supabase db push
```

Review the diff and migration order before confirming `db push`. If your local migration history differs from the remote history, stop and reconcile it rather than forcing a reset. Do not use `db reset` against production.

After migration, verify in the Supabase SQL editor or a controlled test:

- A merchant owner can create a `draft` merchant.
- A merchant owner cannot set `verification_status='approved'` or promote a submitted merchant to approved.
- A reviewer/admin with the required role can approve a KYC-reviewed merchant.
- Anonymous users can call only the intended public catalogue/store/product/sitemap and public order-lookup RPCs.
- Public RPCs return only active products from approved stores.
- Both `PAXI-<18 uppercase hex characters>` and the legacy bare 18-character order reference resolve when paired with the checkout phone.

## 4. Deploy Supabase Edge Functions

Deploy all payment functions from the project root:

```bash
supabase functions deploy create-flutterwave-payment
supabase functions deploy flutterwave-webhook
supabase functions deploy reconcile-flutterwave-payments
supabase functions deploy refund-flutterwave
supabase functions deploy reconcile-flutterwave-refunds
```

Set these as **Supabase Edge Function secrets**. Use test credentials in staging:

```bash
supabase secrets set \
  SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co" \
  SUPABASE_ANON_KEY="YOUR_PUBLIC_ANON_KEY" \
  SUPABASE_SERVICE_ROLE_KEY="YOUR_PRIVATE_SERVICE_ROLE_KEY" \
  FLUTTERWAVE_SECRET_KEY="YOUR_FLUTTERWAVE_TEST_SECRET" \
  FLUTTERWAVE_WEBHOOK_HASH="YOUR_WEBHOOK_HASH" \
  FLUTTERWAVE_REDIRECT_URL="https://YOUR_SHOP_DOMAIN/payment-result" \
  RECONCILIATION_JOB_TOKEN="USE_A_LONG_RANDOM_SECRET" \
  PUBLIC_WEB_ORIGIN="https://YOUR_SHOP_DOMAIN" \
  TURNSTILE_SECRET_KEY="YOUR_TURNSTILE_SECRET"
```

The redirect URL must be the exact public website payment result path. `PUBLIC_WEB_ORIGIN` must be the HTTPS origin only (no path or trailing slash is recommended). Keep `RECONCILIATION_JOB_TOKEN` secret and use it only from a trusted scheduler.

In the Flutterwave dashboard, configure the webhook URL:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/flutterwave-webhook
```

Set the Flutterwave webhook secret hash to the exact value stored as `FLUTTERWAVE_WEBHOOK_HASH`. The webhook rejects requests if that secret is missing or does not match, then independently verifies transaction status, reference, currency and exact amount with Flutterwave before updating an order. See the [Flutterwave webhook guidance](https://developer.flutterwave.com/docs/webhooks) for provider-side setup and verification expectations.

## 5. Cloudflare Pages customer website

Create a Pages project using the repository containing this release candidate:

- **Root directory:** `web`
- **Framework preset:** none / static site
- **Build command:** leave blank
- **Build output directory:** `.`
- **Functions:** keep the `web/functions` folder in the Pages project; Pages Functions provide server-rendered `/`, `/store/:slug`, `/product/:id`, `/sitemap.xml`, `/robots.txt`, and `/api/config` routes.

Add these Pages environment variables. The Supabase anon key is a public/publishable key; do not add the service-role key here.

```text
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
TURNSTILE_SITE_KEY=YOUR_TURNSTILE_SITE_KEY
```

Optional marketing IDs should be added only after the final privacy notice, consent wording and tag configuration have been reviewed:

```text
META_PIXEL_ID=
GA_MEASUREMENT_ID=
GOOGLE_ADS_ID=
GOOGLE_ADS_CONVERSION_LABEL=
```

Bind the actual custom domain in Cloudflare Pages, configure DNS/HTTPS, and set the Turnstile allowed hostnames to that real domain. Re-deploy after setting environment variables. Check `/`, `/store/<approved-slug>`, `/product/<uuid>`, `/sitemap.xml`, `/robots.txt`, and `/api/config` on the live staging hostname.

The admin/KYC/refund workspace is **not** part of this customer website. Do not expose staff functions or service-role credentials in the Pages environment.

## 6. Required operational work still outside this release

These items remain launch blockers or operational gates; they were not falsely represented as completed:

- **Legal/company content:** replace the privacy, terms, shipping/returns and support placeholders with policies approved by Paxi and accurate company/contact details. Do not advertise until these pages are final.
- **KYC reviewer workflow:** the archive has an aggregate Flutter admin metrics screen, not a complete browser staff console for KYC evidence review, merchant approval and support operations. Provide a protected staff workflow with MFA before opening merchant onboarding at scale.
- **Refund operations UI:** `refund-flutterwave` requires an authenticated staff session and server-side AAL2/MFA authorization. No browser refund UI is included. Do not call it from the customer website.
- **Notification delivery:** the database outbox queue exists and order/payment/refund events can enqueue records, but a worker that sends email/WhatsApp and retries dead letters still needs to be implemented and deployed. Until then, do not promise notifications are active.
- **Rate limiting / abuse controls:** website checkout uses Turnstile for browser-originated requests. Native Flutter requests do not include a browser `Origin` header and therefore use the native path. Add server-side rate limits, alerting and abuse monitoring for native checkout and public order lookup before high-volume campaigns.
- **Inventory reservation:** stock status is checked at checkout, but quantity-level inventory reservation/atomic decrement is not implemented in this release. Avoid advertising limited-stock inventory until this is added.
- **Merchant/product content:** onboard and approve real pilot merchants, ensure their stores have valid slugs, accurate delivery/pickup choices, real delivery fees, active products, sale prices and optimized images.
- **Payment amount precision:** test that whole-naira totals succeed and non-whole-naira totals are rejected without rounding. Flutterwave v3 Standard documents hosted-checkout amount as an integer NGN value. Refunds also use integer NGN and have a ₦100 minimum. Consider a separately tested v4 migration before enabling fractional-naira checkout.

## 7. Acceptance tests before any paid ads

Run this checklist end-to-end in staging with Flutterwave test keys:

1. A new merchant can register, submit KYC and remains unable to sell while unapproved.
2. The merchant cannot self-approve through direct Supabase REST/RPC requests.
3. A reviewer can approve the merchant only through a privileged, MFA-protected workflow.
4. Approved store and product pages load directly in a fresh browser, with correct canonical URLs, title, meta description, image, price and sale price.
5. Store page shows only the store's active products; public catalogue never exposes unapproved merchants.
6. Add-to-cart, quantity changes, store switching and checkout work on mobile and desktop.
7. Delivery is unavailable when disabled; pickup is unavailable when disabled; server-calculated fees match the displayed checkout total.
8. Stale prices, out-of-stock products, altered totals, malformed quantities, invalid email and invalid Turnstile tokens are rejected server-side.
9. Complete a successful Flutterwave sandbox payment. Confirm the order is marked paid only after verified webhook or reconciliation; refresh/back navigation must not mark it paid.
10. Test failed, cancelled, pending and duplicate webhook delivery. Confirm no duplicate order status transitions or double fulfilment.
11. Test full and partial refunds; a provider response that is merely `completed`/pending must remain processing until final refund settlement is confirmed.
12. Check order tracking with both `PAXI-...` and legacy bare reference, plus correct and incorrect phone numbers.
13. Verify email/WhatsApp notifications only after the delivery worker exists and has a tested provider connection.
14. Check consent refusal/withdrawal, optional marketing tag loading, Meta/Google test events and purchase attribution after a confirmed paid status only.
15. Test sitemap/robots, Search Console ownership, mobile speed, keyboard use, broken links, 404s, HTTPS and security headers.
16. Run Flutter tests, `flutter analyze`, `flutter build apk --release`, and deploy-time Supabase/Pages checks in a real Flutter/Deno environment.

**Go/no-go:** Do not start paid advertising until payment tests pass on the actual production merchant account, legal pages and contact details are complete, at least one merchant/product is live, order support/fulfilment ownership is assigned, abuse controls are in place, and a person is monitoring payment/refund reconciliation.
