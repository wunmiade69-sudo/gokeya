# 04 — Files and components changed

## Created
- `web/assets/brand/goke-*.svg`, `gokeya-*.svg`, `social-gokeya.svg`, `android-*-gokeya.svg`, `splash-gokeya.svg`, `manifest-icon-gokeya.svg`
- `web/assets/brand/png/gokeya-*.png`, `og-image-gokeya.png`, `splash-gokeya-1080x1920.png`, `social-gokeya-400.png`
- `lib/assets/brand/gokeya-*.png`; `web/manifest.webmanifest`
- `tool/generate_gokeya_assets.py`, `tool/test_gokeya_brand_check.mjs`, `tool/capture_postlogin_evidence.mjs`, `tool/capture_viewport_evidence.mjs`
- Root docs: `GOKEYA_*.md`
- `supabase/migrations/0040_gokeya_branding.sql`, `0041_gokeya_notification_titles.sql`, `supabase/tests/0040_gokeya_branding_test.sql`

## Modified (website)
`web/index.html`, `web/styles.css`, `web/app.js`, `web/auth.js`, all `web/functions/**`, `web/favicon.svg`; all 12 component JS/CSS pairs (carousel, trust, portal-login, product-review, product-reviews, customer-dashboard, admin-dashboard, admin-location, admin-risk, admin-delivery, promotions, referrals).

## Modified (Flutter)
`pubspec.yaml`, `lib/core/theme/app_theme.dart`, auth widgets, shell, and all visible-copy Dart files across auth, home, customer, merchant, orders, storefront, support, admin and splash; `test/auth_validation_test.dart`.

## Modified (merchant dashboard)
`app.js`, `index.html`, `styles.css`, `dev-server.mjs`, `favicon.svg`.

## Modified (backend)
`supabase/functions/send-notification/index.ts`, `supabase/functions/create-flutterwave-payment/index.ts`.
