# GOKEYA database schema (verified against staging `ychrpqszowkdaywtfmca`)

Historical baseline counts verified 2026-12-02 (staging, after payment migration `0063`): **61 public tables, 108 public functions, 134 RLS policies, 71 recorded migrations, 4 storage buckets.** These are not post-courier totals. The courier additions verified 2026-12-05 are documented below and in `docs/gokeya/29-courier-backend.md`. Production was not changed.

## Security boundary update — 5 December 2026

Staging migrations `20261205173851_public_catalog_moderation.sql` and
`20261205181710_definer_access_boundaries.sql` are recorded. Three catalog RPCs
now require product approval. The original 53 anonymously callable definers were
classified: 14 internal helpers and two trigger functions are no longer directly
client-executable; 18 account operations retain authenticated/service execution
only; 19 intentional public APIs/RLS helpers retain their prior public grants.
Private receipt/finance and merchant transitions fail closed on NULL subjects;
referral privilege checks fail closed on missing AAL. Availability hides unlisted
inventory from strangers but preserves owner/staff/service access; public ratings
exclude unlisted products. Signatures, owners, existing response shapes and
unrelated policies are preserved. Fresh regressions: **2241 + 228 checks**, all
rollback-isolated. Details: `docs/gokeya/31-catalog-and-definer-security-20261205.md`.

## Identity and roles

| Table | Purpose |
|---|---|
| `user_profiles` | PK `user_id` → `auth.users`; `display_name`, `full_name`, `phone_number`, `email`, `username` (unique), generated `username_key` (lower, unique), `account_status`, `avatar_url`, timestamps. Protected columns guarded by `protect_profile_protected_fields()`. |
| `staff_roles` | PK `user_id`; `role` check (super_admin, admin, operations_admin, kyc_reviewer, finance_officer, fulfilment_manager, support_officer, marketing_officer, read_only_analyst, support). |
| `staff_permissions` | PK `role`; JSON permission catalogue per role. |
| `reserved_usernames` | Reserved names (includes `paxi`, `paxicommerce`, `admin`, `support`, …). |

Role authorization is enforced by `public.is_staff(required_role text default null)`: requires JWT `aal = 'aal2'`, an active profile, and a matching role, with `super_admin` satisfying all role checks (migration 0037).

## Merchant and KYC

| Table | Purpose |
|---|---|
| `merchants` | PK `merchant_id`; **`owner_user_id` unique → auth.users**; business fields; `verification_status` check (draft, submitted, needs_more_information, under_review, approved, rejected, suspended, expired); `store_slug` unique (partial index); delivery/pickup settings; location columns; store branding. |
| `kyc_cases` | PK `kyc_case_id`; `merchant_id` unique → merchants; NIN/identity fields; review fields protected by trigger. |
| `kyc_messages` | Merchant↔reviewer messages. |
| `identity_evidence` | Private evidence files; private bucket `identity-evidence` (not public). |
| `merchant_fee_rules`, `product_fee_rules` | Fee configuration (`fee_bps` 0–10000, `fee_kobo_per_unit`). |

## Catalog

| Table | Purpose |
|---|---|
| `categories` | PK `category_id`; `merchant_id` → merchants; unique (merchant_id, name). |
| `products` | PK `product_id`; merchant + optional category; `price_kobo`, `sale_price_kobo`; `stock_status` check; stock quantity/reserved/low-stock threshold; **`approval_status` check (draft, submitted, under_review, needs_evidence, approved, rejected, suspended) default 'approved'** with review metadata (migration 0035). |
| `product_images` | Merchant-scoped gallery; unique primary per product. |
| `product_variants` | Variant pricing/stock. |
| `inventory_audit` | Stock change audit rows. |
| `product_reviews` | PK `review_id`; rating 1–5, `is_approved`, `verified_purchase`, moderation fields; unique (user_id, product_id) (migration 0039). |

## Orders, payments, money

| Table | Purpose |
|---|---|
| `orders` | PK `order_id`; `public_reference` unique; merchant → restrict; `customer_user_id` → set null; customer/address fields; money columns (subtotal, delivery fee, paxi fee, total, coupon/referral discounts); `status` check including `out_for_delivery` and `delivered`; `tracking_reference`. |
| `order_items` | Immutable snapshot of product, price, quantity, line total. |
| `payment_intents` | Provider reference, amount/currency, state, verification/reconciliation, actual provider fee, optional recorded FX rate, receipt number and paid timestamp. Sensitive `payment_link` and `provider_payload` are not client-readable. |
| `payment_attempts`, `payment_checkout_attempts` | Provider attempt history and checkout-level idempotency. Checkout-attempt storage is server-only; retries use the recorded idempotency state. |
| `payment_providers`, `provider_capabilities`, `gokeya_financial_settings` | Provider environment/availability, evidence-backed capability state, and commission/settlement configuration. |
| `order_merchants`, `discount_allocations`, `commission_records` | Per-merchant suborders and explicit product-discount funding and commission basis. |
| `merchant_payables`, `merchant_payouts`, `ledger_entries` | Merchant balances, payout records and append-only financial movements. Eligibility is not evidence of a payout. |
| `payment_disputes`, `payment_reconciliation_records`, `processed_webhook_events` | Holds, reconciliation evidence and idempotent provider-event processing. |
| `refunds`, `refund_items` | Full/partial/item refund state and named order lines; item currency follows the payment. Raw provider payloads are not client-readable. |
| `stock_reservations` | TTL reservations with confirm/release/cleanup functions. |
| `order_status_events` | Full order state transition history. |

Money rule: prices and charges are integer kobo; rates are recorded only when actually used. The supported settlement currency is currently NGN; no silent conversion or estimated provider fee is used. The 5% commission applies to eligible discounted product subtotal, not delivery; discount funding is explicit. Provider/payout capability and activation are not implied by this schema. Payment migrations `0049`–`0063` and their manual rollback scripts are staging-only.

## Platform infrastructure (migration 0042)

| Table | Purpose |
|---|---|
| `rpc_rate_limit_counters` | Fixed-window counters for the server-only `public.rpc_rate_limit_hit` helper. PK `bucket_key`; `window_started_at`, `hit_count`, `updated_at`. RLS enabled; **no `anon`/`authenticated` grants or policies** — only `service_role` may read or write. Client identifiers are hashed (MD5) before they are stored, so no raw IP address is retained. Rows older than one day are removed opportunistically by the helper. |

Server-only helpers (not callable by `anon`/`authenticated`):

| Function | Purpose |
|---|---|
| `rpc_rate_limit_hit(text, integer, integer)` | Increments a fixed-window counter and returns `false` once the limit is exceeded. |
| `rpc_client_fingerprint()` | Derives a hashed client identifier from the request headers (`x-forwarded-for`, `cf-connecting-ip`, `x-real-ip`). |

## Fulfilment and delivery

| Table | Purpose |
|---|---|
| `delivery_confirmations` | Private delivery OTP per order; `otp_code`, `otp_hash`, `otp_salt` are column-protected; attempts, lock, expiry, confirm timestamps. |
| `delivery_assignments` | Courier assignments, merchant/suborder boundaries, strict package milestones and consent/revocation lifecycle. |
| `delivery_location_pings` | Actual recorded GPS samples. Visibility requires active assignment/consent and freshness; physical retention cleanup is a separate service-only operation. |
| `courier_profiles` | Private owner KYC/profile, manual verification status, availability expiry and optional rounded pickup area. |
| `courier_kyc_documents` | Private immutable-evidence references, owned through `courier_user_id`; no merchant/customer access. |
| `location_access_log` | Staff location access audit. Writes are now restricted to staff (see the RPC surface below). |

### Single-store handoff repair — verified 6 December 2026, staging only

Migration `20261206011510_single_store_delivery_handoff.sql` replaces only three
existing function bodies. All original OIDs, argument signatures, owners and
ACLs remain unchanged; no table/column/grant addition or historical-row backfill.

- `merchant_update_order_status(uuid,text,text)` locks the parent then its store
  shipments; existing ownership/transition checks synchronize one matching store
  shipment and parent through preparation/dispatch/cancellation. Terminal
  shipments cannot be reactivated. Legacy no-suborder parents remain supported.
- `merchant_confirm_delivery_otp(uuid,text)` preserves customer-private code,
  merchant ownership, six-digit syntax, expiry/attempt/lock checks. Confirmed
  single-store delivery calls existing `record_verified_delivery(uuid,timestamptz)`
  to record shipment delivery and configured waiting period; no money transfer.
- `admin_override_delivery(uuid,text)` retains staff/AAL2 and detailed audit-reason
  checks. Confirmation precedes terminal triggers so a verified assignment is
  completed, not cancelled; the existing delivery/waiting-period helper is reused.
- All three parent-only operations refuse multiple/mismatched store shipments.
  **Shipment-specific multi-store fulfilment/OTP completion is not implemented.**
  This is fail-closed protection, not new multi-store support or a new OTP system.

Deployed handoff **86/86**, courier **150/150**, access boundaries **228/228** and
fresh real staging UI/HTTP journey **114/114** passed. Valid synthetic PNG bytes,
private signing/expiry and bounded concurrent assignment were verified separately
from SQL. Both journey fixture sets were cleaned with guarded detach → real
Storage API deletion → guarded database/Auth cleanup; **22/22** monitored
baseline fingerprints and **53 original audit rows** are unchanged. Details:
`docs/gokeya/34-delivery-journey-verification-20261206.md`.

## Promotions, coupons, referrals

| Table | Purpose |
|---|---|
| `merchant_coupons` | Merchant coupons (percentage/fixed, scope, limits, campaign and funding fields). |
| `coupon_redemptions` | One redemption per coupon+order. |
| `merchant_referral_campaigns`, `referral_codes`, `referral_attributions` | Referral programme with lifecycle PENDING→ELIGIBLE→APPROVED→PAID, REVERSED/REJECTED. |
| `commission_ledger`, `referral_commission_audit` | Merchant commission ledger and audited decisions. |
| `promotion_events` | Platform/merchant promotions. |

## Notifications, support, risk, admin

| Table | Purpose |
|---|---|
| `notifications` | In-app notifications per user. |
| `notification_outbox` | Outbound queue; unique (order_id, event_type, channel); priority/scheduling. |
| `notification_templates`, `provider_configs`, `notification_delivery_log` | Templates (Resend/Twilio/Meta/FCM), provider credentials (DB-held), delivery results. |
| `support_tickets` | Customer support with staff response fields. |
| `risk_events` | Risk/fraud queue with levels and status. |
| `admin_audit_events` | Immutable audit trail of privileged operations. |
| `wishlists`, `customer_addresses`, `processed_webhook_events`, `gokeya_branding` | Customer lists/addresses, webhook idempotency, brand configuration. |

## Storage buckets

| Bucket | Public | Notes |
|---|---|---|
| `product-images` | yes | Merchant-scoped by `merchant_id/` prefix; public read. |
| `identity-evidence` | **no** | KYC evidence; reviewer-restricted access. |
| `avatars` | yes | User-scoped by user id (no public read policy present — review). |
| `store-assets` | yes | Merchant-scoped store branding (no explicit public SELECT policy — review). |
| `courier-kyc` | **no** | 5 MiB JPEG/PNG/PDF; image-only selfies; immutable own-UUID/random-UUID paths; owner/editable-state and MFA-reviewer policies. Reviewer links request 60-second expiry. |

## Public API surface (PostgREST RPCs) — verified names

Public/anon: `get_public_catalog(text,text,int)`, `search_public_catalog(text,text,bigint,bigint,boolean,numeric,text,int,int)`,
`get_public_product(uuid)`, `get_public_storefront(text)`,
`get_public_sitemap_entries()`, `lookup_public_order(text,text)`, `validate_coupon(...)`,
`get_product_availability(uuid)`, `public_product_rating(uuid)`, `check_username_available(text)`,
`enqueue_order_event_notifications(uuid,text)` (server role in practice).

Customer: `claim_username(text)`, `ensure_customer_profile(...)`, `customer_get_delivery_otp(uuid)`,
`submit_product_review(uuid,int,text,text)`, stock reservation helpers (service role), auth flows.

Payments: `get_order_payment_status(p_public_reference text, p_customer_phone text)` is the customer-facing status lookup. Checkout attempt claims, webhook claims, verified payment transitions, settlement splits and receipt builders are server-only; the authenticated role has safe-column reads under RLS, not access to payment links, provider payloads or checkout idempotency state. See `supabase/migrations/0062_payment_privilege_hardening.sql` and `0063_payment_status_pending_intent.sql`.

Merchant: `merchant_dashboard_metrics(uuid)`, `merchant_orders(uuid)`, `merchant_update_order_status(uuid,text,text)`,
`merchant_update_fulfilment_settings(...)`, `merchant_submit_product(uuid)`,
`merchant_confirm_delivery_otp(uuid,text)`, `merchant_regenerate_delivery_otp(uuid)`.

Staff (MFA/AAL2): `is_staff(text)`, `admin_metrics()`, `admin_list_users/merchants/transactions/kyc_cases/fee_rules`,
`admin_review_kyc`, `admin_review_product`, `admin_moderate_review`, `admin_request_refund`, `admin_set_staff_role`,
`admin_assign_delivery`, `admin_override_delivery`, `admin_review_referral_commission`, fee RPCs.

### Changed semantics in migration 0042 (staging only)

| RPC | Before | After | Test |
|---|---|---|---|
| `generate_referral_code(uuid,uuid,text,uuid)` | Any `authenticated` caller could mint a code attributed to **any** user id or store. | A caller can only credit their **own** account (`p_referrer_type = 'customer'`) or a store they own (`p_referrer_type = 'merchant'`). Staff (MFA-backed `is_staff()`) and `service_role` keep the override. Unsupported referrer types are rejected. `referral_link` is now origin-relative (`/r/<code>`) instead of the hard-coded `https://paxi.com/r/<code>`. | `0042_security_hardening_test.sql` A1–A5 |
| `log_location_access(text,uuid,text)` | Any `authenticated` user could append rows to the staff-visible location audit trail with arbitrary resource ids. | Staff (MFA-backed `is_staff()`) or `service_role` only; the resource type must be one of `order`, `delivery_assignment`, `merchant`, `customer`, `agent`; the referenced row must exist; the purpose is truncated to 500 characters. | `0042_security_hardening_test.sql` B1–B3 |
| `lookup_public_order(text,text)` | Anonymous, unlimited calls — reference/phone enumeration was possible. | Rate limited to **240 lookups/minute per client** and **20/minute per order reference** through `rpc_rate_limit_hit`. The response body and the reference/phone matching rules are unchanged, so legitimate tracking still works. | `0042_security_hardening_test.sql` C1–C2 |

New server-only functions: `rpc_rate_limit_hit(text,integer,integer)` and `rpc_client_fingerprint()`.
Neither is granted to `anon` or `authenticated`.

### Changed semantics in migration 0043 (staging only)

| RPC | Before | After | Test |
|---|---|---|---|
| `get_public_catalog(text,text,integer)` | Did **not** require `approval_status = 'approved'`, so a draft or submitted product was publicly visible. Returned no rating data. | **Same signature and same public field list**, but only products whose `approval_status = 'approved'` are returned, and `average_rating` / `review_count` are added, computed **only** from approved `product_reviews`. A product with no approved review reports zero reviews; no rating is ever invented. | `0043_product_discovery_test.sql` A–B |
| `search_public_catalog(text,text,bigint,bigint,boolean,numeric,text,int,int)` | Did not exist. | **New** public, read-only, `security definer` + `stable` function returning `{items, total, facets}` — the filtered product rows together with the facet metadata the discovery UI needs. Price bounds are in **kobo**; the client converts the whole-naira URL bounds at the RPC boundary. The **category** facet is counted over the whole search result (ignoring the selected category so alternatives stay visible); the **price**, **on-sale** and **rating** facets are counted inside the selected category; the search term always applies. | `0043_product_discovery_test.sql` C–D |

Grants: `anon` and `authenticated` may execute both functions. No private column is exposed — customer, KYC, staff and inventory-quantity fields remain private. Manual rollback: `supabase/rollbacks/0043_product_discovery_facets.rollback.sql` (outside `supabase/migrations/`).

## Courier additions — verified 5 December 2026, staging only

Applied versions: `20261205170133`, `20261205171254`, `20261205171928`.
The exact RPC signatures, grants and SQL verification are in
`docs/gokeya/29-courier-backend.md`; the rollback-isolated permission/flow suite
passed **150 checks**, with zero persisted fixtures verified afterward.

- Existing Supabase Auth is reused. There is no second user store or auth system.
- Checked courier RPCs are not anonymously executable. Clients cannot directly
  mutate profiles, assignments or pings. Role checks use authoritative records
  and required MFA, not frontend/JWT user-metadata role values.
- `courier_get_workspace` returns `{profile, documents, jobs}`. Unaccepted and
  terminal jobs exclude private recipient/contact details as specified by the
  backend contract.
- `merchant_find_couriers` returns a bounded directory projection only. Optional
  pickup areas are rounded to two decimals; precise GPS is a separate consent.
  `merchant_assign_courier` validates shipment ownership and busy/duplicate state.
- `get_delivery_tracking` requires the signed-in order owner, relevant merchant
  owner or AAL2 operations staff. Public reference/phone lookup never grants GPS.
  Customers/merchants require a fresh **post-collection** sample; precollection
  travel is not retroactively exposed. Latest location expires after two minutes.
- Terminal parent/suborder changes revoke tracking. Couriers cannot mark an
  unverified package delivered. Existing merchant OTP remains **parent-order
  scoped**, not a new per-suborder completion system.
- `courier_cleanup_locations()` is service-role-only and deletes samples whose
  server receipt time is older than 24 hours. **No scheduler was installed**;
  automatic physical deletion remains an operational gate. Visibility expiry is
  independently enforced and is not a retention/deletion guarantee.

Storage byte uploads/signing over HTTP, real-device/background GPS and true
concurrent-session races are not established by the SQL suite. The subsequent
114-check real-HTTP journey establishes valid synthetic-PNG uploads/signing/
expiry and one bounded concurrent-assignment race, but not physical GPS/identity,
invalid-file/MIME security coverage or a provider payment (report 34).

## Migration recommendations (not executed)

1. Reconcile migration drift: remote staging contains `0023–0028` with **no local files**. Capture them into `supabase/migrations/` with an audit note, or document as owner decision.
2. Add explicit RLS policies/tests for `avatars` and `store-assets` public reads.
3. ~~Add rate limiting for `lookup_public_order`~~ — **done on staging** by migration 0042; consider the same treatment for the public catalogue RPCs.
4. Document and test each state transition in the order state machine (migration-based tests exist only for delivery OTP).
5. No schema change is required for the GOKEYA rebrand; branding lives in code and `gokeya_branding`.
6. Apply `0042_phase1_security_hardening.sql` to production once the owner approves it (the manual rollback is `supabase/rollbacks/0042_phase1_security_hardening.rollback.sql`).
7. Apply `0043_product_discovery_facets.sql` to production once the owner approves it (the manual rollback is `supabase/rollbacks/0043_product_discovery_facets.rollback.sql`). Until then, production keeps exposing draft products in the public catalogue and has no faceted search.
8. Consider extending the Phase 1 rate limiting to the public catalogue RPCs (`get_public_catalog`, `search_public_catalog`), which remain anonymous and unlimited.
