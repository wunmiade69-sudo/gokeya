# Implementation plan: delivery-web-completion

## Status, authority and output location

- Date: 8 December 2026; branch: `feat/gokeya-ai-phase1`.
- Input: [approved specification](../../SPEC-delivery-web-completion.md).
- Scope index: [delivery map](../../CAPABILITY-MAP-delivery.md).
- **Plan/tasks approved** by the owner's “approved” on 8 December 2026.
  T0–T6 locally complete: **191/191** focused tests and **12** syntax checks pass.
  Checkpoint A accepted with “approved ,i approve everything folloe rhe plan”;
  T3–T6 continuation completed, with Checkpoint B evidence recorded/presented
  before T5. Final module handover awaits owner review; no later-module approval.
- The owner's “yes approved all” approves the first-module specification presented
  in the previous turn. It does not preapprove unwritten plans, later modules,
  backend changes, scheduling, deployments or financial operations.
- Task list target: [tasks/delivery/todo.md](todo.md). This location was designated
  in the approved delivery scope/spec; preserve the unrelated incomplete AI
  `tasks/plan.md` and `tasks/todo.md` without renaming or rewriting them.

## Overview and architecture decisions

Complete the existing single-store web module through actual-source regression
coverage and minimal repairs of reproduced failure paths. Retain the existing
merchant SPA/origin, customer/courier website, server-authoritative RPCs, private
Storage and single Auth identity. No new delivery state machine or library.

1. Work from external response validation inward to role UI slices. Reuse existing
   helpers where compatible; do not require frontend fields absent from the actual
   backend contract or duplicate server authorization in the browser.
2. Treat malformed reads and unconfirmed mutations as failures, not empty or
   successful states. Preserve expected legacy RPC return shapes after checking
   local source. Do not apply one generic boolean rule to RPCs returning UUIDs,
   text codes, booleans or void.
3. Prevent accidental duplicate UI operations and stale presentation without
   claiming client locks provide server idempotency. Unknown mutation results
   require reconciliation, not automatic stateful retries.
4. Preserve recipient/GPS privacy, capture teardown, consent ordering and terminal
   hiding. Do not turn optional location into a requirement for delivering goods.
5. No remote calls or staging browser runner in this module. Current server
   enforcement, actual logins, delivery atomicity and Storage privacy remain
   later acceptance tests; mock transport refusals do not prove RLS.

## Source-backed candidates, not reproduced defects

| Observation in inspected source | Proposed slice | Reproduction required |
|---|---|---|
| Selector replaces non-array tracking/directory responses with `[]` (`merchant-dashboard/courier-selector.js:20–21`). | T1 | Malformed response must show an error rather than successful empty discovery; also test lifecycle/stale responses. |
| Readiness and regeneration handlers do not inspect returned payloads; modal operations have separate button states (`merchant-dashboard/app.js:1436–1489`). | T2 | Test actual expected RPC result shapes, false/null/refusal, competing actions and detached-modal results. |
| Customer reveal has no in-flight guard and stringifies any returned value (`web/customer-dashboard.js:1633–1647`). | T3 | Concurrent reveal, missing/invalid responses and completion after page teardown must not expose false/stale success. |
| Existing courier transport, polling and location logic already has extensive guards. | T4 | Verify lifecycle/actor/error/terminal cases with actual controllers, adding only missing coverage or reproduced fixes. |

None of these observations is a freshly executed product failure or proven backend
vulnerability. Keep a working implementation unchanged when it meets the spec.

## Dependency graph and ordered slices

```text
Approved spec → plan/task approval → T0 isolation and baseline
                                      ↓
                               T1 merchant selection
                                      ↓
                               T2 merchant handoff → Checkpoint A
                                      ↓
                               T3 customer code reveal
                                      ↓
                               T4 courier/tracking → Checkpoint B
                                      ↓
                               T5 mutation and final regressions
                                      ↓
                               T6 documentation → owner module review
```

Keep execution sequential: tests share fake global transports, source files are
already dirty, and one slice's response contracts affect the next. No subagents
are proposed or authorized by this plan. Checkpoint A is accepted. The latest
continuation permits T3–T6 without renewed approval of those same local tasks;
record and present Checkpoint B evidence before T5, retaining unexecuted hosted
boundaries and all later-module approval gates.

## Isolation and baseline protocol

Planning-only admission results on 8 December:

- `unshare --user --map-root-user --net true` exited 0, but this was **not** usable
  isolation proof. `/sys/class/net` inspection failed with permission denied;
  a subsequent `socket.if_nameindex()` check still saw `dummy0`, `lo` and
  `seth_lte0` and failed the loopback-only assertion. Do not use this path.
- The previously reviewed libseccomp admission probe was re-executed without
  application imports, DNS or connections. It exited 0: socket, socketpair,
  connect, sendto, sendmsg, sendmmsg and io_uring_setup denial rules loaded;
  IPv4/IPv6/Unix socket creation each failed with EPERM as expected.
- Probe source: `probe_source` in
  `/tmp/opencode/gokeya-ai-contracts-seccomp-20261207-2f7jwdwp.json`.
  Existing launcher inspected read-only:
  `/tmp/opencode/gokeya-ai-contracts-runner-20261207.py`.
- This verifies filter admission only, **not** a delivery test or the future
  delivery launcher's exec inheritance/read allowlist. T0 must verify those.

T0 will create a private, uniquely named evidence directory under
`/tmp/opencode/gokeya-delivery-web-20261208-*`; set `EVIDENCE` to that exact path.
Copy/adapt the reviewed launcher into `$EVIDENCE/run_offline.py`, without editing
the AI launcher. No package/tool installation is needed. Launcher requirements:

- Record installed Node path/version; invoke that absolute path with sanitized
  environment, no credential variables or NODE_OPTIONS, stdin closed and extra
  inherited descriptors closed. Save stdout/stderr/exits/timestamps/source hashes.
- Apply the checked libseccomp rules before exec and fail closed on any rule/load
  error. Demonstrate a harmless Node socket-creation denial before imports, not a
  network request. Verify no child/worker execution, writes or secret-file reads
  under existing Node permissions; these permissions are an accidental-access
  seatbelt, not an arbitrary malicious-code sandbox.
- Read allowlist: exact inspected test/source module files, necessary module
  manifests and checked migration source for source-contract tests. Enumerate the
  migration filenames for `readdirSync` separately; no `.dev.vars`, environment
  credential files, whole workspace/HOME read permission or remote DSN.
- Direct `.mjs` entry execution runs built-in `node:test` in-process, with TAP and
  nonzero failures. This avoids `node --test` subprocess/discovery access under
  the restrictive filter. Do not silently widen permissions to make discovery work.
- Review imports/full test files before adding each entry; deny all unreviewed
  script paths and reject symlink targets. Probe before each execution batch.

Proposed commands after plan/task approval and T0 launcher creation:

```sh
python3 "$EVIDENCE/run_offline.py" probe
python3 "$EVIDENCE/run_offline.py" test tool/test_delivery_role_contract.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_courier_helpers.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_customer_delivery_code.mjs
```

Baseline and every red/green/final run get separate evidence; never sum repeated
runs as unique checks. Source-before snapshots must capture already-uncommitted
edits, not substitute HEAD versions. Inspect disk/memory before large artifacts;
no browser captures/downloads/build installs are needed for this module.

## Verification and slice boundaries

Detailed acceptance/commands/file budgets are in [todo.md](todo.md). Each behavioral
slice stays at roughly five source/test files or fewer; updating task progress is
metadata, not permission to broaden product edits. Additional affected files or
new backend behavior require plan review before implementation.

- T1: actual selector + existing shared helper if needed + focused selector test.
- T2: existing merchant order dialog + focused merchant handoff test.
- T3: actual customer reveal handler + existing focused code test.
- T4: courier portal/tracking/location slice + existing role/helper tests; split
  portal and tracking/location repairs if more than five files are needed.
- T5: no new product behavior; bounded mutation in a private scratch copy,
  expected focused failure, exact restoration and final recovery/regressions.
- T6: separate five-file documentation slice; no retroactive change to old evidence.

Use `node --check <explicit-changed-path>` through launcher `syntax` mode, which
only permits reviewed paths. Final syntax includes all changed/new JS files and
the seven existing delivery modules listed in the spec. If route wiring changes
become necessary, revise the plan first; `web/app.js` is not a current edit target.

Build: existing `npm run build:functions` in each web directory is a separate local
Pages packaging check, not a deployment. It is **not scheduled in this mock slice**:
no Pages Functions/runtime/build configuration changes are proposed. Report this
as not run, with prior runtime/toolchain limits retained; syntax does not prove a
Pages build. Physical/browser, SQL execution, provider and native checks remain
outside this module. Never run the staging runner or all tests by glob.

Before a version-sensitive implementation use current task-specific official docs
and record date/generation; preserve existing locks/constraints. Load the project
brand skill for UI/copy work, TDD and incremental implementation for execution,
and the five-axis review skill for completion. No vendor install examples confer
authorization to add dependencies.

## Risks and stop conditions

| Risk | Mitigation / stop condition |
|---|---|
| Invalid or changed hosted RPC shape | Verify local declared shape; fail safely; carry parity to hosted acceptance. Backend repair needs separate approval. |
| Existing working-tree edits overwritten | Pre-slice snapshots/hashes; explicit patches only; stop on unexpected concurrent edits. |
| Tight read allowlist breaks VM/source tests | Enumerate actual harmless imports/migration paths; never grant broad secret-file reads. |
| Network admission differs from real runner | Probe inheritance and execution before tests; stop if denied network cannot be established. |
| Synthetic tests mistaken for role authorization | Label mock/source evidence; preserve hosted negative actor matrix for later acceptance. |
| Busy guard hides outcome after timeout | No automatic mutation replay; expose refresh/reconciliation; verify recovery. |
| New GPS behavior leaks/strands consent | Preserve ordered revocation, optional capture and terminal hiding; failing privacy check blocks handover. |
| Required server/retention change discovered | Record blocker and separately scoped proposal; no migration or scheduler workaround. |

## Handover and rollback

Provide exact changed files, evidence root/launcher hashes, commands/exits and
retained failures, requirement coverage/hosted-only cases, five-axis/security
review and outstanding approvals. Do not call the complete delivery system ready.

Rollback only this module's reviewed hunks using saved pre-slice contents and
explicit patches; preserve the owner's original edits and new work. No blanket
checkout/reset/clean, fixture cleanup, production rollback or database operation.

## Next approval

Owner approval of this plan and its linked task list is recorded above.
Checkpoints A/B and module handover are separate evidence reviews. Later retention
and final actual-login staging modules retain their own specs/plans and exact
setup/cleanup approvals; multi-store/native/device work stays outstanding.

Current checkpoint evidence: `/tmp/opencode/gokeya-delivery-web-20261208-spzcs4_6/`.
See `checkpoint-a.md`, `checkpoint-b.md`, `final-runs.json`,
`mutation-recovery.json`, `final-integrity.json` and
[report 45](../../docs/gokeya/45-delivery-web-completion-20261208.md).
Three initial role-launcher permission failures, all RED runs and the helper
teardown hook failures are retained. No staging/backend operation, browser or
build was run. Next gate: owner module review, then separate retention spec.
