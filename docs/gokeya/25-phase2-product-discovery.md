# 25 — Phase 2 product discovery report

**Project:** GOKEYA (a marketplace by GOKE)
**Phase:** 2 — Customer website product discovery (search, facets, ratings)
**Date:** 2026-11-29 (finalised; the regression run was executed on 2026-11-28)
**Status:** Complete **on staging**. Production application of migration 0043 awaits owner approval.
**Disposition:** unchanged — **NO-GO** for production, live payments and advertising.

---

## 1. Executive summary

Phase 2 turned the customer homepage into a search-first marketplace surface. A shopper can now
search, filter by category, price, "on sale" and minimum rating, change the sort order, page
through the result set, and share any result set as a URL that restores exactly what they were
looking at. Product cards show a rating **only** when a real approved review exists.

The work needed one additive backend migration (`0043`), one new browser suite, one new SQL
regression suite, and a genuine end-to-end review fixture that is created through the real
customer path (admin delivery override → customer review → admin moderation) rather than written
directly into the table.

Two pre-existing product defects were found and fixed while doing it: a **stale Analytics render
overwrote whichever merchant-dashboard page the merchant had just navigated to**, and the
"Shop by Market" **category tiles never actually filtered anything** because the filter was placed
inside the URL fragment (`/#discover?category=…`), which the catalogue never read.

A third defect was closed on the backend: `get_public_catalog()` did not require
`approval_status = 'approved'`, so a **draft product was publicly visible**. That is the gap that
was recorded in `docs/KNOWN_ISSUES.md`; it is now closed on staging by migration 0043.

Nothing in this phase changed an application ID, a signing key, an authentication identity, a
technical identifier, an order reference prefix, an existing production row, or an existing table.
The production Supabase project was **not** touched.

---

## 2. What changed

### 2.1 Backend — migration `0043_product_discovery_facets` (staging only)

| Object | Type | Change |
|---|---|---|
| `get_public_catalog(text,text,integer)` | replaced | **Same signature, same public field list**, plus two additions: (a) `products.approval_status = 'approved'` is now required, so a draft or submitted product can no longer appear in the public catalogue; (b) `average_rating` and `review_count` are exposed, computed **only** from approved `product_reviews`. No private column is exposed — customer, KYC, staff and inventory-quantity fields remain private. |
| `search_public_catalog(text,text,bigint,bigint,boolean,numeric,text,integer,integer)` | **new** | Read-only, `security definer`, `stable`. Returns `{items, total, facets}` — the filtered product rows together with the facet metadata the discovery UI needs. Granted to `anon` and `authenticated`. |

**Facet semantics** (documented in the migration so the UI can describe them honestly):

* The **category** facet is counted over the whole search result, *ignoring* the currently selected
  category, so a shopper can always see which other categories exist and switch to them.
* The **price**, **on-sale** and **rating** facets are counted *inside* the selected category.
* The **search term always applies** to every facet.

**Price bounds** are whole **naira** in the URL (`?min=&max=`); the client converts them to kobo at
the RPC boundary.

Manual rollback: `supabase/rollbacks/0043_product_discovery_facets.rollback.sql`
(lives **outside** `supabase/migrations/` so it can never be applied by `db push`).

### 2.2 Web front end

| File | Change |
|---|---|
| `web/product-rating.js` | **New.** The single source of truth for rating markup, used by both the client-rendered card and the server-rendered card, so the two can never disagree. Renders nothing at all when there is no approved review — never a zero, never an invented score. |
| `web/product-discovery.js` | **New.** Owns the discovery UI: search field, facet rail (category, price, on sale, minimum rating), sort control, result count and pagination. Every filter is written to the URL. Facet counts come from the server and describe the real result set — nothing is counted, ranked or estimated in the browser. A facet with nothing behind it is not rendered. |
| `web/product-discovery.css` | **New.** Facet rail, filter chips, rating row and responsive rules. Gold is used as an accent only. |
| `web/catalog-query.js` | Extended with `readDiscoveryFilters()` / `writeDiscoveryFilters()`; fixed an `isSearchTile` `ReferenceError`. |
| `web/app.js` | Mounts the discovery module, renders the rating on product cards, carries the synchronised discover markup and handles the category tiles. |
| `web/functions/index.js` | The server-rendered homepage now calls `search_public_catalog` and honours the URL's `q` and `category`, so a shared or bookmarked link shows the same result set **without JavaScript**. It renders the cards and a real status line, and escapes the search value. |
| `web/functions/_shared/ssr.js` | The SSR product card renders the shared rating markup (same module as the client). |
| `web/market-carousel.js` | Category tile links changed from `/#discover?category=x` to `/?category=x#discover` — the old form put the filter inside the URL fragment, which the catalogue never read, so the tile did not filter anything. |

### 2.3 Test infrastructure

| File | Purpose |
|---|---|
| `tool/test_product_discovery.mjs` | **New permanent browser suite — 23 checks** covering layout, real products, the result count, server-rendered category facets, sort, price inputs, search, URL state, category filtering, rating rendering and agreement with the server data, the rating facet, shared-URL restore and the absence of uncaught page errors. |
| `tool/seed_review_fixture.mjs` | **New.** Creates and removes one genuine approved review on the staging fixture product through the **real customer path** (admin `admin_override_delivery` → customer `submit_product_review` → admin `admin_moderate_review`). Idempotent: it skips the delivery override when the fixture order is already `delivered`. |
| `supabase/tests/0043_product_discovery_test.sql` | **New SQL regression suite — 13 checks**, self-cleaning: a failed assertion rolls back every fixture automatically. |
| `supabase/tests/reset_audit_fixtures.sql` | Extended to clear the seeded review and its audit rows. |
| `tool/run_test_suite.sh` | Now runs **16 suites**; the discovery suite is bracketed by `prepare_suite` / `cleanup_suite` hooks that seed and remove the review fixture. |
| `tool/website_smoke_test.mjs` | Mock updated for `search_public_catalog` (returns `{items,total,facets}`); the product fixture gained the two rating fields; the expected RPC list was updated. |
| `tool/test_portals_carousel.mjs`, `tool/test_carousel_human.mjs` | Assertions updated to the corrected `/?category=<id>#discover` link form. |
| `tool/test_human_browse.mjs` | Navigation race fixed with a document sentinel (`Page.navigate` returns before the new document exists, so a DOM-only wait can be satisfied by the *old* page). |
| `tool/test_auth_access_control.mjs`, `tool/test_auth_flows.mjs`, `tool/test_all_accounts.mjs` | One retry on a transport failure (`fetchWithRetry`); Chromium-start retry; the mobile menu now waits for the injected session before it is opened. |
| `tool/run_test_suite.sh` | Retries a failing suite up to three times and keeps one log per attempt, so an environmental failure is separated from a real defect and never reported as a clean first-time pass. |

---

## 3. Verification performed (all actually executed)

### 3.1 SQL regression suite — 13/13

`supabase/tests/0043_product_discovery_test.sql` against staging, with self-cleaning fixtures
(0 leftovers).

| Area | Verified behaviour |
|---|---|
| A. Public catalogue rules | A draft product, an out-of-stock product and a product from an unapproved store are all hidden from the catalogue. |
| B. Real ratings | Rating aggregates count **approved** reviews only; a product with no approved review reports zero reviews; an unapproved review does not influence the average. |
| C. Faceted behaviour | Category, price, on-sale and minimum-rating filters all apply; sorting and pagination behave. |
| D. Facet data | The facet metadata describes the real result set (category counts ignore the selected category; the other facets are counted inside it). |

### 3.2 Browser discovery suite — 23/23

`node tool/test_product_discovery.mjs`

| Area | Result |
|---|---|
| Layout | The two-column discovery layout becomes ready only when there is a facet rail to show. |
| Real products | The catalogue renders real products from staging and shows a real result count. |
| Facets | The category facet is rendered from server data; the price inputs are present; the sort control offers five options. |
| Search | Typing filters the catalogue and the term is written to the URL. |
| Category | The category facet filters the catalogue and the filter is written to the URL. |
| Sort | The sort control changes the order and the choice is written to the URL. |
| Ratings | No card shows an invented zero rating; the rendered ratings agree with the server rating data; a product with an approved review shows its real rating (`5.0 (1)` with five filled stars); the rating is exposed to assistive technology (`aria-label` "Rated 5.0 out of 5 from 1 review"); the rating facet renders with a real count and filters the catalogue. |
| Sharing | A shared URL restores the search term and the sort order; a price bound is applied and recorded in the URL. |
| Hygiene | No uncaught page errors. |

### 3.3 The rating fixture is real

The rating that the suite asserts on is **not** a hand-written row. `tool/seed_review_fixture.mjs`
signs in as the admin, overrides the fixture order to `delivered` through `admin_override_delivery`,
signs in as the customer, submits the review through `submit_product_review` (which requires a
delivered order, a 3–120 character title, a 10–4000 character body and one review per user and
product), and has the admin moderate it with `admin_moderate_review`. Only then does the catalogue
report `average_rating = 5`, `review_count = 1`. The fixture is removed again after the suite.

### 3.4 Full regression suite — 16/16

`tool/run_test_suite.sh` (all 16 browser/API suites, each in its own process, sessions refreshed
before each suite, one log per attempt):

| Suite | Result |
|---|---|
| `website_smoke_test` | PASS |
| `test_web_login` | PASS |
| `test_mobile_menu` | PASS |
| `test_portals_carousel` | PASS |
| `test_home_ux` | PASS |
| `test_carousel_human` | PASS (9/9) |
| `test_guest_to_account` | PASS (4/4) |
| `test_reviews_ui` | PASS |
| `test_merchant_flow` | PASS (19/19) |
| `test_portal_ui_actions` | PASS |
| `test_responsive_human` | PASS (10 viewports) |
| `test_gokeya_brand_check` | PASS (11 routes) |
| `test_human_browse` | PASS |
| `test_auth_flows` | PASS (18/18) |
| `test_auth_access_control` | PASS (23/23) |
| `test_product_discovery` | PASS (23/23) |

**Suites: 16 | PASS 16 | FAIL 0** — every suite passed on its first attempt in this run.
Separately, `node tool/test_all_accounts.mjs` passed **58/58** against freshly reset fixtures, and
both SQL suites were re-run on staging: `0042_security_hardening_test.sql` **10/10** and
`0043_product_discovery_test.sql` **13/13**, both with zero leftover fixtures.

The staging fixture state was re-verified as clean after the run and after the account audit:
reviews 0, orders `paid,paid`, 2 products, 0 coupon, 1 staff role (the legitimate admin account),
0 audit rows for the fixture entities.

Both Cloudflare Pages function bundles compile with Wrangler 4.168.0 (`npm run build:functions` in
`web/` and in `merchant-dashboard/`).

### 3.5 Release package

`python3 tool/package_release.py` → **426 source files + manifest (427 entries, 12.2 MB)** at
`/sdcard/Download/gokeya-commerce-complete.zip`. The packager's own credential scan passed before
the archive was written.

The finished archive was then re-read by `tool/verify_release_package.py` — a **separate script
that does not import the packager**, so a defect in the packager cannot hide behind the packager's
own report. **20/20 independent checks passed**: CRC integrity; no forbidden path segment and no
`.dev.vars`; the manifest file list matching the archive in both directions and `file_count`
correct; the manifest's `credential_scan.result` = `PASS`; all 18 required Phase 1 and Phase 2
code/migration/rollback/test/doc files present and non-empty; the three example configuration
templates present; no `sb_secret_` key, JWT, private-key block, Flutterwave secret, service-role
key, payment-secret, turnstile-secret or SMTP-password assignment; and the literal anon keys and
the staging MFA TOTP secret absent.

---

## 4. Bugs found and fixed during this phase

1. **A stale render overwrote the page the merchant had just navigated to.** Two instances of the
   same defect existed in the merchant portal. `merchant-dashboard/analytics.js` rendered its
   skeleton and then its result unconditionally, so a slow Analytics request that resolved after
   the merchant had moved to another section replaced that section with the Analytics view —
   fixed with a load token plus a `state.currentRoute` guard before `render()` / `renderError()`.
   The same race affected every other async page renderer in `merchant-dashboard/app.js`: a slow
   `products` response that resolved after the merchant had already opened `orders` replaced the
   Orders page with the Products table (observed in the browser suite as
   `Nav section /orders — heading="Products"`). Fixed centrally with a **route epoch**:
   `handleRoute()` increments it on every route change, and each renderer captures it on entry and
   abandons its result if the route changed while the data was loading. Regression-tested:
   `test_merchant_flow` 19/19, repeatedly.
2. **The "Shop by Market" category tiles never filtered anything.** The links were
   `/#discover?category=x`; the query string inside the fragment is never read by the catalogue, so
   every tile landed on the unfiltered marketplace. Fixed to `/?category=x#discover` in
   `web/market-carousel.js`, with the carousel suites updated to the corrected form.
3. **The server-rendered homepage had an empty product grid.** When the discover markup was
   synchronised across `web/app.js`, `web/index.html` and `web/functions/index.js`, the SSR body
   kept an empty `#product-grid`. The SSR now renders the real cards and a real status line, and
   the smoke test's mock was updated for the new RPC (it previously answered 404, which surfaced
   as a 503 homepage).
4. **A draft product was publicly visible.** `get_public_catalog()` had no `approval_status`
   filter. Closed by migration 0043 — this was the item recorded in `docs/KNOWN_ISSUES.md`.
5. **The review fixture could not be re-seeded.** `admin_override_delivery` refuses an order that
   is no longer in progress, so a second run of the discovery suite failed. The seed script now
   reads the order status first and only overrides when the override is actually needed.
6. **The `isSearchTile` handler threw a `ReferenceError`.** Fixed in `web/catalog-query.js`.
7. **Test-harness defects (not product defects)** — recorded here so they are not confused with the
   product bugs above: the Chromium startup race (fixed with a retry in the affected suites), the
   `Page.navigate` race in `test_human_browse.mjs`, the mobile-menu assertion that opened the menu
   before the injected session had been applied, the transport failures (`EAI_AGAIN`,
   `ECONNREFUSED`, `fetch failed`) caused by the saturated device, and the `test_web_login.mjs`
   exit code that could be non-zero after a successful assertion when Chromium had not opened its
   debugging port in time.

---

## 5. Evidence

| File | Content |
|---|---|
| `supabase/tests/0043_product_discovery_test.sql` | Executable SQL regression suite (13 checks, self-cleaning). |
| `tool/test_product_discovery.mjs` | Executable browser regression suite (23 checks). |
| `tool/seed_review_fixture.mjs` | Creates/removes the genuine approved review through the real customer path. |
| `supabase/rollbacks/0043_product_discovery_facets.rollback.sql` | Manual rollback, outside `supabase/migrations/`. |
| `docs/gokeya/evidence/TEST_EVIDENCE.md` | The executed-evidence table, updated for Phase 2. |

---

## 6. Files changed in this phase

**New**
- `supabase/migrations/0043_product_discovery_facets.sql`
- `supabase/rollbacks/0043_product_discovery_facets.rollback.sql`
- `supabase/tests/0043_product_discovery_test.sql`
- `web/product-rating.js`
- `web/product-discovery.js`
- `web/product-discovery.css`
- `tool/test_product_discovery.mjs`
- `tool/seed_review_fixture.mjs`
- `tool/verify_release_package.py`
- `docs/gokeya/25-phase2-product-discovery.md`

**Modified**
- `web/app.js`, `web/catalog-query.js`, `web/market-carousel.js`, `web/index.html`
- `web/functions/index.js`, `web/functions/_shared/ssr.js`
- `merchant-dashboard/analytics.js`
- `tool/run_test_suite.sh`, `tool/website_smoke_test.mjs`, `tool/test_portals_carousel.mjs`,
  `tool/test_carousel_human.mjs`, `tool/test_human_browse.mjs`, `tool/test_auth_access_control.mjs`,
  `tool/test_auth_flows.mjs`, `tool/test_all_accounts.mjs`, `tool/test_mobile_menu.mjs`,
  `tool/test_reviews_ui.mjs`, `tool/test_guest_to_account.mjs`
- `supabase/tests/reset_audit_fixtures.sql`
- `docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/KNOWN_ISSUES.md`,
  `docs/IMPLEMENTATION_PLAN.md`, `docs/DATABASE_SCHEMA.md`, `docs/DESIGN_SYSTEM.md`,
  `docs/gokeya/README.md`, `docs/gokeya/evidence/TEST_EVIDENCE.md`

---

## 7. Database changes

| Environment | Change |
|---|---|
| **Staging** `ychrpqszowkdaywtfmca` | `0043_product_discovery_facets` applied. 45 migrations recorded. Additive only: 1 function replaced with an identical signature, 1 new public function. No row was modified or deleted outside test fixtures. |
| **Production** | **No change.** Awaiting owner approval. |

---

## 8. Known issues after this phase

Unchanged and still open: the refund-worker defects (`stock_quantity` undefined, `order_id` not
selected), notification template scoping, the unsupported `sendgrid` provider,
`notification_outbox.updated_at` missing, the missing public SELECT policies on `avatars` and
`store-assets`, the duplicate policy name in 0019, the Flutter toolchain absence, the
payment/notification/OAuth credentials, the legal content, the domain/DNS work, the migration
drift (`0023–0028` remote-only) and the absence of version control.

Recorded in this phase:

- **The device filesystem is full** (108 GB volume at 100 %, ~0.8 GB free) and the device has
  3.8 GB of RAM with heavy swap use. Measured app start-up time on this device is **3–8 seconds**
  for the 51-file module graph, and it can exceed a suite's patience window under load. This is an
  environment risk to the device, not an application defect, but it is the direct cause of the
  transient Chromium/CDP failures recorded above. Freeing space is recommended before Phase 3.
- **MFA enrolment** (a new device) still requires the Supabase dashboard.
- **Merchant SSO across origins** remains unresolved by design.

---

## 9. Remaining tasks

1. **Phase 3** — customer Android application (blocked on the Flutter/Dart/Android toolchain).
2. Post-login information-architecture rearrangement — **not started**, awaiting the owner's
   specification.
3. Payment sandbox, notification providers and Google OAuth once credentials exist.
4. Legal content and clearance.

---

## 10. Owner approval required

| # | Item | Why |
|---|---|---|
| 1 | Apply `0043_product_discovery_facets` to **production** | DDL on the live database; staging already carries it. Without it, production keeps showing draft products and has no faceted search. |
| 2 | Git initialisation and branch strategy | The repository is not version-controlled; there is no rollback history beyond the manual SQL rollback files. |
| 3 | Flutter toolchain and payment-sandbox environment | Enables the blocked verification work. |
| 4 | Post-login navigation/footer rearrangement specification | Explicitly deferred by instruction. |
| 5 | Domain/DNS, production Cloudflare deployment, live payments, paid ads | Out of scope for Phase 2; still NO-GO. |

---

## 11. Explicitly not claimed

No Flutter analysis, Flutter test, APK build, APK install or device test was executed — the SDK,
runner and device are unavailable. No Google OAuth end-to-end test, no payment settlement or
refund test, no notification-provider delivery test, and no accessibility or performance audit were
performed. No production deployment was made and no production data was changed.
