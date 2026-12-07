-- Paxi Commerce production hardening.
-- Additive migration: safe to apply after migrations 0001-0012.

-- Owners may create only draft merchant records. They may edit a draft or a
-- case returned for more information, but cannot approve themselves.
drop policy if exists "owners can create their merchant" on public.merchants;
drop policy if exists "owners can update draft merchant" on public.merchants;

create policy "owners can create draft merchant"
  on public.merchants for insert to authenticated
  with check (
    owner_user_id = auth.uid()
    and verification_status = 'draft'
  );

create policy "owners can update editable merchant"
  on public.merchants for update to authenticated
  using (
    owner_user_id = auth.uid()
    and verification_status in ('draft', 'needs_more_information')
  )
  with check (
    owner_user_id = auth.uid()
    and verification_status in ('draft', 'needs_more_information', 'submitted')
  );


-- Owners may edit their own KYC submission before review, but cannot forge
-- reviewer decision metadata or lock their case by writing review timestamps.
-- This applies to both INSERT and UPDATE.
create or replace function public.protect_kyc_reviewer_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'service_role'
     or coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or public.is_staff('kyc_reviewer') then
    return new;
  end if;

  if TG_OP = 'INSERT' then
    if new.review_notes is not null
       or new.decision_reason is not null
       or new.reviewed_by is not null
       or new.reviewed_at is not null
       or new.next_review_at is not null then
      raise exception 'Only an authorized KYC reviewer can set review fields.';
    end if;
  else
    if new.review_notes is distinct from old.review_notes
       or new.decision_reason is distinct from old.decision_reason
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at
       or new.next_review_at is distinct from old.next_review_at then
      raise exception 'Only an authorized KYC reviewer can change review fields.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_kyc_reviewer_fields on public.kyc_cases;
create trigger protect_kyc_reviewer_fields
  before insert or update on public.kyc_cases
  for each row execute function public.protect_kyc_reviewer_fields();

-- Keep the public store RPC limited to fields intended for customers. The
-- sale price, image URL and fulfilment terms are included so the web and app
-- can render the same offer that checkout will validate.
create or replace function public.get_public_storefront(p_slug text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare result json;
begin
  if p_slug is null or length(trim(p_slug)) < 2 or length(trim(p_slug)) > 80 then
    return null;
  end if;

  select json_build_object(
    'merchant_id', m.merchant_id,
    'store_slug', m.store_slug,
    'display_name', m.display_name,
    'category', m.category,
    'business_phone', m.business_phone,
    'state', m.state,
    'lga', m.lga,
    'delivery_enabled', m.delivery_enabled,
    'pickup_enabled', m.pickup_enabled,
    'delivery_terms', m.delivery_terms,
    'pickup_instructions', m.pickup_instructions,
    'default_delivery_fee_kobo', m.default_delivery_fee_kobo,
    'products', coalesce((
      select json_agg(json_build_object(
        'product_id', p.product_id,
        'merchant_id', p.merchant_id,
        'name', p.name,
        'description', p.description,
        'price_kobo', p.price_kobo,
        'sale_price_kobo', case when p.sale_price_kobo < p.price_kobo then p.sale_price_kobo else null end,
        'stock_status', p.stock_status,
        'image_url', p.image_url
      ) order by p.created_at desc)
      from public.products p
      where p.merchant_id = m.merchant_id
        and p.is_active = true
    ), '[]'::json)
  ) into result
  from public.merchants m
  where m.store_slug = lower(trim(p_slug))
    and m.verification_status = 'approved';

  return result;
end;
$$;

-- Public discovery RPC: exposes only active products belonging to approved
-- stores. No customer, KYC, staff, inventory quantity or private fields.
create or replace function public.get_public_catalog(
  p_search text default null,
  p_category text default null,
  p_limit integer default 24
)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(json_agg(row_to_json(items)), '[]'::json)
  from (
    select
      p.product_id,
      p.merchant_id,
      p.name,
      p.description,
      p.price_kobo,
      case when p.sale_price_kobo < p.price_kobo then p.sale_price_kobo else null end as sale_price_kobo,
      p.stock_status,
      p.image_url,
      m.display_name as store_name,
      m.store_slug,
      m.category as store_category,
      m.state,
      m.lga
    from public.products p
    join public.merchants m on m.merchant_id = p.merchant_id
    where p.is_active = true
      and p.stock_status <> 'out_of_stock'
      and m.verification_status = 'approved'
      and (coalesce(trim(p_search), '') = '' or
           p.name ilike '%' || trim(p_search) || '%' or
           p.description ilike '%' || trim(p_search) || '%' or
           m.display_name ilike '%' || trim(p_search) || '%')
      and (coalesce(trim(p_category), '') = '' or m.category = trim(p_category))
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit, 24), 60))
  ) items;
$$;

grant execute on function public.get_public_storefront(text) to anon, authenticated;
grant execute on function public.get_public_catalog(text, text, integer) to anon, authenticated;

create or replace function public.get_public_product(p_product_id uuid)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'product_id', p.product_id,
    'merchant_id', p.merchant_id,
    'name', p.name,
    'description', p.description,
    'price_kobo', p.price_kobo,
    'sale_price_kobo', case when p.sale_price_kobo < p.price_kobo then p.sale_price_kobo else null end,
    'stock_status', p.stock_status,
    'image_url', p.image_url,
    'store_name', m.display_name,
    'store_slug', m.store_slug,
    'store_category', m.category,
    'state', m.state,
    'lga', m.lga
  )
  from public.products p
  join public.merchants m on m.merchant_id = p.merchant_id
  where p.product_id = p_product_id
    and p.is_active = true
    and p.stock_status <> 'out_of_stock'
    and m.verification_status = 'approved';
$$;

create or replace function public.get_public_sitemap_entries()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(json_agg(row_to_json(entries)), '[]'::json)
  from (
    select distinct m.store_slug, p.product_id, greatest(p.updated_at, m.updated_at) as updated_at
    from public.products p
    join public.merchants m on m.merchant_id = p.merchant_id
    where p.is_active = true and m.verification_status = 'approved'
      and m.store_slug is not null and p.stock_status <> 'out_of_stock'
    order by updated_at desc
    limit 5000
  ) entries;
$$;

grant execute on function public.get_public_product(uuid) to anon, authenticated;
grant execute on function public.get_public_sitemap_entries() to anon, authenticated;

-- Edge Functions use the service role for order-state transitions and the
-- notification outbox; grant that server role explicit RPC permission.
grant execute on function public.enqueue_order_event_notifications(uuid, text) to service_role;


-- Customer-facing order references use the PAXI- prefix shown in both the
-- website and Flutter tracking forms. The stored reference remains the
-- original random 18-character value for compatibility with existing rows.
create or replace function public.lookup_public_order(p_public_reference text, p_customer_phone text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
  normalized_reference text;
begin
  normalized_reference := regexp_replace(upper(trim(coalesce(p_public_reference, ''))), '^PAXI-', '');
  if length(normalized_reference) <> 18 or normalized_reference !~ '^[A-F0-9]{18}$'
     or length(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g')) < 7 then
    return null;
  end if;

  select json_build_object(
    'public_reference', 'PAXI-' || o.public_reference,
    'merchant_name', m.display_name,
    'status', o.status,
    'fulfilment_method', o.fulfilment_method,
    'state', o.state,
    'lga', o.lga,
    'total_kobo', o.total_kobo,
    'currency', o.currency,
    'created_at', o.created_at,
    'items', coalesce((
      select json_agg(json_build_object(
        'product_name', oi.product_name,
        'quantity', oi.quantity,
        'line_total_kobo', oi.line_total_kobo
      )) from public.order_items oi where oi.order_id = o.order_id
    ), '[]'::json),
    'events', coalesce((
      select json_agg(json_build_object(
        'previous_status', e.previous_status,
        'next_status', e.next_status,
        'reason', e.reason,
        'created_at', e.created_at
      ) order by e.created_at)
      from public.order_status_events e where e.order_id = o.order_id
    ), '[]'::json)
  ) into result
  from public.orders o
  join public.merchants m on m.merchant_id = o.merchant_id
  where o.public_reference = normalized_reference
    and regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = regexp_replace(trim(p_customer_phone), '[^0-9]', '', 'g');

  return result;
end;
$$;

grant execute on function public.lookup_public_order(text, text) to anon, authenticated;


-- Keep the database refund authorization RPC aligned with Flutterwave v3:
-- NGN refunds have a ₦100 minimum and the v3 amount field is an integer NGN.
create or replace function public.admin_request_refund(p_order_id uuid, p_amount_kobo bigint, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  payment_row record;
  already_refunded bigint;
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
    for update;
  if payment_row.payment_intent_id is null or payment_row.status <> 'successful' then
    raise exception 'payment is not refundable';
  end if;

  select coalesce(sum(r.amount_kobo) filter (where r.status in ('requested', 'processing', 'successful')), 0)
    into already_refunded
    from public.refunds r
    where r.order_id = p_order_id;
  if already_refunded + p_amount_kobo > payment_row.amount_kobo then
    raise exception 'refund exceeds captured payment';
  end if;

  insert into public.refunds(order_id, payment_intent_id, amount_kobo, reason, requested_by)
    values (p_order_id, payment_row.payment_intent_id, p_amount_kobo, trim(p_reason), auth.uid())
    returning refund_id into new_refund;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'request_refund', 'order', p_order_id::text,
      jsonb_build_object('refund_id', new_refund, 'amount_kobo', p_amount_kobo, 'reason', trim(p_reason)));
  return new_refund;
end;
$$;

grant execute on function public.admin_request_refund(uuid, bigint, text) to authenticated;


-- Serialize refund settlement against the payment row. This prevents two
-- concurrent partial-refund reconciliations from overwriting refunded_kobo.
create or replace function public.settle_confirmed_refund(p_refund_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  refund_row record;
  payment_row record;
  already_settled bigint;
  new_refunded_kobo bigint;
  fully_refunded boolean;
  old_order_status text;
begin
  select r.refund_id, r.order_id, r.payment_intent_id, r.amount_kobo, r.status, r.provider_refund_id
    into refund_row
    from public.refunds r
    where r.refund_id = p_refund_id;
  if refund_row.refund_id is null then raise exception 'refund record not found'; end if;
  if refund_row.status = 'successful' then return true; end if;
  if refund_row.status <> 'processing' or refund_row.provider_refund_id is null then
    raise exception 'refund is not ready for settlement';
  end if;

  select pi.payment_intent_id, pi.amount_kobo, pi.status
    into payment_row
    from public.payment_intents pi
    where pi.payment_intent_id = refund_row.payment_intent_id
    for update;
  if payment_row.payment_intent_id is null or payment_row.status not in ('successful', 'refunded') then
    raise exception 'captured payment is not refundable';
  end if;

  select coalesce(sum(r.amount_kobo), 0)
    into already_settled
    from public.refunds r
    where r.payment_intent_id = refund_row.payment_intent_id
      and r.status = 'successful'
      and r.refund_id <> p_refund_id;

  new_refunded_kobo := already_settled + refund_row.amount_kobo;
  if new_refunded_kobo > payment_row.amount_kobo then
    raise exception 'confirmed refunds exceed captured payment';
  end if;
  fully_refunded := new_refunded_kobo = payment_row.amount_kobo;

  update public.payment_intents
    set refunded_kobo = new_refunded_kobo,
        status = case when fully_refunded then 'refunded' else 'successful' end,
        updated_at = now()
    where payment_intent_id = refund_row.payment_intent_id;

  if fully_refunded then
    select o.status into old_order_status
      from public.orders o where o.order_id = refund_row.order_id for update;
    if old_order_status is not null and old_order_status <> 'refunded' then
      update public.orders set status = 'refunded', updated_at = now()
        where order_id = refund_row.order_id;
      insert into public.order_status_events(order_id, previous_status, next_status, reason)
        values (refund_row.order_id, old_order_status, 'refunded', 'Flutterwave confirmed the full refund.');
    end if;
  end if;

  update public.refunds
    set status = 'successful', last_error = null, updated_at = now()
    where refund_id = p_refund_id;

  begin
    perform public.enqueue_order_event_notifications(refund_row.order_id, 'refund_processed');
  exception when others then
    raise warning 'Refund notification enqueue failed for refund %', p_refund_id;
  end;
  return true;
end;
$$;

revoke execute on function public.settle_confirmed_refund(uuid) from public, anon, authenticated;
grant execute on function public.settle_confirmed_refund(uuid) to service_role;
