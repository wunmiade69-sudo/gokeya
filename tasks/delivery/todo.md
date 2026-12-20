# Tasks: delivery-web-completion

- Date: 8 December 2026.
- Specification: [SPEC-delivery-web-completion.md](../../SPEC-delivery-web-completion.md).
- Plan: [plan.md](plan.md).
- **T0–T6 locally complete; final module handover presented for owner review.**
- Evidence: `/tmp/opencode/gokeya-delivery-web-20261208-spzcs4_6/`.
- Task target is this file, not the preserved unrelated AI `tasks/todo.md`.

## Approval gate

- [x] Delivery capability map and synthetic staging boundary approved.
- [x] First-module specification approved with “yes approved all”.
- [x] Owner reviewed and approved this plan/task list with “approved”.
- [x] Execution skills/checklists loaded and per-slice evidence location recorded.

## T0: Establish isolated local baseline

**Description:** Preserve the dirty working tree and verify a private delivery
launcher before importing application/test code. See the plan for exact controls.

**Acceptance criteria:**
- [x] Record branch, versions, resources, explicit source snapshots/hashes and
  protected Auth/AI/merchant-header baselines; do not read credential contents.
- [x] Private launcher passes inherited socket denial, clean environment,
  secret-read/write/child/worker denial and reviewed-entry allowlist probes.
- [x] Fresh three-suite baseline has separate logs/exits; any existing failure or
  isolation failure is retained and diagnosed, not relabelled green.

**Verification:** `python3 "$EVIDENCE/run_offline.py" probe`, then `test` mode
for `tool/test_delivery_role_contract.mjs`, `tool/test_courier_helpers.mjs` and
`tool/test_customer_delivery_code.mjs`. Direct Node entry emits TAP; no browser,
SQL execution, staging HTTP or build. Reinspect each complete entry/import first.

**Dependencies:** Plan/task approval.
**Files likely touched:** No repository application files; private launcher,
snapshots, command manifest and evidence under `/tmp/opencode/` only.
**Estimated scope:** Small, preflight.

**Executed:** Baseline role 30/30, helpers 20/20, customer code 7/7. Retained three
role-suite launcher failures (`test-qjnbjfoo.json`, `test-itnbwezc.json`,
`test-4yui76ys.json`): Node refused directory enumeration even with exact/wildcard
directory permission. The launcher now supplies only the inspected migration
filename list through `readdirSync`; all actual SQL text reads remain exact-file
and SQL is never executed. No broad directory permission retained. Recovery:
`test-4oyms5kj.json`; final admission `probe-8jy5ucqo.json`. Staging entry refused
before execution (`entry-denial.json`). Baseline source snapshots in `before/`.
Official Node 22.23.5 permissions and test runner docs checked 8 December:
https://nodejs.org/docs/latest-v22.x/api/permissions.html and
https://nodejs.org/docs/latest-v22.x/api/test.html#running-tests-from-the-command-line.

## T1: Merchant selection rejects invalid results

**Description:** Exercise actual selector discovery, assignment and teardown;
repair only reproduced false-empty/false-success or stale-lifecycle behavior.

**Acceptance criteria:**
- [x] Valid empty/list/active-assignment responses render correctly; malformed
  tracking/directory data produces an error and cannot authorize a selection.
- [x] Unconfirmed/refused/busy/duplicate assignment has no success toast or auto
  replay; repeated pending clicks issue at most one mutation.
- [x] Destroyed/detached/superseded selection does not render or announce stale
  results; escaping and existing parent-order parameters are preserved.

**Verification:** Add focused actual-source cases in
`tool/test_merchant_delivery_selection.mjs`; execute via launcher `test` mode,
retain RED then GREEN, rerun role/helper suites and run launcher `syntax` mode on
each changed/new module. Mock refusals are not evidence of server enforcement.

**Dependencies:** T0.
**Files likely touched:** `merchant-dashboard/courier-selector.js`,
`tool/test_merchant_delivery_selection.mjs`, optionally `web/courier-api.js` only
if an existing compatible shared validator is the minimal solution.
**Estimated scope:** Small/medium, 2–3 files.

**Executed:** Selector RED 4 pass/20 fail (`test-12zbjj75.json`), then corrected
the undefined-response fixture (default parameter had supplied a UUID) and reran
RED in `t1-red.tap` with a separate JSON log. GREEN 24/24
(`test-gra9uwq3.json`); role 30/30 (`test-jw_00g6s.json`), helpers 20/20
(`test-syagq5wb.json`), selector/test syntax exits 0 (`syntax-qxnjcrm1.json`,
`syntax-e98kl4ul.json`). Product edits only in existing selector; no backend change.

## T2: Merchant handoff reports only confirmed outcomes

**Description:** Test existing readiness/cancellation, code confirmation and
regeneration handlers as one order-dialog lifecycle; preserve unrelated app edits.

**Acceptance criteria:**
- [x] Assert exact existing RPC parameters and documented return shapes;
  rejected/unconfirmed results do not report success, close as successful or
  manually patch payment/delivered status.
- [x] Pending confirmation/regeneration/status actions cannot race through
  accidental repeated or competing UI clicks; detached/closed results do not
  refresh another route or announce stale success.
- [x] Incorrect/expired/locked/reused-code error responses retain safe recovery;
  regeneration claims code creation only, not external notification delivery;
  ambiguous outcomes advise reconciliation rather than automatic retry.

**Verification:** Focused actual-dialog test
`tool/test_merchant_delivery_handoff.mjs` through launcher `test` mode; record
meaningful RED/GREEN, rerun role/selection suites and `syntax` for app/test.
Check local RPC declarations before changing result handling; a void return is
not an error merely because another RPC returns a boolean. No SQL authoring.

**Dependencies:** T1.
**Files likely touched:** `merchant-dashboard/app.js`,
`tool/test_merchant_delivery_handoff.mjs`; existing role test only if its fake
dialog must represent a real additional lifecycle behavior.
**Estimated scope:** Small/medium, 2–3 files.

**Executed:** T2 initial RED `test-ulgtbyn2.json`: 6 pass, 17 fail, 16 cancelled
because an unguarded competing action awaited the same deferred response. The
concurrency test now settles every attempted action in `finally` even when the
assertion fails; cancelled cases are not counted as reproduced failures. First
post-repair run `test-gn0pcxwg.json`: 38 pass/1 fail, traced to VM-realm object
prototypes in the tracking PATCH fake; normalized at that fake boundary, with no
assertion removed. Subsequent review tests reproduced stale embedded-selector
responses (`test-ht9l3mcs.json`, 39 pass/2 fail), missing persistent recovery
feedback (`test-zci_wm34.json`, 43 pass/1 fail) and uncleared retry feedback
(`test-aazz173t.json`, 44 pass/1 fail). All logs retained. Merchant selector RPC
wrapper now checks dialog/route/actor/store lifecycle; persistent error text uses
`textContent`. Only explicit `false` confirmation remains a known incorrect-code
retry; uncertain outcomes require closing, refreshing and reopening the order.

Final checkpoint batch: **126/126**, zero failed/cancelled/skipped:
role 30 (`test-a6k5ua3_.json`), helpers 20 (`test-spietc9p.json`), customer code 7
(`test-53q5dabn.json`), selection 24 (`test-t7n965b6.json`), handoff 45
(`test-_re_a41r.json`). Ten explicit syntax checks exited 0; exact commands and
evidence paths in `checkpoint-a-final-runs.json`. Network/permission probe exited
0 (`probe-o4gc1e4i.json`). Nineteen protected files and merchant app content
outside the delivery-order section are unchanged (`checkpoint-a-integrity.json`).
Counts are one final run per suite, not accumulated repeated runs.

## Checkpoint A: Merchant handoff review

- [x] T0–T2 evidence, changes and failure history presented; owner accepted.
- [x] No Auth rewrite, secret access, server mutation or financial changes.
- [x] Focused local regressions/syntax pass or blockers are explicit; server
  enforcement and actual-login browser checks remain unexecuted.
- [x] Owner accepts checkpoint before T3; stop if scope/backend repair is needed.

Owner continuation: “approved ,i approve everything folloe rhe plan” on 8 December
2026 accepts Checkpoint A and authorizes the defined local T3–T6 tasks. Checkpoint
B evidence must be recorded/presented before T5, without pretending the owner has
reviewed unseen results. No renewed approval is needed for these same local tasks;
later-module, backend, scheduler and staging-operation gates are unchanged.

Preliminary five-axis/security review is recorded in evidence `checkpoint-a.md`.
This is not final module/merge approval: T3–T6, the bounded mutation experiment,
browser/hosted authorization and all later-module gates remain unexecuted.

## T3: Customer code reveal is bounded and lifecycle-safe

**Description:** Exercise the existing order-scoped reveal handler rather than
introducing another code/session system.

**Acceptance criteria:**
- [x] One in-flight reveal per order; different order ids remain correctly scoped,
  and missing order id starts no RPC. Validate actual code response shape before
  display; invalid responses show no false-success code panel.
- [x] Teardown/navigation and late responses cannot repopulate detached or changed
  account content; refused/locked/expired outcomes remain errors, not success.
- [x] Valid owning-customer UI path remains intact, response text is escaped,
  terminal/pre-dispatch cards expose no reveal control, and no code is logged.

**Verification:** Expand `tool/test_customer_delivery_code.mjs` with realistic
pending/settled and lifecycle fakes; launcher `test` RED/GREEN, syntax for both
files, role/merchant regressions. Six-digit validation must retain escaping tests
by testing hostile input rejection rather than removing security assertions.

**Dependencies:** T2 and accepted Checkpoint A.
**Files likely touched:** `web/customer-dashboard.js`,
`tool/test_customer_delivery_code.mjs`.
**Estimated scope:** Small, 2 files.

**Executed T3:** RED `test-1el_us0n.json` (8 pass/35 fail, zero cancelled);
GREEN `test-3j708l1y.json` (43/43). Synthetic six-digit text preserves leading
zeros; hostile/invalid input is rejected rather than weakening escaping checks.
Per-order pending guard, captured original panel, render/actor/session and
connection checks suppress late success/errors. Explicit retry remains possible
after refusal. Two syntax checks and role/merchant regressions exited 0 in
`t3-regression-runs.json`. Protected admission: `t3-admission-integrity.json`.

## T4: Courier lifecycle preserves milestone and location safety

**Description:** Extend actual controller/helper coverage at existing external
boundaries; keep working foreground consent logic unless a defect reproduces.

**Acceptance criteria:**
- [x] Actual controller sends correct ordered milestone requests; terminal or
  unconfirmed/error UI states do not claim completion; backend-invalid/foreign
  actor cases are explicitly marked hosted-only where not locally provable.
- [x] GPS refusal/permission loss does not prevent non-location delivery work;
  revocation failure stays retryable, no watch starts without consent, and
  hidden/destroyed/actor-change races discard private late results.
- [x] Tracking displays only recorded milestones and eligible fresh samples;
  malformed/error/stale/revoked/terminal responses show no false live state;
  freshness limits and ±1 boundaries remain tested, with no automatic map fetch.

**Verification:** Launcher `test` for `tool/test_courier_helpers.mjs` and
`tool/test_delivery_role_contract.mjs`, plus T1–T3 regressions. Record RED/GREEN
for each repair and syntax for changed files. If no defect reproduces, retain
source unchanged and record added coverage, not a fabricated fix.

**Dependencies:** T3.
**Files likely touched:** `web/courier-portal.js`, `web/courier-tracking.js`,
`web/courier-location.js`, `tool/test_courier_helpers.mjs`,
`tool/test_delivery_role_contract.mjs`.
**Estimated scope:** Medium, at most 5 files; split into independently verified
portal and tracking/location sub-slices before editing if the footprint grows.

**Executed T4:** Actual portal + actual transport RED `test-qgkq_7vs.json`
(37 pass/5 fail), GREEN `test-0a6rsifa.json` (42/42); added optional GPS-permission
coverage gives role 43/43 (`test-gxtef4dn.json`). Milestone RPC must return literal
`true`; no global mutation contract change. Tracking history RED
`test-ds2wh1zi.json` (20 pass/2 fail), GREEN `test-d3mxail4.json` (22/22): invalid
timestamps/missing earlier records and contradictory cancelled completion no
longer claim recorded steps. Additional actual tracking controller/API and GPS
coverage: helpers 36/36 (`test-ik4suw18.json`). Initial coverage run
`test-6x25fx1q.json` had 25 pass/11 **harness teardown hook failures**: globals
were restored before controller destruction. Fixed cleanup order, no assertions
removed. No capture defect reproduced; `web/courier-location.js` unchanged.
Four changed-file syntax checks and focused regressions exited 0 in
`t4-regression-runs.json`.

## Checkpoint B: Cross-role local review

- [x] T3–T4 evidence recorded/presented; privacy/terminal failures are resolved
  locally or explicitly block module acceptance.
- [x] Requirement matrix distinguishes UI mocks, source contracts and unexecuted
  hosted authorization/atomicity cases.
- [x] No staging/browser/provider/native result has been claimed from mocks.
- [x] Continuation through T5 authorized by latest owner approval of local T3–T6.

`checkpoint-b.md` records 191 passing checks across one latest run of each focused
suite (role 43, helpers 36, customer 43, selector 24, handoff 45). This checkpoint
is presented under the owner's continuation, **not** a claim that the owner
independently reviewed unseen T3/T4 evidence. No backend, scheduler or staging
operation is authorized by it.

## T5: Mutation, recovery and final regression

**Description:** Verify test effectiveness and perform the five-axis completion
review without adding new product behavior.

**Acceptance criteria:**
- [x] Deliberately invert a relevant delivery guard in an exact private scratch
  copy; focused test fails for the expected reason; restore only the mutation,
  rerun recovery, and independently confirm original source integrity.
- [x] All five focused suites (three existing, two new) and explicit delivery
  syntax checks run under the verified launcher, with exact totals/exits and
  baseline failures retained separately.
- [x] Correctness/readability/architecture/security/performance reviewed; any
  unresolved Critical/Required finding blocks acceptance or becomes an explicit
  appropriately scoped owner decision, never an invented green result.

**Verification:** Launcher `probe`, focused `test` with separate mutation/recovery
logs, then each explicit suite and launcher `syntax` for the seven spec modules,
new tests and any additionally changed JS. Recheck protected pre-existing hashes.
No Pages/native build scheduled; report not run and evidence limitations.

**Dependencies:** T4 and accepted Checkpoint B.
**Files likely touched:** No new product changes; scratch copy/evidence only,
plus this task list's progress metadata. Findings needing fixes return to the
appropriate reviewed RED/GREEN slice, not an untracked final cleanup.
**Estimated scope:** Small, verification/review.

**Executed T5:** Scratch `mutation-5igl89wb/` only: inverted reveal pending guard,
22 pass/21 fail, expected exit 1 (`test-am8p8pfx.json`); single-edit restoration
43/43, exit 0 (`test-pex26ujh.json`). `mutation-recovery.json` verifies unchanged
repository and exact restoration of all copied sources. Final probe and five
suites **191/191** with zero failures/cancellations/skips; **12 syntax** exits 0,
all indexed in `final-runs.json`. Five-axis/mandatory security review in report 45:
no unresolved local Required/Critical finding; hosted/retention/journey gates
remain explicit blockers, not deferred release approval.

## T6: Record module evidence and remaining work

**Description:** Write a local-module handover and amend current facts without
rewriting historical results or overwriting unrelated documentation edits.

**Acceptance criteria:**
- [x] Report exact files/commands/exits, retained failures, evidence/launcher paths,
  coverage and five-axis/security findings with non-destructive rollback.
- [x] Canonical docs accurately separate locally verified behavior from hosted-only,
  retention, multi-store, actual-login, native/device and provider gates.
- [x] Module handover prepared/presented; no later module starts automatically.

**Verification:** Explicit documentation link/reference/status checks and review
of only this slice's diff/hunks; verify unrelated Auth/AI/header work remains.
No new application run is invented for this documentation task.

**Dependencies:** T5.
**Files likely touched:**
`docs/gokeya/45-delivery-web-completion-20261208.md`,
`docs/ARCHITECTURE.md`, `docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`,
`docs/KNOWN_ISSUES.md` (5-file documentation slice).
**Estimated scope:** Medium, documentation only.

**Executed T6:** [Report 45](../../docs/gokeya/45-delivery-web-completion-20261208.md)
and narrow additions to the four canonical docs preserve their pre-existing
content. Explicit metadata/status reconciliation follows separately; structural,
link, preservation and whitespace evidence in `final-integrity.json`. No new
application result is claimed for documentation checks.

## Final checkpoint and later modules

- [ ] Owner reviews local-module outcome and exact outstanding blockers.
- [x] Reconcile module status in the delivery map/spec/plan as a separate metadata
  update; never mark the whole delivery initiative complete from local evidence.
- [ ] Retention module specification/inspection next; installing a scheduler or
  changing a backend function requires its separately approved exact remedy.
- [ ] Final journey module later: actual login forms for customer/merchant/courier,
  fresh staging target verification, run-scoped fixtures, serialized browser run,
  negative cases, guarded cleanup and independent baseline comparison.
- [ ] Multi-store completion and native/physical-device acceptance remain outstanding;
  no deployment, provider activation, messages or live financial operations.
