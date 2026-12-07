# 36 — GitHub-informed product readiness review — 6 December 2026

## Decision and scope

**NO-GO for production, live payments or a shipped Android application.** Three
specialist reviews are complete: payment contracts (36a), delivery-role integration
(36b), and Auth/browser reliability (36c). The coordinator integrated and verified
their changes, repaired a separately reproduced session-expiry defect, and updated
only three existing staging Edge Functions. Working commerce, Auth, database,
payment and delivery implementations were retained; no replacement platform or
second implementation was installed.

The financial rule is unchanged: a **₦10,000** product costs the customer
**₦10,000**, the merchant pays **₦500** commission, and merchant product proceeds
are **₦9,500**, before separately disclosed provider fees or other adjustments.
There is no automatic shopper surcharge or discount. No production deployment,
provider activation, live payment/payout, DNS change, commit, push or merge occurred.

Evidence root: `/tmp/opencode/gokeya-product-readiness-20261206/`. All times below
are UTC on **6 December 2026**, unless another date is explicitly stated.

## Research used, not platforms imported

The official GitHub REST snapshot at **04:02:34 UTC** compared six selected
repositories: mall 85,094 stars, Odoo 56,339, Medusa 37,652, Bagisto 28,460,
Saleor 23,636 and Vendure 8,636. Mall led **that selected comparison**, not an
exhaustive global ranking; stars do not establish security or suitability.

| Primary reference | Dated evidence | Application to GOKEYA |
|---|---|---|
| mall commit `dcaa93b3150352e5044708d7211b5bed0af4509f` | 15 September 2026, 02:33:19 UTC | Payment amount authority belongs to the stored order, not browser-supplied totals. |
| mall commit `9bfc2fd2c4aaa4ac519e9152e65d673a5380de1a` | 14 September 2026, 09:26:45 UTC | A valid token is not sufficient authority for a disabled account. |
| Medusa PR 18093, merge `8f182e9af10a78ab1ed2ec9b3694ab51c981da9d` | Approved 4 December 2026, 22:55:15; merged 22:55:24 UTC | Explicit negative regressions: canceled/pending/failed states must not become captured or final. |
| Bagisto pinned Playwright workflow | Inspected at commit `407d29eb5fa86ff478a3c66357746f597d116f7e`, dated 4 December 2026 | Separate prerequisites, preserve failed attempts, exercise browser behavior and retain artifacts. |
| Supabase Auth OpenAPI and sessions documentation | Retrieved 04:09:17 UTC | Use the password-grant user response, singleflight refresh, and correct UNIX-second expiry units. |
| Flutterwave official v3 contracts | Source ledger in report 36a | Bound transport and validate identity, amounts, links, verification evidence and refund finality. |

Source URLs, preserved responses and hashes are recorded in
`research/github-repositories.json`, `research/source-review.json` and the worker
reports. Key public references:

- `https://github.com/macrozheng/mall/commit/dcaa93b3150352e5044708d7211b5bed0af4509f`
- `https://github.com/macrozheng/mall/commit/9bfc2fd2c4aaa4ac519e9152e65d673a5380de1a`
- `https://github.com/medusajs/medusa/pull/18093`
- `https://github.com/bagisto/bagisto/blob/407d29eb5fa86ff478a3c66357746f597d116f7e/.github/workflows/playwright-tests.yml`
- `https://supabase.com/docs/guides/auth/sessions`
- `https://raw.githubusercontent.com/supabase/auth/master/openapi.yaml`

These were architectural/testing ideas, not copied commerce code. The inspected
Medusa license permits MIT-covered material but expressly excludes Enterprise
Edition materials; its security policy was also inspected. No external source,
dependency, Enterprise material, or trademark-clearance claim was added.

## Repairs and measured local results

### Payment adapter and handlers

Report: `docs/gokeya/36a-payment-contract-review-20261206.md`.

- The existing Flutterwave adapter now has **20-second header/body deadlines**,
  refuses redirects, validates successful responses, hosted links, IDs, reference,
  currency, amount, verification evidence and refund identity/finality, and parses
  decimal amounts directly into integer minor units. Pending remains nonfinal.
- `flutterwaveFeeKobo` is byte-identical to the already repaired fee implementation.
  The same final synthetic, network-disabled contract suite produced **94 PASS /
  113 FAIL** against preserved original code and **207/207 PASS** against repaired
  source. The unchanged expanded handler harness passed **36/36**.
- These are actual-source tests with synthetic/recorded responses, not fresh
  provider transactions, native Deno type checks, or authenticated deployed jobs.

### Customer, merchant, courier and admin connection

Report: `docs/gokeya/36b-delivery-role-integration-20261206.md` contains the full
UI → RPC → role/MFA/ownership authority → next-role visibility matrix.

The existing shared flow is merchant preparation/assignment → assigned courier
acceptance/collection/milestones → customer receipt code → merchant confirmation
→ shared completion/waiting period and GPS revocation. Admin assignment and audited
override update those same records. Couriers cannot self-confirm delivery.

Two narrow `web/admin-delivery.js` repairs remove frontend staff-hint fallbacks
when server verification fails, and separate fulfilment assignment permission
from operations/admin override permission. These were UI/request-boundary defects,
**not demonstrated backend authorization bypasses**. Role contracts moved from
**26/30** to **30/30** (17 synthetic UI cases and 13 migration-text checks).
Courier helpers **20/20**, customer-code helpers **7/7**, and eight relevant JS
syntax checks passed. Coordinator synthetic courier browser coverage passed
**73/73** with every remote request intercepted; it is not fresh real GPS/KYC/E2E
backend evidence. Selected mobile Auth/admin screenshots were visually inspected;
no layout repair was needed.

The earlier actual staging single-store journey **114/114**, deployed handoff
**86/86**, courier **150/150**, and definer boundaries **228/228** remain valid
historical scopes from report 34, not new executions by these workers.

### Auth and safe browser execution

Report 36c records the Auth worker's own completed scope. It did not edit application
Auth source and correctly described its synthetic draft as unexecuted **at that
handoff**. The coordinator subsequently executed and corrected that draft below.

- `web/auth.js` / `web/app.js` retain existing login/routing while bounding transport,
  reporting truthful failures, avoiding a redundant `/user` read after password
  grant, rejecting unsafe redirect targets, and protecting refresh/sign-out races.
- The original Auth baseline was **5/17**; the initial repaired suite was **21/21**.
  Three added expiry tests exposed UNIX seconds being treated as milliseconds:
  **22/24** before the narrow normalization repair, then **24/24** at
  **16:31:33–16:31:34**. Existing millisecond sessions remain compatible.
- The runner now fails closed on prerequisites/cleanup, preserves attempt logs,
  skips unnecessary role/MFA preparation, and permits automatic replay only for
  the inspected read-only browse suite. Offline runner regressions finished
  **15/15 PASS**; earlier fake-test deadline failures remain retained.
- Worker actual staging login passed once at **16:24:20–16:24:32**; guest browse
  passed once, **7 checks**, at **16:25:16–16:25:36**. OPTIONS/password POST were
  HTTP 200 over `h3`, with no redundant `/user` request. These used pre-expiry Auth
  source and do not diagnose intermittent `ERR_CONNECTION_ABORTED`.
- After the expiry repair, coordinator actual staging login passed at
  **16:36:19–16:36:39**. The same three-suite invocation ended **2 PASS / 1 FAIL**:
  synthetic Auth **23/25** failed because blocked optional animation scripts were
  classified as unexpected; synthetic courier **73/73** passed. All 124 frozen
  source files stayed unchanged during that invocation.
- Only three exact pinned optional-script URLs were added to an expected-block
  list; **they remain network-blocked**. Unknown requests still fail closed. The
  synthetic Auth-only recovery passed **25/25**, one attempt, at
  **16:40:40–16:41:49**, with 124 sources unchanged and zero safety errors. It tested
  real 20-second deadlines, browser alerts, expiry normalization, refresh policy,
  singleflight and late-response/sign-out protection. It is not actual network
  recovery or provider evidence; the earlier failed invocation remains failed.

The consolidated local batch at **16:35:19–16:35:52** passed **16/16 commands**,
JS syntax **96/96**, Python syntax **11/11**, with **124** selected sources unchanged.
It preceded the optional-script classification adjustment; subsequent browser
recovery verified that changed test harness. A final current-source rerun and
package rebuild were then **paused for the owner's new portal/passkey request**
in report 37. No `final-local-current/` completion is claimed at this boundary.

## Three-handler staging deployment and independent readback

Primary identity was reverified as `https://ychrpqszowkdaywtfmca.supabase.co`.
Before deployment, both providers were disabled/sandbox, pending Flutterwave
intents and processing refunds were zero, and `pg_cron` was absent. Frozen payloads
include the complete relative dependency graph, with no missing runtime config.

| Existing staging function | Before → after | Readback |
|---|---|---|
| `reconcile-flutterwave-payments` | v2 → **v3** | ACTIVE; exact source/dependency bytes |
| `reconcile-flutterwave-refunds` | v2 → **v3** | ACTIVE; exact source/dependency bytes |
| `flutterwave-webhook` | v3 → **v4** | ACTIVE; exact source/dependency bytes |

All three existing IDs, creation timestamps, import-map settings and
`verify_jwt: false` were preserved; each function advanced exactly one version.
Their bodies retain their existing webhook/job-token authentication. Other four
functions' metadata is unchanged. Source/payload parity passed **37/37** at
**17:00:28**; independent metadata/boundary checks passed **23/23** at **17:02:36**.
The two adapter-importing targets carry the repaired adapter; bundling it does
not establish that every handler operation uses every adapter behavior.

Bounded public smoke at **17:00:40–17:00:46** passed **5/5**: GET all three returned
405; unauthenticated POST to each reconciler returned 401. No reconciliation
token, webhook POST, provider mutation, real charge/refund, or business write was
sent. **Authenticated reconciliation and provider-delivered webhook are unverified.**

**Important remaining deployment gap:** `create-flutterwave-payment` and
`refund-flutterwave` remain deployed **v2**, byte/metadata unchanged. Updating
shared dependencies in the three targets does **not** update those checkout and
refund-initiation callers. No full payment-surface parity or deployed adapter
checkout/refund-initiation repair is claimed.

Read-only post-deployment fingerprints at **17:01:07** equal both the immediate
**16:49:39** boundary and original **16:09:48** readiness snapshot: **26/26 unchanged**
in each comparison, including provider/financial state and **53 existing audit
rows**. These cover only the 26 named resources, not every database/Auth table.
The original snapshot lacks an embedded project URL; its identity relies on the
original guarded call context. Immediate before/after evidence has explicit URLs.
A first local parser attempt failed on that missing field; the failure is retained
and the parser now discloses the limitation instead of inventing metadata.
No timestamp restoration, audit deletion or broad fixture reset occurred.

Evidence: `deployment-manifest.json`, `evidence-deploy-result-*.json`,
`evidence-deployed-after-*.json`, `deployment-parity.json`,
`staging-rejection-smoke.json`, `deployment-boundary-verification.json`, and both
before snapshots. The temporary loopback relay was explicitly stopped at
**17:02:45**; its background process completion was received.

## Remaining gates before launch

1. **Provider/application:** configure approved HTTPS/Turnstile/webhook/server
   secrets; review/deploy remaining callers separately; prove full app checkout,
   actual provider-delivered webhook and authenticated reconciliation without
   replaying uncertain mutations. Keep providers disabled until separately approved.
2. **Refund settlement:** report 35's accepted full ₦1,000 and partial ₦400 requests
   were pending, not returned funds. Lookup/diagnostics **0/2 each** and rejected
   remaining ₦600 are unresolved. Do not retry charges/refunds to manufacture a pass.
   Revocation of previously exposed TEST keys remains unconfirmed; deleted
   credential files were not recovered.
3. **Whole app:** latest full run is still **22 PASS / 1 FAIL across 23 suites**.
   Focused passes and improved error handling do not close the intermittent Auth
   POST/OPTIONS abort or constitute a clean whole-app regression.
4. **Delivery operations:** shipment-specific multi-store completion, physical
   GPS/permissions/background execution, real-person KYC, and scheduled physical
   GPS-retention cleanup remain open. Current parent-only multi-store completion
   actions fail closed. Two-minute visibility expiry is not physical deletion.
5. **Native:** Deno type-check/runtime toolchain, Flutter/Dart dependency resolution,
   Android platform runner/signing, APK build/install and device verification are
   unavailable/unpassed. Preserve application ID, signing key and Auth identity.
6. **Security/operations/owner:** complete authenticated-function review, resolve
   leaked-password protection and assess advisor findings; approve policies,
   support identity, marketplace/payout capability and production promotion.
   Fresh retained findings include 19 anonymous/77 authenticated definers,
   57 init-plan, 37 permissive-policy, 71 unindexed-FK and 14 unused-index findings;
   these counts are not all demonstrated vulnerabilities. No blanket grant/index
   changes were made. Version control and resource pressure remain operational risks.

## Source package and reproducibility

Package destination remains `/sdcard/Download/gokeya-commerce-complete.zip`.
The independent verifier now requires the new Auth/payment/delivery source,
tests and all four report-36 files, including the executed synthetic-browser test.
It is separate from the credential-gated packager. Source archives exclude caches,
build output and local credential files, but intentionally report documented
staging defaults. They are **source only**, not APKs or launch approvals.

Final build, independent verification, exact entry/required-file counts, source
hash comparison, archive size and SHA-256 must be retained outside the package in
`/tmp/opencode/gokeya-product-readiness-20261206/package-verification/`.
This rebuild is **pending**, paused for report 37's new requested work; the existing
archive is report 35's historical source snapshot, not the current repaired release.
Use a completed final report only after verification. Keeping the final digest
external avoids changing the archive merely to embed its own hash.
