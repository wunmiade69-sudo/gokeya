# Spec: delivery-journey-acceptance

## Status and authority

- Recorded: 8 December 2026, branch `feat/gokeya-ai-phase1`.
- Module in [approved delivery map](CAPABILITY-MAP-delivery.md).
<<<<<<< HEAD
- The owner answered the two presented specifications with “now build it finish”.
=======
- The owner answered the two presented specifications with "now build it finish".
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  This records acceptance of those requirements, not an unseen detailed plan,
  staging setup/cleanup implementation or unspecified backend change.
- [Remaining plan](tasks/delivery/remaining-plan.md),
  [tasks](tasks/delivery/remaining-todo.md) and
  [safety contract](tasks/delivery/staging-safety.md) await review.

## Objective and dependencies

Freshly verify the existing single-store customer → merchant → courier workflow
through actual browser controls and real staging Auth/REST/Storage, including
negative authorization, privacy, recovery and independently checked cleanup.

Depends on local `delivery-web-completion` and the retention investigation.
An unresolved retention schedule remains an acceptance blocker even if the
functional journey runs. Multi-store/native/device/provider/production acceptance
is not silently included.

## Tech stack and structure

Retain vanilla JS ES modules, separate merchant origin, existing Supabase REST
Auth/RPCs/RLS and private Storage. The web Auth client is custom REST, not an
installed supabase-js SDK. Existing Node 22 built-in tests, Python generator and
Chromium/CDP remain the tooling; no framework, package or identity replacement.

Principal existing files:

- `tool/test_delivery_journey_staging.mjs` — real staging browser journey.
- `tool/delivery_journey_fixture.py` — generation only, no automatic SQL execution.
- `tool/cleanup_delivery_journey_storage.mjs` — fixture Storage cleanup.
- `tool/run_test_suite.sh` — serialized suite orchestration/prerequisites.
- Existing delivery modules in `web/` and `merchant-dashboard/` are preserved
  except narrowly reproduced, separately task-scoped frontend defects.

New helper/test paths are enumerated by the task package before implementation.
Hosted contract parity must be freshly checked; no SDK/runtime upgrade follows
from newer official examples.

## Requirements

### J1 — Actual login and staff MFA

Customer, merchant and courier use clean separate browser contexts and actual
login forms. The harness must not seed authentication into browser storage.
<<<<<<< HEAD
=======

>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
Direct verification requests may reuse legitimately browser-obtained sessions
privately. Synthetic setup is not public registration/email-recovery evidence.

Use an isolated synthetic staff reviewer with the minimum existing role covering
the required review/operations checks and one real TOTP factor. Complete the
existing UI MFA challenge; test server refusal at AAL1 before AAL2. No shared
admin preparation, forged claims, global Auth-setting changes or bypass.

### J2 — Bounded fixtures

Per fixture set, maximum: 8 synthetic identities (customer A/B, merchant A/B,
courier A/B, unrelated user, reviewer), 2 stores, 2 products, 6 single-store orders,
6 suborders, at most 1 assignment created per order, 3 known synthetic PNG
documents for courier A and 100 total synthetic GPS samples. Do not silently
increase caps. Inventory/dependencies and non-deliverable recipients must be
reviewed with exact generated setup/cleanup before execution.

Scenarios: successful delivery, competing assignments/cancellation, code
regeneration, expiry/attempt limits and unrelated ownership. Keep lock/expiry
scenarios separate from successful delivery. Courier B's negative-role prerequisites
must not be confused with a second successful KYC journey.

### J3 — Equivalent request containment

Browser and Node transports apply fail-closed origin/path/method/actor/field/type/
fixture-ID restrictions, registered assignment IDs, JSON bodies ≤16 KiB, known
PNG bytes and finite time/request bounds. Reject unexpected fields, redirects,
external hosts and broad blanket GET permission. Add explicit wrong-actor cases
to the manifest; a harness refusal never counts as backend authorization evidence.

The detailed safety contract resolves incidental page reads, staff queue scoping,
Auth-factor preparation, deadlines and request budgets. No response is fabricated
for real staging acceptance. Any declared test-only read narrowing must be
reported separately from unmodified production queue behaviour.

### J4 — Successful actual UI journey

Actual logins → courier profile/documents → MFA staff review → availability →
merchant discovery/assignment → courier acceptance → merchant preparation/readiness
→ collection → optional consented synthetic GPS → post-collection customer
tracking → supported milestones → customer code reveal → merchant confirmation
→ persisted verified completion and terminal privacy.

At each handoff UI and server state agree. No merchant dispatch workaround,
privileged status patch or staff override substitutes for failed collection or
normal verified completion. Diagnostics may continue only if separately labelled;
they cannot turn a failed journey green.

### J5 — Negative and recovery matrix

Test anonymous/wrong-role/unrelated-owner access; A/B customer/merchant/courier
scope; unapproved/unavailable courier; readiness and milestone restrictions;
courier inability to self-deliver; early/wrong/expired/locked/regenerated/reused
codes; exactly one concurrent assignment winner; cancellation; stale responses,
navigation/session expiry; and reconciliation of ambiguous mutations without replay.

Isolated privileged prerequisites for expired/locked test records are declared
fixture setup, not real elapsed-time/attempt evidence. Observe persisted effects
for genuine attempt-limit tests. Never weaken backend limits or hide a mismatch.

### J6 — Privacy and money invariants

Verify staged recipient disclosure; private evidence and unauthorized signing
refusals; actual known PNG bytes and signed-link expiry; optional GPS distinct
from availability; pre-collection exclusion; revocation/freshness/terminal hiding;
no browser-coordinate persistence or invented street route/ETA; unchanged 5%
commission/allocation; and `payout_eligible_at` reflecting 48 hours after backend-
verified delivery, not merely a non-empty timestamp. No transfer is initiated.

### J7 — Cleanup and interruption recovery

Guarded detach → fixture Storage API deletion → guarded database/Auth cleanup →
independent verification. Review bucket versioning **before uploads**; if enabled,
establish an approved fixture-specific version/delete-marker cleanup route first.
An empty current listing is not proof of version deletion. Never empty a bucket,
delete Storage metadata via SQL or change global lifecycle policy.

Include reviewer role/factor/session dependencies, order events, fixture in-app
notifications/outbox and attributable audit rows. Preserve unexpected/shared
audit records. Do not promise instant access-token invalidation after user
deletion. Unexpected dependencies stop cleanup rather than widen it.

Persist interruption state privately, reconcile before recovery, and never blindly
retry consumed fixture sets. Failed journeys still require the approved safe
cleanup and residual-data report. Each new set needs the same validated setup
contract and unique evidence, with the bounded run budget in the plan.

## Commands

Review exact scripts/imports before execution. For offline regressions revalidate
the existing denied-network launcher and assign `EVIDENCE` to its private directory:

```sh
python3 "$EVIDENCE/run_offline.py" probe
python3 "$EVIDENCE/run_offline.py" test tool/test_delivery_role_contract.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_courier_helpers.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_customer_delivery_code.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_merchant_delivery_selection.mjs
python3 "$EVIDENCE/run_offline.py" test tool/test_merchant_delivery_handoff.mjs
```

Only after approved tasks, harness repairs, fresh target verification and reviewed
setup, use the single-suite real staging entry:

```sh
GOKEYA_DELIVERY_FIXTURE="$FIXTURE_DIR/fixture.json" \
GOKEYA_TEST_LOG_DIR="$EVIDENCE/browser" \
flock -x /tmp/opencode/gokeya-human-test.lock \
bash tool/run_test_suite.sh test_delivery_journey_staging
```

The existing unmodified harness is not ready for this specification. No suite
glob, broad session preparation or all-accounts reset is authorized. Syntax,
focused new tests, setup/cleanup operations and file budgets are in the task list.
No Pages build is required unless a scoped runtime/build change occurs; Flutter,
native and device checks remain blocked/outside this module.

## Code style and testing strategy

Retain small ES-module handlers and distinct backend return contracts. For example,
only an RPC whose inspected contract is boolean may use:

```js
if (result !== true) {
  throw new Error('The server did not confirm this change. Refresh to check its result before trying again.');
}
```

Use built-in Node tests for actual safety/fixture logic with fake external I/O,
RED/GREEN and scratch mutation/recovery. Use Python standard-library tests for
fixture generation. Offline source/mocks never prove RLS. Browser staging
assertions need real permitted requests, server results, exact actors and time.
Keep five-axis/security review and baseline failures; do not claim visual/device/
provider acceptance from VM or synthetic data.

## Success criteria and boundaries

- Every required handoff/negative check has fresh passed/failed/blocked evidence.
- Safety and independent cleanup pass; protected existing work remains intact.
- No unresolved Critical/Required finding in the reviewed scope is hidden.
- Functional journey, hosted retention and overall acceptance are separate statuses.
- Always preserve evidence, privacy, single-store scope and existing authority.
- Ask first for an exact backend/scheduler remedy, new architecture/tooling,
  unexpected cleanup dependency or work beyond approved fixture operations.
- Never deploy, change production/Auth settings/signing identity, activate providers,
  send real messages, initiate financial actions or resume AI implementation.

Open environment questions: hosted parity, staff/MFA setup compatibility, notification
containment, Storage versioning and available negative-state prerequisites. These
must be resolved by fail-closed preflight, not by broadening permission.

## Current official references

Checked 8 December 2026: [changelog](https://supabase.com/changelog.md),
[MFA](https://supabase.com/docs/guides/auth/auth-mfa.md),
[Storage deletion](https://supabase.com/docs/guides/storage/management/delete-objects.md),
[versioning announcement, 1 December 2026](https://supabase.com/changelog/object-versioning-lifecycle-policies).
Versioning can retain old bytes after an ordinary delete. This is not proof
versioning is enabled on staging; inspect first and never auto-enable it.
