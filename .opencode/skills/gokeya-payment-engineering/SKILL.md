---
name: gokeya-payment-engineering
description: Work on GOKEYA checkout, payment adapters, webhooks, commission, refunds, merchant suborders, payables and settlement with server-authoritative money rules and explicit activation gates.
---

# GOKEYA payment engineering

## Required context

Load `gokeya-marketplace-engineering` and `gokeya-security-and-privacy` for a payment change. For Supabase work load `supabase`; before authoring SQL, migrations, policies or SQL tests also load `supabase-postgres-best-practices`. For behavioral changes use TDD and the required five-axis review.

Read [project instructions](../../../AGENTS.md), [stack evidence](../../../docs/engineering/STACK.md), [payment architecture](../../../docs/ARCHITECTURE.md) and `docs/gokeya/27-payment-system.md`. Inspect the exact current functions, migrations and tests rather than treating historical documentation as live acceptance.

## Existing implementation boundaries

- The provider-independent engine is `supabase/functions/_shared/payment/`, including `registry.ts`, `capabilities.ts`, `types.ts`, `checkout.ts`, `money.ts`, `http.ts`, `flutterwave.ts` and `paystack.ts`.
- Preserve `create-payment`, the compatibility entry point `create-flutterwave-payment`, webhook verification, reconciliation and refund boundaries. Do not add a competing checkout or payment integration.
- Existing web payment modules and `lib/features/payments/` consume shared server status. A redirect, client callback, screenshot or model output is never proof of payment.

## Non-negotiable business rules

1. GOKEYA is a marketplace under GOKE, not an unauthorized escrow/custody service.
2. Preserve the existing **5% commission on the eligible discounted product subtotal** and its existing allocation/rounding implementation. Do not charge commission on separate delivery fees or invent a new commission base.
3. Processing fees are the merchant's responsibility. Do not silently shift fees to customers or silently estimate provider fees as verified costs.
4. Delivery charges remain separate. One customer checkout may produce several merchant suborders; preserve order-line, discount, commission, payable and refund ownership.
5. Backend verification of provider status, amount, currency and reference is required before financial state changes. Preserve NGN-only settlement unless an explicitly approved change says otherwise; no silent FX.
6. **48-hour eligibility after backend-verified delivery is not automatic payout.** Eligibility, transfer authorization and provider-confirmed transfer are different states. No automatic release, payout activation or custody claim.
7. Refund completion requires provider-confirmed evidence. Preserve complaint/refund controls, stock-restoration ownership and append-only financial evidence.

## Change procedure

- Freeze scope and invariants in the approved specification. AI foundation work must not modify these payment/commission/refund/settlement implementations.
- Check current official Flutterwave or Paystack documentation for the exact adapter API/version, signature verification and account capability. Provider documentation does not establish the merchant account's marketplace or payout authorization.
- Keep credentials server-side. Use dependency-injected fake HTTP/provider boundaries and synthetic identifiers. Never load local credential files into tests or send a real provider request merely to verify a mock adapter.
- Test forged and duplicate webhooks, amount/currency/reference mismatch, stale/out-of-order events, retries after unknown outcomes, concurrent checkout attempts, partial refunds and cross-merchant isolation.
- Use idempotency, atomic transitions and bounded retry rules; never retry an uncertain money movement blindly. Do not weaken Turnstile, JWT, ownership, MFA or webhook checks to make a test pass.
- Author only additive/reversible local migration proposals when authorized. Never replay the local migration directory onto a remote database or infer missing remote history. Rollback must not delete ledger or business data.

## Local checks

After inspecting the scripts' side effects, the existing offline checks include:

```sh
node tool/test_merchant_commission.mjs
node tool/test_payment_views.mjs
node tool/test_flutterwave_adapter_contract.mjs
node tool/test_flutterwave_handlers.mjs
```

These are local/source/mock checks, not sandbox payments, database/RLS execution or hosted acceptance. A payment-related task may require additional real SQL/runtime tests that remain blocked until the correct isolated environment is available.

## Approval gate

Live activation, provider credentials/configuration changes, real payment/refund/transfer calls, remote migrations and deployment require separate explicit owner approval. Loading this skill or passing mocks grants none of those permissions.
