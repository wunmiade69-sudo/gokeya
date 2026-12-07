-- 0053_payment_receipt_intent_selection.rollback.sql
-- Manual rollback for 0053_payment_receipt_intent_selection.sql.
--
-- This reverses the receipt payment selection on the STAGING project. It is
-- applied by hand only, and only when the owner asks for it. It is NOT part
-- of the automatic migration path.
--
-- What it does
-- ------------
--   * restores gokeya_build_order_receipt() exactly as migration 0049 wrote
--     it: the receipt carries whichever payment intent was created most
--     recently, whatever its status.
--
-- WARNING
-- -------
-- The definition restored here has two known defects. Rolling back to it
-- puts them back:
--
--   1. The latest intent is not necessarily a successful one. A customer
--      who paid and then made a second, failed attempt would be sent a
--      receipt saying the payment FAILED for an order that had been paid.
--   2. The ordering was not deterministic: every row written in one
--      transaction shares the same created_at, so "the most recent" was
--      decided by an unspecified tie-break and two receipts of the same
--      order could differ.
--
-- Keeping the fixed function is safer. If the receipt is not shown to
-- customers yet, the right answer is normally to do nothing at all.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any receipt, order, payment or ledger row.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0053_payment_receipt_intent_selection.rollback.sql
--   commit;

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
