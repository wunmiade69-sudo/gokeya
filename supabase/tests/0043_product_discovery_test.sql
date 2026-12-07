-- 0043_product_discovery_test.sql
-- Phase 2 product-discovery regression tests (run against staging AFTER
-- migration 0043).
--
-- Structure (mirrors supabase/tests/0042_security_hardening_test.sql):
--   1. a temporary results table collects one row per verified behaviour;
--   2. a single DO block performs the checks. Any failed assertion aborts the
--      statement, PostgreSQL rolls back every fixture automatically, and the
--      block explicitly removes the fixtures it created on success. No fake
--      marketplace data is left behind either way;
--   3. the final SELECT prints the verified behaviours.
--
-- Covered behaviour:
--   A. Only genuinely public products reach the catalogue: a draft product, an
--      out-of-stock product and a product from an unapproved store are hidden.
--   B. Rating aggregates count APPROVED reviews only, and are never invented:
--      a product with no approved review reports zero reviews.
--   C. Faceted search honours the category, price, on-sale and minimum-rating
--      filters, sorts correctly and paginates.
--   D. The facet metadata describes the real result set.

create temporary table phase2_discovery_results (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_reviewer uuid := gen_random_uuid();
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_owner_c uuid := gen_random_uuid();
  v_store_a uuid := gen_random_uuid();
  v_store_b uuid := gen_random_uuid();
  v_store_pending uuid := gen_random_uuid();
  v_product_a uuid := gen_random_uuid();
  v_product_b uuid := gen_random_uuid();
  v_product_draft uuid := gen_random_uuid();
  v_product_oos uuid := gen_random_uuid();
  v_product_pending uuid := gen_random_uuid();
  v_catalog json;
  v_result json;
  v_items json;
  v_ids text[];
  v_avg numeric;
  v_reviews integer;
  v_first_id text;
  v_second_id text;
  v_count integer;
  -- Scope every assertion to this test's own fixtures so pre-existing staging
  -- catalogue rows can never influence the result.
  v_query constant text := 'Disc Test Item';
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'disc-test-customer@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Disc Test Customer','phone_number','+2348000000920','username','disc_test_customer_' || substr(v_customer::text,1,8))),
    (v_reviewer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'disc-test-reviewer@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Disc Test Reviewer','phone_number','+2348000000924','username','disc_test_reviewer_' || substr(v_reviewer::text,1,8))),
    (v_owner_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'disc-test-owner-a@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Disc Test Owner A','phone_number','+2348000000921','username','disc_test_owner_a_' || substr(v_owner_a::text,1,8))),
    (v_owner_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'disc-test-owner-b@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Disc Test Owner B','phone_number','+2348000000922','username','disc_test_owner_b_' || substr(v_owner_b::text,1,8))),
    (v_owner_c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'disc-test-owner-c@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Disc Test Owner C','phone_number','+2348000000923','username','disc_test_owner_c_' || substr(v_owner_c::text,1,8)));

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, category, state, lga, business_phone, store_slug)
  values
    (v_store_a, v_owner_a, 'Disc Test Store A', 'Disc Test Store A', 'approved',
     'fashion', 'Kwara', 'Ilorin', '+2348000000921', 'disc-test-store-a-' || substr(v_store_a::text,1,8)),
    (v_store_b, v_owner_b, 'Disc Test Store B', 'Disc Test Store B', 'approved',
     'foodstuffs', 'Kwara', 'Ilorin', '+2348000000922', 'disc-test-store-b-' || substr(v_store_b::text,1,8)),
    (v_store_pending, v_owner_c, 'Disc Test Store C', 'Disc Test Store C', 'submitted',
     'foodstuffs', 'Kwara', 'Ilorin', '+2348000000923', 'disc-test-store-c-' || substr(v_store_pending::text,1,8));

  -- A: plain approved product, no reviews.  B: approved product on sale.
  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity)
  values
    (v_product_a, v_store_a, 'Disc Test Item A', 'A plain discovery fixture.', 100000,
     null, 'in_stock', true, 'approved', 5),
    (v_product_b, v_store_b, 'Disc Test Item B', 'A discounted discovery fixture.', 200000,
     150000, 'in_stock', true, 'approved', 5),
    -- never public: still in the approval workflow
    (v_product_draft, v_store_a, 'Disc Test Item Draft', 'A draft fixture.', 90000,
     null, 'in_stock', true, 'draft', 5),
    -- never public: sold out
    (v_product_oos, v_store_a, 'Disc Test Item Sold Out', 'An out of stock fixture.', 90000,
     null, 'out_of_stock', true, 'approved', 0),
    -- never public: the store is not approved
    (v_product_pending, v_store_pending, 'Disc Test Item Pending Store', 'A pending store fixture.', 90000,
     null, 'in_stock', true, 'approved', 5);

  -- Two approved reviews (average 4.5) and one review that is still awaiting
  -- moderation, which must NOT be counted.
  insert into public.product_reviews(product_id, user_id, rating, title, body, is_approved)
  values
    (v_product_a, v_customer, 5, 'Great', 'An approved discovery fixture review.', true),
    (v_product_a, v_reviewer, 4, 'Good', 'A second approved discovery fixture review.', true),
    (v_product_b, v_customer, 1, 'Pending', 'A review awaiting moderation must not count.', false);

  ------------------------------------------------- A. public catalogue rules
  v_catalog := public.get_public_catalog(v_query, null, 50);
  v_ids := coalesce((
    select array_agg(item ->> 'product_id')
    from json_array_elements(v_catalog) item
  ), '{}');

  if v_product_draft::text = any(v_ids) then
    raise exception 'FAIL A1: a draft product is visible in the public catalogue';
  end if;
  insert into phase2_discovery_results values ('A1', 'a draft product is not visible in the public catalogue');

  if v_product_oos::text = any(v_ids) or v_product_pending::text = any(v_ids) then
    raise exception 'FAIL A2: an out-of-stock product or a product from an unapproved store is visible';
  end if;
  insert into phase2_discovery_results values ('A2', 'out-of-stock products and products from unapproved stores are hidden');

  if not (v_product_a::text = any(v_ids) and v_product_b::text = any(v_ids)) then
    raise exception 'FAIL A3: an approved, in-stock product from an approved store is missing (%)', v_ids::text;
  end if;
  insert into phase2_discovery_results values ('A3', 'approved, in-stock products from approved stores are visible');

  ------------------------------------------------------------ B. real ratings
  select (item ->> 'average_rating')::numeric, (item ->> 'review_count')::int
    into v_avg, v_reviews
  from json_array_elements(v_catalog) item
  where item ->> 'product_id' = v_product_a::text;

  if v_avg is null or v_reviews is null then
    raise exception 'FAIL B1: the catalogue did not expose rating fields';
  end if;
  if v_avg <> 4.5 or v_reviews <> 2 then
    raise exception 'FAIL B1: expected average 4.5 from 2 approved reviews, got % from %', v_avg, v_reviews;
  end if;
  insert into phase2_discovery_results values ('B1', 'rating aggregate counts approved reviews only (4.5 from 2 approved reviews)');

  select (item ->> 'average_rating')::numeric, (item ->> 'review_count')::int
    into v_avg, v_reviews
  from json_array_elements(v_catalog) item
  where item ->> 'product_id' = v_product_b::text;
  if v_avg <> 0 or v_reviews <> 0 then
    raise exception 'FAIL B2: a product with no reviews reports a rating (%, %)', v_avg, v_reviews;
  end if;
  insert into phase2_discovery_results values ('B2', 'a product whose only review is still awaiting moderation reports no rating');

  ------------------------------------------------------- C. faceted behaviour
  v_result := public.search_public_catalog(v_query, null, null, null, null, null, 'newest', 24, 0);
  if (v_result ->> 'total')::int <> 2 then
    raise exception 'FAIL C1: expected 2 public products, got %', v_result ->> 'total';
  end if;
  if json_typeof(v_result -> 'items') <> 'array' or json_typeof(v_result -> 'facets') <> 'object' then
    raise exception 'FAIL C1: search result is missing items or facets';
  end if;
  insert into phase2_discovery_results values ('C1', 'faceted search returns items, total and facets');

  -- Category filter.
  v_result := public.search_public_catalog(v_query, 'foodstuffs', null, null, null, null, 'newest', 24, 0);
  if (v_result ->> 'total')::int <> 1 then
    raise exception 'FAIL C2: the foodstuffs filter returned % items', v_result ->> 'total';
  end if;
  insert into phase2_discovery_results values ('C2', 'the category filter narrows the result set');

  -- Price filter.
  v_result := public.search_public_catalog(v_query, null, 120000, null, null, null, 'newest', 24, 0);
  if (v_result ->> 'total')::int <> 1 then
    raise exception 'FAIL C3: the minimum price filter returned % items', v_result ->> 'total';
  end if;
  v_items := v_result -> 'items';
  select (item ->> 'product_id') into v_first_id from json_array_elements(v_items) item;
  if v_first_id <> v_product_b::text then
    raise exception 'FAIL C3: the minimum price filter kept the wrong product %', v_first_id;
  end if;
  insert into phase2_discovery_results values ('C3', 'the minimum price filter keeps only products at or above the bound');

  -- On sale.
  v_result := public.search_public_catalog(v_query, null, null, null, true, null, 'newest', 24, 0);
  if (v_result ->> 'total')::int <> 1 then
    raise exception 'FAIL C4: the on-sale filter returned % items', v_result ->> 'total';
  end if;
  insert into phase2_discovery_results values ('C4', 'the on-sale filter keeps only discounted products');

  -- Minimum rating.
  v_result := public.search_public_catalog(v_query, null, null, null, null, 4, 'newest', 24, 0);
  if (v_result ->> 'total')::int <> 1 then
    raise exception 'FAIL C5: the minimum rating filter returned % items', v_result ->> 'total';
  end if;
  v_items := v_result -> 'items';
  select (item ->> 'product_id') into v_first_id from json_array_elements(v_items) item;
  if v_first_id <> v_product_a::text then
    raise exception 'FAIL C5: the minimum rating filter kept the wrong product %', v_first_id;
  end if;
  insert into phase2_discovery_results values ('C5', 'the minimum rating filter keeps only products at or above the rating');

  -- Sorting.
  v_result := public.search_public_catalog(v_query, null, null, null, null, null, 'price_asc', 24, 0);
  v_items := v_result -> 'items';
  select array_agg(item ->> 'product_id') into v_ids from json_array_elements(v_items) item;
  if v_ids[1] <> v_product_a::text or v_ids[2] <> v_product_b::text then
    raise exception 'FAIL C6: price_asc returned the wrong order %', v_ids::text;
  end if;
  v_result := public.search_public_catalog(v_query, null, null, null, null, null, 'price_desc', 24, 0);
  v_items := v_result -> 'items';
  select array_agg(item ->> 'product_id') into v_ids from json_array_elements(v_items) item;
  if v_ids[1] <> v_product_b::text or v_ids[2] <> v_product_a::text then
    raise exception 'FAIL C6: price_desc returned the wrong order %', v_ids::text;
  end if;
  insert into phase2_discovery_results values ('C6', 'price sorting is applied in both directions');

  -- Pagination.
  v_result := public.search_public_catalog(v_query, null, null, null, null, null, 'price_asc', 1, 1);
  if (v_result ->> 'total')::int <> 2 then
    raise exception 'FAIL C7: pagination changed the total (% items)', v_result ->> 'total';
  end if;
  v_items := v_result -> 'items';
  if json_array_length(v_items) <> 1 then
    raise exception 'FAIL C7: the second page did not contain exactly one item';
  end if;
  insert into phase2_discovery_results values ('C7', 'pagination returns the requested page and keeps the true total');

  ------------------------------------------------------------- D. facet data
  v_result := public.search_public_catalog(v_query, null, null, null, null, null, 'newest', 24, 0);
  if (v_result -> 'facets' -> 'categories') is null then
    raise exception 'FAIL D1: the category facet is missing';
  end if;
  if (select count(*) from json_array_elements(v_result -> 'facets' -> 'categories') c
      where c ->> 'value' in ('fashion', 'foodstuffs')) <> 2 then
    raise exception 'FAIL D1: the category facet does not describe both real categories';
  end if;
  if (v_result -> 'facets' -> 'price' ->> 'min_kobo')::bigint <> 100000
     or (v_result -> 'facets' -> 'price' ->> 'max_kobo')::bigint <> 150000 then
    raise exception 'FAIL D2: the price facet bounds are wrong (%)', (v_result -> 'facets' -> 'price')::text;
  end if;
  if (v_result -> 'facets' ->> 'on_sale_count')::int <> 1 then
    raise exception 'FAIL D2: the on-sale facet count is wrong (%)', v_result -> 'facets' ->> 'on_sale_count';
  end if;
  insert into phase2_discovery_results values ('D1', 'facet metadata describes the real result set (categories, price bounds, on-sale count)');

  -- ------------------------------------------------------------------ cleanup
  delete from public.product_reviews where product_id in (v_product_a, v_product_b, v_product_draft, v_product_oos, v_product_pending);
  delete from public.products where product_id in (v_product_a, v_product_b, v_product_draft, v_product_oos, v_product_pending);
  delete from public.merchants where merchant_id in (v_store_a, v_store_b, v_store_pending);
  delete from auth.users where id in (v_customer, v_reviewer, v_owner_a, v_owner_b, v_owner_c);

  if exists (select 1 from public.products where product_id in (v_product_a, v_product_b, v_product_draft, v_product_oos, v_product_pending))
     or exists (select 1 from public.merchants where merchant_id in (v_store_a, v_store_b, v_store_pending))
     or exists (select 1 from public.product_reviews where product_id in (v_product_a, v_product_b)) then
    raise exception 'FAIL cleanup: discovery fixtures are still present';
  end if;
  insert into phase2_discovery_results values ('cleanup', '0 leftover products / merchants / reviews');
end;
$$;

select step, detail from phase2_discovery_results order by step;
