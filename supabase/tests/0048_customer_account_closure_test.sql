-- 0048_customer_account_closure_test.sql
-- Phase 5 account-closure regression tests (run against staging AFTER
-- migration 0048).
--
-- Structure (mirrors supabase/tests/0042_security_hardening_test.sql):
--   1. a temporary results table collects one row per verified behaviour;
--   2. a single DO block performs the checks. Any failed assertion aborts the
--      statement, PostgreSQL rolls back every fixture automatically, and the
--      block explicitly removes the fixtures it created on success. Every
--      account used here is a throwaway fixture created by this test, so no
--      real customer data is touched either way;
--   3. the final SELECT prints the verified behaviours.
--
-- Covered behaviour:
--   A. An anonymous visitor cannot call the closure function.
--   B. The confirmation word is required.
--   C. A staff account is refused.
--   D. A store owner with an approved store is refused.
--   E. A customer closes their own account:
--      personal records are removed, financial history is kept and
--      anonymised, the profile is marked deleted, and the sign-in account is
--      disabled.
--   F. Closing an account never touches another customer's account.

create temporary table phase5_closure_results (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_bystander uuid := gen_random_uuid();
  v_staff uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_store uuid := gen_random_uuid();
  v_product uuid := gen_random_uuid();
  v_address uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_ref text := 'C1L0S1E2026A';
  v_result json;
  v_text text;
  v_text2 text;
  v_ids text[];
  v_count integer;
  v_status text;
  v_email text;
  v_password text;
  v_banned timestamptz;
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'closure-test-customer@invalid.test', 'original-hash', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Closure Test Customer','phone_number','+2348000000961','username','closure_test_customer_' || substr(v_customer::text,1,8))),
    (v_bystander, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'closure-test-bystander@invalid.test', 'original-hash', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Closure Test Bystander','phone_number','+2348000000962','username','closure_test_bystander_' || substr(v_bystander::text,1,8))),
    (v_staff, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'closure-test-staff@invalid.test', 'original-hash', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Closure Test Staff','phone_number','+2348000000963','username','closure_test_staff_' || substr(v_staff::text,1,8))),
    (v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'closure-test-owner@invalid.test', 'original-hash', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Closure Test Owner','phone_number','+2348000000964','username','closure_test_owner_' || substr(v_owner::text,1,8)));

  insert into public.staff_roles(user_id, role) values (v_staff, 'super_admin');

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug)
  values
    (v_store, v_owner, 'Closure Test Store', 'Closure Test Store', 'approved', 'Kwara', 'Ilorin',
     '+2348000000964', 'closure-test-store-' || substr(v_store::text,1,8));

  insert into public.products(product_id, merchant_id, name, description, price_kobo,
    sale_price_kobo, stock_status, is_active, approval_status, stock_quantity)
  values
    (v_product, v_store, 'Closure Test Item', 'A closure fixture.', 100000,
     null, 'in_stock', true, 'approved', 5);

  -- Personal rows that must disappear when the account is closed.
  insert into public.customer_addresses(address_id, user_id, label, full_name, phone,
    address_line1, city, state, lga, is_default)
  values
    (v_address, v_customer, 'Home', 'Closure Test Customer', '+2348000000961',
     '1 Closure Street', 'Ilorin', 'Kwara', 'Ilorin', true);

  insert into public.wishlists(wishlist_id, user_id, product_id)
  values (gen_random_uuid(), v_customer, v_product);

  insert into public.notifications(notification_id, user_id, event_type, channel, title, body, status)
  values (gen_random_uuid(), v_customer, 'order.paid', 'in_app', 'Order paid', 'Fixture notification.', 'queued');

  insert into public.support_tickets(ticket_id, user_id, customer_email, customer_name,
    category, subject, message, status)
  values (gen_random_uuid(), v_customer, 'closure-test-customer@invalid.test', 'Closure Test Customer',
    'general', 'Fixture request', 'Fixture message.', 'open');

  -- Financial history that must survive, without the direct identifiers.
  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, customer_email, fulfilment_method, house_address,
    state, lga, subtotal_kobo, delivery_fee_kobo, total_kobo, status)
  values
    (v_order, v_ref, v_store, v_customer, 'Closure Test Customer', '+2348000000961',
     'closure-test-customer@invalid.test', 'delivery', '1 Closure Street', 'Kwara', 'Ilorin',
     100000, 50000, 150000, 'delivered');

  -- A single sign-on identity and a live session, both of which must be removed.
  insert into auth.identities(provider_id, user_id, identity_data, provider, id, created_at, updated_at)
  values ('closure-test-provider', v_customer, '{}'::jsonb, 'google',
    gen_random_uuid(), now(), now());

  insert into auth.sessions(id, user_id, created_at, updated_at, not_after)
  values (gen_random_uuid(), v_customer, now(), now(), now() + interval '30 days');

  -- ----------------------------------------- A. an anonymous visitor is refused
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
    perform public.close_customer_account('DELETE');
    execute 'reset role';
    raise exception 'FAIL A1: an anonymous visitor can close an account';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%permission denied%' then
      raise exception 'FAIL A1: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into phase5_closure_results values ('A1', 'an anonymous visitor cannot close an account');

  -- --------------------------------------------- B. the confirmation is needed
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.close_customer_account('delete');
    execute 'reset role';
    raise exception 'FAIL B1: the closure function accepted a wrong confirmation';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%Type DELETE%' then
      raise exception 'FAIL B1: unexpected error: %', sqlerrm;
    end if;
  end;

  -- The account must be untouched after a refused attempt.
  select p.account_status into v_status from public.user_profiles p where p.user_id = v_customer;
  if v_status <> 'active' then
    raise exception 'FAIL B2: a refused closure still changed the account status (%)', v_status;
  end if;
  insert into phase5_closure_results values ('B1', 'the confirmation word DELETE is required');
  insert into phase5_closure_results values ('B2', 'a refused closure leaves the account exactly as it was');

  -- ----------------------------------------------------- C. staff are refused
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_staff::text, 'aal', 'aal2', 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.close_customer_account('DELETE');
    execute 'reset role';
    raise exception 'FAIL C1: a staff account closed itself';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%Staff accounts are managed%' then
      raise exception 'FAIL C1: unexpected error: %', sqlerrm;
    end if;
  end;
  select p.account_status into v_status from public.user_profiles p where p.user_id = v_staff;
  if v_status <> 'active' then
    raise exception 'FAIL C1: the refused staff account was changed (%)', v_status;
  end if;
  insert into phase5_closure_results values ('C1', 'a staff account cannot close itself');

  -- ------------------------------------------------ D. a store owner is refused
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_owner::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.close_customer_account('DELETE');
    execute 'reset role';
    raise exception 'FAIL D1: a store owner closed their account';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%You own a GOKEYA store%' then
      raise exception 'FAIL D1: unexpected error: %', sqlerrm;
    end if;
  end;
  select p.account_status into v_status from public.user_profiles p where p.user_id = v_owner;
  if v_status <> 'active' then
    raise exception 'FAIL D1: the refused store owner was changed (%)', v_status;
  end if;
  if not exists (select 1 from public.merchants where merchant_id = v_store) then
    raise exception 'FAIL D1: the refused store was deleted';
  end if;
  insert into phase5_closure_results values ('D1', 'a store owner with an approved store is sent to support instead');

  -- ------------------------------------- E. the customer closes their account
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.close_customer_account('DELETE');
  execute 'reset role';

  if not coalesce((v_result ->> 'success')::boolean, false) then
    raise exception 'FAIL E1: the closure did not report success (%)', v_result::text;
  end if;
  insert into phase5_closure_results values ('E1', 'a customer can close their own account');

  -- The profile is marked deleted and its identifying fields are removed.
  select p.account_status, p.email, p.full_name, p.phone_number, p.username
    into v_status, v_email, v_text, v_text2, v_password
  from public.user_profiles p where p.user_id = v_customer;
  if v_status <> 'deleted' then
    raise exception 'FAIL E2: the profile is not marked deleted (%)', v_status;
  end if;
  if v_email <> 'deleted+' || replace(v_customer::text, '-', '') || '@closed.gokeya.invalid' then
    raise exception 'FAIL E2: the profile email was not replaced (%)', v_email;
  end if;
  if v_text <> 'Deleted account' then
    raise exception 'FAIL E2: the profile name was not removed (%)', v_text;
  end if;
  if v_text2 <> '' then
    raise exception 'FAIL E2: the profile phone number was not removed (%)', v_text2;
  end if;
  if v_password not like 'deleted\_%' then
    raise exception 'FAIL E2: the profile username was not replaced (%)', v_password;
  end if;
  insert into phase5_closure_results values ('E2', 'the profile is marked deleted and its identifying fields are removed');

  -- The personal records are gone.
  select count(*) into v_count from public.customer_addresses where user_id = v_customer;
  if v_count <> 0 then
    raise exception 'FAIL E3: a saved address survived the closure (%)', v_count;
  end if;
  select count(*) into v_count from public.wishlists where user_id = v_customer;
  if v_count <> 0 then
    raise exception 'FAIL E3: a wishlist row survived the closure (%)', v_count;
  end if;
  select count(*) into v_count from public.notifications where user_id = v_customer;
  if v_count <> 0 then
    raise exception 'FAIL E3: a notification survived the closure (%)', v_count;
  end if;
  select count(*) into v_count from public.support_tickets where user_id = v_customer;
  if v_count <> 0 then
    raise exception 'FAIL E3: a support ticket survived the closure (%)', v_count;
  end if;
  insert into phase5_closure_results values ('E3', 'the saved addresses, wishlist, notifications and support requests are removed');

  -- The financial history is kept, without the direct identifiers.
  select o.customer_full_name, o.customer_phone, o.customer_email, o.house_address, o.total_kobo
    into v_text, v_text2, v_email, v_password, v_count
  from public.orders o where o.order_id = v_order;
  if v_text <> 'Deleted account' then
    raise exception 'FAIL E4: the order still carries a name (%)', v_text;
  end if;
  if v_text2 <> '' then
    raise exception 'FAIL E4: the order still carries a phone number (%)', v_text2;
  end if;
  if v_email is not null then
    raise exception 'FAIL E4: the order still carries an email address (%)', v_email;
  end if;
  if v_password is not null then
    raise exception 'FAIL E4: a finished order still carries a delivery address (%)', v_password;
  end if;
  if v_count <> 150000 then
    raise exception 'FAIL E4: the order total changed (%)', v_count;
  end if;
  insert into phase5_closure_results values ('E4', 'the order history is kept, the direct identifiers are removed, the totals are untouched');

  -- The sign-in account is disabled.
  select u.email, u.encrypted_password, u.banned_until into v_email, v_password, v_banned
  from auth.users u where u.id = v_customer;
  if v_email <> 'deleted+' || replace(v_customer::text, '-', '') || '@closed.gokeya.invalid' then
    raise exception 'FAIL E5: the sign-in email was not replaced (%)', v_email;
  end if;
  if v_password = 'original-hash' then
    raise exception 'FAIL E5: the sign-in password hash was not replaced';
  end if;
  if v_banned is null or v_banned <= now() then
    raise exception 'FAIL E5: the account is not banned (%)', v_banned;
  end if;
  select count(*) into v_count from auth.identities where user_id = v_customer;
  if v_count <> 0 then
    raise exception 'FAIL E5: a single sign-on identity survived the closure (%)', v_count;
  end if;
  select count(*) into v_count from auth.sessions where user_id = v_customer;
  if v_count <> 0 then
    raise exception 'FAIL E5: a live session survived the closure (%)', v_count;
  end if;
  insert into phase5_closure_results values ('E5', 'the sign-in account is disabled: new email, new password hash, no identities, no sessions, banned');

  -- ------------------------------- F. another account is never touched
  select p.account_status into v_status from public.user_profiles p where p.user_id = v_bystander;
  if v_status <> 'active' then
    raise exception 'FAIL F1: closing one account changed another one (%)', v_status;
  end if;
  select count(*) into v_count from auth.sessions where user_id = v_bystander;
  insert into phase5_closure_results values ('F1', 'closing an account never touches another customer''s account');

  -- ------------------------------------------------------------------ cleanup
  delete from public.order_status_events where order_id = v_order;
  delete from public.orders where order_id = v_order;
  delete from public.product_reviews where user_id = v_customer;
  delete from public.products where product_id = v_product;
  delete from public.merchants where merchant_id = v_store;
  delete from public.staff_roles where user_id = v_staff;
  delete from auth.users where id in (v_customer, v_bystander, v_staff, v_owner);

  if exists (select 1 from public.orders where order_id = v_order)
     or exists (select 1 from public.products where product_id = v_product)
     or exists (select 1 from public.merchants where merchant_id = v_store)
     or exists (select 1 from auth.users where id in (v_customer, v_bystander, v_staff, v_owner)) then
    raise exception 'FAIL cleanup: closure fixtures are still present';
  end if;
  insert into phase5_closure_results values ('cleanup', '0 leftover accounts / orders / products / merchants');
end
$$;

select step, detail from phase5_closure_results order by step;
