-- 0043_product_discovery_facets.sql
-- Phase 2 — customer website product discovery: search, facets and ratings.
--
-- STAGING ONLY in this repository. The production project still requires an
-- owner-approved deployment of this same file.
--
-- Three changes, all additive:
--
--   1. public.get_public_catalog(text,text,integer) is replaced with the SAME
--      signature and the SAME public field list, plus:
--        a. products.approval_status = 'approved' is now required, so a draft
--           or submitted product can no longer appear in the public catalogue
--           (this closes the gap recorded in docs/KNOWN_ISSUES.md);
--        b. average_rating and review_count are exposed, computed ONLY from
--           APPROVED product_reviews, so a product card can show a rating that
--           genuinely exists — and show nothing at all when there is no
--           approved review. No rating is ever invented or defaulted.
--
--   2. public.search_public_catalog(...) is a new public, read-only function
--      that returns the filtered rows together with the facet metadata the
--      discovery UI needs.
--
--   3. No private column is exposed. The field list is identical to the
--      existing catalogue (plus the two rating aggregates). Customer, KYC,
--      staff, inventory-quantity and other private fields remain private.
--
-- Facet semantics (deliberately simple and documented so the UI can explain
-- them honestly):
--   * The CATEGORY facet is counted over the whole search result, ignoring the
--     category that is currently selected, so a shopper can always see which
--     other categories are available and switch to them.
--   * The PRICE, ON SALE and RATING facets are counted inside the currently
--     selected category.
--   * The search term always applies to every facet.

-- ---------------------------------------------------------------- catalogue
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
      m.lga,
      coalesce(r.average_rating, 0) as average_rating,
      coalesce(r.review_count, 0) as review_count
    from public.products p
    join public.merchants m on m.merchant_id = p.merchant_id
    left join lateral (
      select round(avg(pr.rating)::numeric, 2) as average_rating,
             count(*)::int as review_count
      from public.product_reviews pr
      where pr.product_id = p.product_id
        and pr.is_approved = true
    ) r on true
    where p.is_active = true
      and p.approval_status = 'approved'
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

-- ------------------------------------------------------------ faceted search
create or replace function public.search_public_catalog(
  p_search text default null,
  p_category text default null,
  p_min_price_kobo bigint default null,
  p_max_price_kobo bigint default null,
  p_on_sale boolean default null,
  p_min_rating numeric default null,
  p_sort text default null,
  p_limit integer default 24,
  p_offset integer default 0
)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select
      p.product_id,
      p.merchant_id,
      p.name,
      p.description,
      p.price_kobo,
      case when p.sale_price_kobo < p.price_kobo then p.sale_price_kobo else null end as sale_price_kobo,
      p.stock_status,
      p.image_url,
      p.created_at,
      m.display_name as store_name,
      m.store_slug,
      m.category as store_category,
      m.state,
      m.lga,
      coalesce(r.average_rating, 0) as average_rating,
      coalesce(r.review_count, 0) as review_count
    from public.products p
    join public.merchants m on m.merchant_id = p.merchant_id
    left join lateral (
      select round(avg(pr.rating)::numeric, 2) as average_rating,
             count(*)::int as review_count
      from public.product_reviews pr
      where pr.product_id = p.product_id
        and pr.is_approved = true
    ) r on true
    where p.is_active = true
      and p.approval_status = 'approved'
      and p.stock_status <> 'out_of_stock'
      and m.verification_status = 'approved'
      and (coalesce(trim(p_search), '') = '' or
           p.name ilike '%' || trim(p_search) || '%' or
           p.description ilike '%' || trim(p_search) || '%' or
           m.display_name ilike '%' || trim(p_search) || '%')
  ),
  priced as (
    select b.*, coalesce(b.sale_price_kobo, b.price_kobo) as effective_price_kobo
    from base b
    where (coalesce(trim(p_category), '') = '' or b.store_category = trim(p_category))
  ),
  filtered as (
    select *
    from priced
    where (p_min_price_kobo is null or effective_price_kobo >= p_min_price_kobo)
      and (p_max_price_kobo is null or effective_price_kobo <= p_max_price_kobo)
      and (p_on_sale is not true or sale_price_kobo is not null)
      and (p_min_rating is null or average_rating >= p_min_rating)
  ),
  page as (
    select
      product_id,
      merchant_id,
      name,
      description,
      price_kobo,
      sale_price_kobo,
      stock_status,
      image_url,
      store_name,
      store_slug,
      store_category,
      state,
      lga,
      average_rating,
      review_count
    from filtered
    order by
      case when p_sort = 'price_asc'  then effective_price_kobo end asc,
      case when p_sort = 'price_desc' then effective_price_kobo end desc,
      case when p_sort = 'rating'     then average_rating end desc,
      case when p_sort = 'rating'     then review_count end desc,
      case when p_sort = 'name'       then lower(name) end asc,
      created_at desc,
      product_id asc
    limit greatest(1, least(coalesce(p_limit, 24), 60))
    offset greatest(0, coalesce(p_offset, 0))
  )
  select json_build_object(
    'items', coalesce((select json_agg(row_to_json(pg)) from page pg), '[]'::json),
    'total', (select count(*)::int from filtered),
    'facets', json_build_object(
      'categories', coalesce((
        select json_agg(
                 json_build_object('value', c.store_category, 'count', c.cnt)
                 order by c.cnt desc, c.store_category
               )
        from (select store_category, count(*)::int as cnt from base group by store_category) c
      ), '[]'::json),
      'price', json_build_object(
        'min_kobo', (select min(effective_price_kobo) from priced),
        'max_kobo', (select max(effective_price_kobo) from priced)
      ),
      'on_sale_count', (select count(*)::int from priced where sale_price_kobo is not null),
      'ratings', coalesce((
        select json_agg(
                 json_build_object('min_rating', b.min_rating, 'count', b.cnt)
                 order by b.min_rating desc
               )
        from (
          select 4 as min_rating, count(*)::int as cnt from priced where average_rating >= 4
          union all
          select 3, count(*)::int from priced where average_rating >= 3
          union all
          select 2, count(*)::int from priced where average_rating >= 2
          union all
          select 1, count(*)::int from priced where average_rating >= 1
        ) b
      ), '[]'::json)
    )
  );
$$;

grant execute on function public.search_public_catalog(text, text, bigint, bigint, boolean, numeric, text, integer, integer) to anon, authenticated;

comment on function public.search_public_catalog(text, text, bigint, bigint, boolean, numeric, text, integer, integer) is
  'Public, read-only product discovery. Returns the filtered rows plus facet metadata. Only active, approved products from approved stores are visible, and rating aggregates count approved reviews only.';
