# Codex task — finish and verify Paxi Commerce production launch

You are the senior engineer responsible for taking this existing Paxi Commerce repository to a safe production launch. Work in the repository as it exists. Do not replace the project with a new template and do not discard implemented features.

## Primary objective

Finish the current Paxi Commerce launch candidate so it can support a public customer-facing commerce website, safe merchant onboarding, real payments, order fulfilment, refund handling, and measurable advertising conversions. The result must be a tested production release, not a UI-only demo.

## First: inspect the source and current work

Read, in this order:

1. `README.md`
2. `TODO.md`
3. `LAUNCH_GUIDE.md`
4. `docs_payment_setup.md`
5. `docs_storefront_checklist.md`
6. every migration under `supabase/migrations/`
7. all Supabase functions under `supabase/functions/`
8. the Flutter app under `lib/` and its tests
9. all files under `web/`

Preserve the architecture and existing data contracts unless you find a concrete defect. Add new migrations for changes; never rewrite an already-applied migration to make a fix appear deployed. Do not reset a database containing real data.

## Mandatory security work

1. Verify merchant owners cannot create/update their merchant records to `approved`, `under_review`, `rejected`, `suspended`, or any status reserved for staff. Only a properly authorized reviewer/admin path can set approval decisions. Verify this using direct SQL/API negative tests, not just Flutter UI tests.
2. Review every RLS policy, `SECURITY DEFINER` RPC, public storage bucket, admin RPC and Edge Function. Confirm least privilege, fixed `search_path`, ownership checks, MFA/AAL2 for privileged staff actions, and that public endpoints disclose no KYC/private profile/secret data.
3. Add robust rate limiting, request idempotency and abuse controls for both web and native checkout and for public order lookup. Turnstile alone is not sufficient for native clients or high-volume campaigns. Use a durable server-side strategy; do not rely only on browser state.
4. Ensure checkout totals are calculated exclusively from server-side product/merchant data. Check sale price, regular price, Paxi fee model, merchant delivery fee, delivery/pickup configuration, currency and integer-kobo arithmetic. Define clearly whether Paxi fees are customer charges or merchant-side deductions; do not silently change commercial policy. Reject stale/invalid products and impossible totals.
5. Add atomic inventory quantity reservation/decrement and safe release on failed/expired checkout if Paxi wants stock quantities to be authoritative. If the product model is intentionally status-only, document that and do not claim quantity inventory is supported.
6. Verify Flutterwave webhooks using the configured `verif-hash`, reject missing secrets, and independently verify transaction status, tx_ref, currency and exact captured amount. Ensure webhook processing is idempotent under retries and duplicate events.
<<<<<<< HEAD
7. Respect Flutterwave v3 Standard’s documented integer NGN amount: accept exact whole-naira totals, reject fractional-naira totals without rounding, and test both cases in sandbox. Enforce the v3 refund minimum of ₦100 and integer-NGN amounts; consider a separately tested v4 migration if fractional-naira checkout/refunds are required.
=======
7. Respect Flutterwave v3 Standard's documented integer NGN amount: accept exact whole-naira totals, reject fractional-naira totals without rounding, and test both cases in sandbox. Enforce the v3 refund minimum of ₦100 and integer-NGN amounts; consider a separately tested v4 migration if fractional-naira checkout/refunds are required.
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
8. Verify refund request authorization (staff role plus AAL2/MFA), cumulative refund limits, partial/full refund behavior, provider IDs, pending versus final statuses, and idempotency. Build a protected staff refund interface; do not expose refunds to the customer website.
9. Add reconciliation for stale pending/processing payments and refunds, alerting, durable logs and operator instructions.
10. Implement the notification outbox worker: claim rows safely, deliver via configured email/WhatsApp provider, retry with backoff, handle terminal failures/dead letters, and never log personal/identity information unnecessarily.

## Public customer website

Finish and test the Pages application under `web/`:

- Responsive homepage and marketplace catalogue.
- Search/category filtering that works with direct page load and query strings.
- Store pages at `/store/:slug` and product pages at `/product/:id` with server-rendered content, stable canonical URLs, unique SEO metadata, Open Graph previews, accurate JSON-LD, sale pricing, stock status and real product images.
- Working cart, one-store-per-cart rule, checkout, payment return, order tracking, legal pages and support links.
- Dynamic sitemap and robots; ensure checkout/payment/order-tracking pages are noindex.
- Accessible keyboard navigation, responsive layouts, error/empty/loading states, safe HTML output, content security policy, secure headers and safe external navigation.
- Cloudflare Pages Functions must correctly handle each route on direct refresh and crawlers must receive useful HTML without depending on client-side JavaScript.
- Use only public Supabase URL/anon key in the browser. Never place service-role keys, Flutterwave secrets, webhook hashes or Turnstile secret in Pages vars visible to the client.

Do not invent company registration information, contact details, privacy commitments, retention periods, shipping/returns promises or support channels. Mark these as owner-supplied launch inputs and block production release until Paxi approves and supplies them.

## Staff/merchant workflows

The current archive has a Flutter aggregate admin metrics screen, not a finished browser staff console. Build a protected staff console or clearly separate secure staff app for:

- MFA login and staff-role enforcement.
- KYC queue, private evidence viewing, decision reasons, request-more-information and audit trail.
- Merchant approval/suspension and product/store moderation.
- Order search and fulfilment operations.
- Refund request, status and reconciliation visibility.
- Notification delivery failures and payment mismatch alerts.

Never serve staff records or privileged RPC data to anonymous users. Private identity evidence must use private storage and short-lived authorized access; do not make NIN or identity files public.

## Advertising readiness

Implement optional Meta Pixel, GA4 and Google Ads conversion tracking only after consent and final approved policy copy. Events must not include customer PII. Fire `purchase` only after backend-confirmed successful payment, with a stable transaction ID and correct NGN value. Support consent withdrawal. Document each platform's test-event validation. Ensure SEO metadata, product feeds (where supported), canonical URLs, Search Console setup and domain ownership are correct.

## Environment and deployment

- Flutter Supabase public config should use a consistent Dart define config file; do not bundle server secrets in the Flutter app.
- Cloudflare Pages project root is `web`; verify Pages Functions routing and production env bindings.
- Supabase Edge Function secrets must be configured through Supabase secrets.
- Provide safe staging and production commands for migrations and deployments. Do not execute any live deployment, destructive SQL, key rotation or real-money transaction without explicit operator confirmation.
- If credentials or owner-specific legal/commercial details are absent, do all safe local work and write a precise launch-input checklist. Never fabricate credentials or values.

## Required tests

Add meaningful automated tests for:

- RLS self-approval denial and legitimate reviewer approval.
- Public catalogue only approved/active products.
- Sale price fallback and invalid sale-price rejection.
- Checkout server calculation (quantity, delivery/pickup, delivery fee, Paxi fee policy, kobo precision).
- Turnstile verification, origin mismatch, missing secret and native flow abuse controls.
- Flutterwave webhook bad/missing hash, invalid tx_ref, wrong amount/currency, failed/pending/successful status, duplicate event/idempotency.
- Refund partial/full limits, pending/final provider statuses and duplicate reconciliation.
- Order lookup prefixed and legacy references with correct/incorrect phone.
- Website direct route loads, SEO metadata, canonical paths, escaping, sitemap/robots, config secret non-disclosure and checkout flow.
- Flutter model/widget tests and integration tests where feasible.

Run and record:

```bash
flutter pub get
flutter analyze
flutter test
flutter build apk --release --dart-define-from-file=.env.json
```

Run available JavaScript tests/lint/build; run Supabase/Deno type checks and migration tests in the project environment. If a tool is unavailable, state that clearly and do not claim it passed. Do not consider a mocked unit test equivalent to a real Flutterwave sandbox transaction or live Supabase migration.

## Final deliverables

1. Updated source code with additive migrations.
2. Updated README and deployment guide.
3. A clear `BUILD_REPORT.md` listing files changed, behavior delivered, tests actually run with results, tests not run and why, and all remaining blockers.
4. A `PRODUCTION_GO_NO_GO.md` with explicit pass/fail status for security, KYC, checkout, payments, refunds, inventory, notifications, website, SEO, analytics, legal content, monitoring and support.
5. No fake `.env`, credentials, provider responses, approval records, or demo payment claims.

## Definition of done

Do not call the product production-ready or advertising-ready unless all P0 checks pass against a real staging Supabase project, actual Cloudflare Pages deployment, Flutterwave sandbox, and tested operational workflows. If any critical item requires credentials or owner decisions, report it as blocked and give the exact next action. Preserve all useful existing work and report clearly what is complete versus still blocked.
