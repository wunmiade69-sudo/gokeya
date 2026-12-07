-- Product verification workflow — separate from merchant KYC.
-- Additive; existing products default to 'approved' to preserve current data.
alter table public.products
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('draft','submitted','under_review','needs_evidence','approved','rejected','suspended')),
  add column if not exists review_notes text,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists submitted_at timestamptz;

create index if not exists idx_products_approval_status on public.products(approval_status);

-- Merchant submits own product for PAXI review
create or replace function public.merchant_submit_product(p_product_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_merchant uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select p.merchant_id into v_merchant from public.products p where p.product_id = p_product_id;
  if v_merchant is null then raise exception 'Product not found'; end if;
  if not exists (select 1 from public.merchants m where m.merchant_id = v_merchant and m.owner_user_id = auth.uid()) then raise exception 'Not authorized'; end if;

  update public.products
  set approval_status = 'submitted', submitted_at = now(),
      review_notes = null, reviewed_by = null, reviewed_at = null, updated_at = now()
  where product_id = p_product_id
    and approval_status in ('draft','rejected','needs_evidence','approved');

  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'submit_product_for_review', 'product', p_product_id::text, jsonb_build_object('merchant_id', v_merchant));
  return found;
end; $$;
grant execute on function public.merchant_submit_product(uuid) to authenticated;

-- Staff reviews product with mandatory reason and audit event
create or replace function public.admin_review_product(p_product_id uuid, p_status text, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'MFA required'; end if;
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  if p_status not in ('under_review','needs_evidence','approved','rejected','suspended') then raise exception 'Invalid status'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'A review reason is required'; end if;

  update public.products
  set approval_status = p_status,
      review_notes = trim(p_reason),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where product_id = p_product_id;
  if not found then return false; end if;

  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'review_product', 'product', p_product_id::text, jsonb_build_object('status', p_status, 'reason', trim(p_reason)));
  return true;
end; $$;
grant execute on function public.admin_review_product(uuid,text,text) to authenticated;

-- Public catalogue and product RPCs must only expose approved products.
create or replace function public.get_public_product(p_product_id uuid)
returns json language sql stable security definer set search_path = public as $$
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
    and p.approval_status = 'approved'
    and p.stock_status <> 'out_of_stock'
    and m.verification_status = 'approved';
$$;
grant execute on function public.get_public_product(uuid) to anon, authenticated;

-- Storefront RPC: filter products by approval status too.
create or replace function public.get_public_storefront(p_slug text)
returns json language plpgsql stable security definer set search_path = public as $$
declare result json;
begin
  if p_slug is null or length(trim(p_slug)) < 2 or length(trim(p_slug)) > 80 then return null; end if;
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
    'products', coalesce((select json_agg(json_build_object(
      'product_id', p.product_id, 'merchant_id', p.merchant_id,
      'name', p.name, 'description', p.description,
      'price_kobo', p.price_kobo,
      'sale_price_kobo', case when p.sale_price_kobo < p.price_kobo then p.sale_price_kobo else null end,
      'stock_status', p.stock_status, 'image_url', p.image_url
    ) order by p.created_at desc) from public.products p
      where p.merchant_id = m.merchant_id and p.is_active = true and p.approval_status = 'approved'), '[]'::json)
  ) into result
  from public.merchants m
  where m.store_slug = lower(trim(p_slug)) and m.verification_status = 'approved';
  return result;
end; $$;
grant execute on function public.get_public_storefront(text) to anon, authenticated;

-- Public RLS select policy must also require approved listing.
drop policy if exists "public can read active approved products" on public.products;
create policy "public can read approved products from approved stores"
  on public.products for select to anon, authenticated
  using (is_active = true and approval_status = 'approved'
    and exists (select 1 from public.merchants m where m.merchant_id = public.products.merchant_id and m.verification_status = 'approved'));
