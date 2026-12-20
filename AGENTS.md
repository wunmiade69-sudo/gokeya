<<<<<<< HEAD
# AGENTS.md — GOKEYA shared source of truth

This file is the entry point for any future development agent working on GOKEYA.
GOKEYA is the marketplace product of GOKE. Parent tagline: *Technology That Moves You Forward.*

## Absolute rules (do not violate)

1. Do not rewrite working features. Preserve functionality and existing users.
2. Do not change the Android application ID, signing key, or authentication identity.
3. Do not change production database records or execute destructive migrations.
4. Do not deploy to production, buy domains, or change DNS without explicit owner approval.
5. Do not activate live payments or publish paid ads.
6. Do not fabricate test results, screenshots, accounts, deployments or trademark clearance.
7. Do not create a second authentication system, database project, or payment implementation.
8. Do not rename technical identifiers (`paxi_commerce` package, `com.paxi.commerce` deep link,
   `paxi-*` session/cart keys, `PAXI-` order reference prefix, Supabase table/RPC names).
9. Never trust a frontend role value. Authorization is enforced by Supabase RLS, RPC role/MFA checks.
10. Never expose service-role keys, secrets, keystores or OTP values in client code.
11. Ask for approval before major architectural changes.

## Commerce and AI invariants

- Preserve the existing **5% commission on the eligible discounted product subtotal** and its allocation/rounding rules. Processing fees are merchant-paid; delivery charges are separate.
- A customer checkout can produce multiple merchant suborders. Preserve parent/line/suborder ownership. Current shopper bags remain single-store; do not silently introduce cross-store bags or combined-delivery promises.
- Payout eligibility starts **48 hours after backend-verified delivery** and does not authorize or initiate payout. No unauthorized escrow/custody, live payment activation or financial action.
- Preserve existing verified-payment, refund, complaint, delivery and settlement controls. AI work must not modify payment/commission/refund/settlement logic.
- The seven AI agent IDs are `sales`, `marketing`, `merchant_growth`, `retention`, `inventory_intelligence`, `customer_support`, `trust_fraud`. Use shared provider-independent server orchestration, strict structured outputs, allowlisted backend tools and server-side role/tenant checks; no unrestricted database/payment/admin access or model-generated SQL.
- Keep model keys server-side. Track bounded usage/costs, approvals, privacy/retention, idempotency and genuine revenue attribution; distinguish influenced/recovered/incremental revenue, gross commission and contribution after costs. No automatic paid fallback/spending.
- All AI agents default disabled; unfinished agents cannot be enabled. No customer/merchant messages, financial action, real model calls, remote integration, deployment or later phase without its required explicit approval.
- The current skill/instruction setup is **not** resumption of AI Phase 1 implementation. Previous Phase 1 permission remains local/mock-only and subject to its specification/plan/task review gates.

## Repository map

| Path | Purpose |
|---|---|
| `web/` | Customer website (SPA + Cloudflare Pages Functions SSR) |
| `merchant-dashboard/` | Merchant workspace (standalone SPA, separate origin/port) |
| `lib/` | Flutter Android application source |
| `supabase/` | Migrations, Edge Functions, SQL tests |
| `tool/` | Node/Python test scripts and asset generators |
| `test/` | Flutter unit tests |
| `docs/` | Architecture, schema, design system, status, test results, issues |

## Canonical documents

- `docs/ARCHITECTURE.md` — architecture and shared vs platform-specific boundaries
- `docs/DATABASE_SCHEMA.md` — verified schema, roles, RLS and API surface
- `docs/DESIGN_SYSTEM.md` — approved brand palette, typography and components
- `docs/IMPLEMENTATION_PLAN.md` — phased roadmap with acceptance criteria
- `docs/CURRENT_STATUS.md` — verified feature status
- `docs/TEST_RESULTS.md` — executed tests and evidence
- `docs/KNOWN_ISSUES.md` — verified defects and blockers with severity
- `docs/gokeya/` — rebrand implementation reports and evidence
- `docs/gokeya/28-human-staging-audit.md` — latest shopper/merchant/staff audit scope,
  browser-only payment simulation, executed evidence and verification boundaries
- `docs/engineering/STACK.md` — inspected technology constraints, tool versions and blockers
- `docs/engineering/SKILL_TASK_MAP.md` — on-demand skill routing and conflict resolution
- `docs/engineering/SKILL_AUDIT.md` — complete installed-skill/reference/dependency audit
- `docs/engineering/SKILL_VERIFICATION.md` — executed setup checks and unchanged-source evidence

## Technology and architecture boundaries

- Customer/merchant websites are existing **vanilla JavaScript ES-module SPAs**, not React/Next/Vite projects. Preserve Cloudflare Pages Functions SSR/SEO, separate origins and existing routers; courier routes remain inside the website.
- Flutter uses feature-oriented `lib/`, Material 3, GoRouter `^14.8.1`, Riverpod `^2.6.1`, `supabase_flutter ^2.8.3`, `http ^1.3.0` and existing repositories/theme. `pubspec.yaml` declares Dart `>=3.5.0 <4.0.0`, Flutter `>=3.22.0`, app `0.1.0+1`; no lockfile means resolved package/SDK versions are not established.
- Backend remains the existing Supabase Auth, Postgres/RLS, Storage, Edge Functions/RPCs and migration relationships. Edge source imports Supabase JS major `@2`, not an exact resolved version. Do not create a second database/Auth/payment implementation.
- Web manifests declare Wrangler `^4.168.0`; `web/package-lock.json` locks `4.168.0`. Existing Pages build scripts use compatibility date `2026-11-26`; no source Wrangler config was found. Preserve package-script tooling instead of auto-migrating to a new CLI/framework/Workers architecture.
- Exact source evidence, dependency limits and current toolchain failures live in `docs/engineering/STACK.md`. Do not confuse constraints, lockfile versions, executable versions and hosted server versions.

## On-demand skills: load the relevant bodies, not every skill

Use the native `skill` tool with exact IDs. Read only relevant supporting references. Project skills are in `.opencode/skills/<id>/SKILL.md`; no eager global instruction import is required.

| Task | Required project guidance | Add when relevant |
|---|---|---|
| Marketplace website/Flutter/backend feature | `gokeya-marketplace-engineering` | Specific platform/test skills from the task map |
| Payment/checkout/refund/commission/settlement | `gokeya-payment-engineering`, marketplace and security skills | Supabase/Postgres, TDD, review and exact provider docs |
| AI runtime/Sales/Command Centre | `gokeya-ai-agent-engineering`, marketplace and security skills | Brand for UI; Supabase/Postgres or Cloudflare only for scoped integration work |
| Auth/roles/tenant/RLS/Storage/KYC/location/privacy/secrets | `gokeya-security-and-privacy` | `supabase`, `supabase-postgres-best-practices` for SQL/isolation |
| Approved UI/copy/brand/accessibility | `gokeya-brand-and-product-design` | Web audit/performance or focused Flutter skills |
| Pages/runtime/deployment proposal | Marketplace; security for configuration/release | `cloudflare`, existing-tooling `wrangler`, focused Workers guidance; separate deployment approval |
| OpenCode skills/instructions/configuration | `opencode` | Current official OpenCode documentation and project task map |

For substantial product work, use `spec-driven-development` (capability-map/spec approval), then `planning-and-task-breakdown` (plan/task approval), then `incremental-implementation` plus `test-driven-development` for small behavioral slices. End the specification turn before planning. Use `code-review-and-quality` for the five-axis completion review, including mandatory security review. Preserve any incomplete existing plan.

Follow `docs/engineering/SKILL_TASK_MAP.md` for granular web, Flutter, Dart, backend and integration routing. Generic vendor examples do not authorize new packages, skills, services, framework migrations, deployments, messaging or paid calls. Report missing/broken dependencies first; do not auto-install/upgrade them. Leave unrelated installed skills unloaded.

## Integrations and current official documentation

- Before an API/platform-sensitive change, inspect the actual manifest/lock/executable versions, fetch current official documentation/changelog for that generation, record the check date/source and reconcile breaking changes. Do not copy a newer API into an older constrained SDK or silently raise constraints.
- Cloudflare: preserve existing Pages/tooling; use current Pages/Workers/Wrangler docs for the exact task. Local source describes intent, not current deployed configuration. Any authorized deployed-state inspection must use the actually available permitted tool and intended account/environment. No deployment, DNS or resource creation during skill setup.
- Supabase: load `supabase`; load `supabase-postgres-best-practices` before database SQL/schema/RLS/tests. Check RLS and grants together; preserve existing ownership/capability/MFA checks. Generic migration recipes never authorize remote iteration/reset/push. Freshly verify the actual approved project URL before any separately authorized remote inspection or mutation, especially after server/auth restarts; stop on mismatch. Do not switch connector projects or rewrite connector configuration to work around a mismatch.
- Flutter/Dart: inspect SDK/language minimum and resolved packages before using installed skill examples. Prefer existing `flutter_test`/mocktail patterns; do not add Mockito, build_runner, preview/integration/coverage packages, native runners or new syntax automatically. Preserve app ID/signing/auth identity and GoRouter/Riverpod architecture.
- Payments/AI/messaging: provider credentials remain server-side; mocks do not authorize real requests, service activation or spending. Provider account capabilities and hosted behavior require separate evidence and approval.
- Use task-specific current official docs, not recollection, for limits, security behavior, pricing or changed commands. A local instruction/skill file is not proof of API correctness, legal compliance or account authorization.

## Environment facts (verified)

- Local dev: website `:8788`, merchant dashboard `:8789` (`node dev-server.mjs` in each).
- Staging Supabase project: `ychrpqszowkdaywtfmca`; 71 applied migration records, 61 public tables,
  134 RLS policies, 108 public functions, 4 storage buckets, 7 Edge Functions deployed (checked 2026-12-02).
  That audit recorded payment migrations `0049`–`0063` as staging-only and providers as disabled. Skill setup did not recheck live state or modify staging/production.
- MCP access (reverified 2026-12-04): primary `supabase.get_project_url()` now
  returns `https://ychrpqszowkdaywtfmca.supabase.co`. Its workspace-only override
  is `.opencode/opencode.json`; global configuration was not changed. The
  account-level project list does not include this staging project and must not
  be used to switch away from it. `supabase-second` remains unverified for
  staging. Reverify the primary project URL before SQL/migrations/advisors/logs,
  especially after authentication or server restarts; stop on any mismatch.
- Release package: `python3 tool/package_release.py` → `/sdcard/Download/gokeya-commerce-complete.zip`
  (credential-gated; excludes `node_modules`, `.npm-cache`, build output and both `.dev.vars` files).
  Verify the finished archive independently with `python3 tool/verify_release_package.py`
  (a separate script that does not import the packager).
- Available tooling: Node 22, npm 10, Python 3.13, Chromium (CDP), local Wrangler 4.168.0, Git.
- Missing tooling: Flutter, Dart, adb, Gradle, Docker, Deno, Android/iOS runners, Maestro; Flutter lockfile absent. `psql` runs, but no isolated Supabase SQL runtime is established. Supabase CLI is on PATH but its version command fails for `linux-arm64`; do not treat it as usable or install a replacement automatically.
- Cloudflare Pages preview: `997ee135.paxi-commerce-live-test.pages.dev` (no custom domain).
- Git was initialized locally with owner approval on 7 December 2026, before skill/instruction edits. Baseline tag: `gokeya-before-engineering-skills-20261207`; work branch: `chore/gokeya-engineering-skills`. No remote was added. Credential-bearing/local configuration files were excluded from the baseline, not deleted or rewritten. Preserve unrelated work; inspect status and use explicit reviewed paths, never a destructive blanket reset/clean.
- Resource constraints have caused prior browser/network/server failures. The setup preflight found about 2.08 GB free (not a permanent capacity promise); recheck disk/memory before large downloads/builds/captures. Do not delete user files or blame resource failures on application logic without evidence.

## Testing discipline

Only claim a test as passed when the command was actually executed in this environment.
Blocked tests (Flutter, APK, device, OAuth, payment sandbox, providers) must be reported as blocked.

- Run the browser suites with `tool/run_test_suite.sh` (optionally `tool/run_test_suite.sh <suite>`).
  It runs each suite in isolation, refreshes the staging sessions before each suite, keeps both
  dev servers alive, reclaims orphaned Chromium and allows up to three attempts with separate logs.
  Concurrent agents must serialize browser runs with
  `flock -x /tmp/opencode/gokeya-human-test.lock`; the runner reclaims Chromium globally.
- `tool/test_all_accounts.mjs` is **not idempotent**: apply `supabase/tests/reset_audit_fixtures.sql`
  on staging **before and after** it, otherwise `test_portal_ui_actions` and `test_merchant_flow`
  fail for harness reasons.

The browser-runner instructions above apply only to separately authorized staging tests. They refresh sessions and mutate fixtures; never run them as a local/mock-only or read-only check.

- There is no root `npm test`. Inspect each `tool/test_*.mjs` before running it; do not glob all tests because some contact staging/providers. Use the actual focused offline command, sanitized credentials and denied network for mock scope.
- Follow `.opencode/skills/gokeya-marketplace-engineering/references/testing-patterns.md` and `references/definition-of-done.md` in that skill. Local source/mocks cannot prove SQL/RLS enforcement, native builds, browser journeys, provider acceptance or revenue growth.
- Review correctness, readability, architecture, security and performance. Use the security skill/checklist for sensitive boundaries, negative tenant/role/replay/injection tests and meaningful test-effectiveness checks when code exists. Record failures honestly; do not erase a baseline failure to report green.
- Update relevant architecture/status/test/known-issue documentation when facts change. Handover requires exact changed files, commands/exit results, evidence paths, security findings, limitations, rollback and outstanding approvals. Instruction-only changes require discovery/reference/integrity checks, not invented application-test results.
- Current skill-system verification: `python3 .opencode/skills/gokeya-marketplace-engineering/scripts/verify_skill_system.py`. Audit/report documents describe dated inspection, not blanket runtime readiness.
=======
AGENTS.md placeholder — full content to be pushed in subsequent batches
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
