# Spec: delivery-web-completion

## Status and assumptions

- Date: 8 December 2026.
<<<<<<< HEAD
- Status: **Specification approved** by the owner's “yes approved all” on
  8 December 2026. The owner subsequently approved the plan/tasks with “approved”.
=======
- Status: **Specification approved** by the owner's "yes approved all" on
  8 December 2026. The owner subsequently approved the plan/tasks with "approved".
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  Checkpoint A accepted; defined local T0–T6 complete under the owner's continued
  approval. Final **191/191** focused tests and **12** syntax checks pass;
  [local handover](docs/gokeya/45-delivery-web-completion-20261208.md) awaits owner
  review. This is not fresh staging/browser or delivery-system acceptance.
- Approved parent scope: [CAPABILITY-MAP-delivery.md](CAPABILITY-MAP-delivery.md).
- This spec covers the first module only. Retention scheduling and the final
  staging journey have separate module gates; neither is certified by this spec.
- Assumptions confirmed by the approved scope: existing vanilla web applications,
  single-store shopper bags, existing shared Auth/backend, synthetic prepaid test
  orders, no deployment or live payments. Multi-store/native/device work remains
  outstanding rather than being labelled complete.
- Existing features may already satisfy requirements. Add behavioral evidence
  and repair reproduced defects only; do not manufacture a rewrite to fill scope.

## Objective

Make the existing single-store web delivery workflow ready for fresh integration
acceptance across the customer, merchant and assigned courier. Preserve one
shared order/suborder/assignment lifecycle and existing server authority.

The first module delivers locally verified, narrowly scoped fixes and regression
coverage. The later `delivery-journey-acceptance` module proves the approved
synthetic staging journey through actual login forms. Local completion alone is
not whole-system, provider, device or release acceptance.

## Tech stack and compatibility

- `web/`: vanilla JavaScript ES modules, existing SPA/router and Pages Functions.
- `merchant-dashboard/`: existing separate SPA/origin and authenticated transport.
- Courier workspace: existing `/courier` and `/courier/dashboard` website routes.
- Existing Supabase Auth, REST/RPC, RLS and private Storage remain authoritative;
  no new SDK, service, session store or second delivery/OTP implementation.
- Node executable checked this turn: `v22.23.5`; built-in `node:test`, assert and
  existing VM/fake DOM patterns. No test package installation is proposed.
- Both web manifests declare Wrangler `^4.168.0`; the dated stack audit records
  web lockfile `4.168.0`. Pages scripts retain compatibility date `2026-11-26`.
  This module proposes no Wrangler/runtime API change or packaging migration.
- Exact hosted schema/function parity is unverified in this task. Before any
  API/platform-sensitive implementation, inspect the relevant installed/locked
  generation, retrieve current official task-specific docs/changelog and record
  retrieval date/compatibility. No remote API research or runtime claim is implied
  by this documentation-only turn.

## Functional requirements and interfaces

### Merchant preparation and assignment

1. Existing paid delivery orders can be accepted, prepared and marked ready using
   `merchant_update_order_status(p_order_id, p_next_status, p_reason)`.
2. Existing eligible transitions and server rejection remain authoritative;
   frontend code cannot patch payment status or directly set `delivered`.
3. Existing courier discovery/selection uses `merchant_find_couriers` and
   `merchant_assign_courier`. Only approved, freshly available, eligible couriers
   are selectable. Busy/expired/unapproved/duplicate assignment refusals must be
   understandable and must not display a false success.
4. Keep the existing parent-order/single-store inference. Do not pass an invented
   shipment id, expand bags, or bypass ambiguous/mismatched shipment refusal.

### Courier handoffs

5. The assigned approved courier sees the same persisted job and can advance only
   through `accepted` → `package_collected` → `on_the_way` → `arriving` using
   `courier_update_milestone(p_assignment_id, p_milestone)`.
6. Collection requires the existing ready shipment state. The courier cannot
   self-confirm delivery, skip a required milestone, operate another courier's
   assignment, or continue a cancelled/completed assignment.
7. Signing out, changing actor, navigating away or hiding the page must retain
   existing capture-stop/request-lifecycle protections; stale async responses
   cannot repopulate another actor's private workspace.

### Customer tracking and verified receipt

8. Existing customer tracking delegates to authenticated `get_delivery_tracking`
   by order id/reference. Public reference/phone lookup is not GPS authorization.
9. Milestones/timestamps reflect server records; no invented street route, ETA,
   courier movement or confirmation. Errors must not look like a successful empty
   assignment list.
10. Only the signed-in owning customer can reveal the existing order-scoped code
    using `customer_get_delivery_otp(p_order_id)` in an eligible shipping state.
    Retain the actual rendered order id and escape untrusted output.
11. Only the owning merchant can submit that code to
    `merchant_confirm_delivery_otp(p_order_id, p_otp)`. Invalid, locked, expired,
    reused or wrong-order codes cannot appear successful. Existing regeneration
    uses `merchant_regenerate_delivery_otp`; it is not an email/SMS delivery claim.
12. Verified completion must remain the existing atomic backend path: confirmed
    order, matching store shipment and assignment reach their terminal state;
    location access ends. Reuse existing waiting-period behavior without changing
    commission, money allocation, refunds, settlement or payout initiation.
    Staff override remains a distinct MFA/capability/reason-checked path, not a
    workaround for a broken merchant/customer flow.

### Cancellation, recovery and privacy

13. Existing authorized cancellation is terminal, hides recipient/location detail
    according to backend contracts and blocks further active courier operations.
14. Pending actions prevent accidental duplicate UI submission. On timeout or
    ambiguous mutation outcome, tell the user to refresh/reconcile before retry;
    do not automatically replay stateful assignment, code or milestone actions.
15. GPS remains optional, explicit-consent and foreground-only. Denied permission
    cannot prevent non-location delivery milestones. No precise coordinates in
    browser persistence or public lookup; no automatic external map request.
16. Preserve post-collection customer/merchant visibility and stale/revoked/
    terminal hiding. Local capture stopping and confirmed server revocation are
    distinct; failed revocation must remain visible and retryable. Two-minute
    visibility expiry must never be represented as physical record deletion.

## Project structure and change boundaries

| Area | Existing files / purpose |
|---|---|
| Merchant controls | `merchant-dashboard/app.js`, `merchant-dashboard/courier-selector.js` |
| Courier transport/workspace | `web/courier-api.js`, `web/courier-portal.js` |
| Tracking/location lifecycle | `web/courier-tracking.js`, `web/courier-location.js` |
| Customer receipt and entry points | `web/customer-dashboard.js`, existing route wiring in `web/app.js` |
| Focused local regression | `tool/test_delivery_role_contract.mjs`, `tool/test_courier_helpers.mjs`, `tool/test_customer_delivery_code.mjs` |
| Later acceptance harness | `tool/test_delivery_journey_staging.mjs`, `tool/delivery_journey_fixture.py`, `tool/cleanup_delivery_journey_storage.mjs`, `tool/run_test_suite.sh` |
| Authority reference, not approved edits | Existing delivery migrations/RPCs, RLS and Storage policies in `supabase/` |
| Handover | New delivery report under `docs/gokeya/`; relevant canonical status/test/issue docs when facts change |

These are investigation boundaries, not permission to edit every listed file.
The later reviewed plan must name exact small-slice files and tests. Preserve
existing uncommitted AI, merchant-header, skill and Auth work; no blanket reset,
cleanup or staging. Reserve `tasks/delivery/` for later planning rather than
overwriting the unrelated AI plan/task documents.

## Commands

Run from repository root unless noted. Commands are proposed verification entry
points, **not results from this turn**. Reinspect full scripts before execution.

```sh
node --test tool/test_delivery_role_contract.mjs
node --test tool/test_courier_helpers.mjs
node --test tool/test_customer_delivery_code.mjs
node --check merchant-dashboard/app.js
node --check merchant-dashboard/courier-selector.js
node --check web/courier-api.js
node --check web/courier-portal.js
node --check web/courier-tracking.js
node --check web/courier-location.js
node --check web/customer-dashboard.js
```

Use a sanitized credential-free environment and verified egress denial for mock
execution. The plan must identify a supported isolation mechanism; if unavailable,
report blocked isolation instead of relabelling an ordinary local run network-denied.
Any changed route/module needs its additional focused syntax/regression command.

Existing local dev command: `node dev-server.mjs`, separately with working
directory `web/` (8788) or `merchant-dashboard/` (8789). These servers can contact
staging; a loopback URL does not establish offline scope.

The staging runner is deliberately not an execution command for this first module.
Its detailed fixture manifest, real-login adaptation, serialization, setup and
cleanup protocol belong to the later acceptance specification/plan. Never run a
glob of all `tool/test_*.mjs` or the whole runner as an offline regression.

## Code style

Retain existing ES-module, small-function and injected-transport patterns. For
example, this is the current false/null mutation guard in `web/courier-api.js`:

```js
async mutate(name, params = {}, options = {}) {
  const result = await rpc(name, params, options);
  if (result === false || result === null) throw new Error('The server did not confirm this change. Refresh to check its result before trying again.');
  return result;
},
```

Use existing escaping/helpers, descriptive error messages, bounded requests and
teardown patterns. Do not create frontend authorization or duplicate backend
business logic. Preserve technical names/session keys and approved brand styling;
this is not a visual redesign or authentication repair.

## Testing strategy

- Establish a fresh focused baseline, retaining failures separately from historical
  results. Existing 6 December counts are not current results.
- For each reproduced behavioral defect: actual-source failing regression → minimal
  fix → focused pass → relevant local regressions. If no defect reproduces, record
  existing behavior and coverage rather than altering working source.
- Exercise real handlers/helpers with fake transports, DOM, GPS and deterministic
  clocks. Assert requests, visible state and non-occurrence of forbidden effects;
  source-regex tests alone do not prove behavior or server authorization.
- Cover cancellation/terminal actions, skipped milestones, unavailable couriers,
  false/null/malformed responses, timeout/recovery, actor-change/navigation races,
  code error states, denied GPS, stale samples and failed revocation. At exact
  freshness boundaries test the limit and ±1; keep current server/client contracts.
- Use unrelated customer, merchant and courier actors in negative contracts.
  For ambiguous multi-store data assert refusal, not a new completion workflow.
- Demonstrate test effectiveness with a deliberate relevant condition mutation,
  focused failure, exact restoration of that mutation and recovery run.
<<<<<<< HEAD
=======

## Testing strategy (continued)

>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
- Local tests cannot prove current RLS/grants, actual login forms, uploaded document
  privacy or hosted atomicity. Carry those checks to the later real staging module;
  do not seed sessions and claim login-form coverage.
- Review correctness, readability, architecture, security and performance. Escaped
  output, teardown/poll bounds, tenant/privacy boundaries and missing evidence are
  required review items; unresolved Critical/Required findings block acceptance.

## Boundaries

**Always:** preserve server ownership/role/MFA enforcement; review only explicit
paths; protect passwords/tokens/OTPs/KYC/GPS in evidence; report exact commands,
failures and limitations; preserve ordinary password/Google Auth and closed
passkey rollout; finish the specification review before planning.

**Ask first:** backend schema/RPC/RLS/grant changes, scheduling/cleanup installation,
new dependencies/tools, changes to provider/Auth configuration, expanding delivery
scope or fixing unrelated defects. A backend defect found during this module is a
blocker/proposal, not permission to patch staging.

**Never:** production/deployment/DNS changes; real-person fixture processing;
real messages; provider activation/live money/payouts; changed 5% commission or
48-hour eligibility rules; relaxed multi-store refusal; new identity/database;
native replacement; invented test or physical-device results. No remote or fixture
operation occurs during this first-module specification turn.

## Success criteria and handoff

1. Each in-scope requirement has traceable actual-source coverage or an explicit
   hosted-only acceptance case; no local test is substituted for remote evidence.
2. Every implementation change has a retained meaningful failing-before/passing-
   after regression, relevant syntax/regression results and security review.
3. Any discovered backend defect stops the affected slice for a separately approved
   remedy; no unresolved blocker is hidden behind a passing mock suite.
4. Existing authentication, single-store bags, shared delivery records, commerce
   rules and unrelated working-tree changes are preserved.
5. Handover lists exact files/commands/exits/evidence, failures, security findings,
   limitations and non-destructive rollback limited to this module's own edits.
6. Retention inspection and final real-login staging acceptance remain next modules.
<<<<<<< HEAD
   Completion wording is “locally verified single-store web module”, not “delivery
   production-ready”. Multi-store, device/native, provider and operational gates
=======
   Completion wording is "locally verified single-store web module", not "delivery
   production-ready". Multi-store, device/native, provider and operational gates
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
   remain individually visible.

## Open decisions and next approval

- No remaining product-scope question blocks review of this first-module spec.
- Owner approval of this document and the separate plan/tasks is recorded above.
  The next gate is final local-module review, then separate retention spec; see
  [implementation plan](tasks/delivery/plan.md) and [tasks](tasks/delivery/todo.md).
- The later retention module must establish hosted scheduling facts before proposing
  a remedy. No scheduler install is authorized here.
- The later acceptance module must define exact test accounts/fixtures and guarded
  cleanup under the already approved synthetic staging boundary. Freshly verify
  the primary project URL immediately before any such remote operation; stop on
  mismatch without switching connectors/projects.

## Source evidence used for this draft

- `docs/ARCHITECTURE.md`, delivery/shared-authority sections.
- `docs/engineering/STACK.md` and `docs/engineering/SKILL_TASK_MAP.md`.
- `docs/gokeya/34-delivery-journey-verification-20261206.md` (historical journey).
- `docs/gokeya/36b-delivery-role-integration-20261206.md` (historical role matrix).
- Current merchant dialog, courier transport, tracking/location modules and focused
  test source inspected locally on 8 December. No application test or remote check
  was executed for this draft.
