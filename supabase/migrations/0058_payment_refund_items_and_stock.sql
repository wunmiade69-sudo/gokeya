-- 0058_payment_refund_items_and_stock.sql
--
-- This fixes the refund defects found in the payment audit.
--
-- What it does
-- ------------
--   1. re-creates public.admin_request_refund() so that the refund records
--      whether it is a full refund or a partial one, instead of leaving
--      that to the caller to guess;
--   2. adds public.admin_request_item_refund(): a refund that names the
--      items it covers. The item amounts are computed from the order, not
--      from the browser, and an item cannot be refunded twice;
--   3. adds public.restore_stock_for_refund(): the stock goes back to the
--      catalogue through the database.
--
-- The defects this fixes
-- ----------------------
--   * The refund function decided "this is a full refund" by comparing the
--     amount of the refund that happened to settle with the order total.
--     Two partial refunds that add up to the full amount were never
--     treated as a full refund, so the coupon was never released, the
--     referral commission was never reversed and the stock was never
--     restored. The decision is now made from the CUMULATIVE settled
--     refunds.
--   * The stock was restored with "stock_quantity: stock_quantity + qty",
--     but stock_quantity was never read, so the update wrote the string
--     "undefined" and failed. The stock now goes back through the
--     database, where the arithmetic is exact.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, refund or merchant record.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/migrations/0058_payment_refund_items_and_stock.sql
--   commit;

-- ===========================================================================
-- 1. A full refund says so
-- ===========================================================================

create or replace function public.admin_request_refund(
  p_order_id uuid,
  p_amount_kobo bigint,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_row record;
  already_refunded bigint;
  remaining bigint;
  new_refund uuid;
begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_amount_kobo < 10000
     or p_amount_kobo % 100 <> 0
     or p_amount_kobo / 100 > 2147483647
     or length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'refund must be at least NGN 100, in whole-naira amounts, with a valid reason';
  end if;

  select pi.payment_intent_id, pi.amount_kobo, pi.status, pi.refunded_kobo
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

  remaining := payment_row.amount_kobo - already_refunded;

  insert into public.refunds(
    order_id, payment_intent_id, amount_kobo, reason, requested_by, refund_type
  ) values (
    p_order_id, payment_row.payment_intent_id, p_amount_kobo, trim(p_reason), auth.uid(),
    case when p_amount_kobo >= remaining then 'full' else 'partial' end
  ) returning refund_id into new_refund;

  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'request_refund', 'order', p_order_id::text,
      jsonb_build_object(
        'refund_id', new_refund,
        'amount_kobo', p_amount_kobo,
        'reason', trim(p_reason),
        'refund_type', case when p_amount_kobo >= remaining then 'full' else 'partial' end,
        'cumulative_refunded_kobo', already_refunded + p_amount_kobo,
        'captured_kobo', payment_row.amount_kobo));
  return new_refund;
end;
$$;

grant execute on function public.admin_request_refund(uuid, bigint, text) to authenticated;

-- ===========================================================================
-- 2. An item-level refund names the items it covers
-- ===========================================================================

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

-- ===========================================================================
-- 3. The stock goes back through the database
-- ===========================================================================

create or replace function public.restore_stock_for_refund(
  p_order_id uuid,
  p_refund_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_refund record;
  v_line record;
  v_fully boolean := false;
  v_restored bigint := 0;
begin
  select r.refund_id, r.order_id, r.status, r.refund_type
    into v_refund
    from public.refunds r
   where r.refund_id = p_refund_id;
  if not found then
    raise exception 'refund record not found';
  end if;
  if v_refund.order_id <> p_order_id then
    raise exception 'the refund does not belong to this order';
  end if;

  select coalesce((state->>'fully_refunded')::boolean, false)
    into v_fully
    from public.order_refund_state(p_order_id) state;

  if v_fully then
    -- The whole order is refunded, so every line goes back.
    for v_line in
      select oi.product_id, sum(oi.quantity)::bigint as quantity
        from public.order_items oi
       where oi.order_id = p_order_id
       group by oi.product_id
    loop
      update public.products
         set stock_quantity = stock_quantity + v_line.quantity,
             updated_at = now()
       where product_id = v_line.product_id;
      v_restored := v_restored + v_line.quantity;
    end loop;
    return jsonb_build_object('restored', 'order', 'units', v_restored, 'fully_refunded', true);
  end if;

  -- Only the items this refund covers go back.
  for v_line in
    select oi.product_id, sum(ri.quantity)::bigint as quantity
      from public.refund_items ri
      join public.order_items oi on oi.order_item_id = ri.order_item_id
     where ri.refund_id = p_refund_id
     group by oi.product_id
  loop
    update public.products
       set stock_quantity = stock_quantity + v_line.quantity,
           updated_at = now()
     where product_id = v_line.product_id;
    v_restored := v_restored + v_line.quantity;
  end loop;

  return jsonb_build_object('restored', 'refund_items', 'units', v_restored, 'fully_refunded', false);
end;
$$;

revoke all on function public.restore_stock_for_refund(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.restore_stock_for_refund(uuid, uuid) to service_role;
