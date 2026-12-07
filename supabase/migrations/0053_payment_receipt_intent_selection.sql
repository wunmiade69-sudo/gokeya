-- 0053_payment_receipt_intent_selection.sql
-- A correctness fix to the receipt builder.
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0053_payment_receipt_intent_selection.rollback.sql.
--
-- What was wrong
-- --------------
-- gokeya_build_order_receipt() filled the receipt's "payment" section with
-- whatever payment intent happened to be the most recent:
--
--   ... from public.payment_intents pi
--    where pi.order_id = v_order.order_id
--    order by pi.created_at desc
--    limit 1;
--
-- Two problems follow from that.
--
-- 1. The latest intent is not necessarily a successful one. A customer who
--    paid successfully and then made a second, failed attempt would be sent
--    a receipt saying the payment FAILED, for an order that had in fact
--    been paid. The receipt would contradict the order.
--
-- 2. The ordering was not deterministic. Every row written in one
--    transaction shares the same created_at, so "the most recent" was
--    decided by an unspecified tie-break and could differ between two
--    identical receipts of the same order.
--
-- The fix
-- --------
-- The builder now selects only an intent that the backend has VERIFIED as
-- successful or refunded, and it orders by the time the payment was made,
-- then by creation, then by the intent id. The receipt therefore always
-- carries the payment that actually settled the order, and two receipts of
-- the same order are identical.
--
-- The outer wrapper get_public_order_receipt() already refused to release
-- a receipt unless a verified payment existed; this change makes the
-- receipt carry that same verified payment rather than an arbitrary one.
--
-- No table, column, grant or policy is changed by this migration. Only the
-- builder function is replaced. No money moves and no provider is
-- contacted.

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

  -- Only a payment the backend has verified is shown. A later failed
  -- attempt never replaces the payment that actually settled the order.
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
    and pi.status in ('successful', 'refunded')
    and pi.reconciliation_status = 'verified'
  order by pi.paid_at desc nulls last, pi.created_at desc, pi.payment_intent_id desc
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
