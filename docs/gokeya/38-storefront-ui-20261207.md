# 38 — Focused storefront UI upgrade — 7 December 2026

## Scope and design plan

Improve discovery, the existing native bag dialog and account settings without
changing frameworks, database/Auth/payment implementations or technical keys.

- Palette: royal `#32105F`, deep `#1D0A36`, gold `#D6AD55`, lavender `#F4EFFB`,
  white `#FFFFFF`, ink `#17131D`. Gold remains an accent, not body text on white.
- Type: retain Plus Jakarta Sans headings and Inter controls/body, with the
  existing fallbacks. Use tabular prices and legible mobile controls.
- Discovery: left-aligned search/results with the existing real-data facet rail;
  removable applied-filter chips immediately above results. On mobile, retain
  the explicit Filters control rather than inventing a second filter store.
- Bag: keep `#cart-dialog` and its handlers, presenting a right-side sheet with
  independently scrolling contents and a visible subtotal/checkout footer.
  Show actual merchant products, unit prices, quantities and line totals.
- Settings: retain the profile form and existing submission paths; progressively
  disclose email/password forms with native details/summary controls. Keep
  unsupported sign-in capabilities truthful and account closure separate.
- Interaction: 44px primary controls, visible focus, reduced-motion support,
  explicit retry/empty recovery and no invented offers or delivery promises.

Layout sketch:

```text
Discovery (desktop)                 Bag sheet
Title                              Your bag       Close
Filters | Search             Sort  Store / item count
        | Applied filters          Product / price
        | Result count             Quantity / line total
        | Product grid             [scrolling contents]
                                   Subtotal
Settings                           Delivery note
Profile | Sign-in disclosures      Continue to checkout
        | Preferences / Security
Account closure (separate)
```

Plan review: keep GOKEYA's existing identity instead of the suggested unrelated
cream/terracotta rebrand. No decorative counters, gamified shipping thresholds,
fake gift cards or new animation dependency. The distinctive existing product
photography/purple identity remains the focus; polish belongs in task completion.

## Implemented locally

- Discovery retains its existing URL-backed filters and catalogue RPC. Applied
  chips can remove individual filters, counts update immediately, empty results
  offer reset, initial/append errors offer retry, existing products survive append
  errors, and older search responses cannot replace newer results.
- The existing native bag dialog is a right-side sheet with actual item/store
  count, unit prices, line totals, scrolling contents and a visible checkout
  footer. Loading/error/empty states block checkout; quantity changes preserve
  focus and the 20-item-per-line cap. A captured-cart identity check prevents an
  old store response from replacing a switched bag. Static and SSR bag markup
  remain in parity; existing checkout/sign-in handling is retained.
- Account settings use native collapsed email/password disclosures and inline
  success/error feedback while keeping the existing submission handlers. Password
  mismatch focuses the invalid confirmation field before any Auth request.
- Scoped controls are at least 44px. Product cards use their own positioned
  wishlist controls, empty Offers fieldsets stay hidden, and mobile bag badges
  remain attached to the correct button. No new UI dependency was introduced.
- The signed-in customer header logo now links to **`/discover`**, with a matching
  accessible label, instead of the public marketing visual. Public visitor logos
  retain `/`. This is navigation only, not an authorization decision; separate
  merchant/courier/admin shell navigation was not rewritten.
- Merchant joining uses “Your store, in your hands.” No application submission,
  offer, shipping threshold, loyalty balance or payment feature was invented.

## Executed acceptance and retained failures

All times below are **7 December 2026, UTC**. Browser fixtures intercept every
non-local request and use synthetic products/accounts. They do not prove real
Auth/email delivery, RLS, payment/provider behavior, hosted routes or physical
device support. No real account/profile/DB mutation was made by these suites.

| Run | Executed result | Interpretation |
|---|---|---|
| Storefront attempt 1 | **56 PASS / 1 FAIL** | Retained incorrect assumption that `/account?section=settings` selects settings; test corrected to use the existing account menu. |
| Storefront attempt 2 | **80 PASS / 3 FAIL** | Retained native keyboard-disclosure/focus/password-success failures; CDP Enter now includes its carriage-return text and readiness checks. |
| Storefront attempt 3 | **82 PASS / 1 FAIL**, completed 01:49:35.456 UTC | Keyboard disclosure and mismatch/focus passed; synthetic account update failed to fetch. |
| Storefront attempt 4 | **106/106 PASS**, zero skips, completed 01:52:38.601 UTC | Fixture CORS now explicitly permits PUT/PATCH and the existing Auth headers. Password handler unchanged. Expanded logo navigation checks pass. |
| First local batch | **18/18 groups**, JS **110/110**, Python AST **11/11**, 142 source/test hashes unchanged, 01:46:48–01:47:37 | Earlier source boundary, before final keyboard/CORS/logo test changes. |
| Current-source local batch | **18/18 groups**, JS **110/110**, Python AST **11/11**, 142 source/test hashes unchanged, 01:53:25.853–01:53:52.059 | Includes the final logo implementation and storefront test fixture corrections. |
| Affected browser regression | **3/3 suites PASS**, one attempt each; portal **142/142**, commission **40/40**, Auth transport **25/25** | Completed respectively 01:53:53.019, 01:54:26.533 and 01:55:39.365 UTC; entirely synthetic/intercepted. |

Attempt 4 verified desktop/mobile logo clicks, accessible destination, browser
Back, reload persistence, retained account/bag and simulated cross-tab sign-out
restoring the public-home link. It also passed catalogue retry/stale-response,
native bag/Escape/quantity/guest-checkout, password mismatch/success/refusal,
confirmation-required email feedback and existing profile-save checks. Exactly
four expected synthetic account writes were intercepted (two password, one
email, one profile); JavaScript exceptions, unexpected writes and failed local
assets were all zero. Its 11 scoped source/test hashes stayed unchanged.

The fresh portal pass independently decoded the three browser-rendered local QR
SVGs and preserved separated shells/delivery/account navigation. It did not
repeat the three optional saved-HTTPS-SVG decodes from report 37's earlier
145-check pass (`GOKEYA_QR_ARTIFACT_DIR` was unset); those earlier results remain
separate. All three fresh regression suites report zero JavaScript exceptions
and zero safety errors. Commission checks retain **₦10,000 customer price / ₦500
merchant-paid fee / ₦9,500 product proceeds** with no automatic customer surcharge
or discount. Synthetic Auth-transport success is not a repair or verification of
actual staging transport or a new sign-in ceremony.

Evidence:

- `/tmp/opencode/gokeya-storefront-ui-20261207-attempt{1,2,3,4}/` retains every
  invocation; each has `storefront-ui-attempt1/summary.json` and runner logs.
  Earlier failure-state files remain where captured. Counts grew as assertions
  were added; the earlier failures were not relabelled as passes.
- `/tmp/opencode/gokeya-storefront-ui-20261207-local{1,2}/` contains command logs,
  reports and before/after source manifests. This 142-file scope differs from
  report 37's older 157-file batch and is not a whole-repository freeze.
- `/tmp/opencode/gokeya-storefront-ui-20261207-regression1/` retains the three
  first-attempt runner logs, portal `summary.json`, `commission-browser-report.json`
  and `auth-browser-report.json` in their respective suite directories.
- `tool/test_storefront_ui_browser.mjs` is registered in the browser runner as
  synthetic/no-staging/no-real-session. Browser runs use the shared exclusive lock.

## Visual review

Attempt 4 captured 14 screenshots. Manually reviewed discovery desktop (1366px),
narrow mobile (320px), expanded mobile filters (390px), short bag (667×375),
long-name bag (320px), settings desktop, settings narrow (320px) and expanded
mobile sign-in feedback. No horizontal clipping was observed in those views;
wishlist controls stay inside their own images, long bag names wrap, the short
bag's contents scroll above a visible checkout footer, and inline feedback/focus
remain readable. Automated scoped 44px and viewport/footer checks passed. These
are local synthetic/reduced-motion captures, not physical-device acceptance.

## Source-package handoff — 7 December 2026

After the runtime restarted, all **142 previously tested source/test hashes**
still matched the executed local2 manifest at **06:26:35 UTC**. The existing
browser/contract results above were retained, not rerun or represented as new
tests. Both stopped local preview servers were restarted; read-only HTTP checks
at **06:29:31 UTC** returned **200 for all eight checked routes**, including the
customer and standalone/mounted merchant shells. Served `app.js` and `styles.css`
matched current source bytes. This proves local serving only, not hosted routing,
authenticated browser behavior or merchant session handoff.

The source archive at **`/sdcard/Download/gokeya-commerce-complete.zip`** was
rebuilt after integration. Its initial build/verification completed
**06:29:10–06:29:31 UTC**: **672 source files + manifest**, **673 ZIP entries**,
approximately **27.7 MiB**. The credential gate passed and the independent
`tool/verify_release_package.py` passed **21/21 checks**, including **166 required
files** and byte comparison of all 672 archived sources. The verifier does not
import the packager. Seven additional external checks passed: complete independent
source selection, safe/unique entries, every source hash, **29 current portal/UI
files** (including the QR library licence), credential-gate status, frozen sources
during packaging and the verifier's complete pass count.

The previous ZIP was preserved before replacement in
`/tmp/opencode/gokeya-storefront-ui-20261207-package/previous-gokeya-commerce-complete.zip`.
The same evidence directory contains the reproducible external handoff script,
`initial-summary.json`, initial dry-run/build/verify logs, complete source manifests
and `local-preview-readback.json`.

**Final artifact rule:** incorporating these documentation updates requires one
more build and independent verification. The delivered archive's exact bytes,
SHA-256, timestamp and outcome are recorded outside the source tree in
`/tmp/opencode/gokeya-storefront-ui-20261207-package/final-summary.json`, alongside
`final-dry-run.log`, `final-build.log`, `final-verify.log` and final before/after
source manifests. Only a final summary with `okay: true` establishes the completed
post-documentation artifact. Do not substitute the initial build or embed the
archive's own hash in an archived document.

Local `.dev.vars`, dependency caches, build output, private keys and actual local
secrets are excluded/checked. Documented staging test defaults remain explicitly
disclosed in the manifest; this is not a production credential package or an APK.

## Remaining boundary

This is focused local integration/source-package acceptance, not a new whole-app
pass, deployment or hosted acceptance. Actual passkeys and server-enforced
new-device email codes remain unimplemented. Production, live payments and native
shipment remain **NO-GO**; report 36's unresolved payment, legal, security and
native-toolchain gates are unchanged.
