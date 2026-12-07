-- 0061_payment_item_refund_currency_fix.sql
--
-- A correctness fix to public.admin_request_item_refund().
--
-- STAGING ONLY. A manual rollback script lives in
-- supabase/rollbacks/0061_payment_item_refund_currency_fix.rollback.sql.
--
-- What was wrong
-- --------------
-- Migration 0058 created public.admin_request_item_refund(). It reads the
-- payment into a record:
--
--   select pi.payment_intent_id, pi.amount_kobo, pi.status
--     into payment_row ...
--
-- and then writes the refund lines with:
--
--   insert into public.refund_items (..., currency)
--   values (..., payment_row.currency)
--
-- The record never carried a currency column, so the insert failed with:
--
--   42703: record "payment_row" has no field "currency"
--
-- The item refund therefore never worked at all. The function raised
-- before it wrote anything, so no refund and no refund line was left
-- behind, but an item-level refund could not be requested.
-- The regression suite for 0056-0059 found this.
--
-- The fix
-- --------
-- The currency is selected with the rest of the payment facts, so the
-- refund line carries the currency of the payment it refunds. No money
-- moves and no amount changes.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--   * It does not change the commission rate, the 48-hour waiting period or
--     any other financial setting.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/migrations/0061_payment_item_refund_currency_fix.sql
--   commit;

create or replace function public.admin_request_item_refund(
  p_order_id uuid,
  p_amount_kobo bigint,
  p_reason text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_row record;
  already_refunded bigint;
  new_refund uuid;
  v_item jsonb;
  v_line record;
  v_quantity integer;
  v_already_refunded_quantity integer;
  v_items_total bigint := 0;
  v_item_amount bigint;
  v_count integer;
begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_amount_kobo < 10000
     or p_amount_kobo % 100 <> 0
     or p_amount_kobo / 100 > 2147483647
     or length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'refund must be at least NGN 100, in whole-naira amounts, with a valid reason';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'an item refund must name at least one item';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'an item refund cannot name more than fifty items';
  end if;

  select pi.payment_intent_id, pi.amount_kobo, pi.status, pi.currency
    into payment_row
    from public.payment_intents pi
   where pi.order_id = p_order_id
   order by pi.created_at desc
   limit 1
   for update;
  if payment_row.payment_intent_id is null or payment_row.status <> 'successful' then
    raise exception 'payment is not refundable';
  end if;

  select coalesce(sum(r.amount_kobo) filter (where r.status in ('requested', 'processing', 'successful')), 0)
    into already_refunded
    from public.refunds r
   where r.payment_intent_id = payment_row.payment_intent_id;
  if already_refunded + p_amount_kobo > payment_row.amount_kobo then
    raise exception 'refund exceeds captured payment';
  end if;

  -- Every item must belong to this order, and the amount of the items must
  -- add up to the amount of the refund. The amounts come from the order,
  -- never from the browser.
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'quantity', '') !~ '^[0-9]+$' then
      raise exception 'a refund item has an invalid quantity';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 then
      raise exception 'a refund item has an invalid quantity';
    end if;

    select oi.order_item_id, oi.product_id, oi.product_name, oi.unit_price_kobo, oi.quantity
      into v_line
      from public.order_items oi
     where oi.order_item_id = (v_item->>'order_item_id')::uuid
       and oi.order_id = p_order_id;
    if not found then
      raise exception 'a refund item does not belong to this order';
    end if;
    if v_quantity > v_line.quantity then
      raise exception 'a refund item asks for more units than were bought';
    end if;

    select coalesce(sum(ri.quantity), 0)
      into v_already_refunded_quantity
      from public.refund_items ri
      join public.refunds r on r.refund_id = ri.refund_id
     where ri.order_item_id = v_line.order_item_id
       and r.status in ('requested', 'processing', 'successful');
    if v_already_refunded_quantity + v_quantity > v_line.quantity then
      raise exception 'a refund item has already been refunded';
    end if;

    v_item_amount := v_line.unit_price_kobo * v_quantity;
    v_items_total := v_items_total + v_item_amount;
  end loop;

  if v_items_total <> p_amount_kobo then
    raise exception 'the refund items do not add up to the refund amount';
  end if;

  insert into public.refunds(
    order_id, payment_intent_id, amount_kobo, reason, requested_by, refund_type
  ) values (
    p_order_id, payment_row.payment_intent_id, p_amount_kobo, trim(p_reason), auth.uid(), 'item'
  ) returning refund_id into new_refund;

  select count(*) into v_count
    from jsonb_array_elements(p_items) as item;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity')::integer;
    select oi.order_item_id, oi.unit_price_kobo
      into v_line
      from public.order_items oi
     where oi.order_item_id = (v_item->>'order_item_id')::uuid
       and oi.order_id = p_order_id;

    insert into public.refund_items (
      refund_id, order_item_id, quantity, amount_kobo, currency
    ) values (
      new_refund, v_line.order_item_id, v_quantity,
      v_line.unit_price_kobo * v_quantity, payment_row.currency
    );
  end loop;

  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'request_item_refund', 'order', p_order_id::text,
      jsonb_build_object(
        'refund_id', new_refund,
        'amount_kobo', p_amount_kobo,
        'reason', trim(p_reason),
        'item_count', v_count,
        'cumulative_refunded_kobo', already_refunded + p_amount_kobo,
        'captured_kobo', payment_row.amount_kobo));
  return new_refund;
end;
$$;

revoke all on function public.admin_request_item_refund(uuid, bigint, text, jsonb)
  from public, anon;
grant execute on function public.admin_request_item_refund(uuid, bigint, text, jsonb)
  to authenticated;
