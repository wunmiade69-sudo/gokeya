# Merchant header launch fix — 8 December 2026

## Outcome and scope

**Implemented and locally verified; not deployed.** Merchant guests no longer
see Sign out, an empty identity badge or dashboard navigation. Signing out clears
the displayed merchant identity. Signed-in merchants retain their navigation,
drawer keyboard/focus handling and existing sign-out path. An account signed in
without a merchant profile can still sign out instead of being trapped.

This is a focused repair to an existing UI defect found during report 41's visual
inspection, not a new capability or resumption of the AI plan. Existing Supabase
Auth, backend authorization, commerce, role checks, session keys, routes, branding
and application identity remain unchanged. No new packages or architecture.

## Implementation

- `merchant-dashboard/index.html`: account controls start `hidden` so initial
  loading/configuration failure does not advertise signed-in dashboard actions.
- `merchant-dashboard/app.js`: the existing `renderUserMenu()` updates visibility
  using current user/merchant/route state and clears stale identity markup. It
  runs at route entry and after the existing password/profile lookup, including
  the no-merchant outcome. Visibility is presentation, not authorization.
- `tool/test_merchant_header.mjs`: seven actual-renderer DOM/state-double tests;
  guest, stored-token-only, merchant, no-profile, login route, sign-out transition
  and initial HTML defaults.
- `tool/test_portal_join_browser.mjs`: synthetic merchant user/profile responses
  and eight additional checks for mounted/standalone guests, signed-in controls,
  drawer Escape/focus and sign-out/session/identity cleanup. No settings save or
  real Auth operation occurs; external page traffic remains intercepted.

## Executed evidence

Evidence: `/tmp/opencode/gokeya-merchant-header-20261208-cfx7xanu/`.
`baseline.json` records 697 pre-change file hashes and reviewed-file backups.

| Check | Actual result | Evidence |
|---|---|---|
| Unit RED before source fix | **1 PASS / 6 FAIL**, exit 1 | `header-red.log`; unchanged actual renderer and initial HTML |
| Browser RED before source fix | **144 PASS / 3 FAIL**, runner exit 1 | `browser-red/portal-join-attempt1/summary.json`; **01:21:04.839 UTC**; mounted/standalone guest controls and sign-out cleanup failed |
| Header GREEN | **7/7 PASS**, exit 0 | `header-green.log` |
| Focused offline regression | **29/29 PASS**, exit 0, zero skips | `contracts-regression.log`: header 7 + existing portal Auth contract 6 + cart 16 |
| Mutation effectiveness | Expected exit **1**, **1 PASS / 6 FAIL** | `header-mutation.json`, `header-mutation.log`; reversed sign-out visibility in an isolated copy, then restored copy; working tree never mutated |
| Portal browser GREEN | **147/147 PASS**, runner exit 0 | `browser-green/portal-join-attempt1/summary.json`; **02:00:02.758 UTC** |
| Shopper browser regression | **143/143 PASS**, runner exit 0, zero skips | `browser-green/storefront-ui-attempt1/summary.json`; **02:00:49.157 UTC** |
| JavaScript syntax | **3/3 PASS**, exit 0 | `syntax-http.json`; merchant app, new unit test, changed portal browser test |
| Standalone served-source readback | **2/2 PASS**, exit 0 | `syntax-http.json`; `/app.js` and `/login` equal current app/HTML bytes |
| Whitespace | `git diff --check`, exit 0 | `syntax-http.json` |

Both portal browser executions skipped the one optional independent SVG decoder
check because its dependency was not supplied. No dependency was installed. The
successful browsers have zero exceptions, unexpected request-policy errors and
failed local assets. Their shared-lock runner batch reports **2 suites PASS**.
The pre-fix browser failure remains preserved, not reclassified as green.

The new merchant guest screenshot was directly inspected at
`browser-green/portal-join-attempt1/merchant-workspace-mobile.png`, compared with
the prior guest capture in report 41. The header no longer shows Sign out, the
empty badge or hamburger. Form, brand and onboarding text remain, with no obvious
clipping. Additional browser geometry checks pass; this is not a full device or
accessibility audit.

### Commands and isolation

Unit/regression commands used `env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8
node --input-type=module -` with Node socket/TLS, `fetch` and `WebSocket` throwing
guards installed before importing the inspected test files listed above. Unit
tests execute the actual source renderer in `node:vm`; Auth contracts use local
HTTP/DOM doubles. Mutation used the same guard in an isolated file copy.

```sh
env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 HOST=127.0.0.1 GOKEYA_TEST_LOG_DIR=/tmp/opencode/gokeya-merchant-header-20261208-cfx7xanu/browser-red GOKEYA_HUMAN_TEST_LOCKED=1 flock -x /tmp/opencode/gokeya-human-test.lock bash tool/run_test_suite.sh test_portal_join_browser
env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 HOST=127.0.0.1 GOKEYA_TEST_LOG_DIR=/tmp/opencode/gokeya-merchant-header-20261208-cfx7xanu/browser-green GOKEYA_HUMAN_TEST_LOCKED=1 flock -x /tmp/opencode/gokeya-human-test.lock bash tool/run_test_suite.sh test_portal_join_browser test_storefront_ui_browser
node --check merchant-dashboard/app.js
node --check tool/test_merchant_header.mjs
node --check tool/test_portal_join_browser.mjs
git diff --check
```

## Five-axis review

- **Correctness:** observed failing-before/passing-after tests cover guest and
  sign-out transitions; navigation and account-without-profile behavior preserved.
  The browser checks route integration, not just the isolated renderer.
- **Readability:** small change inside the existing header owner; no new runtime
  module, mode framework or auth abstraction. Existing large app was not expanded
  with an unrelated feature.
- **Architecture:** existing merchant SPA/mount adapter, router and Auth calls
  preserved; no second session store or backend integration.
- **Security — FYI:** hidden controls are not a security boundary. No authorization
  claims derive from `state.user`; server RLS/ownership checks remain authoritative.
  No secrets/live sessions printed, and synthetic logout never reaches Supabase.
  Hosted stale-session/tenant/MFA behavior is not proven by this UI test.
- **Performance:** constant-size header updates, no new requests or list scans.
  No load/Core Web Vitals claim. UI rendering repair does not fix network issues.

No new Critical/Required finding was identified in this narrow change. Existing
Required release gates remain: public legal/support approval, hosted integration
and security/Auth verification, provider/payment/refund acceptance, operational
delivery/privacy checks, historical full-regression failure and native toolchain/
runner/device gaps. Report 41's wording-guard **28 PASS / 1 FAIL** is unchanged;
the 29-check regression here is a different selected test set, not its recovery.

No Functions/Workers build or deployed runtime acceptance ran; this change adds
no imports/dependencies/functions. Native builds remain blocked. No remote call,
deployment, messaging, payment activation, paid inference or additional subagent.

## Handover and rollback

Implementation/test files: the four paths above. Documentation:
`docs/gokeya/42-merchant-header-launch-fix-20261208.md`,
`docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/KNOWN_ISSUES.md`.
Final `handover-verification.json` checks exact changed/new paths, evidence totals,
unchanged remaining baseline files and documentation links. No commit, push or
merge is claimed; unrelated working changes and the existing AI plan are intact.

Rollback only this repair using the reviewed pre-change copies under
`before/merchant-dashboard/` and `before/tool/` after checking for subsequent owner
edits. Remove the new unit test and dated documentation entries only if still
exclusive to this repair. Do not reset the whole tree or overwrite later work.
No hosted rollback is needed. No release archive was rebuilt; previous package
verification does not cover these new bytes. Production/live-payment/native
launch remains **NO-GO**, not approved by these local passes.
