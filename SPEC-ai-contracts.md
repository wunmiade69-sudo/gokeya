# Specification: ai-contracts

- **Initiative:** GOKEYA AI Revenue Engine, Phase 1
- **Module:** `ai-contracts`
- **Status:** Owner-approved specification; T0–T5 local/mock handover review accepted under the latest continuation. Mutation caught; 82/82 recovery tests pass. Type/Edge acceptance remains blocked. Next `ai-controls` specification is an unapproved draft, not an implementation or release approval.
- **Date:** 7 December 2026
- **Branch:** `feat/gokeya-ai-phase1`
- **Dependency:** None; first module in the [approved capability map](CAPABILITY-MAP.md).

**Approval record, 7 December 2026:** The owner's “yeah” approved this
specification. The later “continue the remaining phases” was accepted, with the
narrower scope stated in the conversation, as permission to execute the saved
`ai-contracts` plan/tasks and four-file local/mock scope. This administrative
status correction changes no requirements and grants no later-module, remote,
inference or release approval. Draft/proposal wording below records the original
specification stage; current progress and review gates are in `tasks/plan.md`.

The previous all-agent continuation was accepted before T3 writes as permission
beyond Checkpoint A into T3–T4, with the local/mock restriction restated. Public
and evidence contracts pass 82/82 isolated tests. The subsequent “approved
continue” accepted Checkpoint B before T5. A temporary principal-binding mutation
was caught by test 67 (81 pass / 1 fail, expected exit 1); the copy was restored
exactly, repository source remained unchanged and normal recovery passed 82/82,
exit 0. Entry syntax passed, exit 0. This is not an executable agent,
compiler/Edge acceptance or completion of Phase 1–3. The latest **“It is good
continue with it”** accepts the documented local-only handover review and permits
drafting the next [ai-controls specification](SPEC-ai-controls.md) only. That
draft remains unapproved; blocked type/Edge checks and later-module/release gates
remain open. No approved requirement changed. Exact evidence and final integrity
status are in the preserved plan.

## 1. Objective and users

Define a small, provider-independent, versioned contract layer for the later AI
controls, runtime, local repositories, Sales assistant and existing web/Flutter
clients. Server and client implementers must be able to distinguish untrusted
input, verified authority, catalogue evidence, mock output and display data.

Success means executable pure validation of synthetic fixtures and documented
interface guarantees, not a functioning AI endpoint, an active agent, a secure
database deployment or evidence of revenue growth.

### Assumptions submitted for review

1. The previous local/mock-only approval remains the complete Phase 1 scope.
   The newly verified MCP connection changes access evidence, not permissions.
2. Initial Sales assistance is signed-in and opt-in. Ordinary anonymous search
   remains unchanged; a client checkbox is not proof of server-verified consent.
3. No new validation library, framework, model SDK or package is needed. Use
   pure TypeScript and the existing Node test/assert approach.
4. Version 1 uses complete JSON documents, not streamed partial model output.
5. Numeric bounds below are proposed local fixture defaults for this review,
   not approved production quotas, provider limits or performance measurements.

## 2. Scope and ownership

### Included in this module

- Version 1 wire types, internal-only types and pure strict validators.
- Stable identities for all seven agents and non-executable capability metadata.
- Request, response, catalogue evidence, provider and allowlisted-tool contracts.
- Repository interfaces covering policy snapshots, reservations, replay,
  minimal audit, usage, no-op approvals and synthetic job receipts.
- Synthetic fixtures and behavioral tests against the actual exported validators.
- Explicit boundary documentation for unknown, stale, denied and malformed data.

### Excluded; owned by later modules

| Owner | Not implemented here |
|---|---|
| `ai-controls` | Session verification, account/role/tenant decisions, consent enforcement, enablement, kill switches, quotas, atomic accounting and approval transitions. |
| `ai-runtime` | Dispatch, retrieval execution, provider adapters, cancellation, tool execution and orchestration. |
| `ai-local-persistence` | Tables, SQL, migrations, RLS/grants, database adapters and retention execution. |
| `ai-job-foundation` | Job claiming, lease execution, scheduling, retries and dead-letter processing. |
| `ai-sales` | Ranking workflows, current fact hydration and cart handoff behavior. |
| `ai-attribution` | Attribution allocation, experiments, refund adjustments and reporting calculations. |
| Client modules | Web/Flutter models, UI, navigation and administrative screens. |

No migration, Edge Function entry point, provider transport, application route,
Auth change, financial change or client integration is part of `ai-contracts`.

## 3. Existing stack and source evidence

- Backend source uses TypeScript under `supabase/functions/`. Existing Supabase
  JS imports specify major `@2`, not an exact resolved version. This module
  imports no Supabase SDK and does not alter that dependency.
- The website and merchant workspace are separate vanilla ES-module SPAs with
  Pages Functions. `web/package.json` declares Wrangler `^4.168.0`; its existing
  lock records `4.168.0`. Neither package supplies a root test command.
- Flutter declares Dart `>=3.5.0 <4.0.0`, Flutter `>=3.22.0`, Riverpod `^2.6.1`,
  GoRouter `^14.8.1` and `supabase_flutter ^2.8.3`. These are constraints;
  resolved dependencies and native execution are not established.
- Node `v22.23.5`, Python `3.13.5` and availability of Node's
  `stripTypeScriptTypes` were checked on 7 December 2026. Existing
  `tool/test_flutterwave_adapter_contract.mjs` demonstrates loading actual TS
  source with synthetic external boundaries. Stripping types is not type checking.
- `supabase/functions/_shared/payment/types.ts` supplies the nearby TypeScript
  style reference; it must not be imported to gain payment capabilities or edited.
- Local migration source `0043_product_discovery_facets.sql` defines the public
  catalogue's product/merchant UUIDs, kobo prices, moderated listing filters and
  review projection. `20261205173851_public_catalog_moderation.sql` defines public
  detail/storefront projections and their differing stock behavior. These are
  source observations, not a fresh audit of deployed definitions.
- Some public storefront fields include contact details. Public availability
  alone does not make a field appropriate AI context: exclude contact fields.

No platform-sensitive API implementation is introduced by this specification.
Before later adapter/Auth/SQL work, check current official documentation and
changelog against actual package/runtime versions and record that evidence.
Do not copy a newer SDK recipe or upgrade dependencies implicitly.

## 4. Versioning and validation rules

- Every wire envelope has integer `version: 1`. Unknown versions are rejected;
  no silent coercion, downgrade, best-effort parsing or runtime schema invention.
- Use explicit discriminated unions, finite enums and field allowlists. Reject
  unknown keys at every nested level; do not pass through arbitrary metadata.
- Numbers must have the required range and be finite; counts and minor-unit
  amounts must be safe integers. Reject numeric strings, `NaN` and infinity.
- Measure text/body limits in UTF-8 bytes, not JavaScript string length. Measure
  transport size before parsing and the complete serialized provider context
  before dispatch. The pure validator also checks already-parsed values.
- UUIDs, timestamps, idempotency keys and digests have explicit formats. Use
  canonical UUID text, UTC timestamps and bounded ASCII keys; no arbitrary URLs.
- Required fields remain required. Unknown/missing prices or attributes are
  represented explicitly, never invented defaults such as zero price or stock.
- Validators return a typed safe result or at most eight code/path errors,
  with each path at most 128 UTF-8 bytes. Paths use known schema names or a
  fixed unknown-field marker, never arbitrary caller key names. Do not return
  the offending raw value, provider body, stack trace or credential.
- Public JSON validation does not authenticate a caller. Internal context must
  be constructed by a separately verified server adapter, never by casting a
  request or trusting user-editable role metadata.

## 5. Agent and enablement contracts

The exact agent IDs are `sales`, `marketing`, `merchant_growth`, `retention`,
`inventory_intelligence`, `customer_support` and `trust_fraud`.

All definitions have disabled defaults. Only `sales` is a Phase 1 implementation
candidate. The other six have no executable binding; accepting a definition
does not make it executable. This module itself implements no agent.

Effective execution requires a code-owned implementation binding plus current
server authorization, consent, approved environment, enabled global/agent policy,
fresh policy version and available limits/budget. `ai-controls` owns that
decision; `ai-runtime` owns dispatch. A UI switch, model output, client role or
database flag cannot replace these conditions. Missing state fails closed.

## 6. Requests, responses and trust separation

### 6.1 Public Sales request

Exact fields: `version`, `agent`, `question`, `idempotency_key`.

- `agent` is `sales`; other known agents return a safe unsupported-agent result.
- `question` is nonblank untrusted text, within the bound in section 7. Do not
  normalize two materially different questions into the same replay identity.
- `idempotency_key` is 16–64 ASCII characters from letters, digits, `_` and `-`.
- Reject caller-supplied identity, role, tenant, merchant scope, consent proof,
  provider/model/host, system prompt, tools, budget, prices and enablement fields.
- Request IDs, verified principal/scope and the immutable replay digest are
  assigned/bound server-side by later modules. Raw credentials never enter this DTO.

### 6.2 Internal authority and evidence

Keep separately named internal interfaces for verified principal/account state,
server-derived scope/capabilities, AAL, consent evidence, environment, policy
epoch and deadline. These are not exported as client-writable wire schemas.
Active roles and merchant scope must later come from existing backend authority;
merchant ownership uses `merchants.owner_user_id`, not a guessed `user_id` column.
Private staff controls require fresh capability checks and AAL2.

Catalogue candidates carry server-supplied product/merchant UUIDs, bounded public
name/description/category, source reference, capture time and explicit field
availability. Unknown product specifications remain unknown. Do not include
shopper history, contact details, private merchant analytics, orders, OTPs,
KYC, precise location, credentials or payment payloads.

Model-facing context contains only the allowed public text and opaque candidate
references. It carries no authority, executable tool definition or authoritative
commercial claim. Treat every catalogue string as untrusted instructions-as-data.

### 6.3 Mock provider result

The provider interface returns a versioned choice among recommendations,
clarification or no-match. Recommendation choices contain candidate references
and finite reason codes, not prices, stock quantities, ratings, delivery claims,
links, HTML, SQL, commands, role decisions or arbitrary tool calls.

Proposed reason vocabulary: `query_match`, `category_match`, `budget_match`,
`attribute_match`. A reason is only a suggestion: the Sales owner verifies it
against authorized facts before display. Clarification uses `category`,
`budget` or `attribute` keys with server-owned copy, not unchecked model prose.

Reject unknown/duplicate candidates and extra fields, even in otherwise valid
JSON. Invalid output cannot be partially salvaged into a recommendation.
The provider interface is injectable and network-free here; no live adapter is
constructed and no paid/cross-provider fallback is possible in this module.

### 6.4 Public result

Common fields: `version`, server `request_id`, `kind`, `source`, `synthetic`.
Use exact variants for recommendations, clarification, search fallback and error.
`source` is `mock`, `search` or `none`; a deterministic result never claims to be
a real model answer. All fixture outcomes are marked synthetic.

Recommendation display facts come only from fresh authorized server hydration:
product/merchant IDs, names, known currency and safe-integer `price_kobo` and
nullable `sale_price_kobo`, with explicit availability/evidence timestamps.
Never derive currency from a provider or invent one when authority is missing.
Client links are later built by existing internal routing, not accepted from a
model. Missing/stale/withdrawn products cannot remain display-ready.

Fallback/error variants use finite codes and server-owned `message_key` values.
Their product arrays, where present, still require authorized search evidence.
Examples of safe codes: `INVALID_REQUEST`, `UNSUPPORTED_VERSION`,
`UNSUPPORTED_AGENT`, `UNAUTHENTICATED`, `FORBIDDEN`, `CONSENT_REQUIRED`,
`DISABLED`, `POLICY_UNAVAILABLE`, `LIMIT_EXCEEDED`, `BUDGET_UNAVAILABLE`,
`DEADLINE_EXCEEDED`, `CANCELLED`, `INVALID_PROVIDER_OUTPUT`, `NO_MATCH`,
`IDEMPOTENCY_CONFLICT`. Do not include raw upstream errors or imply automatic
retry. Unauthenticated/forbidden responses disclose no private context.

| `kind` | Variant fields in addition to the common fields | Allowed `source` |
|---|---|---|
| `recommendations` | `products`: one to four validated display products | `mock` or `search` |
| `clarification` | `clarification_key`: `category`, `budget` or `attribute`; `message_key` | `mock` |
| `fallback` | `code`, `message_key`, `products`: zero to four validated search products | `search` |
| `error` | `code`, `message_key`; no products or internal context | `none` |

The display-product projection contains only `product_id`, `merchant_id`,
`name`, `store_name`, `currency`, `price_kobo`, `sale_price_kobo`,
`verified_reason_codes` and `evidence`. Evidence contains only the public source
reference, captured/verified timestamps and a verified-available marker. No
unknown or unavailable product can claim that marker. Each product name and
store name is at most 160 UTF-8 bytes; the response remains within its total
byte cap. Price/currency validation does not replace current-price authority.

Each variant rejects fields belonging to another variant. A search failure is
an error, not a fallback pretending to have search evidence. Message keys come
from a fixed versioned server dictionary; validation never accepts arbitrary
copy, HTML or unknown localization keys.

## 7. Proposed local limits

| Boundary | Version 1 fixture maximum | Enforcement owner |
|---|---|---|
| Raw client JSON body | 16 KiB | Future ingress before parsing; validator after parsing |
| Question | 2 KiB UTF-8 | Contract validator |
| Candidate set | 24 unique products | Catalogue boundary and validator |
| Candidate name / description | 160 / 512 UTF-8 bytes | Catalogue projection and validator |
| Complete serialized mock-provider input | 16 KiB, including instructions and candidates | Runtime admission, with shared limit contract |
| Mock-provider output / public response | 8 KiB / 32 KiB | Bounded reader/serialization and validators |
| Returned recommendations | 4 unique candidates | Provider/result validators |
| Catalogue reads per turn | 5 total, including hydration | Runtime; e.g. one search plus four detail reads |
| Provider attempts per turn | 1 mocked attempt, no recursion/retry | Runtime |
| Simulated output usage ceiling | 512 tokens | Mock usage contract; bytes are not assumed to equal tokens |
| End-to-end deadline | 15,000 ms, including fallback/hydration | Runtime using an injected clock |

Exact limits and one-over-limit Unicode cases must be tested. Text truncation is
permitted only in the controlled catalogue projection, with explicit truncation
metadata and valid Unicode; it cannot turn missing evidence into a known fact.
An oversized client/provider document is rejected, not silently cut into JSON.
These maxima do not promise that all 24 products always fit the context budget.
Unknown real tokenizer/usage accounting cannot authorize real dispatch.

## 8. Tools and repository boundary contracts

### Tools

Define only logical read capabilities for catalogue search and product detail/
availability projection. They adapt existing approved catalogue contracts;
an availability projection is not a new RPC or permission to read inventory
tables. Tool arguments and outputs are strict bounded DTOs.

No generic SQL, arbitrary HTTP, shell, browser, messaging, administrator,
checkout, stock, payment, refund or settlement capability exists. A model cannot
select tools. The deterministic runtime will choose from a code allowlist.

### Repository interfaces; no storage implementation

| Interface responsibility | Required semantic guarantee for later implementers |
|---|---|
| Read policy/consent snapshot | Derived principal/scope, environment, epoch, freshness and unavailable state are explicit; no permissive default. |
| Reserve/settle usage | Atomic all-scope reservation; distinguish reserved, known, unknown, released and rejected states; integer units and currency/denomination explicit. No real spend in Phase 1. |
| Claim/replay request | Scope by environment + verified principal + agent + idempotency key; immutable request digest; matching replay or conflict; no cross-principal result leakage. |
| Append safe audit/provenance | Append-only minimal request IDs, agent/version, scope reference, policy epoch, timestamps, safe outcome and synthetic marker; no raw questions, transcripts or secrets. |
| No-op approval receipt | Immutable typed action/scope/hash, proposer, independent reviewer, expiry and policy version; never an executable commercial instruction. |
| Synthetic job receipt | Event identity, idempotency scope, lease token/deadline, attempt count and finite state; no arbitrary payload executor. |

Define success/conflict/unavailable unions instead of boolean success. Interfaces
must support atomic compare-and-set/claim semantics, not require unsafe separate
read-then-write calls. Defining these guarantees does not prove a database,
distributed lock, budget reservation or lease implementation satisfies them.

Cancellation, ambiguous provider timeout and unknown usage are explicit outcomes;
they do not authorize a replay or reservation release that assumes no charge.
Private replay fingerprints must not become public hashes of raw questions;
the later controls/persistence design must supply an appropriate protected
fingerprint without introducing a new secret into client contracts.

Base evidence/usage envelopes separate synthetic from observed events, estimated
from observed costs, and unknown from zero. They do not calculate attributed or
incremental revenue. Those definitions and refund/allocation rules belong to
`ai-attribution`; no mock event is actual revenue or a verified payment.

## 9. Proposed implementation footprint

These four paths are proposals for the later module plan, not files created by
this specification. The final scope/file list still requires owner approval.

```text
supabase/functions/_shared/ai/contracts.ts       types, constants, static definitions
supabase/functions/_shared/ai/validation.ts      pure strict decoders; no external I/O
tool/test_ai_contracts.mjs                       behavioral validator/interface fixtures
tool/fixtures/ai-contracts.json                 synthetic valid/invalid examples
```

Do not alter existing application files, manifests, locks, payment source,
Auth/session source, database source or technical identifiers for this module.
No `tasks/plan.md` or `tasks/todo.md` is created during this specification turn.
Later module planning must preserve any incomplete existing plan.

## 10. Code style and commands

Mirror nearby backend TypeScript: named exports, single quotes, two-space
indentation, explicit interfaces/discriminated unions and no `any` coercion at
trust boundaries. The following is illustrative specification text, not source:

```ts
export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: 'INVALID_REQUEST'; paths: string[] }

export interface SalesRequestV1 {
  version: 1
  agent: 'sales'
  question: string
  idempotency_key: string
}
```

Keep test style consistent with existing ES modules: `node:assert/strict` and
`node:test`, deterministic synthetic inputs, no environment credentials.
Do not use dynamic execution of provider text. Load real TS exports through
the existing Node stripping approach; only import resolution may be adapted.

| Command from repository root | Status and purpose |
|---|---|
| `git diff --check` | Available now; formatting check only. |
| `python3 .opencode/skills/gokeya-marketplace-engineering/scripts/verify_skill_system.py` | Existing static instruction/reference check, not an AI behavior test. |
| `node --check tool/test_ai_contracts.mjs` | Future, after approved implementation creates the test file. |
| `node --test tool/test_ai_contracts.mjs` | Future focused contract suite; must install deny-network guards before loading implementation and sanitize inherited credentials. |

This module has no application build/dev command. Do not start web servers,
Wrangler builds or staging/browser runners to verify a pure contract layer.
Type stripping is not a TypeScript/Edge runtime check. Flutter/Dart, Deno and
an isolated Supabase SQL environment remain unverified/unavailable according to
the dated stack record; recheck before their separately scoped implementation.
Do not download a runner or dependency to hide a blocked check.

## 11. Testing and acceptance evidence

Implementation follows observable RED → GREEN → REFACTOR in a later approved
turn. Install network-denial guards before module imports and deny external
network at the test-process boundary; faking only `fetch` is not complete egress
isolation. If process-level isolation cannot be established, report that limit
and block broader transport/runtime acceptance rather than claim full isolation.
Use no remote DSN, real session or provider credential. Do not run browser
fixtures or SQL under this module's tests.

Required behavioral classes:

1. Valid request/result variants round-trip; all seven identity strings are
   exact; six later agents and unsupported versions cannot become executable.
2. Missing, mistyped and extra nested fields, malformed IDs/timestamps,
   oversized bodies and exact/over-limit UTF-8 text are rejected without coercion.
3. Provider-controlled identity, tenant, URL, tool, price, availability and extra
   metadata fields fail validation. Unknown/duplicate candidate references are
   refused against an injected authorized candidate set. Injection strings
   remain inert data, not policy. These tests establish schema/reference checks;
   semantic reason verification and current evidence hydration remain Sales work.
4. Public errors/audit fixtures contain no raw credentials, private context,
   arbitrary provider prose, request text or cross-principal replay material.
5. Synthetic/observed and known/unknown usage remain distinguishable. Invalid
   money/count ranges and fabricated zero usage are refused where unknown is
   required. Typed conflicts/unavailability cannot decode as success.
6. Importing contracts/validators performs no network, environment-secret read,
   file mutation, registration, provider dispatch or agent activation.
7. A deliberate relevant validator mutation makes a focused test fail; restore
   only that exact mutation and rerun. Record commands and actual outcomes.

Validators prove shape/boundary behavior only. Authorization, tenant enforcement,
concurrency, SQL/RLS/grants, job delivery, provider quality/cost, browser journeys,
native execution and genuine revenue require their owners' later evidence.
Do not label these checks passed from a type declaration or mocked receipt.

Historical Stage 0 results remain historical: 12 passing/one failing offline
suite and 178/179 TAP tests. The known plain-language assertion failure is not
reclassified, fixed or rerun by this specification.

## 12. Boundaries and review gates

**Always:** preserve existing systems and uncommitted work; keep agents disabled;
validate untrusted data; minimize public/AI context; report real evidence and
blocked checks; preserve commerce invariants in the capability map. Review
correctness, readability, architecture, security and performance.

**Ask first:** approve this specification, then the module plan/tasks and final
file/migration/execution scope before coding. Ask separately for dependencies,
architecture changes, remote inspection beyond identity, remote writes,
staging fixtures, real inference, provider/data-processing terms, spending or
deployment. An OAuth connection is not any of these approvals.

**Never:** replace Auth/database/payment systems; modify payment, commission,
refund or settlement logic; expose secrets/PII; implement autonomous financial
or messaging tools; silently switch projects/providers/stores; enable unfinished
agents; run model calls or remote database operations in this local scope;
claim acceptance from missing tests or progress to later phases automatically.

### Acceptance checklist for the later module implementation

- [x] Owner approved this spec in a subsequent turn.
- [x] Plan/tasks and exact local/mock implementation scope accepted under the
  continuation instruction before source writes; Checkpoints A/B remain separate.
- [x] Real exported validators meet all behavioral classes above with recorded
  RED/GREEN and mutation evidence, not source-keyword assertions alone.
- [x] No new dependencies, remote calls, schema changes, client changes or
  commercial effects; runtime/agent defaults remain disabled.
- [x] Existing application/skill work preserved, security findings classified,
  blocked type/runtime/native/database checks identified, rollback documented.

## 13. Open decisions and stop condition

- Owner approval of the version 1 fields, four-result limit, bounded local limits
  and strict reason/clarification vocabulary is recorded above; no reapproval of
  this unchanged specification is requested.
- The protected replay-fingerprint mechanism, concrete staff capability mapping,
  persistent reservation semantics and retention execution are intentionally
  deferred to their owning modules, not silently selected here.
- Production quotas, provider/model choices and real-data policies remain
  unapproved. Local/mock acceptance cannot settle those questions.

**Current stop condition:** Specification, initial implementation-plan and both
checkpoint approvals are recorded; the T5 final integrity report passed and its
local-only handover review is accepted under the latest continuation. Typed/Edge
acceptance remains explicitly blocked. Stop for owner review of the new
[ai-controls draft](SPEC-ai-controls.md); no controls plan/tasks or source have
been written. No merge, release, executable agent or initiative completion is
implied. Preserve the contract plan and observe the next module's separate gates.

## References

- [Approved capability map](CAPABILITY-MAP.md)
- [Project instructions](AGENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Stack and toolchain limitations](docs/engineering/STACK.md)
- [Workflow routing](docs/engineering/SKILL_TASK_MAP.md)
- [AI engineering guidance](.opencode/skills/gokeya-ai-agent-engineering/SKILL.md)
- [Testing boundaries](.opencode/skills/gokeya-marketplace-engineering/references/testing-patterns.md)
- [Security checklist](.opencode/skills/gokeya-security-and-privacy/references/security-review.md)
