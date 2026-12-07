# 36b — Delivery role integration: local source verification

**Date:** 6 December 2026. **Worker:** delivery integration, within the requested
three-agent readiness review.

## Outcome and verification boundary

The existing delivery implementation connects merchant preparation/assignment,
courier work and consented location, private customer tracking/code reveal, and
staff assignment/review/override through the existing shared database records and
checked RPCs. No second delivery, authentication, payment, or OTP implementation
was introduced.

Two concrete admin UI permission defects were reproduced locally and narrowly
repaired in `web/admin-delivery.js`. Final local execution passed **57/57 tests**
and **8/8 JavaScript syntax checks**, with zero failures, skips, or cancellations.
The new 30-test role suite consists of **17 synthetic actual-source UI tests**
and **13 migration-text contract tests**. These are not database execution tests.

**This worker made no HTTP, Supabase MCP, SQL, Storage, Auth, provider, or browser
requests.** No staging fixtures, orders, refunds, database writes/migrations,
cleanup SQL, deployments, production changes, browser processes, native builds,
credentials recovery, or real-person identity processing were performed.

The required target remains
`https://ychrpqszowkdaywtfmca.supabase.co`. Because no privileged/read-only MCP
operation was needed, this worker did not freshly call `get_project_url` or claim
fresh deployed-source parity. The coordinator must reverify primary project
identity immediately before any subsequent MCP operation. No account-level
project-list fallback or second connection was used.

## Connected role matrix

Backend references below are **local checked migration source**, not a claim that
those checks were re-executed against staging during this task. Frontend handlers
were traced from the actual modules; dynamic tests use synthetic transports/DOM.

| Initiating UI/action | Exact existing request | Backend authority / ownership / lifecycle check | Next role visibility and shared state |
|---|---|---|---|
| Courier profile save at `/courier` | `courier_save_profile(p_display_name, p_phone_number, p_vehicle_type, p_service_area, p_residential_address, p_identity_type)` | Active `auth.uid()` account; own profile only; editable `draft`, `needs_information`, or `rejected`; server constraints validate values. | Same courier's workspace returns the profile. A pending application becomes staff-reviewable only after submission; merchants/customers do not receive private profile fields. |
| Courier private evidence upload and submit | Storage `POST /storage/v1/object/courier-kyc/<own UUID>/<random UUID>.<extension>`, then `courier_attach_document(p_document_type, p_file_path)`, then `courier_submit_kyc()` | Private bucket; own immutable object path/owner; editable account; server MIME/size/object metadata; ID and selfie plus licence for motor vehicles; submission locks profile/evidence editing. | Reviewer sees pending `courier_profiles` under reviewer RLS, then owner-filtered `courier_kyc_documents`. Neither merchant directory nor customer tracking exposes evidence. |
| Staff KYC review at `/admin/couriers` | Server `is_staff(required_role)` checks; RLS-protected profile/document SELECT; Storage signing with `expiresIn: 60`; `admin_review_courier(p_user_id, p_status, p_reason)` | Backend reviewer/operations/admin role at AAL2 and active account; no self-review; valid transition and documents rechecked; authoritative audit insertion. | Courier workspace reflects decision/reason. Approval alone does not list a courier: they must choose fresh availability. This is manual review, not independent identity verification. |
| Courier “Make me available” / optional approximate area / offline | `courier_set_availability(p_available, p_latitude?, p_longitude?)` | Own profile; becoming available requires approved active courier; server expiry 30 minutes; optional coordinates rounded to two decimals; GPS not required. | Merchant and permitted staff directory reads can find only approved, available, unexpired, nonbusy couriers. Directory returns identity/display/vehicle/service-area/distance/expiry, not phone/home/KYC/GPS pairs. |
| Merchant order-dialog “Find couriers” and “Choose courier” | `merchant_find_couriers(p_merchant_id, p_query, p_nearby_only)`; `get_delivery_tracking(p_order_id)`; `merchant_assign_courier(p_order_id, p_agent_user_id, p_order_merchant_id: null)` in the current parent-order dialog | Active merchant owner or backend operations staff. Assignment locks parent then courier, validates relevant shipment ownership, deliverable state, approved KYC, fresh availability, and nonbusy/duplicate constraints. Omitted shipment is inferred only when unambiguous for the caller. | Assigned courier's `courier_get_workspace()` returns their job; merchant/customer tracking and staff assignment reads refer to the same `delivery_assignments` row. Current UI is not proof of complete multi-store fulfilment. |
| Merchant accept → prepare → ready | `merchant_update_order_status(p_order_id, p_next_status, p_reason)` | Actual store owner from database, legal parent transition, nonterminal shipment, and at most one matching store shipment. More than one/mismatched shipment is refused. | Existing single-store `orders.status` **and** `order_merchants.status` are synchronized. Courier collection now sees ready state at its assigned shipment; customer order state and staff reads share those records. |
| Courier “Accept delivery” and physical “Confirm package collected” | `courier_update_milestone(p_assignment_id, p_milestone)` with `accepted` then `package_collected` | Actual assigned `auth.uid()`, approved active live assignment, ordered milestones; collection requires relevant shipment `ready_for_delivery`, `out_for_delivery`, or `dispatched`. Client physical-confirm dialog is not backend authorization. | Acceptance exposes required recipient/contact/address only to the live assigned courier. Collection timestamps the job, advances the relevant shipment, and advances parent shipping only when allowed. Customer/merchant/staff tracking sees persisted milestones. |
| Courier “Start journey” / “Arriving soon” | Same `courier_update_milestone` RPC with `on_the_way` then `arriving` | Assigned courier and strict preceding milestone; no valid `delivered` milestone transition exists for courier. | Owner/relevant merchant/operations `get_delivery_tracking` returns the recorded milestone and timestamp. Staff cannot record milestones by impersonating the courier. |
| Courier explicit precise-location consent / foreground capture / stop | `courier_set_tracking(p_assignment_id, p_enabled)`; `courier_record_location(p_assignment_id, p_latitude, p_longitude, p_accuracy, p_captured_at)` | Own accepted/in-progress live assignment, approved active courier and current consent. Server validates capture/consent freshness, coordinate/accuracy bounds, advancing time and five-second rate limit. Revocation remains owner-scoped. | AAL2 operations can see consented accepted-trip samples before collection. Customer and relevant merchant can see only fresh samples captured **after collection**; collection never reveals pickup-travel history. Revocation, stale samples, inactive accounts and terminal states hide coordinates/trails. |
| Customer “Track this order” → reference/phone lookup → “Follow courier & package milestones” | Existing `lookup_public_order(p_public_reference, p_customer_phone)` for status/history; `/delivery-track?ref=…` mounts `renderCourierTracking`, which calls authenticated `get_delivery_tracking(p_order_id: null, p_public_reference)` | Public lookup does not authorize GPS. Tracking separately requires signed-in active order owner, relevant merchant owner, or AAL2 operations, and filters returned shipments by ownership. A known reference or phone is insufficient. | Customer sees assigned courier, package milestones and, only under the location rules above, recorded GPS schematic. There is no estimated street route, invented movement, or invented ETA. |
| Customer “Show my code” | `customer_get_delivery_otp(p_order_id)` using rendered `data-order` | Signed-in order's actual `customer_user_id`, shipping status `out_for_delivery`/`dispatched`, and code lock/expiry checks. This RPC changes reveal/audit state; it must not be mistaken for a read-only HTTP operation. | Only the owning customer receives the code. It is manually shared at physical receipt and relayed to the merchant. There is **no customer self-completion** and no courier verification authority. |
| Merchant “Verify and complete” | `merchant_confirm_delivery_otp(p_order_id, p_otp)` | Store owner from database; six-digit syntax; shipping state; hash, expiry, attempts, lock and reuse checks; ambiguous/mismatched multi-store parent order refused. Confirmation is recorded before terminal triggers. | Same order becomes delivered; existing service-only `record_verified_delivery` updates its single store shipment and waiting-period eligibility. Terminal triggers complete the verified assignment and revoke location. Customer, courier and staff subsequently read that shared terminal state. No money is transferred. |
| Staff “Assign” | `admin_assign_delivery(p_order_id, p_agent_user_id)` | Backend `courier_private.ops()` is AAL2 fulfilment/operations/admin authority and delegates to the same `merchant_assign_courier` checks/locks. Frontend role hints cannot authorize it. | Same shared assignment reaches the courier workspace and owner/merchant/staff views. This is not a parallel staff delivery implementation. |
| Staff “Mark delivered” override | `admin_override_delivery(p_order_id, p_reason)` | **Operations/admin**, AAL2, detailed reason, nonterminal/unambiguous shipment checks and atomic authoritative audit. Fulfilment-only authority is insufficient. | Confirmation precedes terminal transitions; same order/shipment/assignment completes, location ends and waiting-period state updates. Does not reveal a customer code or initiate a payout. |
| Merchant cancellation / terminal order or shipment | `merchant_update_order_status(..., p_next_status: 'cancelled', ...)`; existing order/suborder terminal triggers | Owner/state/single-store guards for merchant action; triggers run on terminal order or suborder states. Only confirmed delivery becomes assignment `completed`; other terminal closure is `cancelled`. | Courier workspace strips pickup/recipient details; tracking hides GPS/trail; further active courier operations are refused. |

### Exact source anchors

- Merchant controls/transport wiring: `merchant-dashboard/app.js:1315–1469`,
  `merchant-dashboard/courier-selector.js:11–44`. There is **no**
  `merchant-dashboard/delivery.js`; none was created.
- Courier forms, milestones and GPS wiring: `web/courier-portal.js:22–25`,
  `:102–118`, `:135–197`; foreground lifecycle: `web/courier-location.js`.
- Customer code and tracking entry: `web/customer-dashboard.js:805–848`,
  `:907–960`, `:1614` onward; private route mounts existing component in
  `web/app.js:2487–2493` (read only in this task).
- Shared tracking transport/rendering: `web/courier-api.js:41–93`,
  `web/courier-tracking.js:68–114`.
- Staff delivery: `web/admin-delivery.js`, mounted from
  `web/admin-dashboard.js:233`; manual KYC: `web/courier-review.js:13–62`.
- Backend staff authority: `supabase/migrations/0037_staff_super_admin_fix.sql`,
  `public.is_staff` uses AAL2, active `user_profiles`, `staff_roles`, `auth.uid()`;
  not user-editable metadata.
- Existing core courier permissions, directory, assignment, milestone, GPS,
  workspace and terminal functions:
  `supabase/migrations/20261205170133_courier_backend.sql`.
- Sample-level post-collection privacy in RPC **and RLS**:
  `supabase/migrations/20261205171254_courier_collection_privacy.sql`.
- Single-store preparation/OTP/override guards:
  `supabase/migrations/20261206011510_single_store_delivery_handoff.sql`.
- Owner-only code reveal: `supabase/migrations/0036_delivery_otp.sql:146–179`.
- Existing service-only waiting-period helper, not transfer:
  `supabase/migrations/0050_payment_settlement_functions.sql:530–580`.

## Reproduced defects and narrow fixes

### 1. Failed staff verification trusted frontend role hints

`probeStaff` previously caught a failed `is_staff` request and accepted
`ctx.isStaff` / `ctx.staffRoles`. A synthetic denied/unavailable backend with
claimed frontend `admin` consequently started two private-table reads. This did
**not** demonstrate a database authorization bypass: RLS/RPCs still independently
decide access. It was a fail-open UI/request boundary.

**Repair:** remove those role-hint fallbacks. Unavailable verification now renders
the verification error and starts no private reads. Refresh also rechecks missing
staff authority before reading, so the error-page retry cannot bypass verification
and can recover after successful server verification. No new role store or auth
implementation was added.

### 2. Fulfilment assignment authority was reused for delivery override

The UI's `ops` flag included `fulfilment_manager`, as required for assignment,
but also rendered/called the override action. Local tests reproduced both the
visible override button and an override RPC from a fulfilment-only synthetic
session. The actual local backend override definition permits only operations or
admin at AAL2, so this was an incorrect UI contract, not proven backend escalation.

**Repair:** preserve assignment authority and add a separate server-probed
`override` permission (`operations_admin` / `admin`). Both rendered button and
action dispatch now use that narrower permission. Existing RPC names, parameters,
authoritative backend checks and atomic audit are unchanged.

Only `web/admin-delivery.js` changed among the seven existing worker-owned
frontend files. The five courier modules and `web/customer-dashboard.js` retain
their baseline SHA-256 values. The new suite and this report are additional files.
Canonical docs, main app/auth files, merchant app/selector, payment code,
migrations, and browser/runner scripts were not edited by this worker.

## Executed tests and retained failure evidence

Final execution: **16:27:31.636–16:27:33.766 UTC, 6 December 2026**, followed by
syntax checks completed by **16:27:34.765 UTC**.

| Actually executed command/check | Final result | Honest scope |
|---|---|---|
| `node --test tool/test_delivery_role_contract.mjs` | **30/30 PASS**, exit 0 | 17 actual-source UI tests with synthetic DOM/transports; 13 assertions on checked migration text. Includes merchant handler/selector requests, courier milestones, customer component delegation, KYC review, staff fail-closed/retry and action-specific override permissions. No actual SQL execution. |
| `node --test tool/test_courier_helpers.mjs` | **20/20 PASS**, exit 0 | Actual helper modules, synthetic points/permissions/transport; signed-document URL validation, privacy/freshness markup, actor changes and GPS stop/revoke/navigation races. Not physical GPS or Storage HTTP. |
| `node --test tool/test_customer_delivery_code.mjs` | **7/7 PASS**, exit 0 | Actual customer renderer/click handler with synthetic DOM/RPC, correct order identifier, refusal and escaping. No real customer code or order. |
| `node --check` for seven existing worker-owned frontend modules plus new role test | **8/8 PASS** | Syntax only, not browser/device execution. |

**Retained failed baselines:** initial harness run was **20/29**, including six
harness failures caused by the VM's missing imported `esc` alias, plus three
product-contract assertions. After fixing only the harness, baseline was
**26/29**. Adding the retry case produced **26/30**, four failed assertions
across the two defects above. These failures remain in the evidence directory;
they were not relabelled as passes or combined with later runs. After the code
fix, 30/30 passed, and final unchanged test execution plus both helpers passed
57/57. Repeated runs are not summed as additional unique tests.

Evidence root:
`/tmp/opencode/gokeya-product-readiness-20261206/delivery-worker/`

- `source-before.json`, `source-after.json`: seven-existing-file integrity
  comparison; only admin delivery changed, six unchanged.
- `role-contract-before.tap`: initial 20/29 harness/product mixed failure.
- `role-contract-baseline.tap`: calibrated 26/29 before source repair.
- `role-contract-baseline-expanded.tap`: 26/30 with retry regression.
- `role-contract-after.tap`, `test-summary.json`: first repaired 57/57 local run.
- `role-contract-final.tap`, `courier-helpers-final.tap`,
  `customer-delivery-code-final.tap`, `final-test-summary.json`: final 57/57 and
  8/8 syntax results with commands, timestamps and exit codes.

## Existing business rules and research use

The **merchant-paid 5% commission** and customer total calculation were not
changed. Delivery confirmation calls the existing waiting-period helper, which
does not recalculate commission or transfer money. Source contracts check that
the handoff migration does not rewrite totals/commission or create payments or
payouts. Report 34's historical ₦10,000 customer total / ₦500 merchant deduction /
₦9,500 merchant product proceeds observation remains historical, not a new
financial execution by this worker.

The supplied local `research/source-review.json` and
`research/github-repositories.json` snapshots were consulted. Relevant ideas
were limited to server-authoritative state/active-account checks and retaining a
failed regression before a narrow fix (for example the recorded mall token check
and Medusa state-aggregation regression). No upstream project was installed,
executed, comprehensively reviewed, copied, or substituted for GOKEYA. Repository
metadata/CI configuration does not establish a working GOKEYA delivery workflow.

## Historical proof versus unresolved gates

`docs/gokeya/34-delivery-journey-verification-20261206.md` remains the retained
historical real single-store staging/UI journey: **114/114**, with handoff
**86/86**, courier **150/150**, and definer boundaries **228/228**, plus guarded
synthetic fixture cleanup. This worker did not rerun or refresh any of those.
They are separate from today's 57 local source/helper checks and do not prove
multi-store, device, production, or provider readiness.

Unresolved gates remain explicit:

1. **Multi-store shipment-specific completion is incomplete.** Existing scoped
   assignments/milestones do not establish an end-to-end multi-store workflow.
   Parent-only preparation/OTP/override refuse ambiguous/mismatched shipments.
   No per-shipment OTP architecture or workaround was introduced; owner approval
   is required for that design change.
2. **Physical GPS, browser permissions on real devices, and background behavior
   are unverified.** The current web lifecycle is foreground-only. Synthetic
   callbacks do not prove handset movement, a background service, or an APK.
3. **Real-person KYC is unverified.** Manual approval and the historical valid PNG
   upload/signing evidence are not government identity verification, broad
   malicious-MIME coverage, antivirus, or a third-party identity integration.
4. **Automatic physical GPS retention is not scheduled.** The service-only
   24-hour cleanup helper exists; two-minute visibility expiry is not deletion.
   No scheduler was installed or freshly inspected in this task.
5. **No fresh staging/browser journey after these UI changes.** Coordinator-owned
   serialized browser verification remains separate. These fixes were not
   deployed, and local migration-text assertions do not verify current deployed
   function bytes or remote grants.
6. Existing whole-app sign-in transport/full-regression, legal/privacy,
   authenticated-function/RLS review, native/toolchain, provider/webhook/payment
   and production-approval gates remain. This local delivery work does not clear
   them or authorize deployment/live money movement.
