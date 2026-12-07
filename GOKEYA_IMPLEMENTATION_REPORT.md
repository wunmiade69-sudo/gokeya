# GOKEYA — implementation report (website, merchant, admin, Flutter source, backend)

## 1. Brand transformation

- Original GOKE identity (crown ascending a hill, subtle G monogram) and distinct GOKEYA marketplace identity created as **16 editable SVG sources** plus 12 website PNGs and 3 Flutter PNGs by `tool/generate_gokeya_assets.py`.
- Included: horizontal/stacked GOKE, GOKEYA wordmark/compact/symbol, combined lockup, white/black/gold-on-purple/purple-on-white variants, favicon, social icon, Android launcher + adaptive icons, splash artwork, PWA manifest icon.
- Approved palette applied everywhere: Royal `#32105F`, Deep `#1D0A36`, Gold `#D6AD55`, Soft Gold `#F0D99C`, White, Ink `#17131D`, Lavender `#F4EFFB`. Gold used as accent only, never low-contrast text on white.
- Typography: Plus Jakarta Sans / Manrope headings, Inter body, tabular numerals for prices/analytics.
- Website, customer dashboard, merchant dashboard, admin console, portal login screens, Flutter source and all component CSS were rebranded; no visible PAXI remains on 11 checked routes (technical `PAXI-` order refs excluded).

## 2. Files created (key)

`web/assets/brand/goke-*.svg`, `gokeya-*.svg`, `social-gokeya.svg`, `android-*-gokeya.svg`, `splash-gokeya.svg`, `manifest-icon-gokeya.svg`; `web/assets/brand/png/gokeya-*.png`, `og-image-gokeya.png`, `splash-gokeya-1080x1920.png`; `lib/assets/brand/gokeya-*.png`; `web/manifest.webmanifest`; `tool/generate_gokeya_assets.py`; `GOKEYA_ASSET_INVENTORY.md`, `GOKEYA_BRAND_SPEC.md`, `GOKEYA_LEGAL_CLEARANCE_CHECKLIST.md`, `GOKEYA_TEST_PLAN.md`, `GOKEYA_IMPLEMENTATION_REPORT.md`; `supabase/migrations/0040_gokeya_branding.sql`, `0041_gokeya_notification_titles.sql`, `supabase/tests/0040_gokeya_branding_test.sql`; `tool/test_gokeya_brand_check.mjs`.

## 3. Preserved identifiers and behaviour

Kept unchanged: `paxi_commerce` package name, `com.paxi.commerce` deep-link scheme, all `paxi-*` session/cart/consent keys, Supabase table/column/RPC names, Edge Function names, storage buckets, `PAXI-` order-reference prefix, API routes, `paxisupport@gmail.com`, merchant/product approval gates, RLS/MFA enforcement, payment verification, delivery OTP, refund/commission ledgers, and all real user/order data.

## 4. Backend changes applied (staging only, owner-approved)

- **0040** — `public.gokeya_branding` table, read-only for clients, seeded with GOKEYA/GOKE/taglines. Verified by SQL assertions.
- **0041** — `enqueue_order_event_notifications()` now writes GOKEYA titles; existing outbox titles updated (3 legacy rows → 0). Verified.
- Edge Function visible strings: notification From display name `GOKEYA <noreply@paxi.com>` (address retained), Flutterwave checkout title fallback `GOKEYA`.
- No existing migration was edited; no destructive DDL; no production changes.

## 5. Validation executed

| Suite | Result |
|---|---|
| SSR smoke / SEO / escaping / filters | PASS |
| Auth API | 18/18 |
| Three-account action audit | 58/58 |
| Customer, merchant, admin portal UI | 6/6 |
| Carousel real touch/mouse/wheel | 9/9 |
| Guest browse → gated checkout → session → logout | 4/4 |
| Merchant workspace end-to-end | 19/19 |
| Responsive (full 10-viewport matrix) | ALL PASS |
| Human browse, home UX, menu, web login, reviews UI | PASS |
| New GOKEYA brand check (11 routes) | PASS |
| Both Wrangler function builds | PASS |
| Generated SSR bundle contains GOKEYA, zero "Paxi Commerce" | PASS |

## 6. Not executed / blocked — no claims made

- **Flutter analyze/test/build and APK**: `flutter`, `dart`, `adb`, `gradle` are absent; no `android/` or `ios/` runner exists in this repository. Flutter source was rebranded but **not compiled or tested**; no APK was produced or installed. No keystore was generated and no applicationId/signing change was proposed.
- Google OAuth end-to-end (credentials not configured), live payment sandbox, notification provider delivery, scheduled jobs.
- Production Cloudflare deployment, custom domain, DNS and production Supabase separation require owner approval. No such changes were made.
- Legal/trademark/domain clearance remains open (`GOKEYA_LEGAL_CLEARANCE_CHECKLIST.md`). No claim of registration or name availability.
- Pre-existing backend defects documented by the audit were deliberately not changed in this rebrand.

## 7. Next owner-gated steps

1. Supply GOKEYA/GOKE asset review sign-off and legal clearance results.
2. Install Flutter SDK + Android toolchain and run `flutter analyze`, `flutter test`, debug/release build, then device E2E (APK stage).
3. Configure Google OAuth, payment and notification credentials in staging; run sandbox and provider tests.
4. Approve production domain/DNS/Pages/Supabase changes and perform staged deployment with old-URL redirects.
