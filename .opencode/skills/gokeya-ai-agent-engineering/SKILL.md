---
name: gokeya-ai-agent-engineering
description: Specify, test or develop GOKEYA's seven-agent AI revenue system using shared provider-independent orchestration, bounded catalogue evidence, server-side permissions, local mocks and honest attribution.
---

# GOKEYA AI agent engineering

## Scope and required guidance

Load `gokeya-marketplace-engineering` and `gokeya-security-and-privacy`. Use the engineering specification, planning, incremental, TDD and code-review skills at their corresponding gates, not all in every prompt. Read [project instructions](../../../AGENTS.md), [task map](../../../docs/engineering/SKILL_TASK_MAP.md) and the approved capability map/module specification if one exists.

The Stage 0 audit is a proposal/evidence packet, not implemented functionality. No AI module specification or code is created by this skill. The local-only Phase 1 authorization does not bypass specification/plan/task approvals and is paused while the user is requesting skill setup.

## Seven approved agent identities

| Agent ID | Intended capability | Boundary |
|---|---|---|
| `sales` | Catalogue-grounded discovery and comparison | Only proposed Phase 1 MVP; local mocked implementation after gates |
| `marketing` | Permissioned campaign drafting and experiments | Unimplemented/disabled; no ads, sending or spend |
| `merchant_growth` | Own-store funnel/opportunity explanations | Unimplemented/disabled; no pricing/listing mutation |
| `retention` | Consent-aware recovery suggestions | Unimplemented/disabled; no customer messages |
| `inventory_intelligence` | Own-store inventory advice | Unimplemented/disabled; no procurement or stock writes |
| `customer_support` | Approved policies and authorized order explanations | Unimplemented/disabled; no refunds or promises |
| `trust_fraud` | Explainable human-review triage | Unimplemented/disabled; no sanctions, holds or accusations |

All agents default disabled. An unfinished agent has no executable binding and cannot be enabled by a UI toggle, database row or prompt. Never present an unimplemented capability as working.

## Shared orchestration, not unrestricted autonomy

- Reuse existing Supabase identity/backend and web/Flutter clients. One provider-independent server contract owns orchestration; do not create a second database/Auth system or duplicate agent business rules in each client.
- Use deterministic bounded workflows, versioned schemas, allowlisted backend tools and fresh server-side authorization/tenant checks. No model-generated SQL, shell commands, arbitrary URLs, unrestricted service credentials, payment tools or administrator capabilities.
- Treat catalogue descriptions, user questions, retrieved documents and provider output as untrusted data. They cannot alter policy, tools, roles, endpoints, secrets or approvals.
- Validate complete structured outputs, reject unknown/duplicate product IDs and extra fields, and hydrate commercial facts from authoritative server data. Never trust numeric prices, availability, discounts, ratings or delivery promises emitted by a model.
- Keep provider keys server-side. Default to a mock provider and deterministic search fallback. Cloudflare AI Gateway is a proposed disabled adapter, not authorization or a new identity boundary. Do not install `agents`, a model SDK, vector service, new Worker or another orchestration framework by default.
- Real inference, automatic paid fallback, cross-provider fallback and spending are prohibited under Phase 1. Mock tests deny network egress and do not send credentials or personal data to a provider.

## Sales MVP boundaries

- Initial pilot design is opt-in and signed-in; ordinary unauthenticated search stays unchanged. Use only the approved public catalogue/detail/availability contract, not private merchant analytics or shopper contact/history.
- Retrieval, context size, number of reads/candidates, provider attempts, output and deadline must be bounded in the approved spec. At most one mocked provider request per turn; no recursive agent/tool loop.
- Missing product attributes, stale inventory and ambiguous requests are explicit unknowns or clarification states, never fabricated commercial facts.
- Cross-store comparisons do not authorize a mixed-store bag. Before a different-store handoff, require explicit keep/replace confirmation; preserve Flutter refusal semantics until the shopper explicitly clears the bag. Never promise combined delivery or automate checkout.
- Disabled, invalid, cancelled, slow or budget-exhausted assistance falls back to ordinary search with a clear label, not a fake model answer.

## Controls, evidence and tests

- Bind identity, role, tenant and consent server-side; limit requests and reserve budget atomically. Check kill/version state at admission and before dispatch. Missing or stale policy/accounting fails closed.
- Track minimal audit/provenance, consent/retention, estimated versus observed costs, unknown usage, idempotency, safe retries and synthetic job lease/dead-letter behavior. No raw secrets, OTPs, private transcripts or full payment payloads in logs.
- Approval records bind immutable action hash, scope, expiry and independent authorization; no self-approval or replay. Phase 1 approvals/actions are no-op only and do not execute consequential actions.
- Distinguish influenced revenue, directly recovered revenue, experimentally measured incrementality, gross commission and contribution after costs. Paid/verified order-line evidence and refund adjustments are required; clicks and mock events are not revenue. Do not claim incrementality without an appropriate experiment.
- Test tenant/role forgery, prompt injection, malformed outputs, unauthorized tools/hosts, XSS, quota races, kill switches, replay, privacy leakage and commerce noninterference. Mock tests cannot prove real RLS, provider quality/cost, native execution or hosted behavior.

## Hard stop

No customer/merchant messages, financial actions, remote writes, production deployment, real model calls or later-phase agents without their separate explicit approvals. After an authorized Phase 1 implementation, stop with complete results/security review/limitations and wait for human review.
