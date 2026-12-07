-- 0042_security_hardening_test.sql
-- Phase 1 security regression tests (run against staging AFTER migration 0042).
--
-- Structure:
--   1. a temporary results table collects one row per verified behaviour;
--   2. a single DO block performs the checks. Any failed assertion aborts the
--      statement, PostgreSQL rolls back every fixture automatically, and the
--      block explicitly removes the fixtures it created on success. No fake
--      marketplace data is left behind either way;
--   3. the final SELECT prints the verified behaviours.
--
-- Covered behaviour:
--   A. Referral codes can only be issued for a referrer the caller owns.
--   B. The location audit trail can only be written by staff, for real rows.
--   C. The public order lookup still works and is rate limited.

create temporary table phase1_security_results (
  step text primary key,
  detail text not null
);

do $$
declare
  v_customer uuid := gen_random_uuid();
  v_owner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_staff uuid := gen_random_uuid();
  v_merchant uuid := gen_random_uuid();
  v_other_merchant uuid := gen_random_uuid();
  v_campaign uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_ref text := 'A1B2C3D4E5F6071829';  -- exactly 18 characters, as issued for real orders
  v_phone text := '+2348000000911';
  v_result json;
  v_lookup json;
  v_blocked integer := 0;
  v_allowed integer := 0;
  v_logged integer := 0;
  v_fingerprint text;
  v_ref_key text;
begin
  -- ---------------------------------------------------------------- fixtures
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_customer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec-test-customer@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Sec Test Customer','phone_number','+2348000000910','username','sec_test_customer_' || substr(v_customer::text,1,8))),
    (v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec-test-owner@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Sec Test Owner','phone_number','+2348000000911','username','sec_test_owner_' || substr(v_owner::text,1,8))),
    (v_other, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec-test-other@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Sec Test Other','phone_number','+2348000000912','username','sec_test_other_' || substr(v_other::text,1,8))),
    (v_staff, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec-test-staff@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','Sec Test Staff','phone_number','+2348000000913','username','sec_test_staff_' || substr(v_staff::text,1,8)));

  insert into public.staff_roles(user_id, role) values (v_staff, 'super_admin');

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name,
    verification_status, state, lga, business_phone, store_slug)
  values
    (v_merchant, v_owner, 'Sec Test Store', 'Sec Test Store', 'approved', 'Kwara', 'Ilorin', '+2348000000911', 'sec-test-store-' || substr(v_merchant::text,1,8)),
    (v_other_merchant, v_other, 'Sec Other Store', 'Sec Other Store', 'approved', 'Kwara', 'Ilorin', '+2348000000912', 'sec-other-store-' || substr(v_other_merchant::text,1,8));

  insert into public.merchant_referral_campaigns(campaign_id, merchant_id, name,
    commission_bps, created_by, starts_at, expires_at)
  values (v_campaign, v_merchant, 'Sec Test Campaign', 500, v_owner, now() - interval '1 day', now() + interval '30 days');

  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, fulfilment_method, house_address, state, lga,
    subtotal_kobo, delivery_fee_kobo, total_kobo, status)
  values (v_order, v_ref, v_merchant, v_customer, 'Sec Test Customer', v_phone,
    'delivery', '1 Test Street', 'Kwara', 'Ilorin', 100000, 50000, 150000, 'paid');

  -- ---------------------------------------------------- A. referral ownership
  -- A1: a customer cannot mint a code attributed to somebody else.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.generate_referral_code(v_campaign, v_other, 'customer', null);
  execute 'reset role';
  if coalesce((v_result ->> 'success')::boolean, false) then
    raise exception 'FAIL A1: customer minted a referral code for another user';
  end if;
  if exists (select 1 from public.referral_codes where campaign_id = v_campaign and referrer_user_id = v_other) then
    raise exception 'FAIL A1: a referral code row was created for another user';
  end if;
  insert into phase1_security_results values ('A1', 'customer cannot create a referral code for another user');

  -- A2: a customer can still create a code for their own account.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.generate_referral_code(v_campaign, v_customer, 'customer', null);
  execute 'reset role';
  if not coalesce((v_result ->> 'success')::boolean, false) then
    raise exception 'FAIL A2: customer could not create a referral code for themselves (%)', v_result::text;
  end if;
  if not exists (select 1 from public.referral_codes where campaign_id = v_campaign and referrer_user_id = v_customer) then
    raise exception 'FAIL A2: no referral code row was created for the caller';
  end if;
  insert into phase1_security_results values ('A2', 'customer can create a referral code for their own account');

  -- A3: a merchant owner can create a merchant code for their own store.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.generate_referral_code(v_campaign, v_owner, 'merchant', v_merchant);
  execute 'reset role';
  if not coalesce((v_result ->> 'success')::boolean, false) then
    raise exception 'FAIL A3: merchant owner could not create a code for their own store (%)', v_result::text;
  end if;
  insert into phase1_security_results values ('A3', 'merchant owner can create a referral code for their own store');

  -- A4: a merchant owner cannot create a merchant code for somebody else's store.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.generate_referral_code(v_campaign, v_owner, 'merchant', v_other_merchant);
  execute 'reset role';
  if coalesce((v_result ->> 'success')::boolean, false) then
    raise exception 'FAIL A4: merchant minted a referral code for a store they do not own';
  end if;
  if exists (select 1 from public.referral_codes where campaign_id = v_campaign and referrer_merchant_id = v_other_merchant) then
    raise exception 'FAIL A4: a referral code row was created for an unowned store';
  end if;
  insert into phase1_security_results values ('A4', 'merchant cannot create a referral code for an unowned store');

  -- A5: staff (MFA-backed) keep the ability to act on behalf of a store.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_staff::text, 'aal', 'aal2', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_result := public.generate_referral_code(v_campaign, v_staff, 'merchant', v_other_merchant);
  execute 'reset role';
  if not coalesce((v_result ->> 'success')::boolean, false) then
    raise exception 'FAIL A5: staff could not create a referral code on behalf of a store (%)', v_result::text;
  end if;
  insert into phase1_security_results values ('A5', 'staff can create a referral code on behalf of a store');

  -- ------------------------------------------------- B. location audit trail
  -- B1: a non-staff account cannot write the audit trail.
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_customer::text, 'aal', 'aal1', 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.log_location_access('order', v_order, 'sec test');
    execute 'reset role';
    raise exception 'FAIL B1: a non-staff account wrote the location audit trail';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%staff access required%' then
      raise exception 'FAIL B1: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into phase1_security_results values ('B1', 'non-staff cannot write the location audit trail');

  -- B2: staff can log access to a real order.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_staff::text, 'aal', 'aal2', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if not public.log_location_access('order', v_order, 'sec test') then
    execute 'reset role';
    raise exception 'FAIL B2: staff could not record location access';
  end if;
  execute 'reset role';
  select count(*) into v_logged from public.location_access_log where resource_id = v_order;
  if v_logged <> 1 then
    raise exception 'FAIL B2: expected one audit row, found %', v_logged;
  end if;
  insert into phase1_security_results values ('B2', 'staff can record location access for a real order');

  -- B3: staff cannot log access to an order that does not exist.
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', v_staff::text, 'aal', 'aal2', 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    perform public.log_location_access('order', gen_random_uuid(), 'sec test');
    execute 'reset role';
    raise exception 'FAIL B3: staff logged access to a non-existent order';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%not found%' then
      raise exception 'FAIL B3: unexpected error: %', sqlerrm;
    end if;
  end;
  insert into phase1_security_results values ('B3', 'location audit rows require an existing resource');

  -- ------------------------------------------------ C. public order lookup
  -- C1: a legitimate anonymous lookup still works.
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  v_lookup := public.lookup_public_order(v_ref, v_phone);
  execute 'reset role';
  if v_lookup is null then
    raise exception 'FAIL C1: a legitimate order lookup returned no result';
  end if;
  if v_lookup ->> 'public_reference' <> 'PAXI-' || v_ref then
    raise exception 'FAIL C1: unexpected public reference (%)', v_lookup ->> 'public_reference';
  end if;
  insert into phase1_security_results values ('C1', 'legitimate anonymous order lookup still works');

  -- C2: repeated lookups for the same reference are rate limited.
  v_fingerprint := coalesce('u:' || auth.uid()::text, 'c:' || public.rpc_client_fingerprint());
  v_ref_key := md5(left(v_ref, 64));
  for i in 1..25 loop
    begin
      perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
      execute 'set local role anon';
      perform public.lookup_public_order(v_ref, v_phone);
      execute 'reset role';
      v_allowed := v_allowed + 1;
    exception when others then
      execute 'reset role';
      v_blocked := v_blocked + 1;
    end;
  end loop;
  if v_blocked = 0 then
    raise exception 'FAIL C2: the order lookup was never rate limited (% calls allowed)', v_allowed;
  end if;
  if v_allowed > 20 then
    raise exception 'FAIL C2: too many lookups were allowed before throttling (%)', v_allowed;
  end if;
  insert into phase1_security_results values ('C2',
    'order lookup is rate limited (' || v_allowed || ' allowed, ' || v_blocked || ' blocked of 25)');

  -- ------------------------------------------------------------- cleanup
  delete from public.location_access_log where resource_id = v_order or actor_user_id = v_staff;
  delete from public.referral_codes where campaign_id = v_campaign;
  delete from public.merchant_referral_campaigns where campaign_id = v_campaign;
  delete from public.orders where order_id = v_order;
  delete from public.staff_roles where user_id = v_staff;
  delete from public.merchants where merchant_id in (v_merchant, v_other_merchant);
  delete from auth.users where id in (v_customer, v_owner, v_other, v_staff);
  delete from public.rpc_rate_limit_counters
    where bucket_key in (
      'order_lookup:client:' || v_fingerprint,
      'order_lookup:ref:' || v_fingerprint || ':' || v_ref_key
    );
end;
$$;

select 'check' as kind, step as name, detail as value from phase1_security_results
union all
select 'cleanup', 'leftover_fixtures',
  (select count(*)::text from auth.users where email like 'sec-test-%@invalid.test')
  || ' users / ' || (select count(*)::text from public.merchants where store_slug like 'sec-%-store-%')
  || ' merchants / ' || (select count(*)::text from public.orders where public_reference = 'A1B2C3D4E5F6071829')
  || ' orders / ' || (select count(*)::text from public.merchant_referral_campaigns where name = 'Sec Test Campaign')
  || ' campaigns'
order by kind, name;
