-- STAGING ONLY, synthetic fixtures, real SQL role switching, always ROLLBACK.
-- Never call global cleanup/notification-claim helpers with execution privilege.
begin;
set local statement_timeout='60s';
create temp table dab_ids(k text primary key,v uuid not null);
insert into dab_ids select k,gen_random_uuid() from unnest(array[
 'owner','customer','stranger','staff','store','order','product','reservation','campaign']) k;
grant select on dab_ids to anon,authenticated,service_role;
create function pg_temp.dab_id(p text) returns uuid language sql stable
as $$select v from pg_temp.dab_ids where k=p$$;
grant execute on function pg_temp.dab_id(text) to anon,authenticated,service_role;
create temp table dab_results(label text primary key,passed boolean not null,detail text);
create function pg_temp.dab_check(label text,actor text,uid uuid,aal text,q text,wanted_error text default null)
returns void language plpgsql as $$
declare ok boolean; msg text;
begin
 if actor not in ('anon','authenticated','service_role') then raise exception 'Invalid test actor'; end if;
 perform set_config('request.jwt.claim.sub',coalesce(uid::text,''),true);
 perform set_config('request.jwt.claim.role',actor,true);
 perform set_config('request.jwt.claims',jsonb_strip_nulls(jsonb_build_object(
   'role',actor,'sub',uid,'aal',aal,'user_metadata',jsonb_build_object('role','super_admin')))::text,true);
 begin
   execute format('set local role %I',actor);
   execute q into ok;
   execute 'reset role';
   insert into pg_temp.dab_results values(label,wanted_error is null and ok is true,null);
 exception when others then
   get stacked diagnostics msg=message_text;
   execute 'reset role';
   insert into pg_temp.dab_results values(label,wanted_error is not null
     and position(lower(wanted_error) in lower(msg))>0,msg);
 end;
end $$;

-- Explicit review inventory: every one of the 53 original anonymous definers.
create temp table dab_surface(signature text primary key,access text not null);
insert into dab_surface values
 ('public._on_order_paid_issue_otp()','internal'),
 ('public.admin_override_delivery(uuid,text)','account'),
 ('public.admin_review_product(uuid,text,text)','account'),
 ('public.admin_review_referral_commission(uuid,text,text)','account'),
 ('public.approve_referral_commission(uuid)','account'),
 ('public.check_and_mark_webhook_processed(text,text,bigint,text,text)','internal'),
 ('public.check_username_available(text)','public'),
 ('public.claim_notifications_for_delivery(integer)','internal'),
 ('public.claim_username(text)','account'),
 ('public.cleanup_expired_identity_evidence()','internal'),
 ('public.cleanup_expired_stock_reservations()','internal'),
 ('public.closure_placeholder_password()','internal'),
 ('public.confirm_stock_reservation(uuid)','internal'),
 ('public.create_referral_attribution(text,uuid,uuid,text,text,bigint)','internal'),
 ('public.customer_get_delivery_otp(uuid)','account'),
 ('public.ensure_customer_profile(text,text,text,text)','account'),
 ('public.generate_referral_code(uuid,uuid,text,uuid)','account'),
 ('public.get_available_payment_methods(text,text)','public'),
 ('public.get_financial_rules()','public'),
 ('public.get_merchant_financial_summary(uuid)','account'),
 ('public.get_order_financial_summary(uuid)','account'),
 ('public.get_order_payment_status(text,text)','public'),
 ('public.get_order_receipt(text)','account'),
 ('public.get_product_availability(uuid)','public'),
 ('public.get_public_catalog(text,text,integer)','public'),
 ('public.get_public_order_receipt(text,text)','public'),
 ('public.get_public_product(uuid)','public'),
 ('public.get_public_sitemap_entries()','public'),
 ('public.get_public_storefront(text)','public'),
 ('public.is_approved_merchant(uuid)','public'),
 ('public.is_publicly_listed_product(uuid)','public'),
 ('public.lookup_public_order(text,text)','public'),
 ('public.merchant_advance_order(uuid,text,text)','account'),
 ('public.merchant_confirm_delivery_otp(uuid,text)','account'),
 ('public.merchant_regenerate_delivery_otp(uuid)','account'),
 ('public.merchant_submit_product(uuid)','account'),
 ('public.order_belongs_to_customer(uuid)','public'),
 ('public.order_belongs_to_merchant(uuid)','public'),
 ('public.owns_merchant(uuid)','public'),
 ('public.pay_referral_commission(uuid)','account'),
 ('public.protect_profile_protected_fields()','internal'),
 ('public.public_product_rating(uuid)','public'),
 ('public.qualify_referral_attribution(uuid)','internal'),
 ('public.record_notification_delivery(uuid,text,uuid,text,text,text,jsonb,text)','internal'),
 ('public.redeem_coupon(uuid,uuid,uuid,text,text,bigint)','internal'),
 ('public.reject_referral_commission(uuid,text)','account'),
 ('public.release_coupon_redemption(uuid)','internal'),
 ('public.release_stock_reservation(uuid,uuid[])','internal'),
 ('public.reserve_stock(jsonb,uuid,integer)','internal'),
 ('public.reverse_referral_commission(uuid,text)','internal'),
 ('public.search_public_catalog(text,text,bigint,bigint,boolean,numeric,text,integer,integer)','public'),
 ('public.set_identity_evidence_retention(uuid,integer)','account'),
 ('public.validate_coupon(text,uuid,bigint,uuid[],uuid[],uuid,text,text)','public');
insert into dab_results
select 'grant/'||s.signature||'/'||r.actor,
 has_function_privilege(r.actor,s.signature,'execute') =
 (case when r.actor='service_role' then s.signature not in (
   -- These public APIs already deliberately omit a direct service-role grant;
   -- preserve that baseline rather than expand their access for a test.
   'public.get_public_catalog(text,text,integer)','public.get_public_product(uuid)',
   'public.get_public_sitemap_entries()','public.get_public_storefront(text)',
   'public.lookup_public_order(text,text)')
  else s.access='public' or (s.access='account' and r.actor='authenticated') end),null
from dab_surface s cross join (values('anon'),('authenticated'),('service_role')) r(actor);
insert into dab_results values('inventory/53 original definers',(select count(*)=53 from dab_surface),null);

-- When a grant is unexpectedly still present, record failure WITHOUT invoking
-- the function: an unsafe global helper must never run as part of a test.
do $$declare r record; actor text; args text;
begin
 for r in select s.signature,p.oid,p.proargtypes from dab_surface s join pg_proc p
   on p.oid=s.signature::regprocedure where s.access='internal' loop
   select coalesce(string_agg('null::'||t::regtype::text,',' order by ord),'') into args
   from unnest(r.proargtypes::oid[]) with ordinality a(t,ord);
   foreach actor in array array['anon','authenticated'] loop
     if has_function_privilege(actor,r.oid,'execute') then
       insert into dab_results values('denied-call/'||r.signature||'/'||actor,false,'Not invoked: unsafe privilege still present');
     else
       perform pg_temp.dab_check('denied-call/'||r.signature||'/'||actor,actor,null,'aal2',
         'select public.'||(select proname from pg_proc where oid=r.oid)||'('||args||') is null','permission denied');
     end if;
   end loop;
 end loop;
end $$;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
 created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
select v,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'dab-'||v::text||'@invalid.test','not-a-password',now(),now(),now(),'{}',
 jsonb_build_object('full_name','Definer Boundary Fixture','phone_number','0000000000',
 'username','dab_'||replace(v::text,'-','')) from dab_ids where k in ('owner','customer','stranger','staff');
insert into public.staff_roles(user_id,role) values(pg_temp.dab_id('staff'),'admin');
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,verification_status,store_slug)
values(pg_temp.dab_id('store'),pg_temp.dab_id('owner'),'Definer Boundary Fixture',
 'Definer Boundary Fixture','suspended','dab-'||pg_temp.dab_id('store')::text);
insert into public.products(product_id,merchant_id,name,price_kobo,stock_quantity,reserved_quantity,is_active,approval_status)
values(pg_temp.dab_id('product'),pg_temp.dab_id('store'),'dab-'||pg_temp.dab_id('product')::text,100,5,2,false,'rejected');
insert into public.orders(order_id,public_reference,merchant_id,customer_user_id,customer_full_name,
 customer_phone,customer_email,fulfilment_method,house_address,subtotal_kobo,total_kobo,status)
values(pg_temp.dab_id('order'),upper('DAB-'||pg_temp.dab_id('order')::text),pg_temp.dab_id('store'),
 pg_temp.dab_id('customer'),'Definer Boundary Fixture','0000000000','dab-recipient@invalid.test',
 'pickup','Synthetic private destination',100,100,'accepted');
insert into public.stock_reservations(reservation_id,product_id,order_id,quantity,expires_at)
values(pg_temp.dab_id('reservation'),pg_temp.dab_id('product'),pg_temp.dab_id('order'),2,now()+interval '1 hour');
insert into public.product_reviews(product_id,user_id,merchant_id,rating,is_approved)
values(pg_temp.dab_id('product'),pg_temp.dab_id('customer'),pg_temp.dab_id('store'),5,true);
insert into public.merchant_referral_campaigns(campaign_id,merchant_id,name,commission_bps,created_by)
values(pg_temp.dab_id('campaign'),pg_temp.dab_id('store'),'Definer Boundary Fixture',100,pg_temp.dab_id('owner'));

-- No subject, wrong subject, and absent AAL must fail closed even when an
-- authenticated SQL role can reach the function. User metadata grants nothing.
do $$declare uid uuid; aal text; label text;
begin
 for uid,aal,label in select * from (values
   (null::uuid,'aal2','missing-sub'),
   (pg_temp.dab_id('stranger'),'aal2','stranger'),
   (pg_temp.dab_id('staff'),null::text,'staff-missing-aal'),
   (pg_temp.dab_id('staff'),'aal1','staff-aal1')) v(uid,aal,label) loop
   perform pg_temp.dab_check('private-finance/'||label,'authenticated',uid,aal,
    $q$select public.get_order_financial_summary(pg_temp.dab_id('order')) is not null$q$,'own order');
   perform pg_temp.dab_check('private-receipt/'||label,'authenticated',uid,aal,
    $q$select public.get_order_receipt(upper('DAB-'||pg_temp.dab_id('order')::text)) is not null$q$,'own order');
   perform pg_temp.dab_check('merchant-mutation/'||label,'authenticated',uid,aal,
    $q$select public.merchant_advance_order(pg_temp.dab_id('order'),'preparing','Fixture')$q$,'not authorized');
   perform pg_temp.dab_check('referral-impersonation/'||label,'authenticated',uid,aal,
    $q$select (public.generate_referral_code(pg_temp.dab_id('campaign'),pg_temp.dab_id('customer'))->>'success')::boolean=false$q$);
 end loop;
end $$;
select pg_temp.dab_check('customer/finance','authenticated',pg_temp.dab_id('customer'),'aal1',
 $q$select public.get_order_financial_summary(pg_temp.dab_id('order'))->>'total_kobo'='100'$q$);
select pg_temp.dab_check('customer/receipt','authenticated',pg_temp.dab_id('customer'),'aal1',
 $q$select public.get_order_receipt(upper('DAB-'||pg_temp.dab_id('order')::text))->>'house_address'='Synthetic private destination'$q$);
select pg_temp.dab_check('merchant/finance','authenticated',pg_temp.dab_id('owner'),'aal1',
 $q$select public.get_order_financial_summary(pg_temp.dab_id('order'))->>'total_kobo'='100'$q$);
select pg_temp.dab_check('merchant/advance','authenticated',pg_temp.dab_id('owner'),'aal1',
 $q$select public.merchant_advance_order(pg_temp.dab_id('order'),'preparing','Synthetic permitted transition')$q$);
select pg_temp.dab_check('staff-aal2/receipt','authenticated',pg_temp.dab_id('staff'),'aal2',
 $q$select public.get_order_receipt(upper('DAB-'||pg_temp.dab_id('order')::text))->>'total_kobo'='100'$q$);
select pg_temp.dab_check('staff-aal2/referral-on-behalf','authenticated',pg_temp.dab_id('staff'),'aal2',
 $q$select (public.generate_referral_code(pg_temp.dab_id('campaign'),pg_temp.dab_id('customer'))->>'success')::boolean$q$);
select pg_temp.dab_check('customer/referral-own','authenticated',pg_temp.dab_id('customer'),'aal1',
 $q$select (public.generate_referral_code(pg_temp.dab_id('campaign'),pg_temp.dab_id('customer'))->>'success')::boolean$q$);

do $$declare actor text; uid uuid;
begin
 foreach actor in array array['anon','authenticated'] loop
   uid:=case when actor='authenticated' then pg_temp.dab_id('stranger') else null end;
   perform pg_temp.dab_check('hidden/availability/'||actor,actor,uid,'aal2',
    $q$select public.get_product_availability(pg_temp.dab_id('product')) is null$q$);
   perform pg_temp.dab_check('hidden/rating/'||actor,actor,uid,'aal2',
    $q$select public.public_product_rating(pg_temp.dab_id('product'))->>'review_count'='0'$q$);
 end loop;
end $$;
select pg_temp.dab_check('merchant/hidden-own-availability','authenticated',pg_temp.dab_id('owner'),'aal1',
 $q$select public.get_product_availability(pg_temp.dab_id('product'))->>'stock_quantity'='5'$q$);
select pg_temp.dab_check('service/hidden-availability','service_role',null,null,
 $q$select public.get_product_availability(pg_temp.dab_id('product'))->>'stock_quantity'='5'$q$);
update public.merchants set verification_status='approved' where merchant_id=pg_temp.dab_id('store');
update public.products set approval_status='approved',is_active=true where product_id=pg_temp.dab_id('product');
select pg_temp.dab_check('public/approved-availability','anon',null,null,
 $q$select public.get_product_availability(pg_temp.dab_id('product'))->>'stock_quantity'='5'$q$);
select pg_temp.dab_check('public/approved-rating','anon',null,null,
 $q$select public.public_product_rating(pg_temp.dab_id('product'))->>'review_count'='1'$q$);

-- Internal mutation compatibility, confined to this transaction's rows.
select pg_temp.dab_check('service/webhook-dedupe','service_role',null,null,
 $q$select public.check_and_mark_webhook_processed('dab-fixture','dab-'||pg_temp.dab_id('order')::text,null,'synthetic','hash')$q$);
select pg_temp.dab_check('service/confirm-stock','service_role',null,null,
 $q$select public.confirm_stock_reservation(pg_temp.dab_id('order'))$q$);
insert into dab_results values('service/confirmed-stock-state',
 (select stock_quantity=3 and reserved_quantity=0 from public.products where product_id=pg_temp.dab_id('product')),null);
update public.stock_reservations set status='active' where reservation_id=pg_temp.dab_id('reservation');
update public.products set reserved_quantity=2 where product_id=pg_temp.dab_id('product');
select pg_temp.dab_check('service/release-stock','service_role',null,null,
 $q$select public.release_stock_reservation(pg_temp.dab_id('order'),null)$q$);
insert into dab_results values('service/released-stock-state',
 (select reserved_quantity=0 from public.products where product_id=pg_temp.dab_id('product')),null);
select jsonb_build_object('checks',count(*),'passed',count(*) filter(where passed),
 'failed',count(*) filter(where not passed),'status',case when bool_and(passed) then 'PASS' else 'FAIL' end,
 'failures',coalesce(jsonb_agg(to_jsonb(r)) filter(where not passed),'[]'::jsonb)) as test_report from dab_results r;
rollback;
