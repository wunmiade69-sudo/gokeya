# Help & Guides and existing-preview preparation — 7 December 2026

## Outcome and limits

**Help & Guides is implemented and locally verified; nothing in this report was
deployed or enabled remotely.** The target remains the existing Cloudflare Pages
project `paxi-commerce-live-test`, preview branch `live-test`, backed by GOKEYA
staging `ychrpqszowkdaywtfmca`. Production, DNS, payment providers and Auth settings
were not changed. The project is not a Git repository; no commit is claimed.

The owner selected Medusa principles and the existing HTTPS preview earlier.
Those decisions were not re-asked. No Medusa backend, dependency, second Auth
system, database project or payment implementation was introduced. Report 39
remains the record for guarded passkey transport and price-validation work.

## Less crowded screens

- `web/help-page.js` provides seven native, initially collapsed `<details>` topics:
  orders/delivery, payments/refunds, account recovery, passkeys/device security,
  portals/joining links, merchant commission, and privacy/account choices.
- `web/functions/help.js` renders `/help` using the same markup, including without
  client JavaScript. Contextual `?topic=` values are allowlisted, not interpolated.
- Static/SPA headers, mobile menus, footer and account Support now expose Help.
  Direct support remains available. Support's long Quick Help paragraphs became
  short topic links. Its existing `createSupportTicket` handler remains in use;
  stale form errors are cleared when another submission starts.
- The longer biometric explanation moved out of sign-in notices. Essential
  unavailable-passkey, unenforced-new-device-check and MFA warnings remain beside
  the sign-in actions. Destructive account-closure warnings and confirmation
  remain beside that action, not only in Help.
- Existing purple/gold styling, account/recovery, portal MFA, role separation,
  joining links, QR sharing and commerce handlers remain. Merchant commission is
  still **₦10,000 shopper product price / ₦500 merchant fee / ₦9,500 merchant product
  proceeds**, with no automatic shopper surcharge or discount.

## Executed evidence

Evidence root: `/tmp/opencode/gokeya-help-preview-20261207/`.

| Check | Executed result | Boundary |
|---|---|---|
| Focused Help/security/Auth/passkey/cart/portal contracts | **118/118 PASS**, zero skips; `contracts.log` | Includes 14 Help checks; completed before the one-line support-error clearing. The later browser run covers that support handler. |
| Completed storefront/Help browser attempt | **143/143 PASS**, zero skips, **07:48:47.926 UTC**; `browser-3/storefront-ui-attempt1/summary.json` | All external requests intercepted; no real support ticket, Auth, email, provider or database write. |
| Browser content/layout scope | Keyboard-open/close topics; contextual topic links; Back navigation; mobile/footer access; 320/390/768/1366-pixel layouts; synthetic support failure/retry/success; existing bag/sign-in/account checks | No uncaught exception, failed local asset or synthetic safety error. Scoped source hashes unchanged. |
| Manual visual inspection | `help-mobile.png` and `help-security-mobile.png` inspected; no clipping or horizontal-overflow issue seen | Synthetic local browser, not physical-device acceptance. |
| Existing Functions build | Local Wrangler **4.168.0** compiled successfully, including `/help` | A successful compile is not runtime or hosted acceptance. |
| Independent public artifact audit | **15/15 PASS**, **176 files**, **8,741,943 bytes**, **56** literal JS imports and **34** unique literal asset references; `preview-integrity-recovery.json` | Inventory, hashes, current-source/build equality, credential/path exclusions and routes; static only. |
| Preparation/verifier safety checks | **13/13 PASS**, **08:21:02.540927 UTC**; `preview-tooling-tests.json` | Isolated negative fixtures reject changed/missing/private files, wrong branch, missing imports/assets/routes and a synthetic secret; preparer rejects missing/outside/existing destinations. |
| Supplementary compiled-module execution | **8/8 PASS**, **08:21:31.494 UTC**, zero network attempts; `compiled-worker-node-check-recovery.json` | Node only with synthetic ASSETS and missing-config bindings. Not workerd, Pages or hosted proof. |

### Preserved failures and recovery

1. `browser-run-1.log`: suite launch failed because the environment did not export
   `GOKEYA_HUMAN_TEST_LOCKED=1`; it is not counted as a product pass.
2. `browser-2/`: restart interrupted the next run after 101 passing checks; it is
   not a complete passing run. The third launch completed all 143 checks.
3. `worker-runtime-smoke.log`: Miniflare rejected old top-level options. This was
   a harness-schema failure, not a Worker defect.
4. `worker-runtime-smoke-recovery.log`: after using the installed
   `convertV4MiniflareOptions`, workerd failed before serving the request with a
   TCMalloc virtual-address/memory-allocation fatal error and `EPIPE`. **Workers
   runtime smoke remains BLOCKED.** There was no repeated allocation retry or
   remote deployment used as a permission probe.
5. `preview-integrity.json`: the first audit had 13 passing checks and one bad
   assertion expecting a literal expanded HTML ID inside a dynamic template.
   The assertion was corrected, and a separate literal-asset check was added.
   Current audit passes 15/15; the initial failure remains preserved.
6. The first Node supplementary run exited without useful report output because
   the compiled compatibility layer replaces globals including console. The
   reporter was changed to write an exclusive evidence file. Only the explicit
   read-back of the separate recovery JSON establishes the 8/8 result.

Report 39's initial five-suite pass, later **4 PASS / 1 FAIL** batch and separate
**16/16** focused passkey recovery remain historical evidence. The new Help run
does not erase that failure or turn all previous browser suites into a clean pass.

## Prepared artifact, not a deployment

`tool/prepare_pages_preview.mjs` builds existing Functions and copies only the
selected storefront assets and required QR vendor/license files to a new
directory under `/tmp/opencode`. It refuses to overwrite an artifact. It does not
upload, copy `.dev.vars`, edit project settings or activate capabilities.

Prepared output: `deploy-ready/public`, manifest `deploy-ready/manifest.json`,
created **07:55:05.808 UTC**, status `prepared-not-deployed`.
`tool/verify_pages_preview.py` is an independent read-only static verifier. Run:

```sh
python3 tool/verify_pages_preview.py /tmp/opencode/gokeya-help-preview-20261207/deploy-ready
```

The generated Worker has `node:stream` and `node:events` imports. Installed
Wrangler's compatibility-date resolver and Cloudflare's official compatibility
documentation agree that Node.js compatibility defaults on from **4 August 2026**
for Workers and Pages. The existing **26 November 2026** compatibility date and
empty flags were preserved. This resolves the configuration concern; it does
**not** replace the blocked workerd smoke or hosted validation.

Official reference (retrieved 7 December 2026):
`https://developers.cloudflare.com/workers/configuration/compatibility-flags/`,
section “Node.js compatibility flag”. The earlier conversational citation marker
was invalid; this explicit official-source reference and installed source are the
actual basis for the compatibility conclusion.

This is the storefront artifact, not proof of hosted merchant-workspace mounting,
same-origin session handoff, native Share/camera/GPS or complete app acceptance.
The legacy five-file uploader was not used. No partial/empty deployment or new
temporary-account deployment was attempted.

## Access and security blockers

### Cloudflare

Project-read access confirmed existing preview bindings target GOKEYA staging.
Local `wrangler whoami` reported unauthenticated; no local API token was present.
The exposed API catalog did not provide the Pages asset-upload authorization
operation. A permission-group read was refused with `Insufficient scope`; no
token was created, and no deployment was attempted. The owner-authorized preview
work therefore remains blocked on suitable Pages deployment authentication.

Last inspected deployment: `997ee135-475b-4166-864e-1fb68d372e86`, successful
**26 November 2026**, alias `live-test.paxi-commerce-live-test.pages.dev`. No new
served-source parity, route or capability check can be claimed for the Help code.
Do not claim that the old preview contains these local changes.

### Supabase and passkeys

The requested project listing completed without switching connections:

| Listed project | Reference | Region | Observed status |
|---|---|---|---|
| Paxi season 0 | `adgfjjrcsutmezzlovad` | `eu-west-1` | `ACTIVE_HEALTHY` |
| Paxi | `rhwankvrigszdttyydsd` | `eu-central-1` | `ACTIVE_HEALTHY` |

The target `ychrpqszowkdaywtfmca` was absent. After reconnection,
`supabase-second.get_project_url()` still returned
`https://adgfjjrcsutmezzlovad.supabase.co`. No database, logs, advisors, migrations
or Auth-management operation followed that mismatched identity. Listing access
does not authorize switching GOKEYA to either listed project.

Hosted passkeys were last publicly observed **disabled at 06:39:25.590 UTC**,
GoTrue `v2.199.0`; no later hosted status is asserted. RP display name `GOKEYA`,
the existing deployment hostname as RP ID, and its HTTPS origin remain proposed,
**not applied**. The mandatory server-enforced new-device email-code requirement
is unimplemented and code delivery unverified. Passkey APIs and UI remain blocked;
no provider/caller/local-trust flag bypasses the rollout guard.

Correct-project Auth-management access, an implemented server policy, verified
email delivery, hosted ceremony/negative tests and physical/synced-device
acceptance remain required. Existing sign-in, account recovery and portal MFA
are not removed or bypassed. Live payments and production remain **NO-GO**.

## Source archive and handoff

The phase-39 archive is historical after these edits and must be preserved before
replacement. Its known SHA-256 is
`1c707408ac0cd584e8e93ca5f9f178b6f8cad707c1e40811fce376102ac9c81f`.

Post-documentation source-package authority is
`/tmp/opencode/gokeya-help-preview-20261207/package/final-summary.json`.
Require `okay: true` there: it records the actual archive counts/digest, prior-copy
preservation, credential gate, independent verifier result, source-byte parity
and final `/sdcard/Download/gokeya-commerce-complete.zip` readback. Do not infer
that a packaging operation succeeded merely from this report, or reuse report
39's older digest as the new archive's identity. The source archive intentionally
excludes dependency caches, compiled deployment output and credential files.

To finish the hosted request, authenticate deployment to this existing Pages
project and obtain access to the correct staging project. Then complete the
remaining server-policy/hosted tests before enabling passkeys. Do not switch
projects, create another Auth system, bypass device verification or activate live
payments to make the interface look ready.
