# GOKEYA remediation — findings and implementation plan (pre-change audit)

Read-only audit of the requested files and connected components. No source files were changed for this audit.

## Findings (with evidence)

1. **Flutter login lands on a placeholder home.** `lib/features/auth/presentation/login_page.dart:37-38` and `:100-102` route successful email/Google login to `/home` (or `/username-setup` first). `lib/features/auth/presentation/username_setup_page.dart:78` also routes to `/home`. `lib/features/home/presentation/home_page.dart:44-49` renders `Account verified` and **`User ID: <uuid>`** — an internal ID in ordinary customer UI. The richer `CustomerDashboardPage` (`lib/features/customer/presentation/customer_dashboard_page.dart`) is declared at `lib/app/app.dart:92` but has **no in-app navigation target**.

2. **Username enforcement is incomplete.** The check exists only inside login/register widgets. The router guard (`lib/app/app.dart:57-75`) and `SplashPage._finish()` (`splash_page.dart:53-61`) send signed-in users to `/home` without checking username.

3. **`AppShell` is dead code.** `lib/core/widgets/app_shell.dart` has zero usages (only self-references). No customer `NavigationBar` or `NavigationRail` exists. Customer screens mix `context.go` with `Navigator.push`, so pushed pages bypass the router guard and stack extra app bars.

4. **Merchant Flutter dashboards are split.** `/merchant/dashboard` (`MerchantDashboardPage`) is linked from `home_page.dart:118`; richer `MerchantBusinessDashboard` at `/merchant/business` has no navigation target. Neither has persistent navigation. Merchant ownership is scoped via `merchant_repository.dart:10-19` (`owner_user_id = auth.uid()`), but `/merchant/kyc` accepts an unvalidated `merchantId` query param (`app.dart:146-151`) and `submitKyc()` updates by merchant_id without an owner filter (`merchant_repository.dart:56-62`). Verification gating is UI-only in Flutter; authoritative enforcement relies on Supabase RLS/RPCs.

5. **Two merchant auth sessions on different origins.** Main site uses `paxi-auth-session` (`web/portal-login.js:25`); standalone dashboard uses `paxi-merchant-session` (`merchant-dashboard/app.js:5`). localStorage is not shared across origins, so a merchant can be asked to sign in twice. No token is passed in URL query strings — good.

6. **Web admin direct access is under-guarded.** `web/app.js:423-425` checks only `isSignedIn()` before rendering the admin shell; it does **not** call `is_staff` or check JWT `aal2` (the dedicated `/admin/login` portal does: `web/portal-login.js:225-233,415-441`). Backend RPCs/RLS remain authoritative, but the front door is inconsistent.

7. **Customer web mobile navigation is a horizontal strip.** `web/customer-dashboard.css:608-626` converts the sidebar into `flex-direction: row; overflow-x: auto` at ≤980px; all ten sections are present but hard to discover.

8. **Admin web mobile navigation is a horizontal strip.** `web/admin-dashboard.css:63-67` similarly uses `overflow-x: auto` at ≤900px; no drawer/backdrop/Escape support.

9. **Merchant brand assets are missing.** `merchant-dashboard/index.html:8,19` and `app.js:355` reference `/assets/brand/gokeya-horizontal.svg` and `/assets/brand/png/og-image-gokeya.png`, which are absent from `merchant-dashboard/assets/brand/`. The linked favicon `/assets/brand/favicon.svg` is still the legacy PAXI glyph; a correct GOKEYA favicon exists at `merchant-dashboard/favicon.svg` but is not referenced. Missing files fall through to SPA HTML with `text/html`, so the images are broken. Dev server MIME map itself is correct (`dev-server.mjs:22-32`).

9b. **Mobile menu still shows Sign in / Create account after login.** Static links at `web/index.html:117-127`; `renderAuthHeader()` only rewrites `.header-actions` (`web/app.js:117-153`), never `#mobile-menu`.

9c. **Admin shell front door** also relies on anon-key token fallback (`admin-dashboard.js:59`) and renders all 14 nav items before any staff check; some submodules check `is_staff`, the shell does not.

10. **Flutter brand assets are unused.** `lib/assets/brand/gokeya-*.png` exist and are declared in `pubspec.yaml`, but there are zero `Image.asset` references. Logos are drawn procedurally (`PaxiLogo` in `auth_widgets.dart:5-68`). Three legacy PNGs exist but are not declared.

11. **Flutter admin has 8 sections vs web 14.** Missing: Product approvals, Locations, Delivery, Roles & access. Referrals and Sales analytics exist only as tabs/charts inside other pages. No router role guard on `/admin` (`app.dart:152`); non-staff see a warning banner but the shell still renders (`admin_dashboard_page.dart:89-97,195-225`).

## Implementation plan (controlled stages)

1. **Flutter customer:** route login/username-setup to `/customer/dashboard`; remove user ID from `HomePage` and make it a marketplace browse hub; implement a shared responsive `AppShell` (phone bottom nav Home/Orders/Wishlist/Track/Account; wide-screen NavigationRail) and wrap customer screens; move support into account/orders; replace procedural mark with official GOKEYA wordmark/symbol assets.
2. **Flutter merchant:** merge `/merchant/dashboard` and `/merchant/business` into one authoritative dashboard with persistent NavigationRail/drawer navigation covering Dashboard, Store, Products, Inventory, Orders, Fulfilment, Coupons/Referrals, Analytics, Settings; keep all existing components; validate KYC merchant ownership; preserve approval gating.
3. **Merchant handoff:** main-site merchant entry points direct to the dedicated merchant portal sign-in; portal performs ownership + verification checks and owns session refresh/logout; no token in URLs; no assumption of cross-origin localStorage.
4. **Website navigation:** customer mobile/tablet drawer or bottom nav + More; admin mobile drawer with backdrop/Escape/active state; preserve all fourteen admin modules and ten customer sections.
5. **Website admin front door:** before rendering the shell, call `is_staff` and verify JWT `aal2`; keep backend RPC/RLS authoritative.
6. **Assets:** copy official GOKEYA wordmark/OG image into merchant asset paths; verify MIME; use official assets in Flutter widgets; keep palette/tokens unchanged.
7. **Tests:** extend/add regression tests for login destinations, role/MFA front doors, navigation accessibility, asset MIME and responsive layouts; run all executable suites; document blocked Flutter/APK tests honestly.
