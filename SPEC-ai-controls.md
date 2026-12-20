# Specification: ai-controls

- **Initiative:** GOKEYA AI Revenue Engine, Phase 1.
- **Module:** `ai-controls`, following the [approved capability map](CAPABILITY-MAP.md).
- **Dependency:** `ai-contracts`; its local behavioral review is recorded, but TypeScript/Edge acceptance remains blocked.
- **Status:** DRAFT FOR OWNER REVIEW. Specification only; no implementation plan, tasks, source, adapter or activation is authorized by this draft.
- **Date / branch:** 7 December 2026; `feat/gokeya-ai-phase1`.

## 1. Objective and authority

Specify the deterministic control boundary that later orchestration will use to
refuse unauthorized, disabled, stale, replayed or unaccounted AI assistance.
Consumers are the later shared runtime, local persistence and private control
surface, not a new Auth system or a public AI endpoint.

The owner's **“It is good continue with it”** accepts the documented local-only
`ai-contracts` handover review and continuation into this next specification.
It does not waive compilation blocks, approve this as-yet-unreviewed draft or
authorize planning, implementation, remote work or release. The existing contract
plan remains preserved in `tasks/plan.md` and `tasks/todo.md`.

### Assumptions submitted for approval

1. Work stays local/mock-only. Current Auth, account status, tenant ownership,
   consent and repository behavior are represented by injected synthetic ports;
   no real session, database or provider is contacted.
2. This follows the existing nine-module map; it does not create another service,
   database, authentication identity or independently activatable agent.
3. All seven real agent definitions stay disabled and unimplemented. Positive
   policy/accounting tests are synthetic control probes, not an agent binding.
4. No dependency, SDK, framework, runner installation or existing product change
   is needed. A later approved plan must review any isolation-launcher adaptation.
5. Numeric defaults below are bounded fixture values for tests, not production
   quotas, consent durations, prices, provider costs or retention policy.

Success is observable control behavior against actual local functions with
strict fake external boundaries. It is not proof of live authorization, atomic
database transactions, working agents, provider capability or revenue.

## 2. Scope and ownership

### Included in the later local implementation, after all gates

- Internal authority/freshness checks and an explicit operation-to-scope policy.
- Disabled-registry checks; consent, policy epoch and global/agent kill checks.
- Bounded synthetic admission, protected replay binding and repository-result checks.
- All-scope reservation and lifecycle coordination through existing interfaces.
- Minimal audit construction and independent staff review of synthetic no-ops.
- Deterministic tests, adversarial cases and meaningful mutation/recovery evidence.

### Excluded

| Owner | Not implemented by this module |
|---|---|
| Existing Auth/backend; later adapters | JWT/session verification, live account/role/merchant reads, staff RPC integration, key custody or session revocation. |
| `ai-runtime` | Endpoint/ingress, provider or catalogue dispatch, cancellation transport, bounded readers, retry loops and orchestration. |
| `ai-local-persistence` | Tables, SQL, migrations, RLS/grants, real atomic counters/CAS, repository adapters and retention execution. |
| `ai-job-foundation` | Job enqueue/lease execution, schedulers, retries, dead letters and workers. |
| `ai-sales`, client modules | Ranking, fresh product hydration, web/Flutter UI, cart/store handoff and Command Centre screens. |
| `ai-attribution` | Revenue allocation, recovery/incrementality calculations and reporting. |

No executable agent, provider attempt, commercial action, policy-management
endpoint, new staff role, client feature or deployment is introduced. No-op
approval does not authorize activation, dispatch or any later capability.

## 3. Existing contracts and local source evidence

Reuse `supabase/functions/_shared/ai/contracts.ts` and `validation.ts` unchanged.
In particular, use `VerifiedContextInternalV1`, `PolicyConsentRepositoryV1`,
`UsageRepositoryV1`, `ReplayRepositoryV1`, `AuditRepositoryV1`,
`NoopApprovalRepositoryV1` and their strict receipt validators. Do not implement
`SyntheticJobRepositoryV1` or catalogue/provider ports here.

- Registry metadata currently has `enabled: false` and `implemented: false`
  for all seven exact IDs. Do not edit it to create a positive admission case.
- Existing internal context separates environment, active principal/role/AAL,
  public-catalogue/own-order/merchant/staff scope and deadline. It is not a wire
  credential and a valid object shape confers no authority.
- `supabase/functions/_shared/payment/http.ts` uses Supabase JS major `@2` and
  `auth.getUser()`. Read it for existing patterns only; do not import payment
  capabilities, alter it or copy its email-bearing session projection into AI.
- `supabase/migrations/0037_staff_super_admin_fix.sql` requires active account
  state and AAL2 for `is_staff`; its role semantics are existing authority, not
  permission to create a new role or assume every staff member may review AI.
- Existing merchant ownership uses `merchants.owner_user_id`. No caller-supplied
  merchant ID, frontend role or user-editable metadata establishes ownership.
- Node v22.23.5 is the demonstrated local contract-test runtime. Backend imports
  specify SDK major `@2`, not a resolved patch. Deno, `tsc`, Flutter and Dart are
  absent in this turn's PATH check. No package resolution or installation occurred.

No source outside the proposed footprint may be changed to hide a contract gap.
If an existing interface cannot express a required invariant, stop and propose a
separately reviewed contract amendment rather than cast around it.

## 4. Trust boundary and operation matrix

Authority comes from a code-injected, request-bound port, never a client DTO.
The local fake supplies current account state, verified principal, server-derived
scope/capabilities and verification/expiry times. Missing, malformed, unavailable,
future-dated, expired or mismatched evidence fails closed.

| Internal operation | Required scope and boundary |
|---|---|
| Sales control evaluation | Active signed-in principal, explicit opt-in for Sales catalogue assistance, `public_catalog` scope only; grant no order/merchant/staff access. |
| Synthetic reservation or replay probe | The same bound principal/environment/agent and immutable request binding; only synthetic repositories under `local_mock`. |
| No-op proposal/review | Current active staff, AAL2 and explicit server-derived capability for the no-op purpose/scope; reviewer differs from proposer. No implied authority over another user's data. |
| Other agents, order/merchant tools or policy writes | Denied/not implemented. A merchant/courier/staff account does not automatically gain an AI-private-data operation. |

An authenticated account may evaluate the same public catalogue permission as a
shopper only when explicitly given that exact scope and consent. Other scope
kinds are not silently narrowed or upgraded. Missing capability mapping denies.
Tests use explicit synthetic capability evidence; the eventual mapping to actual
staff RPC checks needs separate adapter review. Do not invent a backend RPC.

Internal helper types may describe authority outcomes and safe control decisions;
they must not duplicate or broaden wire/repository contracts. The test harness
owns dependency injection. No request field, query parameter, environment flag
or stored policy row may replace a trusted port or supply an authority object.

## 5. Disabled registry, policy, consent and freshness

Separate two meanings explicitly:

1. **Policy eligibility:** a pure internal evaluator may report that an injected
   synthetic authority/policy fixture meets the control conditions. This is
   diagnostic evidence, not a reusable permit or dispatch authorization.
2. **Actual execution gate:** also requires the immutable code-owned implemented
   binding and enabled state. With today's registry it returns `DISABLED` for
   Sales and permits no real agent. Other agents remain unsupported as defined
   by the existing request contract. No stub handler or eighth agent is added.

The actual gate must reject disabled execution before any mutating replay,
reservation or admission-audit call. Positive reservation/replay/lifecycle tests
call separate internal synthetic diagnostic helpers with test-owned ports;
they cannot return a dispatch permit or be selected by a caller/policy flag.
Read-only checks and a minimal denial audit may still occur on refusal. No
test-only enabled registry or runtime bypass switch belongs in source.

Both global and per-agent policy must explicitly allow the operation; absent
state, false flags, unavailable reads, an invalid epoch or a changed epoch denies.
Bind policy/consent reads to the exact verified context and agent. The trusted
port must enforce subject, purpose and scope; a receipt's JSON shape cannot prove
those bindings. Synthetic fakes must refuse cross-bound reads.

Consent must be currently verified, purpose-specific, unwithdrawn and unexpired.
Its proof reference stays internal. Fresh verification timestamps are not a new
user-consent grant. A stale cached grant or JWT does not override withdrawal.

Use an injected monotonic request clock plus explicit UTC evidence timestamps.
Never extend the original request deadline on retry/replay. Deadline exhaustion,
clock rollback, unsafe arithmetic or unavailable clock evidence denies work.
Recheck current authority, consent, policy/epoch and kill state before returning
replay eligibility and at the later runtime's pre-dispatch/release gates.
The repository must also fence atomic admission against concurrent policy changes.
Local call-order tests do not prove instantaneous distributed revocation.

Check the clock before and after every awaited port call and discard late
successes. Ports must have bounded completion; interrupting a hung transport
is a later runtime/adapter responsibility, not a guarantee of a pure evaluator.
Tests cover delayed completion without claiming that a clock check cancels I/O.

## 6. Protected replay and lifecycle binding

Validate the complete Sales request before side effects. Construct replay scope
from `local_mock` plus verified principal, agent and validated idempotency key;
never accept those authority components from the caller. Preserve exact question
bytes, whitespace and version; do not normalize materially different requests.

The proposed private fingerprint is HMAC-SHA-256 over UTF-8 encoding of
`JSON.stringify` applied to a fixed ordered array containing domain
`gokeya:ai:request:v1`, environment, principal ID, agent, request version,
exact question and idempotency key.
Use an injected protected-signing port; require its result to match the existing
64-character lowercase hexadecimal digest contract. No raw unkeyed question hash,
secret, canonical input or fingerprint appears in public results/audit/error text.

Only fixed synthetic test key material may be used locally. The test harness may
provide the native signing primitive after a version/isolation capability check;
do not add a crypto dependency, read environment keys or design production key
storage here. This tests canonicalization/binding; mocked signing alone does not
prove HMAC security. Production key custody/rotation and retention are deferred.

Call `claimOrReplayAtomic` with the exact context/binding. Validate the returned
receipt against that binding before using it. Concurrent claim, conflict,
unavailable and replayed results remain distinct. A conflict must disclose neither
the existing request fingerprint nor its cached result. An exception is not success.

Claim before a new reservation; replay does not reserve or consume again. A
replayed receipt is internal only: it cannot skip fresh authority/consent/kill
checks or the later runtime/Sales revalidation and product hydration. No cached
recommendation is emitted publicly by this module.

Lease expiry does not prove that dispatch never happened. Denial after a claim
must not invent a claim-release operation absent from the existing interface.
Do not auto-retry claims/reservations, reclaim ambiguous work or erase an unknown
charge. Persistence/runtime owners must later define recovery and tombstones.
This module does not finalize/cache a public result through
`storeIfClaimMatches`; later runtime/persistence owners must bind that operation
to the original claim and revalidated result. Tests may seed synthetic replay
receipts without representing a completed orchestration.

## 7. Limits, atomic reservations and settlement

Use `reserveAllScopesAtomic` once for exactly `global`, `principal`, `agent`.
No separate per-scope read/check/increment fallback is allowed. Bind its input
to current context, request ID, fingerprint, epoch and explicit estimated
token/cost ceilings. The repository assigns the reservation ID atomically;
`ReserveUsageInputV1` has no caller-supplied reservation ID. Validate the returned
evidence against the attempted request, provenance and ceilings. Retain its
validated reservation ID for settlement; the repository must bind it uniquely
to the original principal/environment/agent/fingerprint/epoch. A shape-valid
receipt is not proof that the adapter enforced those invariants.

### Proposed fixture limits

| Boundary | Synthetic test default |
|---|---|
| Evidence verification age | At most 1,000 ms for current authority/policy checks; expiry must still be strictly later than now. |
| Request deadline / output ceiling | Existing 15,000 ms / 512 simulated output tokens; no increase to contract limits. |
| Request-count window | 60,000 ms; at most 3 global, 2 principal and 2 agent admissions. |
| Per-request reservation | 512 output tokens and 1,000 **synthetic NGN micro-units** estimated cost ceiling. |
| Test-ledger token caps | 1,536 global; 1,024 principal; 1,024 agent. |
| Test-ledger cost caps | 3,000 global; 2,000 principal; 2,000 agent, all synthetic NGN micro-units. |
| No-op review lifetime | At most 60,000 ms; expiry equality is expired. |

These are explicit fixture configuration, not facts about model prices or real
spend. Budgets are finite test-ledger pots with no automatic clock refill.
Unknown/outstanding reservations remain encumbered across request-count window
boundaries. Request counts are not refunded by releasing an undispatched token/
cost reservation. Currency/denomination must match; no NGN/USD aggregation or FX.

Reject negative/non-finite/unsafe quantities, wrong currency, malformed limits,
partial reservations and values exceeding any required scope. Test exact caps,
one over, different principals sharing a global/agent budget and duplicate keys.
Raw body/candidate/output bounds remain the contract/runtime owners' limits;
this module does not pretend to have executed reads or a provider attempt.

Lifecycle rules:

- `reserved` may settle once to known, unknown or an explicitly evidenced
  pre-dispatch release; use `settleIfStateMatches`, never an unchecked overwrite.
- An ambiguous timeout/cancellation is unknown, not free. Unknown may later become
  known, but cannot silently become released. Duplicate/stale CAS cannot debit or
  release twice; any idempotent response must preserve the original evidence.
- Record actual synthetic usage even if it exceeds the estimate; never clip it
  to 512 or invent zero. Overrun blocks further admissions until reconciled.
- Settlement binds the original reservation scope and epoch. New kill/consent
  state must stop new work/output, not erase debt or prevent trusted internal
  accounting from recording already incurred usage. No public settlement API exists.
- Repository failure never authorizes dispatch, cached-success substitution,
  automatic retries or release without evidence. Preserve uncertainty explicitly.

In-memory fakes live only in tests, implement deterministic atomic/CAS semantics
and expose an operation log. Interleaved promises can verify the fake and the
controller's call discipline, not a database transaction or distributed race.

## 8. Audit, failure handling and no-op approvals

Construct only existing `AuditEvidenceV1`: synthetic local provenance, opaque
request/scope references, agent/version, epoch, UTC time, finite outcome and safe
public code. Use the existing dictionary; internal denial reasons must map to
finite existing codes without adding public wire fields.

Do not log credentials, account contact details, questions, transcripts,
catalogue payloads, signing inputs/keys or private fingerprints. Scope/request
references may be linkable metadata; do not call them anonymous. Fixtures contain
synthetic identities only; no new operational logs or retention service is added.

Required audit failure denies successful synthetic admission/replay probes;
the pure policy diagnostic is not an admission or an audited permit. If audit
failure happens after a reservation, release only with definite pre-dispatch
evidence; otherwise retain
unknown/encumbered usage. Do not recursively audit an audit failure or turn a
repository exception into a successful admission. No unbounded retry loop.

No-op proposals contain only `noop_review`, synthetic/local markers, exact
request/scope/action hash/epoch, proposer, creation and expiry. Sign the UTF-8
`JSON.stringify` encoding of the fixed ordered array: domain
`gokeya:ai:noop:v1`, version, environment, action, request ID, scope reference,
policy epoch, proposer ID, creation time, expiry time. Exclude the action hash
itself and later review fields. The same protected-signing port and digest
validation apply; domain separation prevents request/action substitution. No
arbitrary payload, URL, money movement, message or executable callback may enter it.

Before review, re-read current staff authority/AAL2, required capability, scope,
policy/epoch and expiry. Reviewer must differ from proposer. Review is a single
pending-state CAS using `reviewIfPending`; changed bindings, expired/future
timestamps, self-review, concurrent second reviews and replayed decisions fail
safely. Approved/rejected receipts remain no-ops with no execute method.
There is no proposal-read method in `NoopApprovalRepositoryV1`. A helper may
validate a supplied internal pending receipt as an untrusted review candidate,
but only `reviewIfPending` can compare it with authoritative stored proposal
state, proposer, expiry and immutable binding. Validate the returned decision,
reviewer and receipt against the attempted review. A `stored` mutation receipt
alone is not proof of an approved/rejected receipt; missing confirmation must
remain unavailable/uncertain, not trigger an unsafe retry or invented approval.

Local fake state is discarded at test teardown. Do not add persistent consent
records, fingerprints or audit storage here. Production purpose/retention/key
lifecycle decisions and actual deletion verification require later review.

## 9. Proposed footprint, style and commands

These are proposed paths, not files authorized or created by this specification:

```text
supabase/functions/_shared/ai/controls.ts   deterministic internal control logic
tool/test_ai_controls.mjs                 actual-export behavior and fake ports
tool/fixtures/ai-controls.json            synthetic states and explicit limits
```

Three new implementation files are proposed. Existing contract/test sources,
manifests, locks, Auth, payment, SQL, web/Flutter and technical identifiers remain
unchanged. Administrative approval/evidence records are separate from source.
Do not replace the previous module's plan before a reviewed preservation approach.

Mirror the existing named exports, single quotes, two-space indentation and
explicit unions. Illustrative internal style only, not a public schema or source:

```ts
type PolicyEligibility =
  | { kind: 'eligible'; policy_epoch: number }
  | { kind: 'denied'; code: PublicCode }

// Eligibility evidence alone never satisfies the code-owned execution gate.
```

| Full command from repository root | Status / purpose |
|---|---|
| `git diff --check` | Available now; tracked whitespace only. Check new/untracked documents separately. |
| `python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py test` | Existing isolated contract regression command, not a controls test; run only in a later authorized implementation turn if source changes warrant it. |
| `python3 /tmp/opencode/gokeya-ai-contracts-runner-20261207.py syntax` | Existing contract test-entry syntax, not TypeScript compilation. |
| `node --check tool/test_ai_controls.mjs` | Future inner syntax command, only after the file exists and through the reviewed local isolation launcher. |
| `node tool/test_ai_controls.mjs` | Future inner TAP entry, not permission to run unisolated. A reviewed launcher must supply sanitized environment, process-level egress denial and exact-file permissions first. |

The old launcher allowlists four contract files; it cannot run the proposed
controls suite unchanged. No controls launcher exists or is created here. The
later plan must record the exact adapted command/allowlist and demonstrate
isolation before importing module code. Do not widen reads to the repository,
reuse a secret-bearing environment or silently fall back to unisolated execution.

There is no application build/dev command for this module. Do not start web
servers, browser fixtures, Wrangler, SQL tooling or remote sessions. Type/Edge
checks remain blocked without separately approved usable existing tooling;
stripping TypeScript and a passing Node syntax check do not satisfy them.

## 10. Behavioral testing and acceptance

After specification, plan/tasks and exact implementation scope approval, use
the real local functions with injected synthetic authority, clock, signer and
repository boundaries. Record meaningful RED/GREEN slices and recovery, not
source-keyword assertions or tests of a second copy of the business rules.

Required negative/boundary groups:

1. Forged principal/role/tenant/AAL/context, inactive/missing accounts, merchant A/B,
   staff without capability/AAL2, anonymous callers and unavailable authority deny.
2. All seven real definitions remain disabled/unimplemented despite policy flags;
   synthetic policy-eligible evidence cannot become dispatch authorization.
3. Missing/withdrawn/cross-purpose consent, stale/future evidence, changed epoch,
   global/per-agent kill, deadline equality and clock rollback deny new work/replay.
4. Fingerprints distinguish exact whitespace, version, principal, environment,
   agent and replay key; signing failure/malformed digest denies. No private value
   appears in public errors or audit. Native crypto evidence is distinguished from
   a fake signer; no new production key is created.
5. Replay binds every scope component and fingerprint; conflicts leak no prior
   data. A replay incurs no second reservation and cannot bypass current controls.
6. All three reservation scopes are passed in one atomic call; exact/over limits,
   shared caps, partial/unavailable receipts, currency mismatch, unknown carryover,
   overrun and interleaved fake admissions exercise fail-closed outcomes.
7. Release requires pre-dispatch evidence; timeout/cancellation uncertainty, stale
   epoch/binding, repeated settlement and CAS conflicts cannot erase/double-charge
   usage. Trusted settlement remains possible after a kill without enabling work.
8. Minimal audit, failed audit/repository calls and failure-after-reservation paths
   retain safe codes and honest usage state without retry loops or raw data.
9. Self/cross-scope/expired/replayed no-op reviews and non-AAL2 staff fail; at most
   one fake pending-state transition wins. No receipt or callback executes anything.
10. Imports cause no transport, credential read, file write, agent registration,
    provider call or product/payment mutation; fixtures and results are detached
    from mutable caller input and synthetic labels remain explicit.

Demonstrate at least one meaningful mutation in a temporary copy, such as
removing the epoch/consent recheck or independent-reviewer guard. The intended
assertion must fail; restore exact hashes and rerun the unmodified suites.
Never mutate shared repository source or weaken an assertion to manufacture green.

Acceptance requires scope/hash/whitespace/link checks and five-axis/security
review with Critical/Required/FYI findings. Preserve historical Stage 0's
12 passing / 1 failing suites and 178/179 assertions; the existing 82 contract
tests are not application acceptance. Missing compiler, SQL/RLS/concurrency,
hosted/provider/browser/native evidence stays blocked/not run, never passed.

## 11. Documentation checks and platform references

This turn is documentation-only. Before writing, the T5 snapshot matched with no
drift; preservation evidence is
`/tmp/opencode/gokeya-ai-controls-spec-preflight-20261207-jcflqo3h.json`.
Final structural/scope/reference verification is recorded in
`/tmp/opencode/gokeya-ai-controls-spec-final-20261207.json` before handover.
No new control behavior test, compilation or hosted check is claimed here.

Documentation-only review covers correctness, readability, architecture,
security and performance. It is not an implementation/security acceptance pass:

| Finding | Draft disposition / remaining gate |
|---|---|
| Required: input reservation ID was not expressible by the unchanged contract | Corrected: repository assigns the ID; returned request/provenance/limits and later scope binding are explicit. |
| Required: review could imply a proposal-read method or trust a generic stored receipt | Corrected: untrusted candidate plus authoritative repository CAS; require validated review confirmation and preserve uncertainty. |
| Required: positive probes might be confused with execution permission | Corrected: separate synthetic diagnostics; the disabled real gate precedes mutating admission work. |
| Required: signing/clock semantics and unsupported retrieval provenance were ambiguous | Canonical arrays/domains and late-result checks specified; unsupported fetch-failure claim removed; native capability remains unverified. |
| Required before implementation/release | Owner specification/plan/task approvals and existing compiler/Edge, real authority, persistence and hosted acceptance blocks remain open. |
| FYI: performance/security evidence | Only bounded-work requirements and negative test criteria are reviewed; no control functions, load tests or real enforcement exist yet. |

The pre-review content backup is recorded in
`/tmp/opencode/gokeya-ai-controls-spec-review-20261207-kn9cewrd/manifest.json`.
No Critical issue was identified in this document-only review; that cannot rule
out implementation defects. Rollback, if requested, is limited to this new draft
and the four metadata changes after checking for later edits, never application
source or historical T5 evidence. A hash manifest alone is not a content backup.

Official public guidance retrieved 7 December 2026; source inspection is not a
remote project audit or permission to use an API:

- [Supabase changelog index](https://supabase.com/changelog.md): reviewed current
  breaking-change entries, including SDK/CLI generation notices. This spec selects
  no new SDK version or CLI command; do not apply Flutter/CLI upgrades by analogy.
- [JavaScript getUser](https://supabase.com/docs/reference/javascript/auth-getuser):
  current-user server validation differs from trusting client session state.
- [JavaScript getClaims](https://supabase.com/docs/reference/javascript/auth-getclaims):
  verified JWT claims do not by themselves prove current server-side logout state.
- [Advanced Auth guide](https://supabase.com/docs/guides/auth/server-side/advanced-guide):
  distinguishes token signature/expiry verification from current session-ended
  detection; use the actual existing backend authority, not a copied SSR example.
- [Auth sessions](https://supabase.com/docs/guides/auth/sessions): session/token
  lifetime means a signature/expiry check is not an immediate-revocation guarantee.
- [MFA enforcement](https://supabase.com/docs/guides/auth/auth-mfa): AAL enforcement
  belongs in backend authorization, not only a UI gate.
- [RLS authorization caveats](https://supabase.com/docs/guides/database/postgres/row-level-security):
  user metadata can be caller-editable and JWT authorization claims can be stale.
- [Official Node 22 Web Crypto source documentation](https://raw.githubusercontent.com/nodejs/node/v22.x/doc/api/webcrypto.md):
  reference for the later native HMAC signing primitive, not a passed runtime probe
  or a new dependency. Retrieval is recorded in the final report; no failed
  nodejs.org fetch or fallback is claimed. This 22.x branch is not an exact
  installed-version pin; capability/isolation evidence is still required before use.

No direct Supabase SDK API is implemented by this spec. Later real Auth/crypto/
database adapters must recheck current docs against actual resolved versions and
the approved project before their separately authorized work. Do not assume that
`getUser()` alone enforces every account, role, tenant, MFA or revocation policy.

## 12. Boundaries and remaining decisions

**Always:** preserve existing functionality and uncommitted work; deny missing
authority/state; keep agents disabled; use synthetic provenance, finite errors,
explicit units, minimal data and bounded deterministic work; disclose blocked
checks. Preserve all commission, payment, refund, settlement and single-store
commerce rules without importing or changing their implementations.

**Ask first:** approve this specification, then its preservation-aware plan,
tasks and exact file/execution scope in later turns. Separately review contract
amendments, tools/dependencies, real staff capability mapping, production quotas,
consent/retention, key custody, remote inspection/writes and release scope.

**Never:** install tooling implicitly; modify Auth/payment/SQL/client code here;
grant execution through a flag or receipt; send messages; make financial actions,
real model calls or paid fallbacks; switch projects/providers; deploy; claim
mocked authority/CAS proves live enforcement or progress to later agents automatically.

### Review decisions

- Approve or amend the proposed control boundary, three-file source footprint,
  synthetic fixture limits and protected-fingerprint design.
- Confirm that a synthetic policy-eligible result is diagnostic only and that
  all actual agent execution remains disabled until later binding/release gates.
- Keep real Auth/staff mapping, production quota/key/retention choices and
  compiler/hosted acceptance unresolved rather than fabricating working adapters.

**Stop condition:** Save and review this specification. Do not write the
`ai-controls` implementation plan/tasks or source in this turn. The next gate is
owner approval or requested revisions to this draft, not another approval of the
unchanged `ai-contracts` specification.

### Local references

- [Contract specification](SPEC-ai-contracts.md)
- [Preserved contract plan](tasks/plan.md) and [tasks](tasks/todo.md)
- [Project instructions](AGENTS.md), [architecture](docs/ARCHITECTURE.md),
  [schema source inventory](docs/DATABASE_SCHEMA.md) and [stack limits](docs/engineering/STACK.md)
- [Skill routing](docs/engineering/SKILL_TASK_MAP.md) and
  [security checklist](.opencode/skills/gokeya-security-and-privacy/references/security-review.md)
