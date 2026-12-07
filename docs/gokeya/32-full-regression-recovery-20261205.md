# Full regression and stalled-read recovery — 5 December 2026

## Completed full run: failed, not a release pass

The full 22-suite run executed from **18:23:00 to 19:04:11 UTC** on 5 December
2026 and exited **1**: **20 suites passed, two failed**. All **308** frozen
application/test/runner/backend source files were byte-for-byte unchanged during
the run. Eighteen suites passed on the first attempt; two passed on attempt 2.
All attempts are retained at `/tmp/opencode/gokeya-full-regression-20261205/`.

| Suite / group | Outcome and evidence |
|---|---|
| `test_guest_to_account` | **FAIL**, three attempts. Discovery never acquired a product button within the readiness window. Sign-in/checkout/session steps then failed dependently; these logs are not evidence of independent authentication defects. |
| `test_human_payment_journey` | **FAIL before application execution**, three attempts. Its exclusive-lock precondition refused the launch; no current shopper/payment audit result was produced by this full run. |
| `test_portals_carousel` | PASS on attempt 2. Attempt 1 failed the carousel-mount readiness assertion; no cause beyond that observation is claimed. |
| `test_site_navigation` | PASS on attempt 2. Attempt 1 completed its UI assertions but failed synthetic-wishlist cleanup with an actual `UND_ERR_CONNECT_TIMEOUT`; the failed cleanup attempt remains retained. |
| `test_human_portal_audit` | **714/714 PASS**, first attempt, with no reported runtime/network/navigation/readiness/CDP/safety/fatal failures. This combines actual read requests and intercepted writes, not actual payment/accounting writes. |
| `test_courier_browser` | **68/68 PASS**, first attempt, no safety errors or exceptions. All Supabase traffic intercepted. |
| Remaining 16 suites | First-attempt PASS; see the exact runner output and retained individual logs. |

An independent completed-artifact validator passed **39/39** at
`/tmp/opencode/gokeya-public-catalog-security-20261205/first-full-regression-evidence-verification.json`.
It checks the 22 outcomes/order, retained attempt logs, unchanged hashes, portal
and courier report safety, and backend fingerprints. That is evidence validation,
**not** a relabelling of the failed full run as a pass.

## Diagnosis and narrow corrections

### Payment-audit invocation

The outer `flock --close` command really held the shared exclusive lock, but
closed the inherited descriptor before launching the test process. The wrapper
also omitted the documented `GOKEYA_HUMAN_TEST_LOCKED=1` marker. Consequently,
the audit could neither inspect an inherited lock descriptor nor see the marker,
and correctly refused to run at its guard. This was an invocation error, not a
reproduced payment flow defect.

Follow-up commands set the marker **inside an already successful exclusive
flock invocation**. The audit's guard and payment interception boundary were not
weakened or removed. No production provider or persistent balance was enabled.

### Guest discovery: stalled transport and indefinite loading

- A read-only anonymous SQL check found one catalog/search result; a separate
  real anonymous HTTP request returned HTTP 200 with one item. Those checks do
  not prove that the browser's request completed.
- The first isolated real-browser diagnostic remained at **Finding products…**
  after 45 seconds, with zero cards and no script exception. It recorded a
  catalog-path response but no completed application result. Font and optional
  motion-CDN transport failures were also recorded, without proof that either
  caused the catalog stall.
- A subsequent **unchanged-source, default-protocol** isolated guest diagnostic
  loaded one product and its enabled Add to bag button successfully. No HTTP/1
  workaround, mocked catalog response or lowered readiness assertion was used.
  The intermittent transport cause is not claimed to be eliminated.

The actual public-read `rpc` wrapper in `web/app.js` had no deadline. It now uses
a **20-second abort deadline covering both response headers and body reading**,
clears its timer on every exit, and reports the existing actionable network
failure. A body-read abort must not become a false successful empty catalog.
The existing discovery error UI then offers refresh/try-again guidance instead
of an indefinite loading state. There is no automatic retry or extra mutation.
No unrelated screen, shared Auth identity, payment logic or layout was changed.

`node --test tool/test_public_rpc_timeouts.mjs` passed **6/6** on its first run:
success/request preservation, stalled headers, stalled body, original server
authorization error, HTTP fallback and network failure, with timer cleanup and
no automatic retry. These are local mocked-transport tests of the actual source
function, not real browser/API/provider tests.

Evidence:

- `/tmp/opencode/gokeya-public-catalog-security-20261205/evidence-full-run-guest-catalog-read.json`
- `/tmp/opencode/gokeya-public-catalog-security-20261205/evidence-guest-http-diagnostic.json`
- `/tmp/opencode/gokeya-public-catalog-security-20261205/evidence-guest-browser-diagnostic-attempt1.json`
- `/tmp/opencode/gokeya-public-catalog-security-20261205/evidence-guest-browser-diagnostic-attempt2.json`
- `/tmp/opencode/gokeya-public-read-timeout-20261205/unit-attempt1.json` and `.log`

## Follow-up verification status

Both focused recoveries completed and failed overall; neither is still running.

- `/tmp/opencode/gokeya-read-timeout-focused-20261205/` ran
  **19:21:34–19:50:45 UTC**, exit 1, with **309** unchanged source files. Its
  stalled-header/body checks and guest/shopper runner failed. The body probe was
  evaluated too early; no 20-second UI-recovery pass is inferred from it.
- A separate held-font probe reproduced remote component font CSS blocking
  `/support` startup. Four redundant font `@import` declarations were removed
  from component stylesheets; the shared asynchronous loader and all style
  declarations remain. The corrected probe rendered support while font CSS was
  held. Font source guards passed **3/3**.
- `/tmp/opencode/gokeya-font-read-focused-20261205/` ran
  **20:51:10–21:04:16 UTC**, exit 1, with **310** unchanged source files.
  Synthetic stalled headers recovered at **20.058 seconds** and body at
  **20.276 seconds**, exactly one request each. Both captures were opened and
  inspected: honest product-load errors and refresh guidance, not an empty
  success claim. Guest checkout passed **4/4**, first attempt. Shopper failed
  all three attempts; the final attempt reached **27/28**, three samples.

### Earlier shopper transport evidence, reconciled at 23:05 UTC

The original saved diagnostic filtered `failed`/`errorText`, but the actual browser
network-record property is `error`. Corrected extraction from retained raw reports:
`/tmp/opencode/gokeya-merchant-commission-20261205/shopper-transport-diagnosis-corrected.json`.

- Attempt 1 loaded checkout once, then failed full-reload readiness with pending
  customer-address/catalog/profile reads. No definitive cause is established for
  its stale homepage/startup view.
- Attempt 2 recorded `net::ERR_ADDRESS_UNREACHABLE` for coupon, catalog,
  storefront and Auth traffic; Back reached a readable checkout error.
- Attempt 3 recorded catalog/storefront `net::ERR_ABORTED` at **20.006 / 20.025
  seconds**, consistent with the deadline, and a readable checkout error.
- Bounded staging logs for **20:57–21:04 UTC** show normal Postgres checkpoint
  messages and HTTP 200 on scoped Auth/Data API paths, with recorded origin times
  at most 369 ms. These are aggregate observations, not request-correlated proof
  of browser receipt; they do not resolve the intermittent transport problem.
  Sanitized summary: `evidence-shopper-failure-edge-status-summary.json` under
  `/tmp/opencode/gokeya-public-catalog-security-20261205/`. Project identity and
  security/performance/health coverage were checked before these read-only calls.

### Subsequent continuation — 5–6 December

The later frozen-source Auth/shopper focused run passed **23/23** and **282/282**,
first attempts. A fresh **23-suite** full run then completed **22 PASS / 1 FAIL**
at **6 December 00:17:28 UTC**, with **314** unchanged sources. Guest, shopper,
merchant/staff, courier and commission suites all passed, but basic website
sign-in failed three times. A single unchanged-flow network diagnostic reproduced
the failure with `ERR_CONNECTION_ABORTED` on both Auth token POST and OPTIONS.
That is real browser transport evidence, not proof that every earlier failed
attempt had the same cause or that the connection problem is fixed.

Report 33 records the new run separately. Neither failed whole-app run is
relabeled as a pass; external-provider, upload/device and production gates remain.

## Backend preservation

After the completed full run, primary staging identity was verified again and
the public function definition/grant/owner fingerprint still matched
`fcebc4bd47bfb49f399092e467782e42`. The public/storage policy fingerprint still
matched `b2ee6a656b4132dbfdde39f217a23c1e`. There were 19 anonymously executable
and 77 authenticated executable definers, and zero enabled payment providers.
See `evidence-full-regression-backend-after.json` under the security evidence
directory. Synthetic staging fixtures were subsequently restored before/after
the new full run using identity/ownership guards and no admin-audit deletion.
The post-run reset retained all **53** existing audit rows byte-for-byte, restored
two paid fixture orders and one customer address, and left providers unchanged
and disabled. Guarded source/results are `evidence-final-guarded-fixture-reset-*`
under the same security evidence root. OTP values were suppressed.

The security, device, Storage/KYC, physical GPS-retention scheduler, external
provider, native Turnstile, Android and production-approval gates remain as
documented in reports 29/31 and the canonical status/known-issues documents.
