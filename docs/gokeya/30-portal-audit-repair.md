# 30 — Portal audit harness repair

Date: **5 December 2026**. This is a focused merchant/staff audit repair with
**mixed-source browser diagnostics**, not a final regression result, a
whole-regression result or release approval.

## Scope and safety

Only these repository files are owned by this repair:

- `tool/test_human_portal_audit.mjs`
- `tool/portal-audit-safety.mjs`
- `tool/test_portal_audit_helpers.mjs`
- This new report, `docs/gokeya/30-portal-audit-repair.md`

Application source, merchant workspace source, schemas/migrations, credentials
and canonical status documents are not edited. During browser execution another
session was independently developing courier features and shared application
source; **the repository as a whole was not frozen**. No deployment, provider write, payment, payout, persisted
business-data change, MFA enrollment or privileged MCP operation is performed by
this repair. Real sign-in/MFA changes authentication session state.

The parent explicitly confirmed changes during this diagnostic run to
`web/app.js`, `web/admin-delivery.js`, `merchant-dashboard/app.js` and
`merchant-dashboard/styles.css`. Consequently all browser results from this run
are **mixed-source diagnostics**, regardless of the legacy `mode:"regression"`
field in raw per-attempt JSON. Raw evidence is preserved without relabelling or
rewriting it. No additional browser run is authorized here without parent
coordination of a source freeze.

The suite retains its fail-closed interceptor: an interception command failure
still terminates its own Chromium process. The staging Auth exceptions are
unchanged; after the runner completed, only the three reviewed read RPCs below
were added to the exact-name POST allowlist. URL validation is narrower:
malformed/non-HTTP URLs, credential-bearing URLs, nonstandard staging ports and
malformed factor IDs cannot qualify for allowed writes. Pure helper tests do not
establish that a browser run completed its terminal safety assertions.

### Narrow courier read allowance, added after browser execution

Only these exact additional RPC names are allowed as POSTs to the credential-free
HTTPS staging origin `ychrpqszowkdaywtfmca.supabase.co`, without a nonstandard port:

- `merchant_find_couriers`
- `get_delivery_tracking`
- `courier_get_workspace`

Read-only local inspection found `STABLE` implementations and their authorization
helpers in `supabase/migrations/20261205170133_courier_backend.sql` (directory
read at 226–245; workspace read at 357–378; helpers at 66–106), plus the later
tracking privacy override in
`supabase/migrations/20261205171254_courier_collection_privacy.sql:19–57`.
This is local-source review, **not** verification of deployed SQL or later
parent-owned lifecycle/read changes. No database/MCP query or live RPC was run
for this allowance, and no SQL was edited.

There is no `courier_*` wildcard. Courier mutations remain denied, including
`admin_review_courier`, `merchant_assign_courier`, `courier_set_tracking` and
`courier_record_location`, as do profile/document/KYC, availability, milestone,
delivery lifecycle and cleanup mutation RPCs. General-audit storage signing POSTs
remain denied, including batch download signing and upload signing. Existing
GET/HEAD/OPTIONS transport rules are unchanged; the new exception is only for the
three exact RPC POST paths, not other write methods, origins or similar names.
These final changes are covered by pure helper tests, **not a new browser run**.

## Retained 4 December evidence

Original directory: `/tmp/opencode/gokeya-current-focused-20261204/`. Original
attempt logs, per-attempt JSON and screenshots remain untouched.

| Portal attempt | Result | Evidence and interpretation |
|---|---|---|
| 1 | **646/666; FAIL** | `run-2026-12-04T22-10-15-286Z-27220/portal-audit.json`: 13 desktop primary-control assertions measured **zero** visible matching controls, four mobile referral readiness failures, mobile roles/product-navigation failures, then `/admin` readiness timeout. No recorded Data API HTTP errors, network failures, runtime exceptions or interception failures. Terminal safety checks were not reached. |
| 2 | **477/492; FAIL** | `run-2026-12-04T22-21-11-782Z-29584/portal-audit.json`: the same 13 empty desktop control sets, failed desktop Forward navigation, then `CDP timeout: Page.navigate`. Fourteen paused local module GET interceptions failed and terminated Chromium. This remains a failed safety/navigation attempt, not an application pass or a reason to bypass interception. |
| 3 | **11/13; FAIL** | `run-2026-12-04T22-25-45-868Z-31502/portal-audit.json`: merchant form sign-in did not complete. Both OPTIONS and POST to staging `/auth/v1/token?grant_type=password` failed with **`net::ERR_TIMED_OUT`**; no Auth or Data API responses were captured. This is actual Auth transport timeout evidence, not evidence of a bad password, bad selector or failed store ownership authorization. |

The companion shopper **282/282** result is inherited evidence, not a shopper
rerun performed by this repair.

### Exact selector defect

The original merchant selector was
`.page-header .btn,.date-filter>.btn,#menu-toggle`. It missed overview links,
store/settings form submits and order search. The desktop menu toggle is hidden;
Finance is intentionally read-only and has no page-level save control.

The original staff selector was
`.adm-nav-toggle,.adm-main>.adm-filters select,.adm-main .adm-btn`. The toggle is
hidden on desktop. Support, audit and roles are read-only. Feature modules use
their own `.aloc-*`, `.ark-*`, `.adel-*`, `.prom-*` and `.ref-*` controls, not
`.adm-btn`. Thus a newly nonempty-required assertion exposed a selector-contract
defect, not thirteen measured sub-44px buttons.

### Repaired control contracts

Every audited primary-control page now requires visible navigation: merchant
desktop `#desktop-nav a[data-path]` (at least 9), staff desktop
`.adm-nav [data-adm-nav]` (at least 14), or the relevant visible mobile toggle.
Additional required groups are page-specific:

| Page/section | Required page controls |
|---|---|
| Merchant overview | `.dashboard-sections .section-header a.btn` (two links) |
| Merchant store/settings | `#store-form button[type="submit"]` / `#settings-delivery-form button[type="submit"]` |
| Merchant products/orders | `#add-product-btn` / `#order-search` |
| Merchant coupons/referrals | `#add-coupon-btn` / `#add-campaign-btn` |
| Merchant analytics | `.date-filter > .btn` (at least two) |
| Staff overview/sales | `#adm-range` |
| Staff customers/merchants | `#adm-cust-q` / `#adm-mer-q` |
| Staff payments | `.adm-main .adm-btn` |
| Staff location | `.aloc-app [data-action="refresh"]` and two `.aloc-tabs [role="tab"]` controls |
| Staff risk/delivery | `.ark-app [data-action="refresh"]` / `.adel-app [data-action="refresh"]` |
| Staff promotions/referrals | Four module navigation controls plus module topbar refresh |
| Merchant Finance; staff support/audit/roles | Required visible workspace navigation; no invented page action |

The prior primary selectors remain in the measured union. **No 44px sizing,
overflow, scroll, dialog, keyboard, history, invalid-form or provider-disabled
assertion is removed.** Each required control group must meet its own minimum;
a present mobile toggle cannot mask a missing form submit/module control.
The pre-existing 43.5px fractional-pixel tolerance is unchanged. Evidence now
includes selectors, expected/observed counts and measured sizes even when no
control matches.

## Navigation and readiness repair

- Staff section selection now waits for its intended active navigation item,
  portal mode, loaded section content, and absence of loading/error markers.
  Promotions/referrals require their actual `#prom-content` / `#ref-content`, not
  just the outer shell and a fixed 350ms pause.
- Nested sections still require the requested `.is-active` item, more than ten
  characters of loaded content and no skeletons; error panels also fail. Failure
  evidence records root/content presence, active state, content length,
  skeleton/error counts, active navigation IDs and inert/portal state, not user
  text or input values.
- Direct staff addresses and Back/Forward use route-specific loaded-workspace
  contracts. `/admin/products/review` must show admin product filters;
  `/admin/reviews` must have a loaded review list. A URL plus an extant local
  session, a stale different workspace or a loading-only `.pr-app` no longer
  establishes successful history navigation.
- CDP diagnostics record command names, timeout/protocol-error kinds and codes,
  without logging commands' parameters or sign-in values.
- Node DNS defaults to IPv4-first; browser runs also set
  `NODE_OPTIONS=--dns-result-order=ipv4first`. Existing browser origins and auth
  behavior are preserved.

### Unresolved historical application symptoms

Historical 4 December attempt 1's final `/admin` document was complete but
contained the marketplace home headings, no staff roots, `portalMode:false`, `customerMode:true` and an
existing session. This is an observed wrong/not-yet-initialized workspace, not a
successful staff route. The original evidence lacks in-flight request/section
state sufficient to distinguish an application rendering race from stalled
bootstrap/profile/authorization work. It must not be called fixed by changing a
predicate or dismissed as environmental.

Likewise, all four mobile referral subsection waits failed even though outer
geometry/root checks passed. The original reports did not retain the individual
readiness conditions, so they do not prove whether the requested active item,
loaded content or skeleton condition was wrong. New structural diagnostics are
intended to make a reproduced failure actionable. Application files remain
unchanged here.

### Application defects reproduced by the corrected measurements

The completed mixed-source diagnostics reproduce genuine undersized controls;
these failures are retained, not changed to navigation-only checks. Dimensions
below are browser measurements from those attempts, not claims about subsequently
edited application source:

| Surface/control | Measured size | Source locator (read-only inspection) |
|---|---|---|
| Merchant `/orders`, `#order-search`, 1366px | **1257×42px** | `merchant-dashboard/styles.css:206`, **`.toolbar input[type="search"]`**. |
| Merchant `/orders`, `#order-search`, 390px | **358×42px** | Same control/style, not an empty selector. |
| Staff Location refresh, 1366px and 390px | **104×40px** at both widths | `.aloc-app [data-action="refresh"]`, rendered `.aloc-btn.aloc-btn--soft`; base rule **`.aloc-btn`** at `web/admin-location.css:195–199`. |
| Staff Risk refresh, 1366px and 390px | **102×40px** at both widths | `.ark-app [data-action="refresh"]`, rendered `.ark-btn.ark-btn--soft`; base rule **`.ark-btn`** at `web/admin-risk.css:154–159`. |
| Staff Delivery refresh, 1366px and 390px | **102×40px** at both widths | `.adel-app [data-action="refresh"]`, rendered `.adel-btn.adel-btn--soft`; base rule **`.adel-btn`** at `web/admin-delivery.css:155`. |
| Staff mobile promotions navigation, 390px | Four controls: **121×42**, **115×42**, **144×42**, **173×42px** | `.prom-nav-item`; base rule at `web/promotions.css:94–99`, mobile padding override at 285. |
| Staff mobile referrals navigation, 390px | Four controls: **140×42**, **131×42**, **184×42**, **188×42px** | `.ref-nav-item`; base rule at `web/referrals.css:92–97`, mobile padding override at 327. |

The first attempt recorded the five desktop/merchant sizing failures before its
fatal readiness stop. Attempts 2 and 3 each recorded ten sizing-check failures,
including the three mobile refresh controls and both four-control mobile module
navigation groups. A failed group is one failed assertion, not one per control.

Application/CSS remediation is outside this agent's file boundary. After the
completed run, the parent confirmed `min-height:44px` fixes to the four exact
merchant/Location/Risk/Delivery rules; read-only source inspection also now sees
those declarations. No browser verification of those fixes was performed here.
The mobile promotions/referrals measurements remain separate reproduced issues
for parent follow-up. The base refresh rules, not their color-only `--soft`
modifiers, were the identified sizing locations. No shared CSS was edited here.

## Executed local verification

- Initial `node --test tool/test_portal_audit_helpers.mjs`: **15/15 tests passed**.
  Included original write refusals/redaction checks plus URL denial, required
  route/section control contracts, missing/inactive/loading/error content,
  privacy-safe structural diagnostics, root-scope handling and route contracts.
- Final run after the exact courier read additions:
  `node --test tool/test_portal_audit_helpers.mjs`: **21/21 passed**, zero failed,
  cancelled, skipped or TODO tests. All original cases remain. Six additional
  tests cover allowed reads, exact names/paths, staging origin restrictions,
  other write-method denial, fourteen courier/delivery mutation RPC refusals,
  and general storage download/batch/upload signing POST refusal.
- `node --check` on all three owned `.mjs` files: **3/3 passed**, both before and
  after the final additions. Initial artifact:
  `/tmp/opencode/gokeya-portal-audit-repair-20261205/syntax-results.json`.
  Final executed results and individual output logs:
  `/tmp/opencode/gokeya-portal-audit-repair-20261205/final-local-verification/results.json`
  and `final-local-verification/helpers.log` under that same repair directory.
  Final local commands ran **17:29:29–17:29:31 UTC on 5 December 2026** and did
  not start a browser, contact staging, or exercise a courier mutation.
- Original owned source preserved in
  `/tmp/opencode/gokeya-portal-audit-repair-20261205/before/` with
  `source-before.json`. These are audit-only recovery artifacts, not a whole-repo
  freeze or rollback of another session's work.
- Final owned-file hashes, before/after diffs and read-back/evidence checks are
  retained in `final-local-verification/final-owned-file-review.json`,
  `final-local-verification/owned-diffs/` and
  `final-local-verification/final-integrity-validation.json` under the repair
  root. Earlier manifests, diffs and validation metadata are preserved separately.

The parent's separate **13/15** unit attempt and pending rerun are not this
helper-suite result; no parent test or synthetic-browser result is claimed here.

## Focused browser execution

The runner version used for this execution did **not** acquire the shared flock
itself, and reclaimed Chromium globally between attempts/suites. The focused
command therefore ran under an outer exclusive `flock --close -n -x` lock at
`/tmp/opencode/gokeya-human-test.lock`, only after no active Chromium was found.
No unrelated job was killed to obtain the lock.

Command:

```sh
flock --close -n -x /tmp/opencode/gokeya-human-test.lock \
  env NODE_OPTIONS=--dns-result-order=ipv4first \
  GOKEYA_TEST_LOG_DIR=/tmp/opencode/gokeya-portal-audit-repair-20261205/focused-portal \
  tool/run_test_suite.sh test_human_portal_audit
```

The runner **completed** on **5 December 2026, 16:59:45–17:17:40 UTC**, exit
**1**, after three retained failed attempts. The paths below are relative to
`/tmp/opencode/gokeya-portal-audit-repair-20261205/focused-portal/`:

| Attempt | Result | Raw report | Outcome |
|---|---|---|---|
| 1 | **464/470 passed; 6 failed** | `run-2026-12-05T16-59-58-622Z-30967/portal-audit.json` | Five sizing failures, then fatal `Page did not become ready: /admin`. Terminal safety assertions were not reached. |
| 2 | **703/714 passed; 11 failed** | `run-2026-12-05T17-03-32-319Z-1760/portal-audit.json` | Ten sizing failures plus desktop referrals section readiness failure; no fatal error. Twelve `net::ERR_CONNECTION_CLOSED` failures were recorded. Terminal safety assertions were reached and passed. |
| 3 | **704/714 passed; 10 failed** | `run-2026-12-05T17-11-52-798Z-9862/portal-audit.json` | Ten sizing failures only; no fatal, readiness, navigation, CDP, network, runtime or API HTTP error was recorded. Terminal safety assertions were reached and passed. |

Per-attempt logs and screenshots remain alongside the raw reports. All attempts
recorded zero blocked writes and zero interception safety failures; the first
attempt's early stop must not be converted into a terminal-safety pass. In the
completed attempts, disabled-provider assertions also passed. Zero API HTTP
errors does not negate attempt 2's recorded transport failures.

### Exact readiness findings, including `/admin`

- **Attempt 1, direct `/admin`:** the path matched and `readyState` was
  `complete`; `#app` existed, but required `.adm-main .adm-grid` was absent,
  content length was **0**, active sections were empty and `portalMode` was
  **false**. Loading/error marker counts were both zero, with no section error
  or inert main. No network, API HTTP, runtime or CDP failure was recorded to
  explain it. This is a reproduced incomplete/wrong staff workspace, **not** a
  successful route. Its root cause remains unproven.
- **Attempt 2, desktop referrals:** the path was `/admin/dashboard`, with
  `#ref-content` present but length **0**, active section IDs
  `["referrals","overview"]`, portal mode true and main not inert. No
  loading/error markers or section error were present. The twelve transport
  closures are a concurrent observation, not proven causation.
- **Attempt 3:** all **8 direct staff address×viewport checks** and **8 history
  checks** passed, including `/admin`; no readiness failures were retained.
  Because application source changed during the overall execution, this later
  successful observation does **not** prove either earlier readiness symptom
  fixed or the application stabilized.

### Coverage and evidence boundaries

Attempt 3 reached **22 merchant route×viewport navigations**, **30 staff
section×viewport navigations**, **2 staff product-navigation checks**, **16 nested
section checks**, **8 direct staff addresses**, **18 dialog openings / 36
dismissals**, **6 searches**, **4 unsaved-edit resets**, **8 history checks** and
**8 invalid-form checks**. These are the report's explicit coverage counters,
not every-button coverage, persisted-write coverage, or courier lifecycle and
mutation validation.

The before/after observed manifests confirm concurrent changes in the four
application files named in Scope; the audit-owned sources did not change during
the browser execution. Raw JSON's legacy `mode:"regression"` is intentionally
unchanged. Separate classification and independently recomputed totals/checksums
are in `mixed-source-diagnostic-validation.json`; execution timing/exit status is
in `execution-summary.json`; supporting logs and manifests are
`runner-summary.log`, `source-before.json` and `source-after.json`. All are under
the focused-portal artifact directory above. Historical failure checksum
validation remains in the repair root's `retained-attempt-validation.json`.

These browser attempts predate the final courier-read allowlist additions and do
not validate the parent's later lifecycle/read or runner source state. The
parent reports adding `test_courier_browser`, skipping staging credential/network
preparation for that fully intercepted suite, and setting `GOKEYA_TEST_ATTEMPT`
to preserve attempt-specific reports. This repair does not edit or validate those
runner changes, and does not claim the parent's synthetic suite has run or passed.

No new browser run was started after the completed diagnostic runner. A targeted
process check at **17:31:23 UTC on 5 December 2026** found no active focused
portal audit/runner process; evidence is in
`final-local-verification/portal-process-status.json` under the repair root.
That check excludes and does not interfere with parent-owned courier/browser
work. Parent coordination and a source freeze are required for a portal rerun;
this agent does not consume the now-available browser lock.

No final portal regression, whole regression, persisted-save/approval/upload
workflow, courier mutation workflow, real provider transaction, native Android
test or production readiness is established here. Canonical status documents
remain parent-owned and unchanged by this repair.
