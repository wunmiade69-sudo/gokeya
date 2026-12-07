-- STAGING ONLY: close product moderation bypasses in public read RPCs.
-- Exact deployed definitions were inspected on 2026-12-05. These three missing
-- predicates are the only behavior changes; grants, owner, signatures, output
-- projections, merchant checks, ordering, limits and stock semantics remain.
-- Approved out-of-stock products intentionally remain on the storefront,
-- while detail/sitemap retain their existing out-of-stock exclusion.

CREATE OR REPLACE FUNCTION public.get_public_product(p_product_id uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.get_public_storefront(p_slug text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        and p.approval_status = 'approved'
    ), '[]'::json)
  ) into result
  from public.merchants m
  where m.store_slug = lower(trim(p_slug))
    and m.verification_status = 'approved';

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_sitemap_entries()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(json_agg(row_to_json(entries)), '[]'::json)
  from (
    select distinct m.store_slug, p.product_id, greatest(p.updated_at, m.updated_at) as updated_at
    from public.products p
    join public.merchants m on m.merchant_id = p.merchant_id
    where p.is_active = true and m.verification_status = 'approved'
      and p.approval_status = 'approved'
      and m.store_slug is not null and p.stock_status <> 'out_of_stock'
    order by updated_at desc
    limit 5000
  ) entries;
$function$;
