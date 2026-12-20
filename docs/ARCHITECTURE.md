# GOKEYA architecture

## Delivery harness boundary — 20 December 2026

The remaining single-store harness adds a pure fail-closed request policy under
`tool/fixtures/`, a bounded 8-identity/6-order synthetic generator, actual-form
login with isolated reviewer MFA, isolated runner prerequisites and guarded
fixture cleanup. No application module, backend contract, identity, money rule
or dependency was replaced. A harness refusal is not backend authorization
evidence. Local evidence is 191/191 retained + 52/52 focused + 7/7 Python tests;
hosted acceptance remains blocked while the approved project is `INACTIVE`.
Report: `docs/gokeya/46-delivery-harness-local-20261220.md`.

## Surfaces and technology

| Surface | Technology | Location | Port / origin |
|---|---|---|---|
| Customer website | Vanilla ES modules, SPA router, Cloudflare Pages Functions for SSR/SEO | `web/` | `:8788` local, Pages preview |
| Merchant workspace | Standalone SPA, own Pages Functions config endpoint | `merchant-dashboard/` | `:8789` local |
| Courier workspace | Route within the existing website; shared Supabase sign-in, private KYC and foreground GPS | `web/courier-*.js` | `/courier`, `/courier/dashboard` on website origin |
| Android app | Flutter (GoRouter + Riverpod + supabase_flutter) | `lib/` | device |
| Backend | Supabase Auth, Postgres, RLS, Storage, Edge Functions | `supabase/` | staging project |

### Prepared passkeys and cart-price safety — 7 December 2026

`web/passkey-client.js` is a native REST/WebAuthn transport, not a new identity
provider or session store. Guarded exports in the existing `web/auth.js` reuse
its request, session-validation and persistence path. Enrollment/sign-in and
credential management remain unavailable: the required server-enforced new-device
email-code policy and owner rollout are not implemented/approved. Report 39's
connector/provider observations are historical, not current configuration proof.
The 8 December local repair prepares exact `http://localhost:8788`/`:8789`
profiles with RP `localhost`, preserves the preview profile, and explains local
unavailability without enabling enrollment. Current hosted RP/toggle settings
were not inspected or changed. Local virtual-authenticator tests are not hosted
or physical-device acceptance. See reports 39 and
`docs/gokeya/44-local-auth-passkeys-20261208.md` for inactive production/native
requirements, SDK limits and migration risks.

`web/cart-validation.js` independently applies a Medusa-informed missing-price
validation principle before add-to-bag or saved-bag mutation. Server-side current
pricing, inventory and merchant-paid commission remain authoritative; Medusa's
backend, dependencies and authentication system were not imported.

Historical baseline counts (staging, 2026-12-02, before courier additions): 71 recorded migrations,
61 public tables, 134 RLS policies, 4 storage buckets, 108 public functions, 7 deployed Edge Functions.
Courier migrations and exact contracts verified 2026-12-05 are recorded in `docs/gokeya/29-courier-backend.md`.

## Shared vs platform-specific

**Shared (must not be duplicated):**
- Identity: one Supabase Auth project for customers, merchants, couriers and staff (different authorization contexts, same users table).
- Business logic: pricing, fees, coupons, referrals, stock reservation, order state machine, refunds, delivery OTP.
- Data contracts: public RPCs (`get_public_catalog`, `get_public_storefront`, `get_public_product`, `get_public_sitemap_entries`, `lookup_public_order`), merchant RPCs, staff RPCs.
- Design language: palette, typography, spacing, component semantics.

**Platform-specific:**
- Interaction patterns: SPA/desktop layouts vs Android Material 3 navigation (bottom nav / rail / drawer).
- Local cached session storage (`paxi-auth-session`, `paxi-merchant-session`) — separate by origin, intentionally.
- Merchant workspace is a separate application with its own branding shell.

## Authentication and authorization (verified)

- Customer login `web/login`, merchant `web/merchant/login`, staff `web/admin/login`; Flutter uses the same backend.
- Staff authorization is server-side: RPC `is_staff(required_role)` requires JWT `aal = 'aal2'` plus an active staff role; `super_admin` satisfies all role checks (migration 0037).
- The web admin dashboard has a **front door** (`web/app.js`): it verifies `is_staff` **and** the `aal2` claim before rendering the shell, and redirects everyone else to `/admin/login` with a reason. The backend remains authoritative for every staff operation.
- The admin portal completes MFA in the interface: the password sign-in is followed by a TOTP challenge (`POST /auth/v1/factors/{id}/challenge` + `/verify`), which returns an AAL2 session. The authenticator secret never reaches the browser.
- Merchant ownership is server-side via `merchants.owner_user_id = auth.uid()` and RLS; verification status gating is UI-level in addition to backend rules.
- Delivery OTP columns are protected by column-level grants; verification RPCs enforce ownership, expiry and attempt limits.
- The public order-tracking RPC (`lookup_public_order`) is rate limited per client and per order reference through the server-only `rpc_rate_limit_hit` helper; client identifiers are hashed before they are stored.

## Payment architecture

The provider-independent payment engine is in `supabase/functions/_shared/payment/`; provider-specific adapters remain behind its registry/capability interface. `create-payment` and the compatibility entry point `create-flutterwave-payment` delegate to the shared checkout. Checkout is JWT-bound, always Turnstile-gated, and derives price, merchant and discounts on the server. Provider status is applied only after backend verification and matching amount/currency. Webhook claim/complete/release operations and checkout-attempt records protect retries and duplicate delivery.

The database transaction creates one customer order with merchant suborders, explicit discount allocations, commission records, payables, append-only ledger entries, a payment intent and an idempotent payment attempt. Customer status uses `get_order_payment_status(p_public_reference, p_customer_phone)`; only a verified successful payment is receipt-eligible. Migration `0063_payment_status_pending_intent.sql` reports pending intents as `processing` without exposing a receipt.

Refunds are tracked as full/partial/item requests and are considered complete only after provider confirmation; stock restoration is database-side. Merchant payable eligibility follows backend-verified delivery plus 48 hours but is not a transfer or escrow. Settlement is NGN-only; no silent FX or estimated fee is used. Flutterwave and Paystack are disabled and sandbox-only on staging, and account-specific marketplace/payout capability is unverified. See `docs/gokeya/27-payment-system.md` for constraints and evidence.

## Delivery and fulfilment

### Local web hardening — 8 December 2026, not deployed

The existing selector/order dialog now validates their distinct UUID/boolean RPC
contracts and coordinates per-order pending/recovery/lifecycle state. Customer
reveal retains the original order/panel and validates six-digit text, with
render/actor/session/connection guards. Courier milestone confirmation requires
literal `true`; progress history no longer infers missing earlier records or
completion from a cancelled assignment. No new state machine, identity, OTP store,
backend contract, payment rule or dependency was introduced. The location-capture
and shared transport modules remain unchanged.

**191/191** isolated actual-source synthetic checks and **12** syntax checks pass;
these are not browser/hosted authorization or end-to-end evidence. Retention
scheduling, actual-login staging acceptance and native/device work remain gated.
See `docs/gokeya/45-delivery-web-completion-20261208.md`.

Order state machine: `pending_payment → paid → accepted → preparing → ready_for_delivery → out_for_delivery → dispatched → delivered`.
`delivered` is reachable only through OTP verification or an audited staff override. Assignments, agent lifecycle and pings exist; interstate consolidation is not implemented.

### Courier extension — staging only, 5 December 2026

- `/courier` and `/courier/dashboard` use existing account registration/login and
  a same-site return path. A separate private courier profile/approval is not a
  second authentication identity. `/admin/couriers` is the MFA-reviewer surface.
- `courier_profiles` and `courier_kyc_documents` add manual KYC, with private
  immutable files in `courier-kyc`. Merchants select only the bounded approved,
  available directory; neither identity documents nor home/contact data appears
  there. Optional rounded pickup-area discovery is separate from precise GPS.
- Assignment extends existing order/suborder records. Backend locks and active
  uniqueness constraints guard ownership, duplicate assignments and busy
  couriers. Strict milestones stop at `arriving`; only existing verified delivery
  completion can make an assignment `completed`. OTP remains parent-order scoped.
- `courier-location.js` owns foreground-only capture, ordered consent/revocation,
  navigation races and retryable failed server revocations. Coordinates are not
  persisted in browser storage. Navigation revocation is best effort; backend
  consent, terminal-state and freshness checks remain authoritative.
- `/delivery-track?ref=…` uses the authenticated `get_delivery_tracking` RPC,
  not the public reference/phone lookup. Customer/merchant samples must be
  post-collection; operations can see consenting active pickup-trip samples.
  The UI draws a labelled schematic of recorded samples, not an invented road
  route, movement or ETA, and hides stale/revoked/terminal locations.
- The service-only 24-hour location cleanup RPC is implemented, but no automatic
  scheduler was installed. Physical retention scheduling and actual-device/
  background behavior remain verification gates.

### Verified single-store handoff — 6 December 2026, staging only

Migration `20261206011510` repairs three existing parent-order RPC bodies rather
than adding another delivery/payment system. Merchant preparation/cancellation
synchronizes a single matching store shipment. OTP confirmation and audited MFA
override reuse `record_verified_delivery` to mark the store delivered and start
the configured waiting period without a money transfer; confirmation is written
before terminal triggers. Signatures, owners and ACLs are unchanged.

Parent-only transitions/OTP/override refuse ambiguous multi-store shipments;
shipment-specific multi-store completion remains incomplete. The customer code
button uses its actual rendered order id. A fresh actual UI/staging HTTP journey
passed **114/114**, including valid synthetic document byte uploads/signing/expiry
and bounded assignment concurrency. Identity PNGs, GPS callbacks and prepaid
order setup were synthetic; no physical-device/provider/native claim. Both
fixture sets were fully cleaned with all 22 monitored baseline resources
unchanged. See `docs/gokeya/34-delivery-journey-verification-20261206.md`.

## Backend service inventory

| Function | Purpose |
|---|---|
| create-payment / create-flutterwave-payment | Shared, server-authoritative checkout + provider hosted payment link |
| flutterwave-webhook | Verified webhook, idempotent state transitions |
| reconcile-flutterwave-payments | Scheduled reconciliation |
| reconcile-flutterwave-refunds | Scheduled refund reconciliation |
| refund-flutterwave | Staff-initiated refund (MFA-gated RPC) |
| send-notification | Email/WhatsApp/in-app delivery worker |
| upload-product-image | Merchant product image upload |
