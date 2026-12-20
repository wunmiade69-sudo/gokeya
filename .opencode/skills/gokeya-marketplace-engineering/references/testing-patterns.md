# GOKEYA testing boundaries

## Discover the actual command

Read the relevant script before execution. There is no root Node package/test runner, and neither web package declares `npm test`. `tool/test_*.mjs` contains both offline checks and real staging/browser workflows: never run every matching file by glob.

Existing offline examples (not automatically executed by loading this reference):

```sh
node tool/test_cart_validation.mjs
node tool/test_auth_security_capabilities.mjs
node tool/test_delivery_role_contract.mjs
node tool/test_merchant_commission.mjs
node tool/test_payment_views.mjs
node tool/test_flutterwave_adapter_contract.mjs
node tool/test_flutterwave_handlers.mjs
node tool/test_plain_language.mjs
```

Confirm side effects first and run in a sanitized environment with network denied for local/mock scope. The Stage 0 plain-language suite had one known source-regex failure; that historical failure remains a failure unless a separately scoped, executed fix proves otherwise. Do not copy old counts as a new run.

## Behavioral tests

- Use Node's existing built-in test/assert patterns and actual implementation exports. Do not merely regex-check that a security keyword appears.
- Cover valid/invalid classes, exact limits and ±1 boundaries, decision-table combinations and legal/illegal state transitions. Use deterministic clocks, fake repositories and stub provider transports only at external boundaries.
- For money, assert integer units, allocation/rounding, merchant ownership, verified status, duplicate/replayed/out-of-order events and concurrency. Never use real provider credentials or money.
- For AI, deny network and assert unauthorized identity/scope, tool/host override, malicious catalogue text, malformed output, quota race, kill, replay and unknown-usage handling. No model calls or fabricated performance/revenue measurements.
- Review test effectiveness by deliberately inverting one relevant condition, observe a focused failure, then restore the exact pre-mutation content and rerun. Never revert unrelated user edits.

## Runtime boundaries

- Local web development: run `node dev-server.mjs` in `web/` or `merchant-dashboard/`. Their default configuration can contact staging; a local port is not proof of offline isolation.
- Local Pages packaging: `npm run build:functions` in the relevant web package uses the existing Wrangler command and writes generated `.wrangler/` output. Inspect installed binary/platform support before running; do not use `npx` to download a replacement.
- Flutter checks, only after an approved compatible SDK/dependency resolution is available: `flutter analyze`, `flutter test`, `dart format --output=none --set-exit-if-changed lib test`. Run the focused test first. Do not run `pub get`, add codegen packages or create platform runners automatically. Native/API compatibility remains unverified without the toolchain.
- SQL tests require an isolated disposable local database with correct Supabase roles/extensions/schema prerequisites; `psql` alone is insufficient. Never default to an environment-provided remote DSN. No migration execution is authorized by this reference.
- Browser runner `tool/run_test_suite.sh` refreshes staging sessions and can seed/remove data. It is not a read-only/offline regression command. Authorized staging runs must use the documented lock and fixture reset rules in `AGENTS.md`; local/mock scope must not invoke it.

Report each command and actual result separately. Distinguish static/source tests, mocks, isolated SQL/runtime execution, browser checks, native/device execution, hosted/provider acceptance and untested boundaries.
