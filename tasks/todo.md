# Tasks: GOKEYA ai-contracts

- **Date:** 7 December 2026
- **Status:** T0–T5 local/mock handover review accepted under the latest continuation; mutation caught and 82/82 recovery tests pass. Type/Edge acceptance remains blocked. The next ai-controls specification is drafted for review; no controls plan/tasks, implementation or release is approved.
- **Plan:** [`plan.md`](plan.md)
- **Specification:** [`../SPEC-ai-contracts.md`](../SPEC-ai-contracts.md)
- **Scope:** First Phase 1 module only; not initiative-wide Phases 1–3.

## Approval gate

- [x] Owner's “continue the remaining phases” accepted as permission to proceed
  with this saved implementation plan; the narrower interpretation was stated
  before source writes, not treated as approval of unspecified later phases.
- [x] The same continuation covers these tasks and the exact four-file local/mock
  source scope; original specification approval was the earlier “yeah”.
- [x] Local/mock-only execution restrictions and separately reviewed release
  gates are understood; no inference, staging write or deployment is implied.
- [x] Previous all-agent continuation accepted as approval past Checkpoint A into
  T3–T4 only, with the narrower local/mock interpretation stated before writes.
  The remaining module specifications and release gates still apply.
- [x] Subsequent “approved continue” accepted Checkpoint B before T5's local/mock
  mutation, recovery and final review; no merge, installation, later-module
  implementation, remote operation or deployment is authorized.
- [x] Latest “It is good continue with it” accepted the documented local-only
  handover review and drafting of the next controls specification only; it does
  not waive the type/Edge block or approve that draft, planning or implementation.

## T0: Establish isolated execution and preserve baseline

**Description:** Confirm scope, protect existing work and establish a usable
credential-free, process-level network-denied environment before executing any
module code. This is a preflight task, not a provider/network test.

**Acceptance criteria:**
- [x] Branch, approval, actual Node version, target absence and baseline hashes
  are recorded; unexpected existing files stop the task rather than get replaced.
- [x] Existing isolation is demonstrated without remote traffic; implementation
  import guards deny network, secret access, subprocesses and writes before import.
- [x] Relevant current official Node documentation is checked against the
  installed version; unsupported/missing facilities are reported without installs.

**Verification:** Record the exact isolation/guard probes and exits outside the
repository. If isolation is unavailable, mark this task blocked and do not run
later implementation code. A PATH lookup or fetch stub alone is not a pass.

**Dependencies:** Plan/tasks approval gate.

**Files likely touched:** No source files; evidence only under `/tmp/opencode/`.

**Estimated scope:** Small; preflight only.

**Recorded outcome:** Node v22.23.5; preflight manifest
`/tmp/opencode/gokeya-ai-contracts-preflight-20261207-jbpf7z1h.json`.
Existing libseccomp plus a clean environment, closed extra FDs and exact-file
Node permissions passed admission, exit 0, in
`/tmp/opencode/gokeya-ai-contracts-probe-20261207-r6cw6di4.json`.
Namespace attempts did not establish isolation and remain failed/unproven in the
plan's evidence register. No install or remote connection occurred. The approved
process runs controlled local source, not arbitrary malicious code.

## T1: Validate a bounded Sales request

**Description:** Establish version 1 constants, disabled identities and a pure
Sales request decoder through a small real behavioral RED/GREEN slice.

**Acceptance criteria:**
- [x] The seven IDs and disabled defaults are exact; valid requests preserve
  question content, and no handler, registry activation or transport is created.
- [x] Required/excess fields, wrong versions/agents, bad idempotency keys and
  malformed types are refused without coercion or client authority fields.
- [x] Exact/one-over UTF-8 and body limits and bounded safe error paths are
  exercised, including attacker-supplied field names that must not be echoed.

**Verification:** Inside T0 isolation, observe a focused assertion fail for the
intended missing behavior, implement minimally, run
`node --test tool/test_ai_contracts.mjs`, then repeat after any refactor. A missing
test import alone does not replace a meaningful behavioral RED assertion.

**Dependencies:** T0.

**Files likely touched:**
- `supabase/functions/_shared/ai/contracts.ts`
- `supabase/functions/_shared/ai/validation.ts`
- `tool/test_ai_contracts.mjs`
- `tool/fixtures/ai-contracts.json`

**Estimated scope:** Medium; four files, one request-validation slice.

**Recorded outcome:** Behavioral RED exit 1 in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-y11wp57r.json` (valid request
fails against the stub), followed by 25/25 GREEN, exit 0, in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-o7fh5u65.json`.
Later coverage also verifies 16/64-character replay keys, terminal-newline
rejection and exact/over four-byte Unicode questions.

## T2: Validate catalogue and mock-provider boundaries

**Description:** Validate bounded candidate/context/result shapes while keeping
catalogue strings inert and model output restricted to approved choices.

**Acceptance criteria:**
- [x] Candidate uniqueness, allowed public fields, field availability, IDs and
  timestamps are checked; private/contact fields and unknown nested fields fail.
- [x] Complete provider context and output byte bounds, candidate count and
  four-choice maximum are tested at and beyond limits; no numeric token estimate
  is silently derived from text bytes.
- [x] Unknown/duplicate candidate references fail against an injected authorized
  set; price/URL/tool/role fields fail and clarification/reason enums are exact.

**Verification:** Record RED/GREEN for reference membership and an oversized
Unicode envelope; run the focused suite in T0 isolation. Injection fixtures
must not change code-owned limits or allowlists. Do not execute an actual mock
provider workflow here or claim semantic reason/current-price enforcement.

**Dependencies:** T1.

**Files likely touched:** The same four files listed in T1.

**Estimated scope:** Medium; four files, one provider-boundary slice.

**Recorded outcome:** Behavioral provider RED exit 1 in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-uukvq_m4.json` (four candidate/
context/provider assertions fail against stubs), followed by 31/31 GREEN in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-13g0812j.json`.
Additional regression slices passed 40/40, 46/46 and finally **52/52**, exit 0,
with no validator changes needed. Latest:
`/tmp/opencode/gokeya-ai-contracts-test-20261207-h_xio44p.json`.
Exact/over context limits, escaping, raw provider bytes, null attributes,
malformed evidence, independent uniqueness, four/five choices, variants,
getter/coercion refusal, inert injection text and detached results are covered.
Those added tests passed when introduced; they are not claimed as additional
RED/GREEN or deliberate mutation evidence. The specifically planned separate
RED for an oversized Unicode envelope was not observed; that regression case
passed existing validation. Review this evidence limitation at Checkpoint A.

**Command adaptation:** `node --test` discovery failed with exact-file read
permissions; no reads were widened. Use
`python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py test`, which directly
executes the `node:test` entry with TAP and correct failure exits. Syntax uses the
same launcher with `syntax`, exit 0, evidence
`/tmp/opencode/gokeya-ai-contracts-syntax-20261207-eqs9a3xp.json`.

## Checkpoint A: Request/provider boundaries

- [x] T1–T2 evidence includes actual failing-before/passing-after assertions;
  distinguish original RED/GREEN from later already-passing regression coverage.
- [x] No observed external import effects, new dependency, endpoint, client or provider adapter
  appeared; all definitions remain disabled.
- [x] Owner's latest continuation accepted as permission beyond Checkpoint A
  before T3 writes; the initial specification and plan are not being reapproved.

## T3: Validate safe public result variants

**Description:** Enforce mutually exclusive recommendations, clarification,
search fallback and error variants with safe display-product projections.

**Acceptance criteria:**
- [x] Each kind accepts only its specified source/fields and fixed message keys;
  a search failure cannot be represented as successful fallback evidence.
- [x] Product projections reject extra/private fields, malformed currency,
  invalid money and evidence shapes; unknown/unavailable evidence cannot be
  represented as display-ready through a mismatched union variant.
- [x] Fixtures preserve synthetic labeling and safe codes; errors never include
  raw question/provider prose, arbitrary URLs or internal authority objects.

**Verification:** Record RED/GREEN for cross-variant field leakage and invalid
money/evidence, then run the full focused suite inside T0 isolation. Inspect
fixtures and decoder outputs for prohibited fields. A fixture's asserted
availability is not proof of actual backend freshness or authorization.

**Dependencies:** T2 and owner-reviewed Checkpoint A.

**Files likely touched:** The same four files listed in T1.

**Estimated scope:** Medium; four files, one public-result slice.

**Recorded outcome:** Public-union RED, exit 1, 52 pass / 4 fail in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-m8rpp_9l.json`, followed by
56/56 GREEN in `gokeya-ai-contracts-test-20261207-g3sc5sjf.json`. Raw public JSON
parser RED, exit 1, 60 pass / 1 fail in
`gokeya-ai-contracts-test-20261207-tcrtgxkk.json`, followed by 61/61 GREEN in
`gokeya-ai-contracts-test-20261207-iap126b8.json`. All basenames are under
`/tmp/opencode/`. Exact/over 32 KiB, safe finite messages, NGN/kobo integer
ranges, unknown/private evidence and variant leakage are covered. No freshness,
authorization, source hydration or HTML-rendering guarantee is inferred.

## T4: Define repository and evidence contracts

**Description:** Add internal-only authority and provider/tool/repository
interfaces plus strict evidence DTOs, without implementing their owners' logic.

**Acceptance criteria:**
- [x] Interface guarantees cover policy/consent, atomic reservation/settlement,
  scoped replay/conflict, minimal audit, no-op approvals and synthetic leases;
  no generic SQL/HTTP/financial tool or repository implementation exists.
- [x] Behavioral DTO tests distinguish unknown/known/released usage,
  synthetic/observed provenance, conflict/unavailable/success and safe integer
  units without fabricated zero usage or raw private payloads.
- [x] Verified principal/scope stays separate from client-writable schemas;
  interfaces require environment/principal/agent replay scope and immutable
  request/action bindings, without claiming real atomicity or approval enforcement.

**Verification:** Observe RED/GREEN for an unknown-usage and safe-evidence case;
run the isolated focused suite. Manually review interface semantics against
specification section 8. Mark TypeScript/Edge checks blocked unless a separately
approved existing usable tool becomes available; stripping types is not checking.

**Dependencies:** T3.

**Files likely touched:** The same four files listed in T1.

**Estimated scope:** Medium; four files, one evidence-contract slice.

**Recorded outcome:** Four bounded behavioral RED/GREEN slices passed usage
65/65, replay/audit 68/68, approvals/jobs 71/71 and catalogue reads 74/74;
the plan records every exact evidence pair and exit. The previously unrun four
adversarial tests passed 78/78 in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-f297almw.json`. Four further
regression tests and the declaration-only mock usage narrowing passed **82/82**,
exit 0, zero skipped/cancelled, in
`/tmp/opencode/gokeya-ai-contracts-test-20261207-yzqea7gr.json`.
No validator fix was needed after the 74-test GREEN; the eight regression tests
are not additional RED or mutation evidence. Interface semantics were inspected
against specification section 8. TypeScript/Edge checks remain blocked; the
source has no repository implementation, current authority decision or agent.

## Checkpoint B: Public/evidence separation

- [x] T3–T4 tests and the earlier suite pass in the demonstrated local isolation.
- [x] Unknown usage, internal authority and synthetic evidence remain distinct;
  no concurrency/RLS/revenue claim is inferred from shapes or fixtures.
- [x] Owner's “approved continue” accepted the Checkpoint B results and reported
  type/runtime limitations before T5. Approval does not waive the blocked checks.

## T5: Prove test effectiveness and finish review

**Description:** Demonstrate that a meaningful validation regression is caught,
verify the exact change scope and hand over an honest module-only result.

**Acceptance criteria:**
- [x] A temporary copy with one relevant validator mutation causes the focused
  assertion to fail; the unmodified source hashes are preserved and the normal
  suite is run again successfully afterwards.
- [x] Syntax/whitespace and unchanged-source checks run; correctness,
  readability, architecture, security and performance findings include severity,
  evidence and unresolved acceptance limits.
- [x] Handover includes exact files, commands/exits, evidence paths, failures,
  blocked checks, rollback and remaining approvals; it does not claim Phase 1–3
  completion, hosted acceptance, real revenue or deployment.

**Verification:** Run `node --check tool/test_ai_contracts.mjs` and
`node --test tool/test_ai_contracts.mjs` inside T0 isolation. Record a nonzero
mutation result for the intended assertion and a fresh unmodified result.
Run `git diff --check`; compare all pre-existing file hashes and separately
inspect the new files because ordinary Git diff omits untracked additions.
Use the loaded security checklist and the five-axis review skill at completion.

**Dependencies:** T4 and owner-reviewed Checkpoint B.

**Files likely touched:**
- `tool/test_ai_contracts.mjs` if test-effectiveness coverage needs correction.
- `tasks/plan.md` for approval/evidence notes only.
- `tasks/todo.md` for actual status/evidence only.

Temporary mutated copies/logs stay under `/tmp/opencode/`. Any real validator
fix returns to the relevant bounded T1–T4 slice, not an undocumented expansion.

**Estimated scope:** Medium; up to three files, verification and handover.

**Recorded outcome:** T5 changed no repository implementation or tests. A
temporary copy omitted only the principal-mismatch guard in
`validateReplayReceipt`; the expected exit 1 was **81 pass / 1 fail**, exclusively
test 67, `replay validation binds all scope components and immutable request
fingerprint`. No assertion was changed. Evidence:
`/tmp/opencode/gokeya-ai-contracts-test-20261207-kxb99tw_.json` and
`/tmp/opencode/gokeya-ai-contracts-t5-mutation-20261207-55_lgv3u/mutation-result.json`.
All four temporary files were restored to their original hashes; repository
implementation hashes never changed. Recovery evidence:
`/tmp/opencode/gokeya-ai-contracts-t5-mutation-20261207-55_lgv3u/recovery-result.json`.

Normal-source commands were
`python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py test` (exit 0,
**82/82 pass**, zero failed/skipped/cancelled) and the same launcher with `syntax`
(exit 0). Reports are respectively
`/tmp/opencode/gokeya-ai-contracts-test-20261207-n10fdabi.json` and
`/tmp/opencode/gokeya-ai-contracts-syntax-20261207-wn94j4i0.json`.
The controlled mutation reused that launcher with only `ROOT` redirected in
memory; existing socket denial, sanitized environment and exact-file permissions
were retained. One caught regression is not a project-wide mutation score or
proof of database tenant enforcement.

The plan's T5 section records the five-axis/security review and unresolved
type/Edge acceptance. Administrative reconciliation also updates approval/status
metadata in `SPEC-ai-contracts.md` and `CAPABILITY-MAP.md`, the previously
documented exception; no approved requirement, module ID or dependency changes.
Final post-write integrity evidence belongs in
`/tmp/opencode/gokeya-ai-contracts-t5-final-20261207.json` and must pass before
handover. No extra subagent, dependency, runner installation or remote effect
occurred.

## Final checkpoint

- [x] All module acceptance criteria have evidence or an explicitly unresolved
  block; unresolved Required findings are not reported as a pass.
- [x] Existing application/skill/configuration and approved specification
  requirements remain unchanged; spec/index approval metadata is the documented
  administrative exception. No database, messaging, financial, provider or
  deployment effect occurred.
- [x] Owner reviewed the documented local-only handover and accepted progression
  into the next `ai-controls` specification, not typed/Edge module completion;
  later phases and staging/preview deployment remain separately gated.

**Current stop: ai-controls specification review.** T0–T5 local behavioral handover
review is accepted; its final integrity report passed. TypeScript/Edge
acceptance remains blocked; test-entry syntax and type stripping are not type
checking. All seven agents remain disabled/unimplemented. Historical Stage 0's
12 passing / 1 failing suites and 178/179 assertions remain unchanged. No
merge/release approval, Phase 1–3 completion, hosted acceptance, revenue or
deployment is claimed. The next dependency's [draft](../SPEC-ai-controls.md) now
awaits owner approval; no controls plan/tasks or source were written. Preserve
this contract plan/task list and unrelated work. This is progress metadata, not
a new implementation task list. See the plan's next-specification handover for
the five-document scope, content backups, unchanged single-subagent audit,
release blockers and task-owned-only rollback. Final specification-only evidence:
`/tmp/opencode/gokeya-ai-controls-spec-final-20261207.json`.
