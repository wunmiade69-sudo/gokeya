-- Delivery OTP security tests. Run against staging AFTER migration 0036.
-- The whole file is a single DO block: any failed assertion aborts the
-- statement and PostgreSQL rolls back every fixture automatically.
-- On success, fixtures are explicitly removed, leaving no fake marketplace data.

do $$
declare
  v_customer uuid := 'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e'; -- existing staging test account
  v_merchant_user uuid := gen_random_uuid();
  v_other_user uuid := gen_random_uuid();
  v_merchant uuid := gen_random_uuid();
  v_order uuid := gen_random_uuid();
  v_order2 uuid := gen_random_uuid();
  v_ref text := 'PAXI-OTPTEST-1';
  v_ref2 text := 'PAXI-OTPTEST-2';
  v_code text;
  v_state text;
  v_attempts int;
  v_delivered text;
begin
  -- ---------- fixtures ----------
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_merchant_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'otp-merchant-test@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','OTP Merchant Test','phone_number','+2348000000003','username','otp_merchant_test')),
    (v_other_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'otp-other-test@invalid.test', '', now(), now(), now(), '{}'::jsonb,
     jsonb_build_object('full_name','OTP Staff Test','phone_number','+2348000000002','username','otp_staff_test'));

  insert into public.merchants(merchant_id, owner_user_id, display_name, business_name, category,
    verification_status, state, lga, business_phone, store_slug)
  values (v_merchant, v_merchant_user, 'OTP Test Store', 'OTP Test Store', 'other',
    'approved', 'Kwara', 'Ilorin', '+2348000000000', 'otp-test-store');

  insert into public.orders(order_id, public_reference, merchant_id, customer_user_id,
    customer_full_name, customer_phone, fulfilment_method, house_address, state, lga,
    subtotal_kobo, delivery_fee_kobo, total_kobo, status)
  values
    (v_order, v_ref, v_merchant, v_customer, 'OTP Test Customer', '+2348000000001',
     'delivery', '1 Test Street', 'Kwara', 'Ilorin', 100000, 500000, 600000, 'paid'),
    (v_order2, v_ref2, v_merchant, v_customer, 'OTP Test Customer', '+2348000000001',
     'delivery', '2 Test Street', 'Kwara', 'Ilorin', 100000, 500000, 600000, 'paid');

  -- 1. Paid delivery order automatically receives a unique 6-digit code.
  if not exists (select 1 from public.delivery_confirmations where order_id = v_order
      and otp_code ~ '^[0-9]{6}$') then
    raise exception 'FAIL 1: no unique 6-digit code generated on payment';
  end if;
  if (select otp_code from public.delivery_confirmations where order_id = v_order)
     = (select otp_code from public.delivery_confirmations where order_id = v_order2) then
    raise exception 'FAIL 1: codes are not unique per shipment';
  end if;
  raise notice 'PASS 1: unique delivery OTP generated on payment';

  -- 2. Sensitive columns are never directly readable by clients.
  if has_column_privilege('authenticated', 'public.delivery_confirmations', 'otp_code', 'SELECT')
     or has_column_privilege('authenticated', 'public.delivery_confirmations', 'otp_hash', 'SELECT')
     or has_column_privilege('authenticated', 'public.delivery_confirmations', 'otp_salt', 'SELECT') then
    raise exception 'FAIL 2: merchant/customer can read OTP columns directly';
  end if;
  if not has_column_privilege('authenticated', 'public.delivery_confirmations', 'public_reference', 'SELECT') then
    raise exception 'FAIL 2: public parcel reference must be visible to the parties';
  end if;
  raise notice 'PASS 2: private OTP columns are not directly selectable';

  -- 3. Customer cannot reveal the code before the shipment is out for delivery.
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_customer, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.customer_get_delivery_otp(v_order);
    execute 'reset role';
    raise exception 'FAIL 3: early OTP reveal was allowed';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%out for delivery%' then
      raise exception 'FAIL 3: unexpected error: %', sqlerrm;
    end if;
  end;
  raise notice 'PASS 3: customer cannot use OTP before shipment is ready';

  -- 4. Merchant cannot reveal the customer's code (ownership enforced).
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.customer_get_delivery_otp(v_order);
    execute 'reset role';
    raise exception 'FAIL 4: merchant could retrieve customer OTP';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%Delivery confirmation not found%' then
      raise exception 'FAIL 4: unexpected error: %', sqlerrm;
    end if;
  end;
  raise notice 'PASS 4: merchant cannot retrieve the private OTP';

  -- 5. Merchant cannot mark an order delivered by advancing its status.
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.merchant_update_order_status(v_order, 'delivered', null);
    execute 'reset role';
    raise exception 'FAIL 5: merchant bypassed OTP verification';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%invalid transition%' and sqlerrm not like '%invalid status%' then
      raise exception 'FAIL 5: unexpected error: %', sqlerrm;
    end if;
  end;
  raise notice 'PASS 5: merchant cannot bypass delivery verification';

  -- 6. Advance to out-for-delivery, then customer reveals the real code.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  perform public.merchant_update_order_status(v_order, 'accepted', null);
  perform public.merchant_update_order_status(v_order, 'preparing', null);
  perform public.merchant_update_order_status(v_order, 'ready_for_delivery', null);
  perform public.merchant_update_order_status(v_order, 'out_for_delivery', null);
  execute 'reset role';

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_customer, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  select public.customer_get_delivery_otp(v_order) into v_code;
  execute 'reset role';
  if v_code is null or length(v_code) <> 6 then
    raise exception 'FAIL 6: customer did not receive a valid 6-digit code';
  end if;
  select status into v_state from public.delivery_confirmations where order_id = v_order;
  if v_state <> 'revealed' then raise exception 'FAIL 6: reveal state not recorded (%)', v_state; end if;
  raise notice 'PASS 6: customer sees OTP only when out for delivery';

  -- 7. Wrong code fails, increments attempts; correct code delivers the order.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  if public.merchant_confirm_delivery_otp(v_order, '000000') then
    -- There is a 1-in-a-million chance the guessed code is correct; guard it.
    if '000000' = v_code then null; else
      execute 'reset role';
      raise exception 'FAIL 7: incorrect OTP accepted';
    end if;
  end if;
  execute 'reset role';
  select attempts into v_attempts from public.delivery_confirmations where order_id = v_order;
  if v_attempts <> 1 and '000000' <> v_code then
    raise exception 'FAIL 7: failed attempt not counted (%)', v_attempts;
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  if not public.merchant_confirm_delivery_otp(v_order, v_code) then
    execute 'reset role';
    raise exception 'FAIL 7: correct OTP rejected';
  end if;
  execute 'reset role';
  select status into v_delivered from public.orders where order_id = v_order;
  if v_delivered <> 'delivered' then raise exception 'FAIL 7: order not delivered after valid OTP'; end if;
  raise notice 'PASS 7: backend verifies OTP and marks order delivered';

  -- 8. Reusing the code fails.
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.merchant_confirm_delivery_otp(v_order, v_code);
    execute 'reset role';
    raise exception 'FAIL 8: OTP reuse was allowed';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%already delivered%' then
      raise exception 'FAIL 8: unexpected error: %', sqlerrm;
    end if;
  end;
  raise notice 'PASS 8: OTP reuse rejected';

  -- 9. Incorrect OTP fails and repeated attempts become locked (second order).
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  perform public.merchant_update_order_status(v_order2, 'accepted', null);
  perform public.merchant_update_order_status(v_order2, 'preparing', null);
  perform public.merchant_update_order_status(v_order2, 'ready_for_delivery', null);
  perform public.merchant_update_order_status(v_order2, 'out_for_delivery', null);
  execute 'reset role';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  perform public.merchant_confirm_delivery_otp(v_order2, '111111');
  perform public.merchant_confirm_delivery_otp(v_order2, '111111');
  perform public.merchant_confirm_delivery_otp(v_order2, '111111');
  perform public.merchant_confirm_delivery_otp(v_order2, '111111');
  perform public.merchant_confirm_delivery_otp(v_order2, '111111');
  execute 'reset role';
  select status into v_state from public.delivery_confirmations where order_id = v_order2;
  if v_state <> 'locked' then raise exception 'FAIL 9: excessive attempts not blocked (%)', v_state; end if;
  raise notice 'PASS 9: excessive incorrect attempts are blocked';

  -- 10. Expired codes are handled safely and can be regenerated by the merchant.
  update public.delivery_confirmations set expires_at = now() - interval '1 minute', status='active', attempts=0, locked_until=null
    where order_id = v_order2;
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_customer, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.customer_get_delivery_otp(v_order2);
    execute 'reset role';
    raise exception 'FAIL 10: expired OTP was accepted';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%expired%' then raise exception 'FAIL 10: unexpected error: %', sqlerrm; end if;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_merchant_user, 'aal', 'aal1')::text, true);
  execute 'set local role authenticated';
  if not public.merchant_regenerate_delivery_otp(v_order2) then
    execute 'reset role';
    raise exception 'FAIL 10: merchant could not regenerate an expired code';
  end if;
  execute 'reset role';
  select status, attempts into v_state, v_attempts from public.delivery_confirmations where order_id = v_order2;
  if v_state <> 'active' or v_attempts <> 0 then raise exception 'FAIL 10: regeneration did not reset state'; end if;
  raise notice 'PASS 10: expired OTP rejected, merchant can regenerate safely';

  -- 11. Another customer cannot confirm this merchant's shipment.
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_customer, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.merchant_confirm_delivery_otp(v_order2, '123456');
    execute 'reset role';
    raise exception 'FAIL 11: customer could act as merchant';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%Not authorized%' then raise exception 'FAIL 11: unexpected error: %', sqlerrm; end if;
  end;
  raise notice 'PASS 11: customer cannot perform merchant OTP confirmation';

  -- 12. Staff override requires MFA + a reason and is audited.
  -- The handle_new_user trigger already created the profile with active status.
  insert into public.staff_roles(user_id, role) values (v_other_user, 'operations_admin');
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_other_user, 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    perform public.admin_override_delivery(v_order2, 'Customer support verified loss of code');
    execute 'reset role';
    raise exception 'FAIL 12: override allowed without MFA';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%MFA%' then raise exception 'FAIL 12: unexpected error: %', sqlerrm; end if;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_other_user, 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  if not public.admin_override_delivery(v_order2, 'Customer support verified loss of code') then
    execute 'reset role';
    raise exception 'FAIL 12: authorized MFA override failed';
  end if;
  execute 'reset role';
  if not exists (select 1 from public.admin_audit_events
      where actor_user_id = v_other_user and action = 'delivery_override' and entity_id = v_order2::text) then
    raise exception 'FAIL 12: override was not audited';
  end if;
  select status into v_delivered from public.orders where order_id = v_order2;
  if v_delivered <> 'delivered' then raise exception 'FAIL 12: override did not deliver order'; end if;
  raise notice 'PASS 12: staff override requires MFA, reason and audit record';

  -- ---------- cleanup: leave no fake marketplace data ----------
  delete from public.order_status_events where order_id in (v_order, v_order2);
  delete from public.admin_audit_events where entity_id in (v_order::text, v_order2::text);
  delete from public.delivery_confirmations where order_id in (v_order, v_order2);
  delete from public.orders where order_id in (v_order, v_order2);
  delete from public.merchants where merchant_id = v_merchant;
  delete from public.staff_roles where user_id = v_other_user;
  delete from public.user_profiles where user_id = v_other_user;
  delete from auth.users where id in (v_merchant_user, v_other_user);
  raise notice 'ALL DELIVERY OTP TESTS PASSED';
end $$;
