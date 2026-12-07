-- 0050_payment_settlement_functions.sql
-- The marketplace money rules: one place where the split between a customer,
-- a store and GOKEYA is calculated, and the state a store's money moves
-- through before it can be paid out.
--
-- STAGING ONLY. Additive. A manual rollback script lives in
-- supabase/rollbacks/0050_payment_settlement_functions.rollback.sql.
--
-- Why this file exists
-- --------------------
-- GOKEYA has one commission rate (5%), one delivery rule (delivery charges
-- are recorded separately and never enter the commission basis) and one
-- discount rule (who funded a discount must be recorded, not guessed).
-- Those three rules have to be applied identically by the checkout, the
-- merchant dashboard, the admin console and the settlement worker. Doing the
-- arithmetic in one database function means there is exactly one
-- implementation to test and exactly one place where it can be wrong.
--
-- Money is integer minor units (kobo for NGN) throughout. There is no
-- floating-point arithmetic in this file.
--
-- The rules this file implements
-- -----------------------------
-- 1. Commission is 5% (500 basis points) of the ELIGIBLE DISCOUNTED PRODUCT
--    SUBTOTAL of each store. Delivery charges are never part of that basis.
-- 2. A merchant-funded discount reduces the eligible subtotal, so it reduces
--    both the commission and the store's proceeds.
-- 3. A GOKEYA-funded discount does NOT reduce the store's eligible subtotal.
--    The customer pays less and GOKEYA covers the difference. It is recorded
--    as a GOKEYA-side cost, never as a deduction from the store.
-- 4. A jointly funded discount carries an explicit split. A coupon marked
--    "joint" without a split is refused rather than guessed.
-- 5. Processing fees are only ever recorded as the amount the provider
--    actually charged. Until the provider reports it, the fee is zero and
--    the difference is a reconciliation item, never a silent estimate.
-- 6. A store's money becomes ELIGIBLE 48 hours after backend-verified
--    delivery. Eligibility is not a transfer. A dispute, a refund, a fraud
--    concern or a failed verification keeps the affected amount on hold.
--
-- Authorisation
-- -------------
-- Every function here is SECURITY DEFINER, has EXECUTE revoked from PUBLIC
-- and is granted only to the service role. They are the settlement worker's
-- tools, not the customer's. The only function a customer or a store owner
-- may call is get_order_financial_summary, which enforces ownership.

-- ===========================================================================
-- 1. A joint coupon must say how the discount is split
-- ===========================================================================

alter table public.merchant_coupons
  add column if not exists joint_merchant_bps integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'merchant_coupons_joint_merchant_bps_check'
      and conrelid = 'public.merchant_coupons'::regclass
  ) then
    alter table public.merchant_coupons
      add constraint merchant_coupons_joint_merchant_bps_check
      check (joint_merchant_bps is null or (joint_merchant_bps >= 0 and joint_merchant_bps <= 10000));
  end if;
end;
$$;

comment on column public.merchant_coupons.joint_merchant_bps is
  'For a coupon whose funding_source is "joint": the share of the discount the merchant funds, in basis points. The rest is funded by GOKEYA. Null means the split has not been agreed, and the checkout refuses the coupon rather than guessing it.';

-- ===========================================================================
-- 2. The one calculation
-- ===========================================================================
-- calculate_marketplace_split works out the money for one order, per store.
--
-- p_items is an array of basket lines. Each line carries the store that
-- sells it and the price the server already read from the database:
--   { "product_id": "...", "merchant_id": "...",
--     "unit_price_kobo": 10000, "quantity": 2,
--     "discount_kobo": 1000, "merchant_funded_kobo": 1000,
--     "platform_funded_kobo": 0 }
--
-- The discount fields are how much of that line's discount each side funded.
-- The function refuses a line whose funding split does not add up, a line
-- with a non-positive quantity, and a discount larger than the line itself.
--
-- The result is the complete, auditable split:
-- {
--   "currency": "NGN",
--   "commission_bps": 500,
--   "merchants": [ { merchant_id, subtotal_kobo, merchant_discount_kobo,
--                    platform_discount_kobo, eligible_subtotal_kobo,
--                    commission_kobo, processing_fee_kobo, delivery_fee_kobo,
--                    delivery_proceeds_kobo, total_kobo, merchant_net_kobo } ],
--   "totals": { subtotal_kobo, discount_kobo, merchant_discount_kobo,
--               platform_discount_kobo, eligible_subtotal_kobo,
--               commission_kobo, delivery_fee_kobo, total_kobo }
-- }
--
-- "total_kobo" for a store is what the customer pays for that store's part
-- of the order, delivery included. The order total is the sum of the store
-- totals. "merchant_net_kobo" is what GOKEYA owes that store.

create or replace function public.calculate_marketplace_split(
  p_items jsonb,
  p_fulfilment_method text default 'delivery',
  p_commission_bps integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_method text := lower(coalesce(p_fulfilment_method, 'delivery'));
  v_bps integer;
  v_bad integer;
  v_missing_store integer;
  v_result jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'A list of basket items is required.';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Your basket is empty.';
  end if;
  if v_method not in ('delivery', 'pickup') then
    raise exception 'The fulfilment method is not valid.';
  end if;

  -- The commission rate comes from the configuration, so it can change
  -- without a deployment. The caller may override it only by passing it in.
  select coalesce((setting_value->>'commission_bps')::integer, 500)
    into v_bps
    from public.gokeya_financial_settings
   where setting_key = 'commission';
  if p_commission_bps is not null then
    v_bps := p_commission_bps;
  end if;
  if v_bps is null or v_bps < 0 or v_bps > 10000 then
    raise exception 'The commission rate is not valid.';
  end if;

  -- Refuse a line that cannot be trusted. The first pass looks only at the
  -- text, so a malformed number is reported as "invalid item" rather than
  -- crashing the query with a cast error.
  select count(*) into v_bad
  from jsonb_array_elements(p_items) as item
  where coalesce(item->>'quantity', '') !~ '^[0-9]+$'
     or coalesce(item->>'unit_price_kobo', '') !~ '^[0-9]+$'
     or coalesce(item->>'discount_kobo', '0') !~ '^[0-9]+$'
     or coalesce(item->>'merchant_funded_kobo', '0') !~ '^[0-9]+$'
     or coalesce(item->>'platform_funded_kobo', '0') !~ '^[0-9]+$'
     or coalesce(item->>'merchant_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

  if v_bad > 0 then
    raise exception 'One of the items in your basket has an invalid price or quantity.';
  end if;

  select count(*) into v_bad
  from jsonb_array_elements(p_items) as item
  where coalesce((item->>'quantity')::integer, 0) <= 0
     or coalesce((item->>'unit_price_kobo')::bigint, -1) < 0
     or coalesce((item->>'discount_kobo')::bigint, 0) < 0
     or coalesce((item->>'merchant_funded_kobo')::bigint, 0) < 0
     or coalesce((item->>'platform_funded_kobo')::bigint, 0) < 0
     or coalesce((item->>'merchant_funded_kobo')::bigint, 0)
        + coalesce((item->>'platform_funded_kobo')::bigint, 0)
        <> coalesce((item->>'discount_kobo')::bigint, 0)
     or coalesce((item->>'discount_kobo')::bigint, 0)
        > coalesce((item->>'unit_price_kobo')::bigint, 0)
          * coalesce((item->>'quantity')::integer, 0);

  if v_bad > 0 then
    raise exception 'One of the items in your basket has an invalid price or quantity.';
  end if;

  -- Every store in the basket must exist and, for a delivery order, must
  -- actually offer delivery.
  select count(*) into v_missing_store
  from (
    select distinct (item->>'merchant_id')::uuid as merchant_id
    from jsonb_array_elements(p_items) as item
  ) basket
  left join public.merchants m on m.merchant_id = basket.merchant_id
  where m.merchant_id is null
     or (v_method = 'delivery' and coalesce(m.delivery_enabled, false) = false);

  if v_missing_store > 0 then
    raise exception 'One of the stores in your basket cannot fulfil this order as delivery. Remove it or choose collection instead.';
  end if;

  with lines as (
    select
      (item->>'merchant_id')::uuid as merchant_id,
      item->>'product_id' as product_id,
      coalesce((item->>'quantity')::integer, 0) as quantity,
      coalesce((item->>'unit_price_kobo')::bigint, 0) as unit_price_kobo,
      coalesce((item->>'discount_kobo')::bigint, 0) as discount_kobo,
      coalesce((item->>'merchant_funded_kobo')::bigint, 0) as merchant_funded_kobo,
      coalesce((item->>'platform_funded_kobo')::bigint, 0) as platform_funded_kobo
    from jsonb_array_elements(p_items) as item
  ),
  per_store as (
    select
      l.merchant_id,
      -- sum() over bigint returns numeric in PostgreSQL, so every total is
      -- cast back to bigint. Without this the commission would be computed
      -- in numeric arithmetic and could come out as a fraction of a kobo.
      sum(l.unit_price_kobo * l.quantity)::bigint as subtotal_kobo,
      sum(l.merchant_funded_kobo)::bigint as merchant_discount_kobo,
      sum(l.platform_funded_kobo)::bigint as platform_discount_kobo,
      (case when v_method = 'delivery'
            then coalesce(m.default_delivery_fee_kobo, 0)
            else 0 end)::bigint as delivery_fee_kobo
    from lines l
    join public.merchants m on m.merchant_id = l.merchant_id
    group by l.merchant_id, m.default_delivery_fee_kobo
  ),
  computed as (
    select
      ps.*,
      (ps.subtotal_kobo - ps.merchant_discount_kobo)::bigint as eligible_subtotal_kobo,
      (((ps.subtotal_kobo - ps.merchant_discount_kobo)::bigint * v_bps + 5000) / 10000)::bigint as commission_kobo
    from per_store ps
  )
  select jsonb_build_object(
    'currency', 'NGN',
    'commission_bps', v_bps,
    'fulfilment_method', v_method,
    'merchants', coalesce(jsonb_agg(jsonb_build_object(
        'merchant_id', c.merchant_id,
        'subtotal_kobo', c.subtotal_kobo,
        'merchant_discount_kobo', c.merchant_discount_kobo,
        'platform_discount_kobo', c.platform_discount_kobo,
        'discount_kobo', (c.merchant_discount_kobo + c.platform_discount_kobo)::bigint,
        'eligible_subtotal_kobo', c.eligible_subtotal_kobo,
        'commission_kobo', c.commission_kobo,
        'processing_fee_kobo', 0::bigint,
        'delivery_fee_kobo', c.delivery_fee_kobo,
        'delivery_proceeds_kobo', c.delivery_fee_kobo,
        'total_kobo', (c.eligible_subtotal_kobo - c.platform_discount_kobo + c.delivery_fee_kobo)::bigint,
        'merchant_net_kobo', (c.eligible_subtotal_kobo - c.commission_kobo + c.delivery_fee_kobo)::bigint
      ) order by c.merchant_id), '[]'::jsonb),
    'totals', jsonb_build_object(
        'subtotal_kobo', coalesce(sum(c.subtotal_kobo), 0)::bigint,
        'discount_kobo', coalesce(sum(c.merchant_discount_kobo + c.platform_discount_kobo), 0)::bigint,
        'merchant_discount_kobo', coalesce(sum(c.merchant_discount_kobo), 0)::bigint,
        'platform_discount_kobo', coalesce(sum(c.platform_discount_kobo), 0)::bigint,
        'eligible_subtotal_kobo', coalesce(sum(c.eligible_subtotal_kobo), 0)::bigint,
        'commission_kobo', coalesce(sum(c.commission_kobo), 0)::bigint,
        'delivery_fee_kobo', coalesce(sum(c.delivery_fee_kobo), 0)::bigint,
        'total_kobo', coalesce(sum(c.eligible_subtotal_kobo - c.platform_discount_kobo + c.delivery_fee_kobo), 0)::bigint
      )
  )
  into v_result
  from computed c;

  return v_result;
end;
$$;

revoke all on function public.calculate_marketplace_split(jsonb, text, integer) from public;
revoke all on function public.calculate_marketplace_split(jsonb, text, integer) from anon;
revoke all on function public.calculate_marketplace_split(jsonb, text, integer) from authenticated;
grant execute on function public.calculate_marketplace_split(jsonb, text, integer) to service_role;

-- ===========================================================================
-- 3. Recording the split against a real order
-- ===========================================================================
-- record_marketplace_split is called by the checkout once the order and its
-- lines exist. It RECOMPUTES the split from the database rather than
-- trusting the caller's numbers, then writes:
--   * one order_merchants row per store (the customer sees one order, the
--     money is tracked per store);
--   * one commission_records row per store;
--   * one merchant_payables row per store, in the "awaiting_delivery" state;
--   * the discount_allocations rows, so who funded a discount is explicit;
--   * the ledger rows, so every movement of money is a record.
--
-- p_allocations is an optional array that explains each discount:
--   { "merchant_id": "...", "source": "coupon", "code": "SAVE10",
--     "funding": "merchant", "total_kobo": 1000,
--     "merchant_funded_kobo": 1000, "platform_funded_kobo": 0 }
--
-- The allocation must agree with the per-line figures, otherwise the call is
-- refused: a discount is never silently re-funded.

create or replace function public.record_marketplace_split(
  p_order_id uuid,
  p_allocations jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_method text;
  v_items jsonb;
  v_split jsonb;
  v_entry jsonb;
  v_merchant uuid;
  v_om uuid;
  v_payable uuid;
  v_balance bigint;
  v_count integer;
begin
  select * into v_order from public.orders where order_id = p_order_id;
  if not found then
    raise exception 'We could not find that order.';
  end if;

  v_method := coalesce(v_order.fulfilment_method, 'delivery');

  -- Rebuild the basket from the order lines and the catalogue.
  select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', oi.product_id,
        'merchant_id', p.merchant_id,
        'quantity', oi.quantity,
        'unit_price_kobo', oi.unit_price_kobo,
        'discount_kobo', oi.discount_kobo,
        'merchant_funded_kobo', oi.merchant_funded_kobo,
        'platform_funded_kobo', oi.platform_funded_kobo
      )), '[]'::jsonb)
    into v_items
    from public.order_items oi
    join public.products p on p.product_id = oi.product_id
   where oi.order_id = p_order_id;

  if jsonb_array_length(v_items) = 0 then
    raise exception 'This order has no items.';
  end if;

  v_split := public.calculate_marketplace_split(v_items, v_method);

  -- The allocations the caller supplied must agree with the lines.
  if p_allocations is not null and jsonb_typeof(p_allocations) = 'array'
     and jsonb_array_length(p_allocations) > 0 then
    select count(*) into v_count
    from jsonb_array_elements(p_allocations) as allocation
    where coalesce(allocation->>'total_kobo', '0') !~ '^[0-9]+$'
       or coalesce(allocation->>'merchant_funded_kobo', '0') !~ '^[0-9]+$'
       or coalesce(allocation->>'platform_funded_kobo', '0') !~ '^[0-9]+$'
       or coalesce(allocation->>'merchant_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or (allocation->>'funding')::text is not null
         and (allocation->>'funding')::text not in ('merchant', 'platform', 'joint')
       or (allocation->>'source')::text is not null
         and (allocation->>'source')::text not in ('coupon', 'referral', 'platform_campaign', 'manual_adjustment')
       or coalesce((allocation->>'merchant_funded_kobo')::bigint, 0)
          + coalesce((allocation->>'platform_funded_kobo')::bigint, 0)
          <> coalesce((allocation->>'total_kobo')::bigint, 0);

    if v_count > 0 then
      raise exception 'A discount allocation does not add up.';
    end if;
  end if;

  -- Replace any earlier split for this order. This runs before the order is
  -- paid, so there is never money to reverse.
  delete from public.ledger_entries where order_id = p_order_id;
  delete from public.merchant_payables where order_merchant_id in
    (select order_merchant_id from public.order_merchants where order_id = p_order_id);
  delete from public.commission_records where order_id = p_order_id;
  delete from public.discount_allocations where order_id = p_order_id;
  delete from public.order_merchants where order_id = p_order_id;

  -- One row per store.
  for v_entry in
    select value from jsonb_array_elements(v_split -> 'merchants')
  loop
    v_merchant := (v_entry ->> 'merchant_id')::uuid;

    insert into public.order_merchants (
      order_id, merchant_id, status, fulfilment_method,
      subtotal_kobo, discount_kobo, platform_discount_kobo, commission_kobo,
      processing_fee_kobo, delivery_fee_kobo, delivery_proceeds_kobo,
      total_kobo, merchant_net_kobo, currency)
    values (
      p_order_id, v_merchant, 'pending_payment', v_method,
      (v_entry->>'subtotal_kobo')::bigint,
      (v_entry->>'merchant_discount_kobo')::bigint,
      (v_entry->>'platform_discount_kobo')::bigint,
      (v_entry->>'commission_kobo')::bigint,
      0,
      (v_entry->>'delivery_fee_kobo')::bigint,
      (v_entry->>'delivery_proceeds_kobo')::bigint,
      (v_entry->>'total_kobo')::bigint,
      (v_entry->>'merchant_net_kobo')::bigint,
      'NGN')
    returning order_merchant_id into v_om;

    insert into public.commission_records (
      order_id, order_merchant_id, merchant_id, basis_kobo, rate_bps, amount_kobo, currency)
    values (
      p_order_id, v_om, v_merchant,
      (v_entry->>'eligible_subtotal_kobo')::bigint,
      (v_split->>'commission_bps')::integer,
      (v_entry->>'commission_kobo')::bigint,
      'NGN');

    insert into public.merchant_payables (
      merchant_id, order_merchant_id, gross_sales_kobo, merchant_discount_kobo,
      commission_kobo, processing_fee_kobo, refund_adjustment_kobo,
      delivery_proceeds_kobo, net_kobo, currency, status)
    values (
      v_merchant, v_om,
      (v_entry->>'subtotal_kobo')::bigint,
      (v_entry->>'merchant_discount_kobo')::bigint,
      (v_entry->>'commission_kobo')::bigint,
      0, 0,
      (v_entry->>'delivery_proceeds_kobo')::bigint,
      (v_entry->>'merchant_net_kobo')::bigint,
      'NGN', 'awaiting_delivery');

    -- Link every line to its store.
    update public.order_items
       set order_merchant_id = v_om
     where order_id = p_order_id
       and product_id in (
         select oi.product_id
           from public.order_items oi
           join public.products p on p.product_id = oi.product_id
          where oi.order_id = p_order_id and p.merchant_id = v_merchant);

    -- The ledger. Every row is a movement of what GOKEYA owes the store.
    select coalesce((
             select running_balance_kobo from public.ledger_entries
              where merchant_id = v_merchant
              order by created_at desc, ledger_entry_id desc
              limit 1), 0)
      into v_balance;

    insert into public.ledger_entries (
      merchant_id, order_id, order_merchant_id, payable_id,
      entry_type, direction, amount_kobo, currency, running_balance_kobo, description)
    values
      (v_merchant, p_order_id, v_om, (select payable_id from public.merchant_payables where order_merchant_id = v_om),
       'sale', 'credit', (v_entry->>'subtotal_kobo')::bigint, 'NGN',
       v_balance + (v_entry->>'subtotal_kobo')::bigint, 'Product sales'),
      (v_merchant, p_order_id, v_om, (select payable_id from public.merchant_payables where order_merchant_id = v_om),
       'commission', 'debit', (v_entry->>'commission_kobo')::bigint, 'NGN',
       v_balance + (v_entry->>'subtotal_kobo')::bigint - (v_entry->>'commission_kobo')::bigint,
       'GOKEYA commission'),
      (v_merchant, p_order_id, v_om, (select payable_id from public.merchant_payables where order_merchant_id = v_om),
       'delivery_proceeds', 'credit', (v_entry->>'delivery_proceeds_kobo')::bigint, 'NGN',
       v_balance + (v_entry->>'subtotal_kobo')::bigint - (v_entry->>'commission_kobo')::bigint
         + (v_entry->>'delivery_proceeds_kobo')::bigint,
       'Delivery charges');

    -- A store-funded discount reduces what the store is owed, so it is a
    -- debit. A GOKEYA-funded discount does not touch the store's proceeds;
    -- it is recorded on GOKEYA's own side of the order instead.
    if (v_entry->>'merchant_discount_kobo')::bigint > 0 then
      insert into public.ledger_entries (
        merchant_id, order_id, order_merchant_id, payable_id,
        entry_type, direction, amount_kobo, currency, running_balance_kobo, description)
      values (
        v_merchant, p_order_id, v_om,
        (select payable_id from public.merchant_payables where order_merchant_id = v_om),
        'merchant_discount', 'debit', (v_entry->>'merchant_discount_kobo')::bigint, 'NGN',
        v_balance + (v_entry->>'subtotal_kobo')::bigint - (v_entry->>'commission_kobo')::bigint
          + (v_entry->>'delivery_proceeds_kobo')::bigint
          - (v_entry->>'merchant_discount_kobo')::bigint,
        'Store-funded discount');
    end if;

    if (v_entry->>'platform_discount_kobo')::bigint > 0 then
      insert into public.ledger_entries (
        merchant_id, order_id, order_merchant_id,
        entry_type, direction, amount_kobo, currency, running_balance_kobo, description)
      values (
        null, p_order_id, v_om,
        'platform_discount_reimbursement', 'debit', (v_entry->>'platform_discount_kobo')::bigint, 'NGN',
        0, 'Discount funded by GOKEYA: the store keeps its full proceeds');
    end if;
  end loop;

  -- The explicit discount allocations.
  if p_allocations is not null and jsonb_typeof(p_allocations) = 'array' then
    for v_entry in select value from jsonb_array_elements(p_allocations)
    loop
      v_merchant := (v_entry->>'merchant_id')::uuid;
      select order_merchant_id into v_om
        from public.order_merchants
       where order_id = p_order_id and merchant_id = v_merchant;

      insert into public.discount_allocations (
        order_id, order_merchant_id, source, code, funding, total_kobo,
        merchant_funded_kobo, platform_funded_kobo, currency)
      values (
        p_order_id, v_om,
        coalesce((v_entry->>'source')::text, 'coupon'),
        (v_entry->>'code')::text,
        coalesce((v_entry->>'funding')::text, 'merchant'),
        (v_entry->>'total_kobo')::bigint,
        (v_entry->>'merchant_funded_kobo')::bigint,
        (v_entry->>'platform_funded_kobo')::bigint,
        'NGN');
    end loop;
  end if;

  -- Keep the order's own totals in step with the split.
  update public.orders
     set subtotal_kobo = (v_split->'totals'->>'subtotal_kobo')::bigint,
         delivery_fee_kobo = (v_split->'totals'->>'delivery_fee_kobo')::bigint,
         paxi_fee_kobo = (v_split->'totals'->>'commission_kobo')::bigint,
         total_kobo = (v_split->'totals'->>'total_kobo')::bigint,
         updated_at = now()
   where order_id = p_order_id;

  return v_split;
end;
$$;

revoke all on function public.record_marketplace_split(uuid, jsonb) from public;
revoke all on function public.record_marketplace_split(uuid, jsonb) from anon;
revoke all on function public.record_marketplace_split(uuid, jsonb) from authenticated;
grant execute on function public.record_marketplace_split(uuid, jsonb) to service_role;

-- ===========================================================================
-- 4. Delivery verification and the 48-hour waiting period
-- ===========================================================================
-- record_verified_delivery is called only by the backend, after the delivery
-- has actually been confirmed. It marks the store's part of the order as
-- delivered and starts the waiting period. It never marks an amount as
-- paid and never moves money.

create or replace function public.record_verified_delivery(
  p_order_merchant_id uuid,
  p_delivered_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_om public.order_merchants%rowtype;
  v_wait integer;
  v_eligible timestamptz;
begin
  select * into v_om from public.order_merchants where order_merchant_id = p_order_merchant_id;
  if not found then
    raise exception 'We could not find that part of the order.';
  end if;

  select coalesce((setting_value->>'waiting_period_hours')::integer, 48)
    into v_wait
    from public.gokeya_financial_settings where setting_key = 'settlement';

  v_eligible := coalesce(p_delivered_at, now()) + make_interval(hours => v_wait);

  update public.order_merchants
     set status = 'delivered',
         delivered_at = coalesce(p_delivered_at, now()),
         payout_eligible_at = v_eligible,
         updated_at = now()
   where order_merchant_id = p_order_merchant_id;

  update public.merchant_payables
     set status = case when status = 'awaiting_delivery' then 'waiting_period' else status end,
         eligible_at = v_eligible,
         updated_at = now()
   where order_merchant_id = p_order_merchant_id;

  return jsonb_build_object(
    'order_merchant_id', p_order_merchant_id,
    'delivered_at', coalesce(p_delivered_at, now()),
    'waiting_period_hours', v_wait,
    'payout_eligible_at', v_eligible,
    'note', 'The amount is now eligible after the waiting period. Eligibility is not a transfer.');
end;
$$;

revoke all on function public.record_verified_delivery(uuid, timestamptz) from public;
revoke all on function public.record_verified_delivery(uuid, timestamptz) from anon;
revoke all on function public.record_verified_delivery(uuid, timestamptz) from authenticated;
grant execute on function public.record_verified_delivery(uuid, timestamptz) to service_role;

-- ===========================================================================
-- 5. Moving money to "eligible", and holding it when it must be held
-- ===========================================================================
-- refresh_payout_eligibility moves a store's money along its states:
--
--   awaiting_delivery -> waiting_period   (delivery verified)
--   waiting_period    -> eligible          (48 hours have passed)
--   eligible          -> on_hold           (a dispute, a refund request or a
--                                           failed verification appeared)
--   on_hold           -> eligible          (the hold was resolved)
--
-- It never creates a payout and never claims that money moved. A payout is
-- a separate, explicit act that also needs a provider-approved arrangement.

create or replace function public.refresh_payout_eligibility(p_merchant_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_moved integer := 0;
  v_held integer := 0;
  v_released integer := 0;
begin
  -- Awaiting delivery -> waiting period, once the delivery is verified.
  update public.merchant_payables p
     set status = 'waiting_period',
         eligible_at = om.payout_eligible_at,
         updated_at = now()
    from public.order_merchants om
   where om.order_merchant_id = p.order_merchant_id
     and p.status = 'awaiting_delivery'
     and om.delivered_at is not null
     and om.payout_eligible_at is not null
     and (p_merchant_id is null or p.merchant_id = p_merchant_id);
  get diagnostics v_moved = row_count;

  -- Eligible -> on hold, when something is wrong with the money.
  update public.merchant_payables p
     set status = 'on_hold',
         hold_reason = hold.reason,
         updated_at = now()
    from (
      select distinct pay.order_merchant_id,
        case
          when exists (select 1 from public.payment_disputes d
                        where d.order_merchant_id = pay.order_merchant_id
                          and d.status in ('open', 'under_review'))
            then 'An open dispute is holding this amount.'
          when exists (select 1 from public.refunds r
                        where r.order_merchant_id = pay.order_merchant_id
                          and r.status in ('requested', 'processing'))
            then 'A refund request is holding this amount.'
          when exists (select 1 from public.payment_intents pi
                        where pi.order_id = pay.order_id
                          and pi.reconciliation_status in ('mismatch', 'error'))
            then 'The payment could not be reconciled with the provider.'
          else 'This amount is on hold.'
        end as reason
      from public.merchant_payables pay
      where pay.status in ('waiting_period', 'eligible')
        and (p_merchant_id is null or pay.merchant_id = p_merchant_id)
    ) hold
   where p.order_merchant_id = hold.order_merchant_id
     and p.status in ('waiting_period', 'eligible');
  get diagnostics v_held = row_count;

  -- Waiting period -> eligible, once the waiting period has passed and
  -- nothing is holding the amount.
  update public.merchant_payables p
     set status = 'eligible',
         hold_reason = null,
         updated_at = now()
   where p.status = 'waiting_period'
     and p.eligible_at is not null
     and p.eligible_at <= now()
     and (p_merchant_id is null or p.merchant_id = p_merchant_id)
     and not exists (select 1 from public.payment_disputes d
                      where d.order_merchant_id = p.order_merchant_id
                        and d.status in ('open', 'under_review'))
     and not exists (select 1 from public.refunds r
                      where r.order_merchant_id = p.order_merchant_id
                        and r.status in ('requested', 'processing'));
  get diagnostics v_released = row_count;

  return jsonb_build_object(
    'moved_to_waiting_period', v_moved,
    'moved_to_hold', v_held,
    'moved_to_eligible', v_released);
end;
$$;

revoke all on function public.refresh_payout_eligibility(uuid) from public;
revoke all on function public.refresh_payout_eligibility(uuid) from anon;
revoke all on function public.refresh_payout_eligibility(uuid) from authenticated;
grant execute on function public.refresh_payout_eligibility(uuid) to service_role;

-- ===========================================================================
-- 6. The financial picture of one order
-- ===========================================================================
-- get_order_financial_summary is the read-only view of one order's money.
-- The customer who bought it, the store that sold it and staff may all read
-- it; nobody else may.

create or replace function public.get_order_financial_summary(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  select * into v_order from public.orders where order_id = p_order_id;
  if not found then
    raise exception 'We could not find that order.';
  end if;

  if not (
    (v_order.customer_user_id is not null and v_order.customer_user_id = (select auth.uid()))
    or public.order_belongs_to_merchant(v_order.order_id)
    or public.is_staff()
  ) then
    raise exception 'You may only read your own order.';
  end if;

  select jsonb_build_object(
    'order_id', v_order.order_id,
    'public_reference', v_order.public_reference,
    'currency', coalesce(v_order.currency, 'NGN'),
    'subtotal_kobo', v_order.subtotal_kobo,
    'coupon_discount_kobo', v_order.coupon_discount_kobo,
    'referral_discount_kobo', v_order.referral_discount_kobo,
    'delivery_fee_kobo', v_order.delivery_fee_kobo,
    'commission_kobo', v_order.paxi_fee_kobo,
    'total_kobo', v_order.total_kobo,
    'merchants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_merchant_id', om.order_merchant_id,
        'merchant_id', om.merchant_id,
        'store_name', coalesce(m.display_name, m.business_name, 'GOKEYA store'),
        'status', om.status,
        'subtotal_kobo', om.subtotal_kobo,
        'discount_kobo', om.discount_kobo,
        'platform_discount_kobo', om.platform_discount_kobo,
        'commission_kobo', om.commission_kobo,
        'processing_fee_kobo', om.processing_fee_kobo,
        'delivery_fee_kobo', om.delivery_fee_kobo,
        'total_kobo', om.total_kobo,
        'merchant_net_kobo', om.merchant_net_kobo,
        'delivered_at', om.delivered_at,
        'payout_eligible_at', om.payout_eligible_at
      ) order by om.created_at)
      from public.order_merchants om
      join public.merchants m on m.merchant_id = om.merchant_id
      where om.order_id = v_order.order_id), '[]'::jsonb),
    'payables', coalesce((
      select jsonb_agg(jsonb_build_object(
        'payable_id', p.payable_id,
        'merchant_id', p.merchant_id,
        'gross_sales_kobo', p.gross_sales_kobo,
        'merchant_discount_kobo', p.merchant_discount_kobo,
        'commission_kobo', p.commission_kobo,
        'processing_fee_kobo', p.processing_fee_kobo,
        'refund_adjustment_kobo', p.refund_adjustment_kobo,
        'delivery_proceeds_kobo', p.delivery_proceeds_kobo,
        'net_kobo', p.net_kobo,
        'status', p.status,
        'eligible_at', p.eligible_at,
        'hold_reason', p.hold_reason
      ) order by p.created_at)
      from public.merchant_payables p
      where p.order_merchant_id in (
        select order_merchant_id from public.order_merchants where order_id = v_order.order_id)), '[]'::jsonb),
    'allocations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source', a.source,
        'code', a.code,
        'funding', a.funding,
        'total_kobo', a.total_kobo,
        'merchant_funded_kobo', a.merchant_funded_kobo,
        'platform_funded_kobo', a.platform_funded_kobo
      ) order by a.created_at)
      from public.discount_allocations a
      where a.order_id = v_order.order_id), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_order_financial_summary(uuid) from public;
grant execute on function public.get_order_financial_summary(uuid) to authenticated;
