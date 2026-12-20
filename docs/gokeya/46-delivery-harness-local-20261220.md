# Delivery harness local completion and hosted blocker — 20 December 2026

## Outcome and authority

**Local harness work complete; hosted acceptance blocked.** The owner accepted
<<<<<<< HEAD
the two presented module specifications with “now build it finish” and
=======
the two presented module specifications with "now build it finish" and
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
subsequently directed continuation using GOKEYA's own project. The newly written
detailed task list and staging safety contract remain the governing review gate
for any fixture or hosted mutation. This report records only local work.

Branch `feat/gokeya-ai-phase1`; changes remain local, uncommitted, unpushed and
unmerged. Existing Auth repairs, merchant-header work, delivery application code
and paused AI work were preserved. The unrelated `ELeP` project
(`okvlfbuxorfgxezeabfq`) was listed but **not** connected or used.

## Hosted blocker found in R1

- The primary connector still reports the approved GOKEYA staging project:
  `https://ychrpqszowkdaywtfmca.supabase.co`.
- Read-only advisor/studio calls returned `project_not_active` with the explicit
  reason: **project status is INACTIVE; services are not expected to respond
  until it returns to ACTIVE_HEALTHY**.
- `execute_sql` (including `select 1`) and `list_migrations` failed with
<<<<<<< HEAD
  “Database is possibly not accessible at the moment” / connection timeout after
=======
  "Database is possibly not accessible at the moment" / connection timeout after
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  repeated attempts. Per the recovery rule, inspection stopped rather than
  looping.
- `get_advisors` returned empty lint lists and `get_storage_config` reported the
  project-level `object_versioning` **capability**, not whether `courier-kyc`
  has versioning enabled. Neither is retention or bucket-state evidence.
- No hosted function definition, scheduler row, run history, Storage versioning
  state, notification containment or delivery parity was established. The
  `delivery-location-retention` acceptance blocker therefore remains open.

No fixture, SQL mutation, scheduler change, Auth change, browser journey,
Cloudflare deployment, provider call or financial action occurred. The existing
Cloudflare `paxi-commerce-live-test` preview still cannot be updated here:
<<<<<<< HEAD
installed Wrangler reports “You are not authenticated” and the Pages connector
=======
installed Wrangler reports "You are not authenticated" and the Pages connector
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
has no asset-upload operation. No temporary-account or production deployment was
attempted.

## Local changes

### J1 — Shared fail-closed request policy

| File | Change |
|---|---|
| `tool/fixtures/delivery-journey-policy.mjs` | Pure, deterministic classification for local assets/routes, Auth/MFA, RPCs, table reads, KYC Storage, signed links and cleanup. Strict JSON parser rejects duplicate/prototype keys, trailing content and oversized bodies. Finite actor/field/ID/query allowlists, no blanket GET, redirect/userinfo/fragment/traversal refusal, request/cleanup/GPS/size caps. Negative probes are forwarded and labelled; a harness refusal is never backend evidence. |
| `tool/test_delivery_journey_policy.mjs` | 20 actual-policy behavioural tests including boundaries and negative I/O check. |

### J2 — Bounded synthetic fixtures

| File | Change |
|---|---|
| `tool/delivery_journey_fixture.py` | Private 0700 run directory and 0600 artifacts; 8 identities, 2 stores/products, 6 single-store orders/suborders; run/ownership/collision guards; empty external notification recipients; generated `setup.sql`, `detach.sql`, `cleanup.sql` and isolated expiry prerequisite. Generator still executes nothing. |
| `tool/test_delivery_journey_fixture.py` | 7 isolated unittests for inventory, caps, permissions, symlink/outside-tmp refusal, SQL guards and no external execution. |

### J3 — Actual-form login and isolated reviewer MFA

| File | Change |
|---|---|
| `tool/fixtures/delivery-journey-auth.mjs` | Actual-form login for each role; session read only from real browser success; no storage injection. Isolated reviewer TOTP preparation through real Auth factor endpoints with the secret held in Node; AAL1 backend refusal asserted before UI MFA; fresh AAL2 and actor checks. |
| `tool/test_delivery_journey_auth.mjs` | 10 tests, including selector parity against real application source and the on-route staff MFA success condition. |
| `tool/test_delivery_journey_staging.mjs` | Uses the helper for all logins; no shared prepared sessions or forged roles. |

### J4 — Runner isolation

| File | Change |
|---|---|
| `tool/run_test_suite.sh` | The delivery journey no longer calls shared session preparation, provider probes or unrelated seeders; it validates its fixture manifest before side effects, keeps one attempt, owns its Chromium group and does not globally kill unrelated browsers. |
| `tool/test_delivery_journey_runner.mjs` | 8 offline behavioural tests with fake command I/O. |

### J5 — Guarded cleanup

| File | Change |
|---|---|
| `tool/fixtures/delivery-journey-cleanup.mjs` | Detach-receipt, server-authority, versioning, exact-inventory, residual and dependency guards and an independent completion receipt. No bucket-wide delete, SQL Storage metadata edit or decoded-JWT authorization. |
| `tool/cleanup_delivery_journey_storage.mjs` | Routed through the shared policy and the same guards; still requires a detached fixture courier session. |
| `tool/test_delivery_journey_cleanup.mjs` | 8 offline tests including foreign/extra/missing object and dependency stops. |

### J6 — Full offline assembly

| File | Change |
|---|---|
| `tool/test_delivery_journey_staging.mjs` | Shared policy in browser gate, Node HTTP, signed download and cleanup; explicit negative-probe tagging; no resume/diagnostic replay or collection-to-dispatch fallback; journey/request/GPS caps; 48-hour `payout_eligible_at` assertion; sanitized diagnostics. |
| `tool/test_delivery_journey_safety.mjs` | 6 tests including two deliberate in-memory guard inversions with exact restoration and no repository writes. |

## Review findings corrected during local review

Three effectiveness defects were found and fixed in the local harness before
handover:

1. Merchant login selectors used `#login-email`/`#login-password`, but the real
   merchant app uses `#email`/`#password`. Corrected and a source-parity test added.
2. The staff portal completes password sign-in on the same `/admin/login` route
   by rendering the MFA step; the generic wait condition required a route change
   and would have timed out. Corrected with an admin-specific success condition.
3. After the actual-form login, customer and courier pages land on their default
   account route. The journey now explicitly navigates back to `/courier` and
   `/delivery-track?ref=…` before the corresponding UI assertions.

These are harness correctness defects; no application source was changed.

A later local pass found three more harness-only problems: the offline launcher
read allowlist omitted the Dart receipt files used by `test_merchant_commission`
and `web/admin-dashboard-ui.js` used by `test_payment_views`; and the plain-language
guard's raw `>`-to-`<` matcher crossed from JavaScript operators into unrelated
lines, reporting a false `workspace` wording failure against `web/app.js`. The
allowlist was extended with the exact reviewed files and the guard now requires a
real HTML text node (opening `>`, plain text, closing `<`) while its genuine-label
effectiveness cases still fail as expected. No application wording or product
source was changed to hide a real failure.

## Executed verification

Evidence root: `/tmp/opencode/gokeya-delivery-remaining-20261219-w7o_xy3r/`.
Final index: `final/verification-manifest.json`, last recorded
**2026-12-20T03:47:02.196310+00:00**, `all_zero: true`, **31 checks**.

| Check | Result |
|---|---|
| Network-denied launcher probe | PASS: socket denial, secret-read/write/child/worker denial, clean environment |
| Retained delivery suites | **43 + 36 + 43 + 24 + 45 = 191/191**, exits 0 |
| Policy / auth / cleanup / runner / safety | **20 + 10 + 8 + 8 + 6 = 52/52**, exits 0 |
| Additional offline suites | cart **16/16**, commission **15/15**, payment views exit 0, plain-language **13/13** |
| Isolated Python generator unittests | **7/7**, OK, exit 0 |
| Explicit syntax checks | **14/14**, exits 0 |
| Runner syntax / whitespace | `bash -n` and `git diff --check`, exits 0 |

Earlier observed RED phases and fixes are retained in `RED-GREEN-record.md`.
Per-command stdout/stderr/exit files are under `final/`. Scratch mutations were
in memory; repository source was never mutated by them.

Node permissions are an accidental-access seatbelt, not a hostile-code sandbox;
inherited seccomp denial blocks sockets before Node starts. Mocks and source
checks do not prove hosted RLS, real MFA, browser rendering, physical GPS,
retention or provider behaviour.

## Five-axis and security review

| Axis | Outcome |
|---|---|
| Correctness | Selector parity, on-route MFA and post-login navigation defects found and fixed. Policy boundaries, actor/ID/field checks, caps and exact-inventory guards have behavioural tests. Real hosted effects remain unproved. |
| Readability | New logic lives in three small pure helpers under `tool/fixtures/`; no feature logic added to shared application modules. |
| Architecture | Existing vanilla web apps, single Supabase identity, single-store scope and existing runner pattern preserved. No new dependency, service or second state machine. |
| Security | Fail-closed policy with negative probes forwarded; no storage session injection, shared reviewer session or forged AAL2; private MFA secret stays in Node; no bucket-wide delete; no secrets in logs. Unresolved Required finding: hosted project is INACTIVE, so hosted authorization/retention/notification containment cannot be reviewed yet. |
| Performance | Bounded finite request tables and caps; no new polling loops or dependencies. No performance measurement claimed. |

## Remaining work and limitations

- R1/R2 must be repeated when the approved project returns to ACTIVE_HEALTHY.
- J7 owner review of the exact generated privileged setup/cleanup and current
  hosted prerequisites is still required before fixture mutations.
- J8–J10, V1–V2 final handover and D1 canonical closure are not complete.
- Retention scheduling, real browser/MFA/role journeys, hosted negative actor
  tests, Storage versioning state, notification containment, cleanup evidence,
  multi-store, native/device, provider and production readiness remain open.

## Non-destructive rollback

Reverse only the reviewed J1–J6 hunks using the evidence snapshots. Do not
reset, checkout or clean broad paths. No database, fixture, Auth, Cloudflare or
deployment rollback is required because none of those operations occurred.
