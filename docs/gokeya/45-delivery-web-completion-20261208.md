# Single-store web delivery — local completion, 8 December 2026

## Outcome and authority

**Locally verified single-store web module; NOT deployed and NOT fresh end-to-end
staging acceptance.** The owner approved the delivery map, first specification,
plan/tasks, then accepted Checkpoint A and authorized defined local T3–T6 with
“approved ,i approve everything folloe rhe plan”. Checkpoint B was recorded and
presented before T5 under that continuation; no independent owner review of unseen
results is claimed. Final module review remains with the owner.

Final focused evidence: **191/191 tests**, zero failures/cancellations/skips;
**12 syntax checks**, exits 0. Private-copy guard inversion failed as expected;
exact restoration recovered **43/43**. No remote, fixture, browser, SQL execution,
provider, native, deployment or packaging operation occurred in this module.

Branch `feat/gokeya-ai-phase1`; changes remain local/uncommitted/unpushed/unmerged.
Existing Auth repairs, merchant-header work and paused AI work were preserved.
This module neither resumes AI Phase 1 nor clears public-launch gates.

## Exact application/test changes

| File | Change |
|---|---|
| `merchant-dashboard/courier-selector.js` | Validate directory/tracking responses and UUID assignment confirmation; pending/active-assignment and lifecycle guards; refresh/reconcile before retry |
| `merchant-dashboard/app.js` | Delivery-order section only: literal-true mutation confirmation, shared per-order action lock, persistent recovery errors, dialog/route/actor/store lifecycle checks, selector teardown and honest regeneration wording |
| `web/customer-dashboard.js` | Per-order reveal guard; strict six-digit text preserving leading zeros; original-panel/render/actor/session/connection checks; stale success/error suppression and explicit retry |
| `web/courier-portal.js` | Milestone-specific literal-true confirmation; shared transport's other return contracts unchanged |
| `web/courier-tracking.js` | Recorded history uses valid timestamps/current recorded milestone, not inferred missing earlier steps; cancelled assignment cannot claim completion from contradictory delivered milestone |
| `tool/test_merchant_delivery_selection.mjs` | New actual-source selector suite, 24 tests |
| `tool/test_merchant_delivery_handoff.mjs` | New actual-source dialog suite, 45 tests |
| `tool/test_customer_delivery_code.mjs` | Expanded from 7 to 43 actual renderer/handler tests; hostile response rejected, escaping protection retained |
| `tool/test_delivery_role_contract.mjs` | Expanded from 30 to 43; courier portal uses actual transport with synthetic HTTP; merchant lifecycle fake updated without dropping prior assertions |
| `tool/test_courier_helpers.mjs` | Expanded from 20 to 36; actual tracking controller/API plus synthetic DOM/timers/HTTP and location callbacks |

`web/courier-api.js` and `web/courier-location.js` are unchanged. No capture defect
reproduced; consent/revocation ordering, optional foreground GPS and retry logic
were retained. No route, CSS, dependency, Auth, payment, SQL/RLS or backend change.

Documentation slice: this report, `docs/ARCHITECTURE.md`, `docs/CURRENT_STATUS.md`,
`docs/TEST_RESULTS.md`, `docs/KNOWN_ISSUES.md`. Separate progress metadata:
`CAPABILITY-MAP-delivery.md`, `SPEC-delivery-web-completion.md`,
`tasks/delivery/plan.md`, `tasks/delivery/todo.md`.

## Evidence and reproducible commands

Evidence root (private, outside repository):
`/tmp/opencode/gokeya-delivery-web-20261208-spzcs4_6/`.

Launcher: `run_offline.py`; each run JSON records the exact Node command, timestamp,
stdout/stderr, exit, launcher hash and source hashes. `final-runs.json` indexes the
final batch. T0 `baseline.json` and `before/` preserve already-dirty source, not
HEAD substitutes. `final-integrity.json` records final preservation and doc checks.

```sh
EVIDENCE=/tmp/opencode/gokeya-delivery-web-20261208-spzcs4_6
python3 "$EVIDENCE/run_offline.py" probe
python3 "$EVIDENCE/run_offline.py" test tool/test_delivery_role_contract.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_courier_helpers.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_customer_delivery_code.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_merchant_delivery_selection.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_merchant_delivery_handoff.mjs
```

All final commands above exited 0. Syntax uses
`python3 "$EVIDENCE/run_offline.py" syntax <path>` once for each of the seven spec
modules (`merchant-dashboard/app.js`, `merchant-dashboard/courier-selector.js`,
`web/courier-api.js`, `web/courier-portal.js`, `web/courier-tracking.js`,
`web/courier-location.js`, `web/customer-dashboard.js`) and the five tests above;
all 12 exited 0. No root `npm test` or broad test glob was used.

| Final suite | Pass | Log under evidence root |
|---|---:|---|
| Role contracts | 43 | `test-k87u1ks9.json` |
| Courier helpers/controller | 36 | `test-amvdy1pi.json` |
| Customer code | 43 | `test-bt4nuesy.json` |
| Merchant selection | 24 | `test-ccdm5s8v.json` |
| Merchant handoff | 45 | `test-204rprqg.json` |
| Total, one final run per suite | **191** | `final-runs.json` |

### Isolation and compatibility

Node **v22.23.5**, built-in `node:test`/assert/VM; no package installation or SDK
change. Existing RPC return declarations were inspected as source: assignment
UUID, merchant mutations and courier milestone boolean, customer reveal text
generated as six digits. Current hosted parity was not inspected.

Inherited libseccomp denial blocks sockets and network-related syscalls before
Node execution; clean environment, exact-file read allowlist, denied writes,
child/worker execution and secret-file reads. Final probe `probe-35yvzxgl.json`
passed. Migration names alone are supplied for source-contract enumeration;
SQL text is read under exact-file permissions, never executed. Node permissions
are an accidental-access seatbelt, not a malicious-code sandbox.

Node 22 permission/test docs checked 8 December 2026 during T0:
<https://nodejs.org/docs/latest-v22.x/api/permissions.html> and
<https://nodejs.org/docs/latest-v22.x/api/test.html#running-tests-from-the-command-line>.
No new platform API, dependency generation, deployment command or backend contract
was introduced by these repairs.

## Retained failures and recovery

- T0 baseline: role 30/30, helpers 20/20, customer 7/7. Three launcher permission
  failures retained; exact enumeration repair explained in `tasks/delivery/todo.md`.
- T1 RED: 4 pass/20 fail, `test-12zbjj75.json`; undefined fixture corrected and
  additional RED retained as `t1-red.tap`; subsequent GREEN 24/24.
- T2 initial RED: 6 pass/17 fail/16 cancelled, `test-ulgtbyn2.json`. Concurrency
  tests now settle all attempted actions in `finally`; cancelled tests were not
  counted as demonstrated defects. VM-realm fake normalization and later selector/
  persistent-error regressions retained. Checkpoint A final 126/126, ten syntax
  checks; detailed history in `checkpoint-a.md` and task record.
- T3 RED: **8 pass/35 fail**, `test-1el_us0n.json`; GREEN 43/43,
  `test-3j708l1y.json`.
- T4 milestone RED: **37 pass/5 fail**, `test-qgkq_7vs.json`; GREEN 42/42,
  `test-0a6rsifa.json`, then extended role coverage 43/43.
- T4 history RED: **20 pass/2 fail**, `test-ds2wh1zi.json`; GREEN 22/22,
  `test-d3mxail4.json`. Extended coverage's initial `test-6x25fx1q.json` had
  **25 pass/11 teardown hook failures**, not eleven product bugs. Cleanup restored
  globals before destroying the controller; reordered cleanup, kept assertions;
  recovery helpers 36/36, `test-ik4suw18.json`.
- T5 scratch only: invert customer pending guard in `mutation-5igl89wb/`;
  **22 pass/21 fail**, expected exit 1 (`test-am8p8pfx.json`). The inversion
  prevents initial RPCs, detected by exact-request, pending and rendering tests.
  Restore that single edit: **43/43**, exit 0 (`test-pex26ujh.json`).
  `mutation-manifest.json`, `mutation-runs.json`, `mutation-recovery.json` verify
  repository source never changed and every scratch source hash was restored.

## Five-axis and mandatory security review

| Axis | Review outcome |
|---|---|
| Correctness | Reproduced malformed confirmation, duplicate and stale-presentation paths repaired; exact original RPC parameters preserved; error/retry/terminal cases tested |
| Readability | Small existing-handler changes; no new generic abstraction; large existing customer/merchant files not broadly refactored during this narrow task |
| Architecture | Existing vanilla SPAs, shared Auth/backend and single-store bag constraints preserved; no copied server state machine or alternative OTP store |
| Security | Strict/escaped code output, captured original panel and actor/session/lifecycle checks; no private values logged; no frontend role treated as authority; no precise coordinate persistence or automatic map fetch introduced |
| Performance | No added request/polling loops or dependencies; per-order guards reduce duplicate work; existing timers/trail limits and capture throttling retained; no measured performance claim |

**Resolved local Required findings:** false confirmation, malformed customer code,
duplicate reveal, stale/private response presentation and unrecorded milestone
history. No unresolved Critical/Required finding identified in the reviewed local
diff. This is not a full-app security audit, hosted authorization audit or release
approval. Client locks are not cross-tab/server idempotency.

**High acceptance blockers (not waived):** current hosted schema/function/RLS/grant
and Storage parity, actual-login negative actor/tenant tests, delivery atomicity
and operational GPS retention scheduling. Mock refusals/source regex checks prove
neither backend enforcement nor deployed scheduling. `checkpoint-b.md` contains
the requirement/evidence matrix and explicitly hosted-only cases.

## Remaining modules and limits

1. **Retention specification/inspection next, after module review.** Existing
   service-only helper physically deletes GPS older than 24 hours by `received_at`;
   historical scheduling was absent. No fresh hosted check or scheduler installation
   occurred. Two-minute visibility expiry is not deletion. Any exact backend/
   scheduler remedy needs separate reviewed approval.
2. **Fresh customer → merchant → courier staging acceptance remains unexecuted.**
   Specify actual login forms (historical harness seeded sessions), reviewed
   run-scoped fixtures/endpoints, serialized browser execution, negative cases,
   guarded cleanup and independent baseline comparison. Freshly verify primary
   connector URL is `https://ychrpqszowkdaywtfmca.supabase.co`; stop on mismatch.
3. Synthetic prepaid orders/images/GPS do not certify checkout/provider payment,
   real-person identity, physical delivery, handset GPS or native/background work.
4. Multi-store shipment-specific completion, Flutter/APK/physical device, providers,
   operational readiness and all public-launch blockers remain outstanding.

No browser run or visual screenshot review was scheduled in this isolated module;
VM DOM/controller checks are not real rendering/SPA integration evidence. Pages
builds were not scheduled (no Pages/runtime configuration change); native builds
remain blocked by missing toolchain/runners. Earlier whole-app/wording/provider
failures remain unchanged. No new ZIP was requested or built.

## Non-destructive rollback and handover

Review explicit delivery-only diffs against `before/`; remove only these module's
reviewed hunks. Merchant app rollback must be limited to its delivery-order section,
preserving earlier header/Auth changes. Restore other changed sources from snapshots
only after comparing intervening work. Remove new selector/handoff tests only if
still exclusively this task's files; undo documentation additions by section, not
by replacing whole dirty documents. Never blanket reset/checkout/clean.

No database/fixture/deployment rollback is needed: none changed. Owner final module
review and later retention/journey specification/plan/setup-cleanup gates remain.
