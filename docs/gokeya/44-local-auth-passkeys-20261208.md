# Local authentication / passkeys — 8 December 2026

**Local-only repair; NOT deployed, NOT passkey activation or public-launch approval.**
Existing password/Google implementations, Supabase configuration, credentials,
Android identity, payments and unrelated work are preserved. No remote Auth,
database, Cloudflare or DNS operations were performed for this task.

## A. Exact warning and separate causes

The actual localhost login rendered:

> Passkey sign-in is not available yet
>
> Passkey setup for this site has not been verified. Use the existing sign-in options.

This is GOKEYA's static `web/auth-security.js` rollout notice. It is not an
observed Supabase `passkey_disabled` response or browser `SecurityError`.
The initial login does not probe Auth settings. `getAuthSecurityCapabilities()`
unconditionally marks enrollment and passkey sign-in unavailable because the
server-enforced new-device policy and owner rollout are unfinished. All five
exported passkey operations fail with `auth_security_unavailable` before any
network request or credential prompt. The separate new-device email-code
notice remains honest and unchanged; existing required authenticator MFA remains.
No user screenshot/literal error was supplied; this diagnosis identifies the
notice actually reproduced locally, not every possible external warning.

| Layer | Finding |
|---|---|
| GOKEYA web | Intentional fail-closed rollout guard; misleadingly generic local notice. Prepared transport previously pinned only to the old preview origin/RP. |
| Supabase Auth | Current hosted passkey toggle, RP and allowed origins **not inspected**. Local public config points at the existing staging project. Neither disabled-provider nor production-only configuration is inferred. |
| Browser | Actual Chromium supports WebAuthn on HTTP localhost with RP `localhost`; no production domain or HTTPS needed for that loopback test. |
| Dev server | Existing Node servers use ports 8788/8789; no port/framework change. After the harness restart both were down and were restored on `127.0.0.1` with the same scripts/configuration. |
| Flutter/Android | No native passkey calls/plugin or platform runner/signing evidence found. This cannot be the source of the reproduced web notice. |

## B. Inspected source and versions

- Web: `web/auth.js`, `web/auth-security.js`, `web/passkey-client.js`,
  `web/app.js`, `web/index.html`, `web/dev-server.mjs`,
  `web/functions/api/config.js`, both web package manifests and available lock.
- Local public configuration: `web/.dev.vars`, `merchant-dashboard/.dev.vars`
  inspected with values redacted except project URL; both target
  `https://ychrpqszowkdaywtfmca.supabase.co`. Keys were neither printed nor changed.
  No passkey environment settings existed. `.env.example` was inspected/updated.
- Tests: `tool/test_auth_security_capabilities.mjs`, `tool/test_passkey_client.mjs`,
  `tool/test_passkey_browser.mjs`, `tool/test_auth_resilience.mjs`.
  Real staging `tool/test_auth_flows.mjs` was inspected but **not run**.
- Flutter: `pubspec.yaml`, `lib/features/auth/data/auth_repository.dart`,
  `lib/core/config/env.dart`; passkey/WebAuthn searches across `lib/`.
  No `android/`, `ios/`, Gradle/AndroidManifest, keystore/certificate,
  `assetlinks.json` or `pubspec.lock` found in the inspected checkout.
- Web Auth uses custom REST, **not an installed supabase-js SDK**. Wrangler is
  declared `^4.168.0`, locked to `4.168.0` in `web/package-lock.json`; unchanged.
- Flutter declares Dart `>=3.5.0 <4.0.0`, Flutter `>=3.22.0`,
  `supabase_flutter ^2.8.3`, `google_sign_in ^6.2.1`. No SDK or resolved lock is
  available: constraints are **not installed versions**. The Supabase constraint
  may permit a newer 2.x, but does not establish passkey API availability.
- Native Google code uses `GoogleSignIn.instance`, `initialize`, `authenticate`
  and authorization-client APIs inconsistent with the declared Google 6.x API
  generation. Separate existing compatibility blocker; no native pass claimed
  and no opportunistic dependency upgrade/Auth rewrite made here.
- Owner instructions identify `com.paxi.commerce` as the application ID to
  preserve; source establishes the same **deep-link scheme**, not a verified
  Android `applicationId` build setting. Restore/verify owner's platform project
  and signing identity before configuring Android. No fingerprint invented.

Official docs checked **8 December 2026**:
[Supabase changelog](https://supabase.com/changelog.md),
[passkeys](https://supabase.com/docs/guides/auth/passkeys),
[redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls),
[Android passkeys](https://developer.android.com/identity/passkeys),
[creation](https://developer.android.com/identity/passkeys/create-passkeys),
[Digital Asset Links prerequisites](https://developer.android.com/identity/credential-manager/prerequisites),
[Google 6.2.1 package docs](https://pub.dev/packages/google_sign_in/versions/6.2.1).
Supabase docs currently call passkeys experimental; SDK entry points require
supabase-js >=2.105.0 (experimental opt-in) or supabase_flutter >=2.15.0
(supplied authenticator implementation/plugin). Neither dependency was added,
resolved or upgraded. The existing REST transport remains guarded.

## C. Exact changes

- `web/auth.js`: one explicit prepared-origin selector: `http://localhost:8788`
  and `http://localhost:8789` → RP `localhost`. Preserve preview origin/RP and
  backend pin; unknown origins have no site profile. Expose frozen descriptive
  site status and reuse it in guarded transport. **No enablement switch or
  rollout bypass**; server responses must still match the expected RP/origin.
- `web/auth-security.js`: localhost now says **“Passkeys are unavailable in local
  development”**, explains local registration is not enabled, and keeps
  email/password and Google sign-in available. No broken passkey control.
- `.env.example`: commented `FUTURE_*` origin/RP/Android/rollout planning
  placeholders; no runtime consumer and no domain/fingerprint selected.
- `tool/test_auth_security_capabilities.mjs`, `tool/test_passkey_client.mjs`:
  localhost/port/RP mismatch, disabled guard, notice and ordinary-login tests.
- `tool/test_passkey_browser.mjs`, new `tool/fixtures/local-auth-browser.mjs`:
  optional `--local-login` mode reads the **existing** localhost SPA; intercepts
  public config and Auth with synthetic data, blocks unrecognized traffic;
  browser DNS is restricted. Virtual authenticator and signature verification
  remain isolated from Supabase. Does not invoke the staging suite runner.
- Documentation: this report plus `docs/ARCHITECTURE.md`,
  `docs/CURRENT_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/KNOWN_ISSUES.md`.

## D. Executed local verification

Evidence directory: `/tmp/opencode/gokeya-local-auth-20261208/`.

| Check / command | Actual result |
|---|---|
| RED: `node --no-experimental-fetch --test tool/test_auth_security_capabilities.mjs` | Exit 1; **25 PASS / 3 FAIL** before runtime changes (`auth-red.log`). |
| GREEN: same + `tool/test_passkey_client.mjs` | Exit 0; **68/68**, zero failures (`unit-green.log`). |
| Regression: same + `tool/test_auth_resilience.mjs` | Exit 0; **92/92**, zero failures/skips (`regression.log`). |
| Mutation in isolated copied files: invert localhost origin condition | Expected exit 1; **21 PASS / 7 FAIL**. Copy restored → exit 0, **28/28**. Workspace source unchanged (`mutation*.log`). |
| `node tool/test_passkey_browser.mjs --local-login --baseline` | First attempt **22/24**, exit 1: fixture omitted favicon/profile RPC interception; requests were blocked. Corrected fixture, pre-fix app → **24/24**, exit 0. Both retained. |
| `node tool/test_passkey_browser.mjs --local-login` | Latest **25/25**, exit 0 at **04:43:54.996 UTC**, zero exceptions/unrecognized traffic (`passkey-browser-attemptreview/summary.json`). Earlier green/final runs also **25/25**. |
| `node tool/test_passkey_browser.mjs` | Intercepted preview-origin regression **16/16**, exit 0; not a hosted request (`passkey-browser-attemptpreview/summary.json`). Earlier commentary's 17/17 count was incorrect; saved report is authoritative. |
| Restart integrity | All five browser-recorded source hashes still match (`resumption-integrity.json`); completed tests not repeated after restart. |
| Final post-restart integrity / syntax / HTTP checks | **14/14**, including restored login HTTP 200 on both ports, served Auth bytes matching reviewed source and **6/6** `node --check` exits 0 (`final-local-integrity.json`). No browser/unit replay. |
| Whitespace | `git diff --check` exit 0, including final documentation changes. |

Commands used sanitized `env -i PATH="$PATH" HOME=/tmp/opencode`. Unit suites
use HTTP doubles and disabled global fetch; no real account/config read.
Browser commands additionally used `GOKEYA_HUMAN_TEST_LOCKED=1`,
`GOKEYA_TEST_LOG_DIR=<evidence directory>`, a unique `GOKEYA_TEST_ATTEMPT`, and
`flock -x /tmp/opencode/gokeya-human-test.lock`. No staging session refresh,
fixture reset, real email/Google/passkey requests or provider calls occurred.

Actual browser scenarios: localhost secure context, virtual registration/sign-in
with RP `localhost`, origin/challenge/RP hash/signature validation, tamper/foreign
RP/cancellation rejection; actual login page controls; failed settings read;
friendly invalid password; valid synthetic password and return route; Google
authorize URL/local callback; synthetic existing implicit OAuth callback.
`passkey-browser-attemptreview/local-login.png` inspected: notice, labeled
password fields and Google button visible without clipping at captured size.

**Not proven:** actual hosted registration/sign-in/deletion/recovery, real
password or Google acceptance, physical/synced authenticators, Flutter builds,
Android association/signing/device behavior, server device-policy enforcement.
Application passkey management stays unavailable. Transport metadata operations
have mock coverage only; localhost ceremony success is not Supabase enrollment.

## E. Future configuration — inactive, requires owner review

1. Continue at `http://localhost:8788/login`; separate merchant server remains
   `:8789`. Use **localhost**, not a LAN IP or the listening address `0.0.0.0`.
   Loopback HTTP WebAuthn works; HTTP LAN browsing is not equivalent to localhost.
2. For future real local enrollment, first verify the intended approved Supabase
   project's current passkey/RP/origin settings read-only. If its RP is reserved
   for production/existing credentials, **do not switch it to localhost**.
   Recommend a separately approved isolated development configuration/project
   (no automatic creation, no second product identity implementation). Local
   stack is currently blocked by missing Docker/usable Supabase CLI runtime.
3. Candidate **development-only server** settings, not applied here:
   `[auth.passkey] enabled = false` until explicit rollout approval;
   `[auth.webauthn] rp_display_name = "GOKEYA local development"`,
   `rp_id = "localhost"`, `rp_origins = ["http://localhost:8788"]`.
   Add exact `:8789` only if that separate client is actually integrated/tested;
   standalone merchant app currently has no passkey client/notice. These are
   Supabase server settings, **not automatically mapped environment variables**.
4. Real Google sign-in additionally needs the existing Supabase provider enabled,
   correct provider callback and exact permitted local application redirects
   (shopper `${origin}/account`; review other clients' actual paths). OAuth
   redirect allowlists and WebAuthn RP origins are separate configurations.
   Preserve the current implicit flow; PKCE callbacks without a verifier remain
   unsupported. No provider settings were verified/changed here.
5. Once the final domain is selected, separately approve HTTPS, stable bare RP
   ID (no scheme/port/path), exact HTTPS origins (ports matter), callback URLs
   and environment-separated credentials. No production domain is assumed in
   code/templates. Frontend placeholders neither activate Auth nor enable rollout.
6. Android: restore/verify the immutable application ID/platform runner and
   actual signing certificate first. Obtain the **app signing certificate**
   used by installed builds (Play App Signing certificate if applicable, not
   just the upload certificate). Keep debug/release associations separate.
   Owner's keytool/Play Console evidence must supply the real SHA-256 fingerprint.
   Supabase native origin is `android:apk-key-hash:<base64url(SHA256(cert DER))>`
   without padding; Digital Asset Links uses colon-separated SHA-256 hex.
7. At the chosen RP domain, eventually serve `/.well-known/assetlinks.json` over
   HTTPS with 200/application-json, correct `android_app` package and actual
   certificate fingerprint(s); credential relation
   `delegate_permission/common.get_login_creds` (App Links relation only if
   needed). Configure required manifest/plugin association and verify on devices.
   No fake association file or certificate was created now.
8. Review SDK/plugin versions/toolchain; implement native passkeys only under a
   separate approved scope. Test registration, sign-in, cancellation, expired or
   replayed challenges, wrong origins/certificates, deletion/revocation and
   lost-device recovery. Existing password/Google paths and required MFA remain.

## F. Risks, review and rollback

- **High, existing:** unfinished server new-device policy; passkeys do not prove
  a previously verified device, especially synced passkeys. All rollout guards
  remain closed. No local flag, metadata or provider toggle grants trust.
- **High, existing native blocker:** missing platform/signing/toolchain and
  Google 6.x/source API mismatch; no claim that native Google already compiles.
- **RP migration:** localhost and a future domain are different credential
  namespaces. Changing Supabase RP ID invalidates existing RP-bound credentials;
  users need approved re-enrollment/recovery. Do not silently repoint a shared
  project. Localhost ports share RP scope but still require exact allowed origins.
- **Configuration:** localhost vs 127.0.0.1 changes origins/storage and callback
  allowlists; use documented localhost consistently. Prepared origin selection
  does not configure hosted Auth or integrate the standalone merchant client.
- **SDK:** experimental APIs can change; no lock means no native resolved-version
  guarantee. No package changes, schema migration or session-key migration here.
- **Five-axis review:** correctness checked by RED/GREEN, negative and mutation
  tests; readability small local selector/static copy; architecture same Auth,
  transport and servers; security guards frozen/closed, static escaped-by-design
  copy, no secrets/new authority/network on notice; performance no new fetch,
  dependency, timer or unbounded runtime work. No new critical/required issue
  identified in this local diff. This is not a fresh hosted RLS/security audit.
- No merge/commit/deployment, fixture mutation, account creation, payment
  activation, DNS change or domain purchase. Prior unrelated failures remain.
- Rollback: reverse **only this task's reviewed hunks/files** (selector/site
  field, transport arguments, local notice, tests, commented placeholders and
  report additions). Do not reset/discard other uncommitted changes. No database
  rollback or production-setting restoration is needed because none changed.
- Stop for owner review. Real hosted/native integration, project/configuration
  changes, tool installation and any release require separate approval. The
  previous dated source ZIP is unchanged and does not include this repair.
