# GOKEYA AI Revenue Engine — Phase 1 capability map

## Status and authority

Recorded 7 December 2026 on branch `feat/gokeya-ai-phase1`.
This preserves the nine module IDs, dependencies and build order proposed in
the earlier conversation and followed by the owner's approval of **Phase 1
local implementation and mocked tests only**. Work was subsequently paused for
engineering skill setup. The owner requested resumption on 7 December 2026.
That request does not bypass the module specification, plan/task or final
implementation-scope approval gates.

These are logical boundaries inside the existing repository, not new services,
authentication systems, databases or competing marketplace implementations.

| Module ID | Responsibility | Depends on |
|---|---|---|
| `ai-contracts` | Versioned request, response, tool, repository and evidence contracts; seven-agent capability definitions. | — |
| `ai-controls` | Existing-auth authorization and tenant scope; disabled registry, consent, kill switches, limits, budgets, minimal audit and no-op approvals. | `ai-contracts` |
| `ai-runtime` | Bounded deterministic orchestration, validated tool execution, mock provider and disabled Cloudflare adapter; fail-closed output validation. | `ai-contracts`, `ai-controls` |
| `ai-local-persistence` | Local additive SQL drafts and repository adapters, disabled seeds, RLS/grants and retention tests. No remote application. | `ai-contracts`, `ai-controls` |
| `ai-job-foundation` | Synthetic events only: idempotency, leases, bounded retries and dead letters. No remote scheduling or consequential actions. | `ai-controls`, `ai-runtime` |
| `ai-sales` | Catalogue-grounded discovery/comparison, fresh server-side hydration, deterministic search fallback and shopper-controlled single-store handoff. | `ai-runtime` |
| `ai-attribution` | Evidence contracts and synthetic tests distinguishing influenced, recovered and incremental revenue, gross commission and contribution after costs. | `ai-contracts`, `ai-controls` |
| `ai-sales-clients` | Optional Sales integration in existing customer web and Flutter experiences, preserving navigation, authentication, branding and cart rules. | `ai-sales` |
| `ai-command-centre` | Private administrator web/Flutter foundation for controls and safe operational metadata; unfinished agents cannot be enabled. | `ai-controls`, `ai-runtime`, `ai-job-foundation`, `ai-attribution` |

## Approved build order

1. `ai-contracts`
2. `ai-controls`
3. `ai-runtime`, `ai-local-persistence`, `ai-attribution`
4. `ai-job-foundation`, `ai-sales`
5. `ai-sales-clients`, `ai-command-centre`

Items at the same level have no dependency on each other. This does not authorize
parallel agents, concurrent remote work or skipping a module's approval gates.
Runtime tests use mocked repository boundaries, not a deployed database.

## Module specification index

- `ai-contracts`: [owner-approved specification](SPEC-ai-contracts.md). The owner's
  “yeah” approved it on 7 December 2026. The later continuation instruction was
  accepted for the saved [plan](tasks/plan.md), [tasks](tasks/todo.md) and four-file
  local/mock scope only. The previous all-agent continuation was accepted beyond
  Checkpoint A into T3–T4; the subsequent “approved continue” accepted Checkpoint
  B before T5. The temporary principal-binding mutation was caught (81 pass /
  1 expected fail), the copy was restored exactly and normal recovery passed
  82/82, exit 0; entry syntax also exited 0. T0–T5 local behavioral work is
  accepted for local-only handover review under the latest “It is good continue
  with it”; the T5 final integrity report passed. Type/Edge acceptance remains
  blocked; no merge/release approval or executable agent exists.
- `ai-controls`: [draft specification for owner review](SPEC-ai-controls.md).
  The latest continuation covers this specification only, not its approval,
  plan/tasks or implementation. It proposes deterministic controls with synthetic
  injected boundaries; all seven agents remain disabled/unimplemented.
- The other seven module specifications have not been written or approved.
  There is one approved module specification and one unapproved draft; complete
  later-phase acceptance criteria and release gates remain outstanding.
- This index records conversation approvals; it does not itself approve a plan,
  bypass a remaining checkpoint or authorize later modules or deployment.

## Non-negotiable Phase 1 boundary

- Reuse the existing Supabase identity/backend, vanilla web applications,
  Cloudflare Pages hosting and Flutter architecture.
- Local implementation and synthetic mocked tests only. No real inference,
  provider calls, remote migrations/configuration, deployments, messaging,
  paid services, spending or later-phase agent implementation.
- All seven agents default disabled. Sales is the only Phase 1 agent to receive
  an implementation after its gates; the other six remain unimplemented and
  cannot be enabled through a configuration flag.
- No autonomous checkout, financial action, stock mutation or other
  consequential action. Approvals and jobs are no-op/synthetic only.
- Preserve 5% commission on the eligible discounted product subtotal,
  merchant-paid processing fees, separate delivery charges, merchant suborders,
  verified payment/delivery, refunds and complaint controls. Eligibility starts
  48 hours after backend-verified delivery and never authorizes a payout,
  escrow or custody.
- Cross-store comparison does not authorize mixed-store bags, silent store
  replacement, combined delivery or changes to Flutter's existing refusal rules.
- New dependencies, services, architectural changes and unrelated baseline fixes
  require separate review and approval.

## Connection evidence, not remote-work approval

On 7 December 2026 the primary `supabase.get_project_url()` returned the API URL
for approved GOKEYA project `ychrpqszowkdaywtfmca`. Only project identity was
checked: no SQL, tables, project issues, logs, Auth settings or remote records
were inspected. Authentication does not authorize remote implementation or
establish current schema parity, RLS correctness or hosted readiness.
Reverify the primary target before any separately authorized remote work;
never substitute `supabase-second` or an account-listed project.

## Source and workflow references

- [Project instructions](AGENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Verified stack and limitations](docs/engineering/STACK.md)
- [Skill-to-task routing and gates](docs/engineering/SKILL_TASK_MAP.md)

The earlier Stage 0 packet remains historical proposal/evidence, not deployed
functionality. Its proposed task sequence does not replace the gated plans
required for these modules.
