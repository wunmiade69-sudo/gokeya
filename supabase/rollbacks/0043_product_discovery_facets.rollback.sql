-- 0043_product_discovery_facets.rollback.sql
-- Manual rollback for migration 0043 (Phase 2 product discovery).
-- STAGING ONLY. This file deliberately lives OUTSIDE supabase/migrations/ so it
-- can never be applied by `supabase db push`.
--
-- Applying this file restores public.get_public_catalog to its pre-0043 body
-- and removes public.search_public_catalog. It does not touch any row.
--
-- WARNING: after rolling back, a draft or submitted product becomes visible in
-- the public catalogue again (that was the defect migration 0043 closed). Only
-- roll back if the discovery UI is also being rolled back.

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

grant execute on function public.get_public_catalog(text, text, integer) to anon, authenticated;

drop function if exists public.search_public_catalog(text, text, bigint, bigint, boolean, numeric, text, integer, integer);
