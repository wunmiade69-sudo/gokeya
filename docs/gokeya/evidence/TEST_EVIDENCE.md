# 22.5 — Test evidence (executed in this environment)

Environment: local Termux/Linux shell with Node 22, Chromium headless CDP, local dev servers :8788/:8789, staging Supabase `ychrpqszowkdaywtfmca`. No physical device, no Android emulator, no Flutter SDK.
Screenshots are real CDP captures saved in `evidence/`.

> **Updated 2026-11-28 (Phase 2).** The Phase 2 discovery suite and SQL suite were added and the
> whole regression suite was re-run green on that date. See `../25-phase2-product-discovery.md`.
>
> **Updated 2026-11-29 (Phases 3–4 and the human-centred audit).** The regression suite now runs
> 17 suites and passes 17/17; the role-separation inspection (23/23), the customer-settings
> inspection (20/20), the voucher suite (37/37) and the responsive sweep (40 measurements) were
> added, and the release archive was rebuilt and independently re-verified. See
> `../26-phase3-phase4-human-audit.md`.
>
> **Updated 2026-11-30 (Phase 5).** The regression suite now runs **19 suites** and passes 19/19;
> the site information-architecture suite (40/40), the merchant and staff back-navigation suite
> (47/47) and the three Phase 5 SQL suites (17/17, 7/7, 12/12) were added, and the release
> archive was rebuilt (527 files + manifest) and independently re-verified (20/20). See
> `../26-phase3-phase4-human-audit.md` §8.

| Test | Environment | Device | Viewport | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|
| **Phase 5 remediation** (one address per screen, public-read repair, account closure) | staging + browser | Chromium | mixed | 15 defects found and fixed, one address per screen | 15/15 defects fixed, 19/19 suites green | **Passed** | `../26-phase3-phase4-human-audit.md` §8 |
| **Full regression suite (Phase 5)** (19 browser/API suites, one process each) | local + staging | Chromium | mixed | 19/19 suites pass | **PASS 19, FAIL 0** | **Passed** | `tool/run_test_suite.sh` |
| **Site information architecture** (canonical addresses, curated homepage, guest wishlist gating, category → catalogue, Back/Forward, settings danger zone) | staging + browser | Chromium | 1440x900 + 390x844 | 41/41 | 41/41 | **Passed** | `tool/test_site_navigation.mjs` |
| **Merchant and staff back navigation** (every workspace page, phone drawer, 14 staff sections, separate staff addresses) | staging + browser | Chromium | 1440x900 + 390x844 | 47/47 | 47/47 | **Passed** | `tool/test_portal_back_navigation.mjs` |
| **Phase 5 SQL public-read visibility** | staging SQL | Postgres | n/a | 17/17, 0 leftover fixtures | 17/17, 0 leftover | **Passed** | `supabase/tests/0046_public_read_visibility_test.sql` |
| **Phase 5 SQL customer wishlist read** | staging SQL | Postgres | n/a | 7/7, 0 leftover fixtures | 7/7, 0 leftover | **Passed** | `supabase/tests/0047_customer_wishlist_read_test.sql` |
| **Phase 5 SQL account closure** | staging SQL | Postgres | n/a | 12/12, 0 leftover fixtures | 12/12, 0 leftover | **Passed** | `supabase/tests/0048_customer_account_closure_test.sql` |
| **Phase 3–4 human-centred audit** (customer / merchant / staff separation, 17 points) | staging + browser | Chromium | mixed | 17 points audited, every defect fixed | 17/17 points reported, 15 defects fixed | **Passed** | `../26-phase3-phase4-human-audit.md` |
| **Full regression suite (Phase 3–4)** (17 browser/API suites, one process each) | local + staging | Chromium | mixed | 17/17 suites pass | **PASS 17, FAIL 0** (final run: every suite on the first attempt) | **Passed** | `tool/run_test_suite.sh` |
| **Role separation** (customer, merchant, staff; each in a real browser) | staging + browser | Chromium | 1440x900 | 23/23 | 23/23 | **Passed** | `evidence/roles/role-separation.json` + 29 PNGs |
| **Customer settings** (addresses, profile, username, e-mail, password, notifications, privacy, legal) | staging + browser | Chromium | 1440x900 | 20/20 | 20/20 | **Passed** | `evidence/settings/customer-settings.json` + 9 PNGs |
| **Voucher flow** (discovery, apply, invalid, expired, minimum spend, usage limit, wrong product, wrong store, already used, duplicate, removal, server-side total) | staging + browser | Chromium | 1440x900 | 37/37, 0 skips | 37/37, 0 skips | **Passed** | `tool/test_voucher_flow.mjs` |
| **Responsive sweep** (10 viewports × 4 customer routes, measured) | local browser | Chromium | 320x568 … 1920x1080 | 40 measurements, no overflow | 40 measurements, no overflow | **Passed** | `evidence/responsive/responsive-sweep.json` + 20 PNGs |
| **Phase 2 product discovery** (search, facets, sort, pagination, URL state, ratings on cards) | staging + browser | Chromium | 1440x900 | 23/23 | 23/23 | **Passed** | `tool/test_product_discovery.mjs` |
| **Phase 2 SQL discovery** (public-catalogue rules, approved-review-only ratings, faceted behaviour, facet metadata) | staging SQL | Postgres | n/a | 13/13, 0 leftover fixtures | 13/13, 0 leftover | **Passed** | `supabase/tests/0043_product_discovery_test.sql` |
| **Phase 2 isolated regression run** (all 16 browser/API suites, one process each) | local + staging | Chromium | mixed | 16/16 suites pass | **PASS 16, FAIL 0** | **Passed** | `tool/run_test_suite.sh` |
| **Release package** (credential gate + independent archive re-read) | local | — | n/a | no secrets, no build artefacts, manifest + CRC valid | packager scan PASS + **20/20 independent re-read** (527 files + manifest, 528 entries, 27.1 MB) | **Passed** | `tool/package_release.py`, `tool/verify_release_package.py` |
| **Phase 1 access control** (admin front door, MFA completion, drawers, merchant handoff) | staging + browser | Chromium | 1440x900 / 390x844 | 23/23 | 23/23 | **Passed** | `tool/test_auth_access_control.mjs`, `evidence/phase1-*.png` |
| **Phase 1 SQL security** (referral ownership, location audit, order-lookup rate limit) | staging SQL | Postgres | n/a | 10/10, 0 leftover fixtures | 10/10, 0 leftover | **Passed** | `supabase/tests/0042_security_hardening_test.sql` |
| SSR smoke / SEO / escaping | local | Node | n/a | PASS | PASS | Passed | `node tool/website_smoke_test.mjs` |
| Auth API | staging | Node HTTP | n/a | 18/18 | 18/18 | Passed | `tool/test_auth_flows.mjs` |
| Three-account action audit | staging | Node HTTP | n/a | 58/58 | 58/58 after fixture reset | Passed | `tool/test_all_accounts.mjs` |
| Customer/merchant/admin dashboards | staging+browser | Chromium | 1440x900 | 6/6 | 6/6 | Passed | `tool/test_portal_ui_actions.mjs`, `evidence/postlogin-*.png` |
| Carousel gestures | local browser | Chromium touch/mouse | 390x844 + desktop | 9/9 | 9/9 | Passed | `tool/test_carousel_human.mjs` |
| Guest → sign-in → checkout → logout | local browser | Chromium | 1440x1000 | 4/4 | 4/4 | Passed | `tool/test_guest_to_account.mjs` |
| Merchant workspace | staging browser | Chromium | 1440x1000 | 19/19 | 19/19 | Passed | `tool/test_merchant_flow.mjs` |
| Responsive matrix (10 viewports) | local browser | Chromium | 320x568 … 1920x1080 | no overflow | all pass | Passed | `tool/test_responsive_human.mjs`, `evidence/home-*.png` |
| Brand check (11 routes) | local browser | Chromium | 1440x900 | no visible PAXI | no visible PAXI | Passed | `tool/test_gokeya_brand_check.mjs` |
| Reviews/ratings UI | staging browser | Chromium | 1440x1000 | 3 screens load | PASS | Passed | `tool/test_reviews_ui.mjs` |
| Migrations 0040/0041 | staging SQL | Postgres | n/a | values + no legacy titles | verified | Passed | SQL assertions via Supabase MCP |
| Flutter analyze/unit/widget/integration | local | — | n/a | — | not executed | **Blocked** | Flutter/Dart SDK missing |
| APK debug/release build & install | local | — | n/a | — | not executed | **Blocked** | no SDK, runner, keystore or device |
| Google OAuth E2E | staging | — | n/a | — | not executed | **Blocked** | credentials not configured |
| Payment sandbox & refunds | staging | — | n/a | — | not executed | **Blocked** | provider secrets not configured |
| Maestro / performance / accessibility audit | local | — | n/a | — | not executed | **Not tested** | tools not configured |
| External UX research | web | — | n/a | — | HTTP 402/503/404 | **Blocked** | external endpoints unavailable |

## Phase 1 evidence screenshots (2026-11-28)

| Screenshot | What it shows |
|---|---|
| `phase1-admin-blocked-customer.png` | A customer session requesting `/admin/dashboard` is redirected to `/admin/login`; the admin shell is never rendered. |
| `phase1-admin-mfa-challenge.png` | The admin portal asks the staff member for the current 6-digit authenticator code after the password sign-in. The authenticator secret is not present in the DOM. |
| `phase1-admin-mfa-rejected.png` | An invalid code is rejected in place with a readable message; the session stays at AAL1. |
| `phase1-admin-control-centre.png` | After a valid code the session is upgraded to `aal2` and the 14-section control centre opens. |
| `phase1-customer-drawer-mobile.png` | Customer mobile drawer open: 10 sections, backdrop visible, focus on the close button. (The drawer now has **11** sections — see `../26-phase3-phase4-human-audit.md`; this capture is the Phase 1 record.) |
| `phase1-admin-drawer-mobile.png` | Admin mobile drawer open: 14 sections, focus on the close button. |
| `phase1-summary.json` | Machine-readable capture summary (paths, titles, section counts, `aal` claim). |

All of these are real Chromium CDP captures of the live staging application — see
`tool/capture_phase1_evidence.mjs`.
