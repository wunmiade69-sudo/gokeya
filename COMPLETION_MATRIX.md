# PAXI Commerce — Completion Matrix

**Date:** 2026-11-27
**Disposition:** Functional platform complete and staged. **NO-GO for paid advertising and live payments** pending the external/blocked items below.

Legend: ✅ Implemented and tested · 🟡 Implemented, not tested · 🟠 Partially implemented · ⛔ Not implemented · 🔒 Blocked by external config/approval

| Area | Feature | Status | Evidence |
|---|---|---|---|
| Brand | Original Paxi Connect Mark + 12 SVG variants + 16 PNGs | ✅ | `tool/generate_brand_assets.py`, `web/assets/brand/`; XML validated; rasterized |
| Brand | Purple identity across web, dashboard, Flutter | ✅ | `styles.css`, `app_theme.dart`, `DESIGN_SYSTEM.md` |
| Web | Cinematic hero + real photography + category rail | ✅ | `index.html`, `web/assets/photos/`, `VISUAL_ASSET_INVENTORY.md` |
| Web | Auth: email/password, Google OAuth, reset, onboarding | 🟡 | `web/auth.js`, `app.js`; credentials pending |
| Web | Customer dashboard (orders, wishlist, addresses, notifications, coupons, support) | 🟡 | `web/customer-dashboard.js`; real REST, no fabricated data |
| Web | Admin Control Centre at `/admin` (overview, analytics, customers, merchants/KYC, refunds, support, audit, roles) | 🟡 | `web/admin-dashboard.js` + CSS; wired in `app.js` |
| Web | Admin Locations / Risk / Delivery workspaces | 🟡 | `web/admin-location.js`, `admin-risk.js`, `admin-delivery.js` |
| Web | Promotions + Referrals workspaces | 🟡 | `web/promotions.js`, `web/referrals.js` |
| Web | Merchant workspace (analytics, multi-image upload, branding, inventory, orders, onboarding) | 🟡 | `merchant-dashboard/` modules |
| Web | Legal pages | ⛔ | Deliberately deferred per owner instruction |
| Flutter | Purple theme, auth (password + Google), profile, support | 🟡 | `lib/`; no SDK to analyze/build |
| Flutter | Customer dashboard, wishlist, orders | 🟡 | `lib/features/customer/` |
| Flutter | Merchant business dashboard, products, inventory, orders, onboarding | 🟡 | `lib/features/merchant/` |
| Flutter | Admin control centre (overview, sales, customers, merchants, transactions, support, audit, promotions, risk) | 🟡 | `lib/features/admin/` |
| Flutter | Splash screen | 🟡 | `lib/features/splash/` |
| Flutter | APK build / analyze / tests | 🔒 | No Flutter SDK or Android runner in environment |
| Backend | Auth + RLS + profiles + merchant/KYC + catalog + orders/payments | ✅ | 28 earlier migrations |
| Backend | Coupons + referrals + inventory + notifications + evidence | ✅ | migrations 0015–0022, applied + verified |
| Backend | Customer profile/username/support | ✅ | 0029 applied + RPC verified |
| Backend | Wishlists, addresses, product images, variants, reviews, audit, store assets | ✅ | 0030–0031 applied + 6 tables verified |
| Backend | Admin RBAC (8 roles), locations, delivery assignments, risk events, promotion events | ✅ | 0032 applied + 6 tables verified |
| Backend | Promotion/referral additive fields + review RPC | ✅ | 0033 applied + tables verified |
| Backend | Google OAuth provider credentials | 🔒 | Owner must supply Web + Android client IDs/secrets |
| Payments | Flutterwave checkout, webhook, reconciliation, refunds | 🟡 | 7 functions active; sandbox tests not run |
| Payments | Staff refund interface | 🟡 | Web admin refunds page + Flutter admin transactions page call Edge Function only |
| Notifications | Outbox delivery worker | 🟡 | `send-notification` deployed; provider credentials pending |
| Ops | Scheduled jobs (reconciliation, stock cleanup, notification worker) | 🔒 | Must be configured in Supabase |
| Ops | Pilot merchant + real products | 🔒 | Owner action |
| QA | JS syntax, smoke test, Wrangler build | ✅ | All pass |
| QA | Browser E2E, device tests, accessibility scan, Flutter analyze/test/build | 🔒 | Tooling/credentials unavailable |

## Rule

Do not mark a gate passed because source exists. The platform must remain NO-GO for ads/live payments until: Flutter APK built and tested, OAuth configured, pilot data loaded, payment sandbox passed, legal content approved, and operations owner assigned.

Full evidence: `BRAND_AND_DASHBOARDS_REPORT.md`, `DESIGN_REVIEW.md`, `PRODUCTION_READINESS_REPORT.md`, `POST_LAUNCH_LEGAL_REQUIREMENTS.md`, `GOOGLE_OAUTH_SETUP.md`.
