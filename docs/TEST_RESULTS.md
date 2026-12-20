# GOKEYA test results

Only executed tests are listed. Anything not run is either in `docs/CURRENT_STATUS.md` or explicitly marked Blocked.
Environment: local Linux, Node 22, Python 3.13, Chromium headless CDP, dev servers `:8788`/`:8789`, staging Supabase `ychrpqszowkdaywtfmca`.

## Delivery harness local completion — 20 December 2026

Report: `docs/gokeya/46-delivery-harness-local-20261220.md`. Evidence:
`/tmp/opencode/gokeya-delivery-remaining-20261219-w7o_xy3r/`, final index
`final/verification-manifest.json` (`all_zero: true`, 31 checks,
2026-12-20T03:47:02Z).

| Executed check | Result | Boundary |
|---|---|---|
| Network-denied launcher probe | PASS | Inherited socket denial, secret/read/write/child/worker denial, clean env |
| Retained delivery suites | **43 + 36 + 43 + 24 + 45 = 191/191**, exits 0 | Actual source, synthetic transports; offline only |
| Policy / auth / cleanup / runner / safety | **20 + 10 + 8 + 8 + 6 = 52/52**, exits 0 | New pure helpers with fake external I/O |
| Additional offline suites | cart **16/16**, commission **15/15**, payment views exit 0, plain-language **13/13** | Network-denied launcher; first failures were two launcher read-allowlist omissions and one regex false positive, all corrected in harness/test only |
| Python fixture generator unittests | **7/7**, OK, exit 0 | Sanitized local runner; generator executes nothing |
| Explicit JS syntax / `bash -n` / whitespace | **14/14 + 1 + 1**, exits 0 | No build, browser or hosted check |
| Hosted R1 inspection | **BLOCKED** | Approved project `INACTIVE`; SQL/advisors unavailable. No SQL result claimed |

The final run was 20 December 2026 at 03:47:02 UTC. Earlier RED phases and
review-detected selector/navigation, allowlist and wording-guard defects with
their fixes are retained in `RED-GREEN-record.md` and report 46. No staging, browser, SQL write, scheduler, provider,
native, deployment or fixture operation was performed in this continuation.

## Single-store web delivery, isolated local module — 8 December 2026

Report: `docs/gokeya/45-delivery-web-completion-20261208.md`. Evidence:
`/tmp/opencode/gokeya-delivery-web-20261208-spzcs4_6/`, final index `final-runs.json`.

| Executed check | Result | Boundary |
|---|---|---|
| T0 fresh role/helper/customer baseline | **30/30 + 20/20 + 7/7**, exits 0 | Three initial launcher permission failures retained |
| T1 selector RED → GREEN | **4 pass/20 fail → 24/24** | Actual source, synthetic DOM/RPC; malformed reads/UUID assignment/lifecycle |
| T2 handoff initial RED | **6 pass/17 fail/16 cancelled**, exit 1 | Harness settlement and later product regressions retained, not hidden |
| Checkpoint A final | **126/126**, ten syntax checks, exits 0 | Local only; owner subsequently accepted |
| T3 customer RED → GREEN | **8 pass/35 fail → 43/43** | Strict codes, scoped pending guard, actor/session/render/connection safety |
| T4 courier confirmation RED → GREEN | **37 pass/5 fail → 42/42** | Actual portal + transport with fake HTTP; later GPS coverage adds one role test |
| T4 milestone history RED → GREEN | **20 pass/2 fail → 22/22** | No missing/invalid history or contradictory cancelled completion |
| Extended helpers initial harness failure → recovery | **25 pass/11 hook failures → 36/36** | Teardown ordering fixed; no assertions removed or capture-source repair |
| T5 private-copy inversion → restoration | **22 pass/21 fail**, expected exit 1 → **43/43**, exit 0 | Original repository source unchanged, scratch restored exactly |
| Final role / helpers / customer / selector / handoff | **43 + 36 + 43 + 24 + 45 = 191/191**, exits 0 | Zero failures/cancellations/skips; one final run per suite, not accumulated reruns |
| Final admission and explicit syntax | Probe + **12/12 syntax**, exits 0 | Inherited network denial, sanitized env, exact reads; no secret reads/writes/child/worker |

No staging, fixture refresh, SQL execution, browser journey, actual login, Pages
build, native/provider test, deployment or packaging occurred. Source/mocks do not
prove hosted ownership/RLS/atomicity, physical GPS or automatic retention deletion.
Earlier full-app, wording, hosted and provider failures remain unchanged.

## Local Auth/passkeys — 8 December 2026

Report: `docs/gokeya/44-local-auth-passkeys-20261208.md`. Evidence:
`/tmp/opencode/gokeya-local-auth-20261208/`.

| Executed check | Result | Boundary |
|---|---|---|
| Before-fix Auth tests | **25 PASS / 3 FAIL**, exit 1 | Missing localhost prepared configuration/notice; log preserved |
| Auth + passkey transport GREEN | **68/68**, exit 0 | Synthetic HTTP/browser doubles only |
| Add existing Auth-resilience regression | **92/92**, exit 0, zero skips | Password/session/route preservation, no real Auth |
| Isolated origin mutation / restored copy | Expected exit 1, **21 PASS / 7 FAIL**; restored **28/28**, exit 0 | Workspace source not mutated |
| Initial browser baseline | **22/24**, exit 1 | Fixture omitted favicon/profile RPC, blocked not executed remotely; preserved |
| Corrected browser baseline | **24/24**, exit 0 | Pre-fix app with completed synthetic interception |
| Latest localhost browser | **25/25**, exit 0 at **04:43:54.996 UTC** | Real localhost SPA, synthetic password/Google/callbacks, virtual WebAuthn/RP/signature checks; screenshot inspected |
| Preview-origin browser fixture | **16/16**, exit 0 | Fully intercepted; not hosted acceptance; earlier 17/17 commentary corrected |
| Post-restart source integrity | All **5/5** recorded source hashes match | Saved completed results retained, not rerun |
| Final integrity / syntax / local HTTP | **14/14**, including **6/6** syntax exits 0; `git diff --check` exit 0 | Both servers restored, login HTTP 200 and served Auth bytes verified; no repeated browser/unit runs |

No real Supabase passkey settings/enrollment, real Google/provider sign-in,
physical device, native build, server-device policy, deployment or staging
fixture refresh was tested. Existing unrelated failures remain unchanged.

## Preview / package verification — 8 December 2026

Report: `docs/gokeya/43-preview-deployment-source-package-20261208.md`. Evidence:
`/tmp/opencode/gokeya-preview-package-20261208-huafubh2/`.

| Executed check | Result | Boundary |
|---|---|---|
| Cloudflare project/preview list | Successful read-only responses | Existing `live-test`, intended backend, old deployment `997ee135…`; no upload |
| Installed Wrangler version/auth/help | Exit 0 each; **NOT authenticated** | Auth command's exit code is not authorization |
| Existing Functions/storefront build | Exit 0; **176 files / 8,741,943 bytes** | Storefront-only output omits merchant repair; no runtime execution |
| Independent storefront artifact check | **15/15 PASS**, exit 0 | Hash/source/import/asset/route/credential checks, not deployment acceptance |
| Offline selected regression | **29/29 PASS**, zero skips, exit 0 | Network-denied header 7 + portal Auth 6 + cart 16; no browser/fixture refresh |
| Synthetic release credential patterns | **10/10 PASS**, exit 0 | Both existing scanners, no real provider credentials |
| Source candidate independent verification | **21/21 PASS**, exit 0; **713 source files + manifest** | Before new report/canonical documentation; final archive checked separately |
| Existing hosted preview, default Python client | Five URLs **403**, alias diagnostic **1010** | Cloudflare client-signature rejection, preserved evidence |
| Existing hosted preview, descriptive application user agent | Home **200**; Help, merchant sign-in, `/app.js`, `/help-page.js` **500** | **03:39:37 UTC**; no new deployment; hosted acceptance FAIL |
| Initial supplementary handover | **17 PASS / 1 FAIL**, exit 1 | Assertion expected 16 static checks; actual 15 all passed. Failed evidence preserved; count/report corrected, final archive rebuilt |

The final dated ZIP's independent verification, full inventory/hash comparison,
new repair/AI file coverage and unchanged old ZIP evidence are recorded in
`final-verification.log` / `final-summary.json` after packaging. No new browser,
Workers runtime, native, provider/payment or real Auth/RLS acceptance occurred.

## Merchant header repair — 8 December 2026

Report: `docs/gokeya/42-merchant-header-launch-fix-20261208.md`. Evidence:
`/tmp/opencode/gokeya-merchant-header-20261208-cfx7xanu/`.

| Executed check | Result | Boundary |
|---|---|---|
| Pre-fix unit / browser RED | **1 PASS / 6 FAIL**, exit 1; **144 PASS / 3 FAIL**, exit 1 | Actual guest and sign-out UI defect reproduced; preserved logs |
| Header GREEN / selected regression | **7/7**; **29/29**, exit 0, zero skips | Network-denied header 7 + existing portal Auth 6 + cart 16; not wording-suite recovery |
| Isolated visibility mutation | Expected exit **1**, **1 PASS / 6 FAIL** | Copy restored; working source not mutated |
| Portal browser | **147/147 PASS**, exit 0, **02:00:02.758 UTC** | One optional QR-decoder skip; synthetic merchant settings read, drawer/focus, sign-out and prior portal scenarios |
| Shopper browser | **143/143 PASS**, exit 0, **02:00:49.157 UTC**, zero skips | Synthetic regression; no live Auth/support/payment/database calls |
| Syntax / served bytes | **3/3** syntax; **2/2** standalone HTTP readbacks; exit 0 | `syntax-http.json`; `git diff --check` exit 0 |
| Guest screenshot | Inspected after fix against prior capture | No stale header controls or obvious clipping; not physical-device acceptance |

Both successful browsers have zero exceptions, unexpected policy errors and
failed local assets. Earlier wording/full-app failures remain failures. No
hosted deployment, provider acceptance, real merchant operation or native test.

## Launch visual triage — 8 December 2026

Report: `docs/gokeya/41-launch-visual-triage-20261208.md`. Evidence:
`/tmp/opencode/gokeya-launch-visual-20261207-jl0gar4y/` (directory created 7 December).

| Executed check | Result | Boundary |
|---|---|---|
| Loopback shells/static assets | **32/32 PASS**, exit 0 | Two page shells and 30 assets; no config/backend call |
| Shopper browser, first attempt | **143/143 PASS**, zero skips, exit 0; **00:36:35.663 UTC** | Synthetic external responses; `storefront-ui-attempt1/summary.json` |
| Portal browser, first attempt | **139/139 PASS**, exit 0; **00:38:03.641 UTC** | One optional independent QR-decoder check skipped; `portal-join-attempt1/summary.json` |
| Cart + plain-language contracts | **28 PASS / 1 FAIL**, exit 1 | Network-denied imports; cart 16/16, wording 12/13; raw-source wording regex spans HTML and JS metadata; failure retained |
| Visual inspection | Seven of 31 screenshots inspected; no obvious clipping observed | Local synthetic captures, not all-screen/device acceptance |
| Baseline integrity | **696/696 unchanged**, exit 0 | `post-tests-integrity.json`; before documentation changes |

Both browsers recorded no unhandled exceptions, unexpected request-policy errors
or failed local assets. No staging session refresh, real Auth/support/provider/
database write, deployment or native test ran. This focused result does not
replace the historical whole-app failure or clear launch gates.

## Help & Guides / preview-artifact checks — 7 December 2026

Report: `docs/gokeya/40-help-guides-preview-readiness-20261207.md`. Evidence:
`/tmp/opencode/gokeya-help-preview-20261207/`.

| Executed check | Result | Boundary |
|---|---|---|
| Help/security/Auth/passkey/cart/portal contracts | **118/118 PASS**, zero skips; `contracts.log` | Before one-line support-error clearing; subsequent browser run covers support failure/retry/success. |
| Completed storefront/Help browser | **143/143 PASS**, zero skips, **07:48:47.926 UTC**; `browser-3/storefront-ui-attempt1/summary.json` | External traffic intercepted. Keyboard/topic/navigation/responsive/security/support checks; no real backend writes. |
| Help mobile/security screenshots | Inspected; no clipping/overflow found | Local synthetic browser only, not physical device. |
| Existing Functions build | Wrangler **4.168.0** compiled successfully including `/help` | No upload or runtime acceptance. |
| Independent prepared-public audit | **15/15 PASS**, 176 files, 8,741,943 bytes, 56 literal imports and 34 unique literal asset references | `preview-integrity-recovery.json`; all staged bytes equal current selected source/build. |
| Preparation/verifier safety checks | **13/13 PASS**, **08:21:02.540927 UTC** | `preview-tooling-tests.json`; negative cases use isolated copies; no remote traffic or build rerun. |
| Supplementary compiled Worker in Node | **8/8 PASS**, zero network attempts, **08:21:31.494 UTC** | `compiled-worker-node-check-recovery.json`; synthetic bindings, NOT workerd/Pages or hosted behavior. |
| Workers/workerd smoke | **BLOCKED** after harness correction | `worker-runtime-smoke-recovery.log`: TCMalloc allocation fatal error, then EPIPE, before request handling. |

Preserved: launch 1 failed for missing exported lock marker; launch 2 was
restart-interrupted after 101 passing checks; only launch 3 is the completed
143-check pass. The first Miniflare attempt rejected legacy constructor options.
The first static audit's template-ID assertion was faulty; it was corrected and
a separate asset-reference check added. First Node execution had no useful
console report after compatibility globals were installed; only the recovery
JSON's explicit readback is counted. None of these failures were erased.

No hosted Help/source-parity check, real support ticket, email, passkey ceremony,
device-policy enforcement or deployment ran. Correct-project Supabase access and
Pages upload authorization remain unavailable. Report 40's external
`package/final-summary.json` records post-documentation source packaging; require
`okay: true` and final archive readback, not a prior phase's ZIP result.

## Medusa-informed hardening and passkey preparation — 7 December 2026

Report: `docs/gokeya/39-medusa-passkey-integration-20261207.md`. Evidence root:
`/tmp/opencode/gokeya-passkey-integration-20261207/`.

| Executed check | Result | Boundary |
|---|---|---|
| Initial focused local contracts | **101/101 PASS**, 06:53:09.102 UTC; scoped JS syntax **7/7** | Before optional CAPTCHA/error-filter hardening; API/browser/storage doubles, no network. |
| Pre-diagnostic local batch | **20/20 groups PASS**; JS **115/115**, Python AST **11/11**; **127** source hashes unchanged | 07:03:08.915–07:03:42.804 UTC; before browser diagnostic/deadline-only test changes. |
| Final current-source local batch | **20/20 groups PASS**; JS **115/115**, Python AST **11/11**; **127** source hashes unchanged | 07:10:56.156–07:11:34.144 UTC; post-diagnostic `local-final2/`; local unit/contracts/syntax only, no staging, emails or providers. |
| Final focused actual-source contracts | **104/104 PASS**: native passkey **35**, cart **16**, capability guard **23**, existing Auth resilience **24**, portal login **6** | Included in that 20-group batch, not additional executions. CAPTCHA scope/no retention, unknown provider-error filtering, cancellation/context races, malformed sessions and fail-closed APIs. |
| Initial synthetic browser batch | **5/5 suites PASS**: passkeys **16/16**, storefront **111/111**, Auth **25/25**, portal **139/139**, commission **40/40** | `browser1/`, before CAPTCHA/error-filter changes; portal QR decode skipped because optional decoder was unset. |
| Subsequent synthetic browser batch | **4 PASS / 1 FAIL**; storefront **111/111**, Auth **25/25**, portal **139/139**, commission **40/40** | `browser-final/`, completed by 07:07:39.336 UTC; passkey foreign-RP strict assertion failed (11 passing / 13 total records including completion failure). Same portal decoder skip. |
| Focused browser diagnostic | **FAIL retained**; no credential returned; 1-second deadline yielded NotAllowedError at 1,010.1 ms; separate 15-second request yielded SecurityError at 253.2 ms | `browser-diagnostic/`; demonstrated the request deadline could outrun browser RP validation. Not a hosted-server rejection test. |
| Focused passkey recovery | **16/16 PASS**, zero skips, 07:10:51.254 UTC | `browser-recovery/`; only test deadline increased to 15 seconds, same strict SecurityError requirement. Foreign-RP rejection took 1,294.4 ms. Actual Chromium WebAuthn + ephemeral virtual authenticator and local signature checks; synthetic APIs/sessions, no hosted Auth or physical-device proof. |

Successful browser summaries have no exceptions or safety errors. Local
`verification-readback.json` confirms their totals and current 127 source hashes.
Recovery does not convert the failed five-suite batch into a retroactive pass.

Hosted Auth passkeys were last observed disabled; no correct-project Auth config,
real enrollment/sign-in/credential mutation, delivered email code, server-side
device enforcement or physical/synced-device acceptance occurred. Existing
commission and launch blockers remain unchanged. Source packaging requires
report 39's external `package/final-summary.json` with `okay: true`; old archive
verification is historical, not current-source acceptance.

## Storefront UI and shopper-logo integration — 7 December 2026

Report: `docs/gokeya/38-storefront-ui-20261207.md`. Evidence directories use prefix
`/tmp/opencode/gokeya-storefront-ui-20261207-`.

| Executed check | Result | Boundary |
|---|---|---|
| Storefront browser attempt 4 | **106/106 PASS**, zero skips, completed 01:52:38.601 UTC | All external traffic intercepted; discovery/bag/settings and desktop/mobile shopper-logo clicks, Back/reload/bag preservation/public-home behavior. No real Auth/profile/email writes. |
| Retained storefront attempts 1 / 2 / 3 | **56/1**, **80/3**, **82/1** PASS/FAIL | Harness account-section assumption, CDP Enter text/readiness and CORS PUT permissions corrected; production password handler unchanged. Counts expanded as checks were added. |
| Earlier local batch | **18/18**, JS **110/110**, Python AST **11/11**, 142 hashes unchanged, 01:46:48–01:47:37 UTC | Before final keyboard/CORS/logo changes; retained separately. |
| Current-source local batch | **18/18**, JS **110/110**, Python AST **11/11**, 142 hashes unchanged, 01:53:25.853–01:53:52.059 UTC | Local contracts/syntax only; includes final logo and test changes. |
| Affected browser regressions | **3/3 suites PASS**, first attempts: portal **142/142**, commission **40/40**, Auth transport **25/25** | Completed 01:53:53.019 / 01:54:26.533 / 01:55:39.365 UTC. Entirely synthetic; portal independently decoded three local QR SVGs, not the optional saved-HTTPS fixtures. |
| Post-restart source observation | **142/142 hashes still match**, observed 06:26:35 UTC | Comparison to the completed local2 source manifest; not new test execution. |
| Restarted local preview readback | **8/8 HTTP routes; 2/2 served-source comparisons PASS**, 06:29:31 UTC | Local unauthenticated GET only; no hosted, Auth/session or browser-flow claim. |
| Refreshed source archive | **Initial credential gate and independent 21/21 PASS**, 06:29:10–06:29:31 UTC; seven supplemental checks PASS | 672 sources + manifest, 673 entries, 166 required files and 29 latest portal/UI files. Final post-documentation build/digest/verification is recorded externally under report 38's final artifact rule; previous ZIP retained. |

Attempt 4 has zero exceptions, unexpected writes and failed local assets; 11
scoped source/test hashes stayed unchanged. Eight of its 14 screenshots were
manually reviewed across desktop, 320px mobile and 375px-height bag views; scoped
44px/overflow/footer checks pass. Every affected regression has zero exceptions
and safety errors. Merchant-paid commission remains unchanged. No hosted/device,
actual Auth/email/provider, new whole-app or deployment claim. Source packaging
is separate evidence and does not change the NO-GO launch boundary.

## Portal integration — completed 7 December 2026

Report: `docs/gokeya/37-portal-access-plan-20261206.md`. Evidence root:
`/tmp/opencode/gokeya-portal-separation-20261206/coordinator/`.

| Executed check | Result | Boundary |
|---|---|---|
| Earlier portal browser integration | **145/145 PASS**, zero skips, completed 01:25:51.971 UTC | All external requests intercepted; independent local/saved-HTTPS SVG decoding, separated shells, guarded staff sharing and preserved courier navigation. Not hosted camera/share/Auth proof. |
| Original consolidated local batch | **15/18 groups**, JS **109/109**, Python **11/11**, **157** source hashes unchanged | Retained failures in Auth/delivery test doubles and visible-language checks. |
| Individually repaired local groups | Auth **24/24**, delivery **30/30**, language **13/13 PASS** | Separate reruns in `local-repaired/`, not a retroactive 18/18 batch. |

The portal suite's customer-home capture had `actionTargetScope: false`; it does
not establish customer storefront 44px compliance. Completed scoped storefront
work and executed evidence are recorded in report 38 above. Actual passkeys and
new-device enforcement remain unavailable; no new archive or whole-app pass is
claimed by these results.

## Product-readiness continuation — 6 December 2026

Integrated scope/evidence: `docs/gokeya/36-product-readiness-review-20261206.md`.
These focused results do not replace the last whole-app **22 PASS / 1 FAIL**.

| Executed check | Result | Boundary |
|---|---|---|
| Flutterwave final adapter contracts | **207/207 PASS**; preserved original **94 PASS / 113 FAIL** | Same actual-source synthetic/network-disabled suite; not new provider transactions. |
| Expanded unchanged handler harness | **36/36 PASS** | Local in-memory DB/recorded or synthetic provider replies. |
| Auth resilience and expiry | **24/24 PASS**, 16:31:33–16:31:34 UTC | Pre-expiry expanded suite 22/24; both reproduced failures retained. |
| Delivery role contracts | **30/30 PASS**, baseline 26/30 | 17 synthetic UI cases, 13 migration-text checks; not new SQL execution. |
| Courier / customer-code helpers | **20/20; 7/7 PASS** | Local helpers. |
| Offline browser-runner safety | **15/15 PASS**, final invocation | Earlier fake-test deadline failures retained. |
| Worker actual staging login | **PASS, first/only attempt**, 16:24:20–16:24:32 UTC | OPTIONS/POST 200 over h3, one password grant, no redundant user read; pre-expiry source. |
| Worker staging guest browse | **7 checks PASS**, first/only attempt, 16:25:16–16:25:36 UTC | Read-only; not checkout/provider/device proof. |
| Consolidated local batch | **16/16 commands; JS 96/96; Python 11/11 PASS**, 16:35:19–16:35:52 UTC | 124 frozen sources unchanged; before optional-asset harness adjustment. Final current-source logs retained separately. |
| Coordinator post-expiry browser invocation | **2 PASS / 1 FAIL**, 16:36:19–16:38:30 UTC | Actual staging login and synthetic courier 73/73 pass; synthetic Auth 23/25 fails expected-blocked optional-script classification. 124 sources unchanged. |
| Synthetic Auth-only recovery | **25/25 PASS**, first/only recovery attempt, 16:40:40–16:41:49 UTC | Exact optional-script block classification corrected; assets remain blocked, unknown calls fail closed; no actual Auth/provider transport. |
| Three staging deploy submissions/readback | **3 successful submissions; parity 37/37 PASS**, readback 17:00:28 UTC | Existing payment/refund reconciler v3, webhook v4; exact dependency bytes, not full payment surface. |
| Existing function metadata preservation | **23/23 PASS**, 17:02:36 UTC | Same seven functions; three IDs/settings preserved, each +1 version; four untouched functions unchanged. Checkout/refund-initiation remain v2. |
| Deployed rejection smoke | **5/5 PASS**, 17:00:40–17:00:46 UTC | GET 405 ×3; no-token POST 401 ×2; no provider/business operations. |
| Post-deploy fingerprints | **26/26 unchanged against each of two baselines** | Immediate 16:49:39 and original 16:09:48 vs 17:01:07; includes 53 existing audit rows. Legacy snapshot has no embedded project URL. |

First local boundary-parser invocation failed on that legacy missing URL field;
the corrected local parser discloses the limitation and retains the failure.
Both providers remain disabled/sandbox; no credential/token or provider mutation
was sent in deployed checks. Relay stopped 17:02:45 UTC. Final source-package
build/digest/independent verification is **pending**, paused for report 37's new
portal/login scope. The existing archive is older. Source integrity is not APK or
production approval.

## Earlier Flutterwave sandbox and reconciliation — 6 December 2026

Detailed phase evidence, retained failures and deployment boundary:
`docs/gokeya/35-flutterwave-sandbox-verification-20261206.md`.

| Executed check | Result | Boundary |
|---|---|---|
| Real TEST captures/adapter/by-reference verification/insufficient funds | **7/7 PASS** | Two synthetic NGN1,000 captures; not full app checkout. |
| Actual adapter full/partial refund initiation | **4/4 PASS** | NGN1,000 and NGN400 accepted as pending; not confirmed returned. |
| Refund lookup and bounded diagnostics | **0/2 and 0/2**, retained failures | Accepted refunds not independently found; no polling/replayed mutation. |
| Remaining NGN600 partial refund | **0/1**, HTTP 400 rejection | Not a successful cumulative full refund. |
| Preauthorization void/reversal | **2/2 PASS** | Synthetic hold; final independent lookup says `voided`. |
| Final actual-adapter/void audit | **3/3 PASS**, 03:33:15–03:33:17 UTC | Fee repaired to actual reported 1,400 kobo per capture. |
| Hosted initiation | **2/3**, original host failure retained | API accepted; actual browser rejection reproduced then locally repaired; no new hosted charge replayed. |
| Actual-source handler regressions | **17/30 before; 30/30 after** | In-memory DB and recorded/synthetic provider replies; no deployed handler claim. |
| Existing staging accounting/atomicity/refunds SQL | **28 successful result records** | BEGIN/ROLLBACK, three cleanup records; grouped M1–M5 not inflated. |
| SQL before/after state | **22/22 resources unchanged** | Separate boundary from earlier delivery/Auth tests. |
| Fresh local batch | **11 PASS, zero FAIL, one Flutter command BLOCKED** | Includes payment/merchant/commission/source contracts and 10 synthetic key-scanner checks. |
| Recursive JS syntax | **92/92 PASS** | Not a Deno static/native/whole-app test. |

Temporary credential file removed at **03:36:55 UTC**; exact-value source/report
scan passed. Owner may revoke TEST keys. No provider enabling, new secrets,
deployment, production or payout operation in that earlier scope. Report 36 later
updates three staging handlers only; checkout/refund-initiation stay v2. Real
webhook/refund settlement/authenticated application reconciliation remains a launch
gate. Prior full regression remains **22 PASS / 1 FAIL**.

## Delivery integration and repairs — 6 December 2026

Detailed part-by-part report and retained failures:
`docs/gokeya/34-delivery-journey-verification-20261206.md`.

| Executed check | Result | Boundary |
|---|---|---|
| Fresh merchant → courier → customer journey | **114/114 PASS, first attempt**, 01:18:15–01:20:26 UTC | Actual local UI and staging Auth/REST/Storage; synthetic identity PNGs/GPS callbacks/prepaid order setup. Real Auth sessions seeded into separate contexts, not login-form evidence. No provider/native/physical-delivery claim. |
| Deployed single-store handoff regression | **86/86 PASS** | Rollback-isolated actual repaired RPCs; readiness/collection, OTP/override completion, waiting period, terminal protection, multi-store refusal and no-transfer guards. |
| Courier backend regression | **150/150 PASS** | Rollback-isolated. One old non-digit authorization-test input was corrected to valid syntax after the initial regression stopped at input validation; authorization assertion unchanged. |
| Definer boundary regression | **228/228 PASS** | Existing rollback-isolated deployed access-control suite. |
| RPC/migration identity | **3/3 unchanged identities/signatures/owners/ACLs** | Local migration equals applied draft, SHA-256 in report 34; three function bodies only, no historical-row backfill. |
| Fixture cleanup | **Zero remnants; 22/22 baseline resources unchanged** | Guarded detach, 3 real Storage API deletions, guarded database/Auth cleanup; all 53 original audit rows byte-identical. Both failed and successful fixture sets removed. |
| Independent completed-artifact validation | **23/23 PASS**, 01:27:05 UTC | Recalculates 114 named passes/attempts/network/safety, SQL results, migration identity and cleanup. Not another browser/SQL execution. |
| Local actual-source contracts | **85/85 PASS**, 01:28:13–01:28:28 UTC | Customer code 7, courier 20, portal helpers 21, commission 15, fonts 3, language 13, public-read deadlines 6. Synthetic local inputs, no staging/provider calls. |
| Other local/syntax checks | **PASS** | Payment views, merchant Finance, mocked SSR, runner syntax, Python compilation and recursive JavaScript syntax **90/90**. |
| Affected browser/API suites | **6 PASS / 0 FAIL**, first attempts, 01:25:42–01:37:43 UTC | Courier 73/73, commission 40/40, shopper 282/282, access 23/23, Auth 19/19, merchant/staff 714/714. All 320 frozen source files unchanged. Synthetic response boundaries remain; merchant/staff audit read-only. Not another full regression. |
| Independent affected-artifact checks | **38/38 PASS**, 01:42:20 UTC | Recounts 1,151 named passes, first attempts, scope/safety/source hashes and final read-only snapshots. Not another browser/API run. |
| Final read-only state after affected suites | **21/22 resources unchanged** | Only `user_profiles` fingerprint differs after the Auth suite's explicit known-test-account writes; count remains 3, exactly one known test profile has a run-window update timestamp. Orders/courier/Storage/financial/providers and 53 original audit rows unchanged. Separate journey cleanup had 22/22. Wishlist/address/support writes are outside this snapshot. No broad reset. |
| Refreshed source archive | **Credential gate PASS; independent 21/21 PASS** | 638 source files + manifest, 639 entries, about 27.5 MiB; 145 required files, all archived source bytes compared. Initial build 01:42:45–01:42:58; final post-documentation re-build/digest/re-check retained externally as specified in report 34. Not an APK/whole-app pass/production release. |

Expanded old-code handoff baseline **51/86** and initial **34/48** remain failures;
the prospective temporary-function candidate passed **86/86** before staging
application. Interrupted/diagnostic journeys (53 checks before interruption,
11/13, 27/34 and code diagnostic 11/13) are not combined into the fresh pass.
The timestamp calibration affects declared synthetic callbacks only; production
GPS freshness/consent checks were preserved.

Evidence: `/tmp/opencode/gokeya-delivery-journey-20261206/`, including
`independent-completed-validation.json`, `cleanup-verification.json` and
`final-local/`, plus `affected-regressions/independent-validation.json`,
`final-baseline-comparison.json` and `package-verification/`. Completed affected
regressions and archive scope are recorded in report 34. This is **not** a new whole-app pass;
the earlier basic-sign-in failure below remains unresolved.

## Current continuation — 5–6 December 2026

Detailed scope, retained failures and remaining gates:
`docs/gokeya/courier-frontend-verification-20261205.md`,
`docs/gokeya/29-courier-backend.md`, `docs/gokeya/30-portal-audit-repair.md`.
Security recovery: `docs/gokeya/31-catalog-and-definer-security-20261205.md`.
Latest wording/commission report:
`docs/gokeya/33-plain-language-courier-commission-20261205.md`.

### Latest whole-app run — completed, failed overall

`tool/run_test_suite.sh` ran **5 December 23:22:52–6 December 00:17:28 UTC**,
exit **1**: **22 PASS / 1 FAIL** across **23 suites**. All **314** frozen source
files stayed unchanged. The new commission browser suite is now in the default
full run. All 22 passing suites passed on their first attempt.

| Current full-run check | Result | Boundary |
|---|---|---|
| Basic website sign-in | **FAIL, all 3 attempts** | Each shows a readable connection failure and no saved session; no browser network trace was captured by this older test. No definitive root cause or repair is claimed. |
| Other Auth / access checks | **19/19; 23/23 PASS** | Actual staging sign-in/access flows later in the same full run; does not erase the basic sign-in failure. |
| Guest checkout | **4/4 PASS** | Actual staging discovery/sign-in; no provider charge. |
| Shopper audit | **282/282 PASS** | 92 measured samples: 67 real-read / 25 mocked; all financial traffic browser-intercepted; no persistent funds. |
| Merchant/staff audit | **714/714 PASS** | Real staging sign-in/reads; no mocks or business writes. Navigation, layout, searches, focus/dismissal and local invalid forms only—not persisted saves, uploads, valid decisions or payment operations. |
| Courier browser | **73/73 PASS** | Every remote request intercepted; synthetic documents, approval, assignments and GPS. |
| Commission browser | **40/40 PASS** | Actual SPA with synthetic remote responses; no business/financial write. |
| Voucher flow | **39/39 PASS; 0 skips** | Intercepted checkout, not real payment. |
| Remaining 14 suites | **First-attempt PASS** | Exact outcomes and individual logs retained. |
| Independent completed-evidence check | **29/29 PASS** | Validates outcomes, attempts and unchanged hashes, not a successful full regression. |
| Independent report-scope/ledger check | **29/29 PASS** | Separate retained-report validation at **6 December 00:27:23 UTC**: portal boundaries, named pass counts/safety arrays, exact synthetic debit/refunds, duplicate/over-refund guards and all 314 current source hashes. Not a new browser/SQL run. |

Evidence: `/tmp/opencode/gokeya-plain-language-full-regression-20261205/`.
The failed run remains failed despite the scoped passes. Real upload/device,
provider sandbox, native build and production gates remain open.

The single unchanged-flow sign-in diagnostic at **6 December 00:19:42–00:20:44
UTC** also failed: Auth token POST and OPTIONS preflight recorded
`net::ERR_CONNECTION_ABORTED` before any HTTP response, at **17.829 / 17.515
seconds**. Original full-run attempts had no network trace, so their exact cause
is not established. Evidence: `/tmp/opencode/gokeya-login-network-diagnostic-20261206/`.
No application Auth rewrite, automatic retry or transport workaround was applied.

Before/after guarded staging fixture restoration completed; the post-run reset
restored two paid fixture orders and one customer address, preserved all **53**
existing admin audit rows byte-for-byte and left provider configuration unchanged
and disabled. OTP values were suppressed. Guarded source/results are
`evidence-final-guarded-fixture-reset-*` under
`/tmp/opencode/gokeya-public-catalog-security-20261205/`.

### Final local verification — 6 December 00:24:45 UTC

Commission **15/15**, plain wording **13/13**, courier helpers **20/20**, portal
helpers **21/21**, read deadlines **6/6**, fonts **3/3**, payment views, merchant
Finance, mocked SSR and runner syntax all passed. Recursive JavaScript syntax:
**87/87**. Both release scripts compiled; all **314** frozen source hashes still
match the full run. The credential-gated release dry-run passed for **631 source
files + manifest**, but wrote no archive. Evidence:
`/tmp/opencode/gokeya-plain-language-final-local-20261206/`.

The owner's follow-up merchant-fee clarification was separately rechecked at
**6 December 00:29:56 UTC**: fresh actual-source contracts **15/15 PASS**, with
all **314** frozen source hashes unchanged. Independently parsed prior read-only
staging evidence confirms exactly **₦10,000 customer charge / ₦500 merchant fee /
₦9,500 merchant product payout**. No new remote query or live payout ran. The
first retained-evidence wrapper parser failed; only its delimiter selection was
corrected, not application/test assertions. Both attempts are retained at
`/tmp/opencode/gokeya-merchant-fee-clarification-20261206/`.

### Earlier source-only download — before the delivery repair

`python3 tool/package_release.py` and the separate
`python3 tool/verify_release_package.py` completed successfully. Archive:
`/sdcard/Download/gokeya-commerce-complete.zip`, **631 source files + manifest,
632 entries, approximately 27.5 MiB**. Independent verification: **21/21 PASS**,
including CRC, manifest agreement, **136 required files**, excluded dependency/
build/credential paths, secret scans and all **631** archived files matching
current local bytes. Documented staging test defaults remain explicitly reported
in the manifest; real local keys and the MFA secret are absent.

Logs and exact archive size/hash are outside the source tree at
`/tmp/opencode/gokeya-plain-language-release-20261206/`. Documentation changes
are included in the rebuilt/reverified package. This verifies source delivery,
  not a whole-app pass, provider transaction, native build or production release.
The refreshed delivery-repair package is tracked in report 34.

### Focused verification — 5 December 23:02–23:15 UTC

| Executed check | Result | Scope / evidence |
|---|---|---|
| Updated courier browser | **73/73 PASS, first attempt** | Shared exclusive lock; every remote request intercepted; plain-label and guest-mobile coverage. Local SPA, not deployed-site/upload/device-GPS proof. |
| Customer commission-display browser | **40/40 PASS, first attempt** | Actual checkout/status/receipt at 1366/768/390px and emulated print; synthetic remote data only. |
| Frozen-source courier/commission run | **2/2 suites PASS; exit 0** | **23:02:49–23:03:51 UTC**, all **314** sources unchanged. `courier-commission-current/`. |
| Fresh courier staging reads | **8/8 PASS** | Primary URL reverified; actual refreshed customer/merchant/admin sessions and anonymous/private-access denials; no business writes. `courier-staging-current/`. |
| Deployed commission calculation | **11/11 PASS** | **21:39:19 UTC**, synthetic inputs in a read-only transaction: quantities/stores, delivery exclusion, separately funded discounts, per-store kobo rounding; zero enabled providers. |
| Focused sign-in/access | **23/23 PASS, first attempt** | Actual staging Auth/read calls, no business writes. |
| Focused shopper audit | **282/282 PASS, first attempt** | **23:09:08–23:15:12 UTC**, 314 unchanged sources; browser-only payments. Independent focused evidence validation **9/9**. |
| Local commission contracts | **15/15 PASS** | Actual-source customer/merchant renderers and native source guards; not a native build. |
| Plain-language guards | **13/13 PASS** | Visible headings/titles/accessibility names/errors; standalone-comment false positive corrected; technical identifiers preserved. |
| Courier / portal helpers | **20/20; 21/21 PASS** | Current wording expectations and existing transport/lifecycle/readiness/safety contracts. |
| Deadline / font guards | **6/6; 3/3 PASS** | Actual-source mocked transport and font-loading contracts. |
| Recursive JS / runner syntax | **87/87 PASS; shell PASS** | Recursive project JS/MJS scan, excluding dependencies/build output; not the earlier 79-file top-level scan. |
| Payment views / merchant Finance / mocked SSR | **All PASS** | Current local contracts only. |

Focused evidence root: `/tmp/opencode/gokeya-merchant-commission-20261205/`.
Guest/pending/active courier, narrow GPS, customer-trail and mobile checkout/
receipt screenshots were opened and visually inspected. Earlier commission
harness failures remain retained; only fixture names/readiness timing changed,
not the money assertions. Native/provider execution remains blocked.

### Earlier checks and retained failures

| Executed check | Result | Scope / evidence |
|---|---|---|
| Courier backend SQL | **150/150 PASS** | Actual `anon`/`authenticated`/`service_role` switching, one rollback transaction; zero persisted fixtures verified. `/tmp/opencode/gokeya-courier-backend-20261205/`. Not Storage HTTP or device behavior. |
| Independent backend handoff | **9/9 PASS** | Source hashes, named test count, recorded migrations, zero cleanup counts and private bucket metadata. `backend-handoff-verification.json` under courier frontend evidence. |
| Courier helper/lifecycle/transport tests | **20/20 PASS** | Includes slow consent, a fresh post-consent reading, permission failure and navigation races. Earlier 13/15 failure retained, followed by 15/15 and 17/17 before expansion. |
| Portal audit safety/readiness helpers | **21/21 PASS** | Exact read RPCs allowed; all courier mutations and Storage-signing POSTs denied in the general read-only audit. |
| Courier browser, two process-group cleanup runs | **68/68 PASS twice, first attempts** | 18:10:41–18:11:56 UTC; all remote requests intercepted; 111 source files unchanged. Corrected GPS-detail geometry/captures verified. Prior cleanup failures remain retained. |
| Actual courier staging HTTP reads | **8/8 PASS** | Anonymous execution refusals, real-role workspace contracts, generic nonexistent-reference denial and own-merchant directory read; no created records. Earlier 7/8 failure was an incorrect expected HTTP status, not accepted order access. |
| Earlier JavaScript/runner syntax | **82/82 PASS; shell PASS** | Earlier `web/`, `merchant-dashboard/`, `tool/` JS and runner; `current-local-checks/summary.json`. |
| Payment views / merchant Finance / mocked SSR | **3/3 groups PASS** | Current local client/source checks only; providers not contacted. |
| Earlier successful shopper audit | **282/282 PASS** | 92 samples: 67 real-read / 25 mocked; independent report/ledger validation 27/27. One simulated 1,200,000-kobo debit, 400,000 + 800,000-kobo refunds, zero net debit. Later failed runs do not inherit this pass. |
| Portal mixed-source diagnostics | **FAIL** | 464/470, 703/714, 704/714; final attempt's ten sizing failures remain retained. All navigation/readiness/safety checks completed on attempt 3, but a failed mixed-source run is not a regression pass. |
| Merchant/staff focused current-source audit | **714/714 PASS** | 17:43:47–17:49:51 UTC; frozen 111-file source. Real sign-in/reads, no mocks or business writes; read-only navigation/layout/local invalid-form coverage, not persisted saves or backend mutations. |
| Fresh public catalog moderation SQL | **2241/2241 PASS** | Reexecuted after security recovery on staging, whole transaction rolled back. Three deployed catalog definitions match the recorded local moderation migration. |
| Definer access-boundary SQL | **228/228 PASS** | Rollback preflight and post-migration execution; 53-signature privilege inventory, actual role refusals, NULL/missing-sub/MFA/ownership, visibility and selected service mutation compatibility. |
| Fresh security / public visibility / payment architecture / checkout SQL | **All PASS** | 0042: 10 reported checks + cleanup; 0046: 16 + cleanup; 0049: 47 + cleanup; 0058: 25 grouped rows + 3 cleanup proofs. All whole-script rollback wrapped; no provider contacted. |
| Independent recovery evidence validation | **207/207 PASS** | Exact body-change set, owners/signatures/grants, migration byte identity, retained failures, SQL counts, zero fixture counts, disabled providers, two browser passes and capture geometry. Artifact validation only. |

Courier frontend evidence: `/tmp/opencode/gokeya-courier-frontend-20261205/`.
The focused merchant/staff run completed successfully under
`/tmp/opencode/gokeya-current-portal-courier-20261205/`. The subsequent full
**22-suite** run completed **20 PASS / 2 FAIL**, exit 1, at **19:04:11 UTC**;
all 308 source files remained unchanged. Carousel and site-navigation passes
required attempt 2. Guest discovery failed three attempts; shopper/payment
failed its launch lock guard three times before executing. This is not a full
pass. Portal **714/714** and courier **68/68** passed within that run.

Completed-run evidence validation passed **39/39**, which verifies the failed
run's artifacts rather than changing its test outcome. Post-run backend and
policy fingerprints matched; all providers remained disabled. New public-read
deadline tests passed **6/6** with local transport doubles. The completed
**20:51:10–21:04:16 UTC** font/deadline recovery retained **310** unchanged sources:
stalled headers recovered at **20.058 seconds**, stalled body at **20.276
seconds**, one request each; guest **4/4 PASS**, shopper **FAIL all 3 attempts**.
Raw network records show unreachable/pending/aborted reads. Successful server-log
responses do not establish browser receipt or resolve that transport problem.
Later focused/full results are separately recorded above; no current full pass
exists. Details: `docs/gokeya/32-full-regression-recovery-20261205.md`.
Historical results below retain their original dates and scope.

## Historical audit progression — 4 December 2026

Full scope and verification boundaries: `docs/gokeya/28-human-staging-audit.md`.
The focused shopper v2 pass, expanded v3 failures and failed merchant/staff handoff
have been independently reviewed. A new current-source focused run is in progress;
the final unchanged-source full regression remains pending.

| Focused browser test | Result | Scope |
|---|---|---|
| Shopper audit v2, through `tool/run_test_suite.sh test_human_payment_journey` | **268/268, first attempt** | 86 measured samples: 18 public/form routes plus 11 account sections at phone/desktop, real staging guest→bag→form-sign-in journey, ten browser-mocked payment states, receipt guards, synthetic debit/refund ledger, checkout regressions and late-response cases. Empty safety/runtime-failure arrays. Not provider accounting or full accessibility coverage; six support-label associations were flagged by measurements and remain a narrow follow-up. |
| Expanded shopper v3, same focused runner | **FAIL, all 3 attempts** | Attempt 1: **135/136**, 56 samples, all 21 public/form route entries at both viewports and all 11 mobile account sections, then desktop account readiness failure. Attempt 2: **31/32**, 4 samples, mobile catalogue load failure. Attempt 3: initial config fetch refused `::1:8788` before report initialization. No browser payment/ledger sequence reached. The raw v3 JSON is attempt 2, not the last attempt; retained logs are authoritative for all attempts. |
| Portal handoff, latest extensive attempt | **633/640, FAIL** | Six layout failures plus `/admin` readiness failure; 12 HTTP 400 responses. Reached nine merchant routes, 14 admin sections, 18 dialog×viewport cases and 36 dismissals; did not finish direct-mobile/admin-320px and final safety assertions. Later CSS changes were not included in this browser result. |
| Independent handoff evidence verification | **PASS** | All ten source files match the frozen manifest; all six saved browser reports match their recorded SHA-256 hashes, passed/total counts and fatal messages. Evidence: `/tmp/opencode/gokeya-parent-integration-20261204/handoff-evidence-verification.json`. This verifies the handoff, not a green portal regression. |

Executed **4 December 14:20:26–14:27:26 UTC**. Evidence:
`/tmp/opencode/human-shopper-balance-regression-v2/`. The parent independently checked
the saved report, the synthetic ledger totals and both captured screenshots. Expanded
v3 routes and the later support-label correction are not included in this result.

v3 evidence: `/tmp/opencode/human-shopper-balance-regression-v3/`. After that run,
all six labels received matching `for` attributes and the harness gained a named-control
assertion at both viewports. Six-file syntax and **35/35** source/stubbed-predicate checks
passed; the label addition is still awaiting browser verification in the final full run.
The subsequent parent integration run uses IPv4-first Node resolution and source
hashing. `/tmp/opencode/human-shopper-current-source-20261204/` was interrupted by
a server restart and has no completed result or source-integrity pass; it is not
counted as a successful rerun. The new focused evidence directory is
`/tmp/opencode/gokeya-current-focused-20261204/` (result pending).

**First expanded run failed** (`/tmp/opencode/human-final-regression/`): the 19 older
suites emitted PASS (portal Back/Forward required attempt 2), but the shopper audit stopped
at an unreachable header navigation target (**26/27**, 3 measured samples on its last
attempt) before browser balances ran, and the portal audit retained layout/dialog failures
then sign-in/readiness failures. The runner itself exited **2** after it was edited while
Bash was still executing it. Current shell syntax passes; a clean frozen-source final run
is still required. Full attempt history is in `docs/gokeya/28-human-staging-audit.md`.

| Test | Result | Scope |
|---|---|---|
| `node tool/test_staging_lookup_limits.mjs` | **5/5 passed** | Live anonymous REST, guarded to the selected staging project: internal counters/helpers inaccessible; exactly 20 allowed / 5 blocked reference lookups; another invalid reference remains usable. No order/payment record created. Does not test the separate 240-per-client threshold. |
| `node tool/test_payment_views.mjs` | **PASS** | Escaping, verified-success/refund guard, pending/error wording, unpaid labels, provider-link/session checks, and admin gross-collection summaries that exclude unverified/mismatched records and count created/pending/processing without claiming a failed payment proves no debit. |
| `node tool/test_portal_audit_helpers.mjs` | **PASS** | Fail-closed business-write interception, narrow Auth/read-RPC allowlists and diagnostic redaction retaining column selections without exposing filter values/tokens. This is a local helper contract, not browser safety completion. |
| JavaScript and runner syntax | **73/73 JavaScript files PASS; shell PASS** | `node --check` over `web/`, `merchant-dashboard/` and `tool/`; `bash -n tool/run_test_suite.sh`. Syntax does not verify rendered layouts or remote APIs. |
| `node tool/test_merchant_finance.mjs` | **PASS** | Backend summary key and deduction signs; no actual payout or settlement. |
| `node tool/website_smoke_test.mjs` | **PASS** | Locally mocked SSR/SEO/catalogue smoke contracts. |
| Runner shell syntax / release-script Python compile | **PASS** | `bash -n tool/run_test_suite.sh`; in-memory compile of both release scripts. |
| Detached-server lock regression | **PASS** | Isolated reproduction showed an inherited descriptor can keep flock held after its launcher exits. The actual replacement runner helper started a fake Node server with no inherited lock descriptor; a second exclusive lock acquired while that server was still alive. No app/dev-server restart was needed. |

**MCP reconnect:** the primary project-scoped `supabase` connection now independently
returns **`https://ychrpqszowkdaywtfmca.supabase.co`**. The approved workspace-only
configuration is `.opencode/opencode.json`; no global/secondary connection was changed.
The account-level project list omits staging, but does not override this verified scoped
identity. After URL verification, read-only schema, issue and bounded log calls succeeded.
Logs for **2026-12-04 17:55–18:10 UTC** recorded 12 SQLSTATE `42703` errors matching the
portal's HTTP 400s: invalid SQL-style aliases in orders, merchants and assignments, and
nonexistent `referral_commission_audit.merchant_id`. Those query defects are now fixed
locally and await browser confirmation. The 56 anonymous-executable security-definer
warnings remain under individual review. Fresh privileged regressions are not yet claimed;
the SQL results below retain their historical dates. `supabase-second` remains unverified
for staging; CLI/direct-database fallback is still unavailable.

## Previous user-flow regression — 2 December 2026

| Test | Result | Scope |
|---|---|---|
| `tool/run_test_suite.sh` | **19/19 suites passed** | Full isolated browser/API suite: sign-in, browsing, cart and checkout vouchers, customer navigation, merchant/staff surfaces, and Back/Forward. |
| `node tool/test_voucher_flow.mjs` (through the full runner) | **39/39, 0 skips** | Voucher discovery, applying/removing/replacing discounts, refusal cases, and checkout request contract. Checkout options and submission are stubbed in-browser; the request is intercepted before it reaches Supabase Functions, so this test creates no order and contacts no payment provider. |
| `tool/run_test_suite.sh test_site_navigation` | **PASS** | Customer routes, session/bag persistence, and Back/Forward. |
| `tool/run_test_suite.sh test_portal_back_navigation` | **PASS** | Merchant/staff navigation and Back/Forward; Finance is included. |

The voucher harness was corrected after three earlier identical failures: it now mocks a permitted sandbox option and intercepts the current provider-independent checkout endpoint. Its source checks follow the shared checkout path and transactional database voucher revalidation rather than the legacy provider adapter. No application payment-provider or production setting was changed. Logs are in `/tmp/opencode/test_voucher_flow.log` and `/tmp/opencode/test_site_navigation.log`, `/tmp/opencode/test_portal_back_navigation.log`.

## Payment backend SQL regressions — 2 December 2026

The following were run against **staging only** via Supabase SQL execution. Fixtures are randomised
and each payment test block removes its own accounts, orders and payment records, then asserts no
test fixtures remain. No provider is contacted by these database tests.

| Test | Result | Notes |
|---|---|---|
| `supabase/tests/0049_payment_architecture_test.sql` | **47 assertions passed + cleanup proof** | Re-run after migration `0062`, then re-run after `0063`; providers remained disabled after the test. |
| `supabase/tests/0058_payment_checkout_atomicity_test.sql` | **All checks passed; 3 cleanup proofs** | Checkout/idempotency, exact multi-store money allocation, verified transitions and mismatch handling, webhook claim/retry, item and cumulative refunds, stock restoration, customer status, and safe-column/server-only access. |
| Staging post-test read | **0 payment intents, 0 payment-test orders/accounts, 0 enabled providers** | Read-only verification after the completed suite. |

The new pending-intent status check initially reproduced a defect: an existing pending payment
intent returned `awaiting` rather than `processing`. Migration
`supabase/migrations/0063_payment_status_pending_intent.sql` was applied to staging only. The full
`0058` regression then passed, confirming `processing` with `receipt_available=false` and no payment
object exposed. Its manual rollback is present but **has not been executed**.

These SQL results are not provider sandbox evidence. A hosted checkout, valid/invalid signed webhook,
provider-confirmed refund, actual PDF/print/share output, Flutter build, APK or device test remains
unverified/blocked. The later browser-only payment audit is tracked separately above.

## Payment client and merchant Finance checks — 2 December 2026

| Test | Result | Scope |
|---|---|---|
| `node tool/test_payment_views.mjs` | **PASS** | Escaped payment markup, safe provider-link allowlist, and session-stored link validation. |
| `node tool/test_merchant_finance.mjs` | **PASS** | Finance summary reads `processing_fees_kobo`; discount, commission, processing fee and refund rows display as deductions. |
| `node tool/website_smoke_test.mjs` | **PASS** | Existing SSR, SEO, escaping, and catalogue smoke coverage. |
| `tool/run_test_suite.sh test_portal_back_navigation` | **50/50 checks passed on attempt 2** | Merchant Back/Forward on all routes including Finance; phone navigation; staff portal desktop/mobile. Attempt 1 could not start Chromium. |
| Supplied headless Chromium CDP execution report | **14 routes passed** | Customer checkout/payment result/receipt, admin payment panels and merchant Finance rendered without JavaScript errors; the temporary probe was removed, so its exact command is not retained here. No provider hand-off occurred. |
| `PAXI_MODE=vp PAXI_VP=mobile-390 node tool/test_responsive_human.mjs` | **PASS** | General customer site at 390×844; this is not a payment-route viewport test. |
| Targeted `node --check` and Python compile checks | **PASS** | Changed JavaScript modules and package scripts parse/compile. |

These 2 December checks verify selected client contracts and route rendering, not a
payment-provider journey. Payment-specific viewport coverage had not been run at that date;
the 4 December browser-only matrix is recorded above. Full accessibility and provider
verification remain outstanding; provider credentials and native Turnstile are unavailable.

## How to reproduce

```bash
python3 tool/prepare_test_sessions.py     # real staging sessions -> /tmp/paxi_test_sessions.json
cd web && node dev-server.mjs              # website on :8788
cd merchant-dashboard && node dev-server.mjs   # merchant portal on :8789
```

`tool/test_all_accounts.mjs` is not idempotent: run `supabase/tests/reset_audit_fixtures.sql` on staging first.

**Run the browser suites with `tool/run_test_suite.sh`** (or `tool/run_test_suite.sh <suite>`).
When other audit agents/sessions can be active, serialize all browser execution:

```bash
flock -x /tmp/opencode/gokeya-human-test.lock env GOKEYA_HUMAN_TEST_LOCKED=1 \
  GOKEYA_TEST_LOG_DIR=/tmp/opencode/gokeya-regression bash tool/run_test_suite.sh
```

Several suites spawn a headless Chromium on a fixed debugging port and do not always reap it on
exit. Running them all back-to-back in one shell leaves 10+ Chromium processes alive, exhausts
the 3.8 GB of RAM on this device and collides on the fixed ports (9333, 9555, 9575). The runner
executes each suite in isolation and reclaims the Chromium processes in between. This reduces
resource interference; **each failure still needs diagnosis** and is not automatically a product
defect. This was observed and diagnosed during Phase 1 — see the note below.

The runner additionally, before **every** suite: restarts either dev server if it has died, waits
for the staging host to resolve (a saturated device fails DNS with `EAI_AGAIN`), re-runs
`tool/prepare_test_sessions.py` (the admin AAL2 session minted by the MFA challenge is
short-lived, and a long run otherwise hits `JWT expired` mid-suite), and **retries a failing suite
up to three times**, keeping one log per attempt (`<suite>.attempt1.log`, `.attempt2.log`, …). A
suite that only passes on a later attempt is reported as `PASS … [passed on attempt N]`, so an
environmental failure is never presented as a clean first-time pass. The reason for the retries is
recorded in `docs/KNOWN_ISSUES.md` (item 27): on this device the app needs **3–8 seconds** to load
its 51-file module graph, and the disk can fill up completely.

The runner now lists **23 suites**, including the two Phase 5 suites (`test_site_navigation` and
`test_portal_back_navigation`), the shopper/payment and merchant/staff human-style
audits, `test_courier_browser` and `test_commission_browser`. Both courier and
commission browser suites intercept every remote request and skip real staging
credential/network preparation; all other suites retain it.
The configured suite count is not evidence of a passing 23-suite run.

**Fixture ordering.** `tool/test_all_accounts.mjs` must run against freshly reset fixtures, and
the fixtures must be reset again afterwards, or `test_portal_ui_actions` fails with
"test order not shown" and `test_merchant_flow` renders the wrong section heading:

```
apply supabase/tests/reset_audit_fixtures.sql   ->  node tool/test_all_accounts.mjs
apply supabase/tests/reset_audit_fixtures.sql   ->  tool/run_test_suite.sh
```

`test_product_discovery` needs one genuine approved customer review, which the runner seeds and
removes around the suite through `tool/seed_review_fixture.mjs`.

`test_voucher_flow` uses two staging vouchers that survive the run — one belonging to another store
and one already used by the customer. They are created by `supabase/tests/seed_voucher_fixtures.sql`
(idempotent), so those cases do not silently turn into skips. The checkout submission itself is
browser-stubbed and intercepted; the test does not create a payment or order.

## Historical executed suites (passed runs and retained retry history)

### Phase 5 run — 30 November 2026

| Suite | What it covers | Result | Command |
|---|---|---|---|
| Full browser suite | All 19 browser/API suites in isolation | **19/19 suites, 0 failures** | `bash tool/run_test_suite.sh` |
| Three-account action audit | 58 customer/merchant/admin API actions + role isolation | **58/58** | `node tool/test_all_accounts.mjs` |
| Site information architecture | Canonical addresses, curated homepage, guest wishlist gating, category → catalogue, Back/Forward, `/account?section=wishlist` redirect, real wishlist data, Back keeps the session and the bag, settings danger zone and the two-step close-account dialog, the signed-in phone navigation, no dead ends | **41/41** | `node tool/test_site_navigation.mjs` |
| Portal back navigation | Every merchant workspace page (Back/Forward, session kept), the phone drawer, all fourteen staff sections, the staff portal shell, "Back to the marketplace", the separate staff addresses, the staff phone drawer | **47/47** | `node tool/test_portal_back_navigation.mjs` |
| Phase 5 SQL visibility | Public product, image, variant and campaign visibility for shopper / owner / staff, and the order-timeline policy for customer and merchant | **17/17** | `supabase/tests/0046_public_read_visibility_test.sql` |
| Phase 5 SQL wishlist read | The scoped saved-items function returns the caller's own items with name, price, picture and store, refuses another customer's items, and is not callable anonymously | **7/7** | `supabase/tests/0047_customer_wishlist_read_test.sql` |
| Phase 5 SQL account closure | Closure is scoped to the caller, requires the exact confirmation word, scrubs the profile, deletes personal rows, retains order and financial history, disables the sign-in identity, and cannot be called by a stranger or anonymously | **12/12** | `supabase/tests/0048_customer_account_closure_test.sql` |

**The full run passed every suite on its first attempt** once the device had room to breathe (see
the environment note below).

The **final** Phase 5 regression (after the two back-navigation harness fixes) is
`/tmp/opencode/regression11`: **19 suites | PASS 19 | FAIL 0**. One suite —
`test_portal_back_navigation` — needed **one retry**: on attempt 1 the merchant sign-in itself
failed ("the merchant signs in to the standalone workspace"), so every check that depended on it
failed with it (10/31), and the staff half failed with an expired admin session. Attempt 2
passed 47/47. The runner reports this honestly as `PASS … [passed on attempt 2]`.

An earlier run of the same suite on the same day failed nine suites. Every failure log was read
and every one had the same two causes, both environmental and neither a product defect:

* the device's filesystem had reached 100 % (273 MB free), which killed the development server
  mid-run — `test_guest_to_account` recorded "Dev server did not become reachable on :8788", and
  the suites that followed could not render the application at all;
* the resolver failed with `getaddrinfo EAI_AGAIN ychrpqszowkdaywtfmca.supabase.co`, so
  `test_voucher_flow` could not reach staging at all, `test_product_discovery` loaded no products
  ("We could not load products just now"), `test_site_navigation` found no product to save, and
  `test_all_accounts.mjs` reported one action as "fetch failed".

The npm cache was cleared (2.9 GB recovered), the orphaned Chromium processes were reaped, and the
runner was hardened: the dev-server readiness window was widened from 20 s to 60 s and a
staging-host resolution check was added before every suite. The complete suite then passed 19/19 on
the first attempt, and the nine suites that had failed were each re-run and passed.

Two harness defects were also found and fixed while investigating this, and both were real bugs in
the **tests**, not in the application:

* `tool/test_site_navigation.mjs` pressed the browser Back button with `Page.goBack`, which recent
  Chromium builds have **removed** (`-32601 "'Page.goBack' wasn't found"`). The suite now reads the
  navigation history with `Page.getNavigationHistory` and opens the previous entry with
  `Page.navigateToHistoryEntry` — the same pair of commands the browser itself uses. The earlier
  "Back does not work" result was a harness artefact: the application's own back behaviour was
  verified working before the suite was corrected.
* `tool/test_site_navigation.mjs` also had a misspelled property (`home.featuredCards` for
  `home.featuredCards`), which made the featured-card count read `undefined` and fail the check.

### Phase 3–4 and human-centred audit run — 29 November 2026

| Suite | What it covers | Result | Command |
|---|---|---|---|
| Full browser suite | All 17 browser/API suites in isolation | **17/17 suites, 0 failures** | `bash tool/run_test_suite.sh` |
| Three-account action audit | 58 customer/merchant/admin API actions + role isolation | **58/58** | `node tool/test_all_accounts.mjs` |
| Voucher suite | Discovery, apply, invalid, expired, minimum spend, usage limit, wrong product, wrong store, already used, duplicate, removal, server-side total, request contract | **37/37, 0 skips** | `node tool/test_voucher_flow.mjs` |
| Role-separation inspection | Customer / merchant / staff experiences, each in a real browser | **23/23** | `/tmp/opencode/audit/roles-inspection.mjs` |
| Customer-settings inspection | Addresses, profile, username, e-mail, password, notifications, privacy, legal pages | **20/20** | `/tmp/opencode/audit/settings-inspection.mjs` |
| Responsive sweep | 10 viewports × 4 customer routes, measured in a browser | **40 measurements, no overflow** | `/tmp/opencode/audit/responsive-sweep` (evidence in `docs/gokeya/evidence/responsive/`) |
| Phase 1 SQL security | Referral ownership, location audit authorisation, order-lookup rate limiting, fixture cleanup | **10/10** | `supabase/tests/0042_security_hardening_test.sql` |
| Phase 2 SQL discovery | Public-catalogue rules, approved-review-only ratings, faceted behaviour, facet metadata, cleanup | **13/13** | `supabase/tests/0043_product_discovery_test.sql` |

> The **17-suite** figure is the Phase 3–4 run. Phase 5 then added the
> information-architecture and portal back-navigation suites for **19**. The runner is now
> configured for **21**, including the two human-style audits; see the dated results above.

The **final** run of the complete suite (after the documentation and release-package work) was
**17/17 on the first attempt** — no suite needed a retry.

An earlier run of the same suite needed a second attempt for three suites
(`test_web_login`, `test_human_browse`, `test_auth_access_control`). Each first-attempt log was
read: the sign-in had not completed inside a 20-second wait, the product detail page had not filled
in yet, and one `fetch` failed. All three are the documented symptoms of a 100 % full disk with
3.8 GB of RAM under heavy swap. Two of those waits were widened, and the final run confirmed the
whole suite is then stable first-attempt.

### Earlier suites

| Suite | What it covers | Result | Command |
|---|---|---|---|
| Product discovery | Search, category/price/on-sale/rating facets, sort, pagination, URL state, ratings on cards, facet metadata, uncaught page errors | **23/23** | `node tool/test_product_discovery.mjs` |
| Phase 2 SQL discovery | Public-catalogue rules, approved-review-only rating aggregates, faceted behaviour, facet metadata, cleanup | **13/13** | `supabase/tests/0043_product_discovery_test.sql` |
| Access control | Admin front door (guest/customer/merchant/staff-without-MFA blocked), API `is_staff` checks, admin MFA completion, mobile menu auth state, customer + admin drawer behaviour, merchant handoff, merchant asset MIME | **23/23** | `node tool/test_auth_access_control.mjs` |
| Phase 1 SQL security | Referral ownership, location audit authorisation, order-lookup rate limiting, fixture cleanup | **10/10** | `supabase/tests/0042_security_hardening_test.sql` |
| SSR smoke | SSR routes, SEO, sale price, escaping, sitemap/robots, public config, filters | PASS | `node tool/website_smoke_test.mjs` |
| Auth API | 18 live checks (login, profile, wishlist, addresses, tickets, catalogue, RLS, logout) | 18/18 | `node tool/test_auth_flows.mjs` |
| Three-account action audit | 58 customer/merchant/admin API actions + role isolation | 58/58 | `node tool/test_all_accounts.mjs` |
| Portal UI | All three dashboards reach their workspace | 6/6 | `node tool/test_portal_ui_actions.mjs` |
| Portal routing | Unauthenticated `/admin` redirects to `/admin/login` | PASS | `node tool/test_portals_carousel.mjs` |
| Carousel gestures | Real touch swipe, mouse drag, trackpad wheel, vertical isolation | 9/9 | `node tool/test_carousel_human.mjs` |
| Guest → account | Browse, gated checkout, sign-in, session persistence, sign-out | 4/4 | `node tool/test_guest_to_account.mjs` |
| Merchant workspace | Login, nav sections, settings save, hamburger, product-review link | 19/19 | `node tool/test_merchant_flow.mjs` |
| Responsive | 10 viewports 320×568…1920×1080, no overflow, shell checks | ALL PASS | `node tool/test_responsive_human.mjs` |
| Brand check | 11 routes free of visible PAXI (technical refs excluded) | PASS | `node tool/test_gokeya_brand_check.mjs` |
| Homepage UX | Carousel UX, trust animation, reduced motion, no old labels | PASS | `node tool/test_home_ux.mjs` |
| Human browse | Scroll, search, product detail image/description, footer links | PASS | `node tool/test_human_browse.mjs` |
| Reviews UI | Product ratings block, customer workspace, admin moderation | PASS | `node tool/test_reviews_ui.mjs` |
| Mobile menu | Hamburger toggles | PASS | `node tool/test_mobile_menu.mjs` |
| Web login | Website login reaches dashboard | PASS | `node tool/test_web_login.mjs` |
| Wrangler builds | Web + merchant function bundles compile (Wrangler 4.168.0) | PASS | `npm run build:functions` (each app) |
| Release package | Credential-gated source zip: exclusions, credential scan, archive integrity | PASS | `python3 tool/package_release.py` |
| Release package (independent) | The finished zip re-read by a separate script that does not import the packager | **20/20** | `python3 tool/verify_release_package.py` |

## Previous release package verification — 20/20 independent checks (2 December 2026)

Archive: `/sdcard/Download/gokeya-commerce-complete.zip` (591 source files + manifest, 592 entries,
27.3 MB) — rebuilt after the 2 December voucher-harness fix and documentation updates.

The packager's own credential scan passed before the archive was written, and the finished archive
was then re-read by `tool/verify_release_package.py` — a separate script that deliberately does
**not** import `package_release.py`, so a defect in the packager cannot hide behind the packager's
own report.

| # | Independent check | Result |
|---|---|---|
| 1 | Zip CRC integrity (every entry readable) | PASS |
| 2 | No forbidden path segment (`node_modules`, `.npm-cache`, `.wrangler`, `__pycache__`, `.dart_tool`, `build`, `.git`) and no `.dev.vars` | PASS |
| 3 | Manifest file list matches the archive in both directions | PASS — manifest 591 / archive 591 |
| 4 | Manifest `file_count` matches the listed files | PASS — `file_count=591 listed=591` |
| 5 | Manifest `credential_scan.result` is `PASS` | PASS |
| 6 | All required project phases, payment code, migrations, rollbacks, tests and docs present (**95 required files**) | PASS |
| 7 | No required file is empty | PASS |
| 8 | The three example configuration templates are present | PASS |
| 9–17 | No `sb_secret_` key, JWT, private-key block, Flutterwave secret, service-role key, payment-secret assignment, turnstile-secret assignment or SMTP-password assignment | PASS |
| 18–19 | The literal `web/.dev.vars` and `merchant-dashboard/.dev.vars` anon keys are absent | PASS |
| 20 | The literal staging MFA TOTP secret is absent | PASS |

The staging project id and the documented staging test-account password are **reported** in the
package manifest as staging-only values, not treated as blocking secrets.

That 591-file manifest covered the repository source as of 2 December, including the voucher
test-harness repair and its updated verification notes. It did not contain the later human-style
audit changes and was superseded by the **6 December** source package recorded above. Both
packages exclude local dependency caches, build output, and both `.dev.vars` files.


## Phase 1 verification detail

### Access-control suite (`tool/test_auth_access_control.mjs`) — 23/23

| Check | Expected | Actual |
|---|---|---|
| `is_staff` RPC, customer session | not staff | `false` |
| `is_staff` RPC, merchant session | not staff | `false` |
| `is_staff` RPC, staff AAL2 | staff | `true` |
| `is_staff` RPC, staff AAL1 (no MFA) | not staff | `false` |
| Guest → `/admin/dashboard` | blocked | redirected to `/admin/login`, no shell |
| Customer → `/admin/dashboard` | blocked | `/admin/login`, notice "This account is not authorized for administration." |
| Merchant → `/admin/dashboard` | blocked | `/admin/login` |
| Staff without MFA → `/admin/dashboard` | blocked | `/admin/login`, notice "Admin access requires multi-factor authentication. Complete MFA and sign in again." |
| Staff with MFA → `/admin/dashboard` | allowed | 14 sections rendered |
| Admin sign-in (password only) | asks for the code | authenticator-code form shown |
| Invalid authenticator code | rejected | "That code was not accepted…" |
| Valid authenticator code | session upgraded | stored session `aal2`, control centre opened with 14 sections |
| Mobile menu, signed out | Sign in / Create account | both present |
| Mobile menu, signed in | Account / Sign out | present, no "Create account" |
| Customer drawer, closed | 11 sections, official brand image | 11 sections, `<img>` brand mark |
| Customer drawer, open | backdrop + focus on close button | backdrop visible, focus on `.cd-nav-close` |
| Customer drawer, Escape | closes + returns focus | `aria-expanded=false`, focus back on the toggle |
| Customer drawer, backdrop click | closes | `aria-expanded=false` |
| Customer drawer, section chosen | closes + active state | `aria-expanded=false`, `is-active` on `orders` |
| Admin drawer | 14 sections, Escape closes | 14 sections, `aria-expanded=false` after Escape |
| Merchant handoff | points at the portal, no token in the URL | link to `:8789/dashboard`, URL token-free |
| Merchant sign-in | no cross-origin session | no `paxi-merchant-session` created |
| Merchant brand assets | image content types | 6 assets `image/svg+xml` / `image/png`, no HTML fallback |

### Phase 1 SQL suite (`supabase/tests/0042_security_hardening_test.sql`) — 10/10

| Step | Result |
|---|---|
| A1 | customer cannot create a referral code for another user |
| A2 | customer can create a referral code for their own account |
| A3 | merchant owner can create a referral code for their own store |
| A4 | merchant cannot create a referral code for an unowned store |
| A5 | staff can create a referral code on behalf of a store |
| B1 | non-staff cannot write the location audit trail |
| B2 | staff can record location access for a real order |
| B3 | location audit rows require an existing resource |
| C1 | legitimate anonymous order lookup still works |
| C2 | order lookup is rate limited (19 allowed, 6 blocked of 25) |
| cleanup | 0 leftover users / merchants / orders / campaigns |

## Bugs found and fixed during Phase 1

1. **Drawer focus was not moved to the close button** — the panel is `visibility: hidden` for the first transition frame, so the synchronous `focus()` call was rejected. Fixed in `web/customer-dashboard.js` and `web/admin-dashboard.js` (focus on the next frame with one timed retry). Regression-tested.
2. **Staff without MFA were told they were "not authorized"** — `is_staff()` requires AAL2, so the MFA-specific message was unreachable. Fixed in `web/app.js` by reading the caller's own `staff_roles` row (self-scoped RLS) purely to explain the refusal.
3. **No way to complete MFA from the interface** — staff could never obtain an AAL2 session from the portal. Added the TOTP challenge step in `web/portal-login.js` (server-verified, secret never exposed).
4. **`tool/test_mobile_menu.mjs` was flaky** — it queried the Chromium debugging endpoint after a fixed 1.5 s wait. Now retries for up to 15 s.
5. **Test sessions were not reproducible** — the suites depended on `/tmp/paxi_test_accounts.py`. Added `tool/prepare_test_sessions.py` to the repository.
6. **The suites could not be run back-to-back** — running all 15 browser suites in a single shell left 14 orphaned Chromium processes, exhausted the 3.8 GB of RAM (swap thrashing) and collided on the fixed debugging ports. Eight suites then failed with "Chromium did not start", "ECONNREFUSED", "fetch failed" and "ECONNABORTED" — **all environmental, not product defects**. After clearing the orphaned processes, **every one of the eight suites passed on its own**, and the complete set of 15 passed when run with `tool/run_test_suite.sh` (one suite at a time, Chromium reclaimed in between). The runner was added to the repository so this is reproducible.
7. **A second run still showed 3 failures, again not product defects** — `test_auth_access_control` failed with `JWT expired` (the admin AAL2 session minted by the MFA challenge is short-lived and the run outlasted it), `test_merchant_flow` rendered the wrong section heading and `test_portal_ui_actions` could not find the test order (both caused by `test_all_accounts.mjs` having left the shared staging fixtures mutated). Fixed by making `tool/run_test_suite.sh` refresh the staging sessions before every suite, and by documenting the mandatory fixture-reset ordering. With the fixtures reset, the final isolated run passed **15/15 suites, 0 failures**.

## Phase 2 verification detail

### Product-discovery suite (`tool/test_product_discovery.mjs`) — 23/23

| Check | Expected | Actual |
|---|---|---|
| Discovery layout | ready once a facet rail exists | `pdr-layout--ready` applied |
| Catalogue | real products from staging | ≥ 1 card rendered |
| Result count | a real count, not a placeholder | "N product(s) found" |
| Category facet | rendered from server data | ≥ 2 categories with counts |
| Sort control | five options | 5 |
| Price inputs | minimum and maximum | 2 |
| Search | filters the catalogue and writes the term to the URL | `?q=PAXI+TEST` |
| Category facet | filters the catalogue and writes the filter to the URL | `?category=` present |
| Sort control | changes the order and writes the choice to the URL | `?sort=price_asc` |
| Invented zero ratings | none | 0 cards with a zero rating |
| Rating agreement | the rendered rating matches the server data | no mismatch |
| Real rating | shown only for a product with an approved review | `5.0 (1)` with 5 filled stars |
| Assistive technology | the rating is announced | `aria-label` "Rated 5.0 out of 5 from 1 review" |
| Rating facet | rendered with a real count | count > 0 |
| Rating facet | filters the catalogue and writes the filter to the URL | `?rating=` present |
| Shared URL | restores the search term | "PAXI TEST" |
| Shared URL | restores the sort order | `price_asc` |
| Price bound | applied and recorded in the URL | `?min=1` |
| Page hygiene | no uncaught page errors | `[]` |

### Phase 2 SQL suite (`supabase/tests/0043_product_discovery_test.sql`) — 13/13

| Step | Result |
|---|---|
| A1 | a draft product is not visible in the public catalogue |
| A2 | out-of-stock products and products from unapproved stores are hidden |
| A3 | approved, in-stock products from approved stores are visible |
| B1 | the rating aggregate counts approved reviews only (4.5 from 2 approved reviews) |
| B2 | a product whose only review is still awaiting moderation reports no rating |
| C1 | faceted search returns `items`, `total` and `facets` |
| C2 | the category filter narrows the result set |
| C3 | the minimum price filter keeps only products at or above the bound |
| C4 | the on-sale filter keeps only discounted products |
| C5 | the minimum rating filter keeps only products at or above the rating |
| C6 | price sorting is applied in both directions |
| C7 | pagination returns the requested page and keeps the true total |
| cleanup | 0 leftover products / merchants / reviews |
| D1 | the facet metadata describes the real result set (categories, price bounds, on-sale count) |

The rating the browser suite asserts on is **not** a hand-written row: `tool/seed_review_fixture.mjs`
creates it through the real customer path (admin `admin_override_delivery` → customer
`submit_product_review` → admin `admin_moderate_review`) and removes it afterwards.

## Bugs found and fixed during Phase 2

1. **A stale render overwrote the page the merchant had just navigated to.** Two instances: the
   Analytics view (`merchant-dashboard/analytics.js`) and every other async page renderer in
   `merchant-dashboard/app.js`. A slow `products` response that resolved after the merchant had
   already opened `orders` replaced the Orders page with the Products table — observed in the
   browser suite as `Nav section /orders — heading="Products"`. Fixed with a load token plus a
   route guard in Analytics, and centrally with a route epoch that invalidates an in-flight render
   when the route changes.
2. **The "Shop by Market" category tiles never filtered anything** — the filter sat inside the URL
   fragment (`/#discover?category=…`), which the catalogue never read. Now `/?category=…#discover`.
3. **The server-rendered homepage had an empty product grid** after the discover markup was
   synchronised across `web/app.js`, `web/index.html` and `web/functions/index.js`. The SSR now
   renders the real cards and a real status line.
4. **A draft product was publicly visible** — `get_public_catalog()` had no `approval_status`
   filter. Closed by migration 0043.
5. **The review fixture could not be re-seeded** — `admin_override_delivery` refuses an order that
   is no longer in progress. The seed script now checks the order status first.
6. **The `isSearchTile` handler threw a `ReferenceError`** — fixed in `web/catalog-query.js`.

Test-harness defects (not product defects): the Chromium startup race, the `Page.navigate` race in
`test_human_browse.mjs`, a mobile-menu assertion that opened the menu before the injected session
had been applied, fixed sleeps instead of waiting for the catalogue to settle, and the transport
failures (`EAI_AGAIN`, `ECONNREFUSED`, `fetch failed`) caused by the saturated device.

## Phase 5 verification detail

### Site information architecture (`tool/test_site_navigation.mjs`) — 41/41

| Area | Check | Actual |
|---|---|---|
| Homepage | carries a curated selection, not a second catalogue | `featured=true catalogue=false` |
| Homepage | the curated selection contains real product cards | 1 card (the staging catalogue holds one approved product) |
| Homepage | the header points at the canonical addresses, not at a homepage catalogue anchor | `/ /discover /categories /order-track /#how-it-works /discover /categories /wishlist /account?section=orders /discover /support /login /register` |
| Catalogue | `/discover` owns the only filterable catalogue | layout, facets and sort all present |
| Categories | `/categories` has its own screen of market cards | 14 cards |
| Categories | it is not a copy of the catalogue | no facet rail, no sort control |
| Categories | every card links into the catalogue | `/discover?category=fashion`, `…shoes`, `…bags` |
| Categories | the counts come from the server, not from the browser | "1 product", "0 products", "0 products" |
| Wishlist | a guest who opens `/wishlist` is asked to sign in | `/login` with a readable notice |
| Back/Forward | a category card opens the filtered catalogue, Back returns to `/categories`, Forward returns to `/discover?category=fashion` | all three confirmed |
| Redirects | `/account?section=wishlist` redirects to `/wishlist` | `/wishlist`, wishlist screen rendered |
| Wishlist | a real product is saved and read back through the scoped function | name, price and store shown; 0 "unavailable" cards |
| Back | Back from `/wishlist` returns to `/account` and keeps the session and the bag | session kept, bag kept |
| Account | the account page keeps a summary of the wishlist and a link to it | summary and link both present |
| Settings | the close-account area is clearly separated and sits below the ordinary settings | present, last |
| Settings | the confirmation opens, starts on step one and cannot be continued without typing `DELETE` | button disabled until the word is typed |
| Settings | a wrong word keeps the button disabled; the exact word unlocks it; the word is accepted without regard to capitalisation | all three confirmed |
| Phone | the signed-in bottom navigation has five destinations and replaces the public one | 5 items, public bar hidden |
| Dead ends | every internal link resolves to a real screen | no dead ends |

### Portal back navigation (`tool/test_portal_back_navigation.mjs`) — 47/47

| Area | Check | Actual |
|---|---|---|
| Merchant | signs in to the standalone workspace | `/dashboard` |
| Merchant | Back from every workspace page returns to the previous page | `/store`, `/products`, `/orders`, `/coupons`, `/referrals`, `/analytics`, `/settings` — all correct |
| Merchant | Back keeps the merchant signed in, the chrome present and no error page | confirmed on every page |
| Merchant | Forward returns to the page the merchant left | confirmed on every page |
| Phone | the drawer opens, carries all eight workspace pages and closes behind the page it opened | 8 links |
| Phone | Back returns to the previous page, keeps the session, does not reopen the drawer and does not overflow | confirmed |
| Staff | the control centre opens for a staff member with MFA | 14 sections |
| Staff | every section opens and renders | 13 in-page sections opened (the 14th is a separate address) |
| Staff | the control centre keeps its own portal shell | no site header, no bottom tab bar, no public footer |
| Staff | the session survives moving through every section | confirmed |
| Staff | there is a way back to the marketplace | link present, target `/` |
| Staff | the product-approval address uses the staff shell and the staff view | `portal-mode`, no shopping chrome, admin view |
| Staff | Back and Forward on a separate staff address keep the staff member signed in | confirmed |
| Phone | the control-centre drawer opens, carries all fourteen sections, does not overflow, and a chosen section opens | confirmed |

### Phase 5 SQL visibility (`supabase/tests/0046_public_read_visibility_test.sql`) — 17/17

A1 an anonymous visitor can read an approved product of an approved store · A2 a signed-in customer
can read the same product · B1 a draft, an inactive and an unapproved-store product stay hidden from
a shopper · B2 the same three stay hidden from an anonymous visitor · C1 the image of a public product
is readable by anyone · C2 the image of a draft product is not public · C3 only the active variant of
a public product is public · D1 only an active campaign of an approved store is public · E1 the
customer sees the status history of their own order · E2 a customer sees only their own order's
history · E3 the store owner sees the history of their own store's orders · E4 an anonymous visitor
cannot read any order history · F1 the fix did not make store rows public · F2 the fix did not make
store rows readable by a shopper · G1 the store owner still sees their own unapproved and inactive
products · H1 the helper functions report the same answers as the policies · **cleanup 0 leftover
products / images / variants / campaigns / orders / events**.

### Phase 5 SQL wishlist read (`supabase/tests/0047_customer_wishlist_read_test.sql`) — 7/7

A1 the customer sees every item they saved · A2 a saved product that is still public is marked
available · A3 a saved item carries its real name, price, picture and store · B1 a customer cannot see
the saved items of another customer · C1 an anonymous visitor cannot call the wishlist function ·
D1 a saved product that is no longer public reports no details and is not available · **cleanup 0
leftover wishlist rows / products / merchants**.

### Phase 5 SQL account closure (`supabase/tests/0048_customer_account_closure_test.sql`) — 12/12

A1 an anonymous visitor cannot close an account · B1 the confirmation word `DELETE` is required ·
B2 a refused closure leaves the account exactly as it was · C1 a staff account cannot close itself ·
D1 a store owner with an approved store is sent to support instead · E1 a customer can close their
own account · E2 the profile is marked deleted and its identifying fields are removed · E3 the saved
addresses, wishlist, notifications and support requests are removed · E4 the order history is kept,
the direct identifiers are removed, the totals are untouched · E5 the sign-in account is disabled (new
e-mail, new password hash, no identities, no sessions, banned) · F1 closing an account never touches
another customer's account · **cleanup 0 leftover accounts / orders / products / merchants**.

## Bugs found and fixed during Phase 5

1. **The public catalogue was invisible to every shopper** — four product policies subqueried
   `merchants`, whose row-level security a shopper cannot satisfy, so the `EXISTS` test was always
   false. The visible symptoms were severe and had nothing to do with the information architecture:
   every saved item was rendered as "No longer available" with no name, price or picture, the public
   gallery never loaded its images, and the order timeline was always empty. Fixed by migration
   `0046_public_read_visibility.sql`, which decides visibility with `SECURITY DEFINER` helpers.
2. **The order-timeline policy joined `orders` and `merchants`**, so the customer branch could never
   fire. Split into a merchant policy and a customer policy in the same migration.
3. **The wishlist had no address of its own** and was assembled in the browser from tables a
   customer may not read. Now `/wishlist`, read through one scoped function (migration `0047`).
4. **A duplicate `rpc()` helper in the account dashboard silently dropped the session token**, so the
   saved-items list, the delivery code and the account-closure call all failed for a signed-in
   customer. The later declaration won, and it attached the token only when a caller explicitly
   asked for it. One helper now attaches the token by default.
5. **The staff-only addresses rendered inside the shopping shell**, so a staff member saw the customer
   header, tab bar and public footer around a staff tool, and the product-approval workspace decided
   its role with a second network probe — a dropped probe showed a staff member the merchant view.
   Both now use the staff shell and the role that the backend guard has already established.
6. **A network failure showed the raw browser wording "Failed to fetch"** on the sign-in screen. It
   now reads "We could not reach GOKEYA. Check your connection and try again."
7. **The `Page.goBack` debugging command no longer exists** in current Chromium builds, so the
   back-navigation suites were pressing a command the browser no longer supports. They now read the
   navigation history with `Page.getNavigationHistory` and open the previous entry with
   `Page.navigateToHistoryEntry` — the same pair of commands the browser itself uses. The earlier
   "Back does not work" result was a harness artefact: the application's own back behaviour was
   verified working before the suite was corrected.
8. **A suite assertion read a misspelled property** (`home.featuredCards` for `home.featuredCards`),
   which made the featured-card count read `undefined` and fail the check.
9. **Two assertions in the information-architecture suite ran before the application had booted.**
   The guest wishlist gate and the `/account?section=wishlist` redirect are decided once the 51-file
   module graph has loaded, which takes three to eight seconds on this device; the suite asserted
   after a fixed 1.2–1.4-second pause and reported a failure. Both now wait for the behaviour they
   are checking, and the suite was then run three times in a row with 41/41 each time. The
   application behaviour was correct in every case — these were harness defects.
10. **The portal back-navigation suite read the page heading before the page had drawn.** After
   pressing Back or Forward it read the `<h1>` immediately, so it caught the merchant dashboard's
   loading placeholder ("Dashboard") instead of the store name, and reported two false failures in
   one regression run. The suite now waits for the destination path *and* its heading before it
   asserts, in the desktop loop and on the phone. Re-run: 47/47.

   A separate, real harness lesson from the same suite: it depends on the **short-lived** admin
   MFA session, which expires during a long run. Running it standalone without first running
   `tool/prepare_test_sessions.py` fails the whole staff half with `/admin/login`. The suite
   runner refreshes the sessions before every suite, so this only affects manual runs.

## Final isolated run — 2026-11-28 (Phase 2)

`tool/run_test_suite.sh` (all 16 browser/API suites, each in its own process, sessions refreshed
before each suite, one log per attempt):

| Suite | Result |
|---|---|
| `website_smoke_test` | PASS |
| `test_web_login` | PASS |
| `test_mobile_menu` | PASS |
| `test_portals_carousel` | PASS |
| `test_home_ux` | PASS |
| `test_carousel_human` | PASS (9/9) |
| `test_guest_to_account` | PASS (4/4) |
| `test_reviews_ui` | PASS |
| `test_merchant_flow` | PASS (19/19) |
| `test_portal_ui_actions` | PASS |
| `test_responsive_human` | PASS (10 viewports) |
| `test_gokeya_brand_check` | PASS (11 routes) |
| `test_human_browse` | PASS |
| `test_auth_flows` | PASS (18/18) |
| `test_auth_access_control` | PASS (23/23) |
| `test_product_discovery` | PASS (23/23) |

**Suites: 16 | PASS 16 | FAIL 0** — every suite passed on its first attempt in this run.
Separately, `node tool/test_all_accounts.mjs` passed **58/58** against freshly reset fixtures.

The staging fixture state was re-verified as clean after the run and after the account audit
(reviews 0, orders `paid,paid`, 2 products, 0 coupon, 1 staff role — the legitimate admin account
— 0 audit rows for the fixture entities).


## Not executed (blocked or not configured)

`flutter analyze`; `flutter test`; `dart tool/auth_model_smoke.dart`; `pub get`; APK debug/release build; APK install/device test;
Maestro; integration tests; device E2E of the Android journey; physical haptic verification; Google OAuth E2E;
Flutterwave sandbox and refunds; notification provider delivery; the customer e-mail confirmation round trip
(rate limited on staging); Lighthouse/performance and accessibility audits; production migration rehearsal.

## Environment caveat

The device running these tests has a **nearly full 108 GB filesystem** (it reached 100 % with
273 MB free during the Phase 5 regression; clearing the npm cache recovered 2.9 GB) and 3.8 GB of
RAM under heavy swap load. That is an environment risk to the device, not an application defect,
but it is the direct cause of the transient `EAI_AGAIN` / `ECONNABORTED` / "Chromium did not
start" / CDP-timeout / dev-server-death failures recorded above. The measured app start-up time
on this device is **3–8 seconds** for the 51-file module graph, so a suite that interacts with the
page can exceed its patience window under load — `tool/run_test_suite.sh` therefore retries a
failing suite up to three times and keeps one log per attempt, and reports a suite that only
passes on a later attempt as `[passed on attempt N]` rather than as a clean first-time pass.
The dev-server readiness window was widened from 20 s to 60 s, and a staging-host resolution check
was added before every suite. Freeing space is recommended before the next phase.

## Notes on evidence

Screenshots in `docs/gokeya/evidence/` were regenerated on 2026-11-28 with the Phase 1 changes
(`phase1-admin-blocked-customer.png`, `phase1-admin-mfa-challenge.png`,
`phase1-admin-mfa-rejected.png`, `phase1-admin-control-centre.png`,
`phase1-customer-drawer-mobile.png`, `phase1-admin-drawer-mobile.png`, `phase1-summary.json`,
plus refreshed `postlogin-*.png`). They will need refreshing again after the next approved change.
The Phase 2 discovery surface is covered by the executable suite
(`tool/test_product_discovery.mjs`) rather than by new screenshots.
