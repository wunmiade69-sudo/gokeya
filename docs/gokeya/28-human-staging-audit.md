# 28 — Human-style staging audit and transaction simulation

Audit date: **4 December 2026**. Scope: local customer website `:8788`, local merchant
workspace `:8789`, and the owner-selected staging Supabase project
`ychrpqszowkdaywtfmca`. This is not a production deployment or a live payment test.

## Safety and data boundary

- Two audit agents were assigned the shopper/payment journey and merchant/staff
  workspace respectively. Browser runs share an exclusive lock at
  `/tmp/opencode/gokeya-human-test.lock` because the isolated runner reclaims
  Chromium processes between suites.
- Both local `.dev.vars` files were checked and point to the selected staging
  host. No public API key, session token, authenticator secret or OTP is copied
  into this report.
- Initial MCP checks found both namespaces targeting another project, so no
  privileged operation was performed on those mismatched connections. After the
  owner approved workspace-only configuration and reconnected, primary
  `supabase.get_project_url()` independently returned
  **`https://ychrpqszowkdaywtfmca.supabase.co`**. Read-only schema, issue and
  bounded log calls then succeeded. `.opencode/opencode.json` preserves the
  owner's Studio URL exactly; global config and the secondary connection were
  not changed. `supabase-second` remains unverified for staging. The account-level
  list omits staging but must not override the verified project-scoped identity.
  Recheck the URL after restarts/auth changes and before privileged operations.
- The CLI fallback was checked: `supabase --version` fails with
  `No matching Supabase CLI binary package found for linux-arm64`. `psql` exists,
  but no direct-database connection/password variables are configured. Flutter,
  Dart, adb, Gradle and Deno are absent. No toolchain was installed.
- Financial simulation belongs in isolated browser interceptions. It must not
  enable a provider, create a persistent wallet/balance, record a provider payment
  or mark a real order paid. Pending/processing state alone is not proof of a
  debit and must not expose a verified receipt.
- The new human-style audits block persistent business writes. The older full
  regression has a different boundary: it exercises staging-only profile/address,
  settings, review and voucher fixtures through the existing authorized APIs.
  Do not describe the whole legacy regression as database-write-free; no
  production or provider transaction is authorized by those fixture operations.

## Independently executed checks

| Command | Result | Evidence boundary |
|---|---|---|
| `node tool/test_staging_lookup_limits.mjs` | **5/5 passed** | Live anonymous REST against the selected staging host: rate-limit counters and both server-only helpers inaccessible; 20 allowed / 5 blocked lookups in one window; another synthetic reference still usable. Invalid references cannot select an order. Only existing rate-limit counters are touched. |
| `node tool/test_payment_views.mjs` | **PASS** | Local markup escaping, verified-success/refund guard, rejection of pending/unverified/missing payment evidence, honest pending/error wording, unpaid store-total labels, provider-link allowlist and session-stored link validation. |
| `node tool/test_merchant_finance.mjs` | **PASS** | Local summary contract and negative signs for deductions; not a real settlement. |
| `node tool/website_smoke_test.mjs` | **PASS** | Locally mocked SSR/SEO/catalogue contracts, escaping and public configuration. |
| `node --check tool/test_staging_lookup_limits.mjs` | **PASS** | Syntax only. |
| Isolated detached-server lock reproduction and actual runner-helper check | **PASS** | Reproduced `setsid`/inherited-flock retention; verified the replacement `start_server` closes inherited descriptors and lets another exclusive lock acquire while its test server is still running. No app/dev server restarted for this check. |
| `node tool/test_portal_audit_helpers.mjs` | **PASS** | Local tests: business writes refused, Auth/read-RPC allowlists narrow, other project writes refused, and diagnostics redact filters/tokens while retaining schema query details. Not browser safety completion. |
| Current JavaScript/runner syntax checks | **73/73 JavaScript files PASS; shell PASS** | `node --check` over website, merchant workspace and tooling; `bash -n tool/run_test_suite.sh`. No layout/API claim follows from syntax alone. |
| Independent portal handoff validation | **PASS** | Ten source hashes match the frozen manifest; six saved report hashes, assertion totals and fatal messages all match their evidence index. `/tmp/opencode/gokeya-parent-integration-20261204/handoff-evidence-verification.json`. The portal verdict remains FAIL. |

The REST count is not the historical SQL suite's **19 allowed / 6 blocked**:
that SQL block performs an earlier successful lookup in the same bucket. This
REST test begins with a new invalid reference and observes **20 / 5**. Neither
result here proves the separate 240-per-client threshold or rate limiting of the
public catalogue, which remains an open issue.

## Fixes in the current local source

| Finding | Correction | Verification boundary |
|---|---|---|
| Processing/error copy implied a debit, or guaranteed no debit, without provider evidence. | Pending/processing and unknown errors now state what is known without making a charge/no-charge promise. | Local checks and completed v2 browser state matrix passed. |
| A contradictory payment state or receipt flag could be treated as proof of payment. | `hasVerifiedPayment` requires a successful/refunded record **and** verified reconciliation. Status links and the receipt document both apply it. The exact **Payment Receipt** heading is reserved for a verified document. | Local checks and v2 browser inconsistent-record/receipt cases passed. |
| Unpaid order amounts used charged-payment labels. | Unverified views show **Order total** / **Order total for this store**, not charged amounts. | Local checks and v2 browser unpaid-state cases passed. |
| Payment help/navigation links could be malformed or send an empty bag back to checkout. | Valid query URLs preserve references; failed/expired/cancelled cases offer payment help; pending continuation uses only the validated stored hosted link. | Local link checks and v2 browser navigation passed. |
| A delayed status/receipt response could paint after the shopper left the route. | Controllers are destroyed on navigation and loads are versioned; late responses cannot repaint an inactive view. | Both v2 browser delayed-response cases passed. |
| **Use a new delivery address** converted the blank selector to numeric index zero. | Empty selection is handled before numeric conversion, without reapplying the first saved address. | v2 browser saved-address regression passed with an intercepted saved-address fixture. |
| Voucher interaction could call a totals updater before optional offers finished loading. | The totals updater is a hoisted function, available to already-exposed handlers. | v2 browser apply/remove cases passed while optional offer responses were deliberately held. |
| Support form fields have visible but unassociated labels. | Added matching `for` attributes to the six existing labels; no form submission or backend changes. The browser harness now asserts six explicitly named controls on `/support`. | Source and stubbed-predicate checks passed; final browser verification pending. The v2 measurements captured the pre-fix defect. |
| Merchant header/navigation, phone KPI cards, form grids and dialogs could overflow or fail dismissal/focus restoration. | Scoped merchant CSS, drawer/dialog lifecycle and product-image modal changes preserve the existing features and constrain content to the viewport. Later <=360px header/KPI corrections were made after the extensive failed run. | Latest pre-integration run **633/640**; current-source browser verification pending, not a pass. |
| Shopper bottom tabs leaked into staff mode because a later equal-specificity `!important` rule won. | Customer tab display now excludes `body.portal-mode`. | Source review; browser check now inspects header, bottom navigation and footer at every direct staff address. Confirmation pending. |
| Customer/merchant admin header rows stretched to 261/216px on phones versus 61px on overview. | Mobile `.adm-wrap` grid explicitly uses `auto 1fr` rows. | Prior measurements and source review; the harness now measures compact headers. Current-source confirmation pending. |
| Admin Location/Delivery Data API selects used SQL-style `column as alias`. | Use PostgREST `alias:column` for coordinates and assignment timestamps, including location pings. | Actual staging columns inspected; logs confirm SQLSTATE `42703` failures. Current-source browser/API checks pending. |
| Referral audit requested nonexistent `referral_commission_audit.merchant_id` and swallowed errors as empty data. | Scope merchant audit reads via campaign/attribution ids; admin unscoped view relies on RLS. Surface failed audit reads rather than silently rendering an empty audit. | Staging schema inspected and original error confirmed in logs; browser confirmation pending. |
| Successful KYC decisions refreshed merchants without the required `paint` callback. | Pass the existing section renderer through the detail dialog and refresh. | Source/syntax verification only. Valid persisted KYC decisions are outside this read-only audit. |
| Admin summary inferred verified collections from success alone and said failed payments meant no money taken. | Reuse the shared verified-payment guard, label gross captured funds before refunds, count created/pending/processing, avoid unsupported debit/provider claims. | Expanded payment-view unit test passed. Browser/provider/accounting confirmation are separate gates. |

The merchant/staff handoff and the failed extensive run are reconciled below.
No working checkout, authentication, database or payment implementation was replaced.

The runner also had a verified infrastructure defect: `setsid`/`nohup` did not
close inherited flock descriptors when restarting a detached dev server. Such a
server could keep the shared lock alive after its runner exited. Server startup
now uses the already-required Python helper with `close_fds=True` and a new
session. An isolated fake-server check verified both descriptor closure and
subsequent exclusive-lock acquisition. This is test infrastructure, not an app
or transaction fix.

## Route inventory and coverage interpretation

The application contains more than top-level pages: account/staff sections,
drawers, dialogs and data-dependent payment outcomes are separate test surfaces.
A route rendering is not evidence that every action on that route works.

- **Customer/public addresses:** `/`, `/discover`, `/categories`, `/wishlist`,
  `/store/:slug`, `/product/:id`, `/login`, `/register`, `/forgot-password`,
  `/reset-password`, `/username-setup`, `/account`, `/account/closed`, `/support`,
  `/reviews`, `/checkout`, `/order-track`, `/payment-status`, `/payment-result`,
  `/receipt/:reference`, `/merchant`, `/privacy`, `/terms`, `/shipping-returns`.
- **Customer account sections:** overview, orders, reviews, tracking, wishlist
  redirect, addresses, notifications, coupons, support, legal/privacy and settings.
- **Merchant workspace:** `/login`, `/dashboard`, `/store`, `/products`,
  `/orders`, `/finance`, `/coupons`, `/referrals`, `/analytics`, `/settings`, plus
  the website's merchant sign-in/handoff and product-review addresses.
- **Staff workspace:** sign-in/MFA, 14 control-centre sections (overview, sales,
  customers, merchants/KYC, product approvals, payments/providers, support,
  audit, locations, risk/security, delivery, promotions, referrals, roles/access),
  and the separate product-review/reviews addresses.

The completed shopper v2 and incomplete shopper/portal runs are recorded below.
Current-source focused and final full-regression results remain pending. This
inventory is **not** a claim that every listed route or action passed.

## Synthetic transaction interpretation

The shopper test's provider page, create-payment responses, payment status and
receipt fixtures are intercepted inside its isolated Chromium session. A Node
test-process ledger supplies synthetic opening balances, confirmed debits and
bounded refund credits. None is stored in the application database or browser
storage, and no wallet is added to GOKEYA.

The intended sequence distinguishes insufficient funds, sufficient-but-pending
funds with **no confirmed debit**, one verified synthetic debit, duplicate
callbacks without another debit, a partial refund, the remaining full refund,
duplicate refund callbacks and attempted over-refunds. Completing that sequence
proves the test arithmetic and the application's rendering of those fixtures;
it does **not** prove actual provider debits, signatures, refund accounting or
database webhook idempotency.

## Completed focused shopper v2 — 268/268

- Version: `human-shopper-synthetic-balance-v2-visible-navigation`.
- Executed **2026-12-04 14:20:26–14:27:26 UTC**, first attempt passed:
  **268/268 checks**, **86** measured samples, no failed checks, empty
  `safetyFailures` and `runtimeErrors`, and every create-payment request mocked.
  The parent independently checked those assertions in the saved JSON.
- Evidence: `/tmp/opencode/human-shopper-balance-regression-v2/`;
  `regression-shopper-report.json`, attempt log, and two captured JPEGs. The
  parent also viewed the mobile awaiting screen and desktop synthetic receipt.
- Read-only real staging coverage: **18** public/form routes (including 404)
  and **11** account sections, each at **390×844** and **1366×768**, plus the
  guest/product/bag/form-sign-in/session/reload journey. There are **61** real
  samples including repeats, not 61 unique pages.
- Mocked coverage: **23** phone and **2** desktop samples. All ten named payment
  states, five receipt availability/verification variants, saved-address/voucher
  race regressions, synthetic ledger scenarios, malformed hosted-link rejection,
  navigation, and late-response protection executed. This is not every payment
  state at every viewport.
- Synthetic order amount: **1,200,000 kobo (₦12,000)**. Sufficient opening funds
  were **2,400,000 kobo**; insufficient opening funds **1,199,999 kobo**.
  Insufficient/pending operations recorded no debit. One verified debit was
  **1,200,000 kobo**; credits were **400,000 + 800,000 kobo**. Ten simulated
  operations produced exactly three ledger entries and restored the opening
  funds, with net debit **0**. Duplicate/over-refund operations added nothing.
  **These are invented test fixtures, not a customer's balance or real funds.**
- The print assertion replaces `window.print` and checks invocation only.
  Physical printing, PDF output and actual sharing remain unverified.
- The raw measurements flag six unnamed support controls; this does not turn
  the 268 passing assertions into accessibility sign-off. The missing label
  associations were corrected later, outside this v2 result.

## Expanded shopper v3 — incomplete; source frozen after label correction

The focused v3 run did **not** pass. Evidence:
`/tmp/opencode/human-shopper-balance-regression-v3/`.

| Attempt | Executed result | Coverage and blocker |
|---|---|---|
| 1 | **135/136**, 56 measured samples | All **21** public/form route entries at both viewports, including render-only username setup, account-closed notice and merchant placeholder; all 11 mobile account sections. Stopped at desktop `/account` readiness. Mobile wishlist rendered a load-error state, so geometry is not proof of loaded wishlist data. |
| 2 | **31/32**, 4 samples | Stopped at mobile `/discover?q=test` catalogue readiness with a visible load-error state. |
| 3 | Audit not initialized | Initial Node config fetch refused **`::1:8788`**. No report was created for this attempt. |

The first two readiness failures' root causes remain unproven. The final
connection refusal was to the **local** server, not a payment provider. The
root-level v3 JSON contains attempt 2, not attempt 3; attempt 1's totals were
reconciled from its retained text log. **No v3 browser ledger execution occurred.**

After that run finished, the shopper agent linked all six support labels and
added a narrow browser assertion at each viewport. Six-file syntax checks,
**35/35** source/stubbed-predicate checks and the payment-view test passed. This
final addition is **not yet browser-verified**. The agent handed off frozen
source with no owned shell active or queued; source manifest and local evidence
are at `/tmp/opencode/human-shopper-final-source-manifest.json` and
`/tmp/opencode/human-shopper-final-label-evidence/`. No new focused run was
started solely for labels; the parent final full regression must verify them.

A safe HTTP diagnostic subsequently found `/api/config` returning **200** for
both `localhost` and `127.0.0.1`, while `::1` refused. The local server's default
bind is IPv4 `0.0.0.0`, and localhost DNS lists IPv6 first. The final runner will
use Node's `--dns-result-order=ipv4first`, without changing the application or
browser origin. This avoids that specific loopback mismatch; it does not
explain the other readiness failures or replace final regression evidence.

## First expanded regression — not a passing final run

Evidence: `/tmp/opencode/human-final-regression/`. The run completed with a
nonzero exit; it must not be counted as **21/21**.

- All **19 existing suites** emitted a passing result. The portal Back/Forward
  suite passed only on attempt 2: attempt 1 stayed on the merchant sign-in route,
  so its merchant route checks failed. The exact cause of that first sign-in
  failure was not established by that log; it is not labelled environmental.
- The new shopper audit failed all three attempts at the same navigation step:
  the `.site-header a[href="/discover"]` target was not visible/reachable after
  checkout. Its final attempt reported **26/27** checks and only **3** measured
  samples. That run never reached the browser synthetic-balance sequence.
- The portal audit's first attempt captured pre-fix sizing/focus/dismissal
  failures, including a **580px-wide document at a 390px viewport**, desktop
  navigation **80px tall inside a 74px header**, and dialog Cancel/Escape/focus
  failures. Attempt 2 failed merchant form sign-in (**8/13**); attempt 3 failed
  `/login` readiness (**0/1**). These are retained as failed attempts, not passes.
- Source was being changed during that run. The parent also edited the shell
  runner while Bash was still reading it, causing a tail syntax error and exit
  **2**. The resulting current file passes `bash -n`, but that does not repair
  the evidence from the interrupted run. Final regression must run with the
   browser source and runner frozen until completion.

## Portal handoff — independently verified FAIL, not release approval

- Handoff directory: `/tmp/opencode/human-portals-frozen-2026-12-04/`. All seven
  listed artifacts exist. The parent independently verified all **ten source
  hashes** before integration and all **six saved report hashes/summaries**.
- Final verification attempts in `/tmp/opencode/human-portals-verified/` were
  **198/200**, **11/13**, and **633/640**, each FAIL. The extensive attempt ran
  **17:58:23–18:06:25 UTC**, before final CSS corrections saved at **20:36 UTC**.
  Earlier `/tmp/opencode/human-portals-fixed/` attempts were **87/89**, **0/1** and
  **0/1**. Every failed attempt is retained; none is a successful regression.
- Six extensive failures were layout assertions: four 320px merchant pages had
  **372px** document width, lower dashboard KPI cards were **139×122px**, and a
  locked referral button at a 390px viewport was **453px wide at x=56**. The
  seventh was `Page did not become ready: /admin`; its cause remains unproven.
- Reached coverage: nine merchant routes and fourteen admin sections at
  desktop/phone, **18** dialog×viewport openings, **36** dismissals, six searches,
  four unsaved-edit resets, six history assertions and eight invalid-form cases.
  Counts include repeated route visits. Mobile direct staff/history and every
  admin 320px case were not reached. Terminal safety assertions were not reached.
  This is not persisted save/approval/upload/financial-workflow verification.
- The extensive report recorded **12 HTTP 400s**. Staging logs for
  **17:55–18:10 UTC** confirm corresponding SQLSTATE **`42703`** failures for
  `orders.delivery_latitude as delivery_lat`, `merchants.latitude as lat`,
  `delivery_assignments.assigned_at as created_at` and
  `referral_commission_audit.merchant_id`. These are confirmed frontend query
  defects, not an unknown backend or merely resource-instability explanation.
- The parent also found two harness weaknesses: missing module data/controls
  could pass, and failed responses lacked enough diagnostics. Current source
  requires loaded module roots, nonempty primary/subsection controls and no
  workspace error panels; records sanitized query selections/error bodies and
  terminal DOM/screenshots; and intercepts all business writes with a narrow
  Auth/read-RPC allowlist, terminating Chromium if interception fails.

## Reconnected staging and current-source verification

Primary project identity was reverified after reconnect before metadata, issues
or log calls. No schema/grant migration was applied. Initial issues returned
**56 anon-executable `SECURITY DEFINER` warnings**. These require individual
definition/authorization review; public helpers can intentionally need anonymous
execution, so the warning count is not a count of demonstrated vulnerabilities.
Fresh security/payment SQL tests are under separate review with transaction
rollback and fixture isolation; the dated 2 December SQL results remain historical
until new executed evidence is recorded.

The previous current-source shopper attempt in
`/tmp/opencode/human-shopper-current-source-20261204/` was cancelled by a server
restart. It has no completed result or source-integrity pass. An unrelated
Chromium owner had also delayed safe use of the shared runner; a later snapshot
found no browser/test roots and the lock available, so the new run could start.
No unrelated browser was killed to make progress.

The new focused run uses `/tmp/opencode/gokeya-current-focused-20261204/`, the
shared lock, `NODE_OPTIONS=--dns-result-order=ipv4first` and
`/tmp/opencode/gokeya_frozen_regression.py` with both human-style suites selected.
Application/test/runner source is frozen until it exits; before/after hashes and
all per-suite retries are retained. The focused and final **21-suite** results
are pending; no current-source browser pass is claimed by starting the run.

## Remaining verification gates

1. The primary MCP connection is restored. Finish reviewed staging security/payment
   SQL regressions and security/performance/health triage with project identity
   reverified first. Do not operate on the unverified secondary connection.
2. Provider-hosted sandbox checkout, external signed webhooks, reconciliation and
   provider-confirmed refunds require sandbox credentials, Turnstile configuration
   and the existing approval gates. Browser-only simulations do not replace them.
3. Full accessibility testing with assistive technology, real PDF/print/share
   output and provider-hosted responsiveness are not established by route checks.
4. Flutter/Dart analysis, dependency resolution, APK build/install and device
   checks remain blocked by the absent toolchain/platform runner. Preserve the
   owner's application id and signing identity.
5. Legal content, cross-origin merchant SSO and owner-approved production
    promotion remain outstanding. **NO-GO for production, live payments or payouts.**

## Follow-up acceptance checklist

These are outstanding gates, not completed test claims:

| Priority | Work | Evidence required to close |
|---|---|---|
| Before accepting this audit | Complete the focused shopper and merchant/staff browser runs, fix reproduced significant defects, then freeze browser source and run the full configured suite. | Final JSON/logs with no unexplained failures; exact route/section/viewport/dialog coverage; each retry retained; source unchanged throughout the final run. |
| Before provider integration approval | Finish reviewed payment/security SQL reruns and inspect security, performance and health findings using the restored primary staging MCP. | Reverified project URL first; dated SQL assertions/rollback and cleanup proofs, advisor/log findings. Do not use the unverified secondary connection. |
| Before live checkout | Supply and approve sandbox provider/Turnstile configuration without enabling live providers. Exercise hosted checkout, pending/timeouts, signed/replayed/invalid callbacks, amount/currency mismatch and provider reconciliation. | Provider-side transaction IDs and matched server records; no paid status from redirect alone; no duplicate debit/order/payable. |
| Before refund/payout approval | Exercise provider-confirmed partial/full refunds and failures; inspect cumulative credits, stock restoration, delivery+48h eligibility and payout authorization. | Provider reconciliation plus backend ledger evidence; credits bounded by actual payment; eligibility never labelled as executed payout or escrow. |
| Before declaring every workflow tested | Run owner-approved staging save/approval/upload/decision cases separately from these read-only audits. Cover merchant store/product/stock/image/coupon/referral edits and staff KYC/moderation/risk/delivery decisions with controlled fixtures and cleanup. | Before/after/read-back results, RLS/role/MFA refusals, and verified cleanup. Invalid-form checks or opening a dialog are not persistence proof. |
| Before UI/accessibility sign-off | Test keyboard and assistive technology across complete journeys, real browser print/PDF/share, and provider-hosted phone/tablet screens. | Manual accessibility findings/remediation and actual output artifacts. Intercepted `window.print` only proves invocation. |
| Before Android release | Restore the owner-approved platform runner/signing identity; resolve dependencies, analyze/test, build, install and exercise on a device. | Real tool output and installed-device evidence. No replacement application id, signing key or auth identity. |
| Before public launch | Approve legal/support content, choose any cross-origin SSO architecture, establish version control, resolve remaining backend/notification/storage issues, and explicitly approve deployment/DNS/payment activation. | Owner decisions and approved release evidence. No production change, domain purchase, live payment, payout or paid ad is authorized by this audit. |
