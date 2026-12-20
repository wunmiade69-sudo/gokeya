# GOKEYA skill-to-task map

Load only the skill bodies needed for the active task, using the native `skill` tool and exact IDs. Read supporting references only when directed/relevant. Installed vendor skills are not permission to change architecture, install packages, contact a remote database or deploy.

## Task routing

| Project area/task | Project skill(s) | Additional on-demand guidance |
|---|---|---|
| Customer/merchant/courier website behavior | `gokeya-marketplace-engineering`; `gokeya-brand-and-product-design` for UI work | `test-driven-development`; `web-design-guidelines` for UX/accessibility audit; `web-perf` for performance; security skill for Auth/data/third-party scripts |
| Flutter Android feature/repository | `gokeya-marketplace-engineering`; brand skill for UI | Select only the relevant Flutter layout, widget-test, HTTP, serialization or routing skill; `dart-run-static-analysis`, `dart-add-unit-test` as applicable, using existing Flutter tests/mocktail |
| Supabase/backend/API | `gokeya-marketplace-engineering`, `gokeya-security-and-privacy` | `supabase`; add `supabase-postgres-best-practices` before SQL/schema/RLS/function/test authoring or query/isolation diagnosis |
| Checkout/payment/webhook/refund/settlement | `gokeya-payment-engineering`, marketplace and security skills | `supabase` and Postgres skill when applicable; TDD and code review; current provider docs; no activation permission |
| AI Sales/shared runtime/admin Command Centre | `gokeya-ai-agent-engineering`, marketplace and security skills; brand skill for UI | Gated workflow skills; Supabase skills for backend/SQL; Cloudflare reference only for the explicitly scoped disabled adapter; no Agents SDK installation by default |
| Auth, staff MFA, tenant isolation, RLS, Storage, KYC/location/privacy | `gokeya-security-and-privacy`; marketplace as needed | `supabase`, Postgres skill for SQL/isolation; `turnstile-spin` only for bot-verification work; do not create a second identity system |
| Approved visual design/copy/accessibility | `gokeya-brand-and-product-design` | `web-design-guidelines`; specific Flutter responsive/layout/widget-test skill; `frontend-design` only for expressly requested new visual work within approved tokens |
| Existing Pages Functions/hosting/tooling | `gokeya-marketplace-engineering`; security skill for config/secrets | `cloudflare`; `wrangler` for existing package-script toolchain, checking its no-config ambiguity against current Pages docs; `workers-development`/`workers-best-practices` only for runtime work |
| Deployment/release/rollback proposal | Marketplace plus security skills; payment/AI skill if affected | `cloudflare`/`wrangler` or `supabase` as relevant; approved target, changed files, tests, credentials, rollback and separate explicit deployment approval |
| Android packaging/signing | Marketplace and security skills | `android-apk-builder` only for relevant build/signing knowledge after the Flutter/Android toolchain exists; never replace Flutter or change ID/key/identity |
| OpenCode skills/instructions/config | `opencode`; marketplace for project constraints | Current official OpenCode documentation; inspect metadata, references and discovery. Do not edit global instructions or connector settings unnecessarily |

## Engineering phase routing

| Phase | Load | Gate |
|---|---|---|
| Substantial feature specification | `spec-driven-development` | Approve capability map if multi-capability, then each module spec; end specification turn before planning |
| Approved-spec planning/task breakdown | `planning-and-task-breakdown` | Reviewed `tasks/plan.md`, then tasks/acceptance/verification; never overwrite an incomplete unrelated plan |
| Multi-file implementation | `incremental-implementation` | Small coherent reversible slices, existing behavior preserved, explicit checkpoints |
| Behavioral change/bug fix | `test-driven-development` | Meaningful RED → GREEN → REFACTOR; real implementation with fake external boundaries |
| Completion/review | `code-review-and-quality` | Correctness, readability, architecture, security and performance; meaningful mutation/negative test evidence when code exists |

These workflows are not a requirement to load all five bodies for a typo or to write product code during instruction setup. Missing upstream references are recorded in the audit; the project's own definition-of-done/testing/security/performance references provide local guidance without silently rewriting global skills.

## Compatibility and conflict rules

- Existing vanilla SPAs/Pages and Flutter/Riverpod/GoRouter/Supabase win over generic examples. `frameworks-on-cloudflare`, `nextjs-on-cloudflare`, native Compose recipes, Firebase examples, new agent frameworks and sample Auth systems do not authorize a migration.
- Cloudflare skills default to `cf` in new/no-config projects; this repository already has Wrangler package scripts, a locked installation and no Wrangler config. Preserve that tooling; do not auto-install `cf`, create a new config or run `cf migrate`.
- `dart-generate-test-mocks` describes Mockito/build_runner; GOKEYA declares mocktail. Prefer the existing boundary/mock approach. `dart-add-unit-test` package:test examples do not authorize a new direct dependency. Coverage/checks/FFI/localization/preview/integration helpers require dependency/SDK review first.
- Primary constructors/new language features may require a newer language version than the repository's 3.5 minimum. Do not change constraints or add experiment flags silently.
- Flutter integration/hot-reload/runtime skills assume SDK/device/MCP capabilities that may be absent. Never invent an LSP, DevTools, emulator, runner or test result.
- Supabase generic local iteration advice must never become remote `execute_sql`, `db push`, reset or account-project switching. Verify actual CLI functionality, flags, environment and target first. Current setup permits no remote database operations.
- The plugin's `opencode-supabase-guide` contains restart/terminal-auth instructions that conflict with current OpenCode V2 guidance. Treat these as a reported compatibility issue, not a reason to reconnect, change projects or rewrite configuration. For a separately requested setup task, check current official V2 instructions first; this task changes no MCP configuration.
- `frontend-design` is not permission to replace the approved purple/gold UI. `sandbox-stable`, `sandbox-next` and `sandbox-migrate-to-next` are alternatives for projects that actually use Sandbox; none applies to GOKEYA by default.
- Telegram, TON/Web3, Basin, K2, Artifacts, Flagship and other unrelated product skills remain installed but unloaded unless a new approved task actually needs them. Do not delete or duplicate them.
- Skill metadata naming a model or a recipe installing a package grants no model selection/spending or installation approval. Missing references/tools must be reported, not automatically repaired.

## Discoverability

Project skills live at `.opencode/skills/<id>/SKILL.md` with clear descriptions; no global configuration or eager `instructions` imports are required. Existing ancestor/global skill locations remain untouched. OpenCode's documented on-demand loader advertises metadata and loads a selected body; it does not automatically load every linked reference.

After a skill/config update, verify discovery using the native skill tool or the local skill registry; if cached metadata is stale use the documented OpenCode reload mechanism. Do not claim runtime loading from filesystem checks alone, and do not restart/reauthenticate remote integrations for a local skill change.

The 7 December 2026 verification successfully loaded all five project skills through the native tool. The local registry also exposes built-in `opencode`, `report` and `browser` skills plus the plugin guide; metadata presence does not prove browser connectivity, GitHub authentication or remote Supabase access. See the [audit](SKILL_AUDIT.md) for the full list and limitations.
