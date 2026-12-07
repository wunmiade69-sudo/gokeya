# 35 — Flutterwave TEST API verification — 6 December 2026

## Outcome and safety

**PARTIAL PASS; not a deployed checkout or production approval.** Owner-supplied
TEST credentials were used only against the existing Flutterwave v3 integration.
Two synthetic-card captures, independent capture/reference verification, full
and partial refund initiation, and an uncaptured preauthorization void were
actually requested. Refund settlement could not be independently confirmed.

All credential-using work ended at **03:33:17 UTC**. The external temporary
credential file was removed at **03:36:55 UTC**, after an exact-value scan of
**656** repository/config/non-private evidence files found no supplied key.
**The owner can revoke the supplied TEST keys now.** Chat/tool history cannot
be erased by removing that file, so rotation remains necessary.

No credentials were installed as Supabase secrets. No provider was enabled,
no webhook dashboard or DNS was changed, and no payment function or website was
deployed. No production, payout, marketplace-split, subaccount or live-payment
operation was performed. Direct-card/preauthorization requests were isolated
sandbox fixtures, not another application payment implementation.

## Actual provider evidence

Run: `a0c93ff5-7e24-4d29-b80b-12a8a289025d`.
Evidence root: `/tmp/opencode/gokeya-flutterwave-sandbox-20261206/`.
Raw provider replies and state remain in its private directory, outside sources
and the source archive. Supplied credential values are never reproduced here.

| Executed phase | Result | Actual boundary |
|---|---|---|
| Read-only authentication | HTTP 200, success | Unique nonexistent reference; no transaction modified. |
| Hosted initiation, 03:10:12–03:10:16 UTC | **2/3 checks**, API HTTP 200 | Actual application adapter returned a checkout URL. Initial host assertion failed because the API returned `checkout-v2.dev-flutterwave.com`. A separate execution of the actual browser validator reproduced rejection. No hosted checkout was completed in a browser. |
| Captures/verification, 03:11:17–03:11:29 UTC | **7/7 PASS** | Two synthetic-card **NGN1,000** captures; actual adapter verifies amount/currency/reference/transaction identity; by-reference missed-webhook lookups find those captures; insufficient-funds card is refused. |
| Refund initiation, 03:11:38–03:12:02 UTC | **4/4 PASS** | Actual adapter requested **NGN1,000 full** and **NGN400 partial** refunds. Each returned an ID and `pending-mpgs`, correctly not final. Acceptance is not proof of returned funds. |
| Refund lookup | **0/2**, retained failures | Both documented single-refund lookups returned HTTP 400, `Not Found`. |
| Bounded refund diagnostics | **0/2**, retained failures | Transaction-ID alternative and refund-reference/date/currency-filtered listing did not independently find the accepted refunds. No automatic mutation retry. |
| Remaining partial refund | **0/1**, retained rejection | One **NGN600** request against only this run's NGN1,000 capture was rejected, HTTP 400, `Some error occured`. The initial NGN400 initiation is not rewritten as a successful full refund. Consumed marker remains; do not replay. |
| Preauthorization/void | **2/2 PASS** | Synthetic-card hold, not a captured sale; provider accepted void/reversal and returned `voided`. This is not proof of production account capability or a new application preauthorization feature. |
| Final read-only audit, 03:33:15–03:33:17 UTC | **3/3 PASS** | Updated actual adapter still verifies both original captures and records each reported `app_fee` as **1,400 kobo**; independent transaction lookup confirms the hold remains `voided`. No further refund polling. |

All phase failures remain in their original reports. There is no combined
"all sandbox tests passed" claim. Every phase has an exclusive consumed marker;
an interrupted or rejected mutation must not be replayed by removing its marker.
The rejected remainder's private state is annotated `response-rejected-do-not-retry`.

## Reproduced defects and local repairs

1. **Sandbox checkout host rejected on both clients.** Browser and Dart source
   now accept only the exact additional host `checkout-v2.dev-flutterwave.com`.
   Other `dev-flutterwave.com` hosts/subdomains, HTTP, userinfo, nonstandard
   ports, lookalikes and other providers remain refused. Browser regressions and
   session-link tests pass. Matching Flutter tests were added but could not run:
   neither Flutter nor Dart is installed.
2. **Reported provider fee silently zeroed.** Recorded verification replies
   contain `app_fee: 14`, `merchant_fee: 0`; old code read only `fees/commission`
   and produced zero. One shared helper now reads the actual fields, keeps
   legacy aliases only as fallback, avoids alias double-counting, and refuses
   negative/nonfinite/unsafe fees. Adapter, webhook and reconciliation share it.
   No VAT, exchange rate, settlement amount or fee is inferred from a difference.
3. **Payment reconciliation non-atomic and not provider-scoped.** Local code
   filters Flutterwave intents, verifies transaction identity/reference/amount/
   currency/order total, and calls existing `apply_verified_payment` instead of
   separately updating the intent, order and event. A refused/failed atomic
   application does not report verified success or trigger success side effects.
   Mismatch-only writes are guarded against already-settled intents.
4. **Webhook candidate and side-effect safety.** Local source filters provider
   candidates, does not reuse an intent bound to another transaction, validates
   returned transaction identity/order currency/total, and skips financial side
   effects when atomic application is refused. Existing claim/release/retry
   behavior is preserved.
5. **Refund reconciliation not provider/identity-bound.** Local source filters
   through the existing payment-intent relationship, validates refund ID,
   original capture ID, amount and recorded currency, and retains the existing
   cumulative refund/stock helpers. A pending or missing refund is never settled
   merely because the request was accepted. The provider lookup failure remains
   unresolved; the code does not guess a replacement endpoint or settlement.
6. **Release scanners missed actual key shapes.** Both independent scanners now
   recognize hyphenated, underscored and unseparated TEST secret/encryption-key
   shapes. **10/10 synthetic-only regression checks** pass.

## Executed source and database regressions

- `tool/test_flutterwave_handlers.mjs` executes actual TypeScript handler sources
  under a Node shim with in-memory Supabase responses and recorded provider
  replies. No network is allowed. **Before: 17/30; after: 30/30 PASS.** Coverage:
  authentication/method gates, provider isolation, fee fields, by-reference
  recovery, amount/currency/reference/ID mismatches, outages, atomic failure and
  no-op, webhook replay/release, pending/missing/mismatched refunds and cumulative
  refund completion. This is not a deployed-handler/real-webhook test.
- Actual staging project identity was reverified as
  `https://ychrpqszowkdaywtfmca.supabase.co` before SQL work.
  Existing `supabase/tests/0058_payment_checkout_atomicity_test.sql` ran inside
  **BEGIN/ROLLBACK**, with synthetic fixtures and a statement timeout.
  **28 successful result records**, including **three cleanup records**, cover
  atomic checkout/payment, no settled downgrade, mismatch refusal, claim/replay,
  item/cumulative refunds, stock arithmetic, public-status isolation and
  service-only grants. Grouped records such as M1–M5 are not counted as extra
  individually returned rows.
- Before/after comparison of **22 monitored table fingerprints/counts: 22/22
  unchanged**, including Auth users/profiles, orders/products/stock, providers,
  payment/refund/ledger/payables and webhook records. This boundary is only this
  rollback test, not the earlier delivery/Auth regression boundary in report 34.
- Fresh local batch: **11 commands PASS, zero FAIL; one Flutter command BLOCKED**.
  Seven established source-contract suites pass, plus payment views, merchant
  Finance, the 30-case handler suite and the 10-case release guard suite.
  Recursive JavaScript syntax: **92/92 PASS**. Node's TypeScript stripping is
  execution coverage, not Deno/TypeScript static type checking.

## Source versus deployed boundary — important

Read-only `get_edge_function` inspection found staging payment reconciliation
**version 2**, refund reconciliation **version 2**, and webhook **version 3**
behind current local source. The deployed payment reconciler still uses separate
intent/order writes; the deployed refund worker still has the old single-refund
full-refund comparison and undefined `stock_quantity`; the deployed webhook uses
the older pre-marking/separate-write flow. **These functions were not redeployed.**
Database regression success does not prove those older deployed handlers safe.
An owner-reviewed staging function deployment and real HTTPS checkout/webhook/
reconciliation/refund confirmation remain necessary before activation.

Both registry providers were rechecked **disabled, sandbox**. Commission remains
**500 basis points on eligible product subtotal, never delivery**; NGN remains
the settlement currency and the 48-hour clock starts at backend-verified
delivery. The agreed undiscounted example is unchanged: **NGN10,000 customer
product price, NGN500 merchant-paid commission, NGN9,500 merchant product
proceeds**, before separately disclosed provider fees. No automatic surcharge or
discount was introduced.

## Outstanding gates

- Provider-confirmed refund completion, successful remaining partial refund and
  application-level provider reconciliation are **not passed**.
- Real provider-delivered webhook, Turnstile/HTTPS checkout and configuration are
  unverified; no webhook hash/secret or provider dashboard change was made.
- Native tests/build/device behavior remain blocked; no Deno executable exists
  for a native Edge Function runtime/static check in this environment.
- Previous whole-app result remains **22 PASS / 1 FAIL**, not superseded by these
  scoped checks. Other security/legal/device/multi-store/production gates remain.
- No deployment, commit, push or production release is claimed.

## Artifacts and official documentation

Changed source: browser/Dart payment-link validators, Flutterwave adapter,
payment reconciler, refund reconciler, webhook, independent package scanners.
Added: real TEST API harness, actual-source handler harness, native URL tests,
synthetic release-scanner tests, this report and canonical status updates.

Redacted evidence files at the external root include `*-report.json`,
`pre-repair.json`, `local-regressions.json`, `atomicity-result.json`,
`database-verification.json`, `deployed-parity.json`, `credential-cleanup.json`.
The local evidence-parsing postprocessor first failed on a delimiter regex after
tests had completed; only the parser was corrected. SQL/provider mutations and
the already-saved test batch were not replayed.

After documentation is final, rebuild with `python3 tool/package_release.py` and
independently check with `python3 tool/verify_release_package.py`. The authoritative
final build outcome/digest and post-build supplied-key fingerprint scan are
retained outside sources in `package-final-summary.json`, avoiding a digest
that would change when embedded in its own archive. Earlier archive digests in
report 34 describe the pre-Flutterwave snapshot, not this revision.

Official Flutterwave pages reviewed on **6 December 2026**, displaying an update
date of **13 September 2026**: `/docs/testing`, `/docs/encryption`,
`/docs/transaction-verification`, `/docs/payment-operations/refunds`,
`/docs/collections-inflow/preauthorization`, `/docs/webhooks`,
`/api/transactions/get-transaction-refunds`, `/api/transactions/get-all-refunds`
on `developer.flutterwave.com`. The single-refund page describes its parameter
inconsistently as a transaction ID; both bounded interpretations were tested,
without treating either failure as proof of settlement. Supabase changelog was
also reviewed; no SDK upgrade or remote configuration change was performed.
