# PAXI Commerce — implementation report (27 Nov 2026, continuation)

## 1. Homepage visual corrections (Part A)

| Item | Previously existing | Files modified / created | Tests | Result |
|---|---|---|---|---|
| Shop by Market carousel | Finite slide rail with pointer drag, arrows, dots; visible "ILLUSTRATIVE" tag and disclaimer | Modified `web/market-carousel.js`, `web/market-carousel.css`; created `tool/test_home_ux.mjs`; updated `tool/test_portals_carousel.mjs`, `tool/website_smoke_test.mjs` | `test_home_ux.mjs` (touch swipe, mouse drag, trackpad scroll, snap, pagination, wrap, 390px overflow, vertical scroll), `test_portals_carousel.mjs` | PASS |
| Remove illustrative labels | Visible tag on all 14 cards plus disclaimer text and product-page note | Modified `web/market-carousel.js/css`, `web/app.js` | Browser assertions: 0 tags, 0 notes, no "illustrative" body text | PASS |
| Animated Shop with Confidence | Two static circular badges | Created `web/trust-section.js`, `web/trust-section.css`; modified `web/index.html`, `web/app.js`, `web/functions/index.js`, `web/functions/_shared/ssr.js`, `web/styles.css` | `test_home_ux.mjs` (2 stage cards, 6 stage indicators, shield draw, reveal on viewport entry, reduced-motion final state) | PASS |

Notes: font loading moved out of the render-blocking CSS `@import` into a non-blocking `<link>` so slow font networks cannot delay SPA startup. Carousel arrows now wrap at both ends, so all 14 categories remain reachable without dead ends.

## 2. Delivery confirmation OTP (Phase 4 / Section 25.3)

| Item | Previously existing | Files modified / created | Backend | Tests |
|---|---|---|---|---|
| Private delivery OTP | None. Only `ready_for_delivery`/`dispatched`/`delivered` status events; merchant could set `delivered` directly | Created `supabase/migrations/0036_delivery_otp.sql`, `supabase/tests/delivery_otp_test.sql`; modified `web/customer-dashboard.js/css`, `merchant-dashboard/app.js/css`, `web/admin-delivery.js/css` | Applied to staging: `delivery_confirmations` table with column-level private OTP/hash/salt, RLS, payment trigger, 5 RPCs; `merchant_update_order_status` now requires OTP for delivery | 12/12 atomic SQL checks PASS on staging; no fixtures left behind |

Security checks executed: unique code on payment; private columns not directly selectable; early reveal blocked; merchant cannot retrieve code; merchant cannot bypass verification; customer sees code only when out for delivery; wrong code counted; correct code delivers; reuse rejected; 5 attempts lock; expiry + regeneration; customer cannot act as merchant; staff override requires MFA + reason + audit.

## 3. Previously completed in this session

- Three role-protected login portals (`/login`, `/merchant/login`, `/admin/login`) with backend role checks and AAL2 gate.
- Product verification workflow (migration 0035) with separate merchant/product approval and restricted public catalogue.
- Full validation: SSR smoke, 18/18 auth API checks, browser login, mobile menu, carousel/portals, home UX, JS syntax, both Wrangler builds.

## 4. Remaining blockers (unchanged unless noted)

- Flutter SDK unavailable — `flutter analyze`, widget tests and Android release build not executed.
- Google OAuth credentials and Supabase provider/redirect configuration pending owner input.
- Live Flutterwave sandbox tests not run; payments remain disabled pending explicit approval.
- Notification provider credentials and scheduled workers not configured.
- Interstate consolidated shipping and formal returns/disputes module not implemented.
- Legal content deferred by owner.
- Multi-merchant single-payment checkout still requires a payment-batch table and webhook changes (not started).

## 5. Deployment state

- All migrations applied only to confirmed staging project `ychrpqszowkdaywtfmca`.
- No production deployment, no force reset, no live payment activation.
