# GOKEYA implementation roadmap

Status legend: **Verified** (facts from this repository), **In progress** (started before the planning directive), **Proposed** (requires owner approval).

## Phase 1 — Critical architecture, security and authentication

Status: **Complete on staging** (2026-11-28). Production application of migration 0042 awaits owner approval.

| Task | Files / modules | Dependencies | Expected outcome | Acceptance criteria | Required tests | Status |
|---|---|---|---|---|---|---|
| Admin front-door authorization on web | `web/app.js`, `web/admin-dashboard.js` | `is_staff` RPC, JWT `aal2` | Direct `/admin` access requires staff + MFA | Guest/customer/merchant/staff-without-MFA are redirected to `/admin/login` with a clear notice; backend unchanged | `tool/test_auth_access_control.mjs` | **Done — verified** |
| Admin MFA completion step | `web/portal-login.js` | Enrolled TOTP factor | Staff can reach an AAL2 session from the portal | Invalid codes rejected, valid codes upgrade the session, secret never exposed to the browser | `tool/test_auth_access_control.mjs` | **Done — verified** |
| Triage backend security findings | `supabase/migrations/0042_phase1_security_hardening.sql` | Staging approval | Referral ownership, location audit authorisation, order-lookup rate limiting | `generate_referral_code` cannot credit another user; `log_location_access` is staff-only; lookups are rate limited | `supabase/tests/0042_security_hardening_test.sql` | **Done — verified on staging** |
| Merge merchant auth handoff | `web/portal-login.js`, `web/app.js`, `merchant-dashboard/app.js` | None | One authoritative merchant sign-in | Merchant signs in once; ownership + verification checked in portal; no token in URLs | `tool/test_auth_access_control.mjs` | **Done — verified** |
| Web auth/role regression tests | `tool/test_auth_access_control.mjs`, `tool/prepare_test_sessions.py` | Existing staging accounts | Repeatable protection tests | All three roles plus MFA states tested against the live API and UI | `tool/test_*` suites | **Done — verified** |

## Phase 2 — Customer website and shopping experience

Status: **Complete on staging** (2026-11-28). Production application of migration 0043 awaits owner approval. See `docs/gokeya/25-phase2-product-discovery.md`.

| Task | Files | Expected outcome | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|
| Customer mobile/tablet navigation | `web/customer-dashboard.js/.css` | Drawer or bottom nav replacing horizontal strip | All eleven sections reachable; Escape/backdrop/active state; keyboard/screen-reader labels | Responsive browser tests at 320–1920 | **Done — verified** |
| Brand mark and account label | `web/customer-dashboard.js` | Official GOKEYA symbol + truthful account label | No "G" text mark; no invented membership name | Brand check test | **Done — verified** |
| Mobile menu auth state | `web/index.html`, `web/app.js` | Signed-in users see account/sign-out in mobile menu | No Sign in/Create account when signed in | Browser test after login | **Done — verified** |
| Product discovery polish | `web/app.js`, `web/product-discovery.js`, `web/product-discovery.css`, `web/product-rating.js`, `web/catalog-query.js`, `web/functions/index.js`, `web/functions/_shared/ssr.js` | Search-first, facets, ratings on cards | Real data only; no fabricated metrics; every filter in the URL; a rating only when an approved review exists | `tool/test_product_discovery.mjs` (23/23), `supabase/tests/0043_product_discovery_test.sql` (13/13), human-browse test | **Done — verified on staging** |
| Faceted catalogue RPC | `supabase/migrations/0043_product_discovery_facets.sql` | Server-side search, facets, sorting and pagination | `search_public_catalog` returns real rows + facet metadata; draft products are not public | `0043_product_discovery_test.sql` | **Done — verified on staging** |
| Server-rendered discovery | `web/functions/index.js` | A shared URL shows the same result set without JavaScript | `?q=`/`?category=` honoured; real status line; search value escaped | `tool/website_smoke_test.mjs` | **Done — verified** |
| Category-tile filtering | `web/market-carousel.js` | "Shop by Market" tiles filter the catalogue | Filter is in the query string, not the fragment | `tool/test_portals_carousel.mjs`, `tool/test_carousel_human.mjs` | **Done — verified** |

## Phase 3 — Customer Android application

| Task | Files | Expected outcome | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|
| Flutter toolchain availability | (environment) | `flutter`, `dart`, Android SDK | analyze/test/build run | `flutter analyze`, `flutter test` | **Blocked** — SDK missing |
| Login → customer dashboard routing | `lib/features/auth/*`, `lib/app/app.dart` | Signed-in customers land on `/customer/dashboard`; username gate | Router-level guard incl. restart/splash | Flutter tests once SDK available | **In progress** (implemented, untested) |
| Shared responsive shell | `lib/core/widgets/app_shell.dart`, customer pages | Phone bottom nav, wide NavigationRail | Active route reflects destination; no duplicate scaffolds; deep links work | Widget tests | **In progress** (implemented, untested) |
| Official logo assets | `lib/core/widgets/auth_widgets.dart` | `gokeya-wordmark.png` / `gokeya-launcher.png` in use | Sizing/fit correct on small headers | Golden/widget tests | **In progress** (implemented, untested) |
| Debug APK install + device test | (Android runner) | APK installed and exercised | Launcher icon, splash, navigation verified on device | Device E2E | **Blocked** |

## Phase 4 — Merchant dashboard and merchant Android experience

| Task | Files | Expected outcome | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|
| Single authoritative merchant dashboard | `lib/features/merchant/*`, `lib/app/app.dart` | One workspace with rail/drawer navigation | All previous components retained; no `/HomePage` round-trips | Flutter tests | **In progress** (implemented, untested) |
| KYC ownership validation | `merchant_providers.dart`, `merchant_repository.dart` | Forged `merchantId` rejected | Owner-scoped update; backend RLS authoritative | SQL/RPC tests | **In progress** (implemented, untested) |
| Merchant website assets + MIME | `merchant-dashboard/assets/**` | GOKEYA logo/OG/favicon load as images | Correct content-type; no HTML fallback | Curl MIME checks | **Implemented — verified** |
| Merchant workspace navigation parity | `merchant-dashboard/app.js` | Drawer parity with Flutter | All sections reachable on mobile | Browser tests | Verified earlier (19/19) |

## Phase 5 — Admin dashboard and administration tools

| Task | Files | Expected outcome | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|
| Web admin mobile drawer | `web/admin-dashboard.js/.css` | Accessible drawer replacing horizontal strip | All 14 sections; backdrop/Escape/active state | Responsive tests | **Implemented; historical passes recorded, current final regression pending** |
| Web admin front door | `web/app.js` | Staff + AAL2 required | Direct access guarded | Browser tests | **Implemented; historical access-control verification, fresh final regression pending** |
| Flutter admin gap review | `lib/features/admin/*` | 9 sections vs web 14; access-denied state | No partial workspace for non-staff | Flutter tests | **In progress** (implemented, untested) |
| Product approvals / Locations / Delivery on Android | `lib/features/admin/*` | Only if backend providers already support | No fake buttons; truthful absence | Flutter tests | Proposed — not implemented |

## Phase 6 — Payments, orders, delivery and notifications

| Task | Files | Expected outcome | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|
| Provider-independent payment backend | `supabase/functions/_shared/payment/*`, `supabase/migrations/0049`–`0063` | Atomic multi-store checkout, exact minor-unit accounting, verified provider transitions, idempotent webhooks and refunds | Amount/currency match, safe reads, append-only ledger and fixture cleanup | `supabase/tests/0049_payment_architecture_test.sql`; `supabase/tests/0058_payment_checkout_atomicity_test.sql` | **Verified on staging at SQL level** |
| Customer/merchant/admin payment surfaces | `web/`, `merchant-dashboard/`, `lib/` | Checkout, status/history/receipt, merchant finance and staff provider/payment tools | Responsive, accessible and contract-reviewed; PDF/print/share from verified receipt | Browser/Flutter tests | **In progress; final review pending** |
| Provider sandbox round trips | `supabase/functions/*` + secrets/config | Hosted checkout → verified webhook → reconciliation/refund | Real sandbox signature and amount/currency validation; duplicate delivery | Provider tests | **Blocked** — credentials and account approval |
| Live payments/payouts | Provider account + production config | No activation in this phase | Explicit owner, legal and provider approval required | Not applicable | **NO-GO / disabled** |
| Notification provider + scheduler | `supabase/functions/send-notification` + config | Email/WhatsApp delivery | Templates scoped correctly; GOKEYA branding | Provider tests | **Blocked** — credentials |
| Delivery OTP regression | `supabase/tests/delivery_otp_test.sql` | OTP states remain correct | 12 assertions | SQL tests | Verified |
| Interstate consolidation | new modules | Foundation only | Explicitly documented as provider-dependent | — | **Not implemented** |

## Courier extension — staging implementation and verification (5–6 December 2026)

Reports: `docs/gokeya/29-courier-backend.md` and
`docs/gokeya/courier-frontend-verification-20261205.md`.
Security recovery and remaining review:
`docs/gokeya/31-catalog-and-definer-security-20261205.md`.
Latest wording, merchant-paid commission and full-run boundaries:
`docs/gokeya/33-plain-language-courier-commission-20261205.md`.
Real staging delivery journey and repaired single-store handoff:
`docs/gokeya/34-delivery-journey-verification-20261206.md`.

| Task | Acceptance / required verification | Current disposition |
|---|---|---|
| Shared-auth private courier KYC and reviewer | Existing Auth, immutable private evidence, owner/reviewer isolation, MFA and no self-approval | 150 SQL checks plus fresh 114/114 real staging journey: valid synthetic-PNG byte upload/signing/expiry and actual reviewer approval verified. Physical identity/invalid-file security coverage pending. |
| Nearby/preferred merchant selection | Approved/unexpired/available directory, optional rounded area, no private KYC/contact exposure, own shipment and busy/duplicate guards | Actual merchant dialog assignment and bounded simultaneous real assignment requests verified in 114/114 journey; no load-test claim. |
| Package progress and consent-based GPS | Strict milestones, fresh post-collection customer samples, revocation/terminal stop, no courier-delivered bypass | 150 SQL checks, 20 lifecycle/transport helpers and updated 73/73 first-attempt synthetic browser passes; slow-consent freshness and visibility races covered. Actual-device integration remains a gate. |
| Physical GPS retention operation | Trusted service-only schedule invoking tested 24-hour cleanup; privacy/operations approval | Cleanup RPC verified; **scheduler not installed**. |
| Single-store preparation and verified handoff | Parent/store readiness stay synchronized, collection succeeds only when ready, customer reveals code and merchant verifies, terminal/multi-store safety, no payment transfer | Three existing RPCs repaired on staging (`20261206011510`) and customer button id fixed; deployed 86/86, courier 150/150, boundary 228/228 and real journey 114/114 pass. Multi-store shipment completion still incomplete. Fixtures removed; 22/22 baseline fingerprints unchanged. |
| Final frontend regression | Retain failures, unchanged-source manifests, desktop/mobile GPS-detail screenshots, shopper/merchant/staff and courier suites | Post-delivery affected run 6/6 suites pass, 320 frozen sources unchanged (report 34). Latest full run remains **22 PASS / 1 FAIL**, 23 suites, 314 sources unchanged; basic sign-in failed three times. Single diagnostic reproduced aborted Auth transport; connection repair/successful full run still required. Reports 32/33 retain earlier failures. |
| Plain labels and merchant-paid commission | Plain dashboard/delivery wording; 5% merchant deduction, no customer commission discount/surcharge | Language 13/13, commission contracts 15/15, synthetic browser 40/40 and deployed read-only calculation 11/11 passed. Delivery excluded; explicit vouchers separate. Native source-only; no financial-record rewrite. |
| Catalog and original anonymous-definer review | Preserve intended public APIs; role/ownership/MFA/NULL checks; rollback tests and fixture cleanup | Staging migrations recorded; fresh 2241/2241 moderation and 228/228 boundary checks; independent evidence 207/207. Broader authenticated-only review and other advisor issues remain. |
| Updated release archive | Credential gate, exact required courier files, independent archive verification after source/test freeze | Delivery-repair package: 638 files + manifest, 639 entries, 145 required files and independent 21/21. Final post-documentation build/digest/reverification evidence is external per report 34. Source integrity is not a whole-app pass, APK or production release. |

## Phase 7 — Testing, optimization and launch preparation

Full viewport matrix, accessibility passes, performance budgets, E2E for all three roles, security review, production runbook and rollback, owner sign-off gate.
Current gating disposition: **NO-GO** for production, live payments and ads.
