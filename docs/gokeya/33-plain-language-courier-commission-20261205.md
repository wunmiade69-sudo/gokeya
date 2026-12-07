# Plain wording, courier website and merchant-paid commission — 5–6 December 2026

**Later delivery continuation:** report
`34-delivery-journey-verification-20261206.md` records the fresh **114/114** real
staging merchant → courier → customer journey, single-store handoff/code-button
repairs, actual valid-PNG Storage/signing/expiry and bounded assignment race,
completed fixture cleanup, affected regressions and refreshed source package.
The earlier outcomes and remaining-gate statements below describe this report's
own earlier scope; they do not negate the later evidence. Physical-device/KYC,
multi-store completion, automatic retention, providers/native and whole-app
sign-in gates remain open.

## Outcome and verification limits

The updated **local courier website** passed **73/73 browser checks**, first
attempt. Actual staging read-only access checks separately passed **8/8**.
Customer commission-display browser checks passed **40/40**, first attempt.
The combined browser run executed **23:02:49–23:03:51 UTC**, exit **0**, under the
acquired exclusive shared lock; all **314** frozen application/test/backend
source files were unchanged before/after. No production deployment took place.

Every remote request in both browser suites was intercepted. Sessions, document
attachments, approval decisions, assignments, GPS and financial responses were
synthetic. Actual read-only API checks are separate evidence; neither proves
real document upload, handset GPS or provider payments.

### Subsequent focused and whole-app results

- **Focused Auth/shopper, 5 December 23:09:08–23:15:12 UTC:** **23/23** access
  checks and **282/282** shopper checks passed, first attempts, with **314**
  frozen sources unchanged. Independent completed-evidence validation **9/9**.
- **Full 23-suite run, 5 December 23:22:52–6 December 00:17:28 UTC:** **22 PASS /
  1 FAIL**, exit **1**; **314** sources unchanged. All passing suites passed on
  first attempts. Courier **73/73**, commission **40/40**, shopper **282/282**,
  portal **714/714**, Auth **19/19**, access **23/23**, guest **4/4**, vouchers
  **39/39 with no skips**, and the remaining 14 suites passed. Basic sign-in
  failed all three attempts: readable connection error, no saved session.
- **Independent full-run artifact validation: 29/29.** This confirms the exact
  failed outcome, retained attempt logs and unchanged hashes, not a full pass.
- **Independent report-scope/ledger validation: 29/29**, separately executed at
  **6 December 00:27:23 UTC**. Named courier/commission/shopper/portal pass counts,
  safety arrays, explicit read-only portal boundaries, synthetic debit/refunds,
  duplicate/over-refund guards and all **314** current source hashes match.
  This validates retained artifacts; it is not another browser or SQL execution.
- **Single network diagnostic, 6 December 00:19:42–00:20:44 UTC:** same original
  sign-in flow/assertions and default browser transport, instrumented outside
  the repository without intercepted requests or protocol changes. It failed
  with `net::ERR_CONNECTION_ABORTED` on both `/auth/v1/token` POST (**17.829s**)
  and its OPTIONS preflight (**17.515s**), before any HTTP response. A separate
  optional motion-CDN script was blocked by ORB; no causal claim is made for it.
  No original failed attempt had network tracing, so it is not assumed they all
  shared that exact cause. No application Auth rewrite or retry was introduced.

The later scoped Auth successes do not repair an intermittent transport failure
or erase failed attempts. No whole-app pass or launch readiness is claimed.

The portal **714/714** result covers actual staging sign-in/reads, with **no
mocks and no business writes**. It verifies navigation, layout, searches,
focus/dialog dismissal and local invalid-form validation. Its report explicitly
excludes persisted saves, uploads, valid approval/moderation decisions, shipment
mutations and payment operations. It is not every-button or saved-action coverage.

## Plain wording

- Use **Courier dashboard**, **Deliveries**, **Merchant dashboard**, **Menu** and
  specific page names in titles, headings, errors and accessibility labels.
- The courier landing page says **Manage your deliveries.** It explains private
  identity documents and the existing shared GOKEYA account plainly.
- Main-site merchant handoff, staff delivery/risk/location, reviews, referrals,
  promotions and native merchant headings use the same plain naming approach.
- Existing RPC/function/CSS names, shared Auth identity, URLs and session keys
  remain unchanged. No second sign-in system or database was introduced.

An initial language check failed **11/12** because it crossed developer comments
as well as finding one genuine remaining merchant heading. The visible heading
was corrected. Standalone developer comments are now excluded; a new regression
proves multiline labels, possessive copy, accessibility names, titles and errors
still reject the disallowed visible term. The final source suite passed
**13/13**. Courier guest/signed-in wording is also checked in the actual browser.
The merchant handoff browser expectation was updated.

## What the courier browser exercised

- Guest landing, shared sign-in route and preserved registration return path.
- Profile save, intercepted government-ID/selfie attachment, pending review and
  locked editing/delivery acceptance until approval.
- Reviewer private-document list/link UI; a false review response is not shown
  as approval; confirmed synthetic approval removes the pending case.
- Availability without requesting precise location; preferred/nearby merchant
  selection and assignment; no invented distance where none was provided.
- Ordered acceptance, package collection, on-the-way and arriving milestones.
  There is no courier button to bypass verified delivery completion.
- Explicit location consent, simulated fresh sample, stop/revoke, cleared watcher
  and foreground-only operation. No automatic precise tracking on availability.
- Customer/admin recorded-trail rendering; schematic/no-ETA disclaimer; cached
  coordinates cleared for hidden, stale, malformed or unauthorized responses;
  late responses cannot repopulate a hidden customer view.
- Guest/pending/active phone layouts, 320px active layout, customer desktop/phone
  tracking and admin phone layout; no horizontal overflow, named measured form
  controls and measured courier buttons at least 44px high.

Opened and visually inspected: guest courier phone, pending courier phone,
active courier GPS phone and 320px, customer recorded trail phone, and customer
checkout/receipt phone captures. These are actual browser screenshots of
synthetic fixtures, not real-world deliveries or payments.

## Merchant-paid 5% commission

With no separate voucher or delivery charge:

| Product sale | Customer pays | GOKEYA fee deducted from merchant | Merchant product payout |
|---|---:|---:|---:|
| One ₦10,000 unit | ₦10,000 | ₦500 | ₦9,500 |
| Three ₦10,000 units | ₦30,000 | ₦1,500 | ₦28,500 |

This is the owner's **6 December** clarification: the product is sold for
**₦10,000**, GOKEYA collects **5% = ₦500 from the merchant**, and the merchant's
product payout is **₦9,500**, not ₦10,000. The customer still pays **₦10,000**.
The fee is neither a customer discount nor an extra customer charge. The existing
authoritative calculation already matches this rule; it was not replaced with a
second payment implementation, and no actual payout was executed.

Delivery is excluded from commission. Independently authorized vouchers/promotions
remain valid and separately funded; commission itself neither discounts the
shopper's purchase nor adds a customer fee. Integer-kobo rounding remains per
merchant aggregate, preserving the existing authoritative calculation.

- The deployed split passed **11/11 read-only cases** at **21:39:19 UTC**:
  quantities, multiple products/stores, delivery exclusion, merchant/platform
  discount funding, fully discounted products and independent per-store rounding.
  Zero providers were enabled. No order, financial/configuration record or schema
  changed; no new commission migration was needed.
- Customer checkout/status/receipt/store summaries no longer show merchant
  commission or merchant net proceeds. Redundant customer accounting reads and
  a hardcoded receipt commission rate were removed. Merchant Finance retains
  authoritative accounting with explicit merchant-deduction wording.
- Native checkout/receipt/PDF source likewise omits commission charge rows,
  avoids duplicated discount presentation and shows real store discounts
  negatively. Native changes are source-checked only: no Flutter/Dart/Android
  toolchain is available, so no successful build/device claim is made.
- Local actual-source contracts passed **15/15**. Actual-SPA browser checks at
  **1366/768/390px**, plus emulated-print receipt, passed **40/40**: ₦10,000 pickup,
  ₦11,000 with delivery, an explicit ₦1,000 voucher reducing pickup to ₦9,000,
  removal restoring ₦10,000, and three units plus delivery totaling ₦31,000.

Earlier commission harness failures remain failures: synthetic names containing
the disallowed accounting term matched their own text assertion; then checkout
was clicked before its listeners were attached. Only synthetic display/reference
names and the readiness wait were corrected. The money assertions were not
weakened. Evidence from every attempt is retained.

## Executed local checks and evidence

Latest local run completed **6 December 00:24:45 UTC**: commission **15/15**, language
**13/13**, courier helpers **20/20**, portal helpers **21/21**, public-read
timeouts **6/6**, font guards **3/3**, recursive JavaScript syntax **87/87**,
runner shell syntax, payment views, merchant Finance and mocked SSR all passed.
Both release scripts compiled; all **314** frozen source files still match the
full run. The earlier **79-file** top-level scan is distinct from this recursive
scan. The credential-gated release dry-run passed for **631 source files plus
manifest**, without writing an archive. Final local logs:
`/tmp/opencode/gokeya-plain-language-final-local-20261206/`.

The clarification follow-up separately passed fresh actual-source commission
contracts **15/15** and retained all **314** unchanged source hashes at
**6 December 00:29:56 UTC**. Previously executed read-only staging evidence was
independently parsed to verify the exact **₦10,000 / ₦500 / ₦9,500** case; no new
remote query ran. An initial wrapper-parser error is retained and was corrected
only by selecting the actual data-block delimiter. Evidence:
`/tmp/opencode/gokeya-merchant-fee-clarification-20261206/`.

Evidence root: `/tmp/opencode/gokeya-merchant-commission-20261205/`:

- `courier-commission-current/`: exact reports/screenshots, attempt logs, runner
  summary, execution times and before/after hashes.
- `courier-staging-current/`: primary project-identity check, session refresh
  status and **8/8** actual read-only HTTP results, completed **23:03:52 UTC**.
- `current-local-complete/`: earlier **5 December 23:05:25 UTC** local run,
  executed commands, logs and recursive syntax list.
- `current-auth-shopper/`: focused Auth/shopper logs, 282 named checks, 92 samples
  (67 real-read / 25 mocked), synthetic zero-net-debit ledger and frozen hashes.
- `browser/`, `browser-rerun/`, `plain-language-local/`: retained failures.
- `shopper-transport-diagnosis-corrected.json`: diagnosis of the earlier failed
  shopper run; it is not a new successful shopper audit.
- Deployed calculation evidence:
  `/tmp/opencode/gokeya-public-catalog-security-20261205/evidence-merchant-commission-readonly-regression.json`.

Full-run evidence: `/tmp/opencode/gokeya-plain-language-full-regression-20261205/`;
`independent-evidence-validation.json` checks outcomes/attempts/hashes and
`independent-report-scope-ledger-validation.json` checks report internals/boundaries.
Single diagnostic: `/tmp/opencode/gokeya-login-network-diagnostic-20261206/`,
including query/header/body/token-free network records and the original source
hash. Bounded staging logs for **23:22–23:43 UTC** returned no rows; that absence
is not a healthy-service conclusion. Fresh security/performance/health issue
coverage retained the existing outstanding findings, not a clean security audit.

Known synthetic staging fixtures were restored before and after the full run in
a guarded transaction; identity/ownership mismatch or changes to an existing
admin audit row/provider configuration would roll back the entire reset. The
post-run reset preserved all **53** existing audit rows byte-for-byte, restored
two paid fixture orders and one customer address, suppressed OTP values and
left every provider disabled. Source/results:
`evidence-final-guarded-fixture-reset-*` under the security evidence root. No
production records, schema or financial-provider settings changed.

## Source download — rebuilt and independently verified

The source archive was rebuilt on **6 December** with
`python3 tool/package_release.py`, then independently re-read with
`python3 tool/verify_release_package.py`: **21/21 PASS**. It contains **631 source
files + manifest (632 entries, approximately 27.5 MiB)** at
`/sdcard/Download/gokeya-commerce-complete.zip`. All **136** required files are
present and nonempty; all **631** source entries match current local bytes.
Dependency caches, build output and both `.dev.vars` files are excluded. The
credential gate and independent real-key/MFA-secret checks passed; documented
staging test defaults are explicitly reported in the manifest.

Build/verification logs and exact archive size/hash:
`/tmp/opencode/gokeya-plain-language-release-20261206/`. Documentation was
reconciled before the final rebuild/reverification. This is a source download,
not an APK, production deployment or full-regression pass.

## Still required

Real private uploads/MIME/signing lifetime, real-person identity review, handset
permission/GPS/background behavior, true concurrent-session integration and an
automatic physical GPS-retention schedule remain unverified/uninstalled.
Merchant OTP remains parent-order scoped; couriers cannot independently confirm
delivery. A successful current-source whole-app regression, provider sandbox, native
build/device, legal/privacy and production-approval gates remain open.

The prior full run failed **20 PASS / 2 FAIL**. The later font/deadline recovery
passed guest **4/4** and stalled-read UI checks but failed shopper three times;
report 32 reconciles the unreachable/aborted browser reads. Focused green
courier/commission results do not turn those runs into passes. The latest full
run also remains failed **22 PASS / 1 FAIL**, as recorded above. No live payment,
payout, DNS, production resource or unrelated Supabase connection was changed.
