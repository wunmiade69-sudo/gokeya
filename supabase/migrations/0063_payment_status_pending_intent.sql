-- 0063_payment_status_pending_intent.sql
-- Include a pending payment intent in the customer-facing status state.
--
-- The previous status function selected only verified successful/refunded
-- intents, then contained a `processing` branch for a pending intent that its
-- query could never return. A customer could therefore see "awaiting" after
-- a provider payment had already been initiated. This preserves the rule that
-- receipts are exposed only for a verified successful payment while reporting
-- pending/created attempts as processing.
--
-- This migration changes no stored payment or order data and does not contact
-- a provider, create a payout, or enable a provider.

create or replace function public.get_order_payment_status(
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
  v_payment jsonb;
  v_refunds jsonb;
  v_state text;
  v_latest_intent_status text;
  v_attempts integer := 0;
  v_order_refunded bigint := 0;
  v_refund_pending boolean := false;
begin
  select * into v_order
    from public.orders
   where public_reference = upper(trim(p_public_reference))
     and regexp_replace(coalesce(customer_phone, ''), '[^0-9]', '', 'g')
       = regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');

  if not found then
    raise exception 'We could not find that order.';
  end if;

  -- Only a successful, verified payment is eligible to back a receipt.
  select jsonb_build_object(
    'payment_intent_id', pi.payment_intent_id,
    'status', pi.status,
    'provider', pi.provider,
    'provider_reference', pi.provider_reference,
    'amount_kobo', pi.amount_kobo,
    'currency', pi.currency,
    'provider_fee_kobo', pi.provider_fee_kobo,
    'reconciliation_status', pi.reconciliation_status,
    'paid_at', pi.paid_at,
    'receipt_number', coalesce(pi.receipt_number, 'PAX-' || v_order.public_reference)
  )
  into v_payment
  from public.payment_intents pi
   where pi.order_id = v_order.order_id
     and pi.status in ('successful', 'refunded')
     and pi.reconciliation_status = 'verified'
   order by pi.paid_at desc nulls last, pi.created_at desc, pi.payment_intent_id desc
   limit 1;

  select pi.status into v_latest_intent_status
    from public.payment_intents pi
   where pi.order_id = v_order.order_id
   order by pi.created_at desc, pi.payment_intent_id desc
   limit 1;

  select count(*) into v_attempts
    from public.payment_attempts pa
   where pa.order_id = v_order.order_id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'refund_id', r.refund_id,
      'amount_kobo', r.amount_kobo,
      'status', r.status,
      'reason', r.reason,
      'refund_type', r.refund_type,
      'requested_at', r.requested_at
    ) order by r.requested_at), '[]'::jsonb)
  into v_refunds
  from public.refunds r
   where r.order_id = v_order.order_id;

  select coalesce(sum(r.amount_kobo) filter (where r.status = 'successful'), 0),
         coalesce(bool_or(r.status in ('requested', 'processing')), false)
    into v_order_refunded, v_refund_pending
    from public.refunds r
   where r.order_id = v_order.order_id;

  if v_payment is null then
    if v_order.status = 'payment_failed' or v_latest_intent_status = 'failed' then
      v_state := 'failed';
    elsif v_order.status = 'cancelled' then
      v_state := 'cancelled';
    elsif v_attempts > 1 then
      v_state := 'duplicate_prevention';
    elsif v_latest_intent_status in ('created', 'pending') then
      v_state := 'processing';
    else
      v_state := 'awaiting';
    end if;
  elsif v_refund_pending then
    v_state := 'refund_pending';
  elsif v_order_refunded > 0 and v_order_refunded >= (v_payment->>'amount_kobo')::bigint then
    v_state := 'refund_completed';
  elsif v_order_refunded > 0 then
    v_state := 'refund_partial';
  elsif (v_payment->>'status') = 'successful' then
    v_state := 'successful';
  elsif (v_payment->>'status') = 'pending' then
    -- Defensive fallback; pending intents are deliberately not receipts.
    v_state := 'processing';
  else
    v_state := (v_payment->>'status');
  end if;

  return jsonb_build_object(
    'order_id', v_order.order_id,
    'public_reference', v_order.public_reference,
    'order_status', v_order.status,
    'payment_state', v_state,
    'currency', v_order.currency,
    'total_kobo', v_order.total_kobo,
    'payment', v_payment,
    'refunds', v_refunds,
    'refunded_kobo', v_order_refunded,
    'attempt_count', v_attempts,
    'receipt_available', v_payment is not null,
    'receipt_number', case when v_payment is not null
                           then v_payment->>'receipt_number'
                           else null end
  );
end;
$$;

revoke all on function public.get_order_payment_status(text, text)
  from public, authenticated;
grant execute on function public.get_order_payment_status(text, text)
  to anon, authenticated, service_role;
