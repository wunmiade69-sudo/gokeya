# Paxi Commerce launch-candidate build report

## Result

A source-level launch candidate has been created from the uploaded project. The existing Flutter app and Supabase architecture have been retained. A separate customer-facing Cloudflare Pages website and production-hardening changes were added. **Nothing has been deployed to the user's live Supabase, Cloudflare or Flutterwave accounts. This is not yet an advertising go-live approval.**

## Major changes

- Added `web/`: server-rendered marketplace home, public store/product pages, product search/cart/checkout, payment result, order tracking, legal/support placeholders, sitemap, robots, public config and consent-gated optional marketing tags.
- Added additive migration `0013_production_hardening_public_catalog.sql`:
  - prevents merchant owners creating/updating their own merchant record to approval-only states and protects reviewer-only KYC decision fields;
  - adds narrowly scoped public store/catalog/product/sitemap RPCs;
  - returns only active products from approved merchants;
  - normalizes customer order lookups to accept a `PAXI-` reference and legacy raw reference, and returns the prefixed display value;
  - grants service-role permission for the order notification outbox RPC.
- Fixed sale-price handling in the Flutter model/store/cart and the public catalogue paths; invalid sale prices fall back to regular price in public catalogue output and are rejected during payment calculation.
- Added delivery/pickup availability, delivery fee configuration and server-side fee calculation to checkout paths.
- Made customer email required before creating Flutterwave hosted checkout.
- Hardened Flutterwave webhook handling: requires configured webhook hash and independently verifies transaction status/reference/currency/exact amount before changing order state.
- Added refund initiation and reconciliation with a database-side, payment-row-locked settlement RPC so concurrent partial refunds cannot overwrite cumulative refunded amounts; non-final provider statuses remain processing.
- Enforced Flutterwave v3 whole-naira checkout/refund amounts without silent kobo rounding, with the documented ₦100 refund minimum.
- Improved client payment URL host validation and Supabase public config origin validation.
- Added `LAUNCH_GUIDE.md`, `CODEX_LAUNCH_COMPLETION_PROMPT.md`, and `tool/website_smoke_test.mjs`.
- Corrected README/TODO statements so they do not claim a staff refund UI or notification worker exists.

## Verification performed

- `node --check` on every JavaScript file under `web/`: passed.
- `node tool/website_smoke_test.mjs`: passed. It exercises mocked server-side homepage/store/product routes, canonical URL generation, sale-price JSON-LD, HTML escaping, sitemap, robots and public config validation.
- TypeScript no-emit check on all five Supabase Edge Function source files using local ambient Deno/Supabase declarations: passed. This is a local static check, not a deployed Deno compile or provider integration test.
- Secret scan of non-Markdown project files for obvious Flutterwave secret keys/service-role JWT values: no obvious real secret values found; templates contain placeholders/public configuration only.

## Not verified (must not be described as passed)

- Flutter/Dart compilation, `flutter analyze`, Flutter unit/widget tests and release APK build: Flutter/Dart SDK was not available in this environment.
- SQL migration parse/application against a live or disposable PostgreSQL/Supabase instance: Supabase CLI/psql/Postgres parser was not available. Apply on staging with backup and verify RLS before production.
- Real Cloudflare Pages deployment, custom domain, DNS, Pages Function runtime, Turnstile hostname and token validation: not available without the account/domain.
- Real Flutterwave sandbox/production transactions, webhook delivery, NGN kobo precision, settlement and refunds: not tested against a merchant account.
- Browser/device end-to-end testing and performance/accessibility audits: not run.

## Remaining launch blockers

1. Apply and verify migration 0013 on a staging Supabase project, including direct API tests proving merchant self-approval is impossible.
2. Deploy Edge Functions and configure secrets, webhook hash and trusted reconciliation schedules.
3. Deploy `web/` as the Cloudflare Pages root, bind the actual domain and configure public variables plus Turnstile.
4. Replace privacy, terms, delivery/returns and support placeholders with Paxi-approved and legally accurate content/contact details.
5. Onboard and approve at least one real pilot store; publish accurate products, images, pricing and fulfilment terms.
6. Build the protected staff KYC/reviewer and refund interface; the current Flutter admin screen is aggregate metrics only.
7. Implement the notification outbox delivery worker.
8. Add rate limiting/abuse monitoring for native checkout and public order lookup; add atomic quantity inventory reservation if stock quantity accuracy is required.
9. Verify whole-naira totals succeed and fractional-naira totals are rejected without rounding in Flutterwave sandbox; also test payment success/failure/retries, refund settlement and reconciliation.
10. Run Flutter tests/analyze/release build and live staging browser/device end-to-end tests.

## Recommendation

Use this archive as a staging candidate. Do not buy ads or accept live payments until every P0 blocker above is resolved and an operator has completed the go/no-go checklist in `PRODUCTION_GO_NO_GO.md`.

## Current directive audit and changes (2026-11-26)

- Added `AUDIT_REPORT.md` with the repository architecture, backend comparison, gaps, and an implementation checklist.
- Added `web/DESIGN_SYSTEM.md` documenting the existing brand colours, type, spacing, reusable storefront patterns, accessibility, and motion rules.
- Added thumb-friendly fixed mobile navigation to the static and server-rendered customer layouts, including a bag shortcut, safe-area spacing, and reduced-motion CSS handling.
- Search and category filters now initialize from `?q=` and `?category=` on direct loads and update the URL as filters are applied.
- Read-only Supabase inspection found a connected project with no recorded migrations, no public app tables, and no deployed Edge Functions. It does not match this repository's `0001`–`0013` schema and five functions. No remote change was made.
- Read-only Cloudflare inspection found no Pages projects in the connected account. Figma is connected, but no supplied reference file was available.
- `node tool/website_smoke_test.mjs`: passed after this task's changes.
- `node --check` on every `web/**/*.js`: passed after this task's changes.
- Flutter analysis/tests/build could not run because `flutter` is unavailable. The installed Supabase CLI wrapper cannot launch on this environment's `linux-arm64` platform. No database migration or deployment test was performed.

The customer website, backend commerce features, and production readiness are not complete. Coupon/referral support, web merchant/staff workflows, durable rate limiting, quantity inventory reservation, notification delivery, owner-approved policy content, and correct staging backend access remain open.

## Supabase and Cloudflare staging deployment (2026-11-26)

The owner confirmed the newly connected accounts are the intended test resources. On Supabase project `ychrpqszowkdaywtfmca`, migrations `0001`–`0013` were applied and recorded; a follow-up migration `0014_restrict_security_definer_rpc.sql` was added and applied after the security advisor found broad default function grants. The migration revokes API-role access to internal trigger/admin/merchant/service routines, then grants only the intended public catalogue/lookup, authenticated merchant/staff, and service-role operations. A database assertion within migration 0014 passed, and a live privilege query confirmed no internal security-definer routine is executable by `anon`.

Five Edge Functions are active on that project: `create-flutterwave-payment`, `flutterwave-webhook`, `reconcile-flutterwave-payments`, `reconcile-flutterwave-refunds`, and `refund-flutterwave`. Checkout and refund require JWT verification; webhook and reconciliation use their own signature/token checks. Flutterwave and Turnstile server secrets were not configured or exposed through the available integration.

Created Cloudflare Pages project `paxi-commerce-live-test` with `web/` root, no build command, `.` output, and preview-only Supabase URL/anon key. Wrangler 4.168.0 compiled the Pages Functions. Preview deployment `997ee135-475b-4166-864e-1fb68d372e86` completed successfully at [https://997ee135.paxi-commerce-live-test.pages.dev](https://997ee135.paxi-commerce-live-test.pages.dev). No production branch deployment, custom domain, DNS, or production environment variables were configured.

Live preview probes: home `200`, `/api/config` `200`, sitemap `200`, robots `200`, invalid store `404`, invalid product `404`. The public config points to the confirmed Supabase URL, includes a public anon key, has no secret-valued fields, and reports no Turnstile site key. Therefore the preview can be used to inspect the website and exercise public catalogue responses, but checkout/payment is not ready until Turnstile and Flutterwave test secrets are configured and a real pilot merchant/product is added.

The Supabase security advisor still reports intended access for the public catalogue/lookup RPCs and authenticated staff/merchant routines, plus two RLS-only backend tables with no user-facing policy. The permission query verified internal admin/trigger/service routines are not callable by anonymous users. Performance advisories also identify missing foreign-key indexes and row-policy evaluation opportunities; review before scaling.
