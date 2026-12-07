# 24 — Phase 1 security remediation report

**Project:** GOKEYA (a marketplace by GOKE)
**Phase:** 1 — Critical architecture, security and authentication
**Date:** 2026-11-28
**Status:** Complete **on staging**. Production application awaits owner approval.
**Disposition:** unchanged — **NO-GO** for production, live payments and advertising.

---

## 1. Executive summary

Phase 1 closed the three verified backend authorisation gaps, put a real front door in front of
the web admin control centre, and made multi-factor authentication completable from the product
interface instead of the Supabase dashboard. One additive migration (`0042`) and one new
browser suite were added. All 23 browser access-control checks and all 10 SQL security checks
pass; the full existing regression suite (16 further suites) was re-run green, and the final
isolated run through `tool/run_test_suite.sh` passed **15/15 suites with 0 failures**.

Nothing in this phase changed an application ID, a signing key, an authentication identity, a
technical identifier, an order reference prefix, an existing row, or an existing table. The
production Supabase project was **not** touched.

---

## 2. What changed

### 2.1 Backend — migration `0042_phase1_security_hardening` (staging only)

| Object | Type | Change |
|---|---|---|
| `rpc_rate_limit_counters` | new table | Fixed-window rate-limit counters. RLS enabled, no `anon`/`authenticated` grant, `service_role` only. Client identifiers are hashed. |
| `rpc_rate_limit_hit(text,integer,integer)` | new function | Server-only counter increment; returns `false` once the limit is exceeded. |
| `rpc_client_fingerprint()` | new function | Server-only hashed client identifier derived from request headers. |
| `lookup_public_order(text,text)` | replaced | Rate limited: **240/min per client**, **20/min per order reference**. Response body and matching rules unchanged. |
| `generate_referral_code(uuid,uuid,text,uuid)` | replaced | Caller may credit only their own account or a store they own. Staff (MFA-backed `is_staff()`) and `service_role` keep the override. `referral_link` is now origin-relative `/r/<code>`. |
| `log_location_access(text,uuid,text)` | replaced | Staff-only (MFA-backed) or `service_role`; validated resource type; referenced row must exist; purpose truncated to 500 chars. |

Manual rollback: `supabase/rollbacks/0042_phase1_security_hardening.rollback.sql`
(lives **outside** `supabase/migrations/` so it can never be applied by `db push`).

### 2.2 Web front end

| File | Change |
|---|---|
| `web/app.js` | `verifyAdminAccess()` now verifies `is_staff` **and** the JWT `aal2` claim before the admin shell is rendered, and reads the caller's own `staff_roles` row (self-scoped RLS) purely to explain *why* access was refused. |
| `web/portal-login.js` | New TOTP challenge step in the admin portal: `POST /auth/v1/factors/{id}/challenge` + `/verify`. A valid code returns an AAL2 session which is persisted and used to open the control centre. Invalid codes are rejected with a readable message. The authenticator secret never reaches the browser. |
| `web/portal-login.css` | `.pl-hint` style for the new field helper text. |
| `web/customer-dashboard.js` | Drawer focus fix (see §4, bug 1). |
| `web/admin-dashboard.js` | Drawer focus fix (see §4, bug 1). |
| `web/referrals.js` | A failed first referral-code generation after campaign creation is surfaced to the merchant instead of being swallowed. |
| `merchant-dashboard/app.js` | Same referral-failure surfacing in the merchant portal. |

### 2.3 Test infrastructure

| File | Purpose |
|---|---|
| `tool/test_auth_access_control.mjs` | New permanent browser suite — 23 checks covering the admin front door, the API-level `is_staff` contract, the MFA completion flow, mobile menu auth state, customer/admin drawer behaviour, the merchant handoff and merchant asset MIME types. |
| `tool/prepare_test_sessions.py` | Moved into the repository so sessions are reproducible without a temporary script. Signs in the three staging accounts, completes the admin TOTP challenge so the session carries `aal2`, writes `/tmp/paxi_test_sessions.json`. All credentials overridable by environment variable. |
| `tool/run_test_suite.sh` | New isolated test runner (see §3.5). Runs the browser suites one at a time, reclaims orphaned Chromium, refreshes the staging sessions before each suite, and retries once on a transient network error. |
| `tool/capture_phase1_evidence.mjs` | New capture script for the Phase 1 screenshots and `evidence/phase1-summary.json`. |
| `tool/package_release.py` | New reproducible packaging script with a hard credential gate (see §7). |
| `supabase/tests/0042_security_hardening_test.sql` | New SQL regression suite — 10 checks, self-cleaning. |
| `supabase/tests/reset_audit_fixtures.sql` | Restores the staging audit fixtures (orders, products, coupon, ticket, staff role, audit rows) to their documented initial state. Required before **and** after `tool/test_all_accounts.mjs`, which is not idempotent. |
| `tool/test_mobile_menu.mjs` | Fixed a pre-existing flake (it queried the Chromium debugging endpoint after a fixed 1.5 s wait; it now retries for up to 15 s). |

---

## 3. Verification performed (all actually executed)

### 3.1 SQL security suite — 10/10

`supabase/tests/0042_security_hardening_test.sql` against staging, with self-cleaning fixtures.

| Step | Verified behaviour |
|---|---|
| A1 | A customer cannot create a referral code attributed to another user, and no row is written. |
| A2 | A customer **can** create a referral code for their own account. |
| A3 | A merchant owner can create a merchant code for their own store. |
| A4 | A merchant owner cannot create a merchant code for an unowned store. |
| A5 | Staff (AAL2) can still create a code on behalf of a store. |
| B1 | A non-staff account cannot write the location audit trail. |
| B2 | Staff can record location access for a real order (exactly one audit row). |
| B3 | Location audit rows require an existing resource. |
| C1 | A legitimate anonymous order lookup still returns the correct result. |
| C2 | Repeated lookups for the same reference are throttled (19 allowed / 6 blocked of 25). |
| cleanup | 0 leftover users / merchants / orders / campaigns. |

### 3.2 Browser access-control suite — 23/23

`node tool/test_auth_access_control.mjs`

| Area | Result |
|---|---|
| API `is_staff` contract | `false` for customer, `false` for merchant, `true` for staff AAL2, `false` for staff AAL1 |
| Guest → `/admin/dashboard` | redirected to `/admin/login`, admin shell never rendered |
| Customer → `/admin/dashboard` | redirected with "This account is not authorized for administration." |
| Merchant → `/admin/dashboard` | redirected to `/admin/login` |
| Staff without MFA → `/admin/dashboard` | redirected with "Admin access requires multi-factor authentication. Complete MFA and sign in again." |
| Staff with MFA → `/admin/dashboard` | allowed, 14 sections rendered |
| Admin sign-in (password only) | authenticator-code form shown |
| Invalid authenticator code | rejected, "That code was not accepted…" |
| Valid authenticator code | session upgraded to `aal2`, control centre opened with 14 sections |
| Mobile menu (signed out / signed in) | "Sign in + Create account" / "Account + Sign out" |
| Customer drawer | 10 sections, official brand image, backdrop, focus on close button, Escape close, focus return, backdrop close, section activation |
| Admin drawer | 14 sections, Escape close |
| Merchant handoff | points at `:8789/dashboard`, URL carries no token |
| Merchant sign-in | no `paxi-merchant-session` created on the main site |
| Merchant brand assets | 6 assets served as `image/*`, no HTML fallback |

> **Later change.** The customer drawer had **10 sections** at the time of Phase 1. The Phase 3–4
> human-centred audit added an eleventh section, **Legal & privacy**, so the count is now 11. The
> figures in this table are the Phase 1 measurements and are kept as they were recorded; the current
> count is in `26-phase3-phase4-human-audit.md` and `docs/CURRENT_STATUS.md`.

### 3.3 Full regression suite re-run

| Suite | Result |
|---|---|
| `website_smoke_test.mjs` | PASS |
| `test_auth_flows.mjs` | 18/18 |
| `test_all_accounts.mjs` | 58/58 (after the documented fixture reset) |
| `test_portal_ui_actions.mjs` | 6/6 |
| `test_portals_carousel.mjs` | PASS |
| `test_carousel_human.mjs` | 9/9 |
| `test_guest_to_account.mjs` | 4/4 |
| `test_merchant_flow.mjs` | 19/19 |
| `test_responsive_human.mjs` | ALL PASS (10 viewports) |
| `test_gokeya_brand_check.mjs` | PASS (11 routes) |
| `test_home_ux.mjs` | PASS |
| `test_human_browse.mjs` | PASS |
| `test_reviews_ui.mjs` | PASS |
| `test_mobile_menu.mjs` | PASS |
| `test_web_login.mjs` | PASS |
| `npm run build:functions` (web + merchant) | PASS (Wrangler 4.168.0) |

### 3.4 Staging facts after the migration

44 applied migrations · 47 public tables · 73 public functions · 101 RLS policies · 4 storage buckets · 0 leftover `sec-test-*` users.

### 3.5 Isolated runner — 15/15 suites pass

The final Phase 1 verification was executed through `tool/run_test_suite.sh`, which runs each
suite in its own process on this memory-constrained device.

| Suite | Result |
|---|---|
| `website_smoke_test` | PASS — SSR routes, SEO, sale price, escaping, sitemap/robots, public config |
| `test_web_login` | PASS — website login → customer dashboard |
| `test_mobile_menu` | PASS — hamburger menu toggles |
| `test_portals_carousel` | PASS — unauthenticated `/admin` redirects to `/admin/login` |
| `test_home_ux` | PASS — reduced-motion users see the final state with no animation |
| `test_carousel_human` | PASS — 9/9 gesture checks |
| `test_guest_to_account` | PASS — 4/4 steps |
| `test_reviews_ui` | PASS — admin review/moderation workspace loads with an AAL2 session |
| `test_merchant_flow` | PASS — 19/19 checks |
| `test_portal_ui_actions` | PASS — admin product-review workspace loads for the staff account |
| `test_responsive_human` | PASS — all checks (10 viewports) |
| `test_gokeya_brand_check` | PASS — 11 routes show GOKEYA branding only |
| `test_human_browse` | PASS — mobile scroll, no overflow, footer links reachable |
| `test_auth_flows` | PASS — 18/18 checks |
| `test_auth_access_control` | PASS — 23/23 access-control checks |

**Totals: 15 suites | PASS 15 | FAIL 0.** Separately, `test_all_accounts.mjs` was re-run against
reset fixtures and passed **58/58**.

**Ordering rule (important for anyone repeating this).** `tool/test_all_accounts.mjs` is **not
idempotent**: it advances order status, moves a product through review, creates a coupon, a
support ticket, a staff role and audit rows. It must run **after**
`supabase/tests/reset_audit_fixtures.sql`, and the fixtures must be reset **again afterwards**,
or `test_portal_ui_actions` fails with "test order not shown" and `test_merchant_flow` renders the
wrong section heading. The fixture state was re-verified as clean after the final 15-suite run
(orders `paid,paid`; 2 products; 0 coupon; 0 staff role; 0 audit rows).

---

## 4. Bugs found and fixed during this phase

1. **Drawer focus never moved to the close button.** The panel is `visibility: hidden` for the first transition frame, so the synchronous `focus()` call was rejected by the browser. Fixed in `web/customer-dashboard.js` and `web/admin-dashboard.js` (focus on the next frame, with one timed retry). Regression-tested in both dashboards.
2. **Staff without MFA were told they were "not authorized for administration".** `is_staff()` requires `aal2`, so the MFA-specific message was unreachable. Fixed by reading the caller's own `staff_roles` row (self-scoped RLS, no new RPC) purely for the explanation.
3. **There was no way to complete MFA from the interface.** A staff member could not obtain an AAL2 session without leaving the product. Added the TOTP challenge step to `web/portal-login.js`; the secret is never exposed to the browser.
4. **`tool/test_mobile_menu.mjs` was flaky.** Fixed the Chromium-startup race (retry for up to 15 s).
5. **Test sessions were not reproducible.** The suites depended on `/tmp/paxi_test_accounts.py`. Added `tool/prepare_test_sessions.py` to the repository.
6. **Referral-code failures were silent.** A campaign could be created with no first code and no message. Both surfaces now report it.
7. **Test failures were being caused by the test harness, not the application.** A first full run
   of the 15-suite set reported 8 failures. Diagnosis: (a) the admin AAL2 session minted by the MFA
   challenge is short-lived, so a long run hit `JWT expired` mid-suite; (b) `test_all_accounts.mjs`
   had left the shared staging fixtures mutated, so `test_merchant_flow` rendered the wrong
   section heading and `test_portal_ui_actions` could not find the test order; (c) the device's
   100 % full disk and 3.8 GB RAM caused transient `EAI_AGAIN` / `ECONNABORTED` / "Chromium did not
   start" failures and dev servers being killed under memory pressure. Fixed in
   `tool/run_test_suite.sh`: it refreshes the staging sessions before every suite, guarantees both
   dev servers are up, reclaims orphaned Chromium between suites, and retries once on a transient
   network error. With the fixtures reset, all **15/15** suites pass and the three "failures"
   disappeared — none of them was a product defect.
8. **`supabase/tests/reset_audit_fixtures.sql` was not part of the documented run order.** It is
   now recorded in §3.5 and in the test-accounts documentation so the audit suite is repeatable.

Two test-side bugs were also corrected and must not be confused with product defects: the first SQL
fixture used a 19-character reference (real references are 18), and the TOTP helper in the
browser suite originally decoded base32 as base64.

---

## 5. Evidence

| File | Content |
|---|---|
| `evidence/phase1-admin-blocked-customer.png` | Customer redirected from `/admin/dashboard` to `/admin/login`, no admin shell rendered |
| `evidence/phase1-admin-mfa-challenge.png` | Admin portal asking for the 6-digit authenticator code ("Staff access is confirmed for **Super Admin**, but this session has not completed multi-factor authentication.") |
| `evidence/phase1-admin-mfa-rejected.png` | Invalid code rejected in place, session stays at AAL1 |
| `evidence/phase1-admin-control-centre.png` | Control centre open after the upgrade — 14 sections, stored session `aal2` |
| `evidence/phase1-customer-drawer-mobile.png` | Customer mobile drawer open — 10 sections, backdrop visible, focus on the close button |
| `evidence/phase1-admin-drawer-mobile.png` | Admin mobile drawer open — 14 sections, focus on the close button |
| `evidence/phase1-summary.json` | Machine-readable capture summary (paths, titles, section counts, `aal` claim) |
| `evidence/postlogin-*.png` | Refreshed post-login screenshots for customer (desktop/mobile), merchant and admin |
| `supabase/tests/0042_security_hardening_test.sql` | Executable SQL regression suite |
| `tool/test_auth_access_control.mjs` | Executable browser regression suite |

---

## 6. Files changed in this phase

**New**
- `supabase/migrations/0042_phase1_security_hardening.sql`
- `supabase/rollbacks/0042_phase1_security_hardening.rollback.sql`
- `supabase/tests/0042_security_hardening_test.sql`
- `tool/test_auth_access_control.mjs`
- `tool/prepare_test_sessions.py`
- `tool/run_test_suite.sh`
- `tool/capture_phase1_evidence.mjs`
- `tool/package_release.py`
- `docs/gokeya/24-phase1-security-remediation.md`
- `docs/gokeya/evidence/phase1-*.png`, `docs/gokeya/evidence/phase1-summary.json`

**Modified**
- `web/app.js`, `web/portal-login.js`, `web/portal-login.css`
- `web/customer-dashboard.js`, `web/admin-dashboard.js`
- `web/referrals.js`, `merchant-dashboard/app.js`
- `tool/test_mobile_menu.mjs`
- `docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/KNOWN_ISSUES.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`
- `STAGING_TEST_ACCOUNTS.md`, `FEATURE_MATRIX.md`, `docs/gokeya/README.md`, `docs/gokeya/evidence/TEST_EVIDENCE.md`

**Not changed by this phase but required to repeat the verification:** `supabase/tests/reset_audit_fixtures.sql`
was already in the repository; Phase 1 only documented its required position in the run order.

---

## 7. Release package

`tool/package_release.py` rebuilds `/sdcard/Download/gokeya-commerce-complete.zip` from the
working tree. It is **credential-gated**: the archive is not written until a scan of the actual
file contents has passed.

**Excluded from the archive**

| Excluded | Reason |
|---|---|
| `node_modules/` | Re-installable dependency tree (277 MB). |
| `web/.npm-cache/` | Local npm download cache (241 MB) — not source. |
| `web/.wrangler/`, `merchant-dashboard/.wrangler/` | Local build output. |
| `tool/__pycache__/`, `*.pyc` | Python bytecode cache. |
| `web/.dev.vars`, `merchant-dashboard/.dev.vars` | **Local credential files.** |
| `.dart_tool/`, `build/`, `.git/` | Toolchain and VCS artefacts. |

The example templates (`.env.example`, `.env.json.example`, `merchant-dashboard/.dev.vars.example`)
are kept so a recipient can configure the project.

**Blocking scan** — the package is aborted if any packaged file contains: a `sb_secret_` key, a
JWT-shaped token, a private-key block, a real (non-placeholder) service-role / Flutterwave /
Turnstile / SMTP secret assignment, the literal value of the Supabase anon key from
`web/.dev.vars`, or the staging MFA TOTP secret. Placeholder values (`YOUR_…`, `<…>`, `...`,
`changeme`, …) are recognised as documentation and do not trip the gate.

**Reported (not blocking)** — the staging Supabase project id and the staging test-account
password are documented staging defaults, not production secrets. They are counted and listed in
the package manifest so a recipient always knows exactly what they have received.

**Package contents:** 416 source files + `GOKEYA_PACKAGE_MANIFEST.json` (12.2 MB).
`web` 157 · `lib` 67 · `supabase` 49 · `docs` 44 · root 35 · `merchant-dashboard` 31 ·
`tool` 30 · `test` 3.

**Independent archive verification — 13/13 passed**

| Check | Result |
|---|---|
| No `node_modules`, `.npm-cache`, `.wrangler`, `__pycache__`, `*.pyc`, `.dart_tool/` | PASS |
| No `.dev.vars`; the three example config files present | PASS |
| All Phase 1 code, migration, rollback, test, docs and screenshot files present | PASS |
| No anon key, MFA secret, JWT, `sb_secret_` key or private-key block anywhere in the archive | PASS |
| Manifest present, valid and matching the archive contents | PASS |
| Zip CRC integrity | PASS |

The previous package (113 MB) included the 241 MB npm cache; the new package is source-only.

**Final rebuild (2026-11-28, after the runner and documentation edits).**
`python3 tool/package_release.py` → 416 source files, 417 archive entries, 12.2 MB,
`/sdcard/Download/gokeya-commerce-complete.zip`. The packager's own credential scan reported
**PASS** and confirmed the staging project id and staging test password as *documented*,
non-blocking values. The finished zip was then re-read by a **separate independent script** (not
the packager) — **16/16 checks passed**: no forbidden path segment and no `.dev.vars`; zip CRC
intact; manifest file list matching the archive in both directions and `file_count` correct;
manifest `credential_scan` = `PASS`; all Phase 1 code/migration/rollback/tests/docs present; no
`sb_secret_` key, JWT, private-key block, Flutterwave/Turnstile/SMTP/service-role secret
assignment; and the literal anon keys and the staging MFA TOTP secret all absent.

---

## 8. Database changes

| Environment | Change |
|---|---|
| **Staging** `ychrpqszowkdaywtfmca` | `0042_phase1_security_hardening` applied. 44 migrations recorded. Additive only: 1 new table, 2 new functions, 3 functions replaced with identical signatures and return types. No row was modified or deleted outside test fixtures. |
| **Production** | **No change.** Awaiting owner approval. |

---

## 9. Known issues after this phase

Unchanged from the pre-Phase 1 list and still open: refund-worker defects (`stock_quantity`
undefined, `order_id` not selected), notification template scoping, `sendgrid` provider
unsupported, `notification_outbox.updated_at` missing, missing public SELECT policies on
`avatars`/`store-assets`, `get_public_catalog()` missing an `approval_status` filter (0035),
duplicate policy name in 0019, Flutter toolchain absence, payment/notification/OAuth
credentials, legal content, domain/DNS, migration drift (`0023–0028` remote-only) and the
absence of version control.

Newly recorded in this phase:
- **MFA enrolment** (a new device) still requires the Supabase dashboard. The portal can
  *complete* a challenge for an already-enrolled authenticator, but cannot enrol one.
- **Merchant SSO across origins** remains unresolved: the website and the standalone portal
  keep separate sessions by design. The handoff is token-free and ownership-verified, but a
  true single sign-on needs a same-site deployment or an owner-approved architecture.
- **Evidence screenshots** in `docs/gokeya/evidence/` were regenerated on 2026-11-28 with the
  Phase 1 changes; they will need refreshing again after the next approved change.
- **The device filesystem is full** (108 GB volume at 100 %, ~800 MB free) and the device has
  only 3.8 GB of RAM with heavy swap use. This is an environment risk to the user's device, not
  an application defect, but it is the direct cause of the transient DNS/Chromium/dev-server
  failures seen during testing and it will also break the next phase's build and capture work.
  Freeing space is recommended before Phase 2 starts.

---

## 10. Remaining tasks

1. **Phase 2** — customer website polish: product discovery, facets and ratings on cards (starts after owner acknowledgement).
2. Post-login information-architecture rearrangement — **not started**, awaiting the owner's specification.
3. Flutter/Android verification once the toolchain is available.
4. Payment sandbox, notification providers and Google OAuth once credentials exist.
5. Legal content and clearance.

---

## 11. Owner approval required

| # | Item | Why |
|---|---|---|
| 1 | Apply `0042_phase1_security_hardening` to **production** | DDL on the live database; staging already carries it. |
| 2 | Shared-SSO decision for the merchant portal | Architectural; affects deployment topology. |
| 3 | Git initialisation and branch strategy | The repository is not version-controlled; there is no rollback history beyond the manual SQL rollback file. |
| 4 | Flutter toolchain and payment-sandbox environment | Enables the blocked verification work. |
| 5 | Post-login navigation/footer rearrangement specification | Explicitly deferred by instruction. |
| 6 | Domain/DNS, production Cloudflare deployment, live payments, paid ads | Out of scope for Phase 1; still NO-GO. |

---

## 12. Explicitly not claimed

No Flutter analysis, Flutter test, APK build, APK install or device test was executed — the
SDK, runner and device are unavailable. No Google OAuth end-to-end test, no payment settlement
or refund test, no notification-provider delivery test, no accessibility or performance audit,
and no trademark/domain clearance were performed. No production deployment was made and no
production data was changed.
