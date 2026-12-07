-- Restricted admin monitoring and merchant dashboard metrics.

create or replace function public.merchant_dashboard_metrics(p_merchant_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare result json;
begin
  if not exists (select 1 from public.merchants where merchant_id = p_merchant_id and owner_user_id = auth.uid()) then raise exception 'not authorized'; end if;
  select json_build_object(
    'product_count', (select count(*) from public.products where merchant_id = p_merchant_id and is_active = true),
    'open_orders', (select count(*) from public.orders where merchant_id = p_merchant_id and status in ('paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched')),
    'paid_orders', (select count(*) from public.orders where merchant_id = p_merchant_id and status not in ('pending_payment', 'payment_failed', 'cancelled')),
    'gross_sales_kobo', coalesce((select sum(total_kobo) from public.orders where merchant_id = p_merchant_id and status in ('paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered')), 0),
    'store_slug', (select store_slug from public.merchants where merchant_id = p_merchant_id)
  ) into result;
  return result;
end;
$$;

create or replace function public.admin_list_users(p_search text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select user_id, full_name, phone_number, email, username, account_status, email_verified_at, last_meaningful_activity_at, created_at
    from public.user_profiles
    where p_search = '' or user_id::text ilike '%' || p_search || '%' or username ilike '%' || p_search || '%' or email ilike '%' || p_search || '%' or phone_number ilike '%' || p_search || '%'
    order by created_at desc limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.admin_list_merchants(p_search text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select m.merchant_id, m.owner_user_id, m.business_name, m.display_name, m.category, m.business_phone, m.state, m.lga, m.store_slug, m.verification_status, m.created_at
    from public.merchants m
    where p_search = '' or m.merchant_id::text ilike '%' || p_search || '%' or m.owner_user_id::text ilike '%' || p_search || '%' or m.business_name ilike '%' || p_search || '%' or m.business_phone ilike '%' || p_search || '%'
    order by m.created_at desc limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.admin_list_transactions(p_search text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not authorized'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select o.order_id, o.public_reference, o.merchant_id, o.customer_full_name, o.customer_phone, o.fulfilment_method, o.total_kobo, o.currency, o.status, o.created_at, p.provider, p.provider_reference, p.status as payment_status
    from public.orders o left join public.payment_intents p on p.order_id = o.order_id
    where p_search = '' or o.public_reference ilike '%' || p_search || '%' or o.order_id::text ilike '%' || p_search || '%' or o.merchant_id::text ilike '%' || p_search || '%'
    order by o.created_at desc limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.admin_list_kyc_cases()
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('kyc_reviewer') then raise exception 'not authorized'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select k.kyc_case_id, k.merchant_id, k.full_name, k.phone_number, k.email, k.residential_address, k.business_motive, k.product_source, k.shipping_plan, k.fulfilment_time, k.returns_plan, k.review_notes, k.decision_reason, k.submitted_at, k.reviewed_at, m.business_name, m.verification_status
    from public.kyc_cases k join public.merchants m on m.merchant_id = k.merchant_id
    where m.verification_status in ('submitted', 'under_review', 'needs_more_information')
    order by k.submitted_at asc limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.admin_review_kyc(p_merchant_id uuid, p_status text, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('kyc_reviewer') then raise exception 'not authorized'; end if;
  if p_status not in ('approved', 'rejected', 'needs_more_information', 'suspended') then raise exception 'invalid status'; end if;
  update public.merchants set verification_status = p_status, updated_at = now() where merchant_id = p_merchant_id;
  update public.kyc_cases set decision_reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now(), review_notes = p_reason, updated_at = now() where merchant_id = p_merchant_id;
  return true;
end;
$$;
