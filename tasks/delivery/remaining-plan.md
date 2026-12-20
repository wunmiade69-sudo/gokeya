# Remaining delivery implementation plan

## Status and authority

- Date: 8 December 2026. Branch: `feat/gokeya-ai-phase1` (dirty; no commit/push).
- Accepted requirements: [retention](../../SPEC-delivery-location-retention.md)
  and [journey](../../SPEC-delivery-journey-acceptance.md), presented before the
<<<<<<< HEAD
  owner's “now build it finish”.
=======
  owner's "now build it finish".
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
- **This detailed plan and its tasks are newly proposed, not already reviewed.**
  Repository rules require their review before implementation. A request to
  implement a preceding specification is not approval of unseen task details.
- Preserve [first-module plan](plan.md)/[tasks](todo.md), including its final
  owner-review state; preserve paused AI `tasks/plan.md` and `tasks/todo.md`.
- Task target for remaining modules: [remaining-todo.md](remaining-todo.md).
- Remote safety/permission manifest: [staging-safety.md](staging-safety.md).
- This preparation changes documentation only. No hosted tools, fixtures, HTTP,
  browser, SQL, install, build, provider or deployment operations were run.

## Overview and architecture choices

Use the existing shared backend and actual web applications. Verify retention
before final journey acceptance; repair the harness before using it. Keep each
behavioural slice small, tested and reversible. Do not rewrite delivery, Auth,
merchant header, checkout, accounting or AI systems.

1. Keep actual UI Auth; capture only real browser-created sessions privately for
   direct checks. Never seed storage or share unrelated reviewer sessions.
2. Put one strict request-policy helper under both test transports. Policy is a
   harness seatbelt, not product authorization; explicit negative calls must reach
   staging and fail there. Do not mistake blocked requests for RLS evidence.
3. Fixture generator still generates, never executes. Privileged setup, dependency
   inspection and cleanup remain explicit reviewed operations.
4. Prefer a minimum existing `operations_admin` synthetic reviewer when the current
   backend supports both required KYC and location-operations checks. Verify actual
   role constraints and grants; never substitute super_admin for convenience.
5. Do not return unrelated applicants to the harness: narrow staff profile reads
   to fixture courier IDs via a documented request-only filter, keeping real
   responses unmocked. Offline tests prove the added filter cannot be overridden.
   Report that acceptance used narrowed reads; it is not unmodified global queue
   discovery/privacy evidence. No product role/grant widening.
6. No scheduler/backend modification is selected before fresh inspection. A missing
   schedule produces a separate exact remedy proposal and an acceptance blocker.

## Dependency graph and continuous execution

```text
Accepted module specs → task/safety review → P0 preserved baseline
<<<<<<< HEAD
                                           ↓
                             R1 targeted read-only inspection
                                           ↓
                             R2 retention evidence / blocker
                                           ↓
                                  C1 evidence checkpoint
                                           ↓
                         J1 transport policy → J2 fixture generator
                                           ↓
                         J3 Auth/MFA → J4 runner isolation
                                           ↓
                         J5 cleanup guards → J6 offline assembly
                                           ↓
                                  C2 evidence checkpoint
                                           ↓
                       J7 exact setup/cleanup readiness review
                                           ↓
                       J8 real journey → J9 negative/recovery
                                           ↓
                       J10 approved cleanup (also on failure)
                                           ↓
                                  C3 evidence checkpoint
                                           ↓
                       V1 regressions → V2 review → D1 handover
=======
                                            ↓
                             R1 targeted read-only inspection
                                            ↓
                                   C1 evidence checkpoint
                                            ↓
                          J1 transport policy → J2 fixture generator
                                            ↓
                          J3 Auth/MFA → J4 runner isolation
                                            ↓
                          J5 cleanup guards → J6 offline assembly
                                            ↓
                                   C2 evidence checkpoint
                                            ↓
                        J7 exact setup/cleanup readiness review
                                            ↓
                        J8 real journey → J9 negative/recovery
                                            ↓
                        J10 approved cleanup (also on failure)
                                            ↓
                                   C3 evidence checkpoint
                                            ↓
                        V1 regressions → V2 review → D1 handover
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
```

After plan/tasks approval, C1/C2/C3 are **record-and-present evidence checkpoints**,
not automatic permission questions. Continue through routine approved local tasks
when checks pass. If retention is blocked, safe local harness work can continue;
final acceptance cannot pass. J7 is the required review of actual generated
privileged operations/hosted prerequisites, not an optional routine checkpoint.
Unknown backend/global scheduler operations remain separately gated. No subagents
or parallel browser/fixture writers are proposed.

## Exact source-backed gaps

| Source | Gap / consequence | Task |
|---|---|---|
| `tool/test_delivery_journey_staging.mjs:100–111,213–225` | API password login then storage injection; shared AAL2 reviewer | J3 |
| Same file `:47–60,125–156,294,426` | Node/direct signed-link fetch bypasses browser gate; broad staging GET | J1/J6 |
| Same file `:355–358` | Dispatch fallback must not mask failed collection | J6/J8 |
| `tool/run_test_suite.sh:207–211,230–238` | Journey currently prepares unrelated shared sessions | J4 |
| Same file `:283` and later orchestration | Global Chromium reclamation must be serialized and not kill unrelated owner work | J4 |
| `tool/delivery_journey_fixture.py` | Only four actors/three orders; shared reviewer not generated; cleanup needs expanded dependency guards | J2/J5 |
| `web/courier-review.js:22` | Real reviewer queue read is not fixture-scoped | J1/J6 |
| `supabase/migrations/0041_gokeya_notification_titles.sql:32–36` | Status RPC enqueues external channels as well as in-app | R1/J2/J7 |
| `supabase/migrations/20261205170133_courier_backend.sql:437–461` | Global >24h service-only cleanup; historical schedule absence | R1/R2 |

These are source observations, not newly demonstrated hosted vulnerabilities.

## Preflight and evidence protocol

P0 creates a private unique evidence directory under
`/tmp/opencode/gokeya-delivery-remaining-*` with mode 0700; credentials/session/MFA
files 0600. Record timestamp, branch, exact explicit file hashes and snapshots of
already-dirty files; HEAD is not an adequate source baseline. Recheck disk/memory.

Preparation baseline for this document-only turn:
`/tmp/opencode/gokeya-delivery-remaining-plan-20261208-6teaao0x/before.json`.
It hashes 373 protected source/instruction/earlier-document files. Final planning
integrity is a documentation check, not a delivery runtime test.

Revalidate the existing offline launcher (network syscall denial, sanitized env,
exact reads, denied credential reads/writes/child/worker access). Add only inspected
entries/imports. Separate a tightly bounded temp-writable generator test runner
if necessary; do not silently widen the original launcher. Offline fixtures may
contain fake credentials only. Never run the staging suite as an offline check.

Every command retains source hashes, stdout/stderr, UTC times and actual exit.
Retain RED/GREEN, failed runs and infrastructure diagnostics. Do not sum retries
as distinct checks. Scratch mutation must fail for the intended reason and exact
restoration/recovery must be recorded without touching repository source.

## Staging budget and prerequisites

- Primary connector only, expected project URL freshly verified and reverified
  after restarts. No project-list substitution or connector configuration edits.
- Max 3 fresh fixture sets across the approved execution: first run and at most
  two manually diagnosed fresh-set reruns. At most one start per set; no automatic
  stateful retry or legacy resume modes. Further runs require budget review.
- Per-set resource caps and 5,000 total transport requests, including reads,
  preflight and negative calls; 25-second request deadline, 60-minute journey
  wall-clock budget, finite polling. Cleanup has a separate 15-minute, 100-request
  budget so test exhaustion cannot prevent cleanup. These are safety maxima,
  not targets. Never widen them automatically to hide excessive polling.
- J7 validates the exact manifest, generated setup/detach/cleanup, hosted schema,
  Auth-factor operations and side-effect containment. No secrets in review output.
- Real external notification dispatch must be impossible for this scope. Blank
  email/phone fixture recipients are necessary, not sufficient: verify hosted
  enqueue/worker behaviour and absence of a provider attempt for missing targets.
  If that cannot be established without a global change, stop before fixtures.
- Storage versioning unknown/unsupported cleanup blocks uploads before creation.
  No new API version, privileged key, bucket setting or lifecycle workaround.

## Verification commands

Use the actual task list's reviewed entry names, never an all-tests glob.
Retained offline regressions:

```sh
python3 "$EVIDENCE/run_offline.py" probe
python3 "$EVIDENCE/run_offline.py" test tool/test_delivery_role_contract.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_courier_helpers.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_customer_delivery_code.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_merchant_delivery_selection.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_merchant_delivery_handoff.mjs
```

New policy/Auth/cleanup/runner tests execute through the revalidated launcher.
Python generator tests use `python3 -B -m unittest tool/test_delivery_journey_fixture.py`
under sanitized environment and verified network denial, with only a private
temporary output directory writable. The task must establish that isolation
before execution rather than infer it from the command.

After J7 release only:

```sh
GOKEYA_DELIVERY_FIXTURE="$FIXTURE_DIR/fixture.json" \
GOKEYA_TEST_LOG_DIR="$EVIDENCE/browser" \
flock -x /tmp/opencode/gokeya-human-test.lock \
bash tool/run_test_suite.sh test_delivery_journey_staging
```

Cleanup API command after guarded detach and its receipt:

```sh
GOKEYA_DELIVERY_FIXTURE="$FIXTURE_DIR/fixture.json" \
node tool/cleanup_delivery_journey_storage.mjs
```

SQL setup/detach/final cleanup are explicit generated artifacts applied only by
the reverified approved connector, not by guessed CLI/DSN commands. No remote SQL
test/rollback is represented as isolated local verification. Native tests remain
unavailable; no installs or builds are scheduled. No Pages configuration changes
are proposed, so Pages packaging is not a completion requirement for this harness.

## Risks and real stops

| Risk | Response |
|---|---|
| Wrong project or changed connector | Stop remote work, preserve evidence; no configuration workaround |
| Missing retention schedule | Exact remedy proposal; no install/invoke; continue independent safe local tasks |
| Staff queue returns other people's private data | Enforce reviewed fixture filter before request, no broad read fallback |
| Notifications can reach provider | Stop fixture setup; no disabling global workers or providers without approval |
| Versioned Storage or unknown deletion semantics | Stop before uploads until exact scoped cleanup is reviewed |
| Unexpected fixture/audit dependency | Stop cleanup at that boundary; record residue; never broaden deletes |
| Browser/network outage | Diagnose, preserve state, reconcile then clean; fresh set only within budget |
| Reproduced frontend bug | Small local test/fix/regression within named targets; checkpoint evidence |
| Backend/RLS/financial defect | Record blocker and exact remedy for approval; no remote iteration |
| Concurrent owner changes | Compare protected baselines; stop overlapping edits, preserve work |

## Review, rollback and final outcomes

Five-axis review includes mandatory security review of sessions, MFA, request
scope, negative-case effectiveness, notifications, Storage versions and cleanup.
Final results distinguish `local harness complete`, `functional journey`,
`hosted authorization`, `retention`, `cleanup` and `overall acceptance`.

Rollback local edits using exact reviewed hunks and pre-slice snapshots after
checking intervening changes; never reset/checkout/clean broad paths. Fixture
rollback is the same guarded cleanup, not migration rollback or record backfill.
Global-retention deletion cannot be undone and is not authorized by this plan.

Handover exact files, commands/exits, evidence links, security severity, unresolved
blockers and next decisions. Update canonical facts additively without rewriting
historical reports. No commit, push, merge, ZIP, deployment, multi-store/native
implementation, provider action or AI continuation is included.
