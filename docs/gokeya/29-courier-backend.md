# 29 — Courier backend and SQL security verification

Verified on **December 5, 2026**, staging only:
`https://ychrpqszowkdaywtfmca.supabase.co`.

## Outcome and boundaries

- **Applied and verified:** three new courier migrations, listed below.
- **Executed:** `supabase/tests/courier_backend_permissions_flow_test.sql` through
  the primary Supabase MCP, with **150 passing checks** in one transaction ending
  in `ROLLBACK`.
- Post-test verification: **0 courier profiles, documents, assignments, pings,
  courier bucket objects, synthetic orders and synthetic auth users persisted**.
- No frontend, portal harness, payment implementation, provider settings, global
  MCP configuration, production resource or existing account identity changed.
- No browser suites, device tests, dev-server restarts or production deployments.
- Parent session owns the website, permission prompts, polling, signed-document
  links and browser/integration tests. This report covers the backend only.

### Migration history

| File under `supabase/migrations/` | Verified staging version | Purpose |
|---|---|---|
| `20261205170133_courier_backend.sql` | `20261205170133` | KYC, private storage, directory, shipment assignment, milestones, tracking, terminal triggers and permissions |
| `20261205171254_courier_collection_privacy.sql` | `20261205171254` | Sample-level collection cutoff in both tracking RPC and direct ping RLS |
| `20261205171928_courier_supporting_indexes.sql` | `20261205171928` | Courier history and foreign-key support indexes |

All three MCP `apply_migration` calls returned success; migration history and
deployed RPC signatures/grants were subsequently read back. No uncertain
migration result was retried.

The CLI command `supabase migration new courier_backend --help` was actually
attempted and failed with **“No matching Supabase CLI binary package found for
linux-arm64”**. There is no declarative schema directory/configured schema
workflow in this project. Therefore the new migration files use timestamp
filenames aligned with the versions actually recorded by staging MCP, rather
than claiming a successful CLI generation. Existing migrations through `0063`
were not modified.

## Exact frontend RPC contract

All named parameters below are implemented as requested. JSON results are
PostgreSQL **`jsonb`**, serialized as normal JSON by PostgREST. Boolean-return
choices are used where the agreed contract allowed `bool` or JSON.

| RPC and exact parameters | Result |
|---|---|
| `courier_save_profile(p_display_name text, p_phone_number text, p_vehicle_type text, p_service_area text, p_residential_address text, p_identity_type text)` | JSON profile, excluding coarse coordinate columns |
| `courier_attach_document(p_document_type text, p_file_path text)` | JSON document metadata |
| `courier_submit_kyc()` | `boolean` |
| `courier_get_workspace()` | JSON `{profile, documents: [], jobs: []}` |
| `courier_set_availability(p_available boolean, p_latitude double precision default null, p_longitude double precision default null)` | `boolean` |
| `merchant_find_couriers(p_merchant_id uuid, p_query text default '', p_nearby_only boolean default false)` | JSON array |
| `merchant_assign_courier(p_order_id uuid, p_agent_user_id uuid, p_order_merchant_id uuid default null)` | assignment UUID |
| `courier_update_milestone(p_assignment_id uuid, p_milestone text)` | `boolean` |
| `courier_set_tracking(p_assignment_id uuid, p_enabled boolean)` | `boolean` |
| `courier_record_location(p_assignment_id uuid, p_latitude double precision, p_longitude double precision, p_accuracy double precision, p_captured_at timestamptz)` | `boolean` |
| `get_delivery_tracking(p_order_id uuid default null, p_public_reference text default null)` | JSON shipment array |
| `admin_review_courier(p_user_id uuid, p_status text, p_reason text default null)` | `boolean` |

Compatibility RPCs:

- `admin_assign_delivery(p_order_id uuid, p_agent_user_id uuid)` → UUID. Now
  callable by authenticated users, but requires authoritative operations role
  **and AAL2** internally; delegates to identical shipment/courier guards.
  Ambiguous multi-merchant orders require the explicit shipment RPC instead.
- `delivery_accept(p_assignment_id uuid)` → boolean; guarded `accepted` milestone.
- `delivery_start(p_assignment_id uuid)` → boolean; guarded `package_collected`.
- `delivery_end(p_assignment_id uuid)` → boolean; only acknowledges an assignment
  **already completed by verified merchant delivery**. It cannot deliver an order.
- `courier_cleanup_locations()` → bigint deleted count; **service role only**.

All courier and compatibility RPCs deny `anon` execution. The cleanup function
also denies `authenticated`. Checked RPCs use an empty, fixed `search_path` and
schema-qualified relations. Authorization helpers live in `courier_private`,
not the exposed public RPC namespace. The authenticated definer wrappers are
intentional: they enforce narrow state transitions while clients have no
direct mutation grants on the underlying courier/assignment/ping tables.

### KYC/profile data

`courier_profiles` contains the requested `user_id`, `display_name`,
`phone_number`, `vehicle_type`, `service_area`, `residential_address`,
`identity_type`, `verification_status`, `review_reason`, `is_available` and
`availability_expires_at`, plus coarse pickup-area and review/audit timestamps.

- Vehicle values: `bicycle`, `motorcycle`, `car`, `van`, `on_foot`.
- Identity values: `national_id`, `passport`, `drivers_licence`, `voters_card`.
- Statuses: `draft`, `pending`, `needs_information`, `approved`, `rejected`,
  `suspended`.
- Owner edits only in `draft`, `needs_information`, `rejected`; active existing
  `user_profiles` account required. Never trust JWT user metadata for roles.
- `courier_kyc_documents` uses **`courier_user_id`**, exactly matching the admin
  filter contract. Document values: **`government_id`**, `selfie`,
  `drivers_licence`.
- Owners and MFA-authorized reviewers have SELECT access; merchants, customers
  and unrelated users cannot see profiles/documents or private file paths.
  Active owners can SELECT their own records; inactive accounts are excluded.
- Admin queries work as specified:
  `courier_profiles?verification_status=eq.pending` and
  `courier_kyc_documents?courier_user_id=eq.<UUID>`.
- Submit requires ID + selfie and a licence for `motorcycle`, `car`, `van`.
  Contact/address/enum checks are table constraints, not frontend-only checks.
- Review allows `pending → approved|needs_information|rejected` and
  `approved → suspended`. Nonapproval requires a reason. No self-review.
  Approval rechecks stored object metadata; review audit excludes free-text
  reasons, contact data and KYC paths.

Private bucket **`courier-kyc`** is verified `public=false`, 5 MiB maximum,
JPEG/PNG/PDF only, with object versioning disabled. Object names must be
`<own-user-UUID>/<random-UUID>.<jpg|jpeg|png|pdf>`. Use fresh UUIDs and
`upsert: false`.

Attach verifies object existence, matching `owner_id`, UUID path, extension,
server storage metadata MIME and size. Selfies cannot be PDFs. Only editable
profiles may upload. No owner/reviewer UPDATE policy exists, so object
replacement is not permitted. An editable owner may delete an **unattached**
object only; pending profiles cannot delete even unattached objects. Attached
objects remain immutable. An editable owner may attach a new object to replace
their document metadata; the previous object then becomes unattached.

**Parent integration requirement:** create reviewer signed URLs via the Storage
API with **60-second expiry**, do not persist/log them, and do not use public
bucket URLs. RLS authorizes reads but does not itself impose the API URL TTL.
Already issued signed URLs are bearer capabilities until expiry, which is why
the short lifetime matters.

### Availability, discovery and assignments

Going available requires an approved active courier. No GPS is required.
Optional one-time pickup-area coordinates are rounded to **2 decimals** before
storage. Availability expires in **30 minutes**; going offline clears both
availability and coarse coordinates and remains possible for suspended or
inactive owners.

Directory entries contain only:
`user_id, display_name, vehicle_type, service_area, distance_km,
availability_expires_at`.

Only approved, active, unexpired, online, nonbusy couriers appear. Distance is
server-derived approximate great-circle distance between the stored merchant
location and optional coarse courier area, rounded to 0.1 km. Missing coordinates
yield **JSON null, never zero**. Nearby filters to approximately 50 km. Manual
name/service-area search works without coordinates. No phone, home address,
KYC path or raw/coarse coordinate pair is returned. Directory is bounded to
100 matching candidates.

Assignment validates parent and selected suborder ownership and fulfilment.
Allowed live states are `paid`, `accepted`, `preparing`, `ready_for_delivery`,
`out_for_delivery`, `dispatched`; unpaid, pickup and terminal shipments fail.
An omitted suborder ID is inferred only when there is exactly one caller-owned
matching shipment; it never gives the parent merchant another merchant's
shipment. Operations use the same guards.

Parent order row locks, then courier profile row locks, serialize assignment
checks. Partial unique indexes prohibit a busy courier, duplicate active
suborder, or duplicate active legacy order; checked parent-order locking also
prevents mixing legacy-order and suborder assignments. These are database
guarantees, not frontend buttons. Two concurrent database sessions were **not**
run in this task; SQL duplicate checks and index existence were exercised.

### Workspace/milestones

Latest **50** own jobs include all requested keys:
`assignment_id, order_id, public_reference, status, courier_milestone,
merchant_name, pickup_address, delivery_address, delivery_area, customer_name,
customer_phone, order_status, assigned_at, accepted_at, started_at, collected_at,
on_the_way_at, arriving_at, ended_at, location_consent_at, location_revoked_at`.

For privacy, customer contact and precise delivery address are populated only
for **accepted/in-progress live assignments**. Assigned-but-unaccepted jobs do
not expose them. Terminal/inactive jobs have null pickup/delivery address,
delivery area, customer name and customer phone. OTP fields are never returned.

Strict progression is:
`assigned → accepted → package_collected → on_the_way → arriving`.
Collection requires the relevant order/suborder to be `ready_for_delivery`,
`out_for_delivery` or `dispatched`. It atomically updates only that merchant's
suborder. The parent advances to `out_for_delivery` only for a legacy single
shipment or after other suborders are already shipping/terminal; unrelated
merchant preparation is not advanced. Existing merchant OTP RPC is unchanged.

**Inherited limitation, not a new courier authority:** OTP verification is
currently parent-order scoped and owned by the existing parent merchant. There
is no new per-suborder OTP, customer self-completion or courier-delivered RPC.
Verified parent delivery closes its remaining assignments. An unverified
`delivered` transition cancels, rather than completes, a courier assignment.

### Location privacy and tracking response

Tracking requires explicit own-assignment consent, an approved active courier,
accepted/in-progress assignment, and live parent/suborder. Revoking is always
possible for the owner and immediately hides RPC **and direct RLS** samples.
Suspended/deleted accounts and suspended couriers cannot record or expose GPS.

Sample checks: finite latitude/longitude ranges, accuracy **0–5000 m**, capture
within the last **2 minutes** and no more than **30 seconds future**, advancing
capture timestamp, server `received_at`, row-locked **5-second** rate limit.
Captures must not predate the current consent session (1-second clock tolerance).

`get_delivery_tracking` requires a signed-in active order owner, relevant
merchant owner, or operations staff at AAL2. A public reference or known phone
number is not an authorization method. Invalid/stranger/guest-order access is
generically denied. Merchants see only their relevant shipments; owner/ops see
the order's shipments. A response is bounded to 100 most recent assignments.

Each shipment contains exactly the agreed keys:
`assignment_id, order_id, public_reference, merchant_name, courier_name,
courier_milestone, status, assigned_at, accepted_at, collected_at, on_the_way_at,
arriving_at, ended_at, location_state, trail, location`.

`location_state` is `live`, `stale`, `not_shared`, `inactive`, or
`awaiting_collection`. `location` is null or
`{latitude, longitude, accuracy, captured_at}`. `trail` contains the same sample
projection, at most **30 actual stored samples**, ordered ascending, within
**30 minutes**, and only while the latest visible sample is at most 2 minutes
old. Stale/inactive/revoked results return null location and empty trail.

Customer and merchant samples must be captured **after collection**. Merely
collecting a package never retroactively exposes travel-to-pickup samples.
Only authorized AAL2 operations may see consenting accepted-trip samples before
collection. A fresh post-collection sample is needed for customer `live`.
No simulated ETA, fabricated locations or new Realtime publication was added;
the frontend can poll the checked RPC.

Terminal triggers on both orders and order_merchants stop/revoke assignments
on `delivered`, `cancelled`, `refunded`, `payment_failed`, `delivery_failed`.
`completed` requires existing confirmed merchant delivery with a confirmation
timestamp; all other terminal closures become `cancelled`.

## Retention operation — outstanding operational setup

`courier_cleanup_locations()` deletes samples whose **server received_at** is
older than **24 hours**. Only `service_role` can execute it. No cron extension is
installed on staging, so **automatic cleanup was not scheduled** and no duplicate
job was created. Operations must arrange a trusted external schedule (for
example hourly, or more often to meet the required maximum retention), invoking:

```sql
select public.courier_cleanup_locations();
```

The function is implemented and its service-only deletion was exercised against
one expired synthetic sample. Without a schedule, physical deletion beyond the
24-hour eligibility cutoff is **not guaranteed**. Precise location visibility
still expires independently after two minutes.

## Verification evidence and limitations

Evidence directory:
`/tmp/opencode/gokeya-courier-backend-20261205/`.

- `evidence-sql-tests.json`: actual primary MCP result with **150 passes**.
- `evidence-final-verification.json`: migration history, zero persisted fixture
  counts, RPC signatures/grants, bucket configuration and RLS policies.
- `evidence-security-final.json`, `evidence-performance-final.json`: actual
  advisor results; no assertion that unrelated existing warnings were fixed.
- Delivered SQL copies, CLI failure note and source checksum manifest.

The suite switches to actual `anon`, `authenticated`, and `service_role`
database roles with synthetic JWT subjects/AAL claims. It includes two merchants,
two customers, two couriers (one initially unapproved), reviewer and operations
accounts. It tests forged user-metadata roles, direct mutations, ownership,
document requirements, storage row policies, review transitions, availability,
merchant isolation, busy/duplicate assignment, milestone sequence, GPS bounds,
staleness, pickup privacy, reconsent, suspension, trail order/limit, terminal
shutdown, generated synthetic merchant-OTP completion and retention. All
fixtures are rolled back, including ordinary auth-trigger side effects.

Storage fixtures are **SQL metadata only**, never government evidence or real
uploads. The transaction-local `storage.allow_delete_query=true` flag exercises
DELETE RLS like the Storage API without altering any storage trigger. The suite
does not assert actual byte/MIME sniffing, antivirus scanning, Storage HTTP
upload or signing behavior, browser geolocation consent/permissions, AAL2 token
issuance, concurrent-session races, maps, website flows or device behavior.
Parent integration/browser work must verify those boundaries.

Initial suite attempts exposed two harness issues, not backend success claims:
temporary-function execute permission and the Storage direct-delete guard.
Both were corrected in the test harness before the successful expanded runs.

### Advisor review

Final security advisor: **zero courier anonymous-definer findings**. The three
legacy delivery functions no longer appear in anonymous-executable warnings
(project-wide count fell from 56 to 53). There are **16 intentional
authenticated definer endpoints** in this courier/compatibility API, all with
explicit actor/state checks and no direct client table writes. Generic
authenticated-definer warnings are retained as review information, not hidden.

No courier unindexed-FK or auth-RLS-initplan findings remain after the supporting
indexes migration. New indexes can legitimately report unused on empty staging
tables. Existing unrelated warnings—including anonymous legacy RPCs, leaked
password protection, broader RLS/performance notices—remain outside this task.
Advisor remediation references:

- <https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable>
- <https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable>
- <https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys>

### Documentation consulted

Supabase and Postgres skills were loaded before schema work. Supabase changelog,
Storage access-control and monitoring/debugging documentation were fetched on
December 5, 2026. No SDK upgrade was made; unrelated SDK/CLI breaking changes
were not applied.

- <https://supabase.com/changelog.md>
- <https://supabase.com/docs/guides/storage/security/access-control>
- <https://supabase.com/docs/guides/monitoring-and-debugging>

**Contract deviations:** no named-parameter or agreed return-type deviations.
Privacy is intentionally stricter for unaccepted job contact data and
precollection location samples. Operational scheduling and existing parent-order
OTP scope remain explicit limitations, not newly invented backend capabilities.
