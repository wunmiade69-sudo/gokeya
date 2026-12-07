-- Include product image URLs in public approved-storefront responses.

create or replace function public.get_public_storefront(p_slug text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare result json;
begin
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
    'products', coalesce((select json_agg(json_build_object(
      'product_id', p.product_id,
      'merchant_id', p.merchant_id,
      'name', p.name,
      'description', p.description,
      'price_kobo', p.price_kobo,
      'sale_price_kobo', p.sale_price_kobo,
      'stock_status', p.stock_status,
      'image_url', p.image_url
    ) order by p.created_at desc) from public.products p where p.merchant_id = m.merchant_id and p.is_active = true), '[]'::json)
  ) into result
  from public.merchants m
  where m.store_slug = p_slug and m.verification_status = 'approved';
  return result;
end;
$$;
