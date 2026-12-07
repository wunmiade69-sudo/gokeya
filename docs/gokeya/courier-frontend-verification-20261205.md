# Courier frontend integration and verification — 5 December 2026

**Later continuation, 6 December:** see
`34-delivery-journey-verification-20261206.md` for the fresh **114/114** actual
UI/staging HTTP journey, single-store handoff/customer-code repairs, valid
synthetic-PNG byte upload/signing/expiry, bounded assignment race and completed
cleanup. The historical synthetic-browser/SQL scope below remains distinct;
physical-device GPS, real-person KYC and production/provider/native gates remain.

## Scope and outcome

The courier website is integrated into the existing GOKEYA website and Supabase
identity/backend, without a second Auth project or production deployment.

**Latest continuation, 5–6 December:** the updated local website passed
**73/73 synthetic browser checks**, first attempt, and fresh actual staging
read-only checks separately passed **8/8**. The subsequent full regression again
passed courier **73/73**, commission **40/40** and portal **714/714**, all first
attempts, with **314** frozen source files unchanged. It failed overall
**22 PASS / 1 FAIL** because basic sign-in reported a connection failure.
The separate diagnostic captured aborted Auth transport; no whole-app pass is
claimed. New public labels use Courier dashboard and Deliveries. Scope, current
evidence and commission checks: `33-plain-language-courier-commission-20261205.md`.
This is not a production deployment, actual document upload or handset GPS test.

- Courier application/identity checks and foreground-delivery dashboard: `/courier` and
  `/courier/dashboard`.
- Private reviewer page: `/admin/couriers`, with authoritative backend MFA
  and role checks.
- Merchant nearby/preferred-courier selector: existing order-modal integration
  in the standalone merchant dashboard.
- Signed-in customer tracking: `/delivery-track?ref=…`, plus links from the
  existing customer order experience. Public reference/phone lookup grants no GPS.
- Admin delivery operations reuse the shared recorded-sample trail renderer.

Backend migrations, exact RPC signatures and 150 rollback-isolated permission
checks are documented in `29-courier-backend.md`.

## Fixes and safeguards

- Normalize Storage `/object/sign/…` links against `/storage/v1`, while enforcing
  the exact origin, bucket and file path, a token, and no credentials/fragment.
  Reviewer requests use a 60-second expiry; no signed URL is persisted/logged.
- Treat false/null mutation responses as unconfirmed, rather than successful KYC,
  assignment, milestone, consent or location writes.
- Validate workspace/tracking response envelopes. Malformed successful responses
  are errors, not an empty successful profile or a false "no courier" result.
- Keep consent enable/revoke ordered across route changes; clear local GPS
  watchers, stop on permission/upload failures, and retain retryable server
  revocations even when no local watcher exists.
- Obtain browser permission before enabling server consent, then acquire a
  fresh post-consent position; never upload the earlier permission reading.
  A slow consent response no longer causes a valid new GPS sample to be rejected.
- Do not let an in-flight tracking read repopulate a backgrounded view. Clear
  cached GPS on visibility loss/authorization failure and refetch on return.
- Preserve merchant OTP and audited staff overrides. Remove staff actions that
  impersonated a courier's package milestones.
- Repair the previously undefined admin location-rendering helper and canonical
  `p_` assignment parameters; rely on atomic authoritative server audit entries.
- Apply six narrowly scoped 44px minimum-height repairs: merchant order search,
  Location/Risk/Delivery refresh buttons, and mobile promotions/referrals module
  navigation. No unrelated control redesign or assertion threshold reduction.

## Earlier executed verification — 5 December

Evidence root: `/tmp/opencode/gokeya-courier-frontend-20261205/`.

| Check | Result | Boundary |
|---|---|---|
| Courier helper/lifecycle/transport tests | **20/20 PASS** | Includes malformed envelopes, signed URL validation, slow consent, fresh post-consent GPS, permission failure, navigation races, failed revocation and invalid GPS callbacks. |
| Portal audit safety/readiness helpers | **21/21 PASS** | Exact read-RPC allowlist; courier mutations and Storage-signing POSTs remain denied in the general read-only portal audit. |
| Earlier JavaScript syntax and runner | **82/82 PASS; shell PASS** | Earlier `web/`, `merchant-dashboard/`, `tool/` JavaScript plus `bash -n`; latest recursive count is 87/87 in report 33. |
| Payment view, merchant Finance and mocked SSR smoke checks | **All three PASS** | Existing client/source contracts only; no provider round trip. |
| Courier browser, two process-group verification runs | **68/68 PASS twice, first attempts** | 18:10:41–18:11:56 UTC; every Supabase request intercepted. Synthetic sessions/evidence/GPS, no remote browser writes; 111 source files unchanged. |
| Actual staging read-only HTTP contracts | **8/8 PASS** | Anonymous RPC denials; real customer/merchant/admin workspace shape; generic nonexistent-reference refusal; own-merchant directory read. No records created. Not write/upload/GPS verification. |
| Independent backend handoff review | **9/9 PASS** | Five exact source hashes, 150 named SQL passes, three migration-history entries, zero persisted fixture counts and private bucket size/config evidence. This is artifact verification, not a second SQL execution. |
| Focused merchant/staff audit after sizing repairs | **714/714 PASS** | 17:43:47–17:49:51 UTC; 111 frozen source files unchanged. Real staging sign-in/reads; no mocks or business writes. Read-only navigation/layout/local invalid forms, not saved actions or payment verification. |
| Post-hardening courier SQL rerun | **150/150 PASS** | Actual staging SQL-role tests, transaction rolled back; see `31-catalog-and-definer-security-20261205.md`. |

`current-local-checks/summary.json`, `staging-reads-attempt2/`, and
`backend-handoff-verification.json` contain the local/HTTP/handoff evidence.
Earlier courier browser reports and corrected GPS screenshots are in
`/tmp/opencode/gokeya-courier-process-group-20261205/run1/` and `run2/`.

### Retained failures and corrections

- Helper attempt 1: **13/15**, retained. Corrected the validator's null return
  and a test-fixture option merge; attempt 2 passed 15/15. Two additional
  malformed-response tests brought the suite to 17; three permission/consent
  freshness cases subsequently brought it to 20 passing tests.
- Browser `browser-run1`: all three attempts **22/24**, retained. The synthetic
  API ignored the pending-review status filter, so approval could never remove
  the case. The mock now honors the exact query filter; the assertion was not
  weakened. Browser `browser-run2` then passed 65/65 with unchanged source.
- The later 68-check suite exposed stale permission-reading rejection after a
  slow consent response; lifecycle behavior was fixed and freshly tested.
- Three GPS-visual attempts each completed 68/68 application assertions but
  failed browser teardown. `/tmp/opencode/gokeya-gps-visual-20261205/` remains
  an overall failed run, not three passes.
- Teardown retry-only repair at
  `/tmp/opencode/gokeya-courier-cleanup-verified-20261205/` failed attempt 1
  with `ENOTEMPTY` and passed attempt 2. It is explicitly a retry pass.
- Graceful CDP close followed by cleanup of only the browser's isolated process
  group fixed the remaining profile-writer race. Two consecutive unchanged-source
  runs at `/tmp/opencode/gokeya-courier-process-group-20261205/` then exited zero
  on their first attempts. No global browser kill was added to this suite.
- Actual HTTP read attempt 1: **7/8**, retained. The test incorrectly required
  HTTP 403 for a checked function that intentionally raises generic
  `P0001 / Not authorized` as HTTP 400. The test now accepts that exact generic
  refusal or a permission-denied 403; it never accepts success/order data.

### Visual and wider-regression status

The original `browser-run2` screenshots showed top-of-page layouts only and did
not verify the lower GPS panel. Current captures use instantaneous scrolling,
two animation frames and visibility assertions with geometry sidecars. The
current run-2 active courier GPS mobile, customer recorded-trail mobile/desktop
and admin recorded-trail mobile images were opened and inspected. Recorded
samples are labelled as a schematic, not a street route, live movement or ETA.

Prior mixed-source portal diagnostics remain failures: the final one was
**704/714** with ten sizing failures. The six scoped 44px repairs subsequently
passed **714/714** in the focused frozen-source run at
`/tmp/opencode/gokeya-current-portal-courier-20261205/`. The full frozen-source
**22-suite** run completed at `/tmp/opencode/gokeya-full-regression-20261205/`
with **20 PASS / 2 FAIL**, exit 1, and 308 source files unchanged. Courier 68/68
and portal 714/714 passed in that run. Guest discovery and the shopper audit's
launch lock guard failed; follow-up is in report 32. No full pass is claimed.

## Remaining gates — do not treat simulations as completion

- Real Storage byte upload/MIME handling and actual 60-second signed-link HTTP
  behavior; real-person document review and operational KYC policy.
- Actual handset GPS/permission/background/network behavior; this website does
  **not** promise native continuous background tracking.
- Automatic physical GPS-retention scheduling. The service-only cleanup RPC is
  tested but no cron/external scheduler was installed; two-minute visibility
  expiry is not physical deletion.
- Existing parent-order OTP scope and true concurrent-session integration.
- A successful whole-app regression remains required: the latest completed full
  run is **22 PASS / 1 FAIL**, not a pass. Independent retained-report checks are
  complete. The **6 December** source archive is separately rebuilt/verified
  (**21/21**, 631 files + manifest); package integrity is not launch approval.
- Existing provider, legal, accessibility, Android/toolchain and production
  approval gates remain. No production, live payment, payout, DNS, ad campaign,
  signing identity or unrelated connection was changed.
