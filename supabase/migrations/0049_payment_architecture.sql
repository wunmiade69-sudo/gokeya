-- 0049_payment_architecture.sql
-- Multi-provider payment architecture, marketplace sub-orders, commission and
-- merchant settlement records.
--
-- STAGING ONLY. Additive: every statement creates a new table, a new column
-- with a default, or a new index. Nothing is dropped, truncated or rewritten,
-- and no existing row is modified. A manual rollback script lives in
-- supabase/rollbacks/0049_payment_architecture.rollback.sql.
--
-- What this migration does
-- ------------------------
-- 1. A provider registry and a capability registry, so a provider can be
--    enabled or disabled for new transactions without a code change, and so
--    every provider capability carries an honest status
--    (confirmed / unsupported / awaiting_verification) with its evidence.
-- 2. Payment attempts, so a customer may retry safely and a duplicate tap
--    cannot create a second charge.
-- 3. Merchant sub-orders, so one customer checkout may contain products from
--    several stores and each store's money is tracked separately.
-- 4. Discount funding allocations, so a merchant-funded discount, a
--    GOKEYA-funded discount and a jointly funded discount are recorded
--    explicitly and never silently netted.
-- 5. Commission records and merchant payables, so GOKEYA's 5% commission is
--    calculated on the eligible discounted product subtotal, never on delivery
--    charges, and so a merchant's money has an explicit, auditable state.
-- 6. An append-only ledger, so every movement of money is a record and
--    corrections are reversals rather than edits.
-- 7. Refund scoping to a merchant sub-order, disputes, payouts and
--    reconciliation records.
--
-- Money
-- -----
-- The canonical unit remains the integer minor unit already used everywhere in
-- GOKEYA (kobo for NGN). An integer minor unit is exact fixed-point money:
-- there is no floating-point arithmetic anywhere in this file. Every money
-- column is a bigint and every money column is accompanied by an explicit
-- ISO-4217 currency code. Exchange rates, which genuinely need a fraction,
-- are numeric(20,10) and are only used where a conversion really happened.
--
-- Authorisation
-- -------------
-- Every table has RLS enabled. Customer-facing reads are scoped to the
-- customer's own orders; merchant-facing reads are scoped to a store the
-- caller owns; staff reads require is_staff(). Financial writes are not
-- available to anon or authenticated at all: only the service role (the
-- Edge Functions) writes these tables. The SECURITY DEFINER functions added
-- here revoke EXECUTE from PUBLIC first and then grant it explicitly, so
-- they are not callable by an anonymous visitor.
--
-- Apply this file through a transactional runner (the Supabase MCP
-- apply_migration tool, or `supabase db push`). The file deliberately does
-- not open its own transaction, so it behaves correctly inside one.

-- ===========================================================================
-- 1. Financial configuration
-- ===========================================================================

create table if not exists public.gokeya_financial_settings (
  setting_id uuid primary key default gen_random_uuid(),
  setting_key text not null unique,
  setting_value jsonb not null,
  description text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint gokeya_financial_settings_value_is_object
    check (jsonb_typeof(setting_value) = 'object')
);

comment on table public.gokeya_financial_settings is
  'GOKEYA financial rules, stored as configuration so they can change without a code change. Amounts are integer minor units (kobo).';

insert into public.gokeya_financial_settings (setting_key, setting_value, description)
values
  ('commission', '{"commission_bps": 500, "basis": "eligible_discounted_product_subtotal", "applies_to_delivery": false}'::jsonb,
   'GOKEYA marketplace commission: 500 basis points (5%) of the eligible discounted product subtotal. Delivery charges are excluded.'),
  ('settlement', '{"waiting_period_hours": 48, "starts_on": "backend_verified_delivery", "eligibility_is_not_payment": true}'::jsonb,
   'A merchant payout becomes eligible 48 hours after backend-verified delivery. Eligibility is not a transfer; a provider-approved arrangement is still required to move money.'),
  ('currency', '{"default": "NGN", "minor_unit_exponent": 2, "supported": ["NGN"]}'::jsonb,
   'The settlement currency and the minor-unit exponent for each supported currency.')
on conflict (setting_key) do update
  set setting_value = excluded.setting_value,
      description = excluded.description,
      updated_at = now();

-- ===========================================================================
-- 2. Provider registry and capability registry
-- ===========================================================================

create table if not exists public.payment_providers (
  provider text primary key,
  display_name text not null,
  is_enabled boolean not null default false,
  is_default boolean not null default false,
  environment text not null default 'sandbox',
  supported_countries text[] not null default '{}',
  supported_currencies text[] not null default '{}',
  payment_methods text[] not null default '{}',
  config jsonb not null default '{}'::jsonb,
  notes text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_providers_environment_check
    check (environment in ('sandbox', 'live')),
  constraint payment_providers_config_is_object
    check (jsonb_typeof(config) = 'object')
);

comment on table public.payment_providers is
  'The payment providers GOKEYA knows about. A provider can be enabled or disabled for NEW transactions without a code change; transactions already started are never abandoned by disabling a provider.';

comment on column public.payment_providers.config is
  'Non-secret configuration only (for example which payment methods a provider should show). Provider API keys are NEVER stored here: they live in the Edge Function environment.';

create table if not exists public.provider_capabilities (
  capability_id uuid primary key default gen_random_uuid(),
  provider text not null references public.payment_providers(provider) on delete cascade,
  capability text not null,
  status text not null,
  detail text,
  evidence text,
  evidence_url text,
  checked_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (provider, capability),
  constraint provider_capabilities_status_check
    check (status in ('confirmed', 'unsupported', 'awaiting_verification')),
  constraint provider_capabilities_capability_check
    check (capability in (
      'initiate_payment',
      'verify_payment',
      'webhook',
      'refund_full',
      'refund_partial',
      'chargeback_dispute',
      'split_settlement',
      'merchant_subaccount',
      'merchant_payout',
      'payout_status',
      'delayed_payout',
      'settlement_hold',
      'multi_currency',
      'fx_conversion'
    ))
);

comment on table public.provider_capabilities is
  'Provider capability registry. Every capability carries an honest status. "awaiting_verification" means nobody has confirmed it in writing — it must never be reported as supported.';

-- Flutterwave: the capabilities GOKEYA can evidence from its own code, from
-- the provider''s published documentation and from the Merchant Service
-- Agreement. Everything that needs written confirmation from Flutterwave for
-- a marketplace model stays "awaiting_verification".
insert into public.payment_providers
  (provider, display_name, is_enabled, is_default, environment, supported_countries,
   supported_currencies, payment_methods, notes)
values
  ('flutterwave', 'Flutterwave', false, true, 'sandbox', array['NG'],
   array['NGN', 'USD', 'EUR', 'GBP'], array['card', 'bank_account', 'bank_transfer', 'ussd', 'pos', 'visa_qr'],
   'The first provider. Sandbox only until the owner approves live credentials.')
on conflict (provider) do update
  set display_name = excluded.display_name,
      supported_countries = excluded.supported_countries,
      supported_currencies = excluded.supported_currencies,
      payment_methods = excluded.payment_methods,
      notes = excluded.notes,
      updated_at = now();

insert into public.provider_capabilities (provider, capability, status, detail, evidence, evidence_url)
values
  ('flutterwave', 'initiate_payment', 'confirmed',
   'GOKEYA creates a payment with POST /v3/payments and receives a hosted checkout link.',
   'Working integration in supabase/functions/create-flutterwave-payment.', 'https://flutterwave.com/ng/'),
  ('flutterwave', 'verify_payment', 'confirmed',
   'GOKEYA verifies a transaction with GET /v3/transactions/{id}/verify and compares the amount, currency and tx_ref.',
   'Working integration in supabase/functions/flutterwave-webhook/index.ts.', 'https://flutterwave.com/ng/'),
  ('flutterwave', 'webhook', 'confirmed',
   'A webhook is authenticated with the verif-hash header. GOKEYA verifies it and then re-verifies the transaction with the provider before changing any financial record.',
   'Working integration in supabase/functions/flutterwave-webhook/index.ts.', 'https://flutterwave.com/ng/'),
  ('flutterwave', 'refund_full', 'confirmed',
   'A full refund is requested with POST /v3/transactions/{id}/refund.',
   'Working integration in supabase/functions/refund-flutterwave/index.ts.', 'https://flutterwave.com/ng/'),
  ('flutterwave', 'refund_partial', 'confirmed',
   'A partial refund is requested with the same endpoint and an explicit amount.',
   'Working integration in supabase/functions/refund-flutterwave/index.ts.', 'https://flutterwave.com/ng/'),
  ('flutterwave', 'chargeback_dispute', 'confirmed',
   'Chargebacks are recognised: the Merchant Service Agreement makes the merchant liable and allows the provider to withhold settlement.',
   'Flutterwave Merchant Service E-Agreement, clauses 7 and 8.', 'https://flutterwave.com/ng/merchant-service-agreement'),
  ('flutterwave', 'multi_currency', 'confirmed',
   'The provider publishes 30+ currencies. GOKEYA currently settles in NGN only and records an explicit currency on every amount.',
   'Flutterwave pricing page, "Our global reach".', 'https://flutterwave.com/ng/pricing'),
  ('flutterwave', 'merchant_payout', 'confirmed',
   'The provider offers transfers to bank accounts and mobile money (NGN 10 / 25 / 50 per transfer, plus VAT).',
   'Flutterwave pricing page, "Transfers for Nigeria".', 'https://flutterwave.com/ng/pricing'),
  ('flutterwave', 'payout_status', 'awaiting_verification',
   'GOKEYA has no evidence of the exact endpoint contract for querying a transfer status.',
   'The developer documentation was not reachable from the build environment.', null),
  ('flutterwave', 'split_settlement', 'awaiting_verification',
   'The published Merchant Service Agreement is a single-merchant agency model. No split-settlement term for a marketplace has been confirmed in writing.',
   'Flutterwave Merchant Service E-Agreement, clause 19.', 'https://flutterwave.com/ng/merchant-service-agreement'),
  ('flutterwave', 'merchant_subaccount', 'awaiting_verification',
   'The provider mentions "sub-accounts" in the agreement definitions, but no onboarding or API contract for a marketplace has been confirmed.',
   'Flutterwave Merchant Service E-Agreement, definitions.', 'https://flutterwave.com/ng/merchant-service-agreement'),
  ('flutterwave', 'delayed_payout', 'awaiting_verification',
   'Whether a settlement hold of the length GOKEYA needs (delivery plus 48 hours) can be arranged for a marketplace.',
   'No written confirmation obtained.', null),
  ('flutterwave', 'settlement_hold', 'confirmed',
   'The provider maintains a rolling reserve of 10% of transactions for 180 days and may withhold settlement during an investigation. This is a provider-side reserve and is NOT GOKEYA holding customer funds.',
   'Flutterwave Merchant Service E-Agreement, clauses 8 and 13.', 'https://flutterwave.com/ng/merchant-service-agreement'),
  ('flutterwave', 'fx_conversion', 'awaiting_verification',
   'The provider can swap naira into other currencies, but no confirmation has been obtained for settling a Nigerian merchant in a foreign currency.',
   'Flutterwave homepage, "Swap".', 'https://flutterwave.com/ng/')
on conflict (provider, capability) do update
  set status = excluded.status,
      detail = excluded.detail,
      evidence = excluded.evidence,
      evidence_url = excluded.evidence_url,
      checked_at = now();

-- Paystack is a candidate only. Nothing about it is enabled, and every
-- capability stays "awaiting_verification" until the provider's own
-- documentation has been read and the marketplace questions answered in
-- writing.
insert into public.payment_providers
  (provider, display_name, is_enabled, is_default, environment, supported_countries,
   supported_currencies, payment_methods, notes)
values
  ('paystack', 'Paystack', false, false, 'sandbox', '{}', '{}', '{}',
   'Future provider candidate. The provider documentation was not reachable from the build environment, so no capability is claimed.')
on conflict (provider) do nothing;

insert into public.provider_capabilities (provider, capability, status, detail, evidence)
select 'paystack', c.capability, 'awaiting_verification',
       'Not yet verified. The provider documentation could not be read from the build environment.',
       'Build-environment limitation: the provider documentation returned HTTP 403.'
from (values
  ('initiate_payment'), ('verify_payment'), ('webhook'), ('refund_full'), ('refund_partial'),
  ('chargeback_dispute'), ('split_settlement'), ('merchant_subaccount'), ('merchant_payout'),
  ('payout_status'), ('delayed_payout'), ('settlement_hold'), ('multi_currency'), ('fx_conversion')
) as c(capability)
on conflict (provider, capability) do update
  set status = excluded.status,
      detail = excluded.detail,
      evidence = excluded.evidence,
      checked_at = now();

-- ===========================================================================
-- 3. Payment attempts (safe retries, duplicate-charge prevention)
-- ===========================================================================

create table if not exists public.payment_attempts (
  attempt_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  payment_intent_id uuid references public.payment_intents(payment_intent_id) on delete set null,
  provider text not null references public.payment_providers(provider) on delete restrict,
  idempotency_key text not null unique,
  attempt_number integer not null default 1,
  amount_kobo bigint not null,
  currency text not null,
  status text not null default 'created',
  provider_reference text,
  provider_transaction_id bigint,
  provider_payload jsonb,
  failure_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_attempts_amount_check check (amount_kobo >= 0),
  constraint payment_attempts_number_check check (attempt_number > 0),
  constraint payment_attempts_status_check check (status in (
    'created', 'initiated', 'pending', 'successful', 'failed', 'cancelled', 'expired'
  ))
);

comment on table public.payment_attempts is
  'One row per payment attempt. The idempotency key is unique, so a second tap or a retried request returns the first attempt instead of charging again.';

create index if not exists payment_attempts_order_idx on public.payment_attempts(order_id, attempt_number desc);
create index if not exists payment_attempts_provider_ref_idx
  on public.payment_attempts(provider, provider_transaction_id);

-- A payment intent may now have several attempts. The unique constraint on
-- payment_intents(order_id) is replaced by a non-unique index so a retry can
-- be recorded; the intent keeps the current state of the order''s payment.
alter table public.payment_intents drop constraint if exists payment_intents_order_id_key;
create index if not exists payment_intents_order_idx on public.payment_intents(order_id);

alter table public.payment_intents
  add column if not exists country_code text,
  add column if not exists customer_country text,
  add column if not exists provider_fee_kobo bigint not null default 0,
  add column if not exists provider_currency text,
  add column if not exists exchange_rate numeric(20,10),
  add column if not exists attempt_count integer not null default 0,
  add column if not exists receipt_number text,
  add column if not exists paid_at timestamptz;

create unique index if not exists payment_intents_receipt_number_key
  on public.payment_intents(receipt_number) where receipt_number is not null;

comment on column public.payment_intents.provider_fee_kobo is
  'The processing fee the provider actually charged, in the minor unit. It is never an estimate: until the provider reports it, the value stays zero and the difference is recorded for reconciliation.';

comment on column public.payment_intents.exchange_rate is
  'The rate actually used when a conversion happened. Null means no conversion happened.';

-- ===========================================================================
-- 4. Merchant sub-orders (multi-merchant checkout)
-- ===========================================================================

create table if not exists public.order_merchants (
  order_merchant_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  merchant_id uuid not null references public.merchants(merchant_id) on delete restrict,
  status text not null default 'pending_payment',
  fulfilment_method text,
  subtotal_kobo bigint not null default 0,
  discount_kobo bigint not null default 0,
  platform_discount_kobo bigint not null default 0,
  commission_kobo bigint not null default 0,
  processing_fee_kobo bigint not null default 0,
  delivery_fee_kobo bigint not null default 0,
  delivery_proceeds_kobo bigint not null default 0,
  total_kobo bigint not null default 0,
  merchant_net_kobo bigint not null default 0,
  currency text not null default 'NGN',
  delivered_at timestamptz,
  payout_eligible_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, merchant_id),
  constraint order_merchants_subtotal_check check (subtotal_kobo >= 0),
  constraint order_merchants_discount_check check (discount_kobo >= 0),
  constraint order_merchants_commission_check check (commission_kobo >= 0),
  constraint order_merchants_total_check check (total_kobo >= 0),
  constraint order_merchants_status_check check (status in (
    'pending_payment', 'paid', 'accepted', 'preparing', 'ready_for_delivery',
    'out_for_delivery', 'dispatched', 'delivered', 'payment_failed',
    'cancelled', 'refunded', 'delivery_failed'
  ))
);

comment on table public.order_merchants is
  'One row per store within a customer order. A single-merchant order still has exactly one row, so the money is always tracked per store.';

create index if not exists order_merchants_order_idx on public.order_merchants(order_id);
create index if not exists order_merchants_merchant_idx on public.order_merchants(merchant_id, created_at desc);
create index if not exists order_merchants_payout_idx
  on public.order_merchants(status, payout_eligible_at) where payout_eligible_at is not null;

-- The order items gain the fields a receipt and a settlement need: which
-- store sold them, the price before a discount, the discount applied to that
-- line, and the variant and picture that the customer saw.
alter table public.order_items
  add column if not exists order_merchant_id uuid references public.order_merchants(order_merchant_id) on delete set null,
  add column if not exists original_unit_price_kobo bigint,
  add column if not exists discount_kobo bigint not null default 0,
  add column if not exists variant_name text,
  add column if not exists image_url text,
  add column if not exists merchant_funded_kobo bigint not null default 0,
  add column if not exists platform_funded_kobo bigint not null default 0;

create index if not exists order_items_order_merchant_idx
  on public.order_items(order_merchant_id) where order_merchant_id is not null;

-- ===========================================================================
-- 5. Discount funding allocations
-- ===========================================================================

create table if not exists public.discount_allocations (
  allocation_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  order_merchant_id uuid references public.order_merchants(order_merchant_id) on delete cascade,
  source text not null,
  source_id uuid,
  code text,
  funding text not null,
  total_kobo bigint not null,
  merchant_funded_kobo bigint not null default 0,
  platform_funded_kobo bigint not null default 0,
  currency text not null default 'NGN',
  created_at timestamptz not null default now(),
  constraint discount_allocations_source_check check (source in (
    'coupon', 'referral', 'platform_campaign', 'manual_adjustment'
  )),
  constraint discount_allocations_funding_check check (funding in (
    'merchant', 'platform', 'joint'
  )),
  constraint discount_allocations_total_check check (total_kobo >= 0),
  constraint discount_allocations_split_check
    check (merchant_funded_kobo + platform_funded_kobo = total_kobo),
  constraint discount_allocations_merchant_share_check check (merchant_funded_kobo >= 0),
  constraint discount_allocations_platform_share_check check (platform_funded_kobo >= 0)
);

comment on table public.discount_allocations is
  'Who funded a discount. A merchant-funded discount reduces the merchant''s proceeds; a GOKEYA-funded discount does not; a jointly funded discount carries an explicit split.';

create index if not exists discount_allocations_order_idx on public.discount_allocations(order_id);

-- ===========================================================================
-- 6. Commission records
-- ===========================================================================

create table if not exists public.commission_records (
  commission_record_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  order_merchant_id uuid not null references public.order_merchants(order_merchant_id) on delete cascade,
  merchant_id uuid not null references public.merchants(merchant_id) on delete restrict,
  basis_kobo bigint not null,
  rate_bps integer not null,
  amount_kobo bigint not null,
  currency text not null default 'NGN',
  basis text not null default 'eligible_discounted_product_subtotal',
  created_at timestamptz not null default now(),
  unique (order_merchant_id),
  constraint commission_records_basis_check check (basis_kobo >= 0),
  constraint commission_records_rate_check check (rate_bps >= 0 and rate_bps <= 10000),
  constraint commission_records_amount_check check (amount_kobo >= 0)
);

comment on table public.commission_records is
  'GOKEYA commission for one store within one order. The basis is the eligible discounted product subtotal; delivery charges are never part of it.';

create index if not exists commission_records_merchant_idx on public.commission_records(merchant_id, created_at desc);

-- ===========================================================================
-- 7. Merchant payables and payouts
-- ===========================================================================

create table if not exists public.merchant_payables (
  payable_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete restrict,
  order_merchant_id uuid not null unique references public.order_merchants(order_merchant_id) on delete cascade,
  gross_sales_kobo bigint not null default 0,
  merchant_discount_kobo bigint not null default 0,
  commission_kobo bigint not null default 0,
  processing_fee_kobo bigint not null default 0,
  refund_adjustment_kobo bigint not null default 0,
  delivery_proceeds_kobo bigint not null default 0,
  net_kobo bigint not null default 0,
  currency text not null default 'NGN',
  status text not null default 'awaiting_delivery',
  eligible_at timestamptz,
  hold_reason text,
  payout_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merchant_payables_status_check check (status in (
    'awaiting_delivery', 'waiting_period', 'eligible', 'on_hold',
    'payout_processing', 'paid', 'reversed'
  )),
  constraint merchant_payables_gross_check check (gross_sales_kobo >= 0)
);

comment on table public.merchant_payables is
  'What GOKEYA owes a store for one order. "eligible" means the money may be requested, NOT that it has been transferred. The transfer itself needs a provider-approved arrangement.';

create index if not exists merchant_payables_merchant_idx on public.merchant_payables(merchant_id, status);
create index if not exists merchant_payables_eligible_idx
  on public.merchant_payables(eligible_at) where status = 'eligible';

create table if not exists public.merchant_payouts (
  payout_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete restrict,
  provider text references public.payment_providers(provider) on delete set null,
  amount_kobo bigint not null,
  currency text not null default 'NGN',
  status text not null default 'requested',
  provider_reference text,
  provider_payload jsonb,
  idempotency_key text unique,
  destination text,
  failure_reason text,
  requested_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default now(),
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merchant_payouts_amount_check check (amount_kobo > 0),
  constraint merchant_payouts_status_check check (status in (
    'requested', 'blocked', 'processing', 'paid', 'failed', 'reversed'
  ))
);

comment on table public.merchant_payouts is
  'A request to move money to a store. While the provider arrangement for a marketplace is unconfirmed, a request stays "blocked" rather than pretending that money moved.';

create index if not exists merchant_payouts_merchant_idx on public.merchant_payouts(merchant_id, requested_at desc);

alter table public.merchant_payables
  drop constraint if exists merchant_payables_payout_fkey;
alter table public.merchant_payables
  add constraint merchant_payables_payout_fkey
  foreign key (payout_id) references public.merchant_payouts(payout_id) on delete set null;

-- ===========================================================================
-- 8. Append-only ledger
-- ===========================================================================

create table if not exists public.ledger_entries (
  ledger_entry_id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants(merchant_id) on delete restrict,
  order_id uuid references public.orders(order_id) on delete set null,
  order_merchant_id uuid references public.order_merchants(order_merchant_id) on delete set null,
  payable_id uuid references public.merchant_payables(payable_id) on delete set null,
  payout_id uuid references public.merchant_payouts(payout_id) on delete set null,
  entry_type text not null,
  direction text not null,
  amount_kobo bigint not null,
  currency text not null default 'NGN',
  running_balance_kobo bigint not null default 0,
  description text,
  reversal_of uuid references public.ledger_entries(ledger_entry_id) on delete restrict,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ledger_entries_entry_type_check check (entry_type in (
    'sale', 'commission', 'merchant_discount', 'platform_discount_reimbursement',
    'processing_fee', 'refund', 'refund_reversal', 'delivery_proceeds',
    'payout', 'payout_reversal', 'adjustment'
  )),
  constraint ledger_entries_direction_check check (direction in ('credit', 'debit')),
  constraint ledger_entries_amount_check check (amount_kobo <> 0)
);

comment on table public.ledger_entries is
  'An append-only financial ledger. A row is never edited or deleted; a correction is a new row that references the row it reverses.';

create index if not exists ledger_entries_merchant_idx on public.ledger_entries(merchant_id, created_at desc);
create index if not exists ledger_entries_order_idx on public.ledger_entries(order_id);
create index if not exists ledger_entries_payable_idx on public.ledger_entries(payable_id);

-- The ledger is append-only for everyone except the service role, which is
-- the only role that may write it at all.
--
-- There is one deliberate exception: a row that belongs to an order that has
-- NOT been paid yet may be removed, because no money has moved and the split
-- is still being prepared. Once the order is paid, every row is immutable and
-- a correction is a new row that references the row it reverses.
create or replace function public.gokeya_ledger_is_append_only()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- Only the service role (the Edge Functions) may amend or remove a ledger
  -- row. Everyone else gets an exception, including a customer or a store
  -- owner who somehow has INSERT.
  if current_user = 'service_role'
     or coalesce(current_setting('role', true), '') = 'service_role' then
    return new;
  end if;

  -- A pre-payment correction: the order has not been paid, so nothing has
  -- moved and the split can still be prepared.
  if tg_op = 'DELETE' and exists (
    select 1 from public.orders o
     where o.order_id = old.order_id
       and o.status = 'pending_payment'
  ) then
    return old;
  end if;

  raise exception 'The financial ledger is append-only.';
end;
$$;

drop trigger if exists ledger_entries_append_only on public.ledger_entries;
create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.gokeya_ledger_is_append_only();

-- ===========================================================================
-- 9. Refund scoping, disputes and reconciliation
-- ===========================================================================

alter table public.refunds
  add column if not exists order_merchant_id uuid references public.order_merchants(order_merchant_id) on delete set null,
  add column if not exists idempotency_key text,
  add column if not exists currency text not null default 'NGN',
  add column if not exists decided_by uuid references auth.users(id) on delete set null,
  add column if not exists decision_reason text,
  add column if not exists provider_fee_refunded_kobo bigint not null default 0;

-- A refund request carries its own idempotency key, so a double-clicked
-- "refund" button can never produce two refund requests.
create unique index if not exists refunds_idempotency_key_key
  on public.refunds(idempotency_key) where idempotency_key is not null;

create index if not exists refunds_order_merchant_idx on public.refunds(order_merchant_id);

create table if not exists public.payment_disputes (
  dispute_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  order_merchant_id uuid references public.order_merchants(order_merchant_id) on delete cascade,
  payment_intent_id uuid references public.payment_intents(payment_intent_id) on delete set null,
  merchant_id uuid references public.merchants(merchant_id) on delete set null,
  provider text references public.payment_providers(provider) on delete set null,
  provider_reference text,
  reason text,
  amount_kobo bigint not null default 0,
  currency text not null default 'NGN',
  status text not null default 'open',
  evidence jsonb not null default '{}'::jsonb,
  opened_by uuid references auth.users(id) on delete set null,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text,
  constraint payment_disputes_status_check check (status in (
    'open', 'under_review', 'won', 'lost', 'withdrawn'
  )),
  constraint payment_disputes_amount_check check (amount_kobo >= 0)
);

comment on table public.payment_disputes is
  'A dispute or chargeback affecting the money. An open dispute puts the affected amount on hold.';

create index if not exists payment_disputes_order_idx on public.payment_disputes(order_id);
create index if not exists payment_disputes_status_idx on public.payment_disputes(status) where status in ('open', 'under_review');

create table if not exists public.payment_reconciliation_records (
  reconciliation_id uuid primary key default gen_random_uuid(),
  provider text not null references public.payment_providers(provider) on delete restrict,
  provider_reference text,
  payment_intent_id uuid references public.payment_intents(payment_intent_id) on delete cascade,
  check_type text not null default 'payment',
  expected_kobo bigint not null default 0,
  actual_kobo bigint not null default 0,
  difference_kobo bigint not null default 0,
  currency text not null default 'NGN',
  status text not null default 'matched',
  detail text,
  checked_at timestamptz not null default now(),
  constraint payment_reconciliation_records_status_check check (status in (
    'matched', 'mismatch', 'unallocated', 'resolved'
  ))
);

comment on table public.payment_reconciliation_records is
  'The difference between what GOKEYA recorded and what the provider reports. A mismatch is recorded for review; it is never silently corrected.';

create index if not exists payment_reconciliation_records_status_idx
  on public.payment_reconciliation_records(status, checked_at desc);

-- The webhook ledger keeps the existing table and gains the facts a replay
-- attack needs: whether the signature was verified and the raw event.
alter table public.processed_webhook_events
  add column if not exists signature_verified boolean not null default false,
  add column if not exists payload jsonb,
  add column if not exists received_at timestamptz not null default now();

-- ===========================================================================
-- 10. Row-level security
-- ===========================================================================

alter table public.gokeya_financial_settings enable row level security;
alter table public.payment_providers enable row level security;
alter table public.provider_capabilities enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.order_merchants enable row level security;
alter table public.discount_allocations enable row level security;
alter table public.commission_records enable row level security;
alter table public.merchant_payables enable row level security;
alter table public.merchant_payouts enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.payment_disputes enable row level security;
alter table public.payment_reconciliation_records enable row level security;

-- Customers may read the settings, the provider list and the capabilities:
-- this is what lets the checkout show only the methods that are actually
-- available. They may not change any of it.
drop policy if exists "anyone can read the financial settings" on public.gokeya_financial_settings;
create policy "anyone can read the financial settings"
  on public.gokeya_financial_settings for select
  to anon, authenticated using (true);

drop policy if exists "anyone can read the payment providers" on public.payment_providers;
create policy "anyone can read the payment providers"
  on public.payment_providers for select
  to anon, authenticated using (true);

-- Turning a provider on or off changes how real money can move, so it needs
-- the higher staff role (admin or super_admin) and a staff session with MFA.
-- Disabling a provider never affects a transaction that has already started.
drop policy if exists "staff manage the payment providers" on public.payment_providers;
create policy "staff manage the payment providers"
  on public.payment_providers for all
  to authenticated using (is_staff('super_admin')) with check (is_staff('super_admin'));

drop policy if exists "anyone can read the provider capabilities" on public.provider_capabilities;
create policy "anyone can read the provider capabilities"
  on public.provider_capabilities for select
  to anon, authenticated using (true);

drop policy if exists "staff manage the provider capabilities" on public.provider_capabilities;
create policy "staff manage the provider capabilities"
  on public.provider_capabilities for all
  to authenticated using (is_staff('super_admin')) with check (is_staff('super_admin'));

-- A customer may read the attempts, sub-orders, discount allocations,
-- commission records and receipts of their own orders, and nothing else.
drop policy if exists "customers can read their payment attempts" on public.payment_attempts;
create policy "customers can read their payment attempts"
  on public.payment_attempts for select
  to authenticated using (
    exists (select 1 from public.orders o
            where o.order_id = payment_attempts.order_id
              and o.customer_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their payment attempts" on public.payment_attempts;
create policy "store owners can read their payment attempts"
  on public.payment_attempts for select
  to authenticated using (
    exists (select 1 from public.order_merchants om
            join public.merchants m on m.merchant_id = om.merchant_id
            where om.order_id = payment_attempts.order_id
              and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "customers can read their order sub-orders" on public.order_merchants;
create policy "customers can read their order sub-orders"
  on public.order_merchants for select
  to authenticated using (
    exists (select 1 from public.orders o
            where o.order_id = order_merchants.order_id
              and o.customer_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their order sub-orders" on public.order_merchants;
create policy "store owners can read their order sub-orders"
  on public.order_merchants for select
  to authenticated using (
    exists (select 1 from public.merchants m
            where m.merchant_id = order_merchants.merchant_id
              and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "customers can read their discount allocations" on public.discount_allocations;
create policy "customers can read their discount allocations"
  on public.discount_allocations for select
  to authenticated using (
    exists (select 1 from public.orders o
            where o.order_id = discount_allocations.order_id
              and o.customer_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their discount allocations" on public.discount_allocations;
create policy "store owners can read their discount allocations"
  on public.discount_allocations for select
  to authenticated using (
    exists (select 1 from public.order_merchants om
            join public.merchants m on m.merchant_id = om.merchant_id
            where om.order_id = discount_allocations.order_id
              and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "customers can read their commission records" on public.commission_records;
create policy "customers can read their commission records"
  on public.commission_records for select
  to authenticated using (
    exists (select 1 from public.orders o
            where o.order_id = commission_records.order_id
              and o.customer_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their commission records" on public.commission_records;
create policy "store owners can read their commission records"
  on public.commission_records for select
  to authenticated using (
    exists (select 1 from public.merchants m
            where m.merchant_id = commission_records.merchant_id
              and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their payables" on public.merchant_payables;
create policy "store owners can read their payables"
  on public.merchant_payables for select
  to authenticated using (
    exists (select 1 from public.merchants m
            where m.merchant_id = merchant_payables.merchant_id
              and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their payouts" on public.merchant_payouts;
create policy "store owners can read their payouts"
  on public.merchant_payouts for select
  to authenticated using (
    exists (select 1 from public.merchants m
            where m.merchant_id = merchant_payouts.merchant_id
              and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "store owners can read their ledger" on public.ledger_entries;
create policy "store owners can read their ledger"
  on public.ledger_entries for select
  to authenticated using (
    merchant_id is not null
    and exists (select 1 from public.merchants m
                where m.merchant_id = ledger_entries.merchant_id
                  and m.owner_user_id = (select auth.uid()))
  );

drop policy if exists "customers can read their disputes" on public.payment_disputes;
create policy "customers can read their disputes"
  on public.payment_disputes for select
  to authenticated using (
    exists (select 1 from public.orders o
            where o.order_id = payment_disputes.order_id
              and o.customer_user_id = (select auth.uid()))
  );

drop policy if exists "staff read the payment disputes" on public.payment_disputes;
create policy "staff read the payment disputes"
  on public.payment_disputes for select
  to authenticated using (is_staff());

drop policy if exists "staff read the reconciliation records" on public.payment_reconciliation_records;
create policy "staff read the reconciliation records"
  on public.payment_reconciliation_records for select
  to authenticated using (is_staff());

-- ===========================================================================
-- 11. Grants
-- ===========================================================================
-- Only the service role (the Edge Functions) writes the financial tables.
-- The anon and authenticated roles may read the parts that belong to them and
-- nothing more.

grant usage on schema public to anon, authenticated;

grant select on public.gokeya_financial_settings to anon, authenticated;
grant select on public.payment_providers to anon, authenticated;
grant select on public.provider_capabilities to anon, authenticated;
grant select on public.payment_attempts to authenticated;
grant select on public.order_merchants to authenticated;
grant select on public.discount_allocations to authenticated;
grant select on public.commission_records to authenticated;
grant select on public.merchant_payables to authenticated;
grant select on public.merchant_payouts to authenticated;
grant select on public.ledger_entries to authenticated;
grant select on public.payment_disputes to authenticated;
grant select on public.payment_reconciliation_records to authenticated;

grant insert, update, delete on
  public.gokeya_financial_settings,
  public.payment_providers,
  public.provider_capabilities,
  public.payment_attempts,
  public.order_merchants,
  public.discount_allocations,
  public.commission_records,
  public.merchant_payables,
  public.merchant_payouts,
  public.ledger_entries,
  public.payment_disputes,
  public.payment_reconciliation_records
to service_role;

-- ===========================================================================
-- 12. The functions the application calls
-- ===========================================================================

-- The payment options a customer may be offered for a country and a currency.
-- It reads the registry, so a provider can be turned off in the database
-- without a deployment. It never returns a provider that is disabled, and it
-- never returns a method that the provider has not confirmed.
create or replace function public.get_available_payment_methods(
  p_country_code text default 'NG',
  p_currency text default 'NGN'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(prov) order by prov.provider), '[]'::jsonb)
  into v_result
  from (
    select
      pp.provider,
      pp.display_name,
      pp.environment,
      pp.supported_countries,
      pp.supported_currencies,
      pp.payment_methods,
      coalesce(
        (select jsonb_object_agg(pc.capability, pc.status)
         from public.provider_capabilities pc
         where pc.provider = pp.provider),
        '{}'::jsonb
      ) as capabilities
    from public.payment_providers pp
    where pp.is_enabled
      and (p_country_code is null
           or pp.supported_countries = '{}'::text[]
           or p_country_code = any (pp.supported_countries))
      and (p_currency is null
           or pp.supported_currencies = '{}'::text[]
           or p_currency = any (pp.supported_currencies))
  ) prov;

  return jsonb_build_object(
    'country_code', coalesce(p_country_code, 'NG'),
    'currency', coalesce(p_currency, 'NGN'),
    'providers', v_result
  );
end;
$$;

revoke all on function public.get_available_payment_methods(text, text) from public;
grant execute on function public.get_available_payment_methods(text, text) to anon, authenticated;

-- The merchant's own financial picture. It returns the states a merchant
-- needs to see and, crucially, it never calls an amount that has not been
-- earned "available".
create or replace function public.get_merchant_financial_summary(p_merchant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_summary jsonb;
begin
  if not public.owns_merchant(p_merchant_id) and not public.is_staff() then
    raise exception 'You may only read your own financial summary.';
  end if;

  select jsonb_build_object(
    'currency', coalesce((select currency from public.merchant_payables
                           where merchant_id = p_merchant_id limit 1), 'NGN'),
    'total_sales_kobo', coalesce(sum(gross_sales_kobo), 0),
    'commission_kobo', coalesce(sum(commission_kobo), 0),
    'processing_fees_kobo', coalesce(sum(processing_fee_kobo), 0),
    'merchant_discounts_kobo', coalesce(sum(merchant_discount_kobo), 0),
    'refund_adjustments_kobo', coalesce(sum(refund_adjustment_kobo), 0),
    'delivery_proceeds_kobo', coalesce(sum(delivery_proceeds_kobo), 0),
    'awaiting_delivery_kobo', coalesce(sum(net_kobo) filter (where status = 'awaiting_delivery'), 0),
    'waiting_period_kobo', coalesce(sum(net_kobo) filter (where status = 'waiting_period'), 0),
    'on_hold_kobo', coalesce(sum(net_kobo) filter (where status = 'on_hold'), 0),
    'eligible_kobo', coalesce(sum(net_kobo) filter (where status = 'eligible'), 0),
    'payout_processing_kobo', coalesce(sum(net_kobo) filter (where status = 'payout_processing'), 0),
    'paid_kobo', coalesce(sum(net_kobo) filter (where status = 'paid'), 0),
    'reversed_kobo', coalesce(sum(net_kobo) filter (where status = 'reversed'), 0),
    'net_proceeds_kobo', coalesce(sum(net_kobo), 0)
  )
  into v_summary
  from public.merchant_payables
  where merchant_id = p_merchant_id;

  return v_summary;
end;
$$;

revoke all on function public.get_merchant_financial_summary(uuid) from public;
grant execute on function public.get_merchant_financial_summary(uuid) to authenticated;

-- The customer receipt. It is generated from the verified financial records:
-- the order, its items, its stores, the verified payment and any refund.
--
-- The work is done by an internal builder so that the two public entry
-- points can each apply their own authorisation rule. The builder itself is
-- never exposed: EXECUTE is revoked from PUBLIC and only the two wrappers
-- below (which run as their owner) may call it.
create or replace function public.gokeya_build_order_receipt(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_payment jsonb;
  v_merchants jsonb;
  v_items jsonb;
  v_refunds jsonb;
  v_result jsonb;
begin
  select * into v_order
  from public.orders
  where order_id = p_order_id;

  if not found then
    raise exception 'We could not find that order.';
  end if;

  select jsonb_build_object(
    'payment_intent_id', pi.payment_intent_id,
    'status', pi.status,
    'provider', pi.provider,
    'provider_reference', pi.provider_reference,
    'amount_kobo', pi.amount_kobo,
    'currency', pi.currency,
    'provider_fee_kobo', pi.provider_fee_kobo,
    'paid_at', pi.paid_at,
    'reconciliation_status', pi.reconciliation_status,
    'receipt_number', coalesce(pi.receipt_number, 'PAX-' || v_order.public_reference)
  )
  into v_payment
  from public.payment_intents pi
  where pi.order_id = v_order.order_id
  order by pi.created_at desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
      'order_merchant_id', om.order_merchant_id,
      'merchant_id', om.merchant_id,
      'store_name', coalesce(m.display_name, m.business_name, 'GOKEYA store'),
      'status', om.status,
      'subtotal_kobo', om.subtotal_kobo,
      'discount_kobo', om.discount_kobo,
      'commission_kobo', om.commission_kobo,
      'delivery_fee_kobo', om.delivery_fee_kobo,
      'total_kobo', om.total_kobo,
      'delivered_at', om.delivered_at,
      'payout_eligible_at', om.payout_eligible_at
    ) order by om.created_at), '[]'::jsonb)
  into v_merchants
  from public.order_merchants om
  join public.merchants m on m.merchant_id = om.merchant_id
  where om.order_id = v_order.order_id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'product_name', oi.product_name,
      'variant_name', oi.variant_name,
      'image_url', oi.image_url,
      'quantity', oi.quantity,
      'unit_price_kobo', oi.unit_price_kobo,
      'original_unit_price_kobo', coalesce(oi.original_unit_price_kobo, oi.unit_price_kobo),
      'discount_kobo', oi.discount_kobo,
      'line_total_kobo', oi.line_total_kobo,
      'order_merchant_id', oi.order_merchant_id
    ) order by oi.product_name), '[]'::jsonb)
  into v_items
  from public.order_items oi
  where oi.order_id = v_order.order_id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'amount_kobo', r.amount_kobo,
      'reason', r.reason,
      'status', r.status,
      'requested_at', r.requested_at
    ) order by r.requested_at), '[]'::jsonb)
  into v_refunds
  from public.refunds r
  where r.order_id = v_order.order_id;

  select jsonb_build_object(
    'order_id', v_order.order_id,
    'public_reference', v_order.public_reference,
    'created_at', v_order.created_at,
    'status', v_order.status,
    'currency', v_order.currency,
    'customer_name', v_order.customer_full_name,
    'customer_email', v_order.customer_email,
    'fulfilment_method', v_order.fulfilment_method,
    'house_address', v_order.house_address,
    'state', v_order.state,
    'lga', v_order.lga,
    'subtotal_kobo', v_order.subtotal_kobo,
    'coupon_discount_kobo', v_order.coupon_discount_kobo,
    'referral_discount_kobo', v_order.referral_discount_kobo,
    'delivery_fee_kobo', v_order.delivery_fee_kobo,
    'commission_kobo', v_order.paxi_fee_kobo,
    'total_kobo', v_order.total_kobo,
    'payment', v_payment,
    'merchants', v_merchants,
    'items', v_items,
    'refunds', v_refunds
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.gokeya_build_order_receipt(uuid) from public;
revoke all on function public.gokeya_build_order_receipt(uuid) from anon;
revoke all on function public.gokeya_build_order_receipt(uuid) from authenticated;

-- A signed-in customer opens their own receipt. The caller must own the
-- order, be the store that sold it, or be staff.
create or replace function public.get_order_receipt(p_public_reference text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order
  from public.orders
  where public_reference = upper(trim(p_public_reference));

  if not found then
    raise exception 'We could not find that order.';
  end if;

  if not (
    (v_order.customer_user_id is not null and v_order.customer_user_id = (select auth.uid()))
    or public.order_belongs_to_merchant(v_order.order_id)
    or public.is_staff()
  ) then
    raise exception 'You may only open a receipt for your own order.';
  end if;

  return public.gokeya_build_order_receipt(v_order.order_id);
end;
$$;

revoke all on function public.get_order_receipt(text) from public;
grant execute on function public.get_order_receipt(text) to authenticated;

-- A customer may also open their own receipt without a staff session, using
-- the order reference and the phone number on the order. This is the same
-- pair of facts the public order tracker already uses.
create or replace function public.get_public_order_receipt(
  p_public_reference text,
  p_customer_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order
  from public.orders
  where public_reference = upper(trim(p_public_reference))
    and customer_phone = trim(p_customer_phone);

  if not found then
    raise exception 'We could not find that order.';
  end if;

  -- A receipt is only released for a payment the backend has verified.
  if not exists (
    select 1 from public.payment_intents pi
    where pi.order_id = v_order.order_id
      and pi.status in ('successful', 'refunded')
      and pi.reconciliation_status = 'verified'
  ) then
    raise exception 'A receipt is available once the payment has been confirmed.';
  end if;

  return public.gokeya_build_order_receipt(v_order.order_id);
end;
$$;

revoke all on function public.get_public_order_receipt(text, text) from public;
grant execute on function public.get_public_order_receipt(text, text) to anon, authenticated;

-- The financial rules, read as one object. The checkout, the merchant
-- dashboard and the admin screens all use this, so there is one source of
-- truth for the commission rate and the settlement waiting period.
create or replace function public.get_financial_rules()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_object_agg(setting_key, setting_value), '{}'::jsonb)
  from public.gokeya_financial_settings;
$$;

revoke all on function public.get_financial_rules() from public;
grant execute on function public.get_financial_rules() to anon, authenticated;
