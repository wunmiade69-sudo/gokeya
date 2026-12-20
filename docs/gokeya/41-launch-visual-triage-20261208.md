# Launch visual triage — 8 December 2026

## Outcome

**Local web startup and focused synthetic UI checks pass. Public transactional
launch, live payments and Android shipment are still NO-GO pending their gates.**
This continuation verified existing features; it did not implement a product
upgrade, resume AI controls implementation, deploy, or change any backend data.

Both existing dev servers were started on **127.0.0.1 only**, using their existing
`node dev-server.mjs` entry points. Shopper: `http://127.0.0.1:8788`; merchant:
`http://127.0.0.1:8789`. Both still returned HTTP 200 at **00:40:01 UTC, 8 December**.
These are loopback addresses, not publicly accessible preview URLs. Ordinary
browsing uses existing backend configuration; only the inspected test harnesses
intercept backend traffic. Do not mistake a normal local browser for an offline
synthetic demo.

Evidence directory (created on 7 December; browser runs completed on 8 December):
`/tmp/opencode/gokeya-launch-visual-20261207-jl0gar4y/`.

## Executed verification

| Check | Result | Evidence / boundary |
|---|---|---|
| Local startup | Both existing servers started | `startup.json`, `web-server.log`, `merchant-dashboard-server.log`; loopback-only; startup made no backend request |
| HTTP/static assets | **32/32 PASS**, exit 0 | `http-smoke.json`; two shells and 30 referenced assets, correct non-HTML MIME types for assets; no config/backend request |
| Shopper browser | **143 PASS / 0 FAIL**, zero skips; runner exit 0 | `storefront-ui-attempt1/summary.json`; completed **00:36:35.663 UTC** |
| Portal browser | **139 PASS / 0 FAIL**, one optional decoder check skipped; runner exit 0 | `portal-join-attempt1/summary.json`; completed **00:38:03.641 UTC** |
| Offline cart + wording contracts | **28 PASS / 1 FAIL**, exit 1 | `offline-contracts.log`; cart **16/16**, wording **12/13**; failure retained |
| Pre-documentation integrity | **696/696 baseline files unchanged**, exit 0 | `post-tests-integrity.json`, compared with `/tmp/opencode/gokeya-launch-preflight-20261207-bfoxy4zr.json` |

Browser commands were serialized with the shared exclusive lock, sanitized
environment and `HOST=127.0.0.1`:

```sh
env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 HOST=127.0.0.1 GOKEYA_TEST_LOG_DIR=/tmp/opencode/gokeya-launch-visual-20261207-jl0gar4y GOKEYA_HUMAN_TEST_LOCKED=1 flock -x /tmp/opencode/gokeya-human-test.lock bash tool/run_test_suite.sh test_storefront_ui_browser
env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 HOST=127.0.0.1 GOKEYA_TEST_LOG_DIR=/tmp/opencode/gokeya-launch-visual-20261207-jl0gar4y GOKEYA_HUMAN_TEST_LOCKED=1 flock -x /tmp/opencode/gokeya-human-test.lock bash tool/run_test_suite.sh test_portal_join_browser
```

The inspected runner exempts these two suites from staging/session preparation
and fixture setup/cleanup. Each received one attempt. Both suites intercepted
page traffic before navigation, used synthetic configuration/sessions/responses
and blocked other origins. Both recorded zero unhandled exceptions, unexpected
request-policy errors and failed local assets. The optional independent SVG
decoder was not supplied or installed; its skip is not a pass.

The offline command imported `tool/test_cart_validation.mjs` and
`tool/test_plain_language.mjs` after replacing Node socket/TLS connection methods,
`fetch` and `WebSocket` with throwing guards. It ran no backend/provider call.
The wording failure is `app.js: visible labels use plain page/dashboard wording`:
the raw `>...workspace...<` regex spans a closed HTML string, subsequent JavaScript
and the Help route's description metadata before the next HTML string. This is
a reproduced guard false positive, not an observed shopper label failure. Neither
the test nor application source was changed to make this run green. Historical
Stage 0 / whole-app failures remain unchanged.

## Visual inspection

31 screenshots were captured. Seven were directly inspected:

- `storefront-ui-attempt1/discovery-mobile.png`
- `storefront-ui-attempt1/bag-narrow.png`
- `storefront-ui-attempt1/settings-desktop.png`
- `storefront-ui-attempt1/help-mobile.png`
- `portal-join-attempt1/merchant-workspace-mobile.png`
- `portal-join-attempt1/delivery-approved-mobile.png`
- `portal-join-attempt1/customer-home-mobile.png`

No obvious clipping was observed in those captures. Automated checks covered
additional desktop/tablet/mobile/narrow layouts, scoped 44px targets, bag recovery
and price gating, account handlers, Help/support, portal context, guest/nonstaff/
AAL1 refusal and navigation. Placeholder product images and synthetic identities
are test fixtures, not live inventory or customer evidence. Portal checks do not
prove authenticated merchant operations or backend RLS/MFA enforcement.

## Launch gates and decisions

Recommended two-day scope is **web-first, preserving working features**, with AI
execution disabled and Android excluded until its build/device gates can be met.
This recommendation is not an approved scope or a delivery guarantee.

Before upgrading or releasing, confirm whether the deadline means an existing
Pages preview/demo or a public transactional launch. A preview does not clear
public-launch requirements. Do not silently replace the selected staging/Pages
target or the existing incomplete AI plan.

| Gate | Current evidence / next requirement |
|---|---|
| Hosted preview | No new hosted access inspection or deployment; previously recorded access/runtime blockers need fresh authorized verification, not assumed resolution |
| Public legal/support identity | Existing placeholder policies require owner-approved content and verified operating/support identity |
| Auth/security | Real sign-in/recovery/delivery, role/tenant checks and required device policy need appropriate hosted acceptance; synthetic UI refusal is insufficient |
| Payments | Full app/provider acceptance and outstanding refund/security gates remain; no live provider activation |
| Delivery | Physical permissions/GPS/KYC and retention-operation gates remain; no invented ETA or physical-device pass |
| Android | Flutter/Dart/native build tooling and platform runner absent in latest preflight; no APK claim or automatic install |
| Whole-app regression | Historical **22 PASS / 1 FAIL** is not replaced by these two focused synthetic suites |
| AI | Existing contracts/spec work remains separate; no executable agent, paid inference, messaging or activation added |

## Five-axis review and handover

- **Correctness:** counts read from actual completed summaries; failing/blocked/
  skipped checks remain explicit. No claim of new feature implementation.
- **Readability:** this dated report distinguishes local, synthetic, hosted and
  native evidence; canonical status/test/issue entries link here.
- **Architecture:** existing vanilla SPAs/Pages and Flutter/backend boundaries
  preserved; no packages, framework, Auth system or services added.
- **Security:** loopback binding and synthetic request interception reviewed;
  no credentials printed and no staging sessions/fixture writes acquired. Real
  authorization, provider and operational checks remain required, not passed.
- **Performance:** no application changes; scoped geometry passes are not a
  Lighthouse/Core Web Vitals/load test. Resource figures are observations only.

This continuation changes only this report and the corresponding dated entries
in `docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/KNOWN_ISSUES.md`.
No application/test/AI implementation file changed. Work remains uncommitted,
unpushed and unmerged on `feat/gokeya-ai-phase1`; unrelated existing work is
preserved. No additional subagent was launched.

Rollback: remove only these report/dated-entry edits if unwanted; do not reset
other work. `startup.json` identifies the two server PIDs started here (8457 and
8458); verify command, port and identity before stopping any still-owned process,
because PIDs can be reused. Browser processes/profiles were cleaned by the suites.
No hosted rollback is needed because nothing was deployed. No release archive
was rebuilt; previous archive checks are phase-specific historical evidence.
