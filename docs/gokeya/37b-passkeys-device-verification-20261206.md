# 37b — Passkeys and new-device email-code verification — 6 December 2026

## Decision and acceptance status

**Research, read-only capability gating, reusable limitation notices and offline regression tests are complete for the Auth worker's scope. Actual passkey enrollment/sign-in and mandatory new-device EMAIL CODE verification are NOT enabled, implemented or accepted as complete. Nothing was deployed.**

The observed staging Auth service has passkeys disabled. No verified server-enforced new-device policy or cryptographic device-binding implementation exists in the reviewed application. A browser-only gate would misrepresent protection and leave direct Auth requests outside the gate. Accordingly, this change preserves existing sign-in/registration and keeps both requested new capabilities explicitly unavailable, even if a future public settings response says passkeys are enabled.

This report is a worker handoff under `37-portal-access-plan-20261206.md`, not approval of that plan's passkey/new-device acceptance criteria or a production release. Existing production/payment/native-release NO-GO boundaries are unchanged.

## Scope and verified staging observation

Evidence root: `/tmp/opencode/gokeya-portal-separation-20261206/auth-worker/`.

The primary MCP project URL was reverified before the earlier public Auth inspection. Recorded at **2026-12-06 17:16:11 UTC** in `public-auth-runtime.json`:

| Read-only observation | Result |
|---|---|
| Primary MCP/project URL | `https://ychrpqszowkdaywtfmca.supabase.co` |
| `GET /auth/v1/health` | HTTP 200; GoTrue `v2.199.0` |
| `GET /auth/v1/settings` | HTTP 200; `passkeys_enabled: false` |
| Email provider | Enabled; `mailer_autoconfirm: false` |
| Google provider | Disabled in this observation; existing application flow was not changed |
| Hosted mutations | Zero in this worker's inspection |

These are timestamped observations, not a promise about subsequent configuration. Public settings do not establish SMTP/template correctness, RP/origin configuration, possession of a credential, known-device status or email-code enforcement. No further MCP query was made during the final offline review; reverify the primary URL before any future query.

No hosted configuration, migration, secret, provider, live email, payment, DNS or production operation was performed. No browser, native authenticator, additional subagent, commit, push, deployment or release-package operation was used by this worker.

## Official API/source findings

### Passkeys exist in current official Supabase material, but are not enabled here

The official beta announcement is dated **28 May 2026** [S1]. The guide retrieved on 6 December requires `@supabase/supabase-js >= 2.105.0`, describes experimental opt-in, and requires a deliberate RP ID and allowed origins [S2].

There is a documentation/release discrepancy: the retrieved npm `latest` metadata reported `2.120.0` for both JS packages. The published `@supabase/auth-js@2.120.0` tarball's `ExperimentalFeatureFlags.passkey` documentation says the flag is deprecated/ignored because the SDK surface is enabled by default [S3]. **SDK availability is not hosted enablement.** No SDK dependency was installed or upgraded; GOKEYA's existing Auth module uses REST.

Published SDK source verifies these interfaces [S3]:

| Purpose | Official interface |
|---|---|
| Full browser registration | `supabase.auth.registerPasskey()` |
| Full browser sign-in | `supabase.auth.signInWithPasskey()` |
| Two-step registration | `auth.passkey.startRegistration()`; `verifyRegistration({ challengeId, credential })` |
| Two-step authentication | `auth.passkey.startAuthentication()`; `verifyAuthentication({ challengeId, credential })` |
| Credential management | `auth.passkey.list()`; `update({ passkeyId, friendlyName })`; `delete({ passkeyId })` |

These are **researched provider APIs, not application functions shipped by this change**. In particular, `web/auth.js` does not export `signInWithPasskey()` or a credential-enrollment function.

The Auth source tagged `v2.199.0`, matching the observed health version, defines these routes [S4]. Prefix each with the existing project's `/auth/v1`:

| Method/path | Source-level behavior |
|---|---|
| `POST /passkeys/registration/options` | Authenticated, non-anonymous registration options |
| `POST /passkeys/registration/verify` | Verify `{ challenge_id, credential }`; register credential |
| `POST /passkeys/authentication/options` | Discoverable-login options; configured rate/CAPTCHA checks |
| `POST /passkeys/authentication/verify` | Verify `{ challenge_id, credential }`; issue Auth session |
| `GET /passkeys` | List current user's credentials |
| `PATCH /passkeys/{passkey_id}` | Rename owned credential |
| `DELETE /passkeys/{passkey_id}` | Delete owned credential |

The router applies the server's passkey-enabled check. Registration/authentication handlers consume challenge records, reject expired/missing challenges, and pass credential responses to the WebAuthn verifier. The authentication handler checks account confirmation and bans [S5]. The WebAuthn configuration supplies server-side RP ID/origins; registration and deletion require AAL2 when the account has verified MFA [S6]. List/rename should not be described as having that same AAL2 requirement without checking their handlers.

The reviewed configuration requests WebAuthn user verification as **preferred**, not universally required [S6]. Do not promise a mandatory fingerprint, face prompt or a particular authenticator. A supported platform can use biometrics, a PIN or a security key; the application must not collect raw biometrics. A synced passkey is not proof that the physical device has previously signed in. Passkey sign-in is separate from MFA WebAuthn; the reviewed AMR model does not treat ordinary passkey login as the existing TOTP/AAL2 step [S7]. Retain merchant/admin authorization and required MFA.

Upstream registration/authentication test sources contain positive and negative cases, including disabled passkeys, expired/missing challenges, invalid assertions, unknown credentials and banned/unconfirmed users [S5]. They were **read, not executed**. Matching a version string to source is not a live ceremony test or proof that every hosted implementation detail is identical.

### Email OTP is login, not the requested native new-device factor

The official existing-user email OTP sequence is `signInWithOtp({ email, options: { shouldCreateUser: false } })`, then `verifyOtp({ email, token, type: 'email' })` [S8]. The corresponding REST flow uses `POST /otp` with `create_user: false`, then `POST /verify`. A successful verification creates a login session; it is not automatically an email MFA factor or a new-device policy.

For returning confirmed users, code delivery requires `{{ .Token }}` in the Magic link or OTP email template. The guide also identifies the confirmation template for new/unconfirmed users [S8, S9]. Neither template nor custom SMTP/delivery was verified or changed; no email was sent [S10].

Adding an OTP form after a password form would not make email verification mandatory at direct password, OTP, passkey or other applicable Auth endpoints. This is an architectural limitation of a frontend-only proposal, **not a claimed executed bypass exploit**. No standalone email-OTP login was added as a substitute.

The password-verification hook's documented schema supplies `user_id` and password `valid`; the access-token hook supplies user/claims/authentication-method context [S11, S12]. Neither establishes authenticated device possession merely because a browser sends a device label. The reviewed material did not establish a native, configured new-device email-code enforcement mechanism for this project. This is a project/review gap, not a claim that all possible Supabase-backed server designs are impossible.

## Local implementation

| File | Change |
|---|---|
| `web/auth.js` | Adds frozen rollout status, optional public-settings probe and an unavailable-capability guard. Configuration changes invalidate old probe results. |
| `web/auth-security.js` | New static limitation notice and optional mount/refresh/destroy lifecycle. |
| `web/portal-login.js` | Adds one notice import and prefixes the existing password form with that notice. |
| `tool/test_auth_security_capabilities.mjs` | New actual-source capability/notice tests using local HTTP, storage and DOM doubles. |
| `tool/test_portal_login_contract.mjs` | New actual-source portal contracts using local doubles. |
| This report | Findings, boundaries, exact integration calls and coordinator handoff. |

### Capability contract

- `getAuthSecurityCapabilities()` is synchronous and makes no request or storage mutation. The result and nested reason arrays are frozen. `passkeys.available`, `passkeys.enrollmentAvailable`, `newDeviceEmailCode.available` and `newDeviceEmailCode.enforced` remain `false`.
- `passkeys.browserSupported` only checks secure-context/WebAuthn API presence. It is not an authenticator availability, user-verification or known-device determination.
- `refreshAuthSecurityCapabilities()` optionally makes one concurrent-shared public `GET /auth/v1/settings`, using the configured anon key and **no user bearer token**. It uses the existing 20-second request deadline, has no automatic replay, and cannot clear/replace/refresh the login session. A later explicit refresh may make another GET.
- Missing/non-boolean provider flags remain unknown; failed reads remain unavailable. An old project's response cannot overwrite a newly configured project's status or single-flight state.
- `requireAuthSecurityCapability('passkeys')` and `requireAuthSecurityCapability('newDeviceEmailCode')` currently throw an error with `code: 'auth_security_unavailable'`, `capability` and frozen `reasonCodes`. Unknown capability names throw `TypeError`.
- Provider settings, local trust flags, unsigned tokens, editable metadata and caller-supplied rollout flags cannot enable either path. This guard is an integration safeguard, **not server authorization**.

### Notice and preservation boundaries

The notice says passkeys are unavailable and new-device email-code verification is not enforced. It exposes no enabled biometric switch, passkey button or code form. Text/classes are locally selected; no provider error, user metadata or caller HTML is interpolated. Default rendering makes no request.

The bounded diff shows no changes to existing session keys, expiry normalization, refresh/sign-out race protections, registration/password/OAuth behavior, TOTP exchanges, staff RPC checks, merchant ownership/status checks or RLS/database definitions. `tool/test_auth_resilience.mjs` is byte-identical to its baseline. No authorization decision was moved into the notice or capability status.

The worker did not edit `web/app.js`, `web/index.html`, `web/styles.css`, customer-dashboard integration, courier UI, `merchant-dashboard/`, canonical docs or package tooling. Other workers/coordinator may edit shared workspace files independently; this is an ownership statement, not a guarantee that all unrelated files still match the initial snapshot.

## Coordinator integration calls

Customer login and dashboard integration remains for the coordinator. Use the existing configured Auth instance; **do not introduce a second session store/Auth system**. The portal notice is already wired.

For an existing template, insert the notice outside its login form or in its security card:

```js
import { authSecurityNoticeHtml } from './auth-security.js';

const customerNotice = authSecurityNoticeHtml({ surface: 'customer' });
const dashboardNotice = authSecurityNoticeHtml({ surface: 'dashboard' });
// Include the chosen string in the existing template; do not replace its form.
```

For a dedicated **empty** notice holder, with an optional public read:

```js
import { mountAuthSecurityNotice } from './auth-security.js';

const securityNotice = mountAuthSecurityNotice(holder, {
  surface: 'dashboard', // 'customer' | 'dashboard' | 'portal'
  probe: true,         // omit for the default zero-request rendering
});
// Optional later explicit read: await securityNotice.refresh();
// On route cleanup:
securityNotice.destroy();
```

Do not mount over existing form/card contents. `destroy()` prevents a late probe from rewriting a departed route's holder; it does not change the session. A one-shot HTML notice does not automatically rerender after a later probe.

Status imports, if useful for an existing presentation layer:

```js
import {
  getAuthSecurityCapabilities,
  refreshAuthSecurityCapabilities,
  requireAuthSecurityCapability,
} from './auth.js';
```

There is deliberately no working enrollment/sign-in call to wire up yet. Do not use `hostedEnabled`, `browserSupported` or the existence of the guard as an authorization decision or advertise an active new-device check.

## Executed verification

Final local run began **2026-12-06 17:51:00 UTC**. Commands ran serially with Node `v22.23.5` as recorded in `test-summary-final.json`; all tests used local doubles/no live network.

| Command/check | Result | Evidence |
|---|---|---|
| `node --test tool/test_auth_security_capabilities.mjs` | **22/22 PASS** | `final-auth-security-capabilities.tap` |
| `node --test tool/test_portal_login_contract.mjs` | **6/6 PASS** | `final-portal-contract.tap` |
| `node --test tool/test_auth_resilience.mjs` | **24/24 PASS** | `final-auth-resilience.tap` |
| `node /tmp/opencode/gokeya-portal-separation-20261206/auth-worker/native-esm-import-smoke.mjs` | **PASS** | `native-esm-import-smoke.json` |
| `node --check` on all five changed/new JS/MJS files | **5/5 PASS** | `final-syntax-checks.json` |

**52/52 unit/contract tests passed**, plus the separate native-import smoke check. The smoke uses real, unmodified ES-module imports of Auth, notice and portal modules; mounts both portal forms with the real notice; verifies a shared Auth module; and records zero fetches, storage writes or credential calls. It is not a browser test.

Earlier baseline evidence remains: existing Auth resilience **24/24 PASS** and portal contracts against the saved pre-change portal **6/6 PASS**. Initial post-change logs are retained rather than overwritten. No skipped/todo cases are counted as passes.

Coverage includes disabled/enabled/unknown provider flags, unsupported WebAuthn API presence, transport/HTTP/deadline failures, concurrent probes, configuration races, immutable status, ignored local trust/metadata flags, honest HTML, zero-request default mounting and destroyed-route protection. Portal doubles exercise TOTP rejection/acceptance, AAL2 recheck, unauthorized-admin refusal and approved/pending/suspended merchant behavior. Existing Auth resilience covers expiry/refresh/session-failure regressions.

**Not executed / still blocked:** real passkey registration, authenticator cancellation or browser support, replay/wrong-origin/wrong-RP assertions against hosted Auth, native-device/synced-passkey checks, live OTP delivery/template/rate/reuse checks, cross-endpoint device-policy bypass tests, browser layout/accessibility/screenshots, full portal/customer regression and release-package verification. Upstream Go test sources were not run. No Flutter/APK/device result is claimed.

## Required owner-approved path before feature acceptance

1. Approve the exact meaning of a known device, including synced credentials, expiry/revocation, recovery and lost devices. Choose a stable HTTPS RP ID and explicit permitted origins; preview-domain capability is not a production origin decision.
2. Review and approve server-side enforcement using the **same Supabase identity**. It must bind verification to an authenticated, unforgeable device/session context, expire/revoke appropriately, rate-limit challenges and prevent replay. A frontend marker, IP/user-agent fingerprint, editable metadata or unsigned token is insufficient.
3. Prove the policy covers every applicable password/OTP/passkey/OAuth/recovery/refresh entry point and protected resource path, including direct API calls. A gateway or hook proposal is not acceptable until its bypass boundaries and compatibility are demonstrated. Do not mint sessions with a service-role key or replace existing RLS/AAL2.
4. With explicit owner authorization, verify email-code templates, delivery provider, expiries, abuse controls and support/recovery flows. Do not activate live delivery as part of this handoff.
5. Only after the policy is approved and verified, authorize hosted passkey configuration and implement actual ceremonies/session adoption without changing `paxi-*` keys or session-race guarantees. Pin and test any approved SDK version; resolve the guide/release discrepancy against that version.
6. Run staged positive/negative tests for replay, tampering, origin/RP mismatch, expired/consumed challenge, unknown/revoked credential, new physical device/synced credential, all direct-endpoint bypasses, email resend/expiry/reuse, sign-out/concurrency and existing merchant/admin TOTP/AAL2/RLS. Coordinator then performs serialized browser QA and package verification.

Until those steps have evidence, leave the capability values blocked and retain the limitation copy. This worker's offline tests do not satisfy server-enforced new-device acceptance.

## Exact source hashes and evidence handoff

SHA-256 of the final reviewed code:

| Repository path | SHA-256 |
|---|---|
| `web/auth.js` | `cf8d4a93467577e77148ed8212ca9aa37462b681ff49bb49a394d7bb24cb2d05` |
| `web/auth-security.js` | `9def1f645dfcaa2b4466f291e567234e379e5ab1eef7975db6440e828a2fd2ec` |
| `web/portal-login.js` | `6205fd8f9a21d4034aa09779341de25d1d784b4c416f526a6e99774b1da113ad` |
| `tool/test_auth_security_capabilities.mjs` | `2f425cd94f9d150ba7639ac187bc2619a0706d61eec2aa51393b0acb00ee725f` |
| `tool/test_portal_login_contract.mjs` | `f80e38ea5cb159221619170f40f7973d76bbfa413a04af4442f663ebcaa1b6d0` |
| `tool/test_auth_resilience.mjs` — unchanged | `de16a071f285a733272b21681666489154b94202238ea69a67eef9629e0e4cf7` |

The evidence directory contains `final-source-hashes.json` / `final-source-sha256.txt` (including this report), `scope-diff.patch`, final source snapshots, `test-summary-final.json`, original baselines, research bodies/metadata and `evidence-sha256.txt`. The evidence checksum file intentionally excludes itself. Do not use a later integrated workspace file as a substitute for these timestamped worker snapshots.

## Source URLs and retrieval dates

All retrievals below were on **6 December 2026 UTC**. `sources.json` retains exact timestamps, HTTP status, byte counts and SHA-256 of each successfully saved source; `released-sdk-source.json` separately records the published package archive and extracted-file hashes. The table is a finding index; the JSON manifests contain the full retrieval inventory.

| ID | Official source URL / pinned reference | Retrieval time UTC |
|---|---|---|
| S1 | `https://supabase.com/changelog.md`; `https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta` — announcement dated 2026-05-28 | 17:13:02; 17:13:05 |
| S2 | `https://supabase.com/docs/guides/auth/passkeys.md` | 17:13:04 |
| S3 | `https://registry.npmjs.org/@supabase%2Fsupabase-js/latest`; `https://registry.npmjs.org/@supabase%2Fauth-js/latest`; `https://registry.npmjs.org/@supabase/auth-js/-/auth-js-2.120.0.tgz` | 17:23:34; 17:23:35; 17:31:38 |
| S3 | `https://raw.githubusercontent.com/supabase/supabase-js/4804bc062079f6e39e867beb63820ad8a6257bcf/packages/core/auth-js/src/GoTrueClient.ts`; same revision `src/lib/types.ts` | 17:13:25; 17:13:28 |
| S4 | `https://raw.githubusercontent.com/supabase/auth/v2.199.0/internal/api/api.go`; same tag `settings.go` | 17:23:10; 17:23:32 |
| S5 | `https://raw.githubusercontent.com/supabase/auth/v2.199.0/internal/api/passkey_authentication.go`; same tag `passkey_registration.go`, `passkey_authentication_test.go`, `passkey_registration_test.go` | 17:23:12–17:23:31 |
| S6 | `https://raw.githubusercontent.com/supabase/auth/v2.199.0/internal/api/passkey_webauthn.go`; same tag `passkey_manage.go` | 17:23:29; 17:23:30 |
| S7 | `https://raw.githubusercontent.com/supabase/auth/0c8e2523a25d295cc56ad8dda3175bb0d131fcae/internal/models/amr.go`; same revision `sessions.go` | 17:24:36; 17:24:41 |
| S8 | `https://supabase.com/docs/guides/auth/auth-email-passwordless.md` | 17:13:07 |
| S9 | `https://supabase.com/docs/guides/auth/auth-email-templates.md` | 17:13:11 |
| S10 | `https://supabase.com/docs/guides/auth/auth-smtp.md` | 17:13:14 |
| S11 | `https://supabase.com/docs/guides/auth/auth-hooks/password-verification-hook.md` | 17:13:17 |
| S12 | `https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook.md`; `https://supabase.com/docs/guides/auth/auth-hooks.md` | 17:13:20; 17:13:16 |
| S13 | `https://supabase.com/docs/guides/auth/auth-mfa.md` | 17:13:24 |

Pinned JS revision `4804bc062079f6e39e867beb63820ad8a6257bcf` is recorded with commit time **2026-12-01 09:43:55 UTC**; Auth revision `0c8e2523a25d295cc56ad8dda3175bb0d131fcae` with **2026-12-04 09:39:53 UTC**. The separately retrieved Auth `v2.199.0` API/settings/token files match the corresponding downloaded revision files. Version/commit findings are as observed, not a claim about future latest releases.

Research limitations retained: the selected search integration returned HTTP 402; direct official-source retrieval succeeded. Initial guessed `GoTruePasskeyApi.ts` / `internal/api/passkey.go` paths returned 404; the latter failure is retained in `sources.json`. Actual SDK methods were located in `GoTrueClient.ts` and Auth handlers in split passkey files. Failed guesses are not evidence of absent support.
