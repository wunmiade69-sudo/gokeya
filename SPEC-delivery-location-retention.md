# Spec: delivery-location-retention

## Status and authority

- Recorded: 8 December 2026, branch `feat/gokeya-ai-phase1`.
- Module in [approved delivery map](CAPABILITY-MAP-delivery.md).
- Requirements were presented with the companion journey specification. The
<<<<<<< HEAD
  owner's subsequent “now build it finish” is recorded as acceptance of those
=======
  owner's subsequent "now build it finish" is recorded as acceptance of those
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  presented requirements, not approval of an unwritten task package or unknown
  global deletion/scheduler operation.
- This file persists that specification. The [remaining plan](tasks/delivery/remaining-plan.md)
  and [tasks](tasks/delivery/remaining-todo.md) are proposed and await review.
- No hosted inspection or operational retention result is claimed here.

## Objective and dependency

Determine whether precise courier GPS is physically deleted under the existing
retention design. Distinguish implemented logic, configured recurrence, successful
execution and observed deletion. Depends on the existing delivery backend, not on
a replacement storage, identity or scheduling service.

The local web module's 191/191 tests and 12 syntax checks are historical evidence
for that module, not operational-retention evidence.

## Technology and local source

- Existing Supabase Postgres/RLS and service-role cleanup function.
- `supabase/migrations/20261205170133_courier_backend.sql:437–461` defines
  `public.courier_cleanup_locations()`, deletes GPS with `received_at` older
  than 24 hours, denies public/anonymous/authenticated execution and expects
  invocation at least hourly. Its historical comment says pg_cron was absent;
  that comment does not establish current hosted state.
- `supabase/migrations/20261205171254_courier_collection_privacy.sql` defines
  visibility restrictions, not physical retention.
- Exact hosted versions/extensions/scheduling are unknown until scoped inspection.
  Local `psql` is not an isolated SQL runtime; the recorded Supabase CLI launcher
  fails on this platform. No automatic install/upgrade is authorized.

## Requirements

### R1 — Verify the target and hosted contract

Freshly verify the primary connector URL equals
`https://ychrpqszowkdaywtfmca.supabase.co` before SQL/advisors/logs. Reverify after
connector/authentication restarts; stop on mismatch, never switch projects.

Use bounded read-only inspection of the cleanup function, owner, ACL/search path,
location-table retention index, installed scheduler and recent run evidence.
Inspect relevant health/security findings first. Do not select precise coordinates,
customer details, scheduler secrets or unrelated job payloads into reports.

### R2 — Preserve the retention meaning

- Rows become deletion-eligible after 24 hours by **server received time**.
- At-least-hourly recurrence means deletion at a subsequent successful run; it
  is not a strict instantaneous 24-hour maximum. Missed/failed runs matter.
- Two-minute viewer expiry is not deletion; revocation is not deletion either.
- Deletion from the primary table is not proof of deletion from backups/logs.

### R3 — Grade evidence independently

| Evidence | Permitted conclusion |
|---|---|
| Function definition | Intended deletion logic |
| Enabled job configuration | Intended recurrence and caller |
| Successful run history | Scheduler activity |
| Bounded before/after deletion observation | Observed deletion for that scope |
| No eligible rows found | Current absence only; not causation |

Record each as passed, failed, blocked or not applicable with timestamp/source.
Do not claim an end-to-end deletion probe if none was actually performed.

### R4 — Contain any remedy

If scheduling is absent/broken, produce an exact proposal with recurrence,
identity/privileges, existing-record impact, monitoring, verification, duplicate-job
prevention and rollback. Do not install an extension, alter a function/grant,
create/modify a scheduler, invoke the global helper or create an external service
under inspection-only authority. Its deletion scope is not limited to fixtures.

Any controlled old/fresh GPS probe requires its own reviewed fixture-operation
manifest before creation. Do not alter clocks, retention thresholds, RLS or
freshness checks. Await natural execution evidence or mark it pending/blocked.

## Commands and interface boundary

There is deliberately no executable cleanup command in this specification.
Discover actual permitted primary-connector operations; after task approval use
the target-verification and bounded inspection protocol in
[staging safety](tasks/delivery/staging-safety.md). Inspection never calls the
cleanup function. Do not use an ambient remote DSN, `db push`, reset or migration
replay. Exact remedy commands belong to a separately reviewed remedy.

Local source checks, when appropriate after task approval:

```sh
git diff --check -- SPEC-delivery-location-retention.md tasks/delivery/remaining-plan.md tasks/delivery/remaining-todo.md tasks/delivery/staging-safety.md
```

No app build is required for a read-only retention investigation. SQL runtime
tests cannot be reported passed without a supported isolated database/runtime.

## Structure, style and verification

Reference migrations are inspection sources, not edit targets. Proposed execution
records go under `tasks/delivery/` and dated delivery reports under `docs/gokeya/`.
Preserve the unrelated AI plan and all original canonical-document contents.

Keep explicit evidence states rather than truthy inferred readiness, for example:

```js
const evidence = { configured: 'blocked', recentRuns: 'blocked', deletion: 'blocked' };
```

Verify the definition/permissions and scheduling separately. A source-string test
is not a successful hosted authorization or deletion test. No new package/API
generation is required; consult current exact-generation docs before a remedy.

## Success criteria and boundaries

- Investigation complete: fresh target verification, bounded hosted findings,
  evidence matrix and either operational evidence or a precise blocked/remedy
  handover exist.
- Retention acceptance: required operational evidence exists. Completing the
  investigation alone does not pass retention or clear delivery acceptance.
- Always preserve privacy, evidence, existing records and unrelated changes.
- Ask first for the exact global deletion/scheduler/backend remedy or probe.
- Never perform production operations, deployment, provider activation, real
  messaging, financial actions or automatic dependency/service installation.

Open environment questions are actual scheduler availability, permitted logs,
recent run evidence and need for a remedy. They are inspection outcomes, not
assumed permission to mutate.

## Current official references

Checked 8 December 2026: [Supabase Cron](https://supabase.com/docs/guides/cron.md)
and [changelog](https://supabase.com/changelog.md). Documentation establishes
product behaviour, not which extension/job is deployed on this project.
