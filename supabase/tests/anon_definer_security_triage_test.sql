-- STAGING ONLY: rollback-only diagnostic, not a claim of remediation.
-- Never invokes globally-scoped cleanup or notification-claim functions.
-- Confirms selected unsafe access using only fresh synthetic rows, and checks
-- selected guarded entrypoints reject a real anonymous SQL role.
-- 'vulnerability_reproduced' means the observed exposure matched the diagnostic;
-- it is NOT a passing security acceptance result. See the dedicated report.
begin;
set local statement_timeout='45s';
create temp table anon_triage_ids(k text primary key,v uuid not null);
insert into anon_triage_ids select k,gen_random_uuid()
from unnest(array['owner','customer','store','order','product','reservation']) k;
grant select on anon_triage_ids to anon;
create function pg_temp.tid(p text) returns uuid language sql stable
as $$select v from pg_temp.anon_triage_ids where k=p$$;
grant execute on function pg_temp.tid(text) to anon;
create temp table anon_triage_results(label text primary key,classification text,observed boolean,detail text);
create function pg_temp.triage_check(label text,q text,wanted_error text default null)
returns void language plpgsql as $$
declare ok boolean; msg text;
begin
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{"role":"anon","aal":"aal2","user_metadata":{"role":"super_admin"}}',true);
  begin
    execute 'set local role anon';
    execute q into ok;
    execute 'reset role';
    insert into pg_temp.anon_triage_results values
      (label,case when wanted_error is null then 'vulnerability_reproduced' else 'guard_failed' end,
       wanted_error is null and ok is true,null);
  exception when others then
    get stacked diagnostics msg=message_text;
    execute 'reset role';
    insert into pg_temp.anon_triage_results values
      (label,case when wanted_error is null then 'reproduction_error' else 'guarded_refusal' end,
       wanted_error is not null and position(lower(wanted_error) in lower(msg))>0,msg);
  end;
end $$;
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
  created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
select v,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
  'atri-'||v::text||'@invalid.test','not-a-password',now(),now(),now(),'{}',
  jsonb_build_object('full_name','Anonymous Definer SQL Fixture','phone_number','0000000000',
    'username','atri_'||replace(v::text,'-',''))
from anon_triage_ids where k in ('owner','customer');
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,verification_status,store_slug)
values(pg_temp.tid('store'),pg_temp.tid('owner'),'Anonymous Definer SQL Fixture',
  'Anonymous Definer SQL Fixture','suspended','atri-'||pg_temp.tid('store')::text);
insert into public.products(product_id,merchant_id,name,price_kobo,stock_quantity,reserved_quantity,
  is_active,approval_status)
values(pg_temp.tid('product'),pg_temp.tid('store'),'atri-'||pg_temp.tid('product')::text,
  100,5,2,false,'rejected');
insert into public.orders(order_id,public_reference,merchant_id,customer_user_id,
  customer_full_name,customer_phone,customer_email,fulfilment_method,house_address,
  subtotal_kobo,total_kobo,status)
values(pg_temp.tid('order'),upper('ATRI-'||pg_temp.tid('order')::text),pg_temp.tid('store'),
  pg_temp.tid('customer'),'Anonymous Definer SQL Fixture','0000000000','atri-recipient@invalid.test',
  'pickup','Synthetic private destination',100,100,'accepted');
insert into public.stock_reservations(reservation_id,product_id,order_id,quantity,expires_at)
values(pg_temp.tid('reservation'),pg_temp.tid('product'),pg_temp.tid('order'),2,now()+interval '1 hour');
insert into public.product_reviews(product_id,user_id,merchant_id,rating,is_approved)
values(pg_temp.tid('product'),pg_temp.tid('customer'),pg_temp.tid('store'),5,true);

-- Exact equality only; no real customer, payment, inventory or OTP data exported.
select pg_temp.triage_check('get_order_financial_summary: anonymous NULL guard bypass',
  $q$select public.get_order_financial_summary(pg_temp.tid('order'))->>'total_kobo'='100'$q$);
select pg_temp.triage_check('get_order_receipt: anonymous NULL guard bypass',
  $q$select public.get_order_receipt('ATRI-'||pg_temp.tid('order')::text)->>'house_address'='Synthetic private destination'$q$);
select pg_temp.triage_check('merchant_advance_order: anonymous NULL guard bypass',
  $q$select public.merchant_advance_order(pg_temp.tid('order'),'preparing','Rollback-only diagnostic')$q$);
do $$begin
  insert into anon_triage_results values('merchant_advance_order: mutation verified',
    'vulnerability_reproduced',(select status='preparing' from public.orders where order_id=pg_temp.tid('order')),null);
end $$;
select pg_temp.triage_check('get_product_availability: hidden inventory disclosure',
  $q$select public.get_product_availability(pg_temp.tid('product'))->>'stock_quantity'='5'$q$);
select pg_temp.triage_check('public_product_rating: hidden product aggregate disclosure',
  $q$select public.public_product_rating(pg_temp.tid('product'))->>'review_count'='1'$q$);
select pg_temp.triage_check('confirm_stock_reservation: anonymous stock mutation',
  $q$select public.confirm_stock_reservation(pg_temp.tid('order'))$q$);
do $$begin
  insert into anon_triage_results values('confirm_stock_reservation: mutation verified',
    'vulnerability_reproduced',(select stock_quantity=3 and reserved_quantity=0 from public.products where product_id=pg_temp.tid('product')),null);
end $$;
-- Restore only our synthetic reservation to test the second unguarded mutator.
update public.stock_reservations set status='active' where reservation_id=pg_temp.tid('reservation');
update public.products set reserved_quantity=2 where product_id=pg_temp.tid('product');
select pg_temp.triage_check('release_stock_reservation: anonymous release',
  $q$select public.release_stock_reservation(pg_temp.tid('order'),null)$q$);
do $$begin
  insert into anon_triage_results values('release_stock_reservation: mutation verified',
    'vulnerability_reproduced',(select status='released' from public.stock_reservations where reservation_id=pg_temp.tid('reservation')),null);
end $$;
select pg_temp.triage_check('check_and_mark_webhook_processed: anonymous write',
  $q$select public.check_and_mark_webhook_processed('atri-fixture','atri-'||pg_temp.tid('order')::text,null,'rollback-diagnostic','synthetic-hash')$q$);

-- No functions below can reach live fixtures when their observed guards work.
select pg_temp.triage_check('admin_override_delivery','select public.admin_override_delivery(gen_random_uuid(),''Synthetic diagnostic reason'')','not authorized');
select pg_temp.triage_check('admin_review_product','select public.admin_review_product(gen_random_uuid(),''approved'',''fixture'')','not authorized');
select pg_temp.triage_check('admin_review_referral_commission','select public.admin_review_referral_commission(gen_random_uuid(),''approve'',''fixture'')','not authorized');
select pg_temp.triage_check('approve_referral_commission','select public.approve_referral_commission(gen_random_uuid())','admin MFA required');
select pg_temp.triage_check('claim_username','select public.claim_username(''atri_fixture'') is not null','Sign in required');
select pg_temp.triage_check('customer_get_delivery_otp','select public.customer_get_delivery_otp(gen_random_uuid()) is not null','Sign in required');
select pg_temp.triage_check('ensure_customer_profile','select public.ensure_customer_profile() is not null','Sign in required');
select pg_temp.triage_check('get_merchant_financial_summary','select public.get_merchant_financial_summary(gen_random_uuid()) is not null','own financial summary');
select pg_temp.triage_check('merchant_confirm_delivery_otp','select public.merchant_confirm_delivery_otp(gen_random_uuid(),''not-an-otp'')','Sign in required');
select pg_temp.triage_check('merchant_regenerate_delivery_otp','select public.merchant_regenerate_delivery_otp(gen_random_uuid())','Sign in required');
select pg_temp.triage_check('merchant_submit_product','select public.merchant_submit_product(gen_random_uuid())','Sign in required');
select pg_temp.triage_check('pay_referral_commission','select public.pay_referral_commission(gen_random_uuid())','admin MFA required');
select pg_temp.triage_check('reject_referral_commission','select public.reject_referral_commission(gen_random_uuid(),''fixture'')','admin MFA required');
select pg_temp.triage_check('set_identity_evidence_retention','select public.set_identity_evidence_retention(gen_random_uuid(),30)','KYC reviewer authorization');

-- PostgreSQL trigger functions cannot be SELECT-invoked as ordinary RPCs.
select pg_temp.triage_check('_on_order_paid_issue_otp: trigger-only',
  'select public._on_order_paid_issue_otp() is not null','trigger functions can only be called as triggers');
select pg_temp.triage_check('protect_profile_protected_fields: trigger-only',
  'select public.protect_profile_protected_fields() is not null','trigger functions can only be called as triggers');
select jsonb_build_object('diagnostic_observations',count(*),
  'matched_diagnostic',count(*) filter(where observed),
  'mismatches',count(*) filter(where not observed),
  'observations',jsonb_agg(to_jsonb(r) order by label)) as triage_report
from anon_triage_results r;
rollback;
