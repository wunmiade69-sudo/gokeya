#!/usr/bin/env python3
"""Generate, never execute, isolated staging delivery-journey fixtures.

The operator MUST reverify the primary MCP project URL before executing SQL.
Generated credentials are private (0600) and must not enter reports or archives.
Use a new directory for each run; browser mutations are deliberately not retried.
Cleanup order: detach.sql -> Storage DELETE with fixture courier -> cleanup.sql.
No real identity evidence, provider call, payment or payout is created.
"""
import argparse
import json
import os
import secrets
import uuid
from pathlib import Path

EXPECTED = "https://ychrpqszowkdaywtfmca.supabase.co"


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def generate(directory):
    directory = Path(directory).resolve()
    directory.mkdir(parents=True, exist_ok=False, mode=0o700)
    run = str(uuid.uuid4())
    ids = {key: str(uuid.uuid4()) for key in (
        "merchant", "customer", "courier", "stranger", "store", "product",
        "order", "suborder", "cancel_order", "cancel_suborder", "race_order", "race_suborder",
    )}
    actors = {role: {"id": ids[role], "email": f"journey-{ids[role]}@invalid.test",
                     "password": secrets.token_urlsafe(32)}
              for role in ("merchant", "customer", "courier", "stranger")}
    manifest = {"projectUrl": EXPECTED, "run": run, "ids": ids, "actors": actors,
                "reference": f"PAXI-JOURNEY-{run}", "syntheticEvidenceOnly": True}
    users = ",\n".join(
        f"({literal(a['id'])}::uuid,{literal(a['email'])},{literal(a['password'])},{literal(role)})"
        for role, a in actors.items())
    user_ids = ",".join(literal(a["id"]) + "::uuid" for a in actors.values())
    order_ids = ",".join(literal(ids[k]) + "::uuid" for k in ("order", "cancel_order", "race_order"))
    q = lambda key: literal(ids[key]) + "::uuid"
    guard = f"""
do $$begin
  if (select count(*) from auth.users where id in ({user_ids})
       and raw_user_meta_data->>'delivery_journey_run'={literal(run)}
       and email like 'journey-%@invalid.test')<>4 then
    raise exception 'STOP: fixture identity/run mismatch';
  end if;
  if exists(select 1 from public.orders where merchant_id={q('store')}
      and order_id not in ({order_ids})) then raise exception 'STOP: unexpected store order';end if;
  if exists(select 1 from public.orders where order_id in ({order_ids})
      and (merchant_id<>{q('store')} or customer_user_id is distinct from {q('customer')}
           or public_reference not like {literal('PAXI-JOURNEY-' + run + '%')})) then
    raise exception 'STOP: fixture order ownership mismatch';
  end if;
  if exists(select 1 from public.delivery_assignments where agent_user_id={q('courier')}
      and order_id not in ({order_ids})) then raise exception 'STOP: unexpected courier assignment';end if;
end$$;
"""
    setup = f"""-- STAGING ONLY, primary project URL must be verified by the operator.
-- This is privileged synthetic SETUP, not a successful checkout/payment claim.
begin;
set local statement_timeout='30s';
do $$begin
  if exists(select 1 from auth.users where id in ({user_ids}))
     or exists(select 1 from public.merchants where merchant_id={q('store')})
     or exists(select 1 from public.orders where order_id in ({order_ids})) then
    raise exception 'STOP: fixture identifiers already exist';end if;
end$$;
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
 created_at,updated_at,raw_app_meta_data,raw_user_meta_data,confirmation_token,
 recovery_token,email_change_token_new,email_change)
select id,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',email,
 extensions.crypt(password,extensions.gen_salt('bf')),now(),now(),now(),
 '{{"provider":"email","providers":["email"]}}'::jsonb,
 jsonb_build_object('full_name','Synthetic Journey '||actor,'username','journey_'||replace(id::text,'-',''),
 'phone_number','0000000000','delivery_journey_run',{literal(run)}), '', '', '', ''
from (values {users}) as fixture(id,email,password,actor);
insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
select id::text,id,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),
 'email',now(),now() from auth.users where id in ({user_ids});
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,
 business_address,verification_status,latitude,longitude)
values({q('store')},{q('merchant')},'Synthetic Journey Store','Synthetic Journey Store',
 'Synthetic pickup address; not a real business','approved',6.5,3.3);
insert into public.products(product_id,merchant_id,name,price_kobo,stock_quantity,is_active)
values({q('product')},{q('store')},'Synthetic delivery test item',1000000,3,false);
insert into public.orders(order_id,public_reference,merchant_id,customer_user_id,
 customer_full_name,customer_phone,customer_email,fulfilment_method,house_address,
 state,lga,subtotal_kobo,total_kobo,status)
select id,{literal('PAXI-JOURNEY-' + run)}||suffix,{q('store')},{q('customer')},
 'Synthetic Journey Recipient','0000000000',null,'delivery',
 'Synthetic destination; not a real home','Synthetic State','Synthetic Area',1000000,1000000,'paid'
from (values ({q('order')},''),({q('cancel_order')},'-CANCEL'),({q('race_order')},'-RACE')) x(id,suffix);
insert into public.order_merchants(order_merchant_id,order_id,merchant_id,status,
 fulfilment_method,subtotal_kobo,total_kobo,commission_kobo,merchant_net_kobo)
select subid,oid,{q('store')},'paid','delivery',1000000,1000000,50000,950000
from (values ({q('suborder')},{q('order')}),({q('cancel_suborder')},{q('cancel_order')}),
 ({q('race_suborder')},{q('race_order')})) x(subid,oid);
insert into public.order_items(order_id,order_merchant_id,product_id,product_name,unit_price_kobo,quantity,line_total_kobo)
select order_id,order_merchant_id,{q('product')},'Synthetic delivery test item',1000000,1,1000000
from public.order_merchants where order_id in ({order_ids});
select 'synthetic setup only' as scope,4 as fixture_users,3 as fixture_orders;
commit;
"""
    detach = f"""-- Cleanup phase 1. No Storage metadata is deleted with SQL.
begin;
{guard}
delete from public.courier_kyc_documents where courier_user_id={q('courier')};
update public.courier_profiles set verification_status='draft',is_available=false,
 availability_expires_at=null where user_id={q('courier')};
select name from storage.objects where bucket_id='courier-kyc' and owner_id={literal(ids['courier'])};
commit;
"""
    cleanup = f"""-- Cleanup phase 2: only after fixture Storage API deletion succeeded.
begin;
{guard}
do $$begin
 if exists(select 1 from storage.objects where bucket_id='courier-kyc'
    and (owner_id={literal(ids['courier'])} or name like {literal(ids['courier'] + '/%')})) then
   raise exception 'STOP: delete fixture bytes through Storage API first';end if;
 if exists(select 1 from public.admin_audit_events where actor_user_id in ({user_ids})
    and not (entity_id in ({','.join(literal(ids[k]) for k in ('courier','order','cancel_order','race_order'))})
      or entity_id in(select assignment_id::text from public.delivery_assignments where order_id in ({order_ids})))) then
   raise exception 'STOP: unexpected audit scope';end if;
end$$;
delete from public.admin_audit_events where
 (action='courier_review' and entity_type='courier' and entity_id={literal(ids['courier'])}) or
 (action='courier_assigned' and entity_type='delivery_assignment' and entity_id in
   (select assignment_id::text from public.delivery_assignments where order_id in ({order_ids}))) or
 (action in ('delivery_otp_revealed','delivery_otp_failed','delivery_confirmed_by_otp','delivery_otp_regenerated')
   and entity_type='order' and entity_id in ({','.join(literal(ids[k]) for k in ('order','cancel_order','race_order'))}));
delete from public.delivery_location_pings where assignment_id in
 (select assignment_id from public.delivery_assignments where order_id in ({order_ids}));
delete from public.delivery_assignments where order_id in ({order_ids});
delete from public.orders where order_id in ({order_ids});
delete from public.products where product_id={q('product')} and merchant_id={q('store')};
delete from public.merchants where merchant_id={q('store')} and owner_user_id={q('merchant')};
delete from auth.sessions where user_id in ({user_ids});
delete from auth.users where id in ({user_ids}) and raw_user_meta_data->>'delivery_journey_run'={literal(run)};
select (select count(*) from auth.users where id in ({user_ids})) as users_remaining,
 (select count(*) from public.orders where order_id in ({order_ids})) as orders_remaining,
 (select count(*) from public.courier_profiles where user_id={q('courier')}) as courier_profiles_remaining,
 (select count(*) from storage.objects where bucket_id='courier-kyc' and owner_id={literal(ids['courier'])}) as storage_objects_remaining;
commit;
"""
    for name, content in {"fixture.json": json.dumps(manifest, indent=2) + "\n",
                          "setup.sql": setup, "detach.sql": detach, "cleanup.sql": cleanup}.items():
        target = directory / name
        target.write_text(content)
        os.chmod(target, 0o600)
    print(f"Generated synthetic fixtures and guarded cleanup in {directory}; nothing executed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory")
    generate(parser.parse_args().directory)
