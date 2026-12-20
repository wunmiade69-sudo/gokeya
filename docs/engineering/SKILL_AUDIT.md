# GOKEYA installed-skill audit — 7 December 2026

## Scope and result

This is a local installation/reference/compatibility audit, not a deployment or runtime-readiness certificate. No additional vendor collection, package, service or SDK was installed. The five requested project skills were created and successfully loaded with OpenCode's native `skill` tool.

The initial filesystem audit read and hashed **67 SKILL.md files and 306 supporting files**. Runtime verification then exposed the active Supabase plugin's three skill directories, including two mirrored packages. With the five project skills, the final inventory covers **75 physical SKILL.md files, 73 unique local skill IDs and 350 supporting files**. Three built-ins have runtime-provided bodies rather than local SKILL.md files.

The local registry returned **70 unique active skills**: 61 existing filesystem skills, five project skills, one additional plugin guide and three built-ins. Six Codex-only skills were audited but are not exposed in that OpenCode registry. Two plugin copies are deduplicated by the runtime; they are not additional capabilities.

Evidence:

- [Complete file/hash/reference inventory](skill-inventory-20261207.json).
- [Sanitized registry metadata/body hashes](skill-registry-20261207.json).
- [Stack, versions and toolchain limits](STACK.md).
- [Task routing and conflict rules](SKILL_TASK_MAP.md).
- [Executed checks and security review](SKILL_VERIFICATION.md).

Every discovered directory in the normal skill roots contained a SKILL.md or a nested system skill. The active plugin root was inspected separately. Original files in the 67-skill/306-resource inventory remain byte-identical. Binary resources were hashed, not executed or visually certified. Markdown/reference checks are heuristic and were classified below; mere file presence is not proof a recipe runs.

## A. Existing skills verified present and registered

All IDs in this section had nonempty descriptions and bodies in the local runtime registry. This verifies installation/discovery, not successful execution of every external tool, platform API or example. Requirements and caveats in sections B and F still apply.

### Cloudflare and related platform guidance — 23

```text
agents-sdk
artifacts
basin
cf-cli
cloudflare
cloudflare-app-bootstrap
cloudflare-email-service
cloudflare-one
cloudflare-one-migrations
durable-objects
flagship
frameworks-on-cloudflare
gateway-workers
k2
nextjs-on-cloudflare
sandbox-migrate-to-next
sandbox-next
sandbox-stable
turnstile-spin
workers-best-practices
workers-development
workers-profiling
wrangler
```

### Dart — 15

```text
dart-add-unit-test
dart-build-cli-app
dart-collect-coverage
dart-fix-runtime-errors
dart-generate-test-mocks
dart-migrate-to-checks-package
dart-resolve-package-conflicts
dart-run-static-analysis
dart-setup-ffi-assets
dart-use-doc-examples
dart-use-ffigen
dart-use-path-package
dart-use-pattern-matching
dart-use-primary-constructors
dart-write-documentation
```

### Flutter — 10

```text
flutter-add-integration-test
flutter-add-widget-preview
flutter-add-widget-test
flutter-apply-architecture-best-practices
flutter-build-responsive-layout
flutter-fix-layout-issues
flutter-implement-json-serialization
flutter-setup-declarative-routing
flutter-setup-localization
flutter-use-http-package
```

### Supabase — 2; design/web review — 3

```text
supabase
supabase-postgres-best-practices
frontend-design
web-design-guidelines
web-perf
```

These 53 skills are in `/root/.agents/skills/`. Source/provider labels and local content were inspected, but publisher authenticity and the safety of every future installation/recipe are not certified by a hash inventory.

### Engineering workflows — 5

```text
code-review-and-quality
incremental-implementation
planning-and-task-breakdown
spec-driven-development
test-driven-development
```

Located in `/root/.opencode/skills/`. All five bodies load; four have missing supporting-reference dependencies, detailed below. They must not be described as completely self-contained installations.

### Other global skills — 3

```text
android-apk-builder
telegram-mini-app
ton-connect-web3
```

Located in `/root/.config/opencode/skills/`. Android guidance does not replace Flutter; Telegram and TON/Web3 are unrelated to the current GOKEYA scope and remain unloaded for product work.

### Plugin-provided guide — 1; built-ins — 3

```text
opencode-supabase-guide
opencode
report
browser
```

The guide is in the active `opencode-supabase` plugin cache; its exact path and hash are in the inventory. `opencode`, `report` and `browser` are runtime-provided `skill://` entries; their bodies were inspected through the registry. No GitHub issue, browser session or Supabase connection was opened. See the version-guidance conflict below.

### Additional Codex-only packages — 6, not OpenCode-registered

```text
create-statusline
imagegen
openai-docs
review-agent
skill-creator
skill-installer
```

Located under `/root/.codex/skills/.system/`; files/references were audited, but these IDs are absent from the queried OpenCode registry. They are not counted as OpenCode-load-verified. No copying, reinstallation, image request or paid API call was attempted.

## B. Missing, incomplete or execution-blocked dependencies

### Genuine missing workflow references

| Skill | Unresolved dependency |
|---|---|
| `code-review-and-quality` | `../../references/security-checklist.md`, `../../references/performance-checklist.md` |
| `incremental-implementation` | `../../references/definition-of-done.md` |
| `planning-and-task-breakdown` | `../../references/definition-of-done.md` |
| `test-driven-development` | `../../references/testing-patterns.md` and its section anchor; `../browser-testing-with-devtools/SKILL.md` |

These missing paths are relative to the installed workflow skill directories. The following referenced companion IDs are absent from both the inspected roots and registry: `security-and-hardening`, `api-and-interface-design`, `context-engineering`, `performance-optimization`, `constraint-driven-development`, `browser-testing-with-devtools`. Some are optional specialist references, not prerequisites for loading the main skill. Their absence still must be reported before a task relies on them.

Project-owned definition-of-done, testing, performance and security checklists were created under the marketplace/security skills. They explicitly supplement local work; they do not repair the original vendor packages, provide every missing specialist skill or certify a browser integration.

### Apparent missing paths that are not broken installations

- `cloudflare` names `references/mcp.md` as a resource of **agents-sdk**; `/root/.agents/skills/agents-sdk/references/mcp.md` exists. It is not a missing Cloudflare resource.
- `dart-use-path-package`'s `./foo/bar`, Flutter preview's `assets/my_image.png`, TDD's `./gradlew`/`./mvnw`, and the skill-creator sample assets/schema/scripts are illustrative project paths, not promised installed files.
- Codex `imagegen` and `openai-docs` supporting documents use paths relative to their skill root. All flagged alternatives exist there. The skill-creator `./assets/` alternative also exists at its skill root. These are path-base false positives, not missing resources.

### Execution and compatibility limits

| Boundary | Verified limitation and action |
|---|---|
| Flutter/Dart/native | Flutter, Dart, adb, Gradle and native runners unavailable; no Flutter lockfile. Skill files exist, but analysis, widgets, devices and APK builds are blocked. |
| Supabase CLI/local SQL | Launcher exists; `supabase --version` exits 1 for missing `linux-arm64` binary. `psql` client runs, but no isolated local Supabase SQL environment is established. No database connection was attempted. |
| Deno/Docker | Unavailable; do not claim Edge or local-stack execution. |
| Cloudflare CLI/runtime | `cf` and global `wrangler` were not on PATH in the command scan. The existing web-local Wrangler package is locked at 4.168.0; preserve package-script tooling. Package presence does not prove native workerd execution. |
| Runtime/browser helpers | Skills may name LSP, DevTools, emulator or browser tools; registry presence is not tool connectivity. No browser/native workflow was run for this instruction-only task. |
| Additional test packages | Mockito, build_runner, checks, coverage, FFI/codegen, integration/preview/localization recipes may require packages not declared by this repository. No package was added or upgraded. |
| Language/API generation | Package language minimum is Dart 3.5. Newer syntax is not automatically available. Existing Google Sign-In 6.x/API-generation mismatch remains untouched and native verification remains blocked. |

## C. Five GOKEYA project skills created and load-verified

| Exact ID | Purpose |
|---|---|
| `gokeya-marketplace-engineering` | Architecture preservation, shared contracts, gated workflow, testing and handover |
| `gokeya-payment-engineering` | Server-authoritative money, original commission/fees/suborders, verified provider states and activation gates |
| `gokeya-ai-agent-engineering` | Seven approved agents, shared provider-independent orchestration, permissions, mocks, usage/cost/attribution and approval boundaries |
| `gokeya-security-and-privacy` | Auth/MFA, tenant isolation, RLS/grants, secrets, privacy, consent and adversarial review |
| `gokeya-brand-and-product-design` | Existing purple/gold identity, accessible UI, honest commerce copy and cross-platform consistency |

Each is at `.opencode/skills/<id>/SKILL.md`. Native loads succeeded for all five; no restart, global configuration edit or eager body import was needed. Four focused supporting references and a standard-library-only verifier/test pair accompany them.

## D. AGENTS.md configuration

The project root [AGENTS.md](../../AGENTS.md) now documents the inspected stack and architecture, task-to-skill routing, separate specification/plan/task gates, current official documentation checks, testing/review/handover, sensitive-file handling and remote approval boundaries. Existing local environment/rollback evidence was updated; old hosted observations are explicitly dated rather than presented as a fresh live check.

The instructions preserve the 5% commission on eligible discounted product subtotal, merchant-paid processing fees, separate delivery, merchant suborders and 48-hour backend-verified-delivery eligibility without automatic payout or custody. They also preserve the seven-agent scope, server-side keys/permissions, no paid fallback or unapproved messages/financial actions/deployment, and disabled unfinished agents. This is guidance, not implementation of those controls.

Global instructions, both connector configurations and all application/source/business-rule files remain unchanged. No broad `instructions` import or new plugin was added.

## E. Skill routing

The complete area/phase map is [SKILL_TASK_MAP.md](SKILL_TASK_MAP.md). Website/Android/backend work starts with marketplace guidance; payment, AI, security and approved design use their corresponding project skill, adding only the task-specific vendor/testing bodies. Architecture and security review are mandatory where relevant; loading a recipe does not grant permission for the actions it describes.

## F. Duplicates and conflicts

1. **Two physical Supabase mirrors:** the plugin also bundles `supabase` and `supabase-postgres-best-practices`. Their SKILL.md bodies are byte-identical to the `/root/.agents/skills/` copies. The complete Postgres supporting-file trees match. The general Supabase trees differ only in `CHANGELOG.md`: the registered copy includes a 0.1.9 entry dated 28 September 2026 that the plugin copy lacks. This is a documentation/version-drift warning, not a difference in the current entrypoint instructions. The registry selected the normal `.agents` paths and exposed one entry per ID. Nothing was deleted or reinstalled.
2. **OpenCode version guidance:** the plugin guide prescribes closing/restarting and terminal `mcp auth`; current V2 guidance describes config reload and user-facing MCP sign-in. Do not follow the older flow or reconnect merely because this skill was inspected. Resolve a separately requested setup using current official V2 documentation. The built-in OpenCode skill also has an internally contradictory same-URL sentence in its version policy; no built-in or plugin body was rewritten.
3. **New-project versus existing architecture:** Cloudflare framework/`cf` defaults and native Android examples must not replace GOKEYA's existing Pages/vanilla-SPA/Wrangler/Flutter architecture. No new framework/service/config was introduced.
4. **Testing/library overlap:** Dart Mockito/build_runner/package:test examples, new-language recipes and generic Flutter architecture guidance do not override declared mocktail/flutter_test, Dart minimum, Riverpod or GoRouter conventions. No automatic dependency/constraint changes.
5. **Visual guidance overlap:** generic frontend design is subordinate to the approved GOKEYA design system for this project; no rebrand or visual redesign occurred.
6. **Database and AI safety:** generic database iteration, project-list setup, Agents SDK or model examples cannot override target verification, existing Auth/SQL/payment boundaries or local/mock-only AI approval. No remote/database/model access was used.
7. **Unrelated/alternative skills:** Sandbox variants, Telegram, TON/Web3 and other unrelated products stay installed but unloaded until specifically needed. Skill metadata naming a model grants no spending/model-switch approval.

The missing upstream references and plugin/version conflicts are recorded, not silently repaired. They do not block discovery of the five new skills; they do block claiming every installed workflow is fully operational or release-ready.
