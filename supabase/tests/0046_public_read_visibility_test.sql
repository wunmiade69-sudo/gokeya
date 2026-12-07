-- 0046_public_read_visibility_test.sql
-- Phase 5 public-read regression tests (run against staging AFTER migration
-- 0046).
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
-- Four public read policies asked "is this store approved?" with a subquery
-- against public.merchants. public.merchants has no public read policy, so for
-- an ordinary shopper and for an anonymous visitor the subquery was always
-- false and the read returned nothing. The customer wishlist therefore
-- rendered every saved item as "No longer available" with no name, price or
-- picture, and the product gallery never loaded its images. A fifth policy
-- joined public.orders to public.merchants, so a customer never saw the
-- status history of their own order.
--
-- Covered behaviour:
--   A. An approved, active product from an approved store is readable by an
--      anonymous visitor AND by a signed-in customer.
--   B. A draft product, an inactive product and a product from an unapproved
--      store stay hidden from everyone who is not the owner or staff.
--   C. Product images and active product variants follow the same rule as
--      the product they belong to.
--   D. An active referral campaign of an approved store is public; an expired
--      campaign and a campaign of an unapproved store are not.
--   E. The order status history is visible to the customer who placed the
--      order and to the store owner, and to nobody else.
--   F. The fix did not widen public.merchants: a store row is still readable
--      only by its owner and by staff.
--   G. The store owner still sees their own unapproved products, so the
--      approval workflow is untouched.

create temporary table phase5_visibility_results (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_other_customer uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_store uuid := gen_random_uuid();
  v_store_pending uuid := gen_random_uuid();
  v_product uuid := gen_random_uuid();
  v_product_draft uuid := gen_random_uuid();
  v_product_inactive uuid := gen_random_uuid();
  v_product_pending uuid := gen_random_uuid();
  v_image uuid := gen_random_uuid();
  v_image_draft uuid := gen_random_uuid();
  v_variant uuid := gen_random_uuid();
  v_variant_inactive uuid := gen_random_uuid();
  v_variant_draft uuid := gen_random_uuid();
  v_campaign uuid := gen_random_uuid();
  v_campaign_expired uuid := gen_random_uuid();
  v_campaign_pending uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_other_order uuid := gen_random_uuid();
  v_event uuid := gen_random_uuid();
  v_other_event uuid := gen_random_uuid();
  v_ref text := 'V1S1B1L1T1Y2026A';
  v_phone text := '+2348000000931';
  v_count integer;
  v_ids text[];
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vis-test-customer@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Vis Test Customer','phone_number','+2348000000931','username','vis_test_customer_' || substr(v_customer::text,1,8))),
    (v_other_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vis-test-other@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Vis Test Other','phone_number','+2348000000932','username','vis_test_other_' || substr(v_other_customer::text,1,8))),
    (v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vis-test-owner@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Vis Test Owner','phone_number','+2348000000933','username','vis_test_owner_' || substr(v_owner::text,1,8)));

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug)
  values
    (v_store, v_owner, 'Vis Test Store', 'Vis Test Store', 'approved', 'Kwara', 'Ilorin',
     '+2348000000933', 'vis-test-store-' || substr(v_store::text,1,8)),
    (v_store_pending, v_other_customer, 'Vis Pending Store', 'Vis Pending Store', 'draft',
     'Kwara', 'Ilorin', '+2348000000932', 'vis-pending-store-' || substr(v_store_pending::text,1,8));

  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity)
  values
    -- public: active, approved, approved store
    (v_product, v_store, 'Vis Test Item', 'A public visibility fixture.', 100000,
     null, 'in_stock', true, 'approved', 5),
    -- never public: still in the approval workflow
    (v_product_draft, v_store, 'Vis Test Item Draft', 'A draft fixture.', 90000,
     null, 'in_stock', true, 'draft', 5),
    -- never public: deactivated by the store
    (v_product_inactive, v_store, 'Vis Test Item Inactive', 'An inactive fixture.', 90000,
     null, 'in_stock', false, 'approved', 5),
    -- never public: the store is not approved
    (v_product_pending, v_store_pending, 'Vis Test Item Pending Store', 'A pending store fixture.', 90000,
     null, 'in_stock', true, 'approved', 5);

  insert into public.product_images(image_id, product_id, merchant_id, image_url, position, is_primary)
  values
    (v_image, v_product, v_store, '/assets/photos/vis-test.webp', 0, true),
    (v_image_draft, v_product_draft, v_store, '/assets/photos/vis-test-draft.webp', 0, true);

  insert into public.product_variants(variant_id, product_id, name, price_kobo, stock_quantity, is_active)
  values
    (v_variant, v_product, 'Vis Test Variant', 100000, 5, true),
    (v_variant_inactive, v_product, 'Vis Test Variant Inactive', 100000, 0, false),
    (v_variant_draft, v_product_draft, 'Vis Test Variant Draft', 90000, 5, true);

  insert into public.merchant_referral_campaigns(campaign_id, merchant_id, name,
    commission_bps, created_by, starts_at, expires_at, is_active)
  values
    (v_campaign, v_store, 'Vis Test Campaign', 500, v_owner,
     now() - interval '1 day', now() + interval '30 days', true),
    (v_campaign_expired, v_store, 'Vis Test Campaign Expired', 500, v_owner,
     now() - interval '60 days', now() - interval '30 days', true),
    (v_campaign_pending, v_store_pending, 'Vis Test Campaign Pending', 500, v_other_customer,
     now() - interval '1 day', now() + interval '30 days', true);

  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, fulfilment_method, house_address, state, lga,
    subtotal_kobo, delivery_fee_kobo, total_kobo, status)
  values
    (v_order, v_ref, v_store, v_customer, 'Vis Test Customer', v_phone,
     'delivery', '1 Visibility Street', 'Kwara', 'Ilorin', 100000, 50000, 150000, 'paid'),
    (v_other_order, 'V1S1B1L1T1Y2026B', v_store, v_other_customer, 'Vis Test Other', '+2348000000932',
     'delivery', '2 Visibility Street', 'Kwara', 'Ilorin', 100000, 50000, 150000, 'paid');

  insert into public.order_status_events(order_status_event_id, order_id, actor_user_id,
    previous_status, next_status, reason)
  values
    (v_event, v_order, null, 'pending', 'paid', 'visibility fixture'),
    (v_other_event, v_other_order, null, 'pending', 'paid', 'visibility fixture');

  -- ------------------------------------------------- A. public product reads
  -- A1: an anonymous visitor can read the approved product of an approved store.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.products where product_id = v_product;
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL A1: an anonymous visitor cannot read an approved product of an approved store (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('A1', 'an anonymous visitor can read an approved product of an approved store');

  -- A2: a signed-in customer can read the same product.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.products where product_id = v_product;
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL A2: a signed-in customer cannot read an approved product of an approved store (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('A2', 'a signed-in customer can read an approved product of an approved store');

  -- ------------------------------------------------- B. products stay private
  -- B1: a draft product, an inactive product and a product of an unapproved
  -- store are all invisible to a shopper.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.products
    where product_id in (v_product_draft, v_product_inactive, v_product_pending);
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL B1: a shopper can read a product that must stay private (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('B1', 'a draft product, an inactive product and a product of an unapproved store stay hidden from shoppers');

  -- B2: the same three are invisible to an anonymous visitor.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.products
    where product_id in (v_product_draft, v_product_inactive, v_product_pending);
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL B2: an anonymous visitor can read a product that must stay private (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('B2', 'the same products stay hidden from an anonymous visitor');

  -- ------------------------------------------------ C. images and variants
  -- C1: the image of a public product is public.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.product_images where image_id = v_image;
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL C1: the image of a public product is not readable (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('C1', 'the image of a public product is readable by anyone');

  -- C2: the image of a draft product is not public.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.product_images where image_id = v_image_draft;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL C2: the image of a draft product is readable';
  end if;
  insert into phase5_visibility_results values ('C2', 'the image of a draft product is not public');

  -- C3: only the active variant of a public product is public.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.product_variants
    where variant_id in (v_variant, v_variant_inactive, v_variant_draft);
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL C3: the public variants are wrong (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('C3', 'only the active variant of a public product is public');

  -- --------------------------------------------- D. referral campaigns
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.merchant_referral_campaigns
    where campaign_id in (v_campaign, v_campaign_expired, v_campaign_pending);
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL D1: the public referral campaigns are wrong (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('D1', 'only an active campaign of an approved store is public');

  -- --------------------------------------------- E. order status history
  -- E1: the customer who placed the order sees its history.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.order_status_events where order_status_event_id = v_event;
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL E1: the customer cannot see the history of their own order (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('E1', 'the customer sees the status history of their own order');

  -- E2: a different customer sees their own order's history but not the one
  -- that belongs to somebody else.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_other_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.order_status_events
    where order_status_event_id in (v_event, v_other_event);
  execute 'reset role';
  if v_count <> 1 then
    raise exception 'FAIL E2: a customer can see the history of another customer''s order (%)', v_count;
  end if;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_other_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.order_status_events where order_status_event_id = v_event;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL E2: a customer can see the history of another customer''s order';
  end if;
  insert into phase5_visibility_results values ('E2', 'a customer sees only the status history of their own order');

  -- E3: the store owner sees the history of the orders of their own store.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.order_status_events
    where order_status_event_id in (v_event, v_other_event);
  execute 'reset role';
  if v_count <> 2 then
    raise exception 'FAIL E3: the store owner cannot see the history of their own orders (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('E3', 'the store owner sees the status history of the orders of their own store');

  -- E4: an anonymous visitor sees no order history at all.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.order_status_events;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL E4: an anonymous visitor can read order history (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('E4', 'an anonymous visitor cannot read any order history');

  -- ------------------------------------------- F. merchants stay protected
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into v_count from public.merchants;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL F1: the fix exposed public.merchants to anonymous visitors (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('F1', 'the fix did not make store rows public');

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.merchants;
  execute 'reset role';
  if v_count <> 0 then
    raise exception 'FAIL F2: the fix exposed public.merchants to a shopper (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('F2', 'the fix did not make store rows readable by a shopper');

  -- ------------------------------- G. the approval workflow is untouched
  -- The store owner still sees their own draft product.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.products
    where product_id in (v_product, v_product_draft, v_product_inactive);
  execute 'reset role';
  if v_count <> 3 then
    raise exception 'FAIL G1: the store owner lost sight of their own products (%)', v_count;
  end if;
  insert into phase5_visibility_results values ('G1', 'the store owner still sees their own unapproved and inactive products');

  -- ------------------------------------------- helpers return the right answer
  if not public.is_approved_merchant(v_store) then
    raise exception 'FAIL H1: is_approved_merchant returned false for an approved store';
  end if;
  if public.is_approved_merchant(v_store_pending) then
    raise exception 'FAIL H1: is_approved_merchant returned true for a draft store';
  end if;
  if not public.is_publicly_listed_product(v_product) then
    raise exception 'FAIL H2: is_publicly_listed_product returned false for a public product';
  end if;
  if public.is_publicly_listed_product(v_product_draft) or public.is_publicly_listed_product(v_product_inactive)
     or public.is_publicly_listed_product(v_product_pending) then
    raise exception 'FAIL H2: is_publicly_listed_product returned true for a product that must stay private';
  end if;
  insert into phase5_visibility_results values ('H1', 'the helper functions report the same answers as the policies');

  -- ------------------------------------------------------------------ cleanup
  delete from public.order_status_events where order_status_event_id in (v_event, v_other_event);
  delete from public.orders where order_id in (v_order, v_other_order);
  delete from public.merchant_referral_campaigns
    where campaign_id in (v_campaign, v_campaign_expired, v_campaign_pending);
  delete from public.product_variants where variant_id in (v_variant, v_variant_inactive, v_variant_draft);
  delete from public.product_images where image_id in (v_image, v_image_draft);
  delete from public.products where product_id in (v_product, v_product_draft, v_product_inactive, v_product_pending);
  delete from public.merchants where merchant_id in (v_store, v_store_pending);
  delete from auth.users where id in (v_customer, v_other_customer, v_owner);

  if exists (select 1 from public.products where product_id in (v_product, v_product_draft, v_product_inactive, v_product_pending))
     or exists (select 1 from public.merchants where merchant_id in (v_store, v_store_pending))
     or exists (select 1 from public.order_status_events where order_status_event_id in (v_event, v_other_event))
     or exists (select 1 from public.product_images where image_id in (v_image, v_image_draft))
     or exists (select 1 from public.product_variants where variant_id in (v_variant, v_variant_inactive, v_variant_draft))
     or exists (select 1 from public.merchant_referral_campaigns where campaign_id in (v_campaign, v_campaign_expired, v_campaign_pending)) then
    raise exception 'FAIL cleanup: visibility fixtures are still present';
  end if;
  insert into phase5_visibility_results values ('cleanup', '0 leftover products / images / variants / campaigns / orders / events');
end
$$;

select step, detail from phase5_visibility_results order by step;
