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

## Environment facts (verified)

- Local dev: website `:8788`, merchant dashboard `:8789` (`node dev-server.mjs` in each).
- Staging Supabase project: `ychrpqszowkdaywtfmca`; 71 applied migration records, 61 public tables,
  134 RLS policies, 108 public functions, 4 storage buckets, 7 Edge Functions deployed (checked 2026-12-02).
  Payment migrations `0049`–`0063` are staging-only; production remains untouched and providers stay disabled.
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
- Missing tooling: Flutter, Dart, adb, Gradle, Android/iOS runner, Maestro.
- Cloudflare Pages preview: `997ee135.paxi-commerce-live-test.pages.dev` (no custom domain).
- The repository is **not** a Git repository (no branch/commit history).
- The device filesystem is **full** (108 GB volume at 100 %, ~800 MB free) and the device has
  3.8 GB of RAM under heavy swap load. This causes transient `EAI_AGAIN` / `ECONNABORTED`,
  "Chromium did not start" and dev servers being killed under pressure — environmental, not
  product defects. Free space before large build/capture work.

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
