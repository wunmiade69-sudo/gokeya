# 36a — Flutterwave adapter contract review — 6 December 2026

## Outcome and strict boundary

**LOCAL CONTRACT PASS, NOT PROVIDER/DEPLOYED APPROVAL.** Only the owned
`supabase/functions/_shared/payment/flutterwave.ts` adapter, new
`tool/test_flutterwave_adapter_contract.mjs`, and this report were changed in
the repository by this worker. No handler, browser, Auth, delivery, database,
configuration, registry, credential, or deployment change was performed.

All provider fetches in the tests are isolated synthetic functions. No payment
API call, real charge/refund, SQL/read/write, provider/dashboard mutation,
credential recovery, secret-file read, production operation, new payment/Auth
implementation, SDK installation, or dependency was used. The deleted temporary
Flutterwave keys and report 35's private files were not accessed. Public official
documentation was fetched without authentication. Evidence is stored separately:

`/tmp/opencode/gokeya-product-readiness-20261206/payment-worker/`

Staging identity remains **ychrpqszowkdaywtfmca**; it was not switched, queried or
modified by this worker. No remote state or deployed parity was reverified.

## Verified defects fixed in the existing adapter

| Boundary | Original reproducible defect | Local repair |
|---|---|---|
| Provider transport | All three operations had unbounded fetch/body reads and default redirect-following. | One existing-adapter request helper uses `AbortSignal.timeout(20_000)` and `redirect: 'error'`; the same signal covers JSON consumption. No automatic retry. |
| Successful response shape | Type assertions accepted malformed success/data objects; missing transaction identity/reference/currency/amount could be replaced with requested values, `NGN`, or zero. | Require an object success envelope/data; validate positive safe numeric IDs, nonblank reference/status, supported explicit currency, and positive exact minor-unit amounts. Never synthesize missing verification evidence. |
| Hosted checkout | Any truthy `data.link`, including an object or an off-provider/unsafe URL, was returned. A conflicting optional `tx_ref` was accepted. | Require a genuine HTTPS Flutterwave link without userinfo, nondefault port, control/whitespace or backslash ambiguity; match the existing browser/native host trust boundary. Preserve the exact confirmed `checkout-v2.dev-flutterwave.com` sandbox exception, not arbitrary dev hosts/subdomains. Reject conflicting optional reference/invalid optional ID. The documented link-only success response remains valid. |
| Payment identity | Returned transaction ID/reference were not required to match the verification request. Invalid runtime IDs could enter the path. | Validate request ID/reference before fetch and require the returned ID/reference to match. Accept canonical decimal numeric strings from the provider, not path fragments/coercible objects or unsafe numbers. |
| Money/currency | Negative, zero, coerced or unsafe verification amounts could be returned; sub-kobo precision was silently rounded. Lowercase input currency could be sent unnormalized. Refund int32 overflow was not refused. | Validate supported currency and normalize uppercase; retain existing whole-major-unit outbound restriction and int32 amount limit for checkout/refund. Parse provider decimal text directly into safe integer minor units, refusing nonzero sub-minor-unit precision. |
| Refund identity | A success envelope and any defined `data.id` could produce a usable refund, including `null`, objects, wrong capture or wrong amount. | Require a positive safe refund ID, matching original capture (`transaction_id` or documented `tx_id`; reject contradictory aliases), and exact requested `amount_refunded`. Validate currency when supplied. |
| Refund status honesty | Generic `succeeded`/`successful` were treated as final without support in the v3 refund contract; rejected/failed/unknown/missing states returned usable nonfinal results. | Final only for the five documented method-specific completed states. Bare `completed`, three method-specific pending states and `processing` remain nonfinal. Refuse failure/rejected/unknown/missing states instead of calling them accepted refunds. |

**Preserved:** the exported `flutterwaveFeeKobo` implementation/API is byte-for-byte
unchanged (verified by extracting/comparing the function from before/after
sources). Its actual `app_fee`/`merchant_fee`, alias fallback and zero precedence
continue to pass. Public adapter method/result types, whole-unit checkout
restriction, technical identifiers and valid hosted checkout behavior remain.

**Caller boundary:** `VerifyPaymentInput` contains no expected order amount or
currency. Those must still be compared with the server-stored order by the
existing caller/atomic application; the adapter does not invent them or adopt a
new overpayment policy. The v3 refund-initiation example omits currency, so
missing refund currency is not invented as provider evidence: the caller must
supply the original capture's recorded currency. An explicit returned currency
must agree. An adapter error after a POST, including a timeout or malformed
reply, is not proof that the provider performed no operation; reconcile before
any owner-authorized retry. No new retry/recovery mechanism was introduced.

## Current official provider research

Retrieved **6 December 2026, 16:08–16:19 UTC**. The Flutterwave pages below display
**Last updated 13 September 2026**. Exact fetched-byte SHA-256 values, retrieval
times and source URLs are in `official-sources.json` beside the saved Markdown.
One initial guessed refund-doc URL returned 404; the documented link was then
followed successfully. Public search returned HTTP 402, so official pages were
fetched directly; no provider API endpoint was called.

1. **v3 hosted checkout:** server POST `/v3/payments` supplies the unique
   `tx_ref`, major-unit amount, currency, customer and redirect URL; the response
   can contain only `data.link`. The return redirect is not proof of payment;
   verify on the server. Sources:
   `https://developer.flutterwave.com/docs/collections-inflow/flutterwave-standard`
   and `https://developer.flutterwave.com/api/charge/standard`.
2. **Verification:** GET `/v3/transactions/{id}/verify`; check successful status,
   original reference, expected currency and server-recorded amount before
   giving value. The guide allows amount greater than or equal to expected,
   whereas its checkout sample compares equality. GOKEYA's existing exact-order
   comparison is intentionally retained; no automatic overpayment refund is
   inferred. Source:
   `https://developer.flutterwave.com/docs/transaction-verification`.
3. **v3 webhook:** use the configured `verif-hash` header; do not substitute the
   different v4 authentication contract. Independently verify financial event
   assertions and handle duplicate deliveries. The guide states a 60-second
   response window and, if enabled, three retries 30 minutes apart; it also
   recommends background verification for missed notifications. Actual HTTPS
   delivery, configured hash and provider retries were not tested here. Source:
   `https://developer.flutterwave.com/docs/webhooks`.
4. **Refund initiation/finality:** POST
   `/v3/transactions/{original-capture-id}/refund` accepts `amount`/`comments`.
   Its response has a distinct refund `id`, capture `tx_id` and
   `amount_refunded`; initiation acceptance does not prove returned funds.
   `completed` means pending disbursement. Only `completed-bank-transfer`,
   `completed-momo`, `completed-mpgs`, `completed-offline`,
   `completed-preauth` are documented final success states. Pending/processing
   states remain nonfinal; rejected/failed/unknown are not promoted to success.
   Sources:
   `https://developer.flutterwave.com/docs/payment-operations/refunds` and
   `https://developer.flutterwave.com/api/transactions/transaction-refund`.
5. **Refund lookup:** the guide says GET `/v3/refunds/{refund-id}` uses initiation
   `data.id`. The reference heading/sample say refund ID while parameter prose
   incorrectly describes a transaction ID. The lookup can return a bare object
   with `transaction_id`, unlike initiation's wrapped `tx_id`. This review does
   not resolve report 35's actual sandbox `Not Found` responses or rewrite them
   as completion. Source:
   `https://developer.flutterwave.com/api/transactions/get-transaction-refunds`.
6. **Timeouts/unknown outcomes:** the provider guide describes a typical
   28-second upstream timeout and says to query the relevant operation before
   retrying a payment/refund after a timeout. The local 20-second deadline is
   an application safety bound, not a provider SLA or proof of failure. Source:
   `https://developer.flutterwave.com/docs/error-timeouts`.

Supabase skill, current `https://supabase.com/changelog.md` and
`https://supabase.com/docs/guides/functions/limits` were reviewed. The relevant
12 October 2026 TLS breaking-change notice was followed: older CBC-only clients
may be affected from 10 November 2026 at the earliest. This local adapter patch
does not upgrade SDKs or alter TLS/runtime/project settings. No schema/Auth
implementation was changed. Native Edge Function/runtime verification remains
a separate gate.

## GitHub-informed, independently authored work

Used the coordinator's already-retrieved official GitHub REST evidence:

- `research/github-repositories.json`, retrieved **6 December 2026,
  04:02:34 UTC**: **macrozheng/mall 85,094 stars**, highest **among six evaluated
  candidates**, not a claim to an exhaustive/global ranking. **medusajs/medusa
  37,652 stars** at that snapshot. Star counts do not prove payment correctness.
- `research/source-review.json`, retrieved **04:09:17 UTC**: mall's pinned
  `dcaa93b3150352e5044708d7211b5bed0af4509f` (15 September 2026) replaces the
  client-supplied payment total with the database order's amount. Idea reused:
  **server-stored money is authoritative**. The adapter continues to charge
  exactly the supplied server total and validate provider evidence; no Java or
  Alipay source was copied, and order/database architecture was not replaced.
- Medusa PR **18093**, merged **4 December 2026 at 22:55:24 UTC**, fixes canceled
  zero-amount collection aggregation and adds failing-before/passing-after tests.
  Idea reused: **non-success/canceled states must not contribute to paid/final
  totals; prove boundary corrections with negative regressions**. No Medusa
  code, state machine or SDK was copied. Its reported upstream test counts are
  not claimed as locally executed GOKEYA tests.

GitHub source links retained in the supplied evidence:
`https://github.com/macrozheng/mall/commit/dcaa93b3150352e5044708d7211b5bed0af4509f`
and `https://github.com/medusajs/medusa/pull/18093`.

## Executed local tests and before/after evidence

Node **22.23.5**, `node:module.stripTypeScriptTypes`, data-URI loading of actual
money/types source, and an isolated adapter factory execute the actual adapter
implementation. Imports/exports are resolved for the shim, not replaced with a
second adapter. No Deno, Dart, Flutter, adb or Gradle executable was found.

| Executed command/boundary | Actual result |
|---|---|
| New contract suite against preserved original, first 203 cases | **91 PASS / 112 FAIL**; `adapter-before-report.json`. |
| First adapter repair, initial 203 cases | **203/203 PASS**; `adapter-after-report.json`. |
| Four added decimal precision boundary cases against first repair | **206 PASS / 1 FAIL of 207**; `adapter-precision-before-report.json`. `90071992547409.90` incorrectly became `9007199254740991` instead of `9007199254740990` kobo. Preserve `flutterwave-precision-before.ts`. |
| Final identical 207-case suite against preserved original | **94 PASS / 113 FAIL**; `adapter-before-final-report.json`. |
| `node tool/test_flutterwave_adapter_contract.mjs`, final source | **207/207 PASS**, **0 FAIL**; `adapter-after-final-report.json`. |
| `node tool/test_flutterwave_handlers.mjs`, final adapter and coordinator's unchanged expanded harness | **36/36 PASS**, **0 FAIL**; `handlers-after-final-report.json`. |
| `node --check tool/test_flutterwave_adapter_contract.mjs` | **PASS**, exit 0. |
| Exact before/after comparison of `flutterwaveFeeKobo` function | **UNCHANGED**; `verification-summary.json`. |

Coverage includes valid production/sandbox link shapes, invalid host/protocol/
userinfo/port and response shapes, whole-unit/int32 restrictions, positive/safe
amounts and IDs, numeric strings, sub-kobo precision, reference/identity/
refund-amount/currency mismatches, missing fields, rejected/unknown/nonfinal/final
statuses, HTTP error, bad JSON, outage, no automatic retry, redirect refusal,
and stalled headers **and body** for all three adapter operations. Timeout tests
request the actual **20,000 ms** deadline but shorten only the injected test
timer. They do not wait for or measure an actual provider timeout.

The test harness initially failed to compile the exported adapter in a function
scope. Only the shim's export resolution was fixed before the first valid
baseline; that initial failure is preserved in `initial-harness-error.log` and
is not counted as an adapter test run. No failed evidence was erased. Repeating
the final suite against preserved original source establishes matching-case
before/after evidence without restoring or overwriting current source.

### SHA-256 source identity

| Artifact | SHA-256 |
|---|---|
| Original adapter, preserved `flutterwave-before.ts` | `3307869cb6c6b8a5ea4f7c4d0d9faf8c0898a0d894ab0d2716651fc582eea238` |
| Final adapter | `c99ef2a4b6d46a528411d3f8b3a0587f80aad87240206da62671f0f5d6efffdd` |
| New 207-case adapter contract suite | `fb8150f68e41279bd0011fd8d11c2303856a964eaf4b271e11e3c4d40f06b8d2` |
| Existing expanded handler suite executed | `091f8f3b6df0b78914ac1acc6d65f57cf021686b04f0418d603d52b4a79580f8` |
| Unchanged money source | `d6ab66e847012aea5bca3e60a258efd61ee90f11fdfb5e884518ead7bc492ec8` |
| Unchanged types source | `260a645160349e01513459a7c6322416cd55b6d81b742706ffca1dd9b65ce5d9` |

`verification-summary.json` also records hashes of the handlers executed and
report 35. `adapter.diff` preserves the exact adapter delta. Log and JSON
reports are under the new worker evidence root, never report 35's private root.

## Financial invariant and outstanding gates

The merchant-paid commission is unchanged: **₦10,000 customer product price,
₦500 merchant commission, ₦9,500 merchant product proceeds** before separately
disclosed provider fees. The adapter does not add a ₦500 customer surcharge,
change commission/delivery treatment, implement marketplace splitting, assume
merchant payouts, or alter the existing settlement/delivery clock.

Still **NOT VERIFIED / NOT AUTHORIZED** by this local work:

- Actual hosted-browser/HTTPS/Turnstile return, real provider-delivered webhook,
  authentication/retry behavior, missed-webhook reconciliation and application
  integration of the changed adapter on staging. The deployed/source mismatch
  documented in report 35 is not resolved by local tests. Owner-reviewed staging
  deployment remains a separate prerequisite; no deployment was attempted.
- Provider-confirmed final refunds, independent successful refund lookup,
  remaining partial refund, duplicate/unknown POST outcome resolution and real
  settlement timing. Prior accepted `pending-mpgs` replies and failed lookups
  remain exactly as report 35 records; this suite uses no recorded private replies.
- Production/provider enablement, real money, owner-approved provider account
  configuration, KYC/compliance, marketplace/submerchant/split/delayed settlement
  and payout eligibility, and merchant/customer contractual/legal approval.
  The existence of a provider API is not account capability or legal approval.
- Deno native runtime/type checking, Flutter/Dart tests, APK/signing/device and
  end-to-end native/payment behavior. TypeScript stripping is execution coverage,
  not a substitute for a native type-check/build.
- Whole-product/browser/security acceptance, the other workers' scopes and any
  unresolved gates in reports 28/34/35. No whole-app readiness, security/legal
  clearance, package rebuild, deployment or production release is claimed.
