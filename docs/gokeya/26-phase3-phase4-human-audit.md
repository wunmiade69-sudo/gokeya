# 26 — Human-centred audit: website, customer experience and Android app

**Phase:** 3–4 and the human-centred UX audit (customer website + Android application)
**Date:** 29 November 2026
**Environment:** local Linux, Node 22, Python 3.13, Chromium headless CDP, dev servers `:8788`/`:8789`,
staging Supabase `ychrpqszowkdaywtfmca`
**Scope:** the customer shopping site, the merchant portal, the staff control centre and the Android
application, audited as three separate experiences with one shared backend.

> **Overall status: NOT READY FOR STAGING**
>
> Every defect that this audit found on the **website** has been fixed and re-verified on staging
> (17/17 browser suites, 58/58 account actions, 10/10 and 13/13 SQL suites, 20/20 settings checks,
> 23/23 role checks, 37/37 voucher checks). The blockers that remain are **not** website defects:
> they are the unconfigured payment sandbox, the unapproved legal copy, the missing Android toolchain
> and device, and the owner decisions that have not been made.
>
> Staging is therefore one approval away **for the website** — the code and the database are already
> there and green — but the product as a whole is not ready, because the Android application has
> never been compiled or run and the payment and legal paths cannot be exercised. Production is
> further away still. See §7 for the decision list.

---

## 1. How this audit was carried out

Nothing in this report is inferred from reading source code alone. Every claim marked **Verified**
was produced by one of the following, and the evidence is in `docs/gokeya/evidence/`:

| Evidence | What it is | Where |
|---|---|---|
| Responsive sweep | 40 real measurements (10 viewports × 4 customer routes) taken in a browser | `evidence/responsive/` (20 PNGs + `responsive-sweep.json`) |
| Role-separation inspection | 23 checks across the customer, merchant and staff experiences, in a browser | `evidence/roles/` (`role-separation.json` + 29 PNGs) |
| Customer-settings inspection | 20 checks that write to staging and read the values back | `evidence/settings/` (`customer-settings.json` + 9 PNGs) |
| Journey screenshots | 21 screenshots of the customer journey | `evidence/journeys/` |
| Executed suites | 17 browser suites, 1 account-action suite, 2 SQL suites | `docs/TEST_RESULTS.md` |

The Android application could **not** be run: this device has no Flutter or Dart SDK, no Android
runner, emulator or handset. Every Android statement below is therefore marked either
**Implemented (untested)** or **Blocked**, never "Verified".

---

## 2. The seventeen points

Severity: **Critical** / **High** / **Medium** / **Low** / **Info**.

### Point 1 — Three separated experiences — **Severity: Info (resolved)**

*Finding.* The customer site, the merchant workspace and the staff control centre shared one
navigation and one sign-in surface, so a shopper could see merchant and staff entry points and a
staff account could land in the customer interface.

*Fixed.* The three experiences now have separate shells. The customer experience keeps its header
and mobile bottom navigation; the merchant workspace renders only merchant navigation
(`evidence/roles/role-separation.json`: `/dashboard:customerNav=false` across all eight merchant
sections); the staff control centre runs in its own portal shell with the customer header, bottom
navigation and public footer removed. The customer footer no longer advertises either portal, and
the automated suites now **assert** that (`tool/test_responsive_human.mjs`,
`tool/test_human_browse.mjs`).

*Verified.* 23/23 role checks, 17/17 suites.

### Point 2 — The backend is the authority, not the front door — **Severity: High (resolved)**

*Finding.* Hiding a link is not security. The admin front door checked only "is somebody signed in",
and the Android app had no role guard at all.

*Fixed.* Every front door now asks the backend. `public.is_staff()` requires a staff role **and** an
MFA (`aal2`) session; the Android router resolves `is_staff` (the backend RPC) and the caller's own
store row before it will open `/admin` or `/merchant/*`, and redirects anyone else to the customer
dashboard. The database policies and RPCs were never relaxed.

*Verified.* `tool/test_auth_access_control.mjs` 23/23 — a guest, a customer, a merchant and a staff
member without MFA are all refused; `tool/test_all_accounts.mjs` 58/58 — a customer cannot edit a
product or call a merchant RPC, a merchant cannot call an admin RPC, and an admin RPC rejects an
`aal1` token.

### Point 3 — Customer navigation — **Severity: Medium (resolved)**

*Finding.* The customer interface had no dependable header on phones and no product-discovery
destination.

*Fixed.* A consistent header (brand, Discover, Categories, Search, Wishlist, Bag, Account), a
five-destination mobile bottom navigation (Home, Discover, Orders, Wishlist, Account) and a drawer on
wider screens. The Android bottom navigation was rebuilt to the same shape, with the bag moved into
the header as a live-count button and order tracking kept as a header action.

*Verified.* `tool/test_responsive_human.mjs` (all checks passed at all ten viewports) and the
responsive sweep (`evidence/responsive/responsive-sweep.json`).

### Point 4 — Back, state and dead ends — **Severity: Medium (resolved)**

*Finding.* A browser Back could sign the shopper out, and the return path after signing in was
inconsistent.

*Fixed.* The bag lives in browser storage and is never touched by sign-in, sign-out or navigation.
`?next=` and a stored checkout intent are honoured first, so a shopper who was sent to checkout
returns to checkout with the bag intact. Opening an administration address no longer signs a
customer out — only a staff session is cleared, so multi-factor enrolment can still be completed.

*Verified.* `tool/test_guest_to_account.mjs` 4/4 — browse → gated checkout → sign in → reload →
second tab → sign out → protected account.

### Point 5 — Discover is a real discovery experience — **Severity: High (resolved)**

*Finding.* Discover was a promotional landing page rather than a product-discovery tool.

*Fixed.* Search, category facets, price bounds, on-sale and minimum-rating filters, five sort
orders, a real result count, pagination, product cards, wishlist actions, live availability and
pricing — all driven by the server, with every filter written to the URL so a result set can be
shared and restored exactly. Facet counts describe the real result set and a facet with nothing
behind it is not rendered. The Android Discover page was rebuilt on the same server RPC with a
two-column grid.

*Verified.* `tool/test_product_discovery.mjs` 23/23 and `supabase/tests/0043_product_discovery_test.sql`
13/13 (no fake rows: the rating used by the browser suite is created through the real customer and
moderation paths).

### Point 6 — Compact cards and honest ratings — **Severity: Medium (resolved)**

*Finding.* Product cards used oversized imagery and prices on phones, and the store name and
sale price were set in 9.5 px type — below a readable size.

*Fixed.* The phone grid is two columns, the description is hidden, and every card label is at least
11 px (the store name is now 11.5 px on wide screens and 11 px on phones, the sale pill 11 px).
A rating appears **only** when at least one approved review genuinely exists; no card shows an
invented zero rating.

*Verified.* `tool/test_responsive_human.mjs` now fails if any card label drops below 11 px; the
40-measurement sweep reports no overflow at any viewport.

### Point 7 — Checkout is a dedicated step — **Severity: High (resolved)**

*Finding.* Checkout was reachable from several places at once and the Android app sent incomplete
customer data.

*Fixed.* The bag is a separate preview screen with quantity and removal controls; checkout is its
own step with fulfilment method, delivery details, a saved-address picker, a promo field and the
order summary. The Android checkout now sends the signed-in customer id, a promo code and the
picked-up or delivery choice, and it checks stock with the same rule the server uses
(`available_quantity < quantity` is refused).

*Verified.* `tool/test_voucher_flow.mjs` 37/37 and the journey screenshots
`evidence/journeys/checkout.png`, `checkout-address.png`, `bag.png`.

### Point 8 — Vouchers are decided by the server — **Severity: High (resolved)**

*Finding.* A discount calculated in the browser is a discount a shopper can forge.

*Fixed.* The browser sends a code and never a discount. The Edge Function re-validates the voucher
with `validate_coupon` before it creates an order, and the amount it uses is the amount the server
returned.

*Verified.* 37/37 checks cover discovery, application, an invalid code, an expired code, a minimum
spend, a usage limit, a wrong product, a wrong store, an already-used code, duplicate application,
removal, the checkout total, the request contract and the source of the payment function.
`supabase/tests/seed_voucher_fixtures.sql` now creates the two staging fixtures the suite depends
on, so those two cases cannot silently turn into skips.

### Point 9 — Cart and fulfilment behaviour — **Severity: Medium (resolved)**

*Finding.* The Android bag could not be adjusted, and the stock status of a product was not checked
before checkout.

*Fixed.* The Android bag preview supports quantity increase, quantity reduction and removal; the
web bag already did. Out-of-stock products cannot be added, and checkout refuses an item that is no
longer available with a readable message instead of a failed payment.

*Verified.* `tool/test_guest_to_account.mjs` (bag preserved and gated checkout), the voucher suite
(stock and total checks) and the Android source review (the client rule matches the server rule).

### Point 10 — Orders, payment status and confirmation — **Severity: Medium (partially blocked)**

*Finding.* The order confirmation path could not be exercised end to end because no payment
provider is configured.

*Status.* **Blocked, deliberately.** `web/.dev.vars` has no Turnstile site key, so the checkout
verification widget never completes and the pay button stays disabled. No live payment, order or
transaction has been created, and none was simulated. The order-creation, webhook, reconciliation
and refund paths therefore remain unverified and are listed as a launch blocker.

*Verified to the limit.* The server-side order creation is exercised by the account-action suite
(58/58) and the SQL suites; the browser-to-payment handoff is not.

### Point 11 — Account dashboard and settings work and persist — **Severity: High (resolved)**

*Finding.* The settings screens were decorative: saving a name or an address did nothing that
lasted.

*Fixed.* The customer dashboard has eleven working sections. Delivery addresses can be added,
edited, made default and deleted, and the default address is offered at checkout. The profile form
saves the name, username and phone number through the database, and the username is checked against
the database before it is saved. Notification preferences, privacy choices and the legal documents
are all reachable from the account.

*Verified.* 20/20 settings checks, each of which writes a value, reads it back after a reload and
restores the original value (`evidence/settings/customer-settings.json`).

### Point 12 — Email and password changes — **Severity: High (resolved, one path blocked)**

*Finding.* The profile form could not change the email address or the password.

*Fixed.* The password is changed through the authentication service and the shopper signs in with
the new password immediately. The email change is a real request: the authentication service sends
a confirmation and mirrors the new address into the profile only when the confirmation arrives.

*Blocked, honestly.* The staging SMTP service is rate limited (`over_email_send_rate_limit`, 429),
so the confirmation e-mail cannot be delivered here and the request cannot be completed in this
environment. The database side of the mirror was verified directly in SQL, and the
`0045_customer_email_change` migration additionally prevents a customer from editing the protected
profile fields by hand while still allowing the confirmed e-mail mirror.

*Verified.* The email request reaches the account service and returns a readable message; the
password change and restore both succeed; the SQL mirror checks pass.

### Point 13 — Legal documents and consent — **Severity: Medium (resolved in code, blocked on content)**

*Finding.* The large public legal footer appeared on authenticated pages, while the legal documents
themselves were hard to find from the account.

*Fixed.* The public footer is no longer part of the authenticated experience; the legal documents are
reachable from **Account → Legal & privacy**, and the consent banner and privacy choice still work.

*Blocked, honestly.* The three policy documents render an explicit placeholder that says the content
is pending owner review. The consent mechanism is real; the legal copy is not written. That is an
owner decision, not a code defect.

*Verified.* The settings inspection opens all three policy pages and records their content; the
customer footer no longer carries the legal block.

### Point 14 — Android application — **Severity: High (implemented, untested)**

*Finding.* The Android app shared the customer's navigation with the merchant and staff screens,
rendered raw database errors, had no discovery experience, and had no haptics.

*Fixed.* A router guard resolves the staff and merchant roles before it opens a protected address.
Every raw error string was replaced with a readable sentence across the customer, merchant and
staff screens. The Discover page was rebuilt with search, category chips, sort, filters, a real
result count and a two-column grid. The category and wishlist paths that tried to read the
`merchants` table directly (which customers may not read) now resolve the public store slug through
the catalogue RPC. Checkout gained the customer id, the promo field, the saved-address picker and a
stock pre-check. Haptics were added: a light tick on a navigation or selection change, a soft tap
when an item enters or leaves the bag, a firmer confirmation when a checkout starts — and the
shopper can switch them off in **Account → Haptic feedback**.

*Not verified.* **Blocked.** There is no Flutter or Dart SDK, no Android runner, emulator or device
on this machine, so the application has not been compiled, installed, or run. `flutter analyze` and
`flutter test` could not be executed, the APK could not be built, the launcher and splash screens
could not be seen, and **the haptics could not be felt**. The Dart sources were checked with a
brace/paren/bracket balance script (23 files, 0 problems) and reviewed by hand, which is not a
compiler. One new dependency (`shared_preferences`) is required for the haptics preference; it has
never been resolved by `pub get` in this environment.

### Point 15 — Responsive layout at ten viewports — **Severity: Medium (resolved)**

*Finding.* Small phones and tablets were untested.

*Fixed and verified.* 320×568, 360×800, 390×844, 430×932, 600×960, 768×1024, 1024×768, 1366×768,
1440×900 and 1920×1080 were all measured in a real browser on four customer routes. No route
overflows horizontally at any size; the grid is two columns on phones, three on tablets and four on
wide screens; the bottom navigation appears only where it belongs.

*Verified.* `evidence/responsive/responsive-sweep.json` (40 measurements, `overflow: false`
everywhere) and `tool/test_responsive_human.mjs` (all checks passed).

### Point 16 — Professional language and the approved palette — **Severity: Medium (resolved)**

*Finding.* Raw database errors, internal identifiers and developer wording reached the shopper.

*Fixed.* The customer, merchant and staff surfaces now speak in plain sentences: "We could not load
your orders just now. Please try again in a moment." instead of a PostgREST error. No screen shows
a user id, a table name or a stack trace. The approved palette (`#32105F`, `#1D0A36`, `#D6AD55`,
`#F0D99C`, `#FFFFFF`, `#17131D`, `#F4EFFB`) is used throughout.

*Verified.* `tool/test_gokeya_brand_check.mjs` (11 routes show GOKEYA branding only) and the
Android source sweep for `$error` / `$e` in user-facing strings.

### Point 17 — Packaging, evidence and the decision that follows — **Severity: Info**

*Finding.* A release that cannot be rebuilt, verified or read by its owner is not a release.

*Done.* The complete source package was rebuilt and then re-read by a separate verification script
that does not import the packager (`tool/package_release.py` → `tool/verify_release_package.py`).
The verification list was extended to cover the Phase 3 and Phase 4 artefacts and the new Android
files, so an incomplete package fails the check rather than shipping.

*Verified.* `python3 tool/package_release.py` → **517 source files + manifest (518 entries,
27.0 MB)** at `/sdcard/Download/gokeya-commerce-complete.zip`, written only after the credential
scan passed (no `sb_secret_` key, no JWT, no private-key block, no Flutterwave secret, no
service-role, payment-secret, turnstile-secret or SMTP-password assignment, and no literal local
secret). `python3 tool/verify_release_package.py` then re-read the finished archive
independently: **20/20 checks passed** — CRC integrity, no forbidden path segment or `.dev.vars`,
the manifest file list matching the archive in both directions (517 / 517), 30 required files
present and non-empty, the three configuration templates present, and every secret pattern absent.
The archive grew from 426 files / 12.2 MB after Phase 2 because of this phase's source work, the
new Android files and the refreshed browser-evidence screenshots.

*Outstanding.* The repository is not a Git repository, so there is no branch, no commit history and
no diff for this work. The released archive is the only snapshot. That is an owner decision.

---

## 3. Defects found and fixed in this phase

| # | Defect | Severity | Where | Fix |
|---|---|---|---|---|
| 1 | Staff without MFA were told they were "not authorized", so the MFA-specific message was unreachable | Medium | `web/app.js` | Read the caller's own `staff_roles` row (self-scoped RLS) to explain the refusal |
| 2 | Opening an administration address signed the customer out | High | `web/app.js` | Only a staff session is cleared; a customer session is left alone |
| 3 | The admin control centre inherited the customer header, bottom navigation and public footer | Medium | `web/styles.css`, `web/app.js` | Dedicated portal shell (`body.portal-mode`) with a "Back to the marketplace" link |
| 4 | The admin dashboard read columns that no longer exist (`refunds.created_at`, `kyc_cases.status`, `merchants.lat/lng`, `orders.delivery_lat`, `delivery_assignments.created_at`) | High | `web/admin-dashboard.js`, `web/admin-location.js`, `web/admin-delivery.js` | Corrected aliases; the backend was not changed to suit the frontend |
| 5 | A stale dashboard render could overwrite the page the shopper had just navigated to | Medium | `web/customer-dashboard.js` | Monotonic render token; only the newest request paints |
| 6 | The legal loader was missing, so the legal section never loaded | Medium | `web/customer-dashboard.js` | `LOADERS.legal` added |
| 7 | Store name and sale price were set in 9.5 px type | Medium | `web/styles.css` | Raised to 11 px and above |
| 8 | Android category → store navigation used the merchant id where the route needs the store slug | High | `lib/features/catalog/presentation/category_browse_page.dart` | Slug taken from the catalogue row, with the public product RPC as the fallback |
| 9 | The Android wishlist path read the `merchants` table directly, which a customer may not do | High | `lib/features/customer/presentation/wishlist_page.dart` | Resolved through the public product RPC |
| 10 | Android checkout sent no customer id, no promo code and no saved address | Medium | `lib/features/storefront/presentation/checkout_page.dart` | All three added, plus a stock pre-check |
| 11 | Raw database errors were shown to shoppers across the Android app | Medium | 13 screens | Replaced with readable sentences |
| 12 | The Android app had no role guard, so `/admin` and `/merchant/*` were reachable | High | `lib/app/app.dart` | Role resolution through `is_staff` and the caller's own store row |
| 13 | The Android app had no haptics and no way to turn them off | Low | `lib/core/services/haptics_service.dart` (new) | Three purposeful moments plus an account-screen switch |
| 14 | The account-settings audit captured the "original" full name **after** it had changed it, so the staging fixture drifted | Medium | audit script, `supabase/tests/reset_audit_fixtures.sql` | Capture before, restore after, and the fixture reset now restores the profile |
| 15 | The customer footer advertised the merchant and staff portals | Medium | `web/functions/_shared/ssr.js`, `web/index.html` | Removed from the customer experience; the suites now assert it stays removed |

---

## 4. Regression triage — what was actually wrong

The first full run of the suite reported **6 failures**. Each was triaged individually; none was
dismissed as "environmental" without evidence.

| Suite | Reported failure | Real cause | Action |
|---|---|---|---|
| `website_smoke_test` | `class="mobile-bottom-nav"` missing | The navigation legitimately carries a variant class (`bottom-nav--public` / `bottom-nav--customer`); the assertion was too literal | Assertion relaxed to accept the modifier class |
| `test_web_login` | After login the path was `/discover` | The post-login destination had been changed without a decision. The Phase 1 report records "post-login information-architecture rearrangement — **not started**, awaiting the owner's specification", and the last recorded green state was `/account` | Restored `/account`; `?next=` and the checkout intent still win |
| `test_guest_to_account` | Checkout prefill showed "PAXI Audit Customer" | The settings audit had overwritten the fixture's full name and captured the "original" value too late | Fixture restored, audit script fixed, profile reset added to the fixture script |
| `test_responsive_human` | 36 checks failed | 26 were the (intentional) removal of the portal links from the customer footer; 10 were the 9.5 px card labels | Portal links removed from the requirement and the absence is now asserted; the font sizes were raised |
| `test_human_browse` | "missing footer link: Staff login" | The same intentional change | Test updated to assert the opposite |
| `test_auth_access_control` | "expected 10 customer sections, found 11" | The new **Legal & privacy** section was added deliberately | Expected count updated to 11 |

After the fixes the complete suite was re-run: **17/17 suites, 0 failures**.

Three suites needed a second attempt in that run. Each first-attempt log was read: `test_web_login`
(the sign-in had not completed inside the 20 s wait), `test_human_browse` (the product detail page
had not filled in yet) and `test_auth_access_control` (`fetch failed`). All three are the documented
symptoms of a 100 % full disk and 3.8 GB of RAM with heavy swap. Two of the waits were widened so
the harness is less sensitive to this machine.

The **final** run of the complete suite — after all the documentation and release-package work —
was **17/17 on the first attempt**, with no retry needed by any suite.

---

## 5. What is still blocked, and why

| Blocker | Severity | Why it is blocked | What would unblock it |
|---|---|---|---|
| Payment sandbox end to end | **Critical** | Turnstile secret, Flutterwave keys and the webhook hash are not configured | Sandbox credentials; no live payment may be activated before then |
| Legal content | **Critical** | Privacy, terms, shipping/returns, refunds and referral terms are owner-approved copy | Owner approval of the copy |
| Android build and device journey | **Critical** | No Flutter/Dart SDK, no Android runner, emulator or handset | A machine with the Android toolchain and a device |
| Android `shared_preferences` dependency | **Medium** | The dependency has never been resolved by `pub get` here | `flutter pub get` on a machine with the SDK |
| Physical haptic verification | **Medium** | Haptics cannot be felt without a device | A device |
| E-mail confirmation round trip | **Medium** | The staging SMTP service is rate limited | A working mail service, or a local mail catcher |
| Production domain, DNS and Cloudflare deployment | **High** | No owner approval and no Cloudflare credentials in this environment | Owner approval and credentials |
| Production schema | **High** | Migrations `0042`–`0045` are applied to **staging only** | Owner approval to apply them to production |
| Migration history drift | **Medium** | The remote database records migrations with timestamp versions and `0023`–`0028` are missing locally, so `supabase db push` is not safe | A reconciled local migration history |
| Notification provider, Google OAuth | **Medium** | Provider credentials and OAuth client ids are not configured | Credentials and an allow-list |
| Version control | **Medium** | The repository is not a Git repository | Owner decision to initialise and publish |
| Pre-existing backend defects | **High** | The refund worker references an undefined `stock_quantity`, the notification templates are not scoped to a recipient, `notification_outbox.updated_at` is missing and `sendgrid` is not a supported provider | A separate, scoped backend change |

---

## 6. Files changed in this phase

**Customer website**

- `web/app.js` — post-login destination, staff-session handling, portal shell
- `web/styles.css` — portal-mode rules, phone search fix, card label sizes
- `web/customer-dashboard.js` — settings sections, render token, legal loader
- `web/auth.js` — `updateUser` with password, e-mail and metadata
- `web/admin-dashboard.js`, `web/admin-location.js`, `web/admin-delivery.js` — schema-drift fixes
- `web/admin-dashboard.css` — full-height control-centre layout
- `web/functions/_shared/ssr.js`, `web/index.html` — customer footer and bottom navigation

**Android application**

- `lib/app/app.dart` — role resolution and router guards
- `lib/core/widgets/app_shell.dart` — bottom navigation, haptic on navigation
- `lib/core/services/haptics_service.dart` — **new**
- `lib/features/catalog/presentation/category_browse_page.dart` — rebuilt Discover
- `lib/features/catalog/domain/product_models.dart` — `storeSlug` / `storeName`
- `lib/features/storefront/presentation/checkout_page.dart` — customer id, promo, address, stock
- `lib/features/storefront/presentation/cart_action.dart` — **new**
- `lib/features/storefront/presentation/storefront_page.dart`, `storefront_providers.dart`
- `lib/features/customer/presentation/saved_addresses.dart` — **new**
- `lib/features/customer/presentation/wishlist_page.dart`, `account_page.dart`,
  `customer_dashboard_page.dart`, `customer_orders_page.dart`
- `lib/features/merchant/presentation/*` (5 files), `lib/features/admin/presentation/admin_dashboard_page.dart`
- `pubspec.yaml` — `shared_preferences`

**Database (staging only)**

- `supabase/migrations/0044_public_coupon_discovery.sql` + `supabase/rollbacks/0044_…rollback.sql`
- `supabase/migrations/0045_customer_email_change.sql` + `supabase/rollbacks/0045_…rollback.sql`
- `supabase/tests/seed_voucher_fixtures.sql` — **new**
- `supabase/tests/reset_audit_fixtures.sql` — profile baseline restored

**Tests and tooling**

- `tool/test_voucher_flow.mjs` — 37 checks
- `tool/run_test_suite.sh` — 17 suites, retries, per-attempt logs
- `tool/test_responsive_human.mjs`, `tool/test_human_browse.mjs`, `tool/test_auth_access_control.mjs`,
  `tool/website_smoke_test.mjs`, `tool/test_web_login.mjs` — updated to the corrected design
- `tool/verify_release_package.py` — the required-file list now covers Phases 3–4

---

## 7. The decision that follows

**NOT READY FOR STAGING.**

The website is ready to be seen: every defect this audit found is fixed and the complete suite is
green on staging. Two owner decisions are needed before staging can be called ready:

1. **Approve the staging promotion** of migrations `0042`–`0045` (they are additive and reversible;
   each has a rollback script outside `supabase/migrations/`).
2. **Choose the post-login destination.** The audit restored `/account` because the information
   architecture change was explicitly deferred; if you want a shopper to land on Discover instead,
   that is a one-line change in `web/app.js` and one line in the Android router.

Production remains **NO-GO**: no payment credentials, no approved legal copy, no Android build, no
deployment, and the pre-existing backend defects listed in §5 are still open.

---

# 8. Phase 5 — one address per screen, and account closure

**Phase:** 5 (information-architecture consolidation, the public-read repair, account closure)
**Date:** 30 November 2026
**Environment:** local Linux, Node 22, Python 3.13, Chromium headless CDP, dev servers `:8788`/`:8789`,
staging Supabase `ychrpqszowkdaywtfmca`
**Request:** fix the website; give the wishlist, the account and every duplicated screen (categories,
Discover) a single address; do the same for the merchant workspace and the staff control centre;
enter every page on a phone and on a desktop and go back like a normal user; polish the settings;
add a delete-account feature to the APK and to the website; check the picture cache; and make the APK
and the website survive a poor network.

> **Overall status: NOT READY FOR STAGING** (unchanged).
>
> Phase 5 removed every duplicated screen, repaired a database-visibility defect that made the
> public catalogue, the wishlist and the order timeline unreadable for shoppers, and added a real
> account-closure feature to both the website and the Android application. The website is green
> again on staging. The remaining blockers are unchanged: the payment sandbox, the approved legal
> copy, the Android toolchain and device, and the owner decisions.

## 8.1 What the research found

**Website.** The homepage carried a **second, complete copy of the catalogue** — the same facet
rail, sort control and product grid that `/discover` owns. The public navigation pointed at
`/#discover` and `/#categories`, while the customer navigation pointed at `/discover` and
`/discover#discovery-facets`, so the same destination had two addresses depending on who was
looking. "Categories" meant a carousel on the homepage and a filter panel on the Discover page. The
wishlist had **no address of its own**: it was a section inside the account dashboard, reached with
`/account?section=wishlist`. An old shared link such as `/?q=linen` carried a query that the
homepage could no longer honour.

**Android.** Thirty routes, with a third "home": `/home` was an orphan (the splash screen, the
e-mail verification screen, the merchant KYC screen and the 404 page all navigated to it) while the
bottom-navigation Home button pointed at `/customer/dashboard`. `/merchant/business` was a 31-line
alias of `/merchant/dashboard`; `/catalog` was an older, simpler product manager; `/merchant/orders`
was a third copy of the order management screen that also existed inside the dashboard. `/categories`
— the Discover destination — was the only customer page that did not use the shared shell. There was
**no delete-account feature at all**: no screen, no dialog, no call. Every remote image was loaded
with a bare `Image.network`, so a failed picture showed a broken-image glyph and a large bitmap was
decoded at its full resolution on low-memory phones.

**Backend — the defect that mattered most.** While the duplicated screens were being rebuilt, the
public catalogue was probed directly and returned **nothing at all** for an ordinary shopper:

| Table | service role | merchant owner | staff | customer | anonymous |
|---|---|---|---|---|---|
| `products` | 1 | 2 | 1 | **0** | **0** |
| `product_images` | 0 | — | 0 | **0** | **0** |
| `product_variants` | 0 | — | — | **0** | **0** |
| `order_status_events` | — | 1 | 1 | **0** | **0** |

The cause: `public.merchants` has row-level security with owner/staff-only `SELECT` policies, and
four product policies subqueryed it. Row level security applies to the tables a policy reads, so
the `EXISTS` test was always false for a shopper. The same mistake made the order-timeline policy
unreachable for the customer it was written for. The visible symptoms were severe and completely
unrelated to the information architecture: **every saved item was rendered as "No longer available"**
with no name, no price and no picture, the public gallery never loaded its images, and **the order
timeline was always empty**.

## 8.2 What changed — the website

| Address | What it is now |
|---|---|
| `/` | The landing page and a short curated selection of real products. No second catalogue. |
| `/discover` | The **only** full, filterable catalogue. |
| `/categories` | The one screen where a shopper chooses a market, with live server counts. |
| `/wishlist` | The customer's saved items, on their own address. |
| `/account` | The account hub. The wishlist section is now a summary with a link to `/wishlist`. |
| `/account?section=wishlist` | Redirects to `/wishlist`, so old bookmarks and shared links still land in the right place. |
| `/?q=…` / `/?category=…` | Redirects to `/discover?q=…` / `/discover?category=…`. |

* `web/categories-page.js` (new) — fourteen market cards; the counts come from the same faceted
  catalogue search the Discover page uses, so a count is always the real number of publicly listed
  products. The "other" market is deliberately left without a number, because the catalogue cannot
  count it honestly without double counting.
* `web/wishlist-page.js` (new) — the customer's saved items, read through one scoped database
  function, reusing the **same** product-card renderer as the catalogue so the two can never
  disagree. An item that is no longer listed gets its own "No longer available" card with a Remove
  button.
* `web/app.js` — the route dispatcher, the curated homepage strip, the staff shell for the
  staff-only addresses, and friendly wording when the network fails.
* `web/customer-dashboard.js` — the wishlist section became a summary; the settings screen was
  reorganised into *Your profile / Sign-in details / Preferences / Security / Help* with a separate
  **Close account** area at the bottom; the account-closure confirmation is a two-step dialog.
* `web/functions/index.js`, `web/functions/_shared/ssr.js`, `web/index.html` — the server-rendered
  homepage and the static shell now mirror the client exactly. The three were previously out of
  step, which is how a second catalogue survived in the server-rendered page.

## 8.3 What changed — the database (staging only)

| Migration | What it does | Rollback |
|---|---|---|
| `0046_public_read_visibility.sql` | Repairs the four broken product policies and splits the order-timeline policy into a merchant policy and a customer policy. Read access is decided by `SECURITY DEFINER` helpers (`is_approved_merchant`, `is_publicly_listed_product`, `owns_merchant`, `order_belongs_to_customer`, `order_belongs_to_merchant`) instead of a subquery that the reader's own row-level security could never satisfy. | `supabase/rollbacks/0046_public_read_visibility.rollback.sql` |
| `0047_customer_wishlist_read.sql` | `public.get_customer_wishlist()` — one scoped, read-only function that returns the caller's saved items with their name, price, picture and store, and an honest "still available" flag. Granted to `authenticated` only. | `supabase/rollbacks/0047_customer_wishlist_read.rollback.sql` |
| `0048_customer_account_closure.sql` | `public.close_customer_account(text)` — closes a customer account: personal rows are deleted, the profile is scrubbed and marked `deleted`, order and financial history is retained with direct identifiers anonymised, the sign-in identity is disabled and its sessions are removed. The function acts on `auth.uid()` only, so it can never close anybody else's account. | `supabase/rollbacks/0048_customer_account_closure.rollback.sql` |

The **account is disabled, not deleted**, on purpose. `orders.customer_user_id`,
`coupon_redemptions`, the audit trail, KYC cases and refunds all point at the customer id; deleting
the row would either break those records or require rewriting them. Instead the profile is marked
`account_status = 'deleted'`, the direct identifiers are scrubbed, the delivery address is kept only
for orders still in transit, the sign-in e-mail is replaced with an unusable
`deleted+<uuid>@closed.gokeya.invalid`, the password hash is randomised, and the sign-in account is
banned until the year 2999. The shopper cannot sign in again, and the support team can still answer
an eligible request during the retention window.

## 8.4 What changed — the Android application

* **Route consolidation.** `/home` and `/merchant/business` now redirect to the canonical page, the
  legacy `/catalog` redirects to `/merchant/products`, and `/merchant/orders` redirects to
  `/merchant/orders/manage`. The four screens that used to navigate to the orphan `/home` now use
  `/customer/dashboard`, and the 404 page sends the shopper home the same way. The six duplicate
  implementations (the old home, the old orders, the old catalogue and its providers and repository,
  and the old merchant business dashboard) were deleted after their canonical replacements were in
  place.
* **One shell.** `/categories` — the Discover destination — now uses the shared `AppShell`, so it
  has the same header, the same bottom navigation and the same back behaviour as every other
  customer screen.
* **One image path.** `lib/core/widgets/network_image.dart` is now the only place in the application
  that calls `Image.network`. It decodes at the size it is displayed, shows a branded placeholder
  while loading, shows a branded placeholder with a **Retry** button when the picture fails, and
  never flashes a broken-image glyph. The global cache is bounded in `lib/main.dart` to 200 images
  and 80 MB, so a low-memory phone evicts pictures instead of evicting the application.
* **Poor-network resilience.** `lib/core/services/network_resilience.dart` retries only the failures
  that can be transient (timeouts, socket and TLS failures, HTTP 429 and HTTP 5xx) with exponential
  backoff and jitter, never retries a validation failure or a cancelled request, and converts every
  failure into a sentence the shopper can act on. The destructive account-closure call is deliberately
  **not** retried.
* **Delete account.** The account screen has a clearly separated **Close account** area: type
  `DELETE`, confirm in a second dialog, and the app calls `close_customer_account`. The backend's
  confirmation is the only thing that counts — a local sign-out problem can never turn a confirmed
  closure into a false failure — and the app then clears the bag, the saved-items state and the
  cached customer data, and shows a calm `/account/closed` screen.
* **Settings.** The account screen is now *Your profile / Shopping / Help / Preferences / Security /
  Close account*, the profile editor no longer offers the username as an editable field (it is
  managed by the platform), and the password can be changed while signed in, with a confirmation
  field and a length check.

## 8.5 Defects found and fixed in Phase 5

| # | Defect | Severity | Where | Fix |
|---|---|---|---|---|
| 1 | Four product policies subqueryed `merchants`, whose row-level security the shopper cannot satisfy — the public catalogue, the images, the variants and the referral campaigns were invisible to every shopper | **Critical** | `supabase/migrations/0046_public_read_visibility.sql` | SECURITY DEFINER helpers decide visibility; 17/17 SQL checks |
| 2 | The order-timeline policy joined `orders` and `merchants`, so the customer branch could never fire and the order history was always empty | **Critical** | same migration | Split into a merchant policy and a customer policy; covered by the SQL checks |
| 3 | Every saved item was rendered as "No longer available", with no name, price or picture | **High** | `web/wishlist-page.js`, `web/customer-dashboard.js`, `supabase/migrations/0047_customer_wishlist_read.sql` | One scoped read function; the browser shows real names, prices, stores and pictures |
| 4 | The homepage carried a second full copy of the catalogue, and the public and customer navigation pointed at two different addresses for the same destinations | **High** | `web/app.js`, `web/index.html`, `web/functions/index.js` | One address per screen; the homepage is a curated strip |
| 5 | The wishlist had no address of its own | **Medium** | `web/app.js`, `web/wishlist-page.js` | `/wishlist`; the old address redirects |
| 6 | A duplicate `rpc()` helper in the account dashboard silently dropped the session token, so the saved-items list, the delivery code and the account-closure call all failed for a signed-in customer | **High** | `web/customer-dashboard.js` | One helper, token attached by default |
| 7 | The staff-only addresses (`/admin/products/review`, `/admin/reviews`) rendered inside the **shopping** shell, so a staff member saw the customer header, tab bar and public footer around a staff tool | **Medium** | `web/app.js` | A staff guard and the staff portal shell, exactly as for the control centre |
| 8 | The staff product-approval workspace decided its role with a second network probe; a dropped probe showed a staff member the merchant view | **Medium** | `web/app.js` | The role comes from the guard that has already asked the backend |
| 9 | A network failure showed the raw browser wording "Failed to fetch" on the sign-in screen | **Medium** | `web/auth.js`, `web/app.js` | "We could not reach GOKEYA. Check your connection and try again." |
| 10 | The account dashboard's section count and the wishlist section no longer matched the new information architecture | **Low** | `web/customer-dashboard.js` | The section is a summary with a link to the real screen |
| 11 | The Android application had three "home" addresses, three order screens and two product managers | **Medium** | `lib/app/app.dart` and six deleted files | One address per screen; the old addresses redirect |
| 12 | The Android Discover destination did not use the shared shell | **Medium** | `lib/app/app.dart` | `/categories` is now an `AppShell` screen |
| 13 | Every remote picture was loaded with a bare `Image.network`; a failure showed a broken glyph and a large bitmap was decoded at full size | **Medium** | `lib/core/widgets/network_image.dart`, `lib/main.dart` | One shared widget with a retry, display-sized decoding and a bounded cache |
| 14 | The Android application had no retry, no backoff and no friendly errors on a poor network | **Medium** | `lib/core/services/network_resilience.dart` | Transient-only retries with backoff and jitter; safe error copy |
| 15 | There was no way to close an account on either the website or the APK | **High** | `supabase/migrations/0048_customer_account_closure.sql`, `web/customer-dashboard.js`, `lib/features/customer/presentation/account_page.dart` | A scoped, irreversible, two-step closure on both platforms |

## 8.6 What Phase 5 did **not** do

* The Android application still has **not been compiled or run**. There is no Flutter or Dart SDK, no
  Android runner, emulator or device on this machine. Every Android statement in this section is
  therefore **Implemented (untested)** — the sources were checked for balanced delimiters, missing
  relative imports and leftover references to deleted files (61 files, 0 problems), and reviewed by
  hand, which is not a compiler.
* The **payment flow was not exercised**. No Turnstile site key is configured, so the checkout
  verification widget never completes and the pay button stays disabled. No live payment, order or
  transaction was created and none was simulated.
* The **e-mail confirmation round trip** for an address change is still rate limited on staging.
* The Android **haptics still cannot be felt** without a device.
* No **accessibility or performance audit**, and no trademark or domain clearance, was performed.

## 8.7 The Phase 5 status

**NOT READY FOR STAGING.**

The website is ready to be seen: every defect Phase 5 found is fixed and the complete suite is green
on staging.

| Verification | Result |
|---|---|
| Full browser/API suite (`tool/run_test_suite.sh`, 19 suites) | **19/19 PASS, 0 failures** (one suite passed on attempt 2 after a transient sign-in failure) |
| Site information architecture (`tool/test_site_navigation.mjs`) | **41/41** |
| Merchant and staff back navigation (`tool/test_portal_back_navigation.mjs`) | **47/47** |
| Three-account action audit (`tool/test_all_accounts.mjs`) | **58/58** |
| Public-read visibility (SQL) | **17/17** |
| Customer wishlist read (SQL) | **7/7** |
| Account closure (SQL) | **12/12** |
| Release package (`tool/package_release.py` → `tool/verify_release_package.py`) | 527 files + manifest, **20/20 independent checks** |

The owner decisions from §7 are unchanged, with one addition:

3. **Approve the staging promotion of migrations `0046`–`0048`** (additive and reversible; each has
   a rollback script under `supabase/rollbacks/`). `0046` in particular repairs a visibility defect
   that makes the marketplace look empty to every shopper.

Production remains **NO-GO**.
