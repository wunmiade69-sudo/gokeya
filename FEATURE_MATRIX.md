# GOKEYA — Feature Matrix (verified 2026-11-28)

Status key: ✅ Complete & tested · 🟡 Implemented, not fully tested · 🟠 Partial · ⛔ Not implemented · 🔒 Blocked externally

| Area | Feature | Status | Evidence |
|---|---|---|---|
| Architecture | Single Supabase backend, shared by web + Flutter | ✅ | `web/.dev.vars`, `pubspec.yaml`, all RPCs |
| Brand | Original GOKE/GOKEYA identity, 16 SVG + 15 PNG assets, new design tokens and typography | ✅ | `web/assets/brand/gokeya-*`, `goke-*`, `GOKEYA_ASSET_INVENTORY.md`; brand check 11 routes PASS |
| Backend | GOKEYA branding config + notification titles | ✅ | Additive migrations 0040 + 0041 applied to staging; verified |
| Backend | **Phase 1 security hardening** — referral ownership, staff-only location audit, rate-limited public order lookup | ✅ | Migration `0042_phase1_security_hardening` applied to **staging**; `supabase/tests/0042_security_hardening_test.sql` 10/10, 0 leftover fixtures. Production application awaits owner approval. |
| Web | Cinematic hero, responsive layouts, mobile menu, hamburger, "Shop with Peace" logo | ✅ | `styles.css`, `paxi-peace.svg`, `test_responsive_human.mjs` at 7 viewports PASS |
| Web | Shop by Market carousel (14 categories) | ✅ | Real touch/mouse/trackpad gestures; `test_carousel_human.mjs` 9/9 PASS (previous capture bug fixed) |
| Web | Foodstuffs/Drinks categories + licensed imagery; no ILLUSTRATIVE labels | ✅ | `VISUAL_ASSET_INVENTORY.md`, 31 WebP assets; browser test confirms no disclaimer labels |
| Auth | Email signup/login, verification, reset, username | ✅ | `web/auth.js`, `test_auth_flows.mjs` 18/18 |
| Auth | Google sign-in web + Android | 🔒 | Code ready; OAuth credentials owner-supplied |
| Auth | Customer portal `/login`, `/account` | ✅ | `app.js`, `customer-dashboard.js` |
| Auth | Merchant portal `/merchant/login` + `/merchant/dashboard` | ✅ | `portal-login.js`, backend ownership check, handoff page; browser test PASS |
| Auth | Admin portal `/admin/login`, MFA/AAL2 gate | ✅ | `portal-login.js` + `is_staff`/AAL2 RPC checks; password → TOTP challenge → AAL2 session verified in-browser (`tool/test_auth_access_control.mjs` 23/23) |
| Backend | RLS, staff roles, RBAC, AAL2 RPCs | ✅ | Migrations 0001–0034 |
| Backend | Product verification workflow + reviews/ratings moderation | ✅ | Migrations 0035 and 0039 applied to staging; RPC eligibility and audit enforced server-side; the public catalogue now requires `approval_status = 'approved'` (0043) |
| Web | Product discovery: search, category/price/on-sale/rating facets, sort, pagination, shareable URL state | ✅ | `web/product-discovery.js`, `web/product-discovery.css`; `search_public_catalog` RPC (0043, staging); `tool/test_product_discovery.mjs` 23/23 + `0043_product_discovery_test.sql` 13/13 |
| Web | Ratings on product cards — only when an approved review exists | ✅ | `web/product-rating.js` shared by the client and SSR cards; the tested review is created through the real customer path (`tool/seed_review_fixture.mjs`) |
| Delivery | Delivery confirmation OTP | ✅ | Migration 0036 applied; 12/12 SQL security checks passed; customer reveal, merchant verification, staff override UIs wired |
| Customer | Dashboard, orders, wishlist, addresses, notifications, coupons, referrals, support, reviews & ratings | ✅ | `customer-dashboard.js` + `product-reviews.js`; user/merchant/admin flows tested |
| Customer | Guest browse → sign-in/signup → linked checkout → persistent session | ✅ | `app.js`/`auth.js`; `test_guest_to_account.mjs` 4/4 PASS |
| Merchant | Workspace: analytics, products, inventory, orders, coupons, referrals, onboarding, settings, hamburger | ✅ | `merchant-dashboard/`; `test_merchant_flow.mjs` 19/19 PASS |
| Merchant | Product image multi-upload, store branding | 🟡 | `product-images.js`, `storage.js` |
| Admin | Control centre: overview, analytics, customers, merchants, refunds, support, audit, roles, product approvals | ✅ | `web/admin-dashboard.js` at `/admin`; **front door requires staff + MFA** — guest/customer/merchant/staff-without-MFA are blocked (23/23 access-control suite); product approvals route wired |
| Admin | Location / risk / delivery workspaces | ✅ | `admin-location.js`, `admin-risk.js`, `admin-delivery.js`; location audit writes are now staff-only server-side (0042) |
| Admin | Promotions + referral workspaces | 🟡 | `promotions.js`, `referrals.js` |
| Payments | Flutterwave checkout, webhook, reconciliation, refunds | 🟡 | 7 Edge Functions active; sandbox tests pending |
| Payments | Staff refund interface | 🟡 | Web admin + Flutter admin call Edge Function only |
| Inventory | Atomic reservation/release/cleanup | 🟡 | Migration 0018; RPCs deployed |
| Notifications | Outbox worker | 🟡 | Function deployed; provider credentials pending |
| Delivery | Assignments, agent lifecycle, live pings, map | 🟡 | Migration 0032 + admin modules; consent/legal gate pending |
| Interstate shipping | Consolidated shipping | ⛔ | Not implemented |
| Returns/disputes | structured workflow | ⛔ | Support tickets exist; formal returns module not built |
| Flutter | Purple theme, auth, dashboards, admin centre | 🟡 | Source complete; no SDK to analyze/build |
| QA | JS syntax, SSR smoke, browser login, menu, carousel/portals, home UX | ✅ | `tool/test_*.mjs` — all PASS |
| QA | Full three-account action audit + UI audits | ✅ | `test_all_accounts.mjs` 58/58; `test_portal_ui_actions.mjs` 6/6; `test_carousel_human.mjs` 9/9; `test_merchant_flow.mjs` 19/19; responsive, guest, browse, reviews tests PASS |
| QA | **Phase 1 access-control + SQL security suites** | ✅ | `test_auth_access_control.mjs` 23/23; `supabase/tests/0042_security_hardening_test.sql` 10/10; full regression suite re-run green 2026-11-28 |
| QA | **Phase 2 discovery + SQL discovery suites** | ✅ | `test_product_discovery.mjs` 23/23; `supabase/tests/0043_product_discovery_test.sql` 13/13; isolated runner **16 suites, PASS 16, FAIL 0**; `test_all_accounts.mjs` 58/58; release package packager scan PASS + independent re-read 20/20 |
| QA | Super Admin role-scoped permissions | ✅ | Migrations 0037 + 0038 applied after audit exposed real gaps |
| QA | Flutter analyze/test/build, E2E, sandbox | 🔒 | Tooling/credentials unavailable |
| Legal | Privacy/terms/shipping/refund policies | ⛔ | Deferred by owner instruction |

Disposition: NO-GO for ads/live payments until blocked items are resolved.
