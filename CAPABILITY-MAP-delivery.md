# Capability map: GOKEYA single-store web delivery completion

## Status and authority

- Recorded: 8 December 2026, branch `feat/gokeya-ai-phase1`.
- The owner approved the proposed three-module scope and isolated staging test
<<<<<<< HEAD
  setup with: “yes i approve so the work will be outstanding”.
=======
  setup with: "yes i approve so the work will be outstanding".
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
- This records approval of the preceding single-store web proposal. Multi-store
  shipment-specific completion and Android/physical-device acceptance remain
  outstanding; they are not silently included in implementation.
- Each module still requires its specification, plan and task review gates.
  Approval of this map is not approval of an unspecified backend migration,
  scheduler installation, dependency, deployment or financial action.

## Approved module boundaries

| Module id | Responsibility | Depends on |
|---|---|---|
| `delivery-web-completion` | Reproduce and narrowly close gaps in the existing single-store customer → merchant → courier web flow, preserving verified handoff, cancellation and privacy controls. | Existing delivery backend |
| `delivery-location-retention` | Verify current scheduling of the existing service-only 24-hour GPS cleanup helper; specify a narrowly scoped remedy if missing. Applying a backend/scheduler change requires separate approval. | Existing retention helper |
| `delivery-journey-acceptance` | Fresh actual-login and role-handoff staging/browser acceptance, negative authorization/privacy cases, guarded cleanup and remaining-work report. | `delivery-web-completion`; retention verification from `delivery-location-retention` |

Build order: `delivery-web-completion` → `delivery-location-retention` →
`delivery-journey-acceptance`. A missing retention schedule remains an explicit
acceptance blocker; running a functional journey does not waive it.

## Specification index

| Module id | Specification | Status |
|---|---|---|
| `delivery-web-completion` | [SPEC-delivery-web-completion.md](SPEC-delivery-web-completion.md) | Local T0–T6 complete under approved [plan](tasks/delivery/plan.md)/[tasks](tasks/delivery/todo.md); 191/191 focused tests, 12 syntax checks; [handover](docs/gokeya/45-delivery-web-completion-20261208.md) awaits owner module review |
| `delivery-location-retention` | [SPEC-delivery-location-retention.md](SPEC-delivery-location-retention.md) | R1 blocked: approved project reported `INACTIVE`, SQL/advisors unavailable; no scheduler/migration approved, no retention evidence. See [report 46](docs/gokeya/46-delivery-harness-local-20261220.md) |
| `delivery-journey-acceptance` | [SPEC-delivery-journey-acceptance.md](SPEC-delivery-journey-acceptance.md) | P0 and J1–J6 local harness complete: 191/191 retained + 52/52 focused + 7/7 Python + 10/10 syntax, 23/23 final checks. J7 exact setup/cleanup review and J8–J10 staging acceptance not started |

## Environment and test boundary

- Existing local website on port 8788 and separate merchant workspace on 8789;
  courier remains in the existing website. No framework or identity replacement.
- Only the existing staging backend
  `https://ychrpqszowkdaywtfmca.supabase.co`; freshly verify the primary connector
  URL before remote inspection or fixture operations and stop on mismatch.
- Isolated, run-scoped synthetic customer/merchant/courier accounts and orders;
  a synthetic MFA staff reviewer only where existing KYC review requires one.
  No use or alteration of real customer/merchant orders or real-person documents.
- Synthetic prepaid orders, identity images and GPS are explicitly test fixtures,
  not evidence of checkout/provider payment, independent identity verification,
  physical delivery or handset GPS.
- Detailed setup, side-effect review, allowed endpoints, redaction, guarded
  Storage/database/Auth cleanup and independent baseline comparison must be
  reviewed before staging execution. Fixture permission is not general schema,
  Auth-configuration, messaging or financial permission.

## Deferred and prohibited

- Outstanding: multi-store shipment-specific delivery completion; native courier
  functionality, APK builds and Android/physical-device acceptance; physical GPS
  permission/background acceptance; real-person identity verification.
- No production inspection/mutation, deployment, DNS/domain changes, new database
  or authentication system, passkey activation, provider activation, real messages,
  live payment/payout/refund, paid calls or changes to commerce calculations.
- Preserve the existing AI `CAPABILITY-MAP.md`, `SPEC-ai-*.md`, `tasks/plan.md`
  and `tasks/todo.md`. Delivery planning artifacts, when approved, belong under
  `tasks/delivery/`; this document does not create or approve those plans.

## Evidence boundary

The specification/planning turns changed documents only. After plan/task approval,
T0–T6 repaired merchant selector/handoff, customer reveal and courier confirmation/
history response/lifecycle failure paths, with retained RED/GREEN and private-copy
mutation/recovery evidence. Final isolated local evidence: **191/191** actual-source
synthetic tests and **12** syntax checks; see delivery task records/report 45.
No remote inspection, fixture operation, browser journey, backend change,
deployment or build occurred. Final owner module review and later retention/
actual-login acceptance execution remain outstanding. The remaining specifications
are now persisted following the owner's acceptance; the newly written detailed
plan/task/safety package awaits review. This preparation changed documents only,
not application/test code or hosted resources. The 6 December reports remain historical:
[journey report](docs/gokeya/34-delivery-journey-verification-20261206.md) and
[role matrix](docs/gokeya/36b-delivery-role-integration-20261206.md).
