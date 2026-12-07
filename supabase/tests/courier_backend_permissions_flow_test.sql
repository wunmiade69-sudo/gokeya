-- STAGING ONLY. Entire script is one rollback-isolated transaction.
-- Synthetic auth/profile/order fixtures and storage METADATA ONLY; no uploaded
-- KYC evidence, real PII, tokens, OTPs or existing application rows are returned.
-- Execute through primary Supabase MCP only after verifying the project URL.
begin;
set local statement_timeout='45s';
-- Storage API uses this transaction-local guard flag. Metadata-only fixture
-- tests set it explicitly so DELETE RLS itself is exercised; no trigger altered.
set local storage.allow_delete_query='true';
create temp table courier_test_ids(k text primary key,v uuid not null);
insert into courier_test_ids select x,gen_random_uuid() from unnest(array['courier_a','courier_b','merchant_a','merchant_b','customer_a','customer_b','reviewer','ops','store_a','store_b','order_multi','order_other','order_pickup','order_unpaid','sub_a','sub_b'])x;
create temp table courier_test_results(label text primary key,passed boolean not null);
grant select on courier_test_ids to authenticated,anon,service_role;
create function pg_temp.cid(p text) returns uuid language sql stable as $$ select v from pg_temp.courier_test_ids where k=p $$;
grant execute on function pg_temp.cid(text) to authenticated,anon,service_role;
create function pg_temp.courier_check(label text,actor text,aal text,q text,expected_error text default null) returns void
language plpgsql as $$
declare ok boolean; msg text;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',(select v::text from pg_temp.courier_test_ids where k=actor),'role',case when actor='anon' then 'anon' else 'authenticated' end,'aal',aal,'user_metadata',jsonb_build_object('role','super_admin','verification_status','approved'))::text,true);
  begin
    if actor='anon' then execute 'set local role anon';
    elsif actor='service' then execute 'set local role service_role';
    else execute 'set local role authenticated'; end if;
    execute q into ok;
    execute 'reset role';
    if expected_error is not null then raise exception 'FAIL %: expected refusal, query succeeded',label; end if;
    if ok is distinct from true then raise exception 'FAIL %: assertion false or null',label; end if;
  exception when others then
    get stacked diagnostics msg=message_text;
    execute 'reset role';
    if msg like 'FAIL %' then raise; end if;
    if expected_error is null or position(expected_error in msg)=0 then raise exception 'FAIL %: unexpected error %',label,msg; end if;
  end;
  insert into pg_temp.courier_test_results values(label,true);
end; $$;

-- New throwaway identities exist only in this transaction. Their ordinary
-- auth trigger creates existing user_profiles; no auth implementation changes.
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
select v,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',v::text||'@invalid.test','test-not-a-password',now(),now(),now(),'{}',
  jsonb_build_object('full_name','Courier SQL Fixture','phone_number','0000000000','username','courier_fixture_'||replace(v::text,'-',''))
from courier_test_ids where k in ('courier_a','courier_b','merchant_a','merchant_b','customer_a','customer_b','reviewer','ops');
insert into public.staff_roles(user_id,role) values(pg_temp.cid('reviewer'),'kyc_reviewer'),(pg_temp.cid('ops'),'fulfilment_manager');
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,business_address,verification_status,latitude,longitude)
values(pg_temp.cid('store_a'),pg_temp.cid('merchant_a'),'SQL Fixture Store A','SQL Fixture Store A','Fixture pickup only','approved',6.5,3.3),
      (pg_temp.cid('store_b'),pg_temp.cid('merchant_b'),'SQL Fixture Store B','SQL Fixture Store B','Fixture pickup only','approved',null,null);
insert into public.orders(order_id,public_reference,merchant_id,customer_user_id,customer_full_name,customer_phone,fulfilment_method,house_address,state,lga,subtotal_kobo,total_kobo,status)
select v,'COURIER-SQL-'||v::text,pg_temp.cid('store_a'),pg_temp.cid('customer_a'),'SQL Fixture Recipient','0000000000',
  case when k='order_pickup' then 'pickup' else 'delivery' end,'Fixture destination only','Fixture state','Fixture area',100,100,
  case when k='order_unpaid' then 'pending_payment' else 'ready_for_delivery' end
from courier_test_ids where k in ('order_multi','order_other','order_pickup','order_unpaid');
insert into public.order_merchants(order_merchant_id,order_id,merchant_id,status,fulfilment_method)
values(pg_temp.cid('sub_a'),pg_temp.cid('order_multi'),pg_temp.cid('store_a'),'ready_for_delivery','delivery'),
      (pg_temp.cid('sub_b'),pg_temp.cid('order_multi'),pg_temp.cid('store_b'),'preparing','delivery');

select pg_temp.courier_check('01 anonymous workspace refused','anon','aal1',$q$select public.courier_get_workspace() is not null$q$,'permission denied');
select pg_temp.courier_check('02 empty own workspace','courier_b','aal1',$q$select public.courier_get_workspace()=jsonb_build_object('profile',null,'documents','[]'::jsonb,'jobs','[]'::jsonb)$q$);
select pg_temp.courier_check('03 save draft same identity','courier_b','aal1',$q$select public.courier_save_profile('SQL Fixture Courier B','0000000000','motorcycle','Fixture area','Fixture residence only','national_id')->>'verification_status'='draft'$q$);
select pg_temp.courier_check('04 reject invalid vehicle','courier_b','aal1',$q$select public.courier_save_profile('SQL Fixture Courier B','0000000000','aircraft','Fixture area','Fixture residence only','national_id') is not null$q$,'check constraint');
select pg_temp.courier_check('05 direct self approval denied','courier_b','aal1',$q$with x as(update public.courier_profiles set verification_status='approved' where user_id=auth.uid() returning 1)select count(*)>0 from x$q$,'permission denied');
select pg_temp.courier_check('05a forged role cannot change protected auth profile','courier_b','aal2',$q$with x as(update public.user_profiles set account_status='suspended' where user_id=auth.uid() returning 1)select count(*)>0 from x$q$,'Protected profile fields');
select pg_temp.courier_check('06 forged JWT role cannot review','courier_b','aal2',$q$select public.admin_review_courier(auth.uid(),'approved')$q$,'Not authorized');
select pg_temp.courier_check('07 missing documents block submission','courier_b','aal1',$q$select public.courier_submit_kyc()$q$,'required');
select pg_temp.courier_check('08 unapproved cannot go online','courier_b','aal1',$q$select public.courier_set_availability(true)$q$,'Approved active');
select pg_temp.courier_check('08a unapproved courier cannot be assigned','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_b'),pg_temp.cid('sub_a')) is not null$q$,'not available');
select pg_temp.courier_check('09 wrong document owner prefix denied','courier_b','aal1',$q$select public.courier_attach_document('government_id',pg_temp.cid('courier_a')::text||'/'||gen_random_uuid()::text||'.jpg') is not null$q$,'Invalid document path');
select pg_temp.courier_check('10 missing uploaded object denied','courier_b','aal1',$q$select public.courier_attach_document('government_id',auth.uid()::text||'/'||gen_random_uuid()::text||'.jpg') is not null$q$,'Upload metadata');

-- Storage SQL metadata fixtures do not prove Storage HTTP uploads or byte
-- validation. Those are parent integration/browser responsibilities.
insert into storage.objects(bucket_id,name,owner_id,metadata)
select 'courier-kyc',pg_temp.cid('courier_b')::text||'/'||gen_random_uuid()::text||'.'||ext,pg_temp.cid('courier_b')::text,jsonb_build_object('size',100,'mimetype',mime)
from (values('jpg','image/jpeg'),('png','image/png'),('pdf','application/pdf'))x(ext,mime);
select pg_temp.courier_check('11 attach government ID metadata','courier_b','aal1',$q$select public.courier_attach_document('government_id',(select name from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text and name like '%.pdf')) is not null$q$);
select pg_temp.courier_check('12 selfie PDF rejected','courier_b','aal1',$q$select public.courier_attach_document('selfie',(select name from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text and name like '%.pdf')) is not null$q$,'Invalid document size or MIME');
select pg_temp.courier_check('13 attach selfie metadata','courier_b','aal1',$q$select public.courier_attach_document('selfie',(select name from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text and name like '%.png')) is not null$q$);
select pg_temp.courier_check('14 motor vehicle requires licence','courier_b','aal1',$q$select public.courier_submit_kyc()$q$,'required');
select pg_temp.courier_check('15 attach licence metadata','courier_b','aal1',$q$select public.courier_attach_document('drivers_licence',(select name from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text and name like '%.jpg')) is not null$q$);
select pg_temp.courier_check('16 attached objects undeletable','courier_b','aal1',$q$with x as(delete from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text returning id)select count(*)=0 from x$q$);
select pg_temp.courier_check('17 owner cannot overwrite storage','courier_b','aal1',$q$with x as(update storage.objects set metadata='{}' where bucket_id='courier-kyc' and owner_id=auth.uid()::text returning id)select count(*)=0 from x$q$);
select pg_temp.courier_check('18 submit valid complete KYC','courier_b','aal1',$q$select public.courier_submit_kyc()$q$);
select pg_temp.courier_check('19 pending profile edit denied','courier_b','aal1',$q$select public.courier_save_profile('Changed Fixture','0000000000','car','Fixture area','Fixture residence only','passport') is not null$q$,'locked for review');
select pg_temp.courier_check('20 pending attach denied','courier_b','aal1',$q$select public.courier_attach_document('selfie','irrelevant') is not null$q$,'not editable');
select pg_temp.courier_check('21 customer cannot see KYC','customer_b','aal1',$q$select not exists(select 1 from public.courier_kyc_documents) and not exists(select 1 from public.courier_profiles) and not exists(select 1 from storage.objects where bucket_id='courier-kyc')$q$);
select pg_temp.courier_check('22 merchant cannot see KYC','merchant_a','aal1',$q$select not exists(select 1 from public.courier_kyc_documents) and not exists(select 1 from public.courier_profiles) and not exists(select 1 from storage.objects where bucket_id='courier-kyc')$q$);
select pg_temp.courier_check('23 reviewer AAL1 cannot read KYC','reviewer','aal1',$q$select not exists(select 1 from public.courier_profiles where verification_status='pending')$q$);
select pg_temp.courier_check('24 reviewer AAL2 sees pending documents','reviewer','aal2',$q$select exists(select 1 from public.courier_profiles where verification_status='pending') and (select count(*)=3 from public.courier_kyc_documents where courier_user_id=pg_temp.cid('courier_b'))$q$);
select pg_temp.courier_check('25 reviewer AAL1 approval refused','reviewer','aal1',$q$select public.admin_review_courier(pg_temp.cid('courier_b'),'approved')$q$,'Not authorized');
select pg_temp.courier_check('26 review rejection requires reason','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_b'),'rejected')$q$,'reason required');
select pg_temp.courier_check('27 reviewer approves validated documents','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_b'),'approved')$q$);
select pg_temp.courier_check('28 approved profile remains immutable','courier_b','aal1',$q$select public.courier_save_profile('Changed Fixture','0000000000','car','Fixture area','Fixture residence only','passport') is not null$q$,'locked for review');

-- Additional approved courier fixture is privileged SETUP, not a claim that an
-- owner can approve themselves. Courier B above exercises actual KYC approval.
insert into public.courier_profiles(user_id,display_name,phone_number,vehicle_type,service_area,residential_address,identity_type,verification_status)
values(pg_temp.cid('courier_a'),'SQL Fixture Courier A','0000000000','bicycle','Fixture area','Fixture residence only','national_id','approved'),
      (pg_temp.cid('reviewer'),'SQL Fixture Reviewer','0000000000','bicycle','Fixture area','Fixture residence only','national_id','pending');
select pg_temp.courier_check('29 reviewer cannot self approve','reviewer','aal2',$q$select public.admin_review_courier(auth.uid(),'approved')$q$,'Not authorized');
select pg_temp.courier_check('30 online without GPS allowed','courier_a','aal1',$q$select public.courier_set_availability(true)$q$);
select pg_temp.courier_check('31 directory missing location is null','merchant_a','aal1',$q$select public.merchant_find_couriers(pg_temp.cid('store_a'),'SQL Fixture Courier A')->0->'distance_km'='null'::jsonb$q$);
select pg_temp.courier_check('32 nearby excludes missing coordinates','merchant_a','aal1',$q$select public.merchant_find_couriers(pg_temp.cid('store_a'),'SQL Fixture Courier A',true)='[]'::jsonb$q$);
select pg_temp.courier_check('33 store owner guard on directory','merchant_b','aal1',$q$select public.merchant_find_couriers(pg_temp.cid('store_a')) is not null$q$,'Not authorized');
select pg_temp.courier_check('34 invalid coarse location rejected','courier_a','aal1',$q$select public.courier_set_availability(true,'NaN'::float8,3)$q$,'Invalid pickup area');
select pg_temp.courier_check('35 opt-in coarse pickup location','courier_a','aal1',$q$select public.courier_set_availability(true,6.5123456,3.3123456)$q$);
do $$begin if not exists(select 1 from public.courier_profiles where user_id=pg_temp.cid('courier_a') and pickup_area_latitude=6.51 and pickup_area_longitude=3.31) then raise exception 'FAIL coarse storage rounding'; end if; insert into courier_test_results values('36 coarse coordinates stored at two decimals',true); end$$;
select pg_temp.courier_check('37 directory minimal nearby projection','merchant_a','aal1',$q$select jsonb_array_length(public.merchant_find_couriers(pg_temp.cid('store_a'),'SQL Fixture Courier A',true))=1 and (public.merchant_find_couriers(pg_temp.cid('store_a'),'SQL Fixture Courier A')->0)-array['user_id','display_name','vehicle_type','service_area','distance_km','availability_expires_at']='{}'::jsonb$q$);
select pg_temp.courier_check('38 online expiry is enforced','courier_b','aal1',$q$select public.courier_set_availability(true)$q$);
update public.courier_profiles set availability_expires_at=now()-interval '1 minute' where user_id=pg_temp.cid('courier_b');
select pg_temp.courier_check('39 expired courier hidden','merchant_a','aal1',$q$select public.merchant_find_couriers(pg_temp.cid('store_a'),'SQL Fixture Courier B')='[]'::jsonb$q$);
select pg_temp.courier_check('40 expired courier cannot be assigned','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_b'),pg_temp.cid('sub_a')) is not null$q$,'not available');
select pg_temp.courier_check('41 pickup cannot be assigned','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_pickup'),pg_temp.cid('courier_a')) is not null$q$,'not deliverable');
select pg_temp.courier_check('42 unpaid cannot be assigned','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_unpaid'),pg_temp.cid('courier_a')) is not null$q$,'not deliverable');
select pg_temp.courier_check('43 parent merchant cannot take other shipment','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_a'),pg_temp.cid('sub_b')) is not null$q$,'Shipment unavailable');
select pg_temp.courier_check('44 ops cannot infer ambiguous multi merchant','ops','aal2',$q$select public.admin_assign_delivery(pg_temp.cid('order_multi'),pg_temp.cid('courier_a')) is not null$q$,'explicit merchant shipment');
select pg_temp.courier_check('45 forged ops user metadata ignored','customer_b','aal2',$q$select public.admin_assign_delivery(pg_temp.cid('order_other'),pg_temp.cid('courier_a')) is not null$q$,'Not authorized');

-- Capture returned assignment IDs without exposing customer or courier details.
do $$declare a uuid;begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.cid('merchant_a'),'aal','aal1','role','authenticated')::text,true);
  set local role authenticated;
  a:=public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_a'));
  reset role;
  insert into courier_test_ids values('assignment_a',a);
  insert into courier_test_results values('46 owned unique suborder inferred correctly',true);
end$$;
do $$begin if not exists(select 1 from public.delivery_assignments where assignment_id=pg_temp.cid('assignment_a') and order_merchant_id=pg_temp.cid('sub_a') and merchant_id=pg_temp.cid('store_a')) then raise exception 'FAIL assignment wrong merchant';end if;end$$;
select pg_temp.courier_check('47 busy courier hidden from directory','merchant_b','aal1',$q$select public.merchant_find_couriers(pg_temp.cid('store_b'),'SQL Fixture Courier A')='[]'::jsonb$q$);
select pg_temp.courier_check('48 duplicate assignment refused','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_a'),pg_temp.cid('sub_a')) is not null$q$,'already assigned');
select pg_temp.courier_check('49 busy courier cannot take another order','merchant_a','aal1',$q$select public.merchant_assign_courier(pg_temp.cid('order_other'),pg_temp.cid('courier_a')) is not null$q$,'already assigned');
select pg_temp.courier_check('50 direct assignment writes denied','ops','aal2',$q$with x as(update public.delivery_assignments set status='completed' returning assignment_id)select count(*)>0 from x$q$,'permission denied');
select pg_temp.courier_check('51 stranger tracking denied','customer_b','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi')) is not null$q$,'Not authorized');
select pg_temp.courier_check('52 public reference not authentication','anon','aal1',$q$select public.get_delivery_tracking(null,'COURIER-SQL-'||pg_temp.cid('order_multi')::text) is not null$q$,'permission denied');
select pg_temp.courier_check('53 assigned workspace excludes delivery contact','courier_a','aal1',$q$select public.courier_get_workspace()->'jobs'->0->'customer_phone'='null'::jsonb and public.courier_get_workspace()->'jobs'->0->'delivery_address'='null'::jsonb$q$);
select pg_temp.courier_check('54 skip accepted refused','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_a'),'package_collected')$q$,'Invalid milestone');
select pg_temp.courier_check('55 other courier cannot accept','courier_b','aal1',$q$select public.delivery_accept(pg_temp.cid('assignment_a'))$q$,'Not authorized');
select pg_temp.courier_check('56 accept compatibility guarded','courier_a','aal1',$q$select public.delivery_accept(pg_temp.cid('assignment_a'))$q$);
select pg_temp.courier_check('57 accepted workspace has necessary contact only','courier_a','aal1',$q$select public.courier_get_workspace()->'jobs'->0->>'customer_phone'='0000000000' and public.courier_get_workspace()::text not like '%otp%'$q$);
select pg_temp.courier_check('58 ping without consent refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$,'sharing is inactive');
select pg_temp.courier_check('59 explicit sharing consent','courier_a','aal1',$q$select public.courier_set_tracking(pg_temp.cid('assignment_a'),true)$q$);
select pg_temp.courier_check('60 cross assignment ping refused','courier_b','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$,'Not authorized');
select pg_temp.courier_check('61 stale ping refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp()-interval '3 minutes')$q$,'Invalid location');
select pg_temp.courier_check('62 future ping refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp()+interval '31 seconds')$q$,'Invalid location');
select pg_temp.courier_check('63 out of range ping refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),91,3.3,10,clock_timestamp())$q$,'Invalid location');
select pg_temp.courier_check('64 NaN ping refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),'NaN'::float8,3.3,10,clock_timestamp())$q$,'Invalid location');
select pg_temp.courier_check('65 infinite accuracy refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,'Infinity'::float8,clock_timestamp())$q$,'Invalid location');
select pg_temp.courier_check('66 poor accuracy refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,5001,clock_timestamp())$q$,'Invalid location');
select pg_temp.courier_check('67 direct location insert denied','courier_a','aal1',$q$with x as(insert into public.delivery_location_pings(assignment_id,agent_user_id,latitude,longitude)values(pg_temp.cid('assignment_a'),auth.uid(),6.5,3.3)returning ping_id)select count(*)>0 from x$q$,'permission denied');
select pg_temp.courier_check('68 genuine valid accepted ping recorded','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$);
select pg_temp.courier_check('69 five second rate limit','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$,'rate limit');
select pg_temp.courier_check('70 customer cannot see travel to pickup','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='awaiting_collection' and not exists(select 1 from public.delivery_location_pings)$q$);
select pg_temp.courier_check('71 ops AAL2 can see precollection consent','ops','aal2',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='live' and exists(select 1 from public.delivery_location_pings where assignment_id=pg_temp.cid('assignment_a'))$q$);
select pg_temp.courier_check('72 ops AAL1 cannot see tracking','ops','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi')) is not null$q$,'Not authorized');
select pg_temp.courier_check('73 no courier delivered milestone','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_a'),'delivered')$q$,'Invalid milestone');
select pg_temp.courier_check('74 no unverified delivery_end','courier_a','aal1',$q$select public.delivery_end(pg_temp.cid('assignment_a'))$q$,'Merchant verified');
select pg_temp.courier_check('75 collect ready shipment compatibility','courier_a','aal1',$q$select public.delivery_start(pg_temp.cid('assignment_a'))$q$);
do $$begin if (select status from public.order_merchants where order_merchant_id=pg_temp.cid('sub_b'))<>'preparing' or (select status from public.orders where order_id=pg_temp.cid('order_multi'))<>'ready_for_delivery' then raise exception 'FAIL collection changed other merchant or parent'; end if;insert into courier_test_results values('76 collection preserves other shipment and parent boundary',true);end$$;
select pg_temp.courier_check('76a precollection history stays private after collection','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='stale' and not exists(select 1 from public.delivery_location_pings)$q$);
update public.delivery_assignments set last_location_received_at=clock_timestamp()-interval '6 seconds' where assignment_id=pg_temp.cid('assignment_a');
select pg_temp.courier_check('76b fresh postcollection sample','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$);
select pg_temp.courier_check('77 customer live location after collection','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='live' and exists(select 1 from public.delivery_location_pings where assignment_id=pg_temp.cid('assignment_a'))$q$);
select pg_temp.courier_check('78 other merchant cannot see shipment A','merchant_b','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))='[]'::jsonb and not exists(select 1 from public.delivery_location_pings)$q$);
select pg_temp.courier_check('79 must go on way before arriving','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_a'),'arriving')$q$,'Invalid milestone');
select pg_temp.courier_check('80 milestone on the way','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_a'),'on_the_way')$q$);
select pg_temp.courier_check('81 milestone arriving','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_a'),'arriving')$q$);

-- Staleness fixture ages the actual SQL sample, without waiting or simulating UI.
update public.delivery_location_pings set captured_at=now()-interval '3 minutes',received_at=now()-interval '3 minutes' where assignment_id=pg_temp.cid('assignment_a');
update public.delivery_assignments set location_consent_at=now()-interval '10 minutes',last_location_received_at=now()-interval '3 minutes' where assignment_id=pg_temp.cid('assignment_a');
select pg_temp.courier_check('82 stale hides RPC and direct samples','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='stale' and public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->'location'='null'::jsonb and public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->'trail'='[]'::jsonb and not exists(select 1 from public.delivery_location_pings)$q$);
select pg_temp.courier_check('83 fresh sample restores live','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.51,3.31,11,clock_timestamp())$q$);
select pg_temp.courier_check('84 revoke consent','courier_a','aal1',$q$select public.courier_set_tracking(pg_temp.cid('assignment_a'),false)$q$);
select pg_temp.courier_check('85 revoke immediately hides all precise location','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='not_shared' and public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->'location'='null'::jsonb and not exists(select 1 from public.delivery_location_pings)$q$);
select pg_temp.courier_check('86 no record after revocation','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$,'sharing is inactive');
select pg_temp.courier_check('87 sharing can be freshly consented','courier_a','aal1',$q$select public.courier_set_tracking(pg_temp.cid('assignment_a'),true)$q$);
select pg_temp.courier_check('88 reconsent does not revive old sample','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'location_state'='stale' and not exists(select 1 from public.delivery_location_pings)$q$);
select pg_temp.courier_check('89 second courier online refresh','courier_b','aal1',$q$select public.courier_set_availability(true)$q$);
do $$declare a uuid;begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.cid('merchant_b'),'aal','aal1','role','authenticated')::text,true);
  set local role authenticated;
  a:=public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_b'),pg_temp.cid('sub_b'));
  reset role;
  insert into courier_test_ids values('assignment_b',a);
  insert into courier_test_results values('90 merchant B assigns own shipment independently',true);
end$$;
select pg_temp.courier_check('91 owner sees both shipments','customer_a','aal1',$q$select jsonb_array_length(public.get_delivery_tracking(pg_temp.cid('order_multi')))=2$q$);
select pg_temp.courier_check('92 merchant sees only relevant shipment','merchant_a','aal1',$q$select jsonb_array_length(public.get_delivery_tracking(pg_temp.cid('order_multi')))=1 and public.get_delivery_tracking(pg_temp.cid('order_multi'))->0->>'assignment_id'=pg_temp.cid('assignment_a')::text$q$);
select pg_temp.courier_check('93 second courier accepts','courier_b','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_b'),'accepted')$q$);
select pg_temp.courier_check('94 collection blocked until ready','courier_b','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_b'),'package_collected')$q$,'not ready');
update public.order_merchants set status='cancelled' where order_merchant_id=pg_temp.cid('sub_a');
do $$begin if not exists(select 1 from public.delivery_assignments where assignment_id=pg_temp.cid('assignment_a') and status='cancelled' and location_revoked_at is not null and ended_at is not null) or not exists(select 1 from public.delivery_assignments where assignment_id=pg_temp.cid('assignment_b') and status='accepted') then raise exception 'FAIL terminal suborder isolation';end if;insert into courier_test_results values('95 terminal suborder cancels only its own assignment',true);end$$;
select pg_temp.courier_check('96 terminal cannot record','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_a'),6.5,3.3,10,clock_timestamp())$q$,'sharing is inactive');
select pg_temp.courier_check('97 terminal workspace strips contact','courier_a','aal1',$q$select public.courier_get_workspace()->'jobs'->0->'customer_phone'='null'::jsonb and public.courier_get_workspace()->'jobs'->0->'delivery_address'='null'::jsonb and public.courier_get_workspace()->'jobs'->0->'pickup_address'='null'::jsonb$q$);
select pg_temp.courier_check('98 terminal sharing off still allowed','courier_a','aal1',$q$select public.courier_set_tracking(pg_temp.cid('assignment_a'),false)$q$);
select pg_temp.courier_check('99 reviewer suspends approved courier','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_b'),'suspended','Synthetic SQL test suspension')$q$);
select pg_temp.courier_check('100 suspended courier cannot progress','courier_b','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_b'),'package_collected')$q$,'inactive');
select pg_temp.courier_check('101 suspended can always go offline','courier_b','aal1',$q$select public.courier_set_availability(false)$q$);
update public.orders set status='delivery_failed' where order_id=pg_temp.cid('order_multi');
do $$begin if exists(select 1 from public.delivery_assignments where order_id=pg_temp.cid('order_multi') and status in ('assigned','accepted','in_progress')) then raise exception 'FAIL parent terminal did not close assignments';end if;insert into courier_test_results values('102 parent terminal closes remaining assignments',true);end$$;

-- Fresh legacy/single-merchant fixture verifies the authoritative existing OTP
-- RPC end-to-end. Generated synthetic code is held only in a DO variable;
-- neither its value nor its stored hash is ever returned or put in evidence.
do $$declare a uuid;begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.cid('merchant_a'),'aal','aal1','role','authenticated')::text,true);
  set local role authenticated;
  a:=public.merchant_assign_courier(pg_temp.cid('order_other'),pg_temp.cid('courier_a'));
  reset role;
  insert into courier_test_ids values('assignment_other',a);
  insert into courier_test_results values('107 single merchant assignment after prior cancellation',true);
end$$;
select pg_temp.courier_check('108 single shipment accepted','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_other'),'accepted')$q$);
select pg_temp.courier_check('109 single shipment collected','courier_a','aal1',$q$select public.courier_update_milestone(pg_temp.cid('assignment_other'),'package_collected')$q$);
do $$begin if (select status from public.orders where order_id=pg_temp.cid('order_other'))<>'out_for_delivery' then raise exception 'FAIL legacy parent shipping reflection';end if;insert into courier_test_results values('110 single shipment reflects parent shipping status',true);end$$;
select pg_temp.courier_check('111 single shipment shares explicitly','courier_a','aal1',$q$select public.courier_set_tracking(pg_temp.cid('assignment_other'),true)$q$);
update public.delivery_assignments set location_consent_at=now()-interval '20 minutes',collected_at=now()-interval '15 minutes',last_location_received_at=now()-interval '6 seconds' where assignment_id=pg_temp.cid('assignment_other');
insert into public.delivery_location_pings(assignment_id,agent_user_id,latitude,longitude,accuracy,captured_at,received_at)
select pg_temp.cid('assignment_other'),pg_temp.cid('courier_a'),6.5,3.3,10,clock_timestamp()-i*interval '5 seconds',clock_timestamp()-i*interval '5 seconds' from generate_series(1,35)i;
select pg_temp.courier_check('112 trail bounded to thirty actual samples','customer_a','aal1',$q$select jsonb_array_length(public.get_delivery_tracking(pg_temp.cid('order_other'))->0->'trail')=30$q$);
select pg_temp.courier_check('113 trail ordered ascending','customer_a','aal1',$q$select not exists(select 1 from(select (x->>'captured_at')::timestamptz t,lag((x->>'captured_at')::timestamptz)over(order by n) prior from jsonb_array_elements(public.get_delivery_tracking(pg_temp.cid('order_other'))->0->'trail')with ordinality e(x,n))s where t<=prior)$q$);
select pg_temp.courier_check('114 no fabricated ETA or sensitive tracking keys','customer_a','aal1',$q$select (public.get_delivery_tracking(pg_temp.cid('order_other'))->0)-array['assignment_id','order_id','public_reference','merchant_name','courier_name','courier_milestone','status','assigned_at','accepted_at','collected_at','on_the_way_at','arriving_at','ended_at','location_state','trail','location']='{}'::jsonb$q$);
select pg_temp.courier_check('115 replayed sample refused','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_other'),6.5,3.3,10,clock_timestamp()-interval '10 seconds')$q$,'must advance');
-- Valid syntax isolates authorization from the stronger six-digit validation.
select pg_temp.courier_check('116 courier cannot confirm merchant OTP','courier_a','aal1',$q$select public.merchant_confirm_delivery_otp(pg_temp.cid('order_other'),'000000')$q$,'Not authorized');
select pg_temp.courier_check('117 repeated self review remains forbidden','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('reviewer'),'approved')$q$,'Not authorized');
select set_config('request.jwt.claims','{"role":"service_role"}',true);
update public.user_profiles set account_status='suspended' where user_id=pg_temp.cid('courier_a');
select pg_temp.courier_check('117a inactive auth account hides approved courier GPS','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_other'))->0->>'location_state'='inactive' and not exists(select 1 from public.delivery_location_pings where assignment_id=pg_temp.cid('assignment_other'))$q$);
select pg_temp.courier_check('117b inactive account cannot get workspace','courier_a','aal1',$q$select public.courier_get_workspace() is not null$q$,'Active sign in');
select pg_temp.courier_check('117c inactive account cannot record GPS','courier_a','aal1',$q$select public.courier_record_location(pg_temp.cid('assignment_other'),6.5,3.3,10,clock_timestamp())$q$,'sharing is inactive');
select set_config('request.jwt.claims','{"role":"service_role"}',true);
update public.user_profiles set account_status='active' where user_id=pg_temp.cid('courier_a');
select pg_temp.courier_check('118 account approved but suspend review allowed','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_a'),'suspended','SQL fixture only')$q$);
select pg_temp.courier_check('119 suspended courier precise location hidden','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_other'))->0->>'location_state'='inactive' and not exists(select 1 from public.delivery_location_pings where assignment_id=pg_temp.cid('assignment_other'))$q$);
select pg_temp.courier_check('120 suspended courier profile locked','courier_a','aal1',$q$select public.courier_save_profile('Changed Fixture','0000000000','car','Fixture area','Fixture residence only','passport') is not null$q$,'locked for review');
do $$declare code text:=lpad(floor(random()*1000000)::integer::text,6,'0');salt text:=gen_random_uuid()::text; ok boolean;begin
  insert into public.delivery_confirmations(order_id,public_reference,otp_code,otp_hash,otp_salt,status,expires_at)
    values(pg_temp.cid('order_other'),'COURIER-SQL-'||pg_temp.cid('order_other')::text,code,encode(extensions.digest(salt||':'||code||':'||pg_temp.cid('order_other')::text,'sha256'),'hex'),salt,'active',now()+interval '30 minutes');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.cid('merchant_a'),'aal','aal1','role','authenticated')::text,true);
  set local role authenticated;
  ok:=public.merchant_confirm_delivery_otp(pg_temp.cid('order_other'),code);
  reset role;
  if ok is distinct from true then raise exception 'FAIL synthetic verified delivery';end if;
  if not exists(select 1 from public.delivery_assignments where assignment_id=pg_temp.cid('assignment_other') and status='completed' and courier_milestone='delivered' and location_revoked_at is not null and ended_at is not null) then raise exception 'FAIL verified completion lifecycle';end if;
  insert into courier_test_results values('121 existing merchant OTP verification completes assignment',true);
end$$;
select pg_temp.courier_check('122 verified completion terminal tracking hidden','customer_a','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_other'))->0->>'location_state'='inactive' and public.get_delivery_tracking(pg_temp.cid('order_other'))->0->'trail'='[]'::jsonb$q$);
select pg_temp.courier_check('123 compatibility delivery_end only after verification','courier_a','aal1',$q$select public.delivery_end(pg_temp.cid('assignment_other'))$q$);

-- Forged delivered suborder without merchant confirmation must not complete.
update public.courier_profiles set verification_status='approved',is_available=true,availability_expires_at=now()+interval '30 minutes' where user_id=pg_temp.cid('courier_b');
update public.orders set status='ready_for_delivery' where order_id=pg_temp.cid('order_multi');
update public.order_merchants set status='ready_for_delivery' where order_merchant_id=pg_temp.cid('sub_b');
do $$declare a uuid;begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.cid('merchant_b'),'aal','aal1','role','authenticated')::text,true);
  set local role authenticated;
  a:=public.merchant_assign_courier(pg_temp.cid('order_multi'),pg_temp.cid('courier_b'),pg_temp.cid('sub_b'));
  reset role;
  insert into courier_test_ids values('assignment_unverified',a);
end$$;
update public.order_merchants set status='delivered' where order_merchant_id=pg_temp.cid('sub_b');
do $$begin if not exists(select 1 from public.delivery_assignments where assignment_id=pg_temp.cid('assignment_unverified') and status='cancelled' and courier_milestone='cancelled')then raise exception 'FAIL unverified delivered completed assignment';end if;insert into courier_test_results values('124 unverified delivered never completes a courier assignment',true);end$$;

-- Retention operates only if there are no nonfixture expired rows. This guard
-- prevents the test from even temporarily mutating any existing location row.
do $$begin if exists(select 1 from public.delivery_location_pings p where p.received_at<now()-interval '24 hours' and not exists(select 1 from courier_test_ids i where i.v=p.assignment_id and i.k like 'assignment%'))then raise exception 'FAIL retention fixture isolation: existing expired rows present';end if;end$$;
insert into public.delivery_location_pings(assignment_id,agent_user_id,latitude,longitude,accuracy,captured_at,received_at)
values(pg_temp.cid('assignment_other'),pg_temp.cid('courier_a'),6.5,3.3,10,now()-interval '25 hours',now()-interval '25 hours');
select pg_temp.courier_check('125 service retention removes only expired synthetic sample','service','aal2',$q$select public.courier_cleanup_locations()=1$q$);

-- Exercise actual Storage INSERT RLS, not only metadata attachment validation.
update public.courier_profiles set verification_status='draft' where user_id=pg_temp.cid('courier_b');
select pg_temp.courier_check('126 storage upload own UUID path permitted in draft','courier_b','aal1',$q$with x as(insert into storage.objects(bucket_id,name,owner_id,metadata)values('courier-kyc',auth.uid()::text||'/'||gen_random_uuid()::text||'.jpg',auth.uid()::text,'{"size":100,"mimetype":"image/jpeg"}')returning id)select count(*)=1 from x$q$);
select pg_temp.courier_check('127 storage cross-owner upload denied','courier_b','aal1',$q$with x as(insert into storage.objects(bucket_id,name,owner_id,metadata)values('courier-kyc',pg_temp.cid('courier_a')::text||'/'||gen_random_uuid()::text||'.jpg',auth.uid()::text,'{"size":100,"mimetype":"image/jpeg"}')returning id)select count(*)=1 from x$q$,'row-level security');
update public.courier_profiles set verification_status='pending' where user_id=pg_temp.cid('courier_b');
select pg_temp.courier_check('128 pending profile upload denied','courier_b','aal1',$q$with x as(insert into storage.objects(bucket_id,name,owner_id,metadata)values('courier-kyc',auth.uid()::text||'/'||gen_random_uuid()::text||'.jpg',auth.uid()::text,'{"size":100,"mimetype":"image/jpeg"}')returning id)select count(*)=1 from x$q$,'row-level security');
select pg_temp.courier_check('128a pending cannot delete even unattached objects','courier_b','aal1',$q$with x as(delete from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text and not exists(select 1 from public.courier_kyc_documents where file_path=name)returning id)select count(*)=0 from x$q$);
update public.courier_profiles set verification_status='pending' where user_id=pg_temp.cid('courier_a');
select pg_temp.courier_check('129 approval revalidates missing documents','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_a'),'approved')$q$,'Valid documents');
update public.orders set customer_user_id=null where order_id=pg_temp.cid('order_other');
select pg_temp.courier_check('130 guest order null owner does not bypass authorization','customer_b','aal1',$q$select public.get_delivery_tracking(pg_temp.cid('order_other')) is not null$q$,'Not authorized');
select pg_temp.courier_check('131 direct KYC metadata insert denied','courier_b','aal1',$q$with x as(insert into public.courier_kyc_documents(courier_user_id,document_type,file_path,storage_object_id,mime_type,size_bytes)values(auth.uid(),'selfie','forged',gen_random_uuid(),'image/jpeg',100)returning document_id)select count(*)>0 from x$q$,'permission denied');
select pg_temp.courier_check('132 reviewer sees private objects only at AAL2','reviewer','aal2',$q$select count(*)>=3 from storage.objects where bucket_id='courier-kyc' and owner_id=pg_temp.cid('courier_b')::text$q$);
select pg_temp.courier_check('133 reviewer at AAL1 cannot read private objects','reviewer','aal1',$q$select not exists(select 1 from storage.objects where bucket_id='courier-kyc' and owner_id=pg_temp.cid('courier_b')::text)$q$);
select pg_temp.courier_check('134 reviewer requests further information','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_b'),'needs_information','Synthetic missing detail only')$q$);
select pg_temp.courier_check('135 needs information permits owner edit','courier_b','aal1',$q$select public.courier_save_profile('SQL Fixture Courier B','0000000000','bicycle','Fixture area','Fixture residence only','national_id')->>'verification_status'='needs_information'$q$);
update storage.objects set metadata='{"size":6000000,"mimetype":"image/jpeg"}' where bucket_id='courier-kyc' and owner_id=pg_temp.cid('courier_b')::text and not exists(select 1 from public.courier_kyc_documents d where d.file_path=name);
select pg_temp.courier_check('136 oversized upload metadata cannot attach','courier_b','aal1',$q$select public.courier_attach_document('selfie',(select name from storage.objects s where bucket_id='courier-kyc' and owner_id=auth.uid()::text and not exists(select 1 from public.courier_kyc_documents d where d.file_path=s.name))) is not null$q$,'Invalid document size or MIME');
update storage.objects set metadata='{"size":100,"mimetype":"application/pdf"}' where bucket_id='courier-kyc' and owner_id=pg_temp.cid('courier_b')::text and not exists(select 1 from public.courier_kyc_documents d where d.file_path=name);
select pg_temp.courier_check('137 extension MIME mismatch cannot attach','courier_b','aal1',$q$select public.courier_attach_document('government_id',(select name from storage.objects s where bucket_id='courier-kyc' and owner_id=auth.uid()::text and not exists(select 1 from public.courier_kyc_documents d where d.file_path=s.name))) is not null$q$,'Invalid document size or MIME');
select pg_temp.courier_check('138 editable owner can delete unattached upload','courier_b','aal1',$q$with x as(delete from storage.objects where bucket_id='courier-kyc' and owner_id=auth.uid()::text and not exists(select 1 from public.courier_kyc_documents where file_path=name)returning id)select count(*)=1 from x$q$);
select pg_temp.courier_check('139 valid prior documents can resubmit','courier_b','aal1',$q$select public.courier_submit_kyc()$q$);
select pg_temp.courier_check('140 reviewer rejects with reason','reviewer','aal2',$q$select public.admin_review_courier(pg_temp.cid('courier_b'),'rejected','Synthetic test rejection only')$q$);
select pg_temp.courier_check('141 rejected owner can edit and retry','courier_b','aal1',$q$select public.courier_save_profile('SQL Fixture Courier B','0000000000','bicycle','Fixture area','Fixture residence only','national_id')->>'verification_status'='rejected'$q$);
do $$begin if exists(select 1 from public.admin_audit_events where action='courier_review' and entity_id in(pg_temp.cid('courier_b')::text,pg_temp.cid('courier_a')::text) and metadata-array['previous_status','status']<>'{}'::jsonb)then raise exception 'FAIL courier review audit contains unexpected PII fields';end if;insert into courier_test_results values('142 courier review audit omits reason and PII fields',true);end$$;

select pg_temp.courier_check('103 cleanup not authenticated','courier_a','aal1',$q$select public.courier_cleanup_locations()>=0$q$,'permission denied');
select pg_temp.courier_check('104 cleanup not anonymous','anon','aal1',$q$select public.courier_cleanup_locations()>=0$q$,'permission denied');
do $$begin
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'courier_%' or p.proname in ('merchant_find_couriers','merchant_assign_courier','get_delivery_tracking','admin_review_courier','delivery_accept','delivery_start','delivery_end','admin_assign_delivery')) and has_function_privilege('anon',p.oid,'EXECUTE')) then raise exception 'FAIL anonymous function privilege';end if;
  insert into courier_test_results values('105 complete courier anonymous execution allowlist checked',true);
  if not exists(select 1 from pg_indexes where indexname='courier_one_active_agent' and indexdef like '%UNIQUE%') or not exists(select 1 from pg_indexes where indexname='courier_one_active_suborder' and indexdef like '%UNIQUE%') then raise exception 'FAIL active uniqueness constraints missing';end if;
  insert into courier_test_results values('106 active uniqueness indexes verified',true);
end$$;
select count(*) as passed_count,jsonb_agg(label order by label) as passed_checks,
 'rollback-only SQL fixtures; Storage HTTP/bytes, concurrent sessions and browser behavior not asserted' as limitations
from courier_test_results where passed;
rollback;
