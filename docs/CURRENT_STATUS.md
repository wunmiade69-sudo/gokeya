# GOKEYA current status (verified)

Legend: **Verified** (tested here) · **Implemented (untested)** (code changed, tests not run) · **Blocked** (missing credentials/hardware/approval) · **Not implemented**.

## Delivery harness local completion / hosted blocker — 20 December 2026

**Local harness complete; hosted acceptance BLOCKED.** J1–J6 added a fail-closed
request policy, bounded 8-identity/6-order fixtures, actual-form login with
isolated reviewer MFA, isolated runner prerequisites, guarded fixture cleanup
and full offline journey assembly. Final local evidence: **31/31 checks**,
including **191/191** retained suites, **52/52** focused journey suites, **16/16**
cart, **15/15** commission, **13/13** plain-language checks, payment-view checks,
**7/7** Python fixture tests and **14/14** syntax checks, all exits 0. Three harness defects
(merchant selectors, on-route staff MFA wait, post-login navigation) were found
and fixed with added source-parity/effectiveness tests. No application source,
Auth/AI/header work or remote resource was changed.

The approved staging connector still points to
`https://ychrpqszowkdaywtfmca.supabase.co`, but hosted inspection is blocked:
the project reports status `INACTIVE` and `execute_sql`/`list_migrations` fail
with connection timeout. Retention scheduling, Storage bucket versioning,
notification containment and hosted RLS remain unverified. The unrelated `ELeP`
project was not substituted. Cloudflare preview deployment remains blocked:
Wrangler is unauthenticated and no Pages asset-upload tool is available. No
fixtures, browser journey, SQL write, deployment or provider action occurred.
Report: `docs/gokeya/46-delivery-harness-local-20261220.md`.

## Single-store delivery web module — 8 December 2026

**Locally verified, NOT deployed; fresh staging end-to-end acceptance outstanding.**
Existing merchant selection/handoff, customer code reveal and courier confirmation/
history failure paths repaired without backend/Auth/financial changes. Focused
actual-source synthetic tests **191/191**, zero failures/cancellations/skips;
**12 syntax checks** exited 0. Private-copy guard inversion failed as expected,
restored **43/43**. Foreground GPS capture helper unchanged; consent/revocation,
hidden-page and stale/actor-response controls covered locally.

No real customer/merchant/courier login or staging journey ran. Next gated modules:
verify hosted GPS retention scheduling (historically absent), then reviewed
actual-login staging fixtures/journey/cleanup. Hosted authority/parity, multi-store,
native/device, providers and public-launch acceptance remain outstanding. Auth,
merchant-header and paused AI work preserved; no new ZIP or deployment.
Report: `docs/gokeya/45-delivery-web-completion-20261208.md`.

## Local Auth/passkey clarification — 8 December 2026

**Locally verified; passkeys remain disabled; NOT deployed.** Actual warning was
GOKEYA's static rollout notice, not a reproduced Supabase/browser error. Exact
localhost origins on existing ports 8788/8789 now have prepared RP `localhost`
profiles; preview profile preserved, no guard bypass. Local notice explicitly
keeps ordinary password/Google options available. Offline **92/92**, localhost
synthetic browser **25/25**, intercepted preview fixture **16/16**; real hosted
Auth/Google/passkey enrollment and native builds remain unverified. Current
Supabase passkey settings were not inspected/changed. Inactive placeholders and
Android signing/association requirements documented; no certificate invented.
Report: `docs/gokeya/44-local-auth-passkeys-20261208.md`.

## Preview deployment / new source ZIP — 8 December 2026

**Deployment BLOCKED; existing hosted preview unchanged.** Fresh Cloudflare reads
confirm `paxi-commerce-live-test` / `live-test` uses the intended staging backend.
Installed Wrangler 4.168.0 is not authenticated; the available connector lacks
Pages asset upload. The existing preparer is storefront-only and omits the
merchant header fix; no hosted merchant mount/origin was introduced.

Local storefront artifact **15/15 static checks**, fresh offline regression
**29/29**, credential-pattern tests **10/10**. Hosted readback with a descriptive
application user agent returned home **200** but Help, merchant sign-in and two
JavaScript URLs **500** on the old deployment; these block hosted acceptance.
Default Python client 403/error-1010 findings are preserved, not blamed on app code.

New source destination:
`/sdcard/Download/gokeya-commerce-complete-20261208-merchant-header.zip`.
Report: `docs/gokeya/43-preview-deployment-source-package-20261208.md`;
final package acceptance/count/hash evidence is its external `final-summary.json`.
Old ZIP preserved. Bundle is private: existing documented staging fixture account
details remain; local secrets/caches/build output are excluded and scanned.

## Merchant header launch repair — 8 December 2026

**Implemented and locally verified, NOT deployed:** merchant guests no longer see
Sign out/empty identity/dashboard navigation; sign-out clears stale identity.
Signed-in merchant navigation and no-profile sign-out remain. Actual-renderer
tests **7/7**, selected offline regression **29/29**, synthetic portal **147/147**
(one optional QR-decoder skip) and shopper **143/143**, zero shopper skips.
Pre-fix unit **1 PASS / 6 FAIL** and browser **144 PASS / 3 FAIL** are retained;
isolated visibility mutation failed as expected. Report:
`docs/gokeya/42-merchant-header-launch-fix-20261208.md`.

This narrow UI repair changes no backend/Auth/commerce authority or AI runtime.
Report 41's separate wording failure and all public-launch gates remain open;
there is no fresh whole-app/hosted/native pass or deployment.

## Earlier launch triage — 8 December 2026

**Local visual startup verified; NOT public-launch clearance.** Both existing
web servers run on loopback ports 8788/8789. HTTP/static checks **32/32**;
synthetic shopper browser **143/143**, no skips; portal browser **139/139**, one
optional QR-decoder check skipped. Seven of 31 captured screenshots inspected.
Offline cart/wording contracts **28 PASS / 1 FAIL**: the wording guard crosses
HTML/JavaScript metadata; failure retained, no source/test change made to hide it.
All **696 baseline files** remained unchanged through testing, before these
documentation updates. Report: `docs/gokeya/41-launch-visual-triage-20261208.md`.

No product upgrade, AI execution, staging mutation, hosted inspection, deployment
or native build occurred. Public legal/Auth/payment/delivery/security/native and
whole-app gates remain open. Confirm preview/demo versus public transactional
launch before choosing the two-day upgrade/release scope. Earlier access claims
below are dated observations, not a fresh assessment of available connectors.

## Earlier owner request — 7 December 2026

**Latest Help & Guides work — locally verified, NOT deployed:** seven collapsible
topics now replace long Support/sign-in explanations, with contextual `/help`
links and server-rendered shared markup. Essential device/passkey/MFA and
account-closure warnings remain beside actions; direct support and its existing
submission handler remain. Focused contracts **118/118 PASS**; completed synthetic
storefront/Help browser **143/143 PASS**, zero skips, **07:48:47.926 UTC**. The failed
first launch and restart-interrupted second run remain recorded. Report:
`docs/gokeya/40-help-guides-preview-readiness-20261207.md`.

The complete selected storefront artifact has **176 files / 8,741,943 bytes**;
independent static audit **15/15**, preparer/verifier safety checks **13/13**, and
supplementary compiled-module Node checks **8/8**, with zero external requests.
**Workers runtime smoke is blocked:** corrected Miniflare options reached a
workerd allocator fatal error before serving requests. Node checks are not
Workers or hosted acceptance. Node imports are compatible with the existing
`2026-11-26` date's documented defaults; no compatibility settings were changed.

**Remote access remains blocked:** CLI is unauthenticated and available Cloudflare
tools do not expose Pages asset-upload authorization. No deployment or settings
write occurred. Supabase listing returned `adgfjjrcsutmezzlovad` and
`rhwankvrigszdttyydsd`, not GOKEYA staging. The secondary connector still targets
the former; it was not used for database/Auth work. Passkeys remain guarded,
new-device server enforcement unimplemented and email delivery unverified.

Report 39's ZIP is historical after Help/tooling changes. The current
post-documentation packaging authority is
`/tmp/opencode/gokeya-help-preview-20261207/package/final-summary.json`;
require `okay: true` plus its final archive readback. A prepared public folder or
verified source package is not a deployment or launch clearance.

**Report 39 Medusa-informed hardening / passkey preparation:** native WebAuthn enrollment,
sign-in and list/rename/delete transport is implemented behind the existing
unavailable rollout guard, reusing the existing Auth/session path. It is **not
enabled or hosted-accepted**. Its pre-Help local checks passed **20/20 groups**,
JS syntax **115/115**, Python AST **11/11**, with **127** selected source hashes
unchanged at **07:11:34.144 UTC**. Focused passkey/cart/security/Auth/portal
contracts total **104/104**. Optional CAPTCHA forwarding and safe provider-error
handling are included. Report: `docs/gokeya/39-medusa-passkey-integration-20261207.md`.

Report 39's final browser batch remains **4 PASS / 1 FAIL**: storefront **111/111**, Auth
transport **25/25**, portal **139/139** (optional independent QR decoder skipped),
commission **40/40** passed. The passkey foreign-RP test's one-second timeout was
diagnosed and increased without weakening its required SecurityError assertion;
separate focused recovery passed **16/16**, zero skips, at **07:10:51.254 UTC**.
Initial 5/5, failed final batch, diagnostic and recovery evidence are all retained.

The declared secondary connector points to another project; no operation was
sent to it beyond identity discovery and global documentation search. Correct
staging Auth-management access is unavailable. Last public observation at
**06:39:25.590 UTC** had passkeys disabled. The required server-enforced
new-device email-code policy and verified code delivery remain **not implemented /
unverified**. No local/provider/caller flag unlocks the new APIs; existing
password/recovery and portal MFA behavior remain. No deployment or real-user
passkey enrollment/sign-in occurred.

**Compatible commerce improvement:** independently authored Medusa-informed
price validation rejects malformed/missing effective prices before add-to-bag
or saved-bag mutation; checkout stays blocked and the bag remains recoverable.
No Medusa backend/dependency or second Auth/payment implementation was imported.
Commission remains **₦10,000 shopper / ₦500 merchant fee / ₦9,500 proceeds**.

Report 38's archive is historical after these source edits. Report 39's historical
`/tmp/opencode/gokeya-passkey-integration-20261207/package/final-summary.json`
is its phase-specific post-documentation rebuild/readback record. Report 40's
record above supersedes it for the latest source. A source archive is not hosted
Auth, physical-device or launch acceptance. Prior artifacts and failures remain preserved.

**Storefront UI and shopper logo locally verified, not deployed:** discovery,
native bag and account-settings improvements preserve the existing purple/gold
design, ES-module stack and commerce/Auth handlers. Signed-in header logo clicks
now open Discover; public visitors retain the opening website page. Synthetic
storefront **106/106 PASS**, zero skips, completed **01:52:38.601 UTC**; current-source
local batch **18/18**, JS **110/110**, Python AST **11/11**, 142 source hashes unchanged
at **01:53:52.059 UTC**. Affected synthetic regressions **3/3 PASS**: portal **142/142**,
commission **40/40**, Auth transport **25/25**, completed by **01:55:39.365 UTC**.
Earlier failed attempts remain recorded. Scope: `docs/gokeya/38-storefront-ui-20261207.md`.
No unbacked offers, loyalty balances, new Auth/payment system or production
approval. **Earlier source archive refreshed:** 672 sources + manifest, approximately
27.7 MiB; initial credential scan and independent **21/21** checks pass, plus
seven external completeness/hash checks. Final post-documentation build/digest
and readback are authoritative in report 38's external `final-summary.json`.
The previous ZIP is preserved. Both local previews were restarted after the
runtime restart; eight HTTP routes and two exact served-source comparisons pass.
These are source/local-serving checks, not hosted or native launch approval.

**Portal/QR integration locally verified:** both specialist handoffs are complete;
customer shopping and delivery/merchant/staff experiences remain separated. Earlier
synthetic portal browser **145/145 PASS**, zero skips, completed **7 December at
01:25:51.971 UTC**, including independent SVG decode and delivery navigation.
This is not hosted/physical-camera/Auth proof or storefront-wide touch acceptance.
Original local batch **15/18** is retained; three separate repaired groups passed
**24/24**, **30/30** and **13/13**. Report 38 records fresh local **18/18** and portal
**142/142** passes; the latter did not repeat three optional saved-HTTPS QR decodes.
Details: `docs/gokeya/37-portal-access-plan-20261206.md`.

**Not enabled / hosted-unverified:** passkey sign-in; report 39 adds guarded local
ceremony code and supersedes earlier statements that none exists. **Not
implemented:** server-enforced new-device email-code policy. **Blocked/unverified:** hosted same-domain merchant
mounting and session handoff, online merchant application, native Share/camera/GPS
and existing full-app/payment/native/production launch gates.

## Verified readiness continuation — 6 December 2026, after 17:02 UTC

**NO-GO for production/live payments/native shipment.** Authoritative integrated
report: `docs/gokeya/36-product-readiness-review-20261206.md`; specialist reports
36a/36b/36c preserve their own scopes and earlier failures.

- Three agents completed payment, delivery-role and Auth/browser reviews. Existing
  implementations remain; no replacement commerce/Auth/payment/database system.
- **Local repairs verified:** Flutterwave adapter **207/207**, handlers **36/36**,
  Auth/expiry **24/24**, delivery roles **30/30**. Admin delivery now fails closed
  on server authority errors and distinguishes assignment from override permission.
  Commission remains **₦10,000 customer / ₦500 merchant fee / ₦9,500 proceeds**.
- **Staging deployment verified:** payment reconciler **v3**, refund reconciler
  **v3**, webhook **v4**, all ACTIVE; exact source/dependency parity **37/37**,
  preserved IDs/JWT/other metadata **23/23**; rejection smoke **5/5**.
  **Checkout and refund-initiation callers remain v2**, not updated by those bundles.
- Both providers remain disabled/sandbox. Immediate deploy and original readiness
  fingerprint comparisons are each **26/26 unchanged**, including all **53** existing
  audit rows. No business/payment/refund/production mutation was performed in this
  continuation; the legacy original snapshot has no embedded project URL and relies
  on its guarded call context. Temporary relay stopped **17:02:45 UTC**.
- Actual staging login and guest browse passed once each in the worker's scope;
  post-expiry coordinator login also passed. Synthetic courier **73/73** passed.
  The first coordinator three-suite invocation remains **2 PASS / 1 FAIL**: Auth
  **23/25** flagged expected blocked animation scripts. Only exact known optional
  URLs were classified as expected-blocked; Auth-only recovery **25/25** passed.
  This is not an underlying network repair or another whole-app pass.
- Consolidated local batch **16/16**, JS syntax **96/96**, Python syntax **11/11**,
  124 selected sources unchanged; final current-source rerun/package rebuild is
  pending, paused for the owner request above. No new archive claim is made.
- **Still open:** full app/provider webhook/authenticated reconciliation, settled
  refunds/failed lookup/rejected ₦600 remainder, full regression **22 PASS / 1 FAIL**,
  multi-store completion, physical GPS/KYC/retention schedule, legal/security/owner
  approval, Deno/Flutter/APK/device verification. Exposed TEST-key revocation remains
  unconfirmed. Source-package hashes/counts are external, not launch approval.

## Earlier Flutterwave TEST API continuation — 6 December 2026

Authoritative scope: `docs/gokeya/35-flutterwave-sandbox-verification-20261206.md`.
Two real sandbox captures/verification and full/partial refund initiation passed;
an uncaptured hold was voided and independently confirmed. **Refund completion
is unverified**: status lookup failed; the remaining NGN600 partial refund was
rejected. Local host/fee/provider-isolation/atomic-reconciliation repairs pass
**30/30 actual-source handler cases**. Existing staging accounting regression
returned **28 successful records**, rollback-only; **22/22 monitored fingerprints
unchanged**. Local batch **11 PASS / 1 native-toolchain BLOCKED**, JS syntax
**92/92**. At that earlier boundary deployed functions were older and were not
redeployed. Report 36 supersedes that deployment boundary for three handlers only;
real application checkout/webhook/authenticated reconciliation remains unpassed.
Providers remain disabled/sandbox; merchant-paid commission unchanged. Temporary
TEST credential file removed **03:36:55 UTC**; the owner may revoke the keys now.
No production/live-payment/payout operation. Prior whole-app **22 PASS / 1 FAIL**
is unchanged. Final post-documentation source-package evidence is external as
specified in report 35; earlier archive numbers below are historical.

## Delivery journey continuation — 6 December 2026

Latest end-to-end scope and repaired defects:
`docs/gokeya/34-delivery-journey-verification-20261206.md`.

- **Single-store merchant → courier → customer journey: 114/114 PASS, first
  attempt**, **01:18:15–01:20:26 UTC**. Actual local website/merchant UI with real
  staging Auth/REST/Storage: private upload/download/signing/expiry, MFA review,
  availability, nearby/preferred selection, assignment, preparation, collection,
  milestones, consent/revocation, customer code, merchant confirmation,
  completion privacy, bounded concurrent assignment and cancellation.
- **Repaired on staging:** parent/single-store shipment status divergence that
  blocked collection; verified delivery/waiting-period synchronization; override
  confirmation ordering that had cancelled rather than completed a courier.
  Migration `20261206011510_single_store_delivery_handoff.sql` replaces three
  existing RPC bodies, preserving OIDs/signatures/owners/ACLs. No historical-row
  backfill or provider activation. The actual customer code button also now
  uses its rendered `data-order` instead of an unrelated `data-id`.
- **Fresh deployed regressions:** handoff **86/86**, courier **150/150**, definer
  boundaries **228/228**, all rollback-isolated. Independent completed-artifact
  verification **23/23**. Expanded old-code handoff baseline **51/86** and earlier
  interrupted/failed journeys remain separate failures, not part of the pass.
- **Journey cleanup complete:** each fixture set used guarded detach → real
  Storage API deletion → guarded database/Auth cleanup. Successful run: three
  objects deleted, zero fixture remnants. **22/22 monitored baseline resources
  unchanged**, including all **53 original audit rows**; no broad reset.
- **Fresh local checks, 01:28:13–01:28:28 UTC:** **85/85** actual-source contracts
  (including seven new customer-code tests), payment views, merchant Finance,
  mocked SSR, shell/Python syntax and **90/90** recursive JavaScript syntax pass.
- **Affected browser/API regression, 01:25:42–01:37:43 UTC:** **6 PASS / 0 FAIL**,
  first attempts; courier **73/73**, commission **40/40**, shopper **282/282**,
  access **23/23**, Auth **19/19**, merchant/staff **714/714**. All **320** frozen
  source files unchanged; independent completed-artifact validation **38/38**.
  Courier/commission/payment responses remain synthetic/intercepted where stated;
  merchant/staff audit is read-only. This is not another whole-app run.
- **Final read-only staging check:** **21/22** monitored resource fingerprints
  unchanged, including orders, courier/Storage, financial/provider state and all
  **53 original audit rows**. The sole resource delta is `user_profiles`, consistent
  with the Auth suite's known-test-account profile/username writes (three rows
  remain, one known test profile updated during the run). No broad reset or
  timestamp restoration. The separate journey-cleanup boundary above was 22/22;
  legacy Auth wishlist/address/support writes are outside those 22 resources.
- **Source archive refreshed and independently checked:** **638 source files +
  manifest**, **639 entries**, about **27.5 MiB**; credential gate and independent
  **21/21** checks pass, **145** required files present. Final post-documentation
  build/digest/reverification evidence is kept outside sources in report 34's
  `package-verification/` directory; never use a pre-edit archive as the final one.
- **Commission remains merchant-paid:** ₦10,000 customer total, ₦500 merchant
  deduction, ₦9,500 merchant product proceeds; the journey verified unchanged
  fixture accounting. No real payment/payout was executed.
- **Limits remain:** identity images, GPS callbacks and prepaid order setup were
  synthetic. Real Auth sessions were seeded into isolated browser contexts, not
  login-form proof. Physical handset/permission/background behavior, real-person
  KYC, provider/native/production gates and automatic physical GPS-retention
  scheduling remain open. Parent-only multi-store transitions/OTP/override now
  fail safely; shipment-specific multi-store completion is **not complete**.
- The previous whole-app run remains **22 PASS / 1 FAIL**; basic sign-in transport
  is not repaired by this scoped delivery success. Completed affected regressions
  and refreshed source-package scope are documented in report 34.

## Current continuation — 5–6 December 2026

Authoritative current courier/frontend report:
`docs/gokeya/courier-frontend-verification-20261205.md`. Backend contracts/evidence:
`docs/gokeya/29-courier-backend.md`. Retained portal diagnostics:
`docs/gokeya/30-portal-audit-repair.md`.

Security recovery and new staging fixes:
`docs/gokeya/31-catalog-and-definer-security-20261205.md`.
Latest courier wording and merchant-paid commission verification:
`docs/gokeya/33-plain-language-courier-commission-20261205.md`.

- **Latest completed full regression: 22 PASS / 1 FAIL**, exit 1, across
  **23 suites**, **5 December 23:22:52–6 December 00:17:28 UTC**. All **314**
  frozen source files stayed unchanged. Courier **73/73**, commission **40/40**,
  shopper **282/282**, merchant/staff **714/714**, Auth **19/19**, access **23/23**
  and guest **4/4** passed on first attempts. Basic sign-in alone failed all
  three attempts with a readable connection error and no saved session. A
  separate unchanged-flow diagnostic reproduced Auth token POST/preflight
  `ERR_CONNECTION_ABORTED`; no underlying network repair or whole-app pass is
  claimed. Evidence: `/tmp/opencode/gokeya-plain-language-full-regression-20261205/`.
- **Current focused Auth/shopper run also passed:** **23/23** and **282/282**,
  first attempts, **23:09:08–23:15:12 UTC**, all **314** sources unchanged. Real
  staging Auth/reads are distinct from browser-only simulated payment data.
- **Post-test synthetic-fixture restoration completed:** exact staging
  identity/ownership guards, two paid fixture orders and one customer address;
  all **53** existing admin audit rows preserved byte-for-byte. Providers were
  unchanged and remain disabled. No production records or schema changed.

- **Latest courier website checks:** **73/73 PASS**, first attempt, in the
  unchanged-source focused run **23:02:49–23:03:51 UTC**. Guest sign-in routing,
  private identity submission/review UI, availability, merchant selection,
  milestones, consent/revocation, customer/admin tracking and phone layouts were
  exercised with every remote request intercepted. Actual staging read-only
  access checks separately passed **8/8** at **23:03:52 UTC**. These verify the
  local website/browser contracts and actual read APIs, not real uploads or GPS.
- **Plain labels implemented and checked:** Courier dashboard, Deliveries,
  Merchant dashboard and page-specific staff labels replace the technical
  user-facing wording. Existing Auth/RPC/CSS identifiers remain unchanged.
  **13/13** source guards pass; courier guest/signed-in browser wording checks
  pass. Native merchant wording is source-checked only.
- **Commission is merchant-paid, not a shopper discount or surcharge:** a
  ₦10,000 product remains ₦10,000 for the shopper, with ₦500 commission deducted
  from the merchant's product proceeds, leaving ₦9,500 before other adjustments.
  Customer checkout/status/receipts no longer expose merchant commission or net
  proceeds. Existing explicit vouchers remain distinct. The deployed calculation
  passed **11/11 read-only cases**; local contracts passed **15/15**; synthetic
  browser checkout/status/receipt/print checks passed **40/40**, first attempt.
  Rechecked after the owner's **6 December** clarification: customer **₦10,000**,
  GOKEYA fee from the merchant **₦500**, merchant product payout **₦9,500**.
  Fresh local commission contracts passed **15/15**; retained actual staging
  calculation evidence independently confirms those exact values. No commission
  migration or financial-record rewrite was needed; no live payout was executed.

- **Earlier source download, before the delivery repair:**
  `/sdcard/Download/gokeya-commerce-complete.zip`, **631 source files + manifest
  (632 entries, approximately 27.5 MiB)**. Credential gate passed; independent
  verifier **21/21**, including **136** required files and exact local-byte
  comparison for all **631** then-archived source files. Dependency caches, build
  output and both `.dev.vars` files are excluded. Build/verification logs:
  `/tmp/opencode/gokeya-plain-language-release-20261206/`. This is source-package
  integrity, not a successful whole-app regression, APK or production approval.
  The delivery continuation and refreshed-package status are in report 34.

- **Courier backend verified on staging:** three timestamped migrations applied
  and recorded; **150** rollback-isolated role/permission/flow checks passed.
  Post-test counts verify no fixture users/orders/courier records/storage objects
  persisted. Parent independently verified the handoff artifacts **9/9**.
- **Courier website integrated:** existing shared Auth, private profile/KYC,
  MFA reviewer, optional rounded-area discovery, merchant nearby/preferred
  selection, shipment milestones and consent-based admin/customer tracking.
  Customer GPS requires ownership, consent, collection and a fresh post-collection
  sample. No courier-delivered bypass or fabricated movement/ETA was added.
- **Latest local checks:** commission **15/15**, language **13/13**, courier
  helpers **20/20**, portal helpers **21/21**, public-read deadlines **6/6**,
  fonts **3/3**, recursive JavaScript syntax **87/87**, runner shell syntax,
  payment views, merchant Finance and mocked SSR smoke all pass. Completed
  **6 December 00:24:45 UTC**; all **314** source hashes still match the full run.
  Both release scripts compiled, and the credential-gated packaging dry-run
  passed without writing an archive. Evidence:
  `/tmp/opencode/gokeya-plain-language-final-local-20261206/`.
- **Earlier focused courier browser runs:** two consecutive **68/68**,
  first-attempt passes at **18:10:41–18:11:56 UTC**, with all Supabase traffic
  intercepted and **111** source files unchanged. Corrected GPS-detail captures
  were visually inspected. Graceful CDP shutdown plus isolated process-group
  cleanup replaced the insufficient teardown retry-only fix.
  Actual read-only staging HTTP contracts separately passed **8/8**. Neither
  result establishes real uploads, device GPS, backend write integration or a
  real-person KYC review.
- **Earlier successful shopper audit:** **282/282**, 92 samples (**67 real-read,
  25 mocked**), independent report/ledger validation **27/27**. Its synthetic
  1,200,000-kobo debit and 400,000 + 800,000-kobo refunds leave zero net debit;
  there is no persistent wallet, real payment or provider transaction. Later
  failed shopper attempts do not inherit that pass.
- **Merchant/staff focused audit passed 714/714:** the six scoped 44px sizing
  repairs were verified in the unchanged-source focused run at
  **17:43:47–17:49:51 UTC**. Earlier **704/714** diagnostics remain failures.
  Both that focused audit and the latest **714/714** full-run audit use real
  staging sign-in/reads, without mocks or business writes. Coverage is navigation,
  layout, search, focus/dialog dismissal and local invalid-form validation—not
  persisted saves, uploads, approval decisions or payment operations.
- **Security fixes verified on staging:** public moderation regression
  **2241/2241**; new function-access/NULL-guard regression **228/228**; fresh
  courier SQL **150/150**; security/visibility/payment SQL regressions passed.
  Original 53 anonymous definers were individually classified; 19 intentional
  public APIs/helpers remain callable. This is not a complete audit of all
  authenticated definers or an assessment that every advisor warning is fixed.
- **Earlier full 22-suite frozen-source regression failed** under the shared
  lock at `/tmp/opencode/gokeya-full-regression-20261205/`: **20 PASS / 2 FAIL**,
  exit 1, at **19:04:11 UTC**. All 308 frozen source files stayed unchanged.
  Guest discovery stalled; the shopper audit refused a missing lock marker
  before executing. Those failures and two retry passes remain retained.
- **Public-read stall repair:** a 20-second deadline now covers response headers
  and body reads, preserving actionable errors; **6/6** local transport tests
  passed. Removing four redundant blocking font imports also restored support
  startup when remote font CSS is held. The completed font/deadline recovery
  passed both stalled-read browser checks and guest **4/4**, but the shopper
  suite failed all three attempts. Actual browser transport evidence includes
  `ERR_ADDRESS_UNREACHABLE` and 20-second aborted reads; the underlying transport
  problem is not claimed fixed. No current whole-app regression pass exists.
  Details: `docs/gokeya/32-full-regression-recovery-20261205.md`.
- **Operational gates:** location physical-retention scheduling is not installed;
  actual-device GPS remains unverified. Storage valid-PNG upload/bytes/signing/
  expiry and bounded assignment concurrency were later verified in report 34.
  OTP is parent-order scoped and ambiguous multi-store completion fails safely.
  Providers remain disabled; production is untouched.

## Historical audit progression — 4 December 2026

Report and coverage boundaries: `docs/gokeya/28-human-staging-audit.md`.

- **Payment-state safety:** local checks pass for the verified-payment guard,
  honest pending/error wording, unpaid totals, escaped markup and allowlisted
  payment links. A pending intent, redirect or receipt flag is not proof of a
  debit. Only a verified successful/refunded payment can expose **Payment Receipt**.
- **Checkout fixes implemented:** choosing a new delivery address no longer
  reapplies saved-address index zero; voucher totals can update before optional
  offers finish loading. Both regressions passed in the completed shopper v2
  browser audit using intercepted address/offer fixtures.
- **Mock balance boundary:** the new shopper harness uses a test-only in-memory
  balance/ledger with intercepted payment responses. It creates no wallet,
  persistent funds or provider transaction. Completed v2 browser simulation
  passed: pending no debit, one verified debit, duplicate callbacks, bounded
  partial/full refunds. This is not actual provider accounting verification.
- **Current independent checks:** selected-project anonymous REST security test
  **5/5**, payment-view safety checks, merchant Finance contract and local SSR
  smoke checks pass. Shopper v2 passed **268/268**, with **86** measured samples
  and no safety/runtime failures. Its measurements found six unassociated
  support labels; matching `for` attributes and a browser assertion are now
  implemented, locally checked and awaiting final browser verification.
  Expanded shopper v3 failed all three attempts (account/catalogue readiness,
  then initial local IPv6 config-fetch refusal); it adds render-only evidence
  for the three extra public routes but did not reach the browser ledger.
   The parent has started a new current-source shopper/portal focused run under
   the shared lock with IPv4-first Node resolution and before/after source
   hashing. This is not yet a passing result. The final expanded **21-suite**
   regression remains pending; the earlier **19/19** result below is historical.
- **Portal handoff independently reviewed:** the latest extensive pre-integration
  run was **633/640, FAIL**, with seven failures and 12 Data API HTTP 400 responses.
  All ten handed-off source hashes and all six report hashes/summaries match.
  Narrow merchant/referral CSS fixes saved after that run remain browser-unverified.
- **Portal integration fixes implemented:** PostgREST aliases now use
  `alias:column`; referral audit reads use attribution scope, not a nonexistent
  `merchant_id`; KYC refresh retains its render callback; staff mode cannot show
  shopper bottom tabs, and mobile admin grid rows keep the header compact.
  Payment summaries now require verified reconciliation, distinguish gross
  collections from refunds, and make no unsupported no-debit claim. Payment and
  audit-safety unit checks passed; all **73 JavaScript files** and runner shell
  syntax passed. Current-source browser confirmation is pending.
- **Primary staging MCP restored:** `supabase.get_project_url()` independently
  returned `https://ychrpqszowkdaywtfmca.supabase.co` after reconnecting. Only the
  workspace config changed; global settings and `supabase-second` were not
  changed. The account-level project list omits staging and is not a reason to
  switch projects. Read-only schema/issues/log checks now work; logs confirm
  the portal's undefined-column query failures. Security/payment SQL reruns are
  being reviewed separately with rollback-only fixtures. The **56 anon-executable
  SECURITY DEFINER warnings** need individual review, not automatic grant removal.
- **Release archive at that historical date:** the previous archive was still
  current. The **6 December** rebuild and independent verification are recorded
  in the current continuation above; older figures below remain historical.
- **Runner lock fix verified in isolation:** detached dev-server startup now
  closes inherited descriptors so a restarted server cannot retain the audit's
  exclusive flock indefinitely after the runner exits. The helper regression
  passed without restarting either real dev server.

## Phase 6 — provider-independent payments (staging only)

- **Shared payment backend and accounting:** provider adapters use the shared payment layer; checkout creates the order and financial records transactionally; verified provider data is matched against the recorded amount/currency; webhook processing is idempotent; refunds support full/partial/item records and database-side stock restoration. **Verified at the SQL/database level only.** Implementation report: `docs/gokeya/27-payment-system.md`.
- **Staging database:** migrations `0049`–`0063` are recorded on staging only. Migration `0063_payment_status_pending_intent.sql` fixes pending intents appearing as `awaiting`: they now report `processing` while receipt availability remains false. Rollback is manual and unexecuted. Production was not changed.
- **Money rules:** integer kobo; merchant-paid 5% commission on eligible discounted product subtotal, excluding delivery. Commission never creates a customer discount or surcharge. Explicit merchant/platform discount funding remains separate; store suborders and payables are authoritative; no estimated processing fee or silent currency conversion. Settlement is currently NGN-only. Eligibility after backend-verified delivery plus 48 hours is not a payout or escrow.
- **Providers:** Flutterwave and Paystack are disabled and marked sandbox on staging. Account-specific marketplace capabilities are not approved/verified. No live payments or payouts are enabled.
- **SQL regressions:** `supabase/tests/0049_payment_architecture_test.sql` passed 47 assertions plus cleanup after `0062`, and again after `0063`. `supabase/tests/0058_payment_checkout_atomicity_test.sql` passed all included checks and all three fixture-cleanup proofs, including pending payment status, webhook replay/recovery, amount/currency mismatch, item refund currency/stock, cumulative full refund, and payment-table grants.
- **Browser/client regression (2 December 2026):** the full isolated browser suite passed **19/19**, including the repaired voucher flow (**39/39, 0 skips**) and both customer and portal Back/Forward navigation suites. The voucher test stubs an approved sandbox option and intercepts the current checkout request in-browser; no order or provider payment is created. Payment rendering/link safety tests and merchant Finance checks pass; the authenticated merchant navigation regression passed **50/50**. A supplied CDP report records 14 customer/admin/payment/finance routes rendered without JavaScript errors. The general customer responsive check passed at 390px; that is not payment-route viewport coverage.
- **Remaining:** the latest browser-only payment/viewport audit is tracked above. Full assistive-technology accessibility, provider-hosted sandbox, signed external webhook, reconciliation, provider-confirmed refunds, actual PDF/print/share output and Android execution remain unverified or blocked. Earlier route rendering did not exercise a real provider hand-off because both providers are disabled. Flutter code is uncompiled; Turnstile/provider credentials and approvals are missing, and no Android runner or Flutter/Dart toolchain is present.

## Phase 5 — one address per screen, and account closure

Full report with the research, the severity table and the decisions: `docs/gokeya/26-phase3-phase4-human-audit.md` §8.

- **One address per screen.** `/` is the landing page and a short curated strip of real products; `/discover` is the **only** filterable catalogue; `/categories` is the one screen where a shopper chooses a market, with live server counts; `/wishlist` is the customer's saved items; `/account` is the account hub, whose wishlist section is now a summary with a link to `/wishlist`. `/?q=…` and `/?category=…` redirect to the matching `/discover` address, and `/account?section=wishlist` redirects to `/wishlist`, so old bookmarks and shared links still land in the right place. **Verified** (`tool/test_site_navigation.mjs`, 41/41).
- **Back and Forward work like a normal user.** The browser Back button returns from a filtered catalogue to the categories screen and Forward returns again; the session and the bag survive; the merchant workspace behaves the same way on every page, including Finance; the staff control centre and its separate staff addresses behave the same way on a phone and on a desktop. **Verified** (`tool/test_site_navigation.mjs` 41/41; latest `tool/test_portal_back_navigation.mjs` run: 50/50, passed on attempt 2 after Chromium failed to start on attempt 1).
- **The public catalogue is visible again.** Four product policies subqueried `merchants`, whose row-level security a shopper cannot satisfy, so the `EXISTS` test was always false: the catalogue, its images, its variants and the referral campaigns were invisible to every shopper, and the order timeline was always empty. Migration `0046_public_read_visibility.sql` decides visibility with `SECURITY DEFINER` helpers instead. Applied to **staging only**. Manual rollback: `supabase/rollbacks/0046_public_read_visibility.rollback.sql`. **Verified** (`supabase/tests/0046_public_read_visibility_test.sql`, 17/17).
- **The wishlist shows real products.** It is read through one scoped, read-only function, `public.get_customer_wishlist()` (migration `0047_customer_wishlist_read.sql`, staging only), and the browser reuses the **same** product-card renderer as the catalogue, so the two can never disagree. An item that is no longer listed gets its own "No longer available" card with a Remove button. **Verified** (`supabase/tests/0047_customer_wishlist_read_test.sql`, 7/7; the site-navigation suite).
- **Delete account exists on the website and in the APK.** Type `DELETE`, confirm in a second step, and the call goes to `public.close_customer_account(text)` (migration `0048_customer_account_closure.sql`, staging only). The function acts on `auth.uid()` only, so it can never close anybody else's account. The account is **disabled, not deleted** on purpose: the profile is scrubbed and marked `deleted`, personal rows are deleted, order and financial history is retained with direct identifiers anonymised, the sign-in e-mail is replaced with an unusable address, the password hash is randomised, and the sign-in account is banned until the year 2999. **Verified** (`supabase/tests/0048_customer_account_closure_test.sql`, 12/12; the site-navigation suite exercises the two-step dialog).
- **The customer settings are organised and work.** *Your profile / Sign-in details / Preferences / Security / Help*, with the **Close account** area clearly separated at the bottom. Every value is written, read back after a reload and restored. **Verified** (20/20 checks; the site-navigation suite).
- **Three real defects were found and fixed while rebuilding the screens**: a duplicate `rpc()` helper in the account dashboard silently dropped the session token (breaking the saved-items list, the delivery code and the closure call); the staff-only addresses rendered inside the shopping shell and the product-approval workspace decided its role with a second network probe; and a network failure showed the raw browser wording "Failed to fetch". **Verified**.
- **Android: one address per screen.** `/home` and `/merchant/business` redirect to the canonical page, the legacy `/catalog` redirects to `/merchant/products`, and `/merchant/orders` redirects to `/merchant/orders/manage`; the six duplicate implementations were deleted and the Discover destination now uses the shared shell. **Implemented (untested)** — no Flutter/Dart SDK and no device.
- **The repository holds no Android platform runner.** `lib/`, `pubspec.yaml`, `analysis_options.yaml` and `test/` are present, but there is **no `android/`, `ios/`, `linux/`, `macos/` or `windows/` folder** — only `web/`. `flutter build apk` therefore cannot succeed from this repository even on a Flutter-enabled machine: the platform project has to be generated and the owner's application id (`com.paxi.commerce`) and signing key restored into it. The application id, signing key and authentication identity must not be changed, so generating the runner is an **owner action** (owner decision 6 in `docs/KNOWN_ISSUES.md`). There is also **no `pubspec.lock`**, because `flutter pub get` has never been run on a machine with the Flutter SDK; the first run on an owner-approved machine will write it. **Verified** by inspection of the repository tree.
- **Android: one image path and a poor-network layer.** `lib/core/widgets/network_image.dart` is the only place that calls `Image.network`; it decodes at the size it is displayed, shows a branded placeholder and a Retry button when a picture fails, and the global cache is bounded to 200 images / 80 MB. `lib/core/services/network_resilience.dart` retries only the failures that can be transient (timeouts, socket and TLS failures, HTTP 429 and 5xx) with exponential backoff and jitter, never retries a validation failure or a cancelled request, and turns every failure into a sentence the shopper can act on. The destructive closure call is deliberately not retried. **Implemented (untested)**.
- **Android: delete account and settings.** The account screen is *Your profile / Shopping / Help / Preferences / Security / Close account*, the username is no longer offered as an editable field, the password can be changed while signed in, and the closure flow signs out, clears the bag, the saved-items state and the cached customer data, then shows a calm `/account/closed` screen. **Implemented (untested)**.
- **Full regression suite**: **19/19 suites PASS** on 2 December 2026 — `tool/run_test_suite.sh`. This run includes voucher checkout request coverage (**39/39, 0 skips**) and the customer and portal Back/Forward suites. The earlier Phase 5 run and its retry history are recorded in `docs/TEST_RESULTS.md`.
- **Release package**: rebuilt on 2 December 2026 after the latest regression-test and documentation changes — **591 source files + manifest (592 entries, 27.3 MB)**. The credential gate passed, and the independent verifier passed **20/20 checks**, including all 95 required files. **Verified** (`tool/package_release.py` + `tool/verify_release_package.py`).

## Phase 3–4 and the human-centred audit (website + Android)

Full report with the seventeen points and per-issue severity: `docs/gokeya/26-phase3-phase4-human-audit.md`.

- **Three separated experiences**: the customer site, the merchant portal and the staff control centre each have their own shell and navigation. The customer footer no longer advertises either portal, and the suites now assert that it stays removed. **Verified** (`tool/test_responsive_human.mjs`, `tool/test_human_browse.mjs`).
- **Full regression suite (at the end of Phase 3–4)**: **17/17 suites PASS, 0 failures** — the final run passed every suite on the first attempt (`bash tool/run_test_suite.sh`). The runner is now configured for **21**; the latest completed historical full result is **19/19** on 2 December.
- **Backend remains the authority**: `is_staff()` requires a staff role **and** an MFA session; the Android router resolves the staff and merchant roles before it opens `/admin` or `/merchant/*`. **Verified** (`tool/test_auth_access_control.mjs` 23/23, `tool/test_all_accounts.mjs` 58/58).
- **Opening `/admin` no longer signs a customer out** — only a staff session is cleared, so multi-factor enrolment can still be completed. **Verified**.
- **Public coupon discovery** (`supabase/migrations/0044_public_coupon_discovery.sql`): shoppers can find and apply a store voucher; the browser sends a code and never a discount, and the transactional checkout RPC revalidates it with `validate_coupon` before recording the order. Applied to **staging only**. Manual rollback: `supabase/rollbacks/0044_public_coupon_discovery.rollback.sql`. **Verified** (`tool/test_voucher_flow.mjs` 39/39, 0 skips; checkout submission is intercepted before an order or provider payment can be created).
- **Customer email change** (`supabase/migrations/0045_customer_email_change.sql`): the account can request a confirmed e-mail change, and the authentication mirror updates the profile only when the confirmation arrives. A customer still cannot edit the protected profile fields directly. Applied to **staging only**. Manual rollback: `supabase/rollbacks/0045_customer_email_change.rollback.sql`. **Verified** at the database level; **Blocked** for the confirmation round trip (the staging SMTP service is rate limited).
- **Customer settings work and persist**: delivery addresses (add, edit, default, delete, offered at checkout), profile name and username, notification preferences, privacy choice and the legal documents. **Verified** (20/20 checks; every value is written, read back after a reload and restored).
- **Post-login destination restored to `/account`** — the Phase 1 report records the post-login information-architecture rearrangement as "not started, awaiting the owner's specification", so the change that had been made without a decision was reverted. `?next=` and a stored checkout intent still take priority. **Verified** (`tool/test_web_login.mjs`).
- **Card typography**: the store name and sale price were set in 9.5 px type on phones; every card label is now at least 11 px. **Verified** (`tool/test_responsive_human.mjs` fails below 11 px).
- **Android app**: role-guarded router, rebuilt Discover page, checkout with the customer id, promo field, saved-address picker and stock pre-check, friendly errors across 13 screens, and haptics with an account-screen opt-out (`lib/core/services/haptics_service.dart`). **Implemented (untested)** — no Flutter/Dart SDK, no Android runner, emulator or device.
- **Responsive sweep**: 40 real measurements (10 viewports × 4 customer routes), no horizontal overflow anywhere, two columns on phones. **Verified** (`docs/gokeya/evidence/responsive/`).
- **Release package**: rebuilt after the Phase 3–4 audit — 517 source files + manifest (518 entries, 27.0 MB) behind a credential gate that refuses to write the archive if real secret material is present, then re-read by an independent script that does not import the packager: **20/20 checks**. `node_modules`, the npm cache, build output and both `.dev.vars` files are excluded, and the required-file list now covers Phases 3–4 and the new Android artefacts. **Verified** (`tool/package_release.py` + `tool/verify_release_package.py`).

## Phase 2 — customer website product discovery

- **Search-first discovery** (`web/product-discovery.js`, `web/product-discovery.css`): the homepage now has a real search box, a facet rail (category, price, on sale, minimum rating), a sort control, a real result count and pagination. Every filter is written to the URL, so any result set can be shared, bookmarked and restored exactly as it was. Facet counts come from the server and describe the real result set — nothing is counted or estimated in the browser, and a facet with nothing behind it is not rendered. **Verified** (`tool/test_product_discovery.mjs`).
- **Ratings on cards** (`web/product-rating.js`): a card shows a rating **only** when at least one approved review genuinely exists. No card shows an invented zero rating, and the client-rendered and server-rendered cards use the same markup module so they can never disagree. **Verified**.
- **Faceted search RPC** (`supabase/migrations/0043_product_discovery_facets.sql`): new public, read-only `search_public_catalog(...)` returning `{items, total, facets}`; applied to **staging only** (staging now carries 47 applied migrations, 47 public tables, 74 public functions, 101 RLS policies). Production was not touched. Manual rollback: `supabase/rollbacks/0043_product_discovery_facets.rollback.sql`.
- **Draft products are no longer public** — `get_public_catalog()` keeps the same signature but now requires `approval_status = 'approved'`, closing the defect that was recorded as still open in `docs/gokeya/24-phase1-security-remediation.md` (§9). **Verified** (`supabase/tests/0043_product_discovery_test.sql`, 13/13).
- **Server-rendered homepage honours the URL** — a shared or bookmarked `?q=`/`?category=` link shows the same result set without JavaScript, with a real status line and an escaped search value. **Verified**.
- **Real rating fixture** — the rating the suite asserts on is created through the real customer path (admin delivery override → customer review → admin moderation) by `tool/seed_review_fixture.mjs`, never as a hand-written row. **Verified**.
- **Category tiles now actually filter** — the "Shop by Market" links were `/#discover?category=…`, where the query inside the fragment was never read; they are now `/?category=…#discover`. **Verified** (carousel suites).
- **Merchant dashboard stale-render defect fixed** (`merchant-dashboard/analytics.js`, `merchant-dashboard/app.js`): a slow response could replace the page the merchant had just navigated to. Fixed with a load token plus a route guard in Analytics, and centrally with a route epoch that invalidates an in-flight render when the route changes. **Verified** (`test_merchant_flow` 19/19, repeatedly).
- **Release package**: rebuilt after Phase 2 — 426 source files + manifest (427 entries, 12.2 MB) behind a credential gate that refuses to write the archive if real secret material is present. `node_modules`, the npm cache, build output and both `.dev.vars` files are excluded. **Verified** (`tool/package_release.py` credential scan PASS + `tool/verify_release_package.py` independent re-read 20/20).

## Phase 1 — architecture, security and authentication

- **Admin front door** (`web/app.js`): direct `/admin` access now requires a staff role **and** an MFA (AAL2) session. A signed-out visitor, a customer and a merchant are redirected to `/admin/login`; a staff member without MFA gets an explicit "multi-factor authentication required" notice instead of a misleading "not authorized" message. **Verified** (`tool/test_auth_access_control.mjs`).
- **Admin MFA completion** (`web/portal-login.js`): the admin portal now collects the 6-digit TOTP code and exchanges it for an AAL2 session through the Supabase Auth API. The authenticator secret never reaches the browser, invalid codes are rejected with a clear message, and the upgraded session opens the 14-section control centre. **Verified** end-to-end in a browser.
- **Referral ownership** (`generate_referral_code`): a code can only be issued for the caller's own account or a store the caller owns; staff keep the ability to act on behalf of a store. **Verified** (SQL regression test A1–A5).
- **Location audit trail** (`log_location_access`): staff-only, validated resource type, and the referenced row must exist. **Verified** (SQL regression test B1–B3).
- **Public order lookup rate limit** (`lookup_public_order`): 240 lookups/minute per client and 20/minute per order reference, hashed client identifiers, counters never readable by clients. Legitimate lookups still work. **Verified** (SQL regression test C1–C2).
- **Migration 0042** applied to **staging only** (at the end of Phase 1, staging carried 45 applied migrations; it now carries 47 after `0043`–`0045`). Production was not touched. Manual rollback: `supabase/rollbacks/0042_phase1_security_hardening.rollback.sql`.
- **Merchant auth handoff**: the main site signs the merchant in, verifies ownership and approval, then hands off to the dedicated portal. No token is ever placed in a URL and no cross-origin session is created. **Verified**.
- **Reproducible test sessions**: `tool/prepare_test_sessions.py` now lives in the repository (the suites no longer depend on a temporary script).
- **Isolated test runner**: `tool/run_test_suite.sh` is now configured for 21 browser/API suites, including the two new human-style audits. It refreshes staging sessions, keeps both dev servers alive, waits for the staging host, reclaims Chromium and retains every retry log. Concurrent audit sessions must use the shared exclusive lock. The completed historical run after Phase 5/6 remediation was **19 suites, PASS 19, FAIL 0** on 2 December; `tool/test_all_accounts.mjs` separately passed 58/58 against reset fixtures. Configuration alone is not proof of a passing 21-suite run.
- **Release package**: `tool/package_release.py` rebuilds `/sdcard/Download/gokeya-commerce-complete.zip` behind a credential gate that refuses to write the archive if real secret material is present. `node_modules`, the npm cache, build output and both `.dev.vars` files are excluded. At the end of Phase 1 it held 416 source files (13/13 package checks + 16/16 independent checks); it was **rebuilt after Phase 2** (426 files) and **rebuilt again after the Phase 3–4 audit** — see the Phase 3–4 section above for the current figures.

## Rebrading and brand
- GOKEYA/GOKE identity, palette, typography, logo family, favicons, SEO/manifest: **Verified** (brand check across 11 routes; asset inventory documented).
- Merchant dashboard brand assets copied with correct MIME: **Verified** (6 assets checked as images, no HTML fallback).
- Flutter brand assets now referenced in auth widgets: **Implemented (untested)** — no Dart compile.

## Customer website
- Homepage, Shop by Market carousel, trust section, search, product pages, ratings/reviews, cart with sign-in gate, checkout handoff, order tracking, support: **Verified**.
- Product discovery (search, category/price/on-sale/rating facets, sort, pagination, shareable URL state) and ratings on cards: **Verified** (Phase 2).
- Customer dashboard 11 sections (the eleventh is **Legal & privacy**), notifications, coupons, wishlist, addresses, OTP reveal: **Verified**.
- Mobile/tablet navigation drawer replacing horizontal strip, brand symbol image, account labels: **Verified** (drawer opens, backdrop, Escape, focus return, active state, 11 sections).
- Signed-in mobile menu now shows Account/Sign out: **Verified**.
- Public legal footer removed from the authenticated experience; the legal documents remain reachable from Account → Legal & privacy, and the consent banner and privacy choice still work: **Verified**. The policy **content** is still an owner approval (see `docs/KNOWN_ISSUES.md`).

## Merchant
- Main-site merchant portal sign-in (ownership + approval checks), handoff page, merchant workspace 19/19 browser checks: **Verified**.
- Cross-origin single sign-on between the website and the standalone portal: **Not implemented** (separate origins keep separate sessions by design).

## Admin (website)
- Direct `/admin` access now verifies `is_staff` + JWT `aal2`: **Verified** (guest, customer, merchant and staff-without-MFA are blocked; staff with MFA is allowed with 14 sections).
- Admin mobile drawer replacing horizontal scroll: **Verified** (toggle, 14 sections, Escape close).
- Full 14-section control centre: **Verified**.

## Flutter Android app
- Login/username routing to `/customer/dashboard` with router-level username gate; shared `AppShell` (bottom nav phones, rail ≥840px); marketplace home without user IDs; official wordmark assets: **Implemented (untested)**.
- Role-guarded router: `/admin` and `/merchant/*` resolve the backend roles before they open and redirect anyone else to the customer dashboard: **Implemented (untested)**.
- Rebuilt Discover page (search, category chips, sort, on-sale and rating filters, real result count, two-column grid) and the category → store path that resolves the public store slug: **Implemented (untested)**.
- Checkout sends the customer id, promo code and saved address, and pre-checks stock with the server's own rule: **Implemented (untested)**.
- Haptics: three purposeful moments with an account-screen opt-out (`shared_preferences` stores the choice on the device): **Implemented (untested)** — the dependency has never been resolved by `pub get`, and haptics cannot be felt without a device.
- Merchant consolidation into one authoritative dashboard with rail/drawer navigation and KYC ownership validation: **Implemented (untested)**.
- Admin full-page access-denied state and read-only Roles & access section: **Implemented (untested)**.
- Not implemented on Android: Product approvals, Locations, staff Delivery sections (no backing page/provider).
- `flutter analyze`, `flutter test`, APK build/install: **Blocked** (no Flutter/Dart/Android tooling).

## Backend
- **Historical baseline:** 71 recorded migrations on staging, 61 public tables, 108 public functions, 134 RLS policies and 4 storage buckets (checked 2026-12-02, before courier additions). Courier migrations verified 5 December are documented above; these older counts are not current totals. Payment migrations `0049`–`0063` and courier migrations are staging-only; prior migration drift remains, so do not blindly run `supabase db push`. No production changes. Production promotion requires owner approval.
- Remaining backend issues include notification scoping, `notification_outbox.updated_at`, the `sendgrid` provider and bucket policies. The historical refund-worker `stock_quantity`/unselected-`order_id` defects are absent from current local source; provider end-to-end verification remains blocked. See `docs/KNOWN_ISSUES.md`.

## Payments and notifications
- Shared payment database state, accounting, safeguards and SQL regression suite: **Verified on staging**. Flutterwave/Paystack provider round trips, webhook delivery, refunds with provider confirmation and notification delivery: **Blocked** (credentials/configuration missing). Both payment providers remain disabled.

## Launch posture
**NOT READY FOR PRODUCTION OR LIVE PAYMENTS.** The last completed historical full
browser/user-flow regression passed 19/19 on 2 December; the current expanded
22-suite regression is not yet established. Primary staging MCP identity is
restored and guarded; the courier SQL suite has fresh verified evidence. Broader
payment/security regressions must retain their actual execution dates rather
than being inferred from the courier pass.
Remaining gates include the final browser regression, automatic location
retention, real Storage/device integration, provider sandbox approval, complete
payment/accessibility verification, approved legal/privacy copy, Android tooling
and the owner decisions in `docs/KNOWN_ISSUES.md`. Production, live payments,
payouts, DNS changes and advertising remain **NO-GO**.
