# 39 — Medusa-informed hardening and native passkey preparation — 7 December 2026

## Acceptance status

**LOCAL IMPLEMENTATION VERIFIED; HOSTED PASSKEYS BLOCKED.**
The owner selected `medusajs/medusa` and the existing HTTPS Pages preview. Those
decisions are retained. This continuation does not replace Supabase, create a
second identity/session/payment system, enable production, or claim normal live
passkey sign-in before actual provider verification and required device-policy
acceptance.

Evidence root: `/tmp/opencode/gokeya-passkey-integration-20261207/`.

## Configuration/access boundary

The only currently declared project connector, `supabase-second`, returned
`https://adgfjjrcsutmezzlovad.supabase.co`, **not** GOKEYA's existing staging
`https://ychrpqszowkdaywtfmca.supabase.co`. No SQL, advisors, logs, migrations,
configuration or other project operations were sent to that mismatched project.
Its global documentation search was used, which is not a staging operation.
No tool for the correct primary project is declared in this client session.
No `SUPABASE_ACCESS_TOKEN` or `CLOUDFLARE_API_TOKEN` is present in the shell
environment. No connector, global configuration or account project list was
changed to make the wrong project look usable.

The existing public Auth GET at **06:39:25.590 UTC** observed GoTrue `v2.199.0`
and `passkeys_enabled: false`; email enabled, Google disabled,
`mailer_autoconfirm: false`. This is not RP/origin, SMTP or device-policy proof.
The public key was not logged. No real Auth grant, email or enrollment was made.

### Exact selected preview settings — prepared, NOT applied

| Auth setting | Intended value after access/policy approval |
|---|---|
| Project | `ychrpqszowkdaywtfmca` only |
| `passkey_enabled` | `true` only at the approved rollout stage |
| `webauthn_rp_display_name` | `GOKEYA` |
| `webauthn_rp_id` | `997ee135.paxi-commerce-live-test.pages.dev` |
| `webauthn_rp_origins` | `https://997ee135.paxi-commerce-live-test.pages.dev` |

These are Auth Management API/dashboard keys, not public `/settings` keys
(`passkeys_enabled` is plural in the public response). Do not use `pages.dev`,
a wildcard, the Supabase hostname, a scheme/path in RP ID, another preview
hostname or localhost as this selected preview's RP. Changing the RP ID later
requires re-enrollment; preview credentials are not production-domain credentials.
Do not overwrite unrelated Site URL, redirects, email/CAPTCHA/MFA/provider settings.

To continue safely, reconnect the correct project and establish project-scoped
configuration access using the official permission guide: **Auth config
(Read and write)** and **Project settings (Read and write)** are both required
for `Update auth service config` (permission-table footnote 3). Do not paste a
management/service-role token into chat, source, browser code or documentation.
Read the existing settings first and preserve a private rollback snapshot. Only
apply the four listed settings after resolving the server-device-policy gate.
Read back the same fields and public settings afterwards; a settings flag alone
is not a successful credential ceremony.

## Existing new-device email-code requirement remains open

The owner has not withdrawn the earlier requirement. A synced credential does
not prove a previously used physical device. Neither provider enablement,
WebAuthn API availability, editable user metadata nor a local browser flag
establishes server-enforced device trust. Ordinary email OTP sign-in is not
automatically an additional new-device factor. A code form after login would
leave direct Auth/resource paths outside that UI gate.

No new enforcement gateway, custom token issuer, user table, device database or
Auth hook was introduced without architecture approval. Existing Auth/RLS and
merchant/admin TOTP/AAL2 remain authoritative. Before enabling another sign-in
method, approve and implement the device/session binding, server/resource-path
coverage, code delivery, expiry/replay/rate limits, refresh/recovery/revocation
and synced-passkey behavior. Real direct-endpoint negative tests are still
required. Report 37b's unresolved acceptance requirements remain applicable.

## Native passkey client implementation

`web/passkey-client.js` now implements the verified native REST/WebAuthn
contracts without installing another Auth SDK or owning browser storage:

- Registration options → `navigator.credentials.create()` → server verification.
- Discoverable sign-in options → `navigator.credentials.get()` → server
  verification → complete-session adoption through the existing Auth module.
- Authenticated list, Unicode-bounded rename and UUID-scoped credential removal.
- Base64url/binary conversion, RP/origin checks, challenge expiry, one operation
  at a time, abort/cancellation, bounded prompts and no automatic mutation replay.
- Context checks after each async stage prevent late results from being adopted
  after sign-out, another sign-in, changed configuration/session or cross-tab
  token change. Authenticated refresh/profile changes conservatively invalidate
  the pending passkey context rather than silently adopting a stale result.
- Safe user-facing errors; raw provider/internal details are not interpolated
  into the UI, including unknown provider errors with a `passkey_` code prefix.
  No fingerprint/face data or private key is collected by the app.
- An optional `captchaToken` is forwarded as
  `gotrue_meta_security.captcha_token` only to public authentication options,
  matching the reviewed official client. It is not cached, persisted, sent to
  registration/verification/metadata, or treated as device-policy enforcement.

`web/auth.js` exports `registerPasskey`, `signInWithPasskey`, `listPasskeys`,
`renamePasskey` and `deletePasskey`, using the existing `request`,
`requireCompleteSession` and `saveSession` path and unchanged `paxi-auth-session`
key. These methods **remain behind the existing unavailable rollout guard**.
No caller option or hosted flag unlocks them. No working button/switch was
advertised. The native module/guard is not itself server authorization.

The selected preview URL/project pair is checked again by the integration.
Password fallback/recovery, OAuth behavior, portal authorization/MFA, existing
revisions of payment handlers and the native application identity are preserved.
This is implemented but not hosted-accepted Auth code, not a claim that users
can currently enroll or sign in with passkeys.

## Compatible Medusa use and licensing

Inspected Medusa `develop` commit
`f3d5606e1913720219ac1c0d8cbf151763ffe78b`, committed **6 December 2026
17:18:25 UTC**, retrieved **7 December 2026 06:46:51 UTC**. The complete
recursive tree reported **25,602 files**, `truncated: false`; no path contained
`passkey` or `webauthn`. This bounded finding is not proof that no authentication
extension could exist elsewhere. Medusa is not substituted for the existing
provider's passkey implementation.

Reviewed `validate-line-item-prices.ts` and `validate-cart-items.ts`, plus the
repository licence at that pinned commit. Medusa's missing-price validation is
a compatible commerce principle. `web/cart-validation.js` is **independently
authored**, not copied Medusa source: an absent, null, string, negative,
non-integer or unsafe-integer effective price fails closed instead of being
coerced into a fictitious ₦0 amount. Explicit integer zero and legitimate sale
prices are retained. The entire candidate bag is validated before its stored
contents are modified; an error leaves the bag recoverable and checkout blocked.
The add-to-bag handler also refuses a known sold-out/invalid-price product.

No Medusa dependency/backend, source files, branding, migrations, payment logic,
orders, offers, loyalty balances or demo commerce data were imported. Its
reviewed root licence is retained in external research evidence; no Medusa code
is redistributed in the product. Existing server-side pricing/stock validation
remains necessary and unchanged. The **₦10,000 shopper / ₦500 merchant fee /
₦9,500 merchant product proceeds** rule is unchanged.

## Verification evidence

- `local-tests1/summary.json`: **101/101 local unit/contracts passed** at
  **06:53:09.102 UTC**, including existing Auth resilience and portal contracts;
  **7/7** scoped JS syntax commands passed. Browser/API/storage doubles only.
- New `tool/test_passkey_browser.mjs` is explicitly synthetic/local-only: it
  intercepts the preview document/module, runs actual Chromium WebAuthn with an
  ephemeral virtual authenticator, and checks signatures locally. It does not
  contact the hosted preview/Auth or enroll a real user's passkey. The ephemeral
  virtual key is handled in memory, never saved/logged. It is not physical-device
  or hosted-server acceptance.
- The existing storefront suite now exercises a malformed catalogue-price
  response, exact saved-bag preservation, blocked checkout and recovery.
- `browser1/`: initial serialized **5/5 suites passed** before optional CAPTCHA
  and provider-error filtering were added: virtual passkeys **16/16**, storefront
  **111/111**, Auth transport **25/25**, portal **139/139**, commission **40/40**.
  Portal independent SVG decoding was skipped (`GOKEYA_QR_DECODER` unset); this
  run did not repeat report 38's three optional local-decoder checks.
- `browser-final/`: the subsequent five-suite batch is retained as **4 PASS /
  1 FAIL**, not a whole passing batch. Storefront **111/111**, Auth **25/25**,
  portal **139/139** (same decoder skip) and commission **40/40** passed by
  **07:07:39.336 UTC**. Passkeys had **11 passing records / 13 total**, including
  the failed foreign-RP assertion plus the catch/completion-failure record.
- `browser-diagnostic/`: the strict foreign-RP expectation failed again under
  the original **1,000 ms** request deadline. Captured browser results establish
  **NotAllowedError after 1,010.1 ms** versus **SecurityError after 253.2 ms** for
  a separate **15,000 ms** request. No credential was returned in either case.
  The short deadline could expire before Chromium finished related-origin/RP
  validation; this is not server-side RP enforcement evidence or a reason to
  treat any timeout as a successful security rejection.
- Only the test deadline was increased to **15,000 ms**, preserving the strict
  **SecurityError** assertion and adding a diagnostic result file. No application
  security check was weakened. `browser-recovery/` then passed **16/16**, zero
  skips, at **07:10:51.254 UTC**. Its foreign-RP SecurityError took **1,294.4 ms**,
  independently demonstrating why the former one-second limit was too short.
  Recovery is a separate focused execution, not a retroactive 5/5 final batch.
- `local-final2/report.json`: post-diagnostic current-source batch passed
  **20/20 command groups**, **115/115 JavaScript syntax** and **11/11 Python AST**
  checks at **07:11:34.144 UTC**; **127** selected source hashes were unchanged.
  Focused actual-source contracts within that batch total **104/104**: passkey
  transport **35**, cart **16**, capability guard **23**, Auth resilience **24**,
  portal login **6**. No staging/network/provider calls were performed by it.
- `verification-readback.json` confirms the five separate successful browser
  results above and all 127 current-source hashes. All successful summaries have
  zero browser exceptions/safety errors. This is bounded local evidence, not
  hosted Auth, direct-endpoint/device-policy, physical device or deployment proof.

## Remaining live acceptance

Still required: correct-project Auth-management access; approved/implemented
server new-device policy; verified code delivery; deliberate hosted RP/origin
configuration and readback; real enrollment/sign-in/list/rename/revocation;
server-side expired/consumed/replayed/wrong-origin/wrong-RP/tampered assertions;
new/synced physical device behavior; existing TOTP/AAL2 and direct-resource
regressions; approved preview deployment and actual phone/security-key checks.
No production, live-payment or native-shipment GO is granted.

## Source-package handoff rule

This phase changes sources after report 38's ZIP. That previous artifact is not
current until a post-documentation rebuild and independent verification finish.
Preserve it before replacement. Record final artifact bytes, SHA-256, time,
credential gate, source manifests and verifier results **outside the archive's
source tree** under this phase's `package/` evidence directory. Only
`package/final-summary.json` with `okay: true` establishes this phase's final
artifact. Packaging is not deployment or Auth acceptance.

## Official source inventory

Retrieved **7 December 2026 UTC** unless stated otherwise; external
`research/sources-phase1.json` / `sources-phase2.json` / `sources-phase3.json`
retain exact URL, time,
status, bytes and SHA-256. Published article dates and commit dates are distinct
from retrieval times.

- Supabase changelog index: `https://supabase.com/changelog.md`.
  No framework/SDK migration was performed. The passkey guide remains explicitly
  experimental; no announcement date is inferred from a retrieval timestamp.
- `https://supabase.com/docs/guides/auth/passkeys.md` (experimental guide;
  current service contracts were separately checked in versioned source).
- `https://supabase.com/docs/guides/platform/personal-access-tokens.md`
  (project-scoped Auth-configuration permissions; footnote 3 confirms both
  Auth config and Project settings Read and write are required for updates).
- W3C WebAuthn Level 3 specification, retrieved for browser-RP validation context:
  `https://www.w3.org/TR/2026/REC-webauthn-3-20260825/`. The browser diagnostic,
  rather than a presumed exception name or a guessed timing explanation, is the
  evidence for this run's timeout behavior.
- Auth versioned source:
  `https://raw.githubusercontent.com/supabase/auth/v2.199.0/internal/api/passkey_registration.go`,
  same tag `passkey_authentication.go` and `passkey_manage.go`.
- Official SDK source, reviewed only:
  `https://raw.githubusercontent.com/supabase/supabase-js/4804bc062079f6e39e867beb63820ad8a6257bcf/packages/core/auth-js/src/GoTrueClient.ts`.
- Medusa pinned licence:
  `https://github.com/medusajs/medusa/blob/f3d5606e1913720219ac1c0d8cbf151763ffe78b/LICENSE`.
- Medusa price-validation source:
  `https://github.com/medusajs/medusa/blob/f3d5606e1913720219ac1c0d8cbf151763ffe78b/packages/core/core-flows/src/cart/steps/validate-line-item-prices.ts`;
  same revision/path `validate-cart-items.ts`.

The selected public search integration returned **HTTP 402** in this phase;
direct official-source retrieval and the global Supabase documentation search
succeeded. No unavailable search or upstream tests are represented as executed.
