# Tasks: remaining single-store delivery modules

Date: 8 December 2026; updated 20 December 2026.
Status: **P0 and J1–J6 complete locally; R1/R2 blocked by inactive hosted project;
J7–D1 not started**. See [report 46](../../docs/gokeya/46-delivery-harness-local-20261220.md).
Inputs: [retention spec](../../SPEC-delivery-location-retention.md),
[journey spec](../../SPEC-delivery-journey-acceptance.md),
[plan](remaining-plan.md), [safety contract](staging-safety.md).
Keep the completed first-module `plan.md`/`todo.md` and paused AI tasks unchanged.

## Approval and continuity

- [x] Owner requested the end-to-end programme and accepted presented module specs
<<<<<<< HEAD
  with “now build it finish”.
=======
  with "now build it finish".
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
- [x] Owner directed continuation with GOKEYA's own project; the unrelated
  `ELeP` project was not substituted.
- [ ] Owner reviews this new detailed plan, task list and safety contract.
- [ ] J7 exact generated privileged setup/cleanup and current hosted prerequisites
  reviewed before remote mutations (no advance assertion of future review).
- Routine tasks/fixes proceed without new permission after their review. C1/C2/C3
  are evidence checkpoints. Backend/global scheduler changes are not routine tasks.

## P0 — Protect baseline and prove offline admission

Dependencies: task approval. Scope: small; private artifacts only.
Files: no product edit; evidence launcher/snapshots outside repository.

- [x] Record resources, executables, branch and protected dirty-source snapshots;
  stop on overlapping owner edits or insufficient resources.
- [x] Prove inherited network denial, clean environment, exact read paths,
  credential denial and any separately bounded temp-write runner.
- [x] Execute five-suite retained delivery baseline with individual logs/exits.

Verify: launcher `probe`, then five exact `test` commands in the plan. Do not
reuse old counts as fresh results. Save P0 manifest and command records.

Executed: `p0-preflight.json` and `p0-baseline.json` under
`/tmp/opencode/gokeya-delivery-remaining-20261219-w7o_xy3r/`; probe exit 0 and
43+36+43+24+45 = 191 retained baseline checks, all exits 0.

## R1 — Verify project and bounded hosted prerequisites

Dependencies: P0. Scope: medium; read-only remote inspection; no source edits.
Files: private sanitized contract/inspection records only.

- [x] Fresh primary URL matches expected — connector returned
  `https://ychrpqszowkdaywtfmca.supabase.co`.
- [ ] Inspect retention scheduler/run evidence and bucket versioning; inspect
  delivery-trigger/outbox/worker side effects — **blocked**: project status is
  `INACTIVE`; `execute_sql` and `list_migrations` failed with connection timeout.
  Project-level Storage capability does not prove bucket versioning state.
- [ ] Produce schema/caller/dependency matrix for 8 actors, 6 orders and exact
  cleanup; unknowns are blockers, not implicit migration permission.

Verify: discovered target tool first, bounded read-only operations and redacted
timestamps/results; actual operation manifest retained. Stop on mismatch.

Recorded: no SQL/migration/job result was obtained; no hosted inspection claim.
Retry after the approved project is ACTIVE_HEALTHY, with a fresh target check.

## R2 — Grade retention and prepare conditional remedy

Dependencies: R1. Scope: small; private finding report, no backend edit.
Files: private `retention-findings.json`/proposal, later referenced in D1.

- [ ] Separate logic/configuration/run/deletion evidence, hourly cadence and
  24-hour eligibility from visibility expiry and backup deletion claims.
- [ ] If missing/broken, identify exact remedy/impact/monitoring/rollback for review;
  do not apply it or invoke global cleanup.
- [x] Record pass/failed/blocked retention acceptance and observation limitations:
  **blocked**, no hosted evidence available while the project is INACTIVE.

Verify: evidence traceability to R1; no scheduler/function/ACL change. No SQL test
pass claimed without a runtime. A natural observation pending is not green.

## C1 — Evidence checkpoint

- [x] Present R1/R2 findings, baselines, remaining blockers and absence of mutations.
- [x] Continue safe approved local harness tasks; retention blocker stays open.

## J1 — Fail-closed shared transport policy

Dependencies: P0/R1. Scope: medium, 3 files.
Files: new `tool/fixtures/delivery-journey-policy.mjs`, new
`tool/test_delivery_journey_policy.mjs`, integration in
`tool/test_delivery_journey_staging.mjs`.

- [x] Same actual policy validates browser, Node, signed-link, Auth and cleanup
  request classifications; strict fields/IDs/actors/sizes/deadlines/budgets.
- [x] Explicit negative requests can reach backend; unknown reads/writes,
  redirects/hosts/headers/query tricks and oversized or duplicate-key bodies fail.
- [x] Reviewer profile reads add only the reviewed fixture-ID restriction before
  forwarding real traffic, with no unscoped fallback or response fabrication.

Verify RED/GREEN through launcher `test tool/test_delivery_journey_policy.mjs`;
boundary/±1 tests, denial reason and zero external fetches; syntax each file.

## J2 — Generate expanded bounded fixtures

Dependencies: R1/J1. Scope: small, 2 files.
Files: `tool/delivery_journey_fixture.py`, new
`tool/test_delivery_journey_fixture.py`.

- [x] Generate validated unique manifest/private files for exactly reviewed
  actors/orders/scenarios within caps; no automatic SQL/Auth/API execution.
- [x] SQL setup/phase guards identify exact ownership, run, collision, actor status,
  role and unexpected dependency conditions; external recipients remain empty.
- [x] Explicit isolated expiry prerequisite is labelled synthetic; notifications,
  audit scope, reviewer/factor/session cleanup dependencies included in output.

Verify isolated `python3 -B -m unittest tool/test_delivery_journey_fixture.py`;
RED/GREEN for collisions, foreign dependency, unsafe directory/symlink, permissions,
caps and manifest consistency. Generated SQL text checks are not executed SQL.

## J3 — Actual form login and isolated reviewer MFA

Dependencies: J1/J2. Scope: medium, 3 files.
Files: new `tool/fixtures/delivery-journey-auth.mjs`, new
`tool/test_delivery_journey_auth.mjs`, `tool/test_delivery_journey_staging.mjs`.

- [x] All principal roles use actual forms in clean contexts; session extraction
  is private and only after genuine UI success, no storage session injection.
- [x] Isolated reviewer preparation uses existing verified Auth factor operations
  and private Node-held TOTP secret; UI challenge upgrades real AAL1 to AAL2.
- [x] Never reuse shared sessions, fake JWTs, mutate global Auth settings or let
  expiry/actor switch leak prior sessions; AAL1 negative test reaches backend.

Verify launcher `test tool/test_delivery_journey_auth.mjs` offline against fake
external I/O; assert exact UI/transport sequence, wrong-user refusal/redaction;
syntax. Real MFA still unproved until J8/J9.

## J4 — Isolate runner prerequisites and ownership

Dependencies: J3. Scope: small, 2 files.
Files: `tool/run_test_suite.sh`, new `tool/test_delivery_journey_runner.mjs`.

- [x] Journey never calls shared `prepare_test_sessions.py`, unrelated fixture
  seeders/resets or provider probes; validate target/manifest before side effects.
- [x] Lock ownership, exact requested suite and one-attempt rule enforced; local
  server startup does not inherit lock descriptors.
- [x] Journey cleanup owns its browser PID/group; do not kill unrelated owner
  Chromium or widen changes to other suite semantics.

Verify `bash -n tool/run_test_suite.sh`; launcher `test
tool/test_delivery_journey_runner.mjs` using fake commands/IO only, including
invalid suite/missing manifest, subprocess descriptor and no-global-kill checks.

## J5 — Guard Storage and dependency cleanup

Dependencies: J1/J2. Scope: medium, 3 files.
Files: `tool/cleanup_delivery_journey_storage.mjs`, new
`tool/fixtures/delivery-journey-cleanup.mjs`, new
`tool/test_delivery_journey_cleanup.mjs`.

- [x] Detach receipt/run/project/ownership and private courier session checked;
  enumerate exact fixture paths, no bucket-wide/prefix-only destructive fallback.
- [x] Refuse versioning unknown/enabled without reviewed version cleanup; validate
  fresh auth through server, never treat decoded JWT as authorization proof.
- [x] Independent completion receipt follows API deletion and residual verification;
  unexpected dependency stops final SQL cleanup, failed journey still reconciles.

Verify launcher `test tool/test_delivery_journey_cleanup.mjs` RED/GREEN with
recorded fake API; negative foreign object/version/receipt/session and timeout
cases; denied metadata/bucket delete; syntax. No real deletion before J7.

## J6 — Assemble full journey and meaningful offline verification

Dependencies: J1–J5. Scope: small, 2 files.
Files: `tool/test_delivery_journey_staging.mjs`, new
`tool/test_delivery_journey_safety.mjs`.

- [x] Integrate principal UI flow, six-scenario inventory, explicit negative cases,
  exact boolean/UUID/code confirmations and 48-hour timestamp assertion.
- [x] Remove dispatch fallback/legacy blind resume; cap wall-clock/requests/pings;
  every direct fetch uses policy, every failure retains sanitized evidence.
- [x] Scratch policy-guard inversion fails focused tests; exact restoration passes;
  repository/protected source hashes remain unchanged by mutation exercise.

Verify launcher `test tool/test_delivery_journey_safety.mjs`, all new focused
tests, five retained delivery suites and explicit syntax. Keep full RED/GREEN/
mutation/recovery records. Offline assembly is not hosted acceptance.

## C2 — Local readiness checkpoint

- [x] Local safety/Auth/generator/runner/cleanup tests and syntax actually pass.
- [x] Negative tests prove policy effectiveness without confusing local denial and
  backend enforcement; present failure history and relevant five-axis review.
- [ ] Produce J7 exact artifacts. No remote fixtures exist yet.

Executed: 23/23 final local checks (`final/verification-manifest.json`,
`all_zero: true`, 20 December 2026): retained 191/191, focused 52/52 (policy 20,
auth 10, cleanup 8, runner 8, safety 6), Python 7/7, syntax 10/10, `bash -n`
and `git diff --check`. Three review defects (merchant selectors, on-route staff
MFA wait, post-login navigation) were corrected with added effectiveness tests.
No application source was changed. Full handover:
[report 46](../../docs/gokeya/46-delivery-harness-local-20261220.md).

## J7 — Review exact privileged setup and cleanup before staging

Dependencies: R1/R2/C2. Scope: small; generated private artifacts, no app edits.
Files: private manifest/setup/detach/cleanup, factor operation list, baseline and
sanitized review summary; do not commit credentials or generated SQL passwords.

- [ ] Reverify project/schema/config before applying anything; inspect generated
  operations against current triggers/FKs/role and Auth constraints and safety caps.
- [ ] Prove notification containment before mutations, Storage version cleanup
  before uploads, and reviewer/data reads fixture-scoped before browser launch.
- [ ] Required owner review covers exact generated privileged operations; apply
  nothing on mismatch, uncertain containment, missing permission or unsafe cleanup.

Verify review manifest links source/artifact hashes, operation categories and
redacted parameters; no future review claimed in advance. This is a real privileged
boundary, not a routine UI checkpoint. No backend/scheduler remedy folded into it.

## J8 — Fresh actual-login happy path

Dependencies: J7 released, setup verified. Scope: one serialized real browser run.
Files: private browser results, request manifest, persisted-state checks.

- [ ] Actual forms/MFA and complete specified handoffs persist correctly; no mock
  backend response, injected session, manual status workaround or staff override.
- [ ] Synthetic GPS/images/prepaid orders honestly labelled; UI and DB state agree;
  optional capture, private evidence/expiry and terminal hiding asserted.
- [ ] Commission stays unchanged; eligibility is backend verified-delivery +48h,
  with no transfer/provider operation. Stop on safety boundary violations.

Verify exact locked single-suite command in plan, one start per set, private logs/
source hashes and actual exit. A browser pass cannot clear retention/cleanup.

## J9 — Hosted authorization, concurrency and recovery matrix

Dependencies: J8 stage availability (negative checks interleaved where required).
Scope: bounded scenarios in same approved fixture set, not replayed main journey.
Files: private case-by-case request/response effect records.

- [ ] A/B ownership, anonymous/wrong roles, reviewer AAL1, invalid milestones,
  forbidden code access and code invalid/expired/lock/regeneration/replay checked.
- [ ] Exactly one assignment winner with persisted uniqueness; cancellation prevents
  progress/access; consent revocation/freshness and actual session teardown checked.
- [ ] Each refusal records whether policy forwarded and backend refused; unexecuted
  stages are blocked, not counted pass; mutation ambiguity reconciled before retry.

Verify real allowed requests/status and object effects; no sensitive response
values in public logs. If an in-scope frontend defect reproduces, execute a ≤5-file
local test/fix/regression slice in the existing named delivery modules/tests,
record checkpoint and use fresh fixtures within run budget. Backend/Auth/RLS/
financial changes need a separate remedy approval.

## J10 — Cleanup and independent baseline comparison

Dependencies: every attempted fixture setup/run, successful **or failed**.
Scope: fixture-only guarded mutations; private cleanup receipts.
Files: generated detach/cleanup artifacts, Storage cleanup and independent report.

- [ ] Inventory actual state, revoke active capture and detach guarded synthetic
  document references; delete only registered fixture bytes through Storage API.
- [ ] Final guarded cleanup removes approved dependent fixture records/roles/
  sessions/users; no shared records or SQL Storage metadata deletion.
- [ ] Independently verify residual IDs/paths/versions/dependencies and non-fixture
  baseline invariants; changed shared state is investigated, not overwritten.

Verify API command in plan between reverified guarded connector operations, then
independent bounded queries/list checks. Record any residue or failed cleanup;
never claim deletion everywhere or immediate access-token invalidation.

## C3 — Staging evidence checkpoint

- [ ] Present actual results, all failed/interrupted attempts, cleanup and independent
  comparison; retain retention status separately.
- [ ] No automatic stateful retry; at most 2 diagnosed fresh-set reruns within the
  approved 3-set cap and same reviewed setup contract. Otherwise report blocked.

## V1 — Final local regressions and integrity

Dependencies: completed approved fixes/J10 or safe blocked handover. Scope: no
new behaviour; private commands/results and explicit syntax.

- [ ] Revalidate launcher and run five retained delivery suites plus new focused
  tests; inspect focused Auth/header regressions before adding exact entry paths.
- [ ] Run `node --check` through launcher on each explicit changed JS module,
  `bash -n` runner, isolated Python tests and explicit whitespace checks.
- [ ] Protected original work remains intact; no secret/generated artifact staged;
  count only actual executed final checks and preserve earlier failures.

Files: tests/launcher evidence only. No broad test glob or network-enabled
regression substitute. Builds/native checks are not silently represented as pass.

## V2 — Five-axis and mandatory security review

Dependencies: V1. Scope: review only; private findings matrix.

- [ ] Review correctness/readability/architecture/security/performance, actual
  negative-effectiveness, request budgets, actor transitions and cleanup ownership.
- [ ] No unresolved Critical/Required issue hidden; host-only/blocked evidence
  explicit; private diagnostics contain no OTPs/tokens/MFA secrets/KYC contents.
- [ ] Retention/functional journey/authorization/cleanup/overall status graded
  separately; no production/native/provider readiness inference.

Files: private review report; apply only already-reviewed in-scope corrections
with tests. New system boundaries require a separately scoped proposal.

## D1 — Handover and canonical facts

Dependencies: V2. Scope: medium, 5 documentation files.
Files: new `docs/gokeya/46-delivery-remaining-20261208.md`,
`docs/ARCHITECTURE.md`, `docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`,
`docs/KNOWN_ISSUES.md`. Task/map completion status is separate metadata.

- [ ] Record exact files, commands/exits, evidence paths, failures, limitations,
  security findings, cleanup, rollback and outstanding owner decisions.
- [ ] Update facts additively, preserve historical evidence and existing content;
  no multi-store/native/provider/deployment completion claim.
- [ ] Verify links/whitespace/protected hashes and report uncommitted/unpushed
  state; no unsolicited archive, commit, merge or production rollout.

## Current execution record

No P0–D1 task has started. This task list was prepared from inspected local
source; its existence is not evidence of implementation or hosted acceptance.
