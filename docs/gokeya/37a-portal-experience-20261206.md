# 37a — Portal experience, delivery UX and public joining QR — 6 December 2026

## Status and scope

**Local implementation and network-free worker checks complete; coordinator
integration and acceptance remain pending. Nothing was deployed.** This report
does not close report 37's browser, independent QR decoding, hosted routing,
Auth, device or release gates. Existing production, live-payment and native
shipment NO-GO remains unchanged.

Worker evidence is exclusively in:

```text
/tmp/opencode/gokeya-portal-separation-20261206/ui-worker/
```

The directory was created with overwrite refusal. Generated evidence uses
exclusive writes; prior failed logs are retained. Source snapshot:
`source-hashes-final.json` / `source-hashes-final.sha256`, captured at
**20:08:33 UTC on 6 December 2026** (the JSON's `captured_at` is authoritative).
There are **20 worker-owned implementation/test/vendor files: 8 modified and
12 added**, plus this report. This is a source snapshot, not a Git commit or
a claim that concurrent coordinator changes cannot occur later.

## Delivered behavior

### Customer surfaces

- Removed seller hero recruitment and the business-recruitment banner from the
  static, client-rendered and server-rendered homepage. The secondary hero
  action now opens existing order tracking.
- Removed merchant/courier recruitment from the static customer footer and
  merchant recruitment from the shared SSR footer. Added ordinary customer
  sharing at `/share`; it exposes **customer joining only**, not a portal directory.
- Left shopping, Discover, categories, stores, products, bag, account, wishlist
  and customer order/delivery tracking routes in place. Existing customer menu
  and account structures were not replaced.
- Fixed the missing closing `>` on the existing store image in the three touched
  homepage templates; no unrelated customer-page redesign was performed.

### Delivery workspace and portal shells

- `/courier`, `/courier/dashboard`, `/delivery`, `/delivery/dashboard` and
  `/join/courier` render the same existing courier controller.
- The delivery shell has delivery/profile/support/sign-out navigation, not
  Discover, shopping search, bag, marketplace tabs or shopper footer chrome.
- Guest entry explains existing account reuse, private KYC, manual approval and
  optional foreground GPS. Existing sign-in and registration return paths remain
  `/login?next=%2Fcourier` and `/register?next=%2Fcourier`.
- Approved couriers see deliveries first, then availability and an expandable
  approved profile. Current assignments precede completed/cancelled work. The
  profile's expanded state survives controller refreshes.
- Existing profile/evidence submission, KYC, availability, milestone, consent,
  GPS-stop/revoke and sign-out APIs/actions remain in the controller. No role,
  verification or financial permission is granted by these presentation changes.
- Pre-paint `portal-shell-bootstrap.js` and runtime `portalSurfaceForLocation()`
  suppress customer chrome on direct portal entry and on shared Auth pages with
  safe same-origin portal `next` destinations. They perform presentation-only
  classification, not authentication or authorization.
- Scoped additions retain purple/gold, Plus Jakarta Sans/Inter, responsive
  single-column layouts, 44px controls, visible focus, the keyboard skip link
  and reduced-motion rules. These are source-level changes; mobile/keyboard
  rendering has not been accepted in a browser by this worker.

### Joining pages and sharing

| Entry | Purpose |
|---|---|
| `/join/customer` | Customer account entry and ordinary customer sharing. |
| `/share` | Customer joining QR/link only. |
| `/join/merchant` and legacy `/merchant` | Merchant sign-in/account entry and honest onboarding guidance. |
| `/join/courier` | Existing courier entry/application/workspace, with public courier-page sharing for guests. |
| `/admin/join-links` | Three public joining links behind existing `openStaffWorkspace()` backend staff/MFA guard. |

The merchant page explicitly states that account creation does not create a
store, and online merchant-application submission is not available here yet.
There is **no admin registration QR**, scan-to-role mechanism or new invitation
authorization system. Hiding portal links is not access control. Shared URLs
are public landing pages; existing ownership, approval, KYC, RPC/RLS and staff
MFA checks remain authoritative.

Sharing includes native Share, clipboard copy, explicit manual selection when
clipboard access is missing/denied, an ordinary open-link fallback, SVG save,
loading/error copy and live status text. A cancelled native Share is not silently
converted into a clipboard write. QR generation is local, with no QR service.

## QR implementation and independent-decoder handoff

`web/join-qr.js` permits only these fixed paths on the supplied current origin:

```text
/join/customer
/join/merchant
/join/courier
```

Runtime callers supply the current page's origin. Credentials, query strings,
fragments and non-origin base paths are rejected. HTTPS is required except for
HTTP loopback development. Arbitrary role names, including admin/staff, are
rejected. No session, OTP, token, PII or role capability is encoded.

The unmodified MIT `qrcode-generator` ES module is pinned to upstream tag
**js2.0.4**, with its original license and local provenance README. The encoder
is 51,907 bytes; no package/dependency installation was needed. Source:

```text
https://raw.githubusercontent.com/kazuhikoarase/qrcode-generator/js2.0.4/js/dist/qrcode.mjs
https://raw.githubusercontent.com/kazuhikoarase/qrcode-generator/js2.0.4/LICENSE
```

`createJoinQr()` uses actual encoded modules, M error correction, black on white
and a four-module quiet zone, without a covering logo. Encoder/library hashes
were checked against the retained downloaded bytes. Finder-pattern and matrix
checks are **not independent decoding**.

At **20:07:31 UTC**, the worker generated and read back these artifacts from the
actual exported `createJoinQr()` function:

```text
join-customer-qr.svg       join-customer-matrix.json
join-merchant-qr.svg       join-merchant-matrix.json
join-courier-qr.svg        join-courier-matrix.json
qr-artifact-manifest.json
```

Each matrix is 37 × 37 boolean modules, row-major, excluding the quiet zone;
`true` is black. Artifact hashes and exact expected URLs are in the manifest.
The HTTPS fixture URLs are:

```text
https://997ee135.paxi-commerce-live-test.pages.dev/join/customer
https://997ee135.paxi-commerce-live-test.pages.dev/join/merchant
https://997ee135.paxi-commerce-live-test.pages.dev/join/courier
```

These fixtures use the known preview origin; they do **not** prove that changed
routes are deployed or available there. The coordinator must independently
decode each code to its exact expected URL, then verify landing, camera scan,
save/share fallbacks and accessibility after integration. This worker obtained
no decoder, launched no browser and makes no independent-decode/physical-scan claim.

## Merchant routing: local delivery versus hosted limit

`merchant-dashboard/paths.js` adapts the existing merchant application's routes
and links for both its original standalone origin and `/merchant/workspace`.
`web/merchant-mount.mjs` serves the **actual existing merchant source files** in
local development, rather than cloning an app. It rewrites root asset links,
serves supported modules with module MIME types and rejects hidden/private,
traversal, unsupported and missing-module paths rather than masking them with
the merchant SPA HTML.

The website development configuration now defaults `merchantDashboardUrl` to
the same-origin `/merchant/workspace`; an explicit existing environment override
is still honored. Mounted config uses the same existing public backend settings.
The customer SPA deliberately performs full-document navigation into the mount,
so the merchant app owns its own lifecycle. Existing standalone merchant routes
and external storefront/product-review links remain distinct.

**No session handoff was added.** Existing `paxi-auth-session` and
`paxi-merchant-session` conventions remain separate and untouched by this worker.
Users can still need to sign in inside the existing merchant app. This is not a
new identity system and is not a claim of seamless shared-session sign-in.

**Hosted same-origin merchant routing is not implemented/configured/deployed by
this worker.** `web/functions/api/config.js`, hosted merchant URL settings and
proxy/DNS configuration were not edited. Owner-approved hosting integration is
required before claiming hosted one-domain completion.

## Executed checks and retained failures

Final commands ran between **20:01:52 and 20:02:00 UTC on 6 December 2026**.
All are local, network-free helper/source or actual-module renderer checks with
synthetic transport where applicable; none is a live backend/provider/browser test.

| Executed command | Result | Worker log |
|---|---|---|
| `node --test tool/test_portal_experience.mjs` | **35/35** | `portal-contracts-final.log` |
| `node --test tool/test_courier_helpers.mjs` | **20/20** | `courier-helper-final.log` |
| `node --test tool/test_portal_audit_helpers.mjs` | **21/21** | `portal-helper-final.log` |
| `node --test tool/test_merchant_commission.mjs` | **15/15** | `commission-final.log` |
| `node tool/test_merchant_finance.mjs` | PASS, assertion script | `merchant-finance-final.log` |
| `node tool/test_payment_views.mjs` | PASS, assertion script | `payment-view-final.log` |
| `node tool/test_font_loading.mjs` | **3/3** | `font-loading-final.log` |
| `node --check` on each changed/new JS/MJS file | **15/15** | `syntax-checks-final.json` |

Total: **94/94 Node tests plus two passing assertion scripts**; seven final
regression commands returned zero. `final-local-summary.json` records commands,
timestamps, exit codes and counts. `source-review-final.json` records **49
relative import references resolving to existing files**, not browser imports.

The commission regression includes the actual checkout/view contracts for a
₦10,000 product: no automatic customer discount/surcharge, ₦500 merchant-paid
commission and ₦9,500 product proceeds. Financial/commission/payment logic was
not changed. This is not a fresh deployed accounting or provider verification.

Retained history:

- `portal-contracts-attempt1.log`: initial 31-test suite passed 31/31.
- `portal-contracts-attempt2.log`: expanded suite **33/35**, two genuine reported
  cleanup-hook failures. Global DOM restoration ran before `controller.destroy()`,
  producing `removeEventListener` errors. This run remains recorded as failed.
- `portal-contracts-attempt3.log`: **35/35** after fixing the test harness cleanup
  order. The final run above additionally asserts preservation of the approved
  profile disclosure's open state across a real controller refresh.
- `local-regression-summary.json` still describes the earlier mixed/failed run;
  use `final-local-summary.json` for the final results, not to erase history.

## Coordinator integration hooks and outstanding acceptance

1. **Restart the website development server when authorized.** The worker did
   not restart services. The new development mount requires reloading
   `web/dev-server.mjs`; merely reading changed static files does not activate
   new server routing. Keep the existing merchant standalone app available.
2. **Admin navigation:** the utility works at direct `/admin/join-links` behind
   the existing staff/MFA guard. Add its stable admin-navigation entry in
   coordinator-owned `web/admin-dashboard.js`; this worker did not edit that file.
3. **Auth presentation:** use exported `portalSurfaceForLocation()` if contextual
   shared-Auth copy is wanted. Preserve safe `next` context through recovery and
   setup flows without treating it as authorization. The worker did not edit
   Auth logic. The coordinator's latest handoff says the Auth worker added only
   blocked/read-only capabilities and truthful portal notices; do not overwrite
   its `web/auth.js`, new `web/auth-security.js` or `web/portal-login.js` changes.
   Any customer/account notice integration remains the coordinator's decision;
   read report 37b for those exact boundaries. No passkey or new-device email-code
   security feature is claimed by this UI report.
4. **Hosted merchant routing:** complete only through an owner-approved hosting
   plan. Preserve real merchant sources, config/assets, deep links and existing
   backend authorization. Local mount tests are not hosted-proxy acceptance.
5. **Hosted courier GPS blocker:** existing `web/_headers` and shared SSR response
   policy specify `geolocation=()`. Physical hosted GPS can therefore be blocked
   before a consent flow succeeds. This worker did not loosen security headers;
   coordinator/security review is required. Do not infer GPS success from helper tests.
6. **Independent QR decoding and focused browser QA:** use the six artifacts
   above. Cover three exact payloads, direct legacy/new route entry, reload and
   back/forward, real merchant module/config loading, staff/nonstaff/AAL1/AAL2
   access, no customer recruitment on desktop/mobile, retained bag/tracking,
   approved and pending courier actions, narrow screens, focus/skip link,
   reduced motion, share denial/cancellation, manual copy and SVG save.
   No browser launch was made by this worker, including after the Auth handoff.
7. **Release:** generated `.wrangler` output was not rebuilt; canonical docs,
   acceptance plan and packaging scripts were not edited. Rebuild/integrate only
   after source ownership settles, then perform coordinator QA and independent
   archive verification. No packaging, deployment, DNS/Auth setting change,
   backend/provider mutation, real email, bulky install or further subagent was used.

## Changed-source SHA-256 snapshot

Hashes below cover worker implementation/test/vendor files only. They exclude
the separately owned Auth changes, coordinator files and this report to avoid
self-referential hashing. Recheck against `source-hashes-final.sha256` before
integration; later coordinator edits naturally require a fresh snapshot.

| File | SHA-256 |
|---|---|
| `web/app.js` | `39e854333077f9425941d8eb391fa663914e120b8a6178a3c9bcbf98ed643d97` |
| `web/index.html` | `eeb1b860bc0cc3b2a3036c597baeb26b59381e2f0095cb0192e8ce17d3ae32e0` |
| `web/courier-portal.js` | `d41f6501c264536426948c018787a63fad5071f47c9b4a2dcd1aada41f16f16c` |
| `web/courier.css` | `b8d047a74fe9db22d153b8bc8b4ca636eb86706fa947eeac11e82c89c520f5de` |
| `web/dev-server.mjs` | `14847ab8bd3d15365a5beb678fbcaf83b2bb4e54f4556141ad883647b86a9f93` |
| `web/functions/index.js` | `46b1e05ddbf896710ba1926e8058e41c4a99dfe6127a122885c0bc5667bab398` |
| `web/functions/_shared/ssr.js` | `b6cbc80b3acf402a93fcea26f16b233e3bd63bed26f1494f51c468adb2231b32` |
| `merchant-dashboard/app.js` | `7d42742df491cd42d59943efb20ed9f8682824be70a2071ea6daff7d3e91fb2b` |
| `web/portal-paths.js` | `4cb2dc1c1ee1bad3a665cb9ec3dfd2084e1d3b94474d291e3f288cfd9d0dfa49` |
| `web/portal-shell-bootstrap.js` | `1e900c5d8e5c3f945e3483bdae350554ea08b2dfb697fc6166a2f0aabf6acd05` |
| `web/join-qr.js` | `af2fda9591c0d879c1eeb66035e6bdfa95cba6509dc95ab5133d918c5bd11854` |
| `web/portal-share.js` | `ce1dad6b6807f8e6b7e33aad9d5928736be14678a334a041ce5955f20dfe21ee` |
| `web/portal-pages.js` | `6b66ec489f11b1f08b05835e08f3ef78b708647e895891796fd2a75b8cdfb180` |
| `web/portal-experience.css` | `8633f03d07c81a16940d30fed7597a8693a13bc7fd31dc92633024cf6a4e51f7` |
| `web/merchant-mount.mjs` | `38af81bd5132963dba0adf418c8aae16e6cf797ed847cfef59c97f79b0f32dab` |
| `merchant-dashboard/paths.js` | `e3b1a823ec4cb496ef233ac5e0515db8cd800f873ab860e25ad9f8b615ac1d85` |
| `web/vendor/qrcode-generator-2.0.4.mjs` | `ea91d7118a5395289170da848b7c6758b996163bfbccf312591ab65a4911b7c0` |
| `web/vendor/qrcode-generator-LICENSE.txt` | `3a850fa5f08101db6f40676c2786e10bd2cd5fff7b12ffdf1e0c434d4e49d90c` |
| `web/vendor/README.md` | `a030bcf89f18a8529c1a25bbff00c46c564f3b761d14e567c258bcf74f61be52` |
| `tool/test_portal_experience.mjs` | `6575ba785c70637697029a40aa0fed37898985f2623d4f0171c6906b1cf02b78` |

Baseline comparisons also confirm `web/styles.css`,
`web/functions/api/config.js` and `merchant-dashboard/index.html` still match
this worker's initial hashes. Auth/security files, Supabase resources and
coordinator canonical docs/plan were outside this worker's write scope.
