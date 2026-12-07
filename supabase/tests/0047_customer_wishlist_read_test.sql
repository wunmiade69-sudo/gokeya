-- 0047_customer_wishlist_read_test.sql
-- Phase 5 wishlist regression tests (run against staging AFTER migration
-- 0047).
--
-- Structure (mirrors supabase/tests/0042_security_hardening_test.sql):
--   1. a temporary results table collects one row per verified behaviour;
--   2. a single DO block performs the checks. Any failed assertion aborts the
--      statement, PostgreSQL rolls back every fixture automatically, and the
--      block explicitly removes the fixtures it created on success. No fake
--      marketplace data is left behind either way;
--   3. the final SELECT prints the verified behaviours.
--
-- The defect this file locks down
-- ------------------------------
-- The customer wishlist was assembled in the browser from public.wishlists,
-- public.products and public.merchants. The merchants read returns nothing
-- for a shopper, so every saved item was shown as "No longer available" with
-- no name, no price and no picture.
--
-- Covered behaviour:
--   A. The signed-in customer gets their own saved items, with the real
--      product name, price, picture and store name.
--   B. Another customer gets nothing.
--   C. An anonymous visitor cannot call the function at all.
--   D. A saved product that is no longer public is reported as unavailable
--      and its details are not returned.

create temporary table phase5_wishlist_results (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_store uuid := gen_random_uuid();
  v_product uuid := gen_random_uuid();
  v_product_draft uuid := gen_random_uuid();
  v_result json;
  v_text text;
  v_ids text[];
  v_count integer;
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'wish-test-customer@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Wish Test Customer','phone_number','+2348000000951','username','wish_test_customer_' || substr(v_customer::text,1,8))),
    (v_other, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'wish-test-other@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Wish Test Other','phone_number','+2348000000952','username','wish_test_other_' || substr(v_other::text,1,8))),
    (v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'wish-test-owner@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Wish Test Owner','phone_number','+2348000000953','username','wish_test_owner_' || substr(v_owner::text,1,8)));

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug)
  values
    (v_store, v_owner, 'Wish Test Store', 'Wish Test Store', 'approved', 'Kwara', 'Ilorin',
     '+2348000000953', 'wish-test-store-' || substr(v_store::text,1,8));

  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity, image_url)
  values
    (v_product, v_store, 'Wish Test Item', 'A wishlist fixture.', 120000,
     100000, 'in_stock', true, 'approved', 5, '/assets/photos/handbag.webp'),
    (v_product_draft, v_store, 'Wish Test Draft Item', 'A draft fixture.', 90000,
     null, 'in_stock', true, 'draft', 5, null);

  insert into public.wishlists(wishlist_id, user_id, product_id)
  values
    (gen_random_uuid(), v_customer, v_product),
    (gen_random_uuid(), v_customer, v_product_draft);

  -- ------------------------------------------------- A. the owner's own list
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.get_customer_wishlist();
  execute 'reset role';

  select count(*) into v_count from json_array_elements(v_result) item;
  if v_count <> 2 then
    raise exception 'FAIL A1: the customer does not see their own saved items (%)', v_count;
  end if;
  insert into phase5_wishlist_results values ('A1', 'the customer sees every item they saved');

  select array_agg(item ->> 'product_id') into v_ids
    from json_array_elements(v_result) item
   where (item ->> 'available')::boolean;

  if v_ids <> array[v_product::text] then
    raise exception 'FAIL A2: the available item is wrong (%)', v_ids::text;
  end if;
  insert into phase5_wishlist_results values ('A2', 'a saved product that is still public is marked available');

  select item ->> 'name' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product::text;
  if v_text <> 'Wish Test Item' then
    raise exception 'FAIL A3: the saved item has no name (%)', v_text;
  end if;
  select item ->> 'price_kobo' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product::text;
  if v_text::bigint <> 120000 then
    raise exception 'FAIL A3: the saved item has the wrong price (%)', v_text;
  end if;
  select item ->> 'sale_price_kobo' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product::text;
  if v_text::bigint <> 100000 then
    raise exception 'FAIL A3: the saved item has the wrong sale price (%)', v_text;
  end if;
  select item ->> 'image_url' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product::text;
  if v_text is null then
    raise exception 'FAIL A3: the saved item has no picture';
  end if;
  select item ->> 'store_name' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product::text;
  if v_text <> 'Wish Test Store' then
    raise exception 'FAIL A3: the saved item has no store name (%)', v_text;
  end if;
  insert into phase5_wishlist_results values ('A3', 'a saved item carries its real name, price, picture and store');

  -- ------------------------------------- D. an item that is no longer public
  select item ->> 'name' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product_draft::text;
  if v_text is not null then
    raise exception 'FAIL D1: a withdrawn product still exposes its details (%)', v_text;
  end if;
  select item ->> 'available' into strict v_text
    from json_array_elements(v_result) item
   where item ->> 'product_id' = v_product_draft::text;
  if v_text::boolean then
    raise exception 'FAIL D1: a withdrawn product is reported as available';
  end if;
  insert into phase5_wishlist_results values ('D1', 'a saved product that is no longer public reports no details and is not available');

  -- ------------------------------------------------ B. another customer's list
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_other::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.get_customer_wishlist();
  execute 'reset role';

  select count(*) into v_count from json_array_elements(v_result) item;
  if v_count <> 0 then
    raise exception 'FAIL B1: a customer can see another customer''s wishlist (%)', v_count;
  end if;
  insert into phase5_wishlist_results values ('B1', 'a customer cannot see the saved items of another customer');

  -- --------------------------------------------- C. an anonymous visitor
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
    perform public.get_customer_wishlist();
    execute 'reset role';
    raise exception 'FAIL C1: an anonymous visitor can call the wishlist function';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%permission denied%' then
      raise exception 'FAIL C1: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into phase5_wishlist_results values ('C1', 'an anonymous visitor cannot call the wishlist function');

  -- ------------------------------------------------------------------ cleanup
  delete from public.wishlists where user_id = v_customer;
  delete from public.products where product_id in (v_product, v_product_draft);
  delete from public.merchants where merchant_id = v_store;
  delete from auth.users where id in (v_customer, v_other, v_owner);

  if exists (select 1 from public.wishlists where user_id = v_customer)
     or exists (select 1 from public.products where product_id in (v_product, v_product_draft))
     or exists (select 1 from public.merchants where merchant_id = v_store) then
    raise exception 'FAIL cleanup: wishlist fixtures are still present';
  end if;
  insert into phase5_wishlist_results values ('cleanup', '0 leftover wishlist rows / products / merchants');
end
$$;

select step, detail from phase5_wishlist_results order by step;
