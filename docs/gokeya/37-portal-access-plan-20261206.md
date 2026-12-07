# 37 — Portal experience and login security — 6 December 2026

## Status

**LOCAL PORTAL/QR INTEGRATION VERIFIED; ACTUAL PASSKEY/NEW-DEVICE POLICY BLOCKED.**
Both requested specialist handoffs are complete. No hosted deployment or launch
acceptance is claimed. Report 36's final source archive rebuild remained paused
through this scope and now continues under the owner's storefront UI request,
`38-storefront-ui-20261207.md`. Existing production, live-payment and
native-shipment NO-GO remains unchanged.

## Requested behavior and conservative interpretation

- One domain and one existing Supabase identity system, with distinct customer,
  merchant, courier and admin path-based experiences. Preserve working old URLs.
- Courier workspace is for delivery work: no Discover, bag or irrelevant shopper
  navigation in its shell. Customer order tracking remains on the customer site.
- Remove merchant/courier/admin recruitment and portal links from normal customer
  navigation, footer, landing page and account menu. Owner-shared direct URLs remain
  usable; hiding URLs is not access control or a cryptographic invitation.
- Merchant/courier onboarding retains ownership/KYC/approval. No open admin signup
  or scan-to-staff-role mechanism. Admin keeps server role and AAL2/MFA checks.
- Real, locally generated and decodable QR codes for approved public join URLs;
  no credentials, sessions, OTPs, private data or role-granting capabilities.
  Camera scanning opens the correct join page; accessible share/copy fallbacks.
- Returning sign-in supports passkeys only where the actual backend/browser
  supports them. Fingerprint/face/PIN unlock stays on device; no raw biometrics.
- New-device login requires an email **code**, enforced by server-supported
  policy, not a browser-storage trusted-device marker. Do not claim enforcement
  before backend support/configuration and negative tests are verified.

## Parallel ownership

1. Portal/UI agent: shell separation, delivery UX, direct-link onboarding, QR
   sharing and local tests; approved purple/gold design system retained. Report:
   `docs/gokeya/37a-portal-experience-20261206.md` when complete.
2. Auth agent: current official passkey/device-policy research, reusable supported
   integration, safe capability gating and network-free tests. Report:
   `docs/gokeya/37b-passkeys-device-verification-20261206.md` when complete.
3. Coordinator: integration, canonical documentation, serialized browser QA and
   source package. Browser execution waits until source ownership has settled.

No agent is authorized to deploy, change hosted Auth settings, install secrets,
run migrations, send real email, activate providers, change DNS/production data,
or create a second identity/database/payment system.

## Acceptance before completion

| Area | Required proof |
|---|---|
| Customer navigation | No business/admin recruitment on customer desktop/mobile surfaces; products, bag, account and order tracking preserved. |
| Delivery | Direct compatible entry, delivery-only shell, correct login return path and existing application/dashboard actions. |
| Merchant/admin | Same-domain routing with existing authorization; hosting/proxy limits disclosed; no open staff registration. |
| QR | Independent decode equals exact expected HTTPS public URL; no token/PII; correct join route, failure handling and mobile/keyboard access. |
| Passkeys | Official endpoint support, challenge/origin/RP binding, positive/negative source tests and honest backend/device capability limits. |
| New device | Server-enforced email-code requirement, including bypass attempts against browser/device markers; no frontend-only security claim. |
| Regression | Existing Auth refresh/expiry/sign-out, delivery, commission and payment contracts; explicit focused-browser/provider/device boundaries. |
| Release | Read back changed sources, inspect affected UI, retain failures, rebuild after integration and independently verify archive. |

## Evidence boundary

New evidence root: `/tmp/opencode/gokeya-portal-separation-20261206/`.
`coordinator/source-observation.json` records read-only hashes at **17:07:48 UTC**,
after dispatch. Overlapping scripts still matched report 36 then; this is not
a guarantee that concurrent worker sources stay frozen. No passkey enrollment,
email delivery, trusted-device enforcement, QR scan or deployment result is
asserted by this plan.

## Completed Auth-worker handoff — actual features still blocked

Report `37b-passkeys-device-verification-20261206.md` is complete for research,
read-only capability reporting, unavailable-feature guards, a portal-login notice
and offline regression coverage. **It does not implement or enable passkey login,
fingerprint enrollment or mandatory new-device email verification.** Staging's
public Auth settings observation at **17:16:11 UTC** reported passkeys disabled.
Server-enforced new-device policy, stable RP/origin configuration and email-code
delivery have not been configured or verified.

Coordinator reviewed the source and reran its three network-free contract groups
at **20:06:57–20:06:58 UTC**: capability/notice **22/22**, portal contracts **6/6**,
existing Auth resilience **24/24**; **52/52 PASS**, zero skips and all six frozen
source/test hashes unchanged. Evidence: `coordinator/auth-review/report.json` and
`contracts.tap`. These tests validate honest unavailable status and preserved
login behavior, not actual credential ceremonies or new-device enforcement.

## Completed portal handoff and coordinator verification — 7 December 2026

Report `37a-portal-experience-20261206.md` was integrated with the existing Auth,
delivery and staff guards. Customer surfaces hide merchant/courier/admin
recruitment; direct joining pages and guarded staff QR sharing remain available.
Courier Deliveries/Profile navigation no longer rebuilds the controller or
collapses the approved profile. The mounted merchant application reuses the real
merchant code and is **development-only**, without shared-session handoff.

Coordinator independently decoded customer, merchant and courier matrices/SVGs
to their exact expected URLs. The isolated, integrity-pinned `jsqr@1.4.0` decoder
under `coordinator/qr-decoder/` is a test tool, not a product dependency. The
browser also decoded rendered local SVGs and saved HTTPS fixtures; those HTTPS
URLs do not prove the preview's joining routes are deployed.

Latest completed portal browser run: **145/145 PASS, zero skips**, completed
**7 December 2026 at 01:25:51.971 UTC**. All non-local requests were intercepted;
no real Auth/email/enrollment/KYC/GPS/provider/database operation occurred.
Evidence: `coordinator/browser-current/portal-join-attempt1/summary.json` and
adjacent logs/screenshots under `/tmp/opencode/gokeya-portal-separation-20261206/`.
Customer-home mobile was explicitly **outside** this suite's 44px target scope;
this is not storefront-wide accessibility acceptance.

The initial consolidated local run was **15/18 command groups**, with JS syntax
**109/109**, Python AST **11/11**, and **157** hashes unchanged. Retained failures
were repaired in extracted-login imports (actual portal helper injection),
selector-aware delivery click doubles and plain visible wording. Individual
reruns: Auth resilience **24/24**, delivery role **30/30**, plain language **13/13**,
all pass with zero skips in `coordinator/local-repaired/`. These separate reruns
do not turn the original batch into an 18/18 pass; a fresh integrated batch is
tracked by report 38.

### Remaining boundaries

- Passkeys/fingerprint login and mandatory new-device email codes are **not
  implemented or enforced**. The interface truthfully reports that limitation.
- Same-domain hosted merchant routing/session handoff is not configured;
  merchant joining does not submit an online application or create a store.
- Physical camera scans, native Share UI and real-device GPS are unverified;
  the existing hosted `geolocation=()` policy needs review before GPS acceptance.
- No whole-app rerun, hosted acceptance or rebuilt release archive occurred in
  this portal scope. Old archives are not the repaired source snapshot.
