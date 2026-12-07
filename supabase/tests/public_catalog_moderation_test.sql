-- STAGING ONLY. Run through the primary MCP after verifying its project URL.
-- Entire script rolls back: no persisted users, profiles, stores, products,
-- images or variants. Only synthetic labels/counts leave the database.
-- A returned status of FAIL (or any SQL error) is a failed test run.
-- Covers every deployed product/store moderation status, inactive products,
-- stock semantics, public RPCs, visibility helpers and neighboring read RLS.
begin;
set local statement_timeout = '45s';
create temp table catalog_moderation_stores (
  merchant_id uuid primary key, owner_id uuid not null, slug text not null,
  status text not null
);
insert into catalog_moderation_stores
select gen_random_uuid(), gen_random_uuid(),
       'cmod-' || replace(gen_random_uuid()::text, '-', ''), s
from unnest(array['draft','submitted','needs_more_information','under_review',
                  'approved','rejected','suspended','expired']) s;
create temp table catalog_moderation_actors (actor text primary key, user_id uuid);
insert into catalog_moderation_actors values ('anon',null),('shopper',gen_random_uuid());
insert into catalog_moderation_actors
select 'owner',owner_id from catalog_moderation_stores where status='approved';
create temp table catalog_moderation_products (
  product_id uuid primary key, merchant_id uuid not null, store_status text not null,
  product_case text not null, approval_status text not null,
  active boolean not null, stock text not null, image_id uuid not null,
  variant_id uuid not null
);
insert into catalog_moderation_products
select gen_random_uuid(),m.merchant_id,m.status,c.label,c.approval,c.active,c.stock,
       gen_random_uuid(),gen_random_uuid()
from catalog_moderation_stores m cross join (
  select s as label,s as approval,true as active,'in_stock'::text as stock
  from unnest(array['draft','submitted','under_review','needs_evidence',
                    'approved','rejected','suspended']) s
  union all select 'inactive','approved',false,'in_stock'
  union all select 'out_of_stock','approved',true,'out_of_stock'
) c;
create temp table catalog_moderation_results (
  actor text not null, store_status text not null, product_case text not null,
  check_name text not null, passed boolean not null
);

-- The existing auth trigger only mirrors a synthetic profile; it was inspected
-- before execution. No external HTTP, storage bytes, payments or orders used.
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,
  email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
select u,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
  'cmod-'||u::text||'@invalid.test','not-a-password',now(),now(),now(),'{}',
  jsonb_build_object('full_name','Catalog Moderation SQL Fixture',
    'phone_number','0000000000','username','cmod_'||replace(u::text,'-',''))
from (select owner_id u from catalog_moderation_stores
      union select user_id from catalog_moderation_actors where user_id is not null) ids;
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,
  verification_status,store_slug)
select merchant_id,owner_id,'Catalog Moderation SQL Fixture',
  'Catalog Moderation SQL Fixture',status,slug from catalog_moderation_stores;
insert into public.products(product_id,merchant_id,name,description,price_kobo,
  sale_price_kobo,stock_status,is_active,approval_status,stock_quantity,review_notes)
select product_id,merchant_id,'cmod-'||product_id::text,
  'Synthetic rollback-only catalog fixture',10000,8000,stock,active,approval_status,5,
  'Private moderation note must never appear in public RPC output'
from catalog_moderation_products;
insert into public.product_images(image_id,product_id,merchant_id,image_url,position,is_primary)
select image_id,product_id,merchant_id,'/cmod-fixture.webp',0,true
from catalog_moderation_products;
insert into public.product_variants(variant_id,product_id,name,price_kobo,stock_quantity,is_active)
select variant_id,product_id,'Catalog Moderation SQL Fixture',10000,5,true
from catalog_moderation_products;

do $$
declare
  a record; m record; p record;
  detail jsonb; storefront jsonb; sitemap jsonb; catalog jsonb; discovery jsonb;
  listed boolean; table_seen boolean; image_seen boolean; variant_seen boolean;
  merchant_seen boolean; merchant_approved boolean;
  want_listed boolean; want_stocked boolean; owner_access boolean;
begin
  for a in select * from catalog_moderation_actors order by actor loop
    perform set_config('request.jwt.claim.sub',coalesce(a.user_id::text,''),true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a.user_id,
      'role',case when a.actor='anon' then 'anon' else 'authenticated' end,
      'aal','aal1','user_metadata',jsonb_build_object('role','super_admin',
      'verification_status','approved'))::text,true);
    if a.actor='anon' then execute 'set local role anon';
    else execute 'set local role authenticated'; end if;
    sitemap := public.get_public_sitemap_entries()::jsonb;
    catalog := public.get_public_catalog('cmod-',null,60)::jsonb;
    discovery := public.search_public_catalog('cmod-',null,null,null,null,null,null,60,0)::jsonb;
    execute 'reset role';
    for m in select * from catalog_moderation_stores order by status loop
      if a.actor='anon' then execute 'set local role anon';
      else execute 'set local role authenticated'; end if;
      storefront := public.get_public_storefront(m.slug)::jsonb;
      merchant_approved := public.is_approved_merchant(m.merchant_id);
      select exists(select 1 from public.merchants where merchant_id=m.merchant_id)
        into merchant_seen;
      execute 'reset role';
      insert into catalog_moderation_results values
        (a.actor,m.status,'store','storefront_visibility',
          (storefront is not null) = (m.status='approved')),
        (a.actor,m.status,'store','merchant_helper',merchant_approved=(m.status='approved')),
        (a.actor,m.status,'store','merchant_table_stays_private',
          merchant_seen=(a.user_id is not null and a.user_id=m.owner_id));
      for p in select * from catalog_moderation_products
               where merchant_id=m.merchant_id order by product_case loop
        want_listed := m.status='approved' and p.active and p.approval_status='approved';
        want_stocked := want_listed and p.stock<>'out_of_stock';
        owner_access := a.user_id is not null and a.user_id=m.owner_id
          and m.status in ('draft','needs_more_information','approved');
        if a.actor='anon' then execute 'set local role anon';
        else execute 'set local role authenticated'; end if;
        detail := public.get_public_product(p.product_id)::jsonb;
        listed := public.is_publicly_listed_product(p.product_id);
        select exists(select 1 from public.products where product_id=p.product_id)
          into table_seen;
        select exists(select 1 from public.product_images where image_id=p.image_id)
          into image_seen;
        select exists(select 1 from public.product_variants where variant_id=p.variant_id)
          into variant_seen;
        execute 'reset role';
        insert into catalog_moderation_results values
          (a.actor,m.status,p.product_case,'detail_visibility',(detail is not null)=want_stocked),
          (a.actor,m.status,p.product_case,'storefront_product_visibility',
            coalesce((storefront->'products') @> jsonb_build_array(jsonb_build_object('product_id',p.product_id)),false)=want_listed),
          (a.actor,m.status,p.product_case,'sitemap_visibility',
            coalesce(sitemap @> jsonb_build_array(jsonb_build_object('product_id',p.product_id)),false)=want_stocked),
          (a.actor,m.status,p.product_case,'catalog_visibility',
            coalesce(catalog @> jsonb_build_array(jsonb_build_object('product_id',p.product_id)),false)=want_stocked),
          (a.actor,m.status,p.product_case,'discovery_visibility',
            coalesce((discovery->'items') @> jsonb_build_array(jsonb_build_object('product_id',p.product_id)),false)=want_stocked),
          (a.actor,m.status,p.product_case,'product_helper',listed=want_listed),
          (a.actor,m.status,p.product_case,'product_rls',table_seen=(want_listed or owner_access)),
          (a.actor,m.status,p.product_case,'image_rls',image_seen=(want_listed or owner_access)),
          (a.actor,m.status,p.product_case,'variant_rls',variant_seen=(want_listed or owner_access)),
          (a.actor,m.status,p.product_case,'detail_projection',detail is null or
            (detail-array['product_id','merchant_id','name','description','price_kobo',
              'sale_price_kobo','stock_status','image_url','store_name','store_slug',
              'store_category','state','lga'])='{}'::jsonb);
      end loop;
    end loop;
    if a.actor='anon' then execute 'set local role anon';
    else execute 'set local role authenticated'; end if;
    detail := public.get_public_product(null)::jsonb;
    storefront := public.get_public_storefront('x')::jsonb;
    execute 'reset role';
    insert into catalog_moderation_results values
      (a.actor,'none','invalid','null_product',detail is null),
      (a.actor,'none','invalid','invalid_slug',storefront is null),
      (a.actor,'all','catalog','discovery_total',(discovery->>'total')::integer=1);
  end loop;
end $$;
select jsonb_build_object(
  'status',case when bool_and(passed) then 'PASS' else 'FAIL' end,
  'checks',count(*),'passed',count(*) filter(where passed),
  'failed',count(*) filter(where not passed),
  'failures',coalesce(jsonb_agg(to_jsonb(r)) filter(where not passed),'[]'::jsonb)
) as test_report from catalog_moderation_results r;
rollback;
