# Auth/browser verification — 6 December 2026

## Outcome and boundary

Two focused actual-source browser suites passed on their first and only attempts against the approved staging project. This is **not** a 23-suite pass, proof of an intermittent transport repair, or final acceptance of Auth expiry handling.

Both browser invocations used `tool/run_test_suite.sh`, serialized with `flock -x /tmp/opencode/gokeya-human-test.lock`. No further browser invocation was started after the coordinator's stop instruction. Neither `web/auth.js` nor `web/app.js` was edited by this worker. No production deployment, provider/payment/refund call, database migration, destructive fixture reset, real-role session preparation, or MCP query was performed by this worker.

The effective running website configuration was checked in the login test before credentials were submitted and had to equal `https://ychrpqszowkdaywtfmca.supabase.co`. The runner also checked both local server configurations. No secondary Supabase connector/project was used.

Evidence root: `/tmp/opencode/gokeya-product-readiness-20261206/auth-worker/`.

## Verified harness fixes

### `tool/run_test_suite.sh`

- Failed local-server, DNS, staging-API, session, and fixture-preparation prerequisites now block the suite instead of falling through into it. Retry prerequisites also fail closed. A blocked prerequisite is a nonzero runner result, never a pass.
- Inspected login and guest-browse suites no longer prepare unrelated customer/merchant/admin role fixtures. The old prerequisite could attempt admin MFA enrollment when a factor was absent; these focused suites do not need it.
- Suite names and source-file existence are checked before network/credential/fixture actions. Existing suite logs are refused rather than overwritten; subsequent independent runs need a different log directory.
- Auth grants, mutating suites, and unknown suites are not automatically replayed. Only the inspected read-only `test_human_browse` suite retains the existing up-to-three-attempt policy. A later browse pass remains explicitly labelled as a retry. This is a deliberate fail-closed retry-policy change, not a transport repair.
- Every actual suite attempt records exact UTC start/end and exit status in a separate attempt log. Session-preparation and prerequisite logs are separated per suite/attempt. Fixture cleanup failure now causes failure instead of being silently ignored.
- Fixture setup/cleanup scripts were not executed against staging during this task. Their failure paths were exercised only through fake commands in isolated local test directories.

### `tool/test_web_login.mjs`

- Refuses credential submission outside the local website and outside the approved effective staging configuration.
- Requires a complete locally stored session plus the customer dashboard, exactly one password-grant POST, and no redundant `/auth/v1/user` request.
- Preserves sanitized Auth request/response/failure/completion metadata, timestamps, elapsed time, protocol, and connection-reuse status. No headers, request bodies, passwords, tokens, or callback-query contents are logged. Metadata is emitted on early failure too.
- Adds bounded CDP command waits and removes the unnecessary body-text preview from the result log.

### Optional synthetic contract: not runtime-verified

`tool/test_auth_transport_browser.mjs` was drafted before the coordinator's stop message and passes `node --check`. It was **not executed**. No synthetic browser result or screenshot is claimed.

The draft is intended to exercise intercepted connection-abort/429/header-stall handling, an explicitly in-page synthetic never-ending Response body, browser alert semantics, expired/transient refresh policies, singleflight refresh, and a late response after sign-out. All remote requests are intended to fail closed or receive synthetic replies; this remains a design description, not verified execution evidence. Before use, the coordinator must review/run it through the shared runner and lock, with `GOKEYA_HUMAN_TEST_LOCKED=1`. Its synthetic Response-body case must never be described as a real socket/body-transport test.

## Executed tests

| Test | Actual result | Attempt count / evidence |
| --- | --- | --- |
| Actual staging customer login | PASS; `/account`, dashboard, complete stored session | One attempt; `login-run1/test_web_login.attempt1.log` |
| Actual staging guest browse | PASS; seven reported checks covering desktop home/scroll, searches, fixture detail title/image, footer navigation, and mobile scroll/overflow | One attempt; `browse-run1/test_human_browse.attempt1.log` |
| Offline runner safety regressions | Final invocation 15/15 PASS; all curl, resolver, credential/session, Node-suite, process-cleanup, and sleep commands were fakes | `test_runner_prerequisites.py`, `runner-regression-attempt2.log` |
| Shell/JavaScript syntax | PASS for runner, login test, and unexecuted synthetic draft | `source-final-and-static-checks.json` |

The offline regression script's first invocation failed: two fake-command cases exceeded its original 10-second outer test deadline, with one additional cleanup-race error following a timeout. This is retained in `runner-regression.log`. The local regression script was corrected to allow 60 seconds and terminate its own process group on timeout. The subsequent invocation ran all 15 cases in 67.170 seconds and passed. These are harness-safety tests, not browser or product passes.

Offline safety coverage includes initial server/DNS/API/session failures, unnecessary-session avoidance, synthetic staging/credential isolation, partial fixture-prepare cleanup, cleanup failure propagation, no replay of Auth/mutating suites, explicit read-only retry evidence, retry-prerequisite failure, log preservation, unsafe suite-name rejection, and non-staging override rejection.

### Exact browser attempt times (UTC)

- Login: **2026-12-06T16:24:20.656317090Z → 2026-12-06T16:24:32.678792427Z**, exit 0.
- Browse: **2026-12-06T16:25:16.210933242Z → 2026-12-06T16:25:36.291429036Z**, exit 0.

There were no retries and no independent second login run. Each invocation has its own directory, `runner.log`, prerequisite log, preserved attempt log, and last-attempt summary log. No shared role-session fixture was refreshed for either invocation.

## Sanitized measured network diagnosis

During the login attempt:

- One staging `/auth/v1/token?grant_type=password` OPTIONS preflight returned HTTP 200 in approximately 733 ms, protocol `h3`.
- One staging password-grant POST returned HTTP 200 in approximately 1510 ms, protocol `h3`, reusing the connection. Its completion event was observed.
- No Auth `Network.loadingFailed` event was recorded; no `/auth/v1/user` request was observed.
- The final page was `/account`, the customer dashboard was present, and the stored session had access-token, refresh-token, and canonical-user-ID fields (only their presence was reported).

These observations show one successful contemporary transport/Auth path. They do **not** reproduce, explain, or close the previously observed `ERR_CONNECTION_ABORTED`. No TLS, browser transport, timeout, or platform configuration was changed to obtain this pass. No unverified changelog claim is used in this diagnosis.

The additional browse test navigates public screens/search/detail and does not submit profile, wishlist, order, payment, or account-closure mutations. The broader `test_site_navigation` suite was inspected but not run: it deliberately deletes/inserts wishlist fixtures, so it was not chosen as the read-only representative test.

## Frozen source hashes

SHA-256 values below were rechecked at 2026-12-06T16:28:08.964987Z. Application hashes match `source-before.json`, captured before both actual browser invocations. The runner/login/browse files were unchanged between those invocations and this verification.

| File | SHA-256 |
| --- | --- |
| `web/auth.js` | `b3aa05975405121ca468f3e8395e7cf6ae1f10666cf4307d9af0cb48de42b565` |
| `web/app.js` | `0dac2c14da6afbb971a93c17d985ed841686ad6ff68a7caef0c52b2be254b53a` |
| `tool/run_test_suite.sh` | `a49b146caba8a683d7ba8ea9bcc5c0bc6e17db66425def24b9bb159b701b3962` |
| `tool/test_web_login.mjs` | `b24008590462e098e93c635f5dfed1ada4676643a8cc332acb3f2a7fc98e4fcd` |
| `tool/test_human_browse.mjs` (read only) | `15f94e2fe7da4f34a0920615444e2283b1e364d292fc12fdf6edf44889f77c66` |
| `tool/test_auth_transport_browser.mjs` (syntax only; not run) | `1cb48066d34e3911bf5426937f7b1d13054ffa6f6850542fb69a2c9bd7546ba4` |

The initial pre-edit runner/login hashes are retained separately in `source-before.json`.

## Open findings and handoff

1. **Intermittent `ERR_CONNECTION_ABORTED` remains open.** These focused first-attempt passes are not a causal diagnosis or proof of network recovery.
2. **Auth expiry normalization remains coordinator-owned.** After these runs began, the coordinator reported that provider UNIX-second `expires_at` values are treated as milliseconds in current source and added failing actual-source regression cases. This worker has not repaired that code or executed the coordinator's newer 24-case test set. The successful login/browse observations above do not test refresh scheduling over a minute and do not negate that finding.
3. The optional synthetic browser draft has not been runtime-tested. It is not acceptance evidence and should be reviewed/executed only after the coordinator's narrow expiry repair and chosen verification plan.
4. No full-suite, real provider, OAuth, device/Flutter, APK, production, or real financial-flow result is asserted. No SDK was installed.

No third-party platform code or research pattern was imported. The test changes are original local harness work and use the project's existing CDP/browser-testing approach.
