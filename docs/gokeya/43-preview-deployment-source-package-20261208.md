# Existing preview inspection and new source package — 8 December 2026

## Outcome

**Deployment blocked; no new deployment created.** The owner requested deployment
to the existing staging preview and selected a new complete-source ZIP, preserving
the old archive. The current merchant-header repair remains locally verified and
must not be described as hosted. No production/DNS/project configuration, backend
records, live payments, messaging or AI activation changed.

New source destination:
`/sdcard/Download/gokeya-commerce-complete-20261208-merchant-header.zip`.
The final archive's acceptance evidence is `final-verification.log` and
`final-summary.json` under the evidence directory below; a candidate's pass alone
does not establish final archive integrity. The ZIP contains current source, not
an APK or a runnable installation with credentials/dependencies preconfigured.

Evidence directory:
`/tmp/opencode/gokeya-preview-package-20261208-huafubh2/`.

## Fresh Cloudflare inspection

Read-only `pages_get` and `pages_deployments_list` returned success for the existing
`paxi-commerce-live-test` project through the current connector. No explicit
account ID was supplied; the connector resolved the project. No substitute
account/project was created or selected.

- Project hostname: `paxi-commerce-live-test.pages.dev`.
- Production branch: **main**. It was not deployed or changed.
- Preview branch: **live-test**; alias:
  `https://live-test.paxi-commerce-live-test.pages.dev`.
- Latest/only listed preview: `997ee135-475b-4166-864e-1fb68d372e86`,
  `https://997ee135.paxi-commerce-live-test.pages.dev`, created **26 November 2026**,
  latest deploy stage reported **success**.
- Preview compatibility date: **2026-11-26**.
- Preview `SUPABASE_URL`: `https://ychrpqszowkdaywtfmca.supabase.co`.
  `SUPABASE_ANON_KEY` is configured; its value was not printed or copied into
  source/artifacts. Production environment variables returned empty.
- No Git source type was returned. A Git-trigger operation is not a mechanism to
  upload the current uncommitted local files.

Wrangler **4.168.0** matches the local lockfile and manifest. `wrangler whoami`
returned exit **0** but explicitly says **not authenticated**. That is an access
blocker, not a successful deployment login. Version/auth/help logs are retained.
No interactive login, new credentials, temporary account or installation occurred.

The discovered Pages tools can create a deployment with a manifest of **already
uploaded** content hashes, but expose no Pages asset-upload authorization/upload
operation. No empty-manifest or partial-upload probe was sent. The complete local
output was not submitted to `pages_deployments_create`.

## Hosted request findings — existing deployment only

The default Python `urllib` client received **403** for the five inspected URLs.
The alias diagnostic returned **Cloudflare error 1010**, with CF-Ray
`a668bd9cbb28f345-CDG`. Official guidance identifies browser-signature rejection
and specifically covers default Python clients on `pages.dev`.

Following the documented resolution, a second read-only run used the descriptive
application header `User-Agent: GOKEYA-staging-readiness-check/1.0`; no browser
impersonation or Cloudflare security-setting change was made.

At **03:39:37 UTC on 8 December 2026**, the unchanged deployment returned:

| URL path | Result |
|---|---|
| `/` | **200**, HTML, 6,793 bytes; not a browser journey |
| `/help` | **500**, empty response body |
| `/merchant/workspace/login` | **500**, empty response body |
| `/app.js` | **500**, empty response body |
| `/help-page.js` | **500**, empty response body |

Evidence: `hosted-readback.json`, `hosted-alias-diagnostic.json`,
`hosted-descriptive-agent-readback.json`. The original 403s remain recorded.
These findings block hosted acceptance. They do not establish a source-code root
cause, a successful merchant mount or a newly introduced regression. No hosted
asset/current-source parity could be verified for the failing JavaScript URLs.
No Auth/session, support, checkout or merchant write was attempted.

## Build and packaging checks

The existing `tool/prepare_pages_preview.mjs` executed the existing Functions
build without changing the CLI/framework or compatibility date. It prepared
**176 files / 8,741,943 bytes**. Independent
`tool/verify_pages_preview.py` passed **15/15 checks**, including source/hash
parity, imports, literal assets, routes, private-path exclusions and known local
credential scanning. Evidence: `storefront-prepare.log`,
`storefront-artifact/functions-build.log`, `storefront-verification.json`.

**This is a storefront-only artifact.** Its preparer does not include
`merchant-dashboard/app.js` or `merchant-dashboard/index.html`. It therefore does
not contain the header fix. The local `/merchant/workspace` mount is not proof
of a corresponding hosted mount. No merchant origin was added to Cloudflare,
no router/mount was silently introduced, and no app was replaced.

Fresh network-denied offline header/portal Auth/cart regression: **29/29 PASS**,
zero skips, exit **0** (`offline-regression.log`). No browser/staging-fixture suite
was invoked in this continuation. Report 42's browser passes remain dated local
evidence, not newly rerun or hosted acceptance. Synthetic release-credential
pattern tests: **10/10 PASS**, exit **0** (`credential-guard-tests.log`).

The pre-documentation candidate archive independently passed **21/21 checks**,
exit **0**, with **713 source files plus manifest**, every entry equal to current
local source at that point (`candidate-verification.log`). The final ZIP is built
after this report/canonical documentation, then checked again independently;
`final-summary.json` records final counts, SHA-256, exact source inventory, required
new repair/AI files, unchanged original archive and baseline-file integrity.

The first supplementary handover assertion incorrectly expected 16 storefront
checks; the actual verifier has 15, all passing. That run returned **17 PASS /
1 FAIL**, exit **1**. Its evidence and initial archive are preserved in
`final-summary-initial-failed.json` and
`initial-package-before-count-correction.zip`. The report/count assertion was
corrected to 15, with no test removal or application-source change. The final
archive is rebuilt after the documentation correction and verified afresh.

### Security and distribution caveat

The existing packager excludes local `.dev.vars`, dependency caches, generated
build output and Git internals. Both packager and independent verifier scan for
known local credential values, private keys, JWT-shaped tokens and configured
provider-secret patterns. No new secret/configuration or credential was created.

**Private handover only:** the complete source intentionally retains existing
documented staging test-account details in fixture documentation/test code.
These are reported by the packager, not misrepresented as absent. Do not publish
this bundle publicly. Passing the configured scanners is not proof that all
possible secret formats, third-party licensing or operational risks were audited.

## Commands and current official references

Executed from the repository root unless stated otherwise:

```sh
# In web/; installed executable only, no npx/download:
./node_modules/.bin/wrangler --version
./node_modules/.bin/wrangler whoami
./node_modules/.bin/wrangler pages deploy --help

node tool/prepare_pages_preview.mjs /tmp/opencode/gokeya-preview-package-20261208-huafubh2/storefront-artifact
python3 tool/verify_pages_preview.py /tmp/opencode/gokeya-preview-package-20261208-huafubh2/storefront-artifact
python3 tool/package_release.py --dry-run
python3 tool/package_release.py --output /tmp/opencode/gokeya-preview-package-20261208-huafubh2/candidate-source.zip
python3 tool/verify_release_package.py /tmp/opencode/gokeya-preview-package-20261208-huafubh2/candidate-source.zip
env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 PYTHONDONTWRITEBYTECODE=1 python3 tool/test_release_credential_guards.py
python3 tool/package_release.py --output /sdcard/Download/gokeya-commerce-complete-20261208-merchant-header.zip
python3 tool/verify_release_package.py /sdcard/Download/gokeya-commerce-complete-20261208-merchant-header.zip
git diff --check
```

The Node regression used `env -i` and throwing socket/TLS/fetch/WebSocket guards
before imports of `tool/test_merchant_header.mjs`,
`tool/test_portal_login_contract.mjs` and `tool/test_cart_validation.mjs`.
Packaging writes only the chosen new archive and evidence; no archive is uploaded.

Official documentation checked **8 December 2026** against installed Wrangler
4.168.0 and existing Pages tooling; no API-generation upgrade:

- [Direct Upload with CI](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/),
  updated **30 November 2026**: prebuilt assets, Pages Edit token/CLI authentication.
- [Cloudflare error 1010](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/),
  updated **24 October 2026**: descriptive client user agent on `pages.dev`.

## Review, rollback and next work

- **Correctness:** no deployment claimed from a build, old deployment status or
  unauthenticated CLI exit code. Merchant omission and hosted failures are explicit.
- **Readability:** dated report separates local build, hosted findings and ZIP
  evidence. Existing incomplete AI plans/tasks are preserved.
- **Architecture:** no new origin/project/mount/Auth/database/payment system.
  **Required:** establish the intended existing merchant deployment target, or
  separately review/approve a hosted mount before claiming merchant deployment.
- **Security:** secrets not printed/embedded; no empty-upload permission probe.
  **Required:** authenticate installed Wrangler securely for the intended account
  with Pages Edit access; never paste tokens into chat/source. The fixture-bearing
  source bundle stays private. No zone/security settings changed to fix 1010.
- **Performance:** one local build; bounded read-only hosted probes; no browser
  process/download loop. This does not establish hosted performance or capacity.

**Required hosted follow-up:** once upload access and merchant topology are settled,
prepare and test the complete approved artifacts, retain the previous immutable
preview URL, deploy only `live-test`, then verify runtime/asset/merchant routes and
source parity. Diagnose the observed hosted 500s; do not assume an upload fixes
them. The production rollback operation must not be used for a preview change.

Only this report plus the three canonical status/test/issue documents change in
this continuation. Application/test source is unchanged. The 699-file baseline
and document backups are in `baseline.json` and `before/docs/`. Roll back only
these new dated document entries after checking for later owner edits; never
reset unrelated work. The previous source ZIP remains at
`/sdcard/Download/gokeya-commerce-complete.zip` and is hash-checked unchanged.
No deployment rollback is needed because no remote mutation occurred.

All seven AI agents remain disabled. Public launch, live payments, native builds,
provider acceptance and previous whole-app/wording failures remain gated. No
subagent, merge, commit, push or later AI phase was initiated.
