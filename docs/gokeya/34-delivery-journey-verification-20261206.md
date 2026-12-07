# Merchant → courier → customer delivery verification — 6 December 2026

## Outcome and boundaries

The fresh **single-store delivery journey passed 114/114 checks on its first
attempt**, **01:18:15.240–01:20:26.371 UTC**, against staging
`https://ychrpqszowkdaywtfmca.supabase.co` and the actual local website/merchant
dashboard (`:8788` / `:8789`). The defects below were reproduced, repaired and
verified. There was no production deployment, live payment/payout, DNS change or
change to another Supabase connection.

This is real Auth/REST/Storage HTTP and actual application UI, **not an entirely
mocked backend journey**. It still uses explicitly synthetic identity PNGs, GPS
callbacks and privileged prepaid order fixtures. It does **not** prove checkout
or provider payment, a real person's identity, physical delivery, handset GPS,
background tracking or an APK. Sessions returned by real Auth HTTP were seeded
into separate browser contexts; this journey does not test the login form.

The earlier whole-app regression remains **22 PASS / 1 FAIL** across 23 suites
(5 December 23:22:52–6 December 00:17:28 UTC). Basic browser sign-in failed three
times; a separate unchanged-flow diagnostic reproduced aborted Auth POST/preflight
transport. This successful delivery journey does not erase that failure or
establish a current whole-app pass. See report 33 for the retained evidence.

## Part-by-part journey

| Part | Executed result | What was actually verified |
|---|---|---|
| Courier account and application | **PASS** | Existing Auth, empty initial profile, actual profile save, incomplete submission refusal, no availability before approval. |
| Private documents | **PASS** | Three synthetic PNG files uploaded as real bytes; merchant/customer/stranger cannot read or sign them; public download denied. An MFA reviewer received a real 60-second signed link, downloaded byte-identical evidence, and later received an expired-link refusal. |
| Staff review | **PASS** | Actual pending-review UI, locked application, existing MFA reviewer, private document controls and persisted approval. Manual approval of synthetic evidence is not real-person verification. |
| Availability and discovery | **PASS** | Availability works without precise GPS. Optional approximate-area sharing enables a server-computed nearby distance; directory excludes KYC/home/contact data and busy couriers. |
| Merchant assignment | **PASS** | Merchant selects the intended available courier in the actual order dialog; assignment persists to the intended order. Unrelated tracking and acceptance are refused. |
| Merchant preparation | **PASS after repair** | Accepted → preparing → ready-for-delivery updates both the parent order and its single-store shipment. Collection is refused before readiness and succeeds afterward. |
| Courier collection and progress | **PASS after repair** | Acceptance, package collection, on-the-way and arriving persist through real RPCs. Collection moves both order levels out for delivery. Courier cannot mark delivery complete independently. |
| Consent and customer privacy | **PASS** | Explicit consent required; declared synthetic callbacks reach staging. Operations can see consented pickup-trip samples; customer cannot. Collection does not reveal prior history. Only a fresh post-collection sample becomes customer-visible. Revocation hides all coordinates/trail and blocks further ingestion. |
| Customer tracking | **PASS** | Separate customer context displays the assigned courier and persisted progress. Recorded samples are labelled as a schematic, not a street route or ETA; no invented movement. |
| Customer code and merchant confirmation | **PASS after repair** | Actual customer button reveals only that customer's code; merchant cannot read that RPC and courier cannot confirm it. Wrong code fails without delivery. Correct code submitted in the merchant dialog completes the order/assignment and records delivery/waiting-period timestamps. Reuse fails. |
| Completion privacy | **PASS** | Completed courier job no longer exposes recipient/pickup details; customer tracking has no GPS/history and shows verified delivery rather than a courier claim. |
| Concurrent assignment and cancellation | **PASS** | Two simultaneous real assignment requests have exactly one winner. Merchant cancellation from the actual dialog closes that assignment, hides GPS and refuses further acceptance/progress. This is a bounded two-request race, not a load test. |
| Commission preservation | **PASS** | The fixture keeps the confirmed ₦10,000 customer total, ₦500 merchant-paid commission and ₦9,500 merchant product proceeds. No transfer or payout is executed. |

The 114 named checks include readiness, authorization and privacy assertions,
not 114 distinct features. Recorded categories: authentication 5, onboarding 4,
security 14, GPS 7, Storage 7, review 5, courier 7, availability 7, merchant 15,
assignment 4, privacy 9, customer 10, handoff 4, completion 9, accounting 1,
concurrency 1, cancellation 3 and safety 2.

The successful report contains **57 completed Node HTTP observations and 551
continued browser requests** (including local assets, reads and mutations).
Safety errors, recorded network failures and browser exceptions are all empty.
Those observations are not a claim that every possible request was tested or
that every browser request has a recorded response status.

## Reproduced defects and narrow repairs

### 1. Merchant readiness did not reach the store shipment

The merchant dialog changed `orders.status`, while `order_merchants.status`
remained `paid`. The real courier RPC therefore refused package collection with
“Package is not ready for collection.” Acceptance, preparation and readiness now
synchronize the existing single-store shipment as well as the parent. Cancellation
also propagates. Existing authorization and notifications are preserved.

### 2. Customer “Show my code” button used the wrong order identifier

The card rendered `data-order`, but the handler submitted the unrelated
`dataset.id`. `web/customer-dashboard.js` now reads `actionButton.dataset.order`,
targets the corresponding code box and refuses a missing identifier locally.
Seven actual-source renderer/handler regressions cover the button contract,
unrelated ids, local refusal, server refusal, escaping and visibility by status.
The fresh real staging journey verified the actual rendered button and RPC.

### 3. Verified delivery did not consistently complete shipment/accounting state

Merchant OTP confirmation now calls the existing service-only
`record_verified_delivery` helper for the single-store shipment, preserving the
recorded split and starting the configured waiting period without transferring
money. The staff override now records confirmation **before** terminal triggers,
so a verified override completes rather than cancels the courier assignment.
It retains authoritative staff/MFA checks and a detailed audit reason.

Terminal shipments cannot be resurrected by parent-only actions. Parent-only
merchant transitions, OTP confirmation and staff override refuse orders with
multiple/mismatched merchant shipments. **This is a safety refusal, not completed
multi-store fulfilment support.** Legacy orders without suborders retain the
existing parent-order path. No historical business-row backfill was performed.

### Applied staging migration

- `supabase/migrations/20261206011510_single_store_delivery_handoff.sql` replaces
  only `merchant_update_order_status`, `merchant_confirm_delivery_otp` and
  `admin_override_delivery`.
- All three original OIDs, argument signatures, owners and ACLs were independently
  compared and are unchanged. No new Auth/payment implementation or endpoint.
- The local file exactly matches the applied draft: SHA-256
  `8aa01ec4aec1afa7e73c3d3c7fddb299749548c789b29f66cca0f3b011016a0f`.
- Existing helper bodies were retained separately for verification. Provider
  configuration was not changed; providers remain disabled.

## Database regressions and retained failures

| Executed check | Result | Scope |
|---|---|---|
| Expanded old-code handoff baseline | **51/86 PASS, 35 failed assertions** | Failed deployment before repair; not 35 distinct defects. Earlier smaller baseline was 34/48. |
| Prospective handoff candidate | **86/86 PASS** | Temporary `pg_temp` functions in one rollback-only transaction, before applying staging changes. |
| Deployed handoff repair | **86/86 PASS** | Actual repaired RPCs, rollback-isolated positive/negative integration, wrong/locked/expired codes, terminal protection, multi-store refusal, staff/MFA and waiting-period/no-transfer checks. |
| Courier backend regression | **150/150 PASS** | Existing role/permission/lifecycle suite against staging; rollback-isolated. |
| Definer access boundaries | **228/228 PASS** | Existing authorization regression against staging; rollback-isolated. |
| Independent completed-evidence validation | **23/23 PASS** | Recalculates named counts, first attempt, scope/network/safety arrays, SQL results, unchanged RPC identity, migration bytes and cleanup fingerprints. Artifact validation, not another journey/SQL run. |

The first post-repair courier regression stopped because its authorization case
submitted non-digit text and now encountered the stronger six-digit syntax
validation first. Only the test input was changed to a valid-syntax wrong code,
so it again isolates authorization. The authorization expectation was preserved;
the corrected suite passed all 150 checks.

Earlier journey artifacts are separate failures/diagnostics: 53 successful checks
before interruption, GPS resume 11/13, calibrated resume 27/34 and code-button
diagnostic 11/13. The account-orders navigation was corrected before concluding
the actual code-button defect; a query parameter alone had left the test on the
overview. Synthetic GPS timestamps were calibrated from real server `Date`
headers after they lagged server consent. **Production freshness/consent rules
were not weakened.** None of these partial runs is combined into 114/114.

## Fixture isolation and completed cleanup

`tool/delivery_journey_fixture.py` generates private credentials and guarded,
run-scoped setup/cleanup SQL. The journey is opt-in, limited to **one attempt**,
and consumes a new-run marker. Inspected diagnostic resumes also consume named
markers, including the original legacy marker; renaming a marker does not permit
blind replay. Never rerun a consumed fixture after an interruption.

Both the failed and successful fixture sets were removed using the mandatory
sequence:

1. Guarded `detach.sql`: verify exact synthetic run/ownership, detach document
   references and return only the synthetic courier to editable draft.
2. `tool/cleanup_delivery_journey_storage.mjs`: delete only that courier's three
   PNG objects through the **real Storage API**, then list zero remaining bytes.
   There is no SQL deletion of Storage metadata.
3. Guarded `cleanup.sql`: refuse any remaining Storage objects/unexpected fixture
   scope, then remove only generated order/courier/Auth/business fixtures and
   their synthetic audit events; revoke the fixture sessions.
4. Execute the independent read-only baseline snapshot and compare all monitored
   resource row counts/fingerprints.

Successful-run Storage cleanup completed **01:23:05 UTC**: **3 deleted / 0
remaining**. Database cleanup independently returned zero fixture users, orders,
courier profiles and Storage objects. **22/22 monitored baseline resources are
unchanged**, including all **53 original audit rows**. No broad fixture reset or
production data cleanup was used for this journey.

That **22/22** comparison is specifically the completed journey cleanup boundary,
before the affected regressions below. The later Auth API suite exercises known
staging account writes; its final comparison is **21/22**, not 22/22. Those two
snapshots must not be conflated.

Private `fixture.json`, setup credentials and `courier-session.json` stay outside
the repository/archive. Reports never include actual OTP values, tokens, signed
URLs or real identity evidence. No screenshot of a revealed code was captured.

## Evidence and continuing checks

Evidence root: `/tmp/opencode/gokeya-delivery-journey-20261206/`.

- `run-after/logs/delivery-journey/delivery-journey-report.json`: sole fresh
  114/114 result, fixture run `f6434bf2-e951-445a-a3a9-f37c16e79901`, no resume.
- `run-after/logs/test_delivery_journey_staging.attempt1.log`: 114 named passes;
  no second/third attempt exists for that fixture.
- `evidence-handoff-test-after.json`,
  `evidence-courier-regression-after-corrected.json`,
  `evidence-definer-regression-after.json`: actual deployed SQL results.
- `evidence-rpc-metadata-before.json`, `evidence-rpc-metadata-after.json`,
  `evidence-handoff-migration.json`: staging identity/migration/ACL evidence.
- `run-after/storage-cleanup-report.json`, `evidence-cleanup-after.json`,
  `evidence-snapshot-before.json`,
  `evidence-snapshot-after-success-cleanup.json`, `cleanup-verification.json`:
  actual cleanup and independent baseline comparison.
- `independent-completed-validation.json`: **23/23** completed-artifact checks.
- `run-before/`: retained interrupted/failed diagnostics, not passing evidence.

## Completed affected regressions and local checks

The existing serialized runner executed **01:25:42.826–01:37:43.904 UTC** under
the exclusive shared browser lock: **6 suites PASS / 0 FAIL**, exit **0**, all on
their first attempts. All **320** frozen application/backend/test/native source
files were unchanged. This is an affected regression, **not another whole-app
run**, and does not repair or supersede the earlier basic-sign-in failure.

| Existing suite | Executed result | Evidence boundary |
|---|---|---|
| Courier browser | **73/73 PASS** | Synthetic browser contracts/layout; every remote Supabase request intercepted. Not a second real GPS/Storage journey. |
| Commission browser | **40/40 PASS** | Synthetic financial display; all remote traffic mocked, not provider execution. |
| Human shopper/payment audit | **282/282 PASS** | Real staging sign-in/catalogue/account reads; 92 measured render samples. Payment catalogue, create-payment, Turnstile/provider and financial/status fixtures are intercepted. All six create-payment requests mocked; provider arithmetic exists only in memory. |
| Auth access control | **23/23 PASS** | Actual staging role/MFA denial and permitted navigation; no URL token handoff. |
| Auth API flows | **19/19 PASS** | Real HTTP Auth and known-test-account profile/username, wishlist/address/support operations. This is not a read-only suite or browser-login-form proof. |
| Human merchant/staff audit | **714/714 PASS** | Real staging read-only navigation/layout/search/dialog/local invalid-form checks; 103 measurements. Not every-button or persisted-save coverage. |

All six first-attempt logs were independently recounted: **1,151 named passing
assertions**, no failed assertion or retry. Courier/commission safety and runtime
arrays are empty. Shopper safety/runtime arrays are empty; its synthetic provider
returns to its opening balances after the simulated refund. All nine portal
failure/write/runtime diagnostic arrays are empty, with no failed Data API reads.
Independent affected-artifact verification passed **38/38**, **01:42:20 UTC**.

The final primary MCP project identity was reverified before a **read-only**
snapshot. **21/22 monitored resources retain byte-identical fingerprints and
counts**, including orders, store shipments, courier state, document Storage,
commission/payable/payout/ledger rows, disabled-provider settings and all **53
original audit rows**. Only the `user_profiles` resource fingerprint differs,
with its row count still **3**. A follow-up read found exactly one profile with
an update timestamp during the run: the existing Auth test account, with its
expected active status/display value. No other profile has a run-window update
timestamp. This is consistent with the suite's explicit profile/username writes;
it is **not** a byte-for-byte restoration claim for profiles. No timestamp
restoration or broad reset was attempted. The 22-resource snapshot does not
cover all wishlist/address/support fixture writes made by the legacy Auth suite.
The separately guarded delivery fixtures remain fully removed.

Final local-only execution **01:28:13.659–01:28:28.335 UTC** also passed:

- **85/85 actual-source contracts:** customer-code 7, courier 20, portal helpers
  21, merchant-paid commission 15, fonts 3, plain wording 13 and read deadlines 6.
- Payment-view checks, merchant Finance and mocked SSR smoke tests: **PASS**.
- Shell syntax, Python compilation and recursive JavaScript syntax **90/90**:
  **PASS**. No browser, staging request or native build was performed by this
  local-only command.

Additional evidence under the same root:

- `affected-regressions/execution-summary.json`, `runner-summary.log`, all six
  `.attempt1.log` files, per-suite JSON reports, `source-before.json` and
  `source-after.json`; no second/third attempt exists.
- `affected-regressions/independent-validation.json`: **38/38** independent
  count/attempt/scope/safety/source/final-snapshot checks, not another test run.
- `evidence-snapshot-after-affected.json`, `final-baseline-comparison.json` and
  `evidence-affected-profile-scope.json`: final read-only safety boundaries.
- `final-local/summary.json`, `actual-source-contracts.log` and
  `recursive-javascript-syntax.json`: completed local commands and named results.

## Refreshed source archive

`/sdcard/Download/gokeya-commerce-complete.zip` contains **638 source files plus
the manifest** (**639 ZIP entries**, approximately **27.5 MiB**). The credential
gate passed; the independently implemented verifier passed **21/21**, including
all **145 required files** and byte comparison of every archived source file
against the current tree. The verifier does not import the packager.

The initial build/verification completed **01:42:45–01:42:58 UTC**. Incorporating
this completed report requires another build and independent verification; the
final archive's digest, exact bytes, timestamps and verification outcome belong
outside the source tree in `package-verification/final-summary.json` with
`final-dry-run.log`, `final-build.log` and `final-verify.log`. This avoids putting
a self-referential archive hash in the archived report. Do not treat an archive
built before the final documentation edits as the delivered artifact.

Private journey credentials/sessions, local `.dev.vars`, local MFA secret,
dependency caches and build output are excluded. Documented staging defaults
are explicitly reported in the manifest; this is not a production credential
package. Source/package integrity is **not** a successful whole-app regression,
APK, provider payment verification or production approval.

## Still blocked or incomplete

- **Multi-store shipment-specific handoff/OTP completion is incomplete.** Existing
  assignments/milestones are scoped, but parent-only completion now refuses
  ambiguous orders rather than updating another store's shipment.
- **Physical GPS/permissions/background behavior and actual-person KYC remain
  unverified.** Tracking is foreground-only. Valid PNG upload/signing/expiry is
  verified; broad MIME-sniffing/invalid-file security coverage is not.
- **Automatic physical GPS retention is not scheduled.** The service-only
  24-hour cleanup exists; two-minute visibility expiry is not physical deletion.
- **Basic browser sign-in transport and a current successful whole-app regression
  remain open.** Real Auth session creation in this journey is not login-form
  verification or a connection repair.
- **Providers/native/production gates remain open:** sandbox hosted checkout,
  signed external webhooks, reconciliation/refunds/payouts, native Turnstile,
  Flutter/Dart/APK/device execution, approved legal/privacy copy and owner-approved
  production release. The repository has no native runner/toolchain here.
- Existing broader authenticated-function/RLS/advisor findings and disabled
  leaked-password protection remain unresolved. Post-repair issue coverage was
  retained; this delivery repair is not a clean security or launch assessment.
