# 27 — Provider-independent payments and settlement

**Status:** the shared payment backend and database regression coverage are implemented on staging. Focused client checks, the merchant Finance browser route, and a supplied 14-route customer/admin/payment CDP report are verified; payment-specific responsive/accessibility review, provider sandbox round trips, Android execution and production activation remain blocked. **No live provider or payout is enabled.**

**6 December TEST API addendum (supersedes the older no-provider-round-trip
statement):** report `35-flutterwave-sandbox-verification-20261206.md` records real
synthetic-card captures/verification, pending full/partial refund initiation and
independently confirmed preauthorization void. Refund lookup failed and remaining
partial refund was rejected; settlement/full application webhook/reconciliation
are not passed. Local host/fee/provider/atomicity fixes pass **30/30** source
cases; rollback-only staging accounting returned **28 records**, with **22/22**
monitored table fingerprints unchanged. Read-only inspection found deployed Edge
Functions behind local source; **no function was redeployed**. Providers stay
disabled/sandbox. Temporary supplied-key file was removed; keys may be revoked.

**4 December browser-audit addendum:** current human-style shopper/payment and merchant/staff
work is tracked in `docs/gokeya/28-human-staging-audit.md`. Local safety tests now explicitly
reject pending/unverified records as proof of payment and keep unpaid totals separate from
charged amounts. The test-only mock balance is synthetic browser interception, not a new
wallet or real provider accounting. The database evidence in this report remains dated
2 December: both currently available MCP connections identify another project, so privileged
staging checks were not rerun through them.

## Scope and evidence boundary

- Project: staging Supabase `ychrpqszowkdaywtfmca`. Payment migrations `0049`–`0063` are present in the staging migration history. Production was not changed.
- The staging database has 71 recorded migrations, 61 public tables, 108 public functions, 134 public RLS policies and 4 storage buckets (checked 2026-12-02).
- Provider rows for Flutterwave and Paystack are both disabled and marked `sandbox`. Paystack capabilities remain `awaiting_verification`; Flutterwave marketplace capabilities that need account-specific approval (subaccounts, split settlement, delayed payout and FX) also remain `awaiting_verification`.
- A successful database test does **not** mean the hosted provider checkout, a signed provider webhook, a real refund, or payout has been exercised. No sandbox credentials or Turnstile secret are configured.

## Architecture

Provider-specific adapters sit behind the shared TypeScript payment layer in `supabase/functions/_shared/payment/`. The customer-facing `create-payment` and retained `create-flutterwave-payment` entry points delegate to the shared checkout implementation. Flutterwave initiation, verification, webhook, reconciliation and refund functions remain provider-specific at the boundary; the database and customer-facing state do not trust browser-supplied prices or payment success.

Checkout identity is taken from the verified JWT. Product identity, current catalogue prices, merchant identity, coupons and the resulting money split are resolved server-side. Every checkout requires Turnstile, including native requests without an `Origin` header; a supplied origin must match the configured public HTTPS origin. The native client currently has no verified Turnstile flow and therefore must not be treated as checkout-ready.

Checkout idempotency is anchored by `payment_checkout_attempts` and its claim/complete/fail functions. The database creates the order, line items, per-merchant suborders, commission, payable, ledger rows, payment intent and payment attempt transactionally. Retries replay an already completed provider link rather than creating another charge. Provider webhook processing uses an idempotent claim/complete/release lifecycle; stale in-progress claims may be recovered, and failed processing can be retried.

`apply_verified_payment(...)` checks the recorded amount and currency against provider data before changing state. A mismatch is recorded for reconciliation and does not mark the order paid. A late failed event cannot downgrade a successful payment. Coupon redemption is part of the verified-payment transaction. Payment status is returned by `get_order_payment_status(p_public_reference, p_customer_phone)`; the follow-up migration `0063_payment_status_pending_intent.sql` fixes pending intents being displayed as `awaiting` instead of `processing`, without making a pending payment receipt-eligible.

## Money and settlement rules

- Values are integer minor units (kobo). Payment and settlement currencies are explicit. Exchange rates are recorded as numeric rates only when actually used; there is no silent conversion. The supported settlement currency is currently NGN; unsupported settlement currencies are rejected.
- The 500-basis-point platform commission is calculated on the eligible discounted product subtotal, never delivery. For a multi-store basket, each merchant gets a suborder and its own calculation.
- Discount funding is explicit. A merchant-funded discount reduces that store's proceeds. A platform-funded discount is reimbursed on the platform side and does not reduce store proceeds. An ambiguous joint funding split is refused.
- The worked fixture is: product subtotal NGN 35,000 + delivery NGN 3,500 − explicit discounts NGN 3,000 = customer charge NGN 35,500; commission NGN 1,700; merchant proceeds NGN 15,300 and NGN 20,500. The same basket without discounts is NGN 38,500.
- Actual processing fees are recorded only when reported by the provider and are borne by the merchant. The system does not estimate fees.
- Delivery must be backend-verified. A payable moves through `awaiting_delivery`, `waiting_period`, `eligible`, `on_hold`, `payout_processing`, `paid` or `reversed`; the waiting period is 48 hours after verified delivery. Eligibility is not a payout, escrow, or transfer. Provider-supported marketplace settlement, reserves and payout arrangements remain unverified, so payouts remain disabled.
- Refund requests are not shown as completed until provider confirmation. Full, partial and item refunds are tracked; cumulative settled refunds determine whether the captured amount has been fully refunded. Item lines are validated against the order, currency follows the payment, and stock restoration is performed in the database.

## Data access and safeguards

Migration `0062_payment_privilege_hardening.sql` removes default public grants on `payment_intents`, `refunds`, `payment_checkout_attempts` and `refund_items`. Authenticated reads use safe columns and row-scoped policies; raw provider payloads and customer payment links are not client-readable. Checkout-attempt state and payment/webhook transition functions are server-only. Staff operations remain subject to backend staff/MFA checks. Financial ledger entries are append-only for normal operations; corrections use reversal entries.

The provider admin controls may only describe evidence-backed capability states (`confirmed`, `unsupported`, `awaiting_verification`). Turning a provider off blocks new transactions and does not rewrite existing payment or refund state. No credential, provider approval, marketplace agreement, payout capability or legal approval is implied by the code or SQL tests.

## Client-surface review and local regressions

- Browser payment views escape dynamic text, constrain status-tone classes, and only continue to a validated HTTPS link on a known provider domain. Stored checkout links are revalidated before use. Native link validation also rejects unknown providers, credentials and non-standard ports.
- Web receipts mask provider transaction references. Flutter payment status/receipt navigation keeps the checkout phone in in-memory arguments rather than a URL; Flutter behavior is still uncompiled and untested in this environment.
- Merchant Finance now reads the backend summary field `processing_fees_kobo`; its signed breakdown shows discounts, commission, processing fees and refund adjustments as deductions. The focused test `node tool/test_merchant_finance.mjs` passes.
- The complete isolated browser suite passed **19/19 on 2 December 2026**, including the voucher flow (**39/39, 0 skips**) and customer/merchant/staff Back/Forward navigation. The voucher checkout option and submission are mocked/intercepted in-browser; no order or payment is created and no provider is contacted. The test’s source assertions now follow the shared provider-independent checkout and transactional coupon validation.
- `node tool/test_payment_views.mjs`, `node tool/website_smoke_test.mjs`, and `tool/run_test_suite.sh test_portal_back_navigation` passed. The portal suite passed 50/50 on attempt 2 after a Chromium startup failure on attempt 1; it verifies Finance navigation but is not a provider-payment journey. The general customer responsive check passed at 390×844 and does not cover payment routes.
- A supplied CDP execution report records 14 customer, payment, admin and Finance routes rendered without JavaScript errors, including checkout totals/disabled-provider messaging, the exact receipt heading and all admin payment panels. The temporary probe was removed, so its detailed command is not retained in this checkout. Neither this route probe nor the SQL tests performed a provider hand-off.
- JavaScript syntax checks and Python compile checks passed for the touched files. No Flutter, Dart or Android tooling is available.

## Staging SQL verification (2026-12-02)

| Test | Result | Evidence |
|---|---|---|
| Existing architecture/settlement suite | **47 assertions passed + cleanup proof** | `supabase/tests/0049_payment_architecture_test.sql` rerun after migration `0062` and again after `0063` |
| Checkout/state/refund/status/access suite | **All result rows passed; 3 fixture-cleanup proofs** | `supabase/tests/0058_payment_checkout_atomicity_test.sql` |
| New pending-status regression | First reproduced as `awaiting`; passed as `processing` after `0063` | Part 2, check `O0` in the saved SQL suite |
| Data/API state after tests | **0 payment intents, 0 test orders/users, 0 enabled providers** | Staging read-only verification query after the test runs |

The new suite checks checkout claims; multi-merchant accounting and discounts; server-derived prices; successful, late-failed and mismatched provider results; webhook deduplication, stale-claim recovery and retry; authorised item refunds and currency; exact stock restoration; cumulative refund state; phone-scoped customer status; safe-column access and server-only operations.

These are database-level staging tests. The focused client checks above do not replace payment-specific browser tests, provider sandbox verification, webhook signature delivery, PDF/print/share checks, Android build/device tests, or viewport coverage.

## Remaining launch gates

1. Configure sandbox-only Flutterwave credentials, webhook hash, Turnstile site/secret keys and HTTPS public origin; verify initiation, signature rejection, duplicate delivery, amount/currency mismatch, reconciliation and provider-confirmed full/partial/item refunds end-to-end.
2. Obtain written account-specific approval for any Flutterwave marketplace/subaccount/split/payout/hold/FX capability before describing or enabling it. Keep Paystack unverified until its own evidence is reviewed.
3. Finish payment-specific responsive/accessibility testing of customer checkout, status/history/receipt and admin payment/provider surfaces; verify receipt text is exactly **Payment Receipt** and is based only on verified records. The merchant Finance key/sign regression and route rendering are verified, but its full responsive/data-backed coverage remains outstanding.
4. Complete Flutter dependency resolution, static analysis, widget tests, Android build and device testing on an owner-approved machine. The repository has no Android platform runner and the environment lacks Flutter/Dart/Android tools; native Turnstile is currently unavailable.
5. Obtain owner approval for legal/compliance language, provider terms, production promotion and any future live-payment activation. Production, payouts, DNS and deployment remain out of scope without explicit approval.

**Release posture: NO-GO for production or live payments.**
