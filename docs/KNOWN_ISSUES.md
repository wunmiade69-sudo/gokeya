# GOKEYA known issues and launch blockers

Severity: Critical / High / Medium / Low. Items marked **Verified** were reproduced in this repository.

Overall status: **STAGING PAYMENT WORK IS PRESENT; NOT READY FOR PRODUCTION OR LIVE PAYMENTS**.
Historical core browser regressions and current focused payment-client checks are green;
the latest completed 23-suite regression had **22 PASS / 1 FAIL**, not a full
pass. Provider sandbox verification,
full payment-surface review, legal copy, Android toolchain and owner decisions remain blockers. Full
severity-rated report: `docs/gokeya/26-phase3-phase4-human-audit.md` §8.

## Delivery local repairs and remaining acceptance gates — 8 December 2026

- **Resolved locally:** malformed directory/assignment/mutation results no longer
  claim success; customer duplicate/stale/account-change reveal paths protected;
  courier malformed milestone acknowledgement and unrecorded history repaired.
  Actual-source synthetic checks **191/191**, syntax **12/12**; private-copy guard
  mutation detected and recovered. Not deployed or a fresh staging journey.
- **High — Retention scheduling unverified:** physical cleanup helper exists;
  historical automatic schedule was absent. Fresh hosted verification and any
  exact scheduler/backend remedy need their own review/approval. Two-minute UI
  expiry is not physical deletion.
- **High — Actual-login/server acceptance outstanding:** customer, merchant and
  courier login-form journey, negative tenant/actor cases, current hosted parity,
  atomic completion and private Storage checks have not run in this module.
  Historical session-seeded journey is not fresh actual-login evidence.
- **Outstanding scope:** multi-store completion and native/physical-device GPS;
  provider/checkout, real-person verification and public-launch gates unchanged.

Report: `docs/gokeya/45-delivery-web-completion-20261208.md`; no backend, Auth,
payment, deployment, fixture or scheduler change occurred.

## Local passkey clarification and remaining gates — 8 December 2026

- **Resolved locally:** generic passkey warning now explicitly explains local
  unavailability; prepared localhost RP profiles no longer use preview RP.
  Password/Google paths preserved; **92/92** offline, **25/25** synthetic local
  browser. No deployment or real hosted enrollment claimed.
- **High — Existing rollout gate:** server-enforced new-device policy unfinished;
  all passkey operations deliberately unavailable. Hosted passkey/RP settings
  unverified this task; do not change an existing RP to localhost to hide a notice.
- **High — Native readiness blocked:** no Android runner/signing certificate,
  resolved Flutter lock or toolchain; no native passkey implementation.
  Google source uses APIs inconsistent with declared `google_sign_in ^6.2.1`;
  resolve under a separately reviewed native scope, not an automatic upgrade.

Report: `docs/gokeya/44-local-auth-passkeys-20261208.md`; includes separate
HTTPS/Android association requirements and RP migration/recovery risks.

## Delivery hosted blocker — 20 December 2026

- **High — Approved staging project INACTIVE:** the primary connector still
  reports `https://ychrpqszowkdaywtfmca.supabase.co`, but read-only advisors
  state the project status is `INACTIVE` and `execute_sql`/`list_migrations`
  failed with connection timeout. Retention scheduling, hosted RLS/ACL parity,
  Storage bucket versioning and notification containment are unverified. No SQL
  result was claimed. Restore ACTIVE_HEALTHY and re-run R1/R2 with a fresh
  target check before hosted acceptance.
- **High — J7 review gate still open:** exact generated privileged fixture
  setup/cleanup and current hosted prerequisites have not been reviewed or
  applied. No fixture, browser journey or real MFA was executed.
- **Medium — Cloudflare preview deployment still blocked:** Wrangler reports
  “You are not authenticated” and the connector has no Pages asset-upload
  operation. No new deployment or temporary-account workaround was attempted.
  The old preview's 8 December HTTP 500 findings remain historical, not fresh.

Evidence/report: `docs/gokeya/46-delivery-harness-local-20261220.md`.

## Fresh hosted preview / deployment blockers — 8 December 2026

- **High — Verified hosted acceptance failure:** unchanged preview `997ee135…`
  returns home 200 but `/help`, `/merchant/workspace/login`, `/app.js` and
  `/help-page.js` 500 for a descriptive application client. Root cause unverified;
  no new deployment introduced it. Initial default Python 403/error 1010 is a
  separate client-signature issue; documentation-guided User-Agent correction
  changes no Cloudflare security settings.
- **High — Deployment blocked:** installed Wrangler 4.168.0 is unauthenticated;
  available connected Pages operations lack asset-upload authorization/upload.
  No partial/empty-manifest deployment attempted.
- **High — Incomplete deployment artifact for merchant fix:** existing preview
  preparer includes storefront only. Hosted merchant topology/mount must be
  established and approved before claiming the header repair is published.
- **FYI — Private source distribution:** new dated ZIP excludes/scans local live
  secrets, but retains existing documented staging fixture account details in
  tests/docs. Do not publish it publicly or describe it as credential-free.

Evidence/report: `docs/gokeya/43-preview-deployment-source-package-20261208.md`.
Build/static/local passes do not resolve these issues or clear public launch.

## Resolved locally — merchant header, 8 December 2026

Guest merchant sign-in showed Sign out, empty identity and dashboard navigation;
sign-out could retain the old merchant name. Fixed in the existing header and
initial HTML. Unit **7/7**, selected offline **29/29**, synthetic portal **147/147**
(optional QR decode skipped), shopper **143/143**; failures before the fix are
preserved. Not deployed; UI visibility is not authorization. Report:
`docs/gokeya/42-merchant-header-launch-fix-20261208.md`.
Public-launch gates and the separate wording-guard/full-app failures remain open.

## Earlier local launch triage — 8 December 2026

Report: `docs/gokeya/41-launch-visual-triage-20261208.md`. Local shells/assets
**32/32**, synthetic shopper **143/143** and portal **139/139** passed; portal
independent QR decoding skipped. Offline contracts remain **28 PASS / 1 FAIL**
because a raw wording regex crosses HTML/JavaScript metadata, not a reproduced
visible-label defect. No test/application change was made to erase the failure.
These checks neither replace the historical whole-app failure nor clear legal,
hosted/Auth/security, payment, delivery or native launch gates. Existing access
claims below are dated; no fresh remote inspection occurred in this continuation.

## Critical

1. **Flutter application cannot be verified, and the repository holds no Android runner.** This is two separate blockers:
   - *No toolchain.* No Flutter/Dart SDK, no adb/Gradle, no Android emulator or device.
   - *No `android/` platform folder.* The repository contains the Flutter source (`lib/`, `pubspec.yaml`, `analysis_options.yaml`, `test/`) but **no `android/`, `ios/`, `linux/`, `macos/` or `windows/` runner** — only the `web/` folder exists. `flutter build apk` therefore cannot succeed from this repository even on a Flutter-enabled machine: the platform project has to be generated first, and the owner's application id (`com.paxi.commerce`) and signing key have to be restored into it. The application id, the signing key and the authentication identity must not be changed, so generating the runner is an **owner action**, not an agent action.

   Recent Flutter changes (login routing, shell, merchant consolidation, admin gating, role-guarded router, rebuilt Discover, checkout improvements, haptics, the Phase 5 route consolidation, the shared remote-image widget, the network retry layer and the account-closure flow) are code-complete but uncompiled and untested. **Verified** by inspection of the repository tree.
2. **Full application provider flow remains unverified; isolated TEST API work is partial-pass.** Report 35 records synthetic TEST captures/verification, pending full/partial refunds and confirmed preauthorization void; refund lookup failed and the ₦600 remainder was rejected. Report 36's current local adapter **207/207** and handlers **36/36** pass. Three staging handlers now have exact parity (payment/refund reconciler **v3**, webhook **v4**), but checkout/refund-initiation remain **v2**. Rejection smoke **5/5** is not actual provider webhook or authenticated reconciliation. Settled refunds, HTTPS/Turnstile/webhook/server secrets, native tokens and full app flow remain gates. Both providers remain disabled/sandbox. Temporary keys were deleted, not installed; owner revocation is unconfirmed. **Verified scope, not launch approval.**
3. **Legal content outstanding.** Privacy, terms, shipping/returns, refunds, referral/commission terms and support identity are placeholders pending owner approval. The three policy routes render an explicit placeholder ("Approved policy content is pending owner review"); the consent mechanism itself is real and works. **Verified.**

## High

- **Help improvements are local; existing-preview deployment is blocked.** Report
  40 records **118/118** contracts and **143/143** completed synthetic browser
  checks. The 176-file storefront artifact passes independent static checks, but
  corrected Miniflare/workerd smoke failed before request handling with a local
  allocation fatal error. Supplementary Node checks do not prove Workers
  execution. CLI is unauthenticated; exposed tools lack Pages asset-upload
  authorization. Preview deployment was authorized by the owner, but no upload,
  settings write or new hosted validation occurred. Do not claim the old preview
  serves Help or has working passkeys. Existing compatibility date/flags remain.
- **Hosted passkeys and new-device enforcement remain unavailable.** Report 39
  adds guarded native registration/sign-in/credential-management code; local
  transport and virtual-authenticator checks are not real hosted acceptance.
  The declared connector targets a different project, so no GOKEYA Auth settings
  were applied. Last public observation had passkeys disabled. Mandatory
  server-enforced new-device email-code policy is not implemented; delivery is
  unverified. The rollout guard cannot be unlocked by provider/caller/local-trust
  flags. Correct-project configuration access, server-policy implementation and
  hosted plus physical/synced-device acceptance are still required. Existing
  sign-in/recovery and portal TOTP/AAL2 are preserved.
- **Hosted portal integration is incomplete.** Same-domain merchant mounting is
  development-only and does not hand off a shared session. Joining is informational,
  not an online merchant application or store creation. Physical camera/native
  Share/GPS verification remains open; existing hosted `geolocation=()` may block
  courier location. Customer links being hidden is not authorization.
- **Source-package freshness requires phase-specific evidence, not launch clearance.**
  Report 40's Help/tooling changes supersede report 39's 678-source artifact. Only
  `/tmp/opencode/gokeya-help-preview-20261207/package/final-summary.json`
  with `okay: true` establishes the current post-documentation ZIP, credential
  gate and independent readback. Do not use a preserved older or pre-edit ZIP.
  Whole-app, hosted, Auth/payment/device and production launch blockers remain.

4. **Merchant single sign-in across origins.** `paxi-auth-session` (website) and `paxi-merchant-session` (standalone portal) are separate by origin, so merchants sign in twice in the deployed topology. The main site now signs the merchant in, verifies ownership and approval, and hands off to the dedicated portal without ever placing a token in a URL. A true shared SSO requires same-site deployment or an owner-approved architecture. **Verified.**
5. **Migration drift.** Remote staging has migrations `0023–0028` with no local files, and the remote records migrations under timestamp versions. Any future `supabase db push` may attempt to reapply or conflict. **Verified.**
6. **Local version control exists; shared publication remains open.** The earlier no-Git observation is superseded: Git was initialized with owner approval on 7 December, with baseline tag `gokeya-before-engineering-skills-20261207`. Fresh local triage observes branch `feat/gokeya-ai-phase1` and preserves uncommitted/untracked work. No push, merge or remote publication is claimed; an archive is not the only local snapshot.
7. **Production schema is behind staging.** Migrations `0042`–`0048` and payment migrations `0049`–`0063` are applied to **staging only**. Production still needs an owner-approved deployment; manual rollback scripts are under `supabase/rollbacks/`. Do not promote the payment migrations or enable live providers without owner approval and the provider/legal gates in `docs/gokeya/27-payment-system.md`. **Verified.**

## Medium

8. **Admin sections missing on Android.** Product approvals, Locations and staff Delivery have no Flutter page/provider. **Verified.**
9. **Flutter track tab (`/order-lookup`) and splash still use their own scaffolding/routing**, so the shared shell is not applied there and signed-in users without a username can land on the public hub. **Verified.** (Phase 5 removed the `/home` orphan from both screens — they now navigate to `/customer/dashboard` — but the two screens still carry their own scaffolding.)
10. **Flutter legacy remnants**: `welcome_page.dart` (the old phone-OTP flow) is no longer referenced by any route or screen, and three legacy PNG files (`lib/assets/brand/launcher.png`, `splash.png`, `wordmark.png`) sit beside the branded ones without being declared in `pubspec.yaml` or referenced from any Dart file (the declared `gokeya-splash.png` is likewise not referenced from Dart — it exists for the platform runner). A raw `merchantId` query parameter is still read on `/merchant/kyc`. The `/home` navigation from `verify_email_page.dart`, `splash_page.dart` and `merchant_kyc_page.dart` was removed in Phase 5. None of these are wired to a live screen, so none is a functional defect, but they are dead weight in the package. **Verified.**
11. **Refund completion remains provider-unconfirmed; reconciler deployment gap resolved for one handler.** The older deployed v2 refund reconciler's undefined-stock/last-refund-only defects were replaced by current **v3**, exact source/dependency parity verified on 6 December at **17:00:28 UTC**. The existing cumulative helpers and identity/provider guards pass local contracts; no-token deployed rejection is verified. This does not prove an authenticated reconciliation or returned funds: accepted refunds remain pending/unfound, and `refund-flutterwave` initiation is still deployed v2. See reports 35/36; no settlement success is claimed.
12. **Notification template scoping** may apply merchant templates to other merchants' notifications; provider `sendgrid` path unsupported in `send-notification`. Pre-existing. **Verified.**
13. **Public buckets `avatars` and `store-assets` lack explicit public SELECT policies.** **Verified.**
14. **MFA enrolment is not available in the interface.** The admin portal can complete a TOTP challenge for an already-enrolled authenticator, but enrolling a new device still requires the Supabase dashboard. **Verified.**
15. **The Android dependency versions have never been resolved.** `shared_preferences: ^2.3.2` (the haptics preference) *is* declared correctly in `pubspec.yaml`, but there is **no `pubspec.lock` file** in the repository, because `flutter pub get` has never been run on a machine with the Flutter SDK. Every other dependency (`go_router`, `http`, `image_picker`, `intl`, `flutter_riverpod`, `supabase_flutter`, `url_launcher`, `google_sign_in`) is likewise declared but unpinned to a resolved version. The first `flutter pub get` on a Flutter-enabled machine will write the lockfile. **Verified** by inspection of the repository tree.
16. **Physical haptic feedback is unverified.** Haptics cannot be felt without a handset. The three call sites (selection, impact, success) and the account-screen opt-out are implemented and reviewed but not exercised on a device. **Verified.**
17. **E-mail confirmation round trip is rate limited on staging.** The confirmation e-mail for an account address change cannot be delivered in this environment (`over_email_send_rate_limit`, HTTP 429). The database side of the mirror was verified directly in SQL, and the request itself returns a readable message to the shopper. **Verified.**
18. **Notification provider and Google OAuth are not configured.** Provider credentials and OAuth client ids / redirect allow-list are absent, so neither path can be exercised end to end. **Verified.**
19. **Production domain/DNS changes remain unapproved; authorized preview deployment remains access-blocked.** No production approval is inferred from the owner's existing-preview choice. Earlier preview observations included HTTP 500; no new deployment occurred, and that earlier observation is not a fresh check of the Help implementation. `/categories` and `/wishlist` use the existing SPA fallback pattern, but hosted route/source parity for current changes remains unverified. See report 40 for exact access and runtime boundaries.

## Low

- **Resolved locally, 7 December: signed-in website logo returned to marketing.**
  The customer header now links to Discover and updates its accessible label;
  public visitors keep the original home destination. Desktop/mobile clicks,
  Back, reload, account/bag preservation and simulated cross-tab sign-out pass
  in report 38's synthetic storefront suite. Not deployed or hosted-verified.

20. Evidence screenshots in `docs/gokeya/evidence/` were regenerated on 2026-11-29 with the Phase 1–4 changes; they will need refreshing again after the next approved change.
21. `send-notification` inserts `event_type: 'in_app'` for in-app rows, so templates keyed on real event types do not match.
22. Legacy `paxi-*.svg` brand files remain unreferenced in `web/assets`, `web/assets/brand` and merchant assets.
23. Flutter has no bundled font files; Plus Jakarta Sans/Inter rely on platform fallback.
24. **Resolved 2026-12-02:** checkout no longer skips Turnstile when `Origin` is absent. The shared checkout path requires verification for browser and native requests; a supplied origin must match the configured HTTPS public origin. Native requests still cannot pass until an approved native Turnstile flow is available.
25. `tool/test_all_accounts.mjs` is not idempotent and needs `supabase/tests/reset_audit_fixtures.sql` **before and after** each run — otherwise `test_portal_ui_actions` fails with "test order not shown" and `test_merchant_flow` renders the wrong heading. **Verified** (harness behaviour, not a product defect). The reset script now also restores the customer profile baseline and keeps exactly one delivery address, so an interrupted audit run cannot leave the fixture drifting.
26. `tool/test_voucher_flow.mjs` depends on two staging vouchers that must survive the run (one belonging to another store, one already used by the customer). They are created by the idempotent `supabase/tests/seed_voucher_fixtures.sql`; without that script those two cases silently become skips. **Verified 2026-12-02:** the voucher suite now passes 39/39 with no skips; checkout submission is stubbed and intercepted before any order or payment is created.
27. **Severe test-device disk/RAM pressure remains an environment risk.** The 108 GB volume reached 100% during earlier runs; 3.8 GB RAM is under heavy swap load. Transient DNS/Chromium/server failures are retained, not automatically labeled application defects or health. The current runner fails closed on prerequisites/cleanup and preserves logs; after report 36's safety repair, **automatic replay is allowed only for inspected read-only guest browse**, not login or mutation-bearing suites. Wider readiness waits and staging checks remain. No retry can convert an earlier failed attempt into a clean first-attempt pass.
28. **The product-discovery facade has no rate limit.** `search_public_catalog` is a public, anonymous, read-only function with the same exposure as the previous catalogue RPC; the rate limiting applied to `lookup_public_order` in Phase 1 has not been extended to it. **Verified** by inspection (no rate-limit call in the function body).

## Courier operational and integration gates (updated 6 December 2026)

- **Resolved locally, 6 December:** admin delivery no longer trusts frontend staff
  hints after failed server verification, and fulfilment assignment no longer
  exposes operations/admin-only overrides. Role contracts **30/30**, synthetic
  courier browser **73/73**; these are UI/request-boundary repairs, not evidence
  of a previous backend bypass or fresh device integration. Report 36b has the
  complete customer/merchant/courier/admin RPC/authority/visibility matrix.
- **High — automatic GPS physical retention is not scheduled.** The tested
  service-only cleanup function removes samples older than 24 hours by server
  receipt time, but no cron/external schedule is installed. Two-minute visibility
  expiry is independently enforced; it does not establish physical deletion.
- **High — physical-device/identity integration remains unverified.** The new
  real staging journey passed **114/114**, including valid synthetic-PNG byte
  upload/download, private-access denials, real signed-link lifetime and a bounded
  two-request assignment race. Images/GPS callbacks/prepaid order setup remain
  synthetic. Physical permissions/GPS/background behavior, real-person KYC, broad
  invalid-MIME/file-security testing and load/concurrency coverage remain gates.
  Earlier 73/73 browser passes were entirely intercepted and remain distinct.
- **Medium — delivery OTP remains parent-order scoped.** Merchant-suborder
  assignment and milestones are scoped, but no new per-suborder OTP/completion
  architecture was introduced. Single-store handoff/collection/verified delivery
  is now repaired; ambiguous multi-store parent transitions, OTP confirmation
  and override fail safely. **Multi-store completion is incomplete.** Couriers
  still cannot self-confirm delivery.
- **Resolved on staging, 6 December:** merchant parent/suborder status divergence
  blocked real collection; customer code button read `data-id` instead of its
  rendered `data-order`; OTP completion omitted shipment delivery/waiting-period
  synchronization; override confirmation ordering cancelled rather than completed
  the courier. Narrow three-RPC migration `20261206011510` plus the button repair
  passed deployed **86/86**, courier **150/150**, boundaries **228/228** and the
  fresh **114/114** journey. Both fixture sets fully cleaned; **22/22** baseline
  resources and all original **53** audit rows unchanged at that cleanup boundary.
  Later affected regression **6/6 suites PASS**, first attempts; **320** frozen
  source files unchanged. Final read-only snapshot **21/22** unchanged after
  known Auth test-profile writes; all original audit/financial/provider/order/
  courier/Storage resources remain unchanged. No new whole-app pass. Report 34
  has the completed scopes and evidence.
- **Additional retained evidence:** 150 courier SQL checks, 20 helper checks, two consecutive
  earlier 68-check first-attempt synthetic browser passes, updated **73/73**
  first-attempt passes in both focused and full runs, and fresh **8/8** actual
  read-only HTTP checks,
  plus independently checked
  handoff artifacts. These do not replace the fresh full regression, retention
  operation, owner-approved privacy policy or the unverified integration gates.
- **Portal focused repairs verified:** six narrow 44px sizing repairs passed the
  714/714 focused audit. Previous 704/714 mixed-source diagnostics remain failed
  historical evidence. The new full 22-suite run also passed portal 714/714, but
  failed overall with guest discovery and shopper launch-precondition failures.
- **Earlier regression recovery:** the full run exited 1 at 19:04:11 UTC, with
  308 source files unchanged. Guest discovery exposed an unbounded public read;
  a 20-second header/body deadline is implemented and passed 6/6 local tests.
   Stalled-header/body browser recovery now passes. The later font/deadline run
   passed guest **4/4** but failed shopper three times with unreachable/aborted
   reads. The missing lock marker was corrected without removing its guard.
   The subsequent focused shopper run passed; older failures remain retained.
   See reports 32/33.
- **Latest whole-app regression remains failed:** **5 December 23:22:52–
  6 December 00:17:28 UTC**, **22 PASS / 1 FAIL**, all **314** sources unchanged.
  Basic website sign-in failed three times with a connection error. A separate
  single diagnostic at **00:19:42–00:20:44 UTC** reproduced
  `net::ERR_CONNECTION_ABORTED` on Auth token POST and OPTIONS, without any HTTP
  response. The original failures did not capture network events, so their exact
  cause is not asserted. Later real Auth/access/guest/shopper suites passed, but
  this is not a repaired connection or a full pass. Bounded server logs returned
  no rows for the earlier window; absence of logs is not evidence of health.
- **Plain-language / commission checks pass:** courier **73/73**, synthetic
  commission-display **40/40**, language **13/13**, local commission **15/15**
  and deployed read-only calculation **11/11**. Commission is a merchant
  deduction, not an automatic shopper discount/surcharge. Native copy/checkout/
  receipts remain source-checked, not compiled/device-tested. Details: report 33.

## Security recovery and remaining gates (5 December 2026)

- **Fixed on staging:** three catalog moderation bypasses; anonymous access to
  internal inventory/coupon/referral/notification/webhook helpers; NULL-sensitive
  private-order/receipt/merchant transition guards; missing-AAL referral privilege
  evaluation; hidden-product availability/rating disclosures. Migrations
  `20261205173851` and `20261205181710`; regressions **2241/2241** and **228/228**.
  Full scope/evidence: `docs/gokeya/31-catalog-and-definer-security-20261205.md`.
- **Remaining security review:** all 53 original anonymous definers have an
  explicit disposition; 19 intended public APIs/helpers remain. The separately
  authenticated-only function surface still requires a full review, and RLS
  performance findings and disabled leaked-password protection are not resolved
  by these changes. These counts are not vulnerability counts or launch approval.
- **Fresh advisor coverage:** security/performance/health checks completed at
  18:46:02 UTC. Remaining findings: 19 anonymous and 77 authenticated executable
  definers, 57 init-plan, 37 permissive-policy, 71 unindexed-FK, 17 unused-index,
  one no-policy `reserved_usernames` table, and disabled leaked-password
  protection. Structural findings require context; no blanket grants or index
  removals were applied. Evidence and official remediation URLs are in report 31.
- **Harness teardown fixed and verified:** retry-only profile removal still
  failed once before passing on retry. Graceful CDP close and an isolated browser
  process group then passed twice without retries. All earlier `ENOTEMPTY`
  runner failures remain failures despite their 68/68 application checks.
- **Audit reset caution:** the legacy reset script includes broad audit-event
   deletions. This full-regression continuation used its synthetic-fixture reset
   with both audit-delete statements removed. The latest before/after resets also
   guard exact synthetic identity/ownership and rollback if any existing audit
   row or provider configuration changes. Post-run **53/53** existing audit rows
   remained byte-for-byte intact; no audit history was deleted by the resets.

## Historical audit limitations (4 December 2026)

- **Primary MCP mismatch resolved; identity must still be guarded.** After the
  workspace-only configuration and reconnect, primary `supabase.get_project_url()`
  returns `https://ychrpqszowkdaywtfmca.supabase.co`. Read-only schema/issues/logs
  now work. The account-level project list omits staging; never switch to its
  other projects as a workaround. `supabase-second` remains unverified for staging.
  Reverify the primary URL before privileged operations, particularly after restarts.
- **Portal audit is not green.** The latest extensive pre-integration report is
  **633/640**, with six geometry failures, an unexplained `/admin` readiness failure
  and 12 HTTP 400s. Staging logs identify SQLSTATE `42703` alias/filter defects;
  local fixes are implemented along with shell/KYC/payment-summary corrections.
  Current-source focused and final frozen-source browser confirmation are pending.
  The harness now checks module roots, missing controls and error panels, retains
  sanitized query/body and terminal diagnostics, and uses fail-closed interception.
- **Security-definer warnings require review.** Staging issues returned 56
  anon-executable `SECURITY DEFINER` warnings. Some functions intentionally serve
  public reads or contain role/MFA/ownership checks; the warning count is not a
  count of confirmed exploitable authorization gaps. No grants or schema were changed.
- The CLI fallback also fails (`supabase --version`: no matching `linux-arm64`
  binary package), and no direct-database connection/password is configured for
  the installed `psql`. No new database project or authentication system was
  created as a workaround.
- The safe direct REST regression `node tool/test_staging_lookup_limits.mjs`
  passed **5/5** on the selected staging project: counter/helper access refused,
  20 allowed / 5 blocked anonymous lookups in one window, and another synthetic
  reference still usable. This does not replace the full SQL security regression
  or verify the 240-per-client threshold.

## Open owner decisions

1. **Approve any production promotion separately.** Migrations `0042`–`0048` and the later
   payment migrations are already on the selected staging project, not production. Their manual
   rollback scripts are under `supabase/rollbacks/`. Migration `0046` repairs the public-catalogue
   visibility defect; payment promotion still requires the sandbox/legal/approval gates in
   `docs/gokeya/27-payment-system.md`. No production migration is authorized by this audit.
2. **Choose the post-login destination.** The audit restored `/account` — the Phase 1 report records
   the post-login information-architecture rearrangement as "not started, awaiting the owner's
   specification", so a change made without a decision was reverted. `?next=` and a stored checkout
   intent still take priority. If a shopper should land on Discover instead, it is a one-line change
   in `web/app.js` and one line in the Android router.
3. **Review and publish version control when approved.** Local initialization is complete; review uncommitted work and credential exclusions before any explicit commit/push or remote setup. Do not blanket-stage the working tree.
4. **Approve the legal copy** and the support identity before any public launch.
5. **Provide sandbox credentials** (Turnstile, Flutterwave, webhook hash) before sandbox checkout validation.
6. **Generate the Android platform runner and restore the owner's signing identity.** The repository
   holds the Flutter source but no `android/` folder, so `flutter build apk` cannot run until the
   platform project exists. Because the application id (`com.paxi.commerce`) and the signing key
   must not change, this has to be done by the owner (or on an owner-approved machine) — a
   generated runner would otherwise carry a different application id. The first `flutter pub get`
   on that machine will also write the missing `pubspec.lock`.

## Resolved in Phase 1 (2026-11-28)

- The three backend authorisation gaps recorded earlier (referral-code ownership, location audit writes, public order-lookup rate limiting) were **fixed on staging** by migration `0042_phase1_security_hardening.sql` and covered by `supabase/tests/0042_security_hardening_test.sql`. Production still needs an owner-approved deployment of the same migration.
- The web admin dashboard no longer renders for a non-staff or non-MFA session, and staff can complete MFA inside the portal.
- Customer and admin drawers now move focus correctly, close on Escape and on a backdrop click, and return focus to the trigger.

## Resolved in Phase 2 (2026-11-28)

- **Draft products were publicly visible.** `get_public_catalog()` did not require `approval_status = 'approved'`, so a product that had not passed review appeared in the public catalogue. Migration `0043_product_discovery_facets.sql` now enforces the filter on staging, covered by `supabase/tests/0043_product_discovery_test.sql` (13/13). Production still needs an owner-approved deployment of the same migration.
- **The "Shop by Market" category tiles never filtered anything.** The links carried the filter inside the URL fragment (`/#discover?category=…`), which the catalogue never read. They are now `/?category=…#discover` and the behaviour is covered by the carousel suites.
- **A stale render overwrote the page the merchant had just navigated to** in the merchant portal. It affected the Analytics view and, in fact, every async page renderer: a slow response that resolved after the merchant had moved on replaced the current page. Fixed in `merchant-dashboard/analytics.js` (load token + route guard) and centrally in `merchant-dashboard/app.js` with a route epoch that invalidates an in-flight render when the route changes.

## Resolved in Phase 3–4 and the human-centred audit (2026-11-29)

All of the following were found by this audit and fixed on staging; each was re-verified in a real
browser. The full severity table is in `docs/gokeya/26-phase3-phase4-human-audit.md` §3.

- **Opening an administration address signed the customer out.** Only a staff session is cleared now, so a customer keeps their session and multi-factor enrolment can still be completed.
- **The staff control centre inherited the customer chrome** — site header, mobile bottom navigation and the large public legal footer. It now runs in a dedicated portal shell (`body.portal-mode`) with a "Back to the marketplace" link.
- **The customer footer advertised the merchant and staff sign-in pages.** Both links were removed from the customer experience, and the suites now assert that they stay removed while the two portal addresses still resolve when opened directly.
- **The admin dashboard read columns that no longer exist** (`refunds.created_at`, `kyc_cases.status`, `merchants.lat/lng`, `orders.delivery_lat`, `delivery_assignments.created_at`). The frontend was corrected; the backend was not changed to suit the frontend.
- **A staff member without MFA was told they were "not authorized"**, so the MFA-specific message was unreachable. The refusal now reads the caller's own `staff_roles` row (self-scoped RLS).
- **A stale customer-dashboard render could overwrite the page the shopper had just navigated to.** A monotonic render token was added so only the newest request paints. The missing `LOADERS.legal` entry was also added.
- **The store name and sale price were set in 9.5 px type on phones** — below a readable size. Every card label is now at least 11 px, and the responsive suite fails if it drops below that.
- **The customer settings were decorative.** Delivery addresses (add, edit, default, delete, offered at checkout), profile name and username, notification preferences, privacy choice and the legal documents now work and persist — 20/20 checks write a value, read it back after a reload and restore it.
- **The account could not change its email address or password.** Both work now; the e-mail change uses the authentication service and mirrors into the profile only on confirmation (migration `0045`, staging only).
- **The post-login destination had been changed without a decision.** It was restored to `/account`, the last recorded green state, because the information-architecture change was explicitly deferred to the owner.
- **The customer dashboard section count moved from 10 to 11** with the new **Legal & privacy** section; the access-control suite and the status documents now assert 11.
- **Android: the role guard was missing**, so `/admin` and `/merchant/*` were reachable; the router now resolves the backend roles first. **Android: raw database errors reached the shopper** across 13 screens and were replaced with readable sentences. **Android: the category → store path used the merchant id where the route needs the store slug**, and the wishlist path read a table a customer may not read — both now resolve through the public catalogue RPC. **Android: checkout sent no customer id, no promo code and no saved address**, and did not pre-check stock — all four are fixed.
- **The account-settings audit captured the "original" full name after it had changed it**, so an interrupted run left the staging fixture drifting. The capture now happens before the change, and the fixture reset script restores the customer profile baseline and keeps exactly one delivery address.
- **Two voucher cases could silently become skips.** The staging fixtures they need are now created by the idempotent `supabase/tests/seed_voucher_fixtures.sql`.

## Resolved in Phase 5 — one address per screen, and account closure (2026-11-30)

All of the following were found by this phase and fixed on staging; each was re-verified in a real
browser. The full severity table is in `docs/gokeya/26-phase3-phase4-human-audit.md` §8.5.

- **The public catalogue was invisible to every shopper.** Four product policies subqueried
  `merchants`, whose row-level security a shopper cannot satisfy, so the `EXISTS` test was always
  false. The same mistake made the order-timeline policy unreachable for the customer it was written
  for. Migration `0046_public_read_visibility.sql` decides visibility with `SECURITY DEFINER`
  helpers instead (17/17 SQL checks). **Critical.**
- **Every saved item was rendered as "No longer available"**, with no name, price or picture,
  because the browser assembled the list from tables a customer may not read. Migration
  `0047_customer_wishlist_read.sql` adds one scoped, read-only function (7/7 SQL checks).
- **The homepage carried a second full copy of the catalogue**, and the public and customer
  navigation pointed at two different addresses for the same destinations. There is now one address
  per screen: `/` (curated strip), `/discover` (the only filterable catalogue), `/categories` (live
  server counts), `/wishlist` (the saved items) and `/account` (the hub). Old query addresses
  redirect.
- **A duplicate `rpc()` helper in the account dashboard silently dropped the session token**, so the
  saved-items list, the delivery code and the account-closure call all failed for a signed-in
  customer. One helper now attaches the token by default.
- **The staff-only addresses rendered inside the shopping shell**, so a staff member saw the customer
  header, tab bar and public footer around a staff tool, and the product-approval workspace decided
  its role with a second network probe. Both now use the staff shell and the role that the backend
  guard has already established.
- **A network failure showed the raw browser wording "Failed to fetch"** on the sign-in screen. It
  now reads "We could not reach GOKEYA. Check your connection and try again."
- **There was no way to close an account on either the website or the APK.** Migration
  `0048_customer_account_closure.sql` adds a scoped, irreversible, two-step closure on both
  platforms (12/12 SQL checks). The account is disabled rather than deleted, so order, payment,
  audit and refund history survives.
- **Android: three "home" addresses, three order screens and two product managers** were collapsed
  into one address per screen, the old addresses now redirect, six duplicate implementations were
  deleted, and the Discover destination now uses the shared shell.
- **Android: every remote picture used a bare `Image.network`** and the application had no retry, no
  backoff and no friendly errors on a poor network. There is now one shared image widget (retry,
  display-sized decoding, branded placeholders) with a bounded cache, and a transient-only retry
  layer with exponential backoff and jitter.
- **The regression run collapsed for an environmental reason and was recorded as such.** The device
  ran out of disk (2.9 GB of npm cache freed) and its resolver failed with `EAI_AGAIN`, so the
  development server was killed mid-run and nine suites failed for that reason. Every one of those
  suites was re-run and passed; the runner now waits longer for the server and checks the staging
  host's resolution before each suite.

## Resolved in Phase 6 verification — payment regression harness (2026-12-02)

- **The voucher checkout test targeted a legacy endpoint and made a stale source assertion.** With
  providers disabled, that prevented the browser from selecting a payment method and the suite never
  reached its request assertions. The harness now mocks an approved sandbox catalogue entry,
  intercepts the current checkout request before it leaves the browser, and checks the shared
  checkout/database voucher-validation path. The test does not create orders or contact a provider.
  It passed 39/39 with no skips, and the complete 19-suite browser run passed. This was a test-only
  defect; no payment-provider configuration or production system was changed.

## Explicitly not claimed

No Google OAuth end-to-end test, no real payment settlement test, no device/APK test, no full
assistive-technology accessibility or performance audit, and no trademark/domain clearance have
been performed. The scoped browser layout/focus audit and synthetic payment-balance simulation
are tracked separately in `docs/gokeya/28-human-staging-audit.md`; neither implies every control,
persisted write, provider workflow or accessibility requirement is verified.
