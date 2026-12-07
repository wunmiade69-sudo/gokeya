-- Read-only verification of the DEPLOYED authoritative split. No fixtures,
-- financial records, configuration, schema, users or payment providers change.
-- Run only after verifying the MCP project URL is the approved staging URL.
-- Amounts are integer kobo; 1000000 kobo = NGN 10,000.
begin read only;
set local statement_timeout = '20s';

with available_stores as (
  select merchant_id, coalesce(default_delivery_fee_kobo, 0)::bigint as delivery_kobo
  from public.merchants
  where delivery_enabled and coalesce(default_delivery_fee_kobo, 0) >= 0
  order by merchant_id
  limit 2
), stores as (
  select array_agg(merchant_id order by merchant_id) as ids,
         array_agg(delivery_kobo order by merchant_id) as fees
  from available_stores
), cases as (
  select c.* from stores s cross join lateral (values
    ('one_product_no_discount', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 1000000)),
      1000000::bigint, 0::bigint, 0::bigint, 50000::bigint, 0::bigint, 1000000::bigint, 950000::bigint, 1),
    ('quantity_three', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 3, 'unit_price_kobo', 1000000)),
      3000000, 0, 0, 150000, 0, 3000000, 2850000, 1),
    ('multiple_products_quantity', 'pickup',
      jsonb_build_array(
        jsonb_build_object('merchant_id', s.ids[1], 'product_id', 'synthetic-a', 'quantity', 2, 'unit_price_kobo', 1000000),
        jsonb_build_object('merchant_id', s.ids[1], 'product_id', 'synthetic-b', 'quantity', 3, 'unit_price_kobo', 400000)),
      3200000, 0, 0, 160000, 0, 3200000, 3040000, 1),
    ('multiple_stores_quantity', 'pickup',
      jsonb_build_array(
        jsonb_build_object('merchant_id', s.ids[1], 'quantity', 2, 'unit_price_kobo', 1000000),
        jsonb_build_object('merchant_id', s.ids[2], 'quantity', 3, 'unit_price_kobo', 200000)),
      2600000, 0, 0, 130000, 0, 2600000, 2470000, 2),
    ('delivery_excluded_from_commission', 'delivery',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 1000000)),
      1000000, 0, 0, 50000, s.fees[1], 1000000 + s.fees[1], 950000 + s.fees[1], 1),
    ('separate_store_funded_voucher', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 1000000,
        'discount_kobo', 100000, 'merchant_funded_kobo', 100000)),
      1000000, 100000, 0, 45000, 0, 900000, 855000, 1),
    ('separate_platform_funded_promotion', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 1000000,
        'discount_kobo', 100000, 'platform_funded_kobo', 100000)),
      1000000, 0, 100000, 50000, 0, 900000, 950000, 1),
    ('mixed_separate_discounts', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 1000000,
        'discount_kobo', 150000, 'merchant_funded_kobo', 100000, 'platform_funded_kobo', 50000)),
      1000000, 100000, 50000, 45000, 0, 850000, 855000, 1),
    ('fully_store_discounted_product', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 1000000,
        'discount_kobo', 1000000, 'merchant_funded_kobo', 1000000)),
      1000000, 1000000, 0, 0, 0, 0, 0, 1),
    ('integer_kobo_rounding_per_store_aggregate', 'pickup',
      jsonb_build_array(jsonb_build_object('merchant_id', s.ids[1], 'quantity', 3, 'unit_price_kobo', 10)),
      30, 0, 0, 2, 0, 30, 28, 1),
    ('rounding_independent_between_stores', 'pickup',
      jsonb_build_array(
        jsonb_build_object('merchant_id', s.ids[1], 'quantity', 1, 'unit_price_kobo', 10),
        jsonb_build_object('merchant_id', s.ids[2], 'quantity', 1, 'unit_price_kobo', 10)),
      20, 0, 0, 2, 0, 20, 18, 2)
  ) as c(case_name, method, items, subtotal, store_discount, platform_discount,
    commission, delivery, customer_total, merchant_net, store_count)
), evaluated as (
  select c.*, public.calculate_marketplace_split(c.items, c.method) as actual
  from cases c
), checked as (
  select e.case_name, e.actual,
    jsonb_build_object('subtotal_kobo', e.subtotal,
      'discount_kobo', e.store_discount + e.platform_discount,
      'merchant_discount_kobo', e.store_discount, 'platform_discount_kobo', e.platform_discount,
      'eligible_subtotal_kobo', e.subtotal - e.store_discount,
      'commission_kobo', e.commission, 'delivery_fee_kobo', e.delivery,
      'total_kobo', e.customer_total) as expected_totals,
    e.merchant_net as expected_merchant_net_kobo,
    (select sum((m->>'merchant_net_kobo')::bigint)
      from jsonb_array_elements(e.actual->'merchants') m) as actual_merchant_net_kobo,
    e.store_count,
    (select bool_and(
      (m->>'total_kobo')::bigint = (m->>'subtotal_kobo')::bigint - (m->>'discount_kobo')::bigint + (m->>'delivery_fee_kobo')::bigint
      and (m->>'merchant_net_kobo')::bigint = (m->>'eligible_subtotal_kobo')::bigint - (m->>'commission_kobo')::bigint + (m->>'delivery_fee_kobo')::bigint
      and (m->>'commission_kobo')::bigint = ((m->>'eligible_subtotal_kobo')::bigint * 500 + 5000) / 10000
    ) from jsonb_array_elements(e.actual->'merchants') m) as per_store_balances
  from evaluated e
), results as (
  select *, coalesce(
    actual->'totals' = expected_totals
    and actual_merchant_net_kobo = expected_merchant_net_kobo
    and (actual->>'commission_bps')::integer = 500
    and jsonb_array_length(actual->'merchants') = store_count
    and per_store_balances, false) as passed
  from checked
)
select jsonb_build_object(
  'checked_at', now(), 'read_only', current_setting('transaction_read_only'),
  'scope', 'Deployed split function with synthetic item inputs and existing store delivery settings; no order or money write',
  'available_store_count', (select count(*) from available_stores),
  'enabled_provider_count', (select count(*) from public.payment_providers where is_enabled),
  'passed', count(*) filter (where passed), 'failed', count(*) filter (where not passed),
  'results', jsonb_agg(jsonb_build_object('case', case_name, 'passed', passed,
    'expected_totals', expected_totals, 'actual_totals', actual->'totals',
    'expected_merchant_net_kobo', expected_merchant_net_kobo,
    'actual_merchant_net_kobo', actual_merchant_net_kobo,
    'per_store_balances', per_store_balances) order by case_name)
) as commission_regression from results;
rollback;
