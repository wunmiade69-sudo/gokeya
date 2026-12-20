# Implementation plan: GOKEYA ai-contracts

- **Date:** 7 December 2026
- **Branch:** `feat/gokeya-ai-phase1`
- **Status:** T0–T5 local/mock handover review accepted under the latest continuation; mutation caught and 82/82 recovery tests pass. Type/Edge acceptance remains blocked. This contract plan is preserved; the next ai-controls specification is an unapproved draft, with no controls plan/tasks or implementation.
- **Approved input:** [`SPEC-ai-contracts.md`](../SPEC-ai-contracts.md).
- **Task list target:** [`tasks/todo.md`](todo.md).
- **Initiative:** AI Revenue Engine, first module of Phase 1 only.

## Approval and current evidence

The owner's “yeah” approved the first-module specification in the conversation.
The subsequent answers selected **staging and Pages preview**, not production,
and identified the earlier fix as **Supabase MCP sign-in**. The later instruction
**“continue the remaining phases”** was accepted as approval to proceed with this
saved plan/tasks and its exact four-file **local/mock-only** source scope. That
narrow interpretation and the stop at Checkpoint A were stated before source
writes. It is not approval of unspecified remaining modules, later phases, real
inference, remote activation or a release. Approval metadata in the specification
and capability index is now reconciled without changing approved requirements.

The previous **“continue make sure you finish all the phases and test it make the
ai agents and implement rhem all”** was accepted as permission to move beyond
Checkpoint A into T3–T4. The local/mock-only interpretation and the remaining
specification/security/release gates were stated before the T3 source writes.
All seven agents remain the eventual objective, not implemented capabilities.
Checkpoint B required owner review before T5; that continuation did not
approve unspecified later modules, live calls, messages, spending or deployment.

The owner's subsequent **“approved continue”** approves Checkpoint B and T5's
local/mock mutation, recovery and final module review. This approval was recorded
before mutation execution. It does not approve a merge, toolchain installation,
later-module implementation, provider call, remote operation or deployment.

The latest **“It is good continue with it”** accepts the documented local-only
T5 handover review and permits drafting [SPEC-ai-controls.md](../SPEC-ai-controls.md).
It does not waive typed/Edge acceptance or approve the new draft, planning,
implementation or release. This saved contract plan/tasks remains intact; only
current approval/progress metadata is reconciled in this continuation.

On 7 December 2026 a fresh primary `supabase.get_project_url()` returned
`https://ychrpqszowkdaywtfmca.supabase.co`. This verifies that the authenticated
connector worked against the approved project at that check. It is not proof that
future OAuth refreshes will work indefinitely, or that database permissions,
schema, application Auth, RLS, providers or deployment are ready. No SQL, remote
configuration or application data was inspected or changed for that check.

The owner requested exactly one subagent. That subagent completed its read-only
Phase 2–3/release audit without edits, tests/builds, remote calls or deployment.
No additional subagent was launched. Its findings do not authorize deployment.

Before these planning files were created, neither `tasks/plan.md` nor
`tasks/todo.md` existed. The current branch contains pre-existing uncommitted
skill/instruction work and the two specification documents. Preserve all of it.
The before-write manifest covers 689 existing files and is stored at
`/tmp/opencode/gokeya-ai-contracts-plan-20261207-2kxe9dt6-before.json`.

## Overview and boundary

Implement provider-independent TypeScript types, strict pure validators and
synthetic behavioral tests for version 1 contracts. This is an unintegrated
foundation, not an AI endpoint or active agent. No client, runtime, repository
implementation or transport is added. All seven agents remain disabled and no
code-owned executable agent binding is created.

The eventual staging/preview request is a separate release objective. This
module introduces nothing deployable by itself. Do not deploy a documentation
or type-only change and present that as completion of Phases 1–3. Phase 2–3
scope, remaining module specifications and the actual release change list must
be reconciled and reviewed separately; the completed audit found those gates
incomplete, not implicitly approved by this module's continuation.

## Exact approved implementation file scope

The local/mock implementation creates exactly these four files:

| Path | Responsibility |
|---|---|
| `supabase/functions/_shared/ai/contracts.ts` | Types, explicit versioned DTOs, bounds, disabled agent definitions and repository interface semantics. |
| `supabase/functions/_shared/ai/validation.ts` | Pure strict validation of untrusted values and candidate references; no I/O or activation. |
| `tool/test_ai_contracts.mjs` | Focused behavioral tests against actual exports; isolated import harness and mutation-test support. |
| `tool/fixtures/ai-contracts.json` | Synthetic valid and invalid JSON cases with no real identities or credentials. |

The two current planning documents may subsequently record approval, checked
tasks and evidence paths. Test logs and temporary mutation copies belong under
`/tmp/opencode/`, not application directories. Any additional source, canonical
status/test-document edit or test helper must first be added to the reviewed
scope; do not silently widen this list. Administrative reconciliation in
`SPEC-ai-contracts.md` and `CAPABILITY-MAP.md` corrects only approval/progress
metadata promised in the conversation; their approved requirements, module IDs,
dependencies and local/mock restrictions are unchanged. This is not additional
application implementation scope.

**Migrations:** None. No tables, SQL tests, seeds, policies, grants, triggers,
remote functions, Auth settings or retention jobs are created or changed.

**Unchanged:** manifests/locks, existing product source and tests, payment and
commission/refund/settlement logic, cart/store behavior, authentication identity,
session keys, application identifiers, configuration and the completed skills.
No dependencies, services, SDKs or runners will be installed or upgraded.

## Architecture and decisions

1. Keep pure contracts under the existing Edge Functions shared-source tree;
   there is no new service, public handler or Supabase SDK dependency.
2. Use strict discriminated unions with exact nested field allowlists. Reject
   wrong versions, coercions, malformed IDs/timestamps, duplicate references,
   non-finite/unsafe numbers and excess UTF-8 bytes. Return bounded safe errors
   using known paths, never attacker-supplied keys or raw input.
3. Separate client requests, server-derived authority, public evidence,
   model-facing context, provider choices and hydrated public display facts.
   A successfully validated object does not authenticate or authorize anyone.
4. Keep model output to candidate references and finite reason/clarification
   codes. No provider-supplied commercial facts, URLs, executable tools or prose
   is trusted. Candidate membership is checked against an injected authorized
   set; current evidence and semantic reason checks remain later Sales work.
5. Preserve the approved fixture bounds: 24 candidates, four recommendations,
   one mock attempt, five catalogue reads, 512 simulated output tokens and a
   15,000 ms deadline, plus all byte limits in specification section 7. Constants
   and shape tests do not prove runtime enforcement of attempts/reads/deadlines.
6. Express policy/reservation/replay/audit/approval/job interfaces without an
   implementation. Typed receipts distinguish conflict, unknown, unavailable,
   synthetic and observed states; no fake atomicity or revenue claim follows.
7. Mirror existing TypeScript and `node:assert/strict` patterns. Load the real
   source via the already-used type-stripping approach, adapting import
   resolution only. Do not copy the neighboring harness's `new Function`
   execution pattern or rewrite the implementation to make tests pass.

## Dependency-ordered task index

Detailed acceptance criteria and commands are in [`todo.md`](todo.md). Checks
through T5 and both checkpoint approvals are recorded below. Local-only owner
handover review is accepted; type/Edge acceptance remains blocked. A controls
specification is now drafted, but no later-module implementation has started.

1. **T0 — Establish isolated execution and preserve baseline.** No source changes.
2. **T1 — Validate a bounded Sales request.** Depends on T0.
3. **T2 — Validate catalogue and mock-provider boundaries.** Depends on T1.
4. **Checkpoint A — Review request/provider boundary evidence.** After T2.
5. **T3 — Validate safe public result variants.** Depends on T2 and Checkpoint A.
6. **T4 — Define repository and evidence contracts.** Depends on T3.
7. **Checkpoint B — Review public/evidence contract separation.** After T4.
8. **T5 — Prove test effectiveness and finish review.** Depends on T4 and Checkpoint B.

Each behavioral slice adds a meaningful failing test before its minimal source
change, records GREEN and refactor/regression outcomes, and stays within the
four-file scope. Only one writer edits these shared files. The existing audit
subagent cannot implement or run tests.

## Verification and evidence policy

### Before running implementation code

- Re-read Git status, approved scope, exact target files and applicable
  instructions. Stop rather than overwrite unexpected work.
- Run from a credential-free environment with network denied at the process
  boundary. Probe an existing isolation facility without contacting any host;
  binary presence alone is not proof it works. Planning found `unshare` and
  `bwrap`; implementation probes did not establish usable namespace isolation.
  The verified alternative uses the existing `libseccomp` library, not a newly
  installed dependency. Details and negative probes are retained below.
- Add throwing network/secret/write guards before importing implementation,
  not after. Read/import only the scoped source and synthetic fixtures; deny
  source subprocesses and filesystem mutation. The test harness may read source
  and fixtures, and outer tooling may write scoped evidence files.
- If no existing process-level isolation works, report the exact blocker and
  stop before implementation execution. Do not contact staging, silently run
  with a fetch-only stub, install a sandbox or claim full egress denial.
- Check the current official Node documentation for the installed version
  before selecting version-sensitive type-stripping/sandbox flags; record the
  date and compatibility. No platform-specific implementation is approved here.

### Focused commands after files exist

Execute module code only through the verified launcher. The planned `node --test`
discovery command failed under exact-file permissions because discovery needed
additional directory access. Rather than widen reads, the launcher directly
executes the `.mjs` entry using `node:test`, which emits TAP and nonzero failures.

```sh
python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py test
python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py syntax
git diff --check
```

Record command, exit status, timestamp, source hashes, RED/GREEN relationship,
mutation outcome, guards/isolation details and limits in scoped evidence files.
Use a temporary copy for a deliberate validator mutation, retain the normal
import path adaptation only, and prove the focused assertion detects it. Do not
modify or reset unrelated files. Re-run the unmodified suite afterwards.

### Acceptance limits

`node`, `python3`, `unshare` and `bwrap` were found during planning. `deno`,
`tsc`, `flutter` and `dart` were not on PATH. No new version or isolation test
was run by that presence check. Type stripping is not TypeScript checking,
Edge runtime acceptance or client compatibility. Missing checks remain blocked;
do not install a compiler or relabel a syntax check as a type check.

No browser runner, SQL fixture reset, application build, provider request,
staging suite or deployment command belongs to this module. Static tests cannot
prove authorization, RLS, concurrent reservations, provider quality, native
execution or revenue. Historical Stage 0 failures remain historical failures.

## Risks and review findings

| Priority / risk | Consequence | Mitigation or acceptance boundary |
|---|---|---|
| Resolved for controlled local tests: isolation admission | Imports could escape local/mock scope | Existing libseccomp denies socket/connect/send/io_uring; clean environment, closed extra FDs and exact-file Node permissions demonstrated before imports. Node permissions are an accidental-access seatbelt, not a malicious-code sandbox. |
| Required: incomplete later-phase scope | False completion or deployment of unfinished work | Reconcile the existing audit and review each phase/release scope separately. |
| Required: contract shape mistaken for authority | Tenant/role/consent bypass | Keep verified context internal; describe future enforcement rather than certify it. |
| Required: type/runtime toolchain absent | Structural/API incompatibility may remain | Report blocked type/Edge/native checks; do not claim release readiness. |
| Required: attacker keys or provider facts leak | Private data exposure or false commercial claims | Strict nested fields, bounded known-path errors, injected candidate set and no raw upstream prose. |
| FYI: UTF-8 and serialized limits interact | Small character counts may exceed payload budget | Exact/one-over Unicode and full-envelope tests; never infer tokens from bytes. |
| FYI: unrelated work remains uncommitted | Accidental staging or destructive rollback | Hash manifest, explicit reviewed paths, no blanket add/reset/clean. |

These are risks and evidence gaps, not demonstrated hosted exploits. No
Critical runtime finding can be ruled out from these pure-contract tests.
The final module review covers correctness, readability, architecture, security
and performance. Required unresolved findings block the affected acceptance.

## Completion and rollback

Module completion requires the approved plan/tasks, observed RED/GREEN tests,
test-effectiveness evidence, four-file scope check and five-axis review. Update
task status only from actual outcomes. Keep runtime/database/native/provider
limits visible in the handover; a contract-only pass cannot complete Phase 1.

Before implementation, rollback is documentation-only: after checking for later
edits, remove only these newly created planning files if the owner requests it.
After implementation, revert only the reviewed module changes while preserving
later/user edits; no broad Git reset or clean. No database rollback is needed
because this module permits no database changes. No commit, push, merge or
deployment is performed by planning.

## Recorded implementation evidence — 7 December 2026

All evidence files below are under `/tmp/opencode/`. Each launcher report records
the timestamp, exact Node command, exit status, source hashes and stderr.

| Check | Actual result | Evidence basename |
|---|---|---|
| Pre-implementation baseline | 691 existing file hashes, branch and tool probes recorded | `gokeya-ai-contracts-preflight-20261207-jbpf7z1h.json` |
| Node/isolation admission | PASS, exit 0; socket creation `EPERM`, external-file reads/writes and child processes denied; workers disallowed; environment only PATH/LANG/HOME | `gokeya-ai-contracts-probe-20261207-r6cw6di4.json` |
| Request RED | Exit 1; valid-request assertion fails against stub, 3 pass / 1 fail | `gokeya-ai-contracts-test-20261207-y11wp57r.json` |
| Request GREEN | Exit 0; 25/25 pass | `gokeya-ai-contracts-test-20261207-o7fh5u65.json` |
| Provider RED | Exit 1; four candidate/context/provider-variant assertions fail against stubs, 27 pass / 4 fail | `gokeya-ai-contracts-test-20261207-uukvq_m4.json` |
| Initial provider GREEN | Exit 0; 31/31 pass | `gokeya-ai-contracts-test-20261207-13g0812j.json` |
| Resumption integrity | All four implementation hashes match the earlier 31-test GREEN; no unchanged-suite rerun | `gokeya-ai-contracts-resume-20261207-p9_bhni6.json` |
| Added count/field/choice regression coverage | Exit 0; 40/40 pass; no validator changes needed | `gokeya-ai-contracts-test-20261207-qd6tbwo7.json` |
| Added complete-envelope/output regression coverage | Exit 0; 46/46 pass; no validator changes needed | `gokeya-ai-contracts-test-20261207-6p6yifap.json` |
| Added accessor/coercion/detachment regression coverage | Exit 0; 52/52 pass, zero skipped/cancelled | `gokeya-ai-contracts-test-20261207-h_xio44p.json` |
| Focused test-entry syntax | Exit 0; `node --check` inside the same isolation | `gokeya-ai-contracts-syntax-20261207-eqs9a3xp.json` |
| Checkpoint scope/whitespace/links | Exit 0; Git diff and explicit untracked-file whitespace checks clean; 21 document links resolve; latest test hashes match | `gokeya-ai-contracts-checkpoint-a-integrity-20261207-_eesq26t.json` |

That integrity snapshot precedes this result's administrative entry: 687 of the
691 pre-implementation files were byte-identical; the other four are the two
plan/task records and two approval-metadata corrections. Exactly the four
approved implementation files were added. Since resumption, only the test file
and those four documents changed; contracts, validators and fixture remained
byte-identical to their earlier GREEN. No pre-existing file was deleted. A
final integrity snapshot after recording the results uses the same evidence
prefix and is reported in the handover. No unchanged passing suite is rerun.

The later 21 tests are additional regression coverage of existing implementation,
not newly observed RED/GREEN cycles or mutation evidence. In particular, the
oversized Unicode context assertion passed when introduced; no separate original
RED for that assertion was observed. The 16,384-byte complete Unicode context
passes and 16,385-byte context fails; escaping overhead and 8,192/8,193-byte raw
provider bodies are covered. T5's deliberate temporary mutation remains gated
and unperformed. These results do not complete the whole module.

The launcher is `/tmp/opencode/gokeya-ai-contracts-runner-20261207.py`. Its
kernel filter is inherited across exec; the test entry loads actual stripped TS
exports with an import allowlist and throwing fetch/WebSocket guards. No runtime
or application transport is constructed. Type stripping is experimental and is
**not** a TypeScript check. The launcher is an external reproducibility artifact,
not a newly installed runner/package or repository helper.

Rejected isolation evidence is retained: `unshare` returned success but the
observed namespace/interfaces were unchanged (`gokeya-ai-contracts-netns-20261207-jj3288f8.json`);
the earlier route read was denied (`gokeya-ai-contracts-netns-20261207-6zgpp52d.json`);
`bwrap` failed to bind `/usr` (`gokeya-ai-contracts-isolation-20261207-6px8wbns.json`).
The initial discovery-command failure is
`gokeya-ai-contracts-test-20261207-jryemvs5.json`, not a behavioral RED. No failed
probe was reclassified as a pass.

Official documentation checked on 7 December 2026 against Node v22.23.5:
`https://nodejs.org/docs/latest-v22.x/api/module.md`,
`https://nodejs.org/docs/latest-v22.x/api/permissions.md`, and libseccomp's
`https://raw.githubusercontent.com/seccomp/libseccomp/main/doc/man/man3/seccomp_load.3`.
No dependency, compiler, runtime, service or skill was installed.

## Recorded Checkpoint A review — historical partial-module evidence

| Axis | Finding and evidence | Outcome |
|---|---|---|
| Correctness | Request, candidate, context and provider unions covered by 52 passing actual-export tests; exact/over UTF-8 limits, null attributes, duplicates and malformed evidence included | Boundary checks verified; public results and repository contracts are still absent |
| Readability | Small pure validators, exact field lists and finite codes; test helpers only build synthetic candidates/envelopes | No required rewrite identified; no unrelated cleanup |
| Architecture | Only contracts and validators plus synthetic tests/fixture; zero endpoint, client, provider adapter, executable registry or new dependency | Matches T0–T2 scope; all seven agents disabled/unimplemented |
| Security | Nested getters/coercion/toJSON hooks are not invoked in tested cases; extra private fields and caller authority fail; errors expose known bounded paths | No new blocking T0–T2 defect identified in this scoped review; not a full security audit |
| Performance | Candidate/choice counts and field/envelope sizes bound accepted data; no retrieval, network or recursive workflow exists | No measured latency/throughput claim; ingress must still bound raw input before parsing |

**Required at Checkpoint A:** TypeScript/Edge compatibility is unverified; T3–T4 are
unimplemented; mutation effectiveness and final five-axis module review await
T5/Checkpoint B. Verified principal, tenant/consent, fresh commercial hydration,
semantic reason checks, XSS-safe rendering, concurrency/budget/kill/replay and
retention belong to later owners and are not certified here. Live auth/RLS,
provider, browser and native acceptance were not run. JavaScript Proxy traps or
globally modified built-ins are not a safe arbitrary-code sandbox boundary;
production ingress must supply bounded parsed JSON, not hostile live objects.

The completed audit identifies Phase 2 as merchant analytics/growth/inventory
advisory and Phase 3 as support/consent-dependent retention. Source proposal:
`/tmp/opencode/gokeya-ai-stage0-20261207/02-proposed-ai-architecture.md`, lines 76–84.
Eight other Phase 1 module specs and complete Phase 2–3 acceptance criteria are
still missing. Tenant-safe analytics, notification tenant selection, consent/
suppression, migration reconciliation, isolated SQL/RLS, hosted verification and
Pages runtime/upload blockers remain release gates. Source concerns are not
demonstrated current hosted exploits. Historical Stage 0 remains 12 passing /
1 failing suites and 178/179 TAP assertions; these 52 tests do not replace it.

## Decisions awaiting review

1. Review the [ai-controls draft](../SPEC-ai-controls.md), including its synthetic
   boundary, fixture limits, protected bindings and proposed source footprint.
   T5's local-only handover review is accepted; blocked type/Edge acceptance is
   not waived. Checkpoints A/B and initial contract approvals are not requested again.
2. Reconcile the completed audit into explicit Phase 2–3 scope/specifications;
   do not infer that the first-module approval covers those capabilities.
3. Review the actual staged release changes, security/test evidence, migration
   list if any, target accounts/projects and rollback before deployment. The
   destination choice is recorded; no deployable release has yet been reviewed.

**Current stop: ai-controls specification review.** Preserve this contract plan;
no controls plan/tasks or source may be written before its separate gates. No commit, push,
merge, database operation, inference, messaging, financial action or deployment
has occurred; the work remains local and uncommitted on `feat/gokeya-ai-phase1`.

## T3–T4 continuation evidence — 7 December 2026

The before-T3 manifest is
`/tmp/opencode/gokeya-ai-contracts-t3-preflight-20261207-258mupwm.json`; the four
Checkpoint A implementation hashes matched before writing. The following actual
results supersede only the earlier *current-progress* statements, not historical
test results. Evidence basenames below are under `/tmp/opencode/`.

| Slice | Observed RED → GREEN or regression result | Evidence basenames |
|---|---|---|
| T3 public unions, money and evidence | Exit 1, 52 pass / 4 fail → exit 0, 56/56 pass | `gokeya-ai-contracts-test-20261207-m8rpp_9l.json` → `gokeya-ai-contracts-test-20261207-g3sc5sjf.json` |
| T3 raw public response parser | Exit 1, 60 pass / 1 fail → exit 0, 61/61 pass | `gokeya-ai-contracts-test-20261207-tcrtgxkk.json` → `gokeya-ai-contracts-test-20261207-iap126b8.json` |
| T4 usage/provenance/cost | Exit 1, 61 pass / 4 fail → exit 0, 65/65 pass | `gokeya-ai-contracts-test-20261207-0jelt5nq.json` → `gokeya-ai-contracts-test-20261207-nxbkfopx.json` |
| T4 replay/audit | Exit 1, 65 pass / 3 fail → exit 0, 68/68 pass | `gokeya-ai-contracts-test-20261207-mme5tua8.json` → `gokeya-ai-contracts-test-20261207-lbofizf4.json` |
| T4 no-op approval/synthetic job | Exit 1, 68 pass / 3 fail → exit 0, 71/71 pass | `gokeya-ai-contracts-test-20261207-21g43mu9.json` → `gokeya-ai-contracts-test-20261207-npqyy_pd.json` |
| T4 catalogue logical reads | Exit 1, 71 pass / 3 fail → exit 0, 74/74 pass | `gokeya-ai-contracts-test-20261207-grkuen9n.json` → `gokeya-ai-contracts-test-20261207-dal12rjn.json` |
| Previously unrun adversarial coverage and interface import regression | Exit 0, 78/78 pass; no new validator changes | `gokeya-ai-contracts-test-20261207-f297almw.json` |
| Additional lifecycle, availability and detachment coverage; narrowed mock usage type | Exit 0, 82/82 pass, zero skipped/cancelled | `gokeya-ai-contracts-test-20261207-yzqea7gr.json` |
| Focused test-entry syntax | Exit 0 in the same isolation; no TypeScript checking | `gokeya-ai-contracts-syntax-20261207-vzj6o47b.json` |

The final eight tests are added regression coverage, not newly observed REDs or
T5 mutation evidence. No runtime validator change was needed after the 74-test
GREEN. The mock-port correction is a declaration-only narrowing: a returned
mock event can contain synthetic known/unknown usage, not observed costs or a
reservation/release receipt. Types are stripped for these tests; neither this
narrowing nor any repository interface has compiler-acceptance evidence.

## Recorded Checkpoint B review — historical, not release acceptance

| Axis | Inspected evidence and outcome |
|---|---|
| Correctness | Public recommendations/clarification/fallback/error, exact dictionaries, NGN money, display evidence, usage/provenance, scoped replay, audit, no-op approvals/jobs and read DTOs pass the actual-export suite. Unknown usage is not zero; observed overrun schema preserves 513 tokens instead of clipping it to the 512-token synthetic ceiling. Types and semantic enforcement are not established by these tests. |
| Readability | Exact per-variant fields and finite states remain explicit in the two scoped source files. Related test sections use synthetic builders. No generic framework, cleanup of existing code or extra helper source was introduced. |
| Architecture | Internal verified context is separate from public/provider DTOs. Repository declarations require all-scope atomic reservation, CAS settlement, scoped replay, append-only audit, independent no-op review and token/deadline-bound synthetic leases. No repository, transport, endpoint, executable agent or client binding exists. |
| Security | Tested forged authority/private fields, getter/coercion hooks, source/cost misrepresentation, binding mismatch, self-review and invalid lease/evidence shapes fail safely. Conflict receipts echo only the injected attempted binding, not an existing request's result/fingerprint. Fresh authorization, binding construction, consent, freshness, CAS/lease enforcement and XSS-safe rendering remain later owners' responsibilities. |
| Performance | Accepted data has finite candidate/product/reason counts and UTF-8/serialized limits; the raw public parser covers exactly 32,768 bytes and one over. No retrieval, database or provider work exists. Future ingress must bound raw JSON before reflection/decoding; these are not load, latency or concurrency tests. |

### Findings and remaining acceptance blocks

- **Resolved in declaration; compiler check blocked:** `MockProviderPortV1`
  previously allowed generic usage evidence, so an adapter could type a mock
  response as observed or as a repository lifecycle receipt. Narrowed to
  `MockProviderUsageV1`. This has no running adapter and establishes no provider
  event. The 82-test regression passes; type compatibility remains unverified.
- **Required before module completion:** Owner-reviewed Checkpoint B, followed
  by T5's isolated deliberate mutation, unmodified recovery run and final review.
  No mutation was run prematurely under the review skill.
- **Required before typed/runtime acceptance:** `tsc`, `deno`, `flutter` and
  `dart` remain absent from PATH in the continuation check. No compiler/runtime
  was installed. Syntax and stripping do not satisfy these checks.
- **Required before any runtime or release:** Server-authenticated current
  authority/tenant/consent, protected request fingerprinting, policy freshness,
  atomic budget reservation and settlement, replay/approval/lease enforcement,
  current product hydration, rendering and retention remain unimplemented.
  Preconditions and impact: treating these shapes as authority could permit
  cross-scope disclosure, stale actions or false cost/commercial claims. The
  mitigation is later-module implementation plus negative/concurrency/hosted
  tests, not enabling these declarations.
- **FYI:** Synthetic data exercises observed-state schemas without proving any
  observed provider usage or spend. Names/question text remain untrusted data,
  not HTML-safe content or instructions. JavaScript Proxy/global built-in
  tampering is outside the bounded parsed-JSON trust boundary.

No Critical executable-runtime defect was demonstrated in this local contract
review; it cannot rule out future hosted defects. Historical Stage 0 remains
12 passing / 1 failing suites and 178/179 TAP assertions, not an 82-test app pass.
The existing single subagent audit is unchanged; no further subagent was used.

The continuation changes exactly the same four implementation files plus
approval/progress records in `tasks/plan.md`, `tasks/todo.md`,
`SPEC-ai-contracts.md` and `CAPABILITY-MAP.md`. Final scope/link/whitespace
verification is recorded separately under
`/tmp/opencode/gokeya-ai-contracts-checkpoint-b-final-20261207.json` after these
records are saved. Its report must show matching latest test hashes and no
unexpected changes before handover.

**Rollback scope:** There is no database or deployed state to roll back. Preserve
the current files and unrelated work. On a separately requested rollback,
review the four newly added implementation files and the four progress-record
diffs against the dated manifests; remove/revert only reviewed task-owned
changes while preserving any later edits. A hash manifest detects drift but is
not a content backup; do not run a blanket reset/clean or overwrite another
contributor's changes. No commit, push, merge or deployment is implied.

## T5 final local-contract review — 7 December 2026

**Approval:** Owner's “approved continue” accepted Checkpoint B before T5.
The resumption manifest
`/tmp/opencode/gokeya-ai-contracts-t5-preflight-20261207-pcfgyzq2.json` showed
zero changes/additions since the final Checkpoint B snapshot. No second subagent,
dependency, new repository helper or broader test runner was introduced.

### Mutation and recovery evidence

Four hash-matching scoped files were copied to
`/tmp/opencode/gokeya-ai-contracts-t5-mutation-20261207-55_lgv3u/`. Only the
temporary `validation.ts` was changed: remove
`scope.principal_id !== expectedScope.principal_id ||` from
`validateReplayReceipt` (normal source line 401), leaving the environment,
agent, replay key and request-fingerprint checks intact. Repository source was
never mutated. The existing launcher was reused in memory with only its `ROOT`
constant redirected to the temporary tree; its seccomp filter, clean environment
and four exact-file Node read permissions were unchanged.

| Check | Actual result | Evidence under `/tmp/opencode/` |
|---|---|---|
| Mutated-copy contract suite | Expected exit 1: 81 pass / 1 fail; only test 67, `replay validation binds all scope components and immutable request fingerprint`, failed | `gokeya-ai-contracts-test-20261207-kxb99tw_.json` |
| Mutation admission and source integrity | Intended failure confirmed; only temporary validator hash differed; all original implementation hashes unchanged | `gokeya-ai-contracts-t5-mutation-20261207-55_lgv3u/mutation-result.json` |
| Exact temporary restoration | Restored copy matches all four original hashes; repository source still unchanged | `gokeya-ai-contracts-t5-mutation-20261207-55_lgv3u/recovery-result.json` |
| Normal-source recovery suite | Exit 0: 82/82 pass, zero failed/skipped/cancelled | `gokeya-ai-contracts-test-20261207-n10fdabi.json` |
| Normal-source test-entry syntax | Exit 0; not TypeScript checking | `gokeya-ai-contracts-syntax-20261207-wn94j4i0.json` |

Commands: the mutation used `python3 -c <existing launcher with temporary ROOT>
test`; recovery used
`python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py test`, then
`python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py syntax`.
Launcher reports retain the exact Node arguments and source hashes. No test was
changed to force a failure or hide it. This demonstrates detection of one
cross-principal replay regression, not a project-wide mutation score or proof
of database tenant enforcement. The expected mutant failure is not a new
normal-source failure; historical Stage 0's separate failure remains unresolved.

### Five-axis verdict and security checklist

| Axis / boundary | Outcome and evidence |
|---|---|
| Correctness | PASS for tested pure behavior: request/provider/public/tool/evidence variants and bounds; normal recovery 82/82. The principal-binding negative assertion catches the deliberately weakened validator. Compiler and semantic authority checks remain BLOCKED/unimplemented, not passes. |
| Readability | REVIEWED: finite per-variant field sets, explicit pure decoders and grouped synthetic tests; no temporary mutation, dead stub or unrelated refactor remains in source. No test correction was needed. |
| Architecture | PASS for approved scope: four implementation additions only; no I/O adapter, database, public endpoint, executable registry or client integration. Internal context and mock-only provider declarations remain separated from wire inputs. |
| Security: schema and data minimization | PASS for exercised cases: private/authority extras, unknown fields, hostile getters/coercions, invalid price/currency, replay binding changes, self-review and lease/evidence shapes fail. Errors use finite known paths and no raw input. This is not an audit of arbitrary executable objects or a guarantee that catalogue text is HTML-safe. |
| Security: identity, tenant, AAL2, consent and freshness | NOT IMPLEMENTED HERE. Session/account verification, current merchant ownership/staff capabilities, consent withdrawal, current hydration and replay authorization must be implemented and adversarially tested by later modules. A validated receipt confers no authority. |
| Security: atomic quotas, kill state, replay/approvals/jobs and retention | DECLARATIONS ONLY. CAS, all-scope budget reservation, unknown-usage settlement, approval/lease expiry and retention execution have no persistence/runtime enforcement or concurrency evidence. Required before those capabilities can execute. |
| Security: effects, credentials and network | PASS within controlled local execution: existing inherited socket denial, sanitized environment, exact-file read permissions and import/transport guards retained. No source writes, secret reads, remote calls, spending, messages, financial effects or agent activation were introduced. This is not a malicious-code sandbox claim. |
| Security: SQL/RLS/grants/Storage and hosted/browser/native acceptance | NOT RUN / OUTSIDE THIS MODULE. No SQL or remote project operation occurred. No fresh hosted-security, provider, browser or native acceptance is claimed. |
| Performance | REVIEWED: accepted input/output arrays and strings are bounded; no retrieval, query, dispatch or recursive loop is introduced. Raw ingress must enforce byte limits before parsed-object reflection. No application latency, throughput, query plan, concurrent budget or revenue measurement was performed. |

**Required and unresolved:** TypeScript/Edge compilation remains unverified
because no approved usable compiler/runtime is installed. The declaration-only
mock-usage narrowing is also not compiler-validated. This blocks typed/Edge
acceptance and any merge/release claim based on it; the local behavioral result
does not waive the block. No additional Critical or Required defect was found
in this scoped final source review. That is not a blanket security certification.

**FYI:** All seven agents are still disabled/unimplemented. Later-module
authorization, persistence, orchestration and actual Sales behavior are absent.
There are no new operational tables/logs whose retention was executed; privacy
and retention implementations remain later-module requirements. No extra
subagent, commit, push, merge, remote operation or deployment occurred.

### Final scope and handover

The final integrity verifier's first attempt exited 1 because an auxiliary
file-wide uniqueness check found the principal guard in two legitimate
validators (lines 401 and 484), not because the replay guard was missing.
Read-back confirmed the unchanged `validateReplayReceipt` guard; the verifier
was narrowed to that function. No application source or test was changed.
The final report retains this verification-attempt limitation and corrected result.

This T5 continuation changes only the four administrative records:
`tasks/plan.md`, `tasks/todo.md`, `SPEC-ai-contracts.md`, `CAPABILITY-MAP.md`.
The four implementation files are byte-identical to Checkpoint B. The final
post-write scope, link, whitespace, mutation/recovery and source-hash report is
`/tmp/opencode/gokeya-ai-contracts-t5-final-20261207.json`; it must pass before
handover. Checkpoint B's report remains an unchanged historical snapshot.

**Historical T5 verdict (current progression is recorded below):** T0–T5 local behavioral implementation/verification work is delivered
for owner review, with type/Edge acceptance explicitly blocked. This is not
merge approval, a deployable AI release, an implemented agent or completion of
Phases 1–3. The next dependency is `ai-controls`; its specification has not been
written or approved. Do not replace the current plan or start its implementation
under this T5 approval. Rollback remains the reviewed task-owned-only procedure
above; no database/deployed state exists to undo.

## Next specification handover — 7 December 2026

The latest continuation accepts the documented local-only contract handover and
permits the next specification, not typed/Edge completion or a release. The
[ai-controls draft](../SPEC-ai-controls.md) now exists for owner review; the
other seven Phase 1 module specifications remain unwritten and complete later-
phase acceptance criteria remain outstanding. No controls implementation plan,
task list, source, adapter or endpoint was created. This plan remains the
`ai-contracts` plan; historical Checkpoint A/B/T5 results above are unchanged.

This continuation adds `SPEC-ai-controls.md` and reconciles only approval/progress
metadata in this plan, `todo.md`, `SPEC-ai-contracts.md` and `CAPABILITY-MAP.md`.
The contract requirements and capability table/build order are protected by
preflight hashes. The four contract implementation/test files, the completed
T5 report and unrelated work must remain byte-identical. No unchanged contract
suite is rerun or reported as a new controls test.

Evidence: `/tmp/opencode/gokeya-ai-controls-spec-preflight-20261207-jcflqo3h.json`
and final `/tmp/opencode/gokeya-ai-controls-spec-final-20261207.json`.
Pre-review content backups and hashes are recorded in
`/tmp/opencode/gokeya-ai-controls-spec-review-20261207-kn9cewrd/manifest.json`.
The final report must verify scope, local links, evidence, whitespace, preserved
requirements and documentation-only review before handover. No new behavioral,
compiler, database, hosted, provider, browser or native acceptance is claimed.
The first spec verifier exited 1 (28/30) because it assumed different historical
T5 result/path formats. Read-back confirmed the scoped PASS and basename schema;
the corrected verifier retains the failed report and changes no source or tests.

**Next gate:** approve or amend the controls draft, then separately review its
preservation-aware plan/tasks and exact execution scope. All seven agents remain
disabled/unimplemented; no extra subagent, dependency install, commit, push,
merge, project operation, model call, messaging, financial action or deployment
occurred. Public documentation reads are not remote project work.

**Rollback:** If separately requested, inspect current hashes against the
preflight and content backup, restore only these four metadata edits and remove
only this new draft after checking for later changes. The backup of the draft is
its pre-review text, not a pre-task existing file. Preserve the original T5
evidence and all unrelated work; do not run a blanket reset/clean. No application
or database rollback is needed for this documentation-only continuation.
