---
name: gokeya-marketplace-engineering
description: Maintain GOKEYA customer, merchant, courier and administrator web or Flutter features, shared backend contracts, and project engineering workflows without replacing working systems.
---

# GOKEYA marketplace engineering

## Load on demand

Use for product engineering in this repository, not unrelated trading, Telegram or Web3 tasks. Read [project instructions](../../../AGENTS.md), [verified stack](../../../docs/engineering/STACK.md) and only the relevant row of the [task map](../../../docs/engineering/SKILL_TASK_MAP.md). Do not load every installed skill.

## Start with evidence

1. Confirm the current request, allowed environment, Git branch and uncommitted work. A skill is guidance, never permission to use a service or spend money.
2. Read the relevant source, nearest tests, `docs/ARCHITECTURE.md` and applicable nested instructions. Confirm paths rather than guessing filenames.
3. Inspect manifests, locks and actual executable versions. Constraints are not resolved versions; client versions are not server versions.
4. Before a version-sensitive change, retrieve the relevant current official documentation and changelog. Record retrieval date, applicable package version and incompatibilities. Do not automatically upgrade to match a recipe.
5. Report missing tools, packages, references or permissions. Do not install additional skills/dependencies, initialize runners or create services without prior reporting and the required approval.

## Preserve the architecture

- Customer web: vanilla ES modules in `web/`, existing SPA router and Pages Functions. Merchant workspace remains a separate SPA/origin in `merchant-dashboard/`. Courier routes stay within the website.
- Flutter: existing feature-oriented `lib/`, GoRouter, Riverpod, repositories and `AppTheme`; do not replace it with native Kotlin/Compose, another state manager or an unrelated sample app.
- Shared authority: the existing Supabase Auth, Postgres/RLS, Storage, Edge Functions and RPC contracts. Do not create another Auth system, database, payment engine or copy backend business rules into clients.
- Preserve technical identifiers, session/cart keys, order references, Android identity/signing and deep links. Preserve approved design, routes and existing functionality.
- GOKEYA is a marketplace under GOKE. Retain the 5% commission on the eligible discounted product subtotal, merchant-paid processing fees and separate delivery charges. Checkout may create multiple merchant suborders. Current shopper bags remain single-store: do not infer mixed-store bag support from the backend order model.
- Payout eligibility follows 48 hours after backend-verified delivery; it is not an automatic payout, escrow or custody authorization. Financial changes require the payment and security skills and explicit task scope.

## Engineering workflow

- For a substantial feature load `spec-driven-development`; approve the capability map first when several independent capabilities are bundled. Save module specifications and stop for human review before planning.
- After specification approval load `planning-and-task-breakdown`; use `tasks/plan.md` and `tasks/todo.md`, never overwrite someone else's incomplete plan. Obtain the plan/task approvals before implementation.
- During multi-file implementation load `incremental-implementation` and `test-driven-development`. Keep slices roughly five files or fewer. Observe a meaningful failing test, minimal change, passing tests and refactor/regression checks.
- Use real core logic with fake external boundaries. No network, production credentials, messages or financial effects in a mocked test.
- Load `code-review-and-quality` before completing a change. Review correctness, readability, architecture, security and performance; security is mandatory, not an optional final polish.
- Follow the project [definition of done](references/definition-of-done.md), [testing boundaries](references/testing-patterns.md) and [performance review](references/performance-review.md). These local references supplement, but do not pretend to repair, missing upstream workflow references.

## Commands and reporting

Use the actual scripts and flags listed in the stack record and testing reference; there is no root `npm test` command. Browser suites can mutate staging and are not offline checks. Check the declared scope before running them.

At handover provide exact changed files, commands/exit results, logs, failed and blocked checks, security findings, rollback instructions and outstanding decisions. Update canonical status/test/issue documents only when the task changes their facts. Never claim a build, deployment, native test or revenue outcome from source inspection or mocks.

For this skill system's static verification, run from the repository root:

```sh
python3 .opencode/skills/gokeya-marketplace-engineering/scripts/verify_skill_system.py
```

## Stop conditions

Stop before production changes, deployment, DNS, payments, messaging, destructive migrations or architectural replacement unless the current task explicitly authorizes the exact action. The AI Phase 1 authorization remains local/mock-only and is paused during instruction/skill setup; no later phase starts automatically.
