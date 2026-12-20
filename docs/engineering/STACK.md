# Verified GOKEYA engineering stack

Inspected 7 December 2026. Local source/manifests and executed version commands only; no remote database, Auth, provider or deployment inspection was performed for this setup.

## Architecture and version evidence

| Area | Observed technology/version | Evidence and limits |
|---|---|---|
| Customer website | Vanilla JavaScript ES modules, existing SPA router, CSS, Pages Functions SSR/SEO | `web/package.json`, `web/app.js`, `web/functions/`; not React, Next.js or Vite |
| Merchant workspace | Separate vanilla ES-module SPA and Pages Functions | `merchant-dashboard/package.json`; separate origin and local port |
| Courier workspace | Routes/modules in existing website | `web/courier-*.js`; not a separate identity or application rewrite |
| Flutter app | `paxi_commerce` version `0.1.0+1`; Dart SDK constraint `>=3.5.0 <4.0.0`; Flutter constraint `>=3.22.0` | `pubspec.yaml`; these are constraints, not installed/resolved SDK versions |
| Flutter architecture | GoRouter `^14.8.1`, Riverpod `^2.6.1`, `supabase_flutter` `^2.8.3`, `http` `^1.3.0` | Feature-oriented `lib/`; no `pubspec.lock` or installed SDK to establish resolution |
| Other Flutter dependencies | `cupertino_icons ^1.0.8`, `image_picker ^1.1.2`, `intl ^0.19.0`, `pdf ^3.10.0`, `printing ^5.13.0`, `share_plus ^10.1.2`, `url_launcher ^6.3.1`, `google_sign_in ^6.2.1`, `shared_preferences ^2.3.2` | Direct `pubspec.yaml` constraints only |
| Flutter tests/lints | Flutter SDK `flutter_test`, `flutter_lints ^5.0.0`, `mocktail ^1.0.4` | Do not assume Mockito, build_runner, package:test, checks, coverage, integration_test or preview packages are declared |
| Backend | Existing Supabase Auth, Postgres/RLS, Storage, TypeScript Edge Functions and SQL migrations/rollbacks/tests | `supabase/`; actual hosted Postgres/Edge runtime versions not inspected |
| Edge SDK imports | `https://esm.sh/@supabase/supabase-js@2` | Major-only remote import in eight source files; not an exact pinned 2.x resolution. No `deno.json`, `deno.lock` or local Supabase config found in inspected source |
| Payments | Existing provider-independent TypeScript engine; Flutterwave and Paystack adapters | `supabase/functions/_shared/payment/`; source presence does not prove active/provider-authorized capability |
| Web tooling | Both web packages declare Wrangler `^4.168.0` | `web/package-lock.json` locks Wrangler `4.168.0`, Miniflare `5.20261123.1-beta`, workerd `1.20261123.1`; merchant package has no separate lock |
| Pages build behavior | Existing `build:functions` scripts use compatibility date `2026-11-26` | No source `wrangler.json`, `wrangler.jsonc` or `wrangler.toml` was found; package scripts are still the current Wrangler-based toolchain |
| Optional web animation | Lenis `1.0.42`, GSAP/ScrollTrigger `3.12.5` CDN URLs | Source in `web/app.js`; no new library needed for skill setup |
| AI | Stage 0 design/proposals only; no Phase 1 agent implementation created in this task | Shared Supabase runtime, mock provider, deterministic Sales fallback and disabled Cloudflare gateway adapter remain the approved design direction, not a deployment |

## Executables actually checked

| Tool | Result |
|---|---|
| OpenCode | `opencode --version`: `opencode v2.3.0` |
| Node/npm | `node --version`: `v22.23.5`; `npm --version`: `10.9.9` |
| Python/Git | `python3 --version`: `3.13.5`; `git --version`: `2.47.3` |
| PostgreSQL client | `psql --version`: `17.12`; client only, not proof of a running server or Supabase schema |
| Supabase CLI | Executable exists, but `supabase --version` exits 1: no matching binary package for `linux-arm64`; usable version unverified |
| Missing toolchain | Flutter, Dart, adb, Gradle, Docker and Deno not found in PATH; Android/iOS runners and `pubspec.lock` absent |
| Cloudflare runtime | Locked package presence is verified; native workerd/Workers runtime execution was not established by package inspection |

No installation, package resolution, SDK upgrade or remote repair was attempted. A broken launcher is not a successful CLI installation.

## Known compatibility and authority limits

- `lib/features/auth/data/auth_repository.dart` uses `GoogleSignIn.instance`, `initialize` and `authenticate`, while the manifest constrains `google_sign_in` to 6.x. The Stage 0 audit identified this API-generation mismatch. It remains untouched; native compilation is blocked.
- Dart's package language version defaults to the SDK lower bound: this package currently targets language 3.5 unless an explicit applicable override is verified. Installing a primary-constructor skill or a newer SDK does not authorize adopting newer syntax or raising the minimum.
- Modern Flutter documentation can describe APIs beyond this repository's declared minimum. Inspect actual resolved SDK/package versions and migration guidance before copying examples.
- The project uses imperative SQL files and an existing rollback directory, but historical remote/local migration parity is unresolved. Do not initialize a new stack, reset, push or replay migrations against staging/production to reconcile it.
- Historical staging totals and provider-disable observations are dated evidence, not current live facts. The approved staging identity remains `ychrpqszowkdaywtfmca`; remote operations require fresh target verification and separate authorization.

## Existing commands, not permission to execute remotely

- In `web/`: `node dev-server.mjs` (port 8788), `npm run build:functions` (local generated output).
- In `merchant-dashboard/`: `node dev-server.mjs` (port 8789), `npm run build:functions`.
- Offline test commands and runtime restrictions: [testing reference](../../.opencode/skills/gokeya-marketplace-engineering/references/testing-patterns.md).
- Project skill verification: `python3 .opencode/skills/gokeya-marketplace-engineering/scripts/verify_skill_system.py` from the repository root.

## Official documentation policy and checked entry points

Retrieved during this setup on 7 December 2026: OpenCode skills/instructions, Cloudflare Pages Functions, Supabase changelog, Flutter breaking changes and Dart language versioning. Retrieve the task-specific current page again when implementing an API/platform-sensitive change; this dated inspection is not perpetual verification.

- OpenCode: <https://opencode.ai/docs/skills/> and <https://opencode.ai/docs/rules/>.
- OpenCode MCP compatibility review: <https://opencode.ai/docs/mcp-servers>, checked 7 December 2026 for the plugin guide's authentication/restart conflict; no connection or configuration action followed.
- Cloudflare: <https://developers.cloudflare.com/pages/functions/>; follow the existing Pages/tooling contract, not new-project migration recommendations.
- Supabase: <https://supabase.com/changelog.md> then relevant official API/security/migration pages for the project's actual SDK generation.
- Flutter: <https://docs.flutter.dev/release/breaking-changes>; migration notes are release-specific, not a reason to upgrade automatically.
- Dart: <https://dart.dev/language/versioning> and <https://dart.dev/changelog>. The older language-evolution page redirected to a deprecated resource; use current versioning/changelog guidance instead.
- Payment work: current official Flutterwave/Paystack API documentation for the exact adapter/version and account capability; no provider request was made here.
