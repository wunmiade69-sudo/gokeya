# Delivery staging safety and review contract

Date: 8 December 2026. **Proposed for task review; not execution evidence.**
Inputs: accepted [retention](../../SPEC-delivery-location-retention.md) and
[journey](../../SPEC-delivery-journey-acceptance.md) requirements.
This contract narrows implementation; it does not authorize unseen SQL, a global
cleanup/schedule, external services or bypass of repository review gates.

## 1. Environment, identities and private artifacts

- Primary Supabase connector must freshly report exactly
  `https://ychrpqszowkdaywtfmca.supabase.co`; repeat after restart/authentication
  changes and before setup/detach/final cleanup. On mismatch stop, do not reconfigure
  connectors or substitute projects.
- Approved local origins: `http://127.0.0.1:8788` customer/courier/staff and
  `http://127.0.0.1:8789` merchant. Preserve current application routes/origins;
  no LAN/public exposure required. Start servers bound to loopback where needed.
- Each run gets a new UUID, private 0700 directory, immutable ID inventory and
  0600 credential/session/factor artifacts. Never print `.dev.vars`/secret contents.
- Eight identity cap: customer A/B, merchant A/B, courier A/B, unrelated user,
  synthetic reviewer. No shared reviewer accounts. Each account has a private
  random password, run marker and non-deliverable `@invalid.test` identity address.
- Two stores/products; six orders/suborders: happy A, race A1/A2, code regeneration
  A, code expiry/lock A and unrelated B. Each parent remains single-store; no
  cross-store bag or mixed parent is created. All public references retain
  `PAXI-` and include the unique run marker.
- Courier A: three known synthetic PNGs. Courier B remains a separately scoped
  nonassigned/unapproved negative actor unless reviewed prerequisites say otherwise.
  Do not interpret its rejection as proving approved-assignment scope by itself.
- Staff setup uses minimum existing `operations_admin` if hosted roles permit it;
  no new capability/role or super_admin fallback. One real TOTP factor on this
  synthetic identity only; enrollment preparation is not UI enrollment evidence.

## 2. Read-only hosted inspection

First discover actual permitted target/advisor/log/SQL operations. Use bounded
read-only transactions with 5-second statement timeout and 1-second lock timeout
where supported. Limit metadata/log results to the delivery scope and 100 rows
per query, scheduler history to 48 hours. Do not inspect unrelated job command
texts/secrets or location coordinates. Retry only safe reads after diagnosis;
never infer permission from metadata availability.

Allowed categories: function signatures/definitions/ACL/owners/search paths;
relevant RLS/grants/triggers/FK/index definitions; staff role constraints; schema
compatibility; bucket privacy/limits/versioning; retention schedule/run status;
notification enqueue/worker/provider-dispatch containment. Capture only necessary
redacted findings. No SQL function invocation or EXPLAIN ANALYZE of mutations.

Inspect versioning through supported metadata/management access without exposing
privileged keys to the browser. If an available tool cannot establish it, mark
blocked rather than assume default off.

## 3. Browser/Node request manifest

The implementation must compile exact per-endpoint schemas from inspected client
calls. The groups below are the complete permitted operation families, **not**
blanket path-prefix permission. Save the resolved finite path/method/query/body/
caller table in the J7 review bundle; deny anything not listed.

| Family | Permitted scope |
|---|---|
| Local assets/config/routes | Reviewed GET/HEAD SPA/asset paths on the two loopback origins; no arbitrary local POST/proxy |
| Auth password | POST `/auth/v1/token?grant_type=password`, fixture email/password matching that browser role; no signup/recovery/OAuth |
| Auth refresh/user/logout | Exact current-client methods/queries for fixture sessions only; no unrelated user/password/identity changes |
| MFA preparation | Reviewer-only real factor enroll/list/challenge/verify operations for recorded factor IDs, private secret and no global settings; preparation listed separately from UI login |
| MFA login | Existing admin UI challenge/verify for the registered factor and current challenge; AAL1/AAL2 distinction verified by backend |
| Role/profile reads | `is_staff` only required existing role checks; current fixture `user_profiles`, `staff_roles`, merchant owner and fixture-scoped order/suborder/item/confirmation safe-column reads |
| Courier workspace/profile | `courier_get_workspace`, `courier_save_profile`, `courier_attach_document`, `courier_submit_kyc` for current fixture courier |
| Availability/assignment | `courier_set_availability`, `merchant_find_couriers`, `merchant_assign_courier` with fixture merchant/order/courier IDs and bounded exact query |
| Milestone/tracking | `courier_update_milestone`, `courier_set_tracking`, `courier_record_location`, `get_delivery_tracking` with registered fixture IDs/reference and legal or explicitly negative values |
| Merchant handoff/code | `merchant_update_order_status`, `merchant_confirm_delivery_otp`, `merchant_regenerate_delivery_otp`, `customer_get_delivery_otp` on named fixture orders only |
| Staff review | `admin_review_courier` for courier A; exact `courier_profiles` read narrowed to fixture IDs and evidence read scoped to courier A |
| Forbidden-role probes | Above operations plus existing `delivery_end` only with the reviewed fixture caller/object combination expected to be refused; no general admin override permission |
| KYC Storage | Exactly courier A's known upload paths/bytes, exact sign requests with 60-second expiry and exact signed download path/token privately validated; explicit forbidden reads/signs/public download probes on those same paths |
| Cleanup Storage | Exact fixture path inventory list/delete after detach receipt; separate budget and authenticated fixture caller; no bucket deletion/emptying |
| Incidental application reads | Only individually enumerated bounded current-page catalogue/financial/wishlist/payment-status/UI bootstrap reads demonstrated necessary before fixture execution; no blanket GET or arbitrary RPC |

JSON ≤16 KiB UTF-8; reject malformed/ambiguous/duplicate-key/unknown-field bodies,
unsafe URL encodings, duplicate/unknown query keys, fragments, userinfo, redirects,
wrong bearer identity/API key class and path traversal. Upload content must equal
the known PNG digest and exact file length; no upsert. No service-role secret in
browser/application config. Decode JWT only for local consistency checks; backend
still decides authentication/authorization.

Max 5,000 journey requests, 100 GPS samples, 25 seconds/request, 60 minutes/journey;
independent cleanup budget 100 requests/15 minutes. Signed URL query/token never
logged. Resource counters apply across both transports; no bypass by raw fetch,
new target/window, CDP download or redirect. Reject new browser targets/workers
unless attached to the same policy before any network access. External CDN/map/
analytics/message/provider requests are blocked, not fulfilled with fake results.
If a real security challenge requires an unapproved external host, report blocked;
do not fabricate a captcha or disable Auth checks.

Negative probes must be explicitly allowlisted to reach staging. Log sanitized
case ID, caller label, method, path without secrets, forwarded/refused status and
postcondition. Local policy denial is safety evidence, not backend enforcement.

## 4. Staff read minimization

The current product reviewer queries a status-filtered queue without a run filter.
Do not let it retrieve unrelated private applicant addresses/documents during this
audit. The reviewed harness may append a strict `user_id` fixture-ID filter to
that known read before forwarding, without altering response content or other
parameters. Evidence must label this narrowing; it does not prove the unmodified
global staff queue. Conflicting filters/pagination/foreign IDs fail closed. No
product permission, global RLS or reviewer role alteration is permitted to fix it.

## 5. Setup and notification containment

Generate SQL first, never execute it as a side effect of generation/test startup.
Before J7 release inspect current Auth/schema/trigger/FK compatibility and the
exact generated artifacts. Direct Auth-table synthetic setup is permitted only
if its exact reviewed statements match current hosted constraints; otherwise
stop and propose a supported fixture-only route. No trial-and-error remote setup.

<<<<<<< HEAD
All setup uses one guarded transaction for database records, exact IDs, uniqueness/
ownership/run assertions, 30-second statement timeout and bounded locks. Include
only declared synthetic records and least-privilege staff role; never disable
=======
All setup uses one guarded transaction for database records, exact IDs,
uniqueness/ownership/run assertions, 30-second statement timeout and bounded locks.
Include only declared synthetic records and least-privilege staff role; never disable
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
triggers, RLS or global workers. Factor enrollment is a separate explicit real
Auth operation with recorded factor ID and cleanup dependency.

Orders use empty `customer_phone` and null `customer_email` (hosted constraints
must permit this) so external notification destinations are absent. Courier UI
contact remains an explicitly synthetic profile field, not a notification target.
Do **not** reuse the historical nonempty `0000000000` order recipient assumption.
Verify current enqueue code uses these empty destinations and the hosted worker
does not call a provider when no recipient exists. `.invalid` addresses and an
outbox checked after a browser run are not sufficient containment by themselves.

No notification dispatcher/claim/send endpoint is called by this run. If hosted
background dispatch can still attempt external delivery, fixture creation blocks;
do not disable a shared worker/provider to proceed. Fixture in-app/outbox entries
are declared backend side effects and included in cleanup; no unrelated user's
in-app message is created. Auth security notifications/factor events require the
same preflight containment; no SMS MFA.

Expiry prerequisites may mark only the dedicated synthetic confirmation as
expired inside reviewed setup; no production clock/threshold change. Attempt-limit
tests make real bounded wrong submissions and verify persisted counters; do not
seed a lock then claim real five-attempt enforcement. Code collision after
regeneration is possible: use hash/generation/counter evidence, never assert the
new random six digits must differ or publish their values.

## 6. Cleanup contract and unexpected dependencies

1. Inventory actual fixture state, reconcile ambiguous writes, revoke active GPS
   where safely authorized. Preserve redacted failure/effect evidence.
2. Guarded SQL detach validates run/ownership/dependencies before deleting only
   courier A's document references and unlocking its synthetic draft profile.
   Save a receipt bound to artifact hash, run and target.
3. Courier-authenticated Storage API cleanup deletes only exact registered paths.
   Missing/extra objects, owner mismatch or unknown versions stop. Verify current
   and any approved version/delete-marker inventory; no SQL Storage metadata edit.
4. Guarded final transaction validates expected dependency inventory and removes
   only reviewed fixture pings/assignments, confirmations/events, attributable
   outbox/in-app/delivery-log rows, synthetic role/dependency records, order/item/
   suborder/store/product records and fixture sessions/users in FK-safe order.
   Auth factors/identities must follow the reviewed supported cleanup path.
5. Independent bounded verification checks all fixture IDs/paths/versions/roles/
   dependencies and non-fixture invariants. Do not import cleanup's own success
   boolean as independent proof. Do not rewrite shared data to restore a checksum.

Audit deletions require both exact run-owned entities and recorded fixture actor/
action relationships. Reviewer audit rows are no longer from a shared real admin.
Any unexpected actor/action/entity is retained and reported. No `CASCADE` schema
operation, broad time/prefix delete, shared counter reset or permissive OR guard.
Database FK cascades are inspected in advance, not assumed harmless.

Cleanup may reconcile an interruption, not blindly replay setup. Unknown outcomes
require inspection before retry. If cleanup cannot safely finish, retain private
credentials/evidence for recovery and report exact residue; do not destroy the
only recovery material or claim full cleanup. User deletion does not prove
immediate invalidation of issued access tokens or deletion from backups/logs.

## 7. Evidence, baseline, review and stops

Save minimal aggregate/nonprivate baseline invariants plus function/policy/grant/
bucket configuration hashes as appropriate. A live staging environment can change
legitimately; explain changed invariants, do not assume they prove this run changed
user data or overwrite them to match. Scan only reviewed fixture scope for residue.

All public evidence is structured and allowlisted: no raw response bodies, DOM
text dumps, session storage, request bodies, signed URLs, OTP/MFA fields or private
document screenshots. Browser diagnostics must redact before serialization; a
token-only regex is insufficient. No capture while passwords/codes/private links
are visible. Keep failed attempts and source versions separately.

The J7 review bundle includes exact artifact hashes, redacted actor/inventory,
finite resolved request table, privileged statement categories, side effects,
cleanup dependencies and independent checks. It cannot claim approval before the
owner sees it. Required stops: project mismatch, missing runtime/permission, unsafe
notification/Storage cleanup, unexpected dependency or required backend/global
scheduler change. No workaround by installing services, switching projects,
granting broad permissions, bypassing MFA or consuming real users' data.
