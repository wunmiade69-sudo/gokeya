-- STAGING ONLY. Rollback-isolated integration of the EXISTING merchant RPCs,
-- single-store suborders, courier collection, OTP and settlement waiting period.
-- Privileged synthetic setup is not checkout/provider-payment/real KYC evidence.
-- No OTP value or hash, credential or PII is returned. Reverify primary MCP URL.
begin;
set local statement_timeout='45s';
create temp table handoff_ids(k text primary key,v uuid not null);
insert into handoff_ids select k,gen_random_uuid() from unnest(array[
 'merchant','other','customer','courier','ops','store','other_store',
 'order','sub','cancel','cancel_sub','override','override_sub','legacy',
 'multi','multi_a','multi_b','mismatch','mismatch_sub','lock_order','lock_sub'])k;
create temp table handoff_results(label text primary key,passed boolean not null,detail text);
grant select on handoff_ids to authenticated,anon;
create function pg_temp.hid(k text) returns uuid language sql stable as $$select v from pg_temp.handoff_ids where handoff_ids.k=$1$$;
grant execute on function pg_temp.hid(text) to authenticated,anon;
create function pg_temp.hcheck(label text,actor text,q text,expected_error text default null,aal text default 'aal1') returns void
language plpgsql as $$
declare ok boolean; msg text;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.hid(actor),'role',case when actor='anon' then 'anon' else 'authenticated' end,'aal',aal,'user_metadata',jsonb_build_object('role','admin'))::text,true);
 begin
  if actor='anon' then set local role anon; else set local role authenticated; end if;
  execute q into ok;
  reset role;
  insert into pg_temp.handoff_results values(label,expected_error is null and ok is true,
   case when expected_error is not null then 'Expected refusal did not occur' when ok is distinct from true then 'Assertion false or null' end);
 exception when others then
  get stacked diagnostics msg=message_text;
  reset role;
  insert into pg_temp.handoff_results values(label,expected_error is not null and position(expected_error in msg)>0,
   case when expected_error is null or position(expected_error in msg)=0 then regexp_replace(left(msg,300),'[0-9]{6}','[code redacted]','g') end);
 end;
end$$;
create function pg_temp.hassert(label text,ok boolean) returns void language sql as $$
 insert into pg_temp.handoff_results values(label,ok is true,case when ok is distinct from true then 'Assertion false or null' end)
$$;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
select v,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',v::text||'@invalid.test','not-a-password',now(),now(),now(),'{}',
 jsonb_build_object('full_name','Synthetic Handoff Test','phone_number','0000000000','username','handoff_'||replace(v::text,'-',''))
from handoff_ids where k in ('merchant','other','customer','courier','ops');
insert into public.staff_roles(user_id,role) values(pg_temp.hid('ops'),'operations_admin');
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,business_address,verification_status)
values(pg_temp.hid('store'),pg_temp.hid('merchant'),'Handoff Store','Handoff Store','Synthetic pickup','approved'),
 (pg_temp.hid('other_store'),pg_temp.hid('other'),'Other Handoff Store','Other Handoff Store','Synthetic pickup','approved');
insert into public.orders(order_id,public_reference,merchant_id,customer_user_id,customer_full_name,customer_phone,fulfilment_method,house_address,state,lga,subtotal_kobo,total_kobo,status)
select v,'PAXI-HANDOFF-'||v::text,pg_temp.hid('store'),pg_temp.hid('customer'),'Synthetic recipient','0000000000','delivery','Synthetic destination','Synthetic state','Synthetic area',1000000,1000000,'paid'
from handoff_ids where k in ('order','cancel','override','legacy','multi','mismatch','lock_order');
insert into public.order_merchants(order_merchant_id,order_id,merchant_id,status,fulfilment_method,subtotal_kobo,total_kobo,commission_kobo,merchant_net_kobo)
select pg_temp.hid(s),pg_temp.hid(o),pg_temp.hid(m),'paid','delivery',1000000,1000000,50000,950000
from(values('sub','order','store'),('cancel_sub','cancel','store'),('override_sub','override','store'),
 ('multi_a','multi','store'),('multi_b','multi','other_store'),('mismatch_sub','mismatch','other_store'),('lock_sub','lock_order','store'))x(s,o,m);
insert into public.merchant_payables(merchant_id,order_merchant_id,gross_sales_kobo,commission_kobo,net_kobo)
values(pg_temp.hid('store'),pg_temp.hid('sub'),1000000,50000,950000),
 (pg_temp.hid('store'),pg_temp.hid('override_sub'),1000000,50000,950000);
insert into public.courier_profiles(user_id,display_name,phone_number,vehicle_type,service_area,residential_address,identity_type,verification_status,is_available,availability_expires_at)
values(pg_temp.hid('courier'),'Synthetic handoff courier','0000000000','bicycle','Synthetic area','Synthetic residence','national_id','approved',true,now()+interval '30 minutes');

select pg_temp.hcheck('01 anonymous status change refused','anon',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'accepted')$q$,'permission denied');
select pg_temp.hcheck('02 stranger cannot update merchant order','other',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'accepted')$q$,'not authorized');
select pg_temp.hcheck('03 NULL status refused','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('order'),null)$q$,'invalid status');
select pg_temp.hcheck('04 courier assigned through existing merchant RPC','merchant',$q$select public.merchant_assign_courier(pg_temp.hid('order'),pg_temp.hid('courier')) is not null$q$);
insert into handoff_ids select 'assignment',assignment_id from public.delivery_assignments where order_id=pg_temp.hid('order');
select pg_temp.hcheck('05 courier accepts','courier',$q$select public.courier_update_milestone(pg_temp.hid('assignment'),'accepted')$q$);
select pg_temp.hcheck('06 cannot collect before ready','courier',$q$select public.courier_update_milestone(pg_temp.hid('assignment'),'package_collected')$q$,'not ready');
select pg_temp.hcheck('07 merchant accepts through existing RPC','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'accepted')$q$);
select pg_temp.hassert('08 acceptance propagates to single store',(select status='accepted' from public.order_merchants where order_merchant_id=pg_temp.hid('sub')));
select pg_temp.hcheck('09 merchant starts preparing','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'preparing')$q$);
select pg_temp.hassert('10 preparing propagates to single store',(select status='preparing' from public.order_merchants where order_merchant_id=pg_temp.hid('sub')));
select pg_temp.hcheck('11 merchant marks package ready','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'ready_for_delivery')$q$);
select pg_temp.hassert('12 readiness propagates to single store',(select status='ready_for_delivery' from public.order_merchants where order_merchant_id=pg_temp.hid('sub')));
select pg_temp.hcheck('13 actual merchant-ready package can be collected','courier',$q$select public.courier_update_milestone(pg_temp.hid('assignment'),'package_collected')$q$);
select pg_temp.hassert('14 collection moves both order levels out for delivery',(select status='out_for_delivery' from public.orders where order_id=pg_temp.hid('order')) and (select status='out_for_delivery' from public.order_merchants where order_merchant_id=pg_temp.hid('sub')));
-- Independently test OTP propagation even when collection fails on old code.
do $$begin
 if (select status from public.orders where order_id=pg_temp.hid('order'))='ready_for_delivery' then
  perform pg_temp.hcheck('15 fallback dispatch RPC','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'out_for_delivery')$q$);
 else perform pg_temp.hassert('15 collection already dispatched without fallback',true); end if;
end$$;
select pg_temp.hcheck('16 direct unverified delivered transition refused','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('order'),'delivered')$q$,'invalid transition');
select pg_temp.hcheck('17 customer-only OTP remains private to owner','other',$q$select public.customer_get_delivery_otp(pg_temp.hid('order')) is not null$q$,'Delivery confirmation not found');
select pg_temp.hcheck('18 courier cannot invoke merchant confirmation','courier',$q$select public.merchant_confirm_delivery_otp(pg_temp.hid('order'),'000000')$q$,'Not authorized');
do $$declare code text;begin
 select otp_code into code from public.delivery_confirmations where order_id=pg_temp.hid('order');
 perform pg_temp.hcheck('19 wrong code returns false','merchant',format('select not public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('order'),lpad(((code::int+1)%1000000)::text,6,'0')));
 perform pg_temp.hassert('20 wrong code recorded without delivery',(select attempts=1 and status='active' from public.delivery_confirmations where order_id=pg_temp.hid('order')) and (select status='out_for_delivery' from public.orders where order_id=pg_temp.hid('order')));
 perform pg_temp.hcheck('21 real stored code confirms','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('order'),code));
 perform pg_temp.hcheck('22 replay code refused','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('order'),code),'already delivered');
end$$;
select pg_temp.hassert('23 verified parent and courier completed',(select status='delivered' from public.orders where order_id=pg_temp.hid('order')) and (select status='completed' and courier_milestone='delivered' and ended_at is not null and location_revoked_at is not null from public.delivery_assignments where assignment_id=pg_temp.hid('assignment')));
select pg_temp.hassert('24 verified single store delivered timestamps',(select status='delivered' and delivered_at is not null and payout_eligible_at=delivered_at+make_interval(hours=>(select coalesce((setting_value->>'waiting_period_hours')::int,48) from public.gokeya_financial_settings where setting_key='settlement')) from public.order_merchants where order_merchant_id=pg_temp.hid('sub')));
select pg_temp.hassert('25 payable waits without moving money',(select status='waiting_period' and eligible_at=(select payout_eligible_at from public.order_merchants where order_merchant_id=pg_temp.hid('sub')) and net_kobo=950000 and commission_kobo=50000 and payout_id is null from public.merchant_payables where order_merchant_id=pg_temp.hid('sub')));
select pg_temp.hassert('26 commission and customer total unchanged',(select total_kobo=1000000 from public.orders where order_id=pg_temp.hid('order')) and (select commission_kobo=50000 and merchant_net_kobo=950000 from public.order_merchants where order_merchant_id=pg_temp.hid('sub')));
select pg_temp.hassert('27 one verified audit event only',(select count(*)=1 from public.admin_audit_events where entity_id=pg_temp.hid('order')::text and action='delivery_confirmed_by_otp'));
select pg_temp.hcheck('28 cancellation through merchant RPC','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('cancel'),'cancelled')$q$);
select pg_temp.hassert('29 cancellation propagates to store',(select status='cancelled' and delivered_at is null from public.order_merchants where order_merchant_id=pg_temp.hid('cancel_sub')));
select pg_temp.hcheck('30 legacy order without suborder still accepted','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('legacy'),'accepted')$q$);
select pg_temp.hcheck('31 legacy order continues preparing','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('legacy'),'preparing')$q$);
select pg_temp.hcheck('32 legacy order continues ready','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('legacy'),'ready_for_delivery')$q$);
select pg_temp.hcheck('33 legacy order dispatches','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('legacy'),'dispatched')$q$);
do $$declare code text;begin
 select otp_code into code from public.delivery_confirmations where order_id=pg_temp.hid('legacy');
 perform pg_temp.hcheck('34 legacy code confirmation still works','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('legacy'),code));
end$$;
select pg_temp.hcheck('35 override requires MFA','ops',$q$select public.admin_override_delivery(pg_temp.hid('override'),'Synthetic audit override only')$q$,'MFA required');
select pg_temp.hcheck('36 forged role cannot override','other',$q$select public.admin_override_delivery(pg_temp.hid('override'),'Synthetic audit override only')$q$,'Not authorized','aal2');
select pg_temp.hcheck('37 override requires detailed reason','ops',$q$select public.admin_override_delivery(pg_temp.hid('override'),'short')$q$,'detailed override reason','aal2');
-- Reuse the now-free approved courier for an independent override order.
select pg_temp.hcheck('38 courier becomes available again','courier',$q$select public.courier_set_availability(true)$q$);
select pg_temp.hcheck('39 override fixture assignment','merchant',$q$select public.merchant_assign_courier(pg_temp.hid('override'),pg_temp.hid('courier')) is not null$q$);
select pg_temp.hcheck('40 authorised override retains audited decision','ops',$q$select public.admin_override_delivery(pg_temp.hid('override'),'Synthetic audit override only')$q$,null,'aal2');
select pg_temp.hassert('41 override completes rather than cancels courier',(select status='completed' and courier_milestone='delivered' from public.delivery_assignments where order_id=pg_temp.hid('override')));
select pg_temp.hassert('42 override records store waiting period',(select status='delivered' and delivered_at is not null and payout_eligible_at is not null from public.order_merchants where order_merchant_id=pg_temp.hid('override_sub')) and (select status='waiting_period' from public.merchant_payables where order_merchant_id=pg_temp.hid('override_sub')));
select pg_temp.hassert('43 override audit retained',(select count(*)=1 from public.admin_audit_events where entity_id=pg_temp.hid('override')::text and action='delivery_override'));
-- No new multi-store OTP design is assumed. Parent-only merchant operations
-- must fail closed rather than change another merchant's shipment implicitly.
select pg_temp.hcheck('44 ambiguous multi-store parent update refused','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('multi'),'accepted')$q$,'shipment-specific');
select pg_temp.hassert('45 multi-store parent and both shipments untouched',(select status='paid' from public.orders where order_id=pg_temp.hid('multi')) and (select bool_and(status='paid') from public.order_merchants where order_id=pg_temp.hid('multi')));
select pg_temp.hcheck('46 mismatched sole store refused','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('mismatch'),'accepted')$q$,'shipment-specific');
select pg_temp.hassert('47 wrong store never changed',(select status='paid' from public.order_merchants where order_merchant_id=pg_temp.hid('mismatch_sub')));
select pg_temp.hassert('48 internal settlement helper remains service-only',not has_function_privilege('authenticated','public.record_verified_delivery(uuid,timestamptz)','execute') and not has_function_privilege('anon','public.record_verified_delivery(uuid,timestamptz)','execute'));
-- Independent negative cases use explicit privileged SYNTHETIC setup; they are
-- not presented as a working multi-store journey or a provider-funded payment.
update public.orders set status='out_for_delivery' where order_id=pg_temp.hid('multi');
select pg_temp.hcheck('49 multi-store OTP confirmation refused','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('multi'),(select otp_code from public.delivery_confirmations where order_id=pg_temp.hid('multi'))),'shipment-specific');
select pg_temp.hassert('50 multi-store OTP never confirms or delivers',(select status='out_for_delivery' from public.orders where order_id=pg_temp.hid('multi')) and (select status<>'confirmed' from public.delivery_confirmations where order_id=pg_temp.hid('multi')) and (select bool_and(status='paid' and delivered_at is null) from public.order_merchants where order_id=pg_temp.hid('multi')));
update public.orders set status='out_for_delivery' where order_id=pg_temp.hid('multi');
select pg_temp.hcheck('51 multi-store staff override refused','ops',$q$select public.admin_override_delivery(pg_temp.hid('multi'),'Synthetic multi-store refusal test')$q$,'shipment-specific','aal2');
select pg_temp.hassert('52 multi-store override never delivers other store',(select status='out_for_delivery' from public.orders where order_id=pg_temp.hid('multi')) and (select bool_and(status='paid' and delivered_at is null) from public.order_merchants where order_id=pg_temp.hid('multi')));
update public.orders set status='out_for_delivery' where order_id=pg_temp.hid('mismatch');
select pg_temp.hcheck('53 mismatched store OTP refused','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('mismatch'),(select otp_code from public.delivery_confirmations where order_id=pg_temp.hid('mismatch'))),'shipment-specific');
select pg_temp.hcheck('54 mismatched store override refused','ops',$q$select public.admin_override_delivery(pg_temp.hid('mismatch'),'Synthetic mismatch refusal test')$q$,'shipment-specific','aal2');
select pg_temp.hcheck('55 null OTP rejected','merchant',$q$select public.merchant_confirm_delivery_otp(pg_temp.hid('lock_order'),null)$q$,'6-digit');
select pg_temp.hcheck('56 non-digit OTP rejected','merchant',$q$select public.merchant_confirm_delivery_otp(pg_temp.hid('lock_order'),'abcdef')$q$,'6-digit');
update public.orders set status='out_for_delivery' where order_id=pg_temp.hid('lock_order');
update public.order_merchants set status='out_for_delivery' where order_merchant_id=pg_temp.hid('lock_sub');
do $$declare code text; i integer;begin
 select otp_code into code from public.delivery_confirmations where order_id=pg_temp.hid('lock_order');
 for i in 1..5 loop
  perform pg_temp.hcheck('57.'||i||' wrong-code lock sequence','merchant',format('select not public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('lock_order'),lpad(((code::int+1)%1000000)::text,6,'0')));
 end loop;
 perform pg_temp.hassert('58 fifth wrong code locks and does not deliver',(select attempts=5 and status='locked' and locked_until>now() from public.delivery_confirmations where order_id=pg_temp.hid('lock_order')) and (select status='out_for_delivery' from public.orders where order_id=pg_temp.hid('lock_order')));
 perform pg_temp.hcheck('59 correct code cannot bypass lock','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('lock_order'),code),'temporarily locked');
end$$;
select pg_temp.hcheck('60 customer cannot bypass locked code','customer',$q$select public.customer_get_delivery_otp(pg_temp.hid('lock_order')) is not null$q$,'temporarily locked');
select pg_temp.hcheck('61 merchant regenerates locked code without receiving it','merchant',$q$select public.merchant_regenerate_delivery_otp(pg_temp.hid('lock_order'))$q$);
select pg_temp.hassert('62 regeneration clears attempts and lock',(select status='active' and attempts=0 and locked_until is null and confirmed_at is null from public.delivery_confirmations where order_id=pg_temp.hid('lock_order')));
update public.delivery_confirmations set expires_at=now()-interval '1 minute' where order_id=pg_temp.hid('lock_order');
select pg_temp.hcheck('63 expired code cannot deliver','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('lock_order'),(select otp_code from public.delivery_confirmations where order_id=pg_temp.hid('lock_order'))),'expired');
select pg_temp.hcheck('64 customer cannot reveal expired code','customer',$q$select public.customer_get_delivery_otp(pg_temp.hid('lock_order')) is not null$q$,'expired');
select pg_temp.hcheck('65 expired code can be replaced','merchant',$q$select public.merchant_regenerate_delivery_otp(pg_temp.hid('lock_order'))$q$);
-- Inconsistent historical terminal shipments must never be resurrected by a
-- parent-only action. Each iteration resets only this transaction's fixture.
do $$declare terminal text; code text;begin
 foreach terminal in array array['cancelled','refunded','delivered','payment_failed','delivery_failed'] loop
  update public.orders set status='paid' where order_id=pg_temp.hid('lock_order');
  update public.order_merchants set status=terminal where order_merchant_id=pg_temp.hid('lock_sub');
  perform pg_temp.hcheck('66.'||terminal||' shipment cannot resume','merchant',$q$select public.merchant_update_order_status(pg_temp.hid('lock_order'),'accepted')$q$,'not active');
  update public.orders set status='out_for_delivery' where order_id=pg_temp.hid('lock_order');
  select otp_code into code from public.delivery_confirmations where order_id=pg_temp.hid('lock_order');
  perform pg_temp.hcheck('67.'||terminal||' shipment cannot confirm','merchant',format('select public.merchant_confirm_delivery_otp(%L::uuid,%L)',pg_temp.hid('lock_order'),code),'not active');
 end loop;
end$$;
-- Staff keeps its pre-existing audited failed-delivery fallback, but cannot
-- override a cancelled/refunded/already-delivered shipment.
do $$declare terminal text;begin
 foreach terminal in array array['cancelled','refunded','delivered'] loop
  update public.orders set status='out_for_delivery' where order_id=pg_temp.hid('lock_order');
  update public.order_merchants set status=terminal where order_merchant_id=pg_temp.hid('lock_sub');
  perform pg_temp.hcheck('68.'||terminal||' shipment cannot override','ops',$q$select public.admin_override_delivery(pg_temp.hid('lock_order'),'Synthetic terminal refusal test')$q$,'cannot be overridden','aal2');
 end loop;
end$$;
create temp table handoff_verified_snapshot as select order_merchant_id,delivered_at,payout_eligible_at from public.order_merchants where order_merchant_id=pg_temp.hid('sub');
select pg_temp.hcheck('69 repeated verified override refused','ops',$q$select public.admin_override_delivery(pg_temp.hid('order'),'Synthetic repeat refusal test')$q$,'cannot be overridden','aal2');
select pg_temp.hcheck('70 verified delivery cannot be regenerated','merchant',$q$select public.merchant_regenerate_delivery_otp(pg_temp.hid('order'))$q$,'can no longer');
select pg_temp.hassert('71 repeated actions preserve original waiting period',(select v.delivered_at is not distinct from s.delivered_at and v.payout_eligible_at is not distinct from s.payout_eligible_at from public.order_merchants v join handoff_verified_snapshot s using(order_merchant_id)));
select pg_temp.hassert('72 failed delivery operations never release or transfer money',(select bool_and(status='waiting_period' and payout_id is null and commission_kobo=50000 and net_kobo=950000) from public.merchant_payables where order_merchant_id in(pg_temp.hid('sub'),pg_temp.hid('override_sub'))));
select count(*) as total,count(*) filter(where passed) as passed,count(*) filter(where not passed) as failed,
 jsonb_agg(jsonb_build_object('label',label,'passed',passed,'detail',detail) order by label) as checks,
 'Rollback-only synthetic SQL. No physical identity, GPS, provider payment or payout asserted.' as scope
from handoff_results;
rollback;
