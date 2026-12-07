# GOKEYA rebrand — test matrix and environment capability

## Environment capability (current Termux/Linux shell)

| Capability | Status | Notes |
|---|---|---|
| Node.js / npm | Available | v22.23.5 / 10.9.9 |
| Python 3 | Available | 3.13.5 |
| Chromium | Available | `/usr/bin/chromium` — CDP browser tests runnable |
| Java | Available | Termux path; no Gradle |
| wrangler | Local only | `web/node_modules/.bin/wrangler` 4.168.0; merchant dashboard has no node_modules |
| Flutter / Dart SDK | **MISSING** | No `flutter`, no `dart`, no `android/` or `ios/` runner |
| adb / emulator / physical device | **MISSING** | No `adb`, no emulator, no device |
| Network to staging Supabase | Available | `ychrpqszowkdaywtfmca.supabase.co` reachable |
| Cloudflare preview | Available | `997ee135.paxi-commerce-live-test.pages.dev` reachable |

## Tests executable here

1. **Static/syntax:** `node --check` on all `web/**/*.js`, `merchant-dashboard/**/*.js`, `tool/*.mjs`; `python3 -m py_compile` on generator scripts; XML parse of all new SVG assets.
2. **Offline SSR smoke:** `node tool/website_smoke_test.mjs` (mocked fetch; no server/browser).
3. **Functions build:** `npm run build:functions` in `web/`; merchant build via local wrangler binary (may require `npm install` there).
4. **Live API tests:** `node tool/test_auth_flows.mjs`, `node tool/test_all_accounts.mjs` (require staging + session file).
5. **Browser CDP tests:** `test_carousel_human`, `test_guest_to_account`, `test_home_ux`, `test_human_browse`, `test_merchant_flow`, `test_mobile_menu`, `test_portal_ui_actions`, `test_portals_carousel`, `test_responsive_human`, `test_reviews_ui`, `test_web_login` — require local dev servers on `:8788`/`:8789`; no physical device needed.
6. **SQL tests:** `supabase/tests/delivery_otp_test.sql` and new `0040_gokeya_branding_test.sql` require Supabase service-role access via approved MCP call; apply only with owner approval.

## Tests NOT executable here

- `flutter analyze`, `flutter test` (3 Dart unit test files), `dart tool/auth_model_smoke.dart`.
- Android debug/release build, APK install, emulator/device E2E, deep-link return test on a device.
- Real payment-sandbox settlement and refund confirmation (credentials not configured).
- Google OAuth end-to-end (client IDs/secrets not configured).
- Email/WhatsApp delivery (provider credentials not configured).

No result may be reported as passed unless the command was actually executed in this environment.

## Viewport matrix (browser CDP)

320×568, 360×800, 390×844, 430×932, 600×960, 768×1024, 1024×768, 1366×768, 1440×900, 1920×1080 — portrait and landscape where appropriate. `tool/test_responsive_human.mjs` now covers the full 10-viewport matrix (all PASS).

## Human-like journeys

- Customer: discover → search → product → wishlist → cart → gated sign-in → checkout → order history → tracking → delivery OTP → review.
- Merchant: login → onboarding/verification → product + image + inventory → orders + dispatch + OTP → analytics → coupons/referrals → settings → support.
- Admin: MFA login → overview → customer/merchant/KYC/product/review queues → payments/refunds → delivery override → risk → audit → staff roles.

## Rebrand-specific checks

- No visible "PAXI" in ordinary user-facing screens (grep rendered body text at each route).
- All new GOKEYA/GOKE assets load with correct MIME and no broken images.
- Palette matches approved hex values; gold never used as low-contrast text on white.
- SEO/OG/manifest metadata reads GOKEYA and "Marketplace by GOKE".
- Technical identifiers and `PAXI-` references preserved (no behavioural regressions).
