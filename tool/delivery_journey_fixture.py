#!/usr/bin/env python3
"""Generate, never execute, isolated staging delivery-journey fixtures.

Bounded inventory per reviewed spec: 8 synthetic identities, 2 stores/products,
6 single-store orders/suborders, 3 known PNG documents for courier A, at most
1 assignment per order, notifications with no external recipient. Generation
only writes private (0600) files in a new private (0700) directory; it never
executes SQL, Auth, HTTP or browser operations. The operator MUST reverify the
primary MCP project URL before applying any generated artifact.
"""
import argparse
import json
import os
import secrets
import uuid
from pathlib import Path

EXPECTED = "https://ychrpqszowkdaywtfmca.supabase.co"
ROLES = ("merchant_a", "merchant_b", "customer_a", "customer_b", "courier_a",
         "courier_b", "stranger", "reviewer")
PNG_TYPES = ("government_id", "selfie", "drivers_licence")


def literal(value):
    if value is None:
        return "null"
    return "'" + str(value).replace("'", "''") + "'"


def check_directory(directory):
    original = Path(directory)
    for parent in [original] + list(original.parents):
        if parent.is_symlink():
            raise ValueError("refusing a symlinked fixture path")
    directory = original.resolve()
    if directory.exists():
        raise ValueError("fixture directory already exists; use a new run")
    if not str(directory).startswith("/tmp/"):
        raise ValueError("fixture directory must be under /tmp")
    return directory


def generate(directory):
    directory = check_directory(directory)
    directory.mkdir(parents=True, exist_ok=False, mode=0o700)
    run = str(uuid.uuid4())
    uid = lambda: str(uuid.uuid4())
    ids = {role: uid() for role in ROLES}
    ids.update({name: uid() for name in (
        "store_a", "store_b", "product_a", "product_b",
        "order_happy", "order_race_a", "order_race_b", "order_regen",
        "order_expiry", "order_unrelated_b",
        "sub_happy", "sub_race_a", "sub_race_b", "sub_regen", "sub_expiry", "sub_unrelated_b",
    )})
    # Legacy harness aliases keep single-store ownership explicit.
    ids.update({"merchant": ids["merchant_a"], "customer": ids["customer_a"],
                "courier": ids["courier_a"], "admin": ids["reviewer"],
                "stranger": ids["stranger"], "store": ids["store_a"], "product": ids["product_a"],
                "order": ids["order_happy"], "suborder": ids["sub_happy"],
                "cancel_order": ids["order_race_a"], "cancel_suborder": ids["sub_race_a"],
                "race_order": ids["order_race_b"], "race_suborder": ids["sub_race_b"]})
    actors = {role: {"id": ids[role], "role": role,
                     "email": f"journey-{ids[role]}@invalid.test",
                     "password": secrets.token_urlsafe(32)}
              for role in ROLES}
    # Harness-visible aliases for the five principals used by the browser flow.
    aliases = {"customer": "customer_a", "merchant": "merchant_a", "courier": "courier_a",
               "stranger": "stranger", "admin": "reviewer"}
    harness_actors = {role: actors[canonical] for role, canonical in aliases.items()}
    scenarios = [
        ("order_happy", "sub_happy", "store_a", "customer_a", "successful_delivery", ""),
        ("order_race_a", "sub_race_a", "store_a", "customer_a", "competing_assignment_a", "-RACE-A"),
        ("order_race_b", "sub_race_b", "store_a", "customer_a", "competing_assignment_b", "-RACE-B"),
        ("order_regen", "sub_regen", "store_a", "customer_a", "code_regeneration", "-REGEN"),
        ("order_expiry", "sub_expiry", "store_a", "customer_a", "expiry_and_attempt_limit", "-EXPIRY"),
        ("order_unrelated_b", "sub_unrelated_b", "store_b", "customer_b", "unrelated_owner_b", "-OTHER"),
    ]
    orders = [{"order_id": ids[o], "suborder_id": ids[s], "store_id": ids[store],
               "customer_id": ids[cust], "scenario": scenario,
               "reference": "PAXI-JOURNEY-" + run + suffix}
              for o, s, store, cust, scenario, suffix in scenarios]
    manifest = {
        "projectUrl": EXPECTED, "run": run, "syntheticEvidenceOnly": True,
        "reference": "PAXI-JOURNEY-" + run,
        "ids": ids, "actors": harness_actors, "allActors": actors,
        "stores": {"a": ids["store_a"], "b": ids["store_b"]},
        "products": {"a": ids["product_a"], "b": ids["product_b"]},
        "orders": orders, "scenarios": [name for *_, name, _ in scenarios],
        "notificationRecipients": {"customer_phone": "", "customer_email": None,
                                   "externalDispatchExpected": False,
                                   "note": "No deliverable phone/email; courier UI contact is a synthetic profile field."},
        "kyc": {"courier": ids["courier_a"], "objectCount": 3, "types": list(PNG_TYPES),
                "expiryPrerequisite": "synthetic-isolated-confirmation-only"},
        "dependencies": {"pings": 4, "assignments": 3, "confirmations": 1, "outbox": 6, "audit": 5},
        "caps": {"identities": 8, "stores": 2, "products": 2, "orders": 6, "suborders": 6,
                 "assignmentsPerOrder": 1, "kycObjects": 3, "gpsSamples": 100},
    }
    all_user_ids = ",".join(literal(a["id"]) + "::uuid" for a in actors.values())
    order_ids = ",".join(literal(o["order_id"]) + "::uuid" for o in orders)
    suborder_ids = ",".join(literal(o["suborder_id"]) + "::uuid" for o in orders)
    users = ",\n".join(
        f"({literal(a['id'])}::uuid,{literal(a['email'])},{literal(a['password'])},{literal(role)},{literal(ids['store_a'] if role == 'merchant_a' else ids['store_b'] if role == 'merchant_b' else '')})"
        for role, a in actors.items())
    def guard():
        return f"""
do $$begin
  if (select count(*) from auth.users where id in ({all_user_ids})
       and raw_user_meta_data->>'delivery_journey_run'={literal(run)}
       and email like 'journey-%@invalid.test')<>{len(ROLES)} then
     raise exception 'STOP: fixture identity/run mismatch';end if;
  if exists(select 1 from public.orders where order_id in ({order_ids})
       and (public_reference not like {literal('PAXI-JOURNEY-' + run + '%')}
            or customer_phone is distinct from ''
            or customer_email is not null)) then
     raise exception 'STOP: fixture order ownership/notification mismatch';end if;
  if exists(select 1 from public.orders o where o.order_id in ({order_ids})
       and not exists(select 1 from public.merchants m where m.merchant_id=o.merchant_id
            and m.owner_user_id in ({literal(ids['merchant_a'])},{literal(ids['merchant_b'])}))) then
     raise exception 'STOP: fixture store ownership mismatch';end if;
  if exists(select 1 from public.delivery_assignments where agent_user_id={literal(ids['courier_a'])}
       and order_id not in ({order_ids})) then raise exception 'STOP: unexpected courier assignment';end if;
end$$;
"""

    setup = f"""-- STAGING ONLY; operator verifies primary project URL and reviews exact statements.
-- Privileged SYNTHETIC setup, not a checkout/payment claim. No trigger/RLS/worker change.
begin;
set local statement_timeout='30s';
do $$begin
  if exists(select 1 from auth.users where id in ({all_user_ids}))
     or exists(select 1 from public.merchants where merchant_id in ({literal(ids['store_a'])},{literal(ids['store_b'])}))
     or exists(select 1 from public.orders where order_id in ({order_ids})) then
     raise exception 'STOP: fixture identifiers already exist';end if;
end$$;
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
 created_at,updated_at,raw_app_meta_data,raw_user_meta_data,confirmation_token,recovery_token,
 email_change_token_new,email_change)
select id,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',email,
 extensions.crypt(password,extensions.gen_salt('bf')),now(),now(),now(),
 '{{"provider":"email","providers":["email"]}}'::jsonb,
 jsonb_build_object('full_name','Synthetic Journey '||role,'username','journey_'||replace(id::text,'-',''),
  'delivery_journey_run',{literal(run)},'store_owner',store_owner),'','','',''
from (values {users}) as fixture(id,email,password,role,store_owner);
insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
select id::text,id,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),
 'email',now(),now() from auth.users where id in ({all_user_ids});
insert into public.merchants(merchant_id,owner_user_id,display_name,business_name,business_address,
 verification_status,latitude,longitude) values
 ({literal(ids['store_a'])},{literal(ids['merchant_a'])},'Synthetic Journey Store A','Synthetic Journey Store A',
  'Synthetic pickup A; not a real business','approved',6.5,3.3),
 ({literal(ids['store_b'])},{literal(ids['merchant_b'])},'Synthetic Journey Store B','Synthetic Journey Store B',
  'Synthetic pickup B; not a real business','approved',6.52,3.32);
insert into public.products(product_id,merchant_id,name,price_kobo,stock_quantity,is_active) values
 ({literal(ids['product_a'])},{literal(ids['store_a'])},'Synthetic delivery test item A',1000000,10,false),
 ({literal(ids['product_b'])},{literal(ids['store_b'])},'Synthetic delivery test item B',1000000,10,false);
insert into public.orders(order_id,public_reference,merchant_id,customer_user_id,customer_full_name,
 customer_phone,customer_email,fulfilment_method,house_address,state,lga,subtotal_kobo,total_kobo,status)
select order_id,{literal('PAXI-JOURNEY-' + run)}||suffix,store_id,customer_id,
 'Synthetic Journey Recipient','',null,'delivery',
 'Synthetic destination; not a real home','Synthetic State','Synthetic Area',1000000,1000000,'paid'
from (values {",".join("(" + literal(o['order_id']) + "::uuid," + literal(o['store_id']) + "::uuid," + literal(o['customer_id']) + "::uuid," + literal(o['reference'][len('PAXI-JOURNEY-' + run):]) + ")" for o in orders)}) x(order_id,store_id,customer_id,suffix);
insert into public.order_merchants(order_merchant_id,order_id,merchant_id,status,fulfilment_method,
 subtotal_kobo,total_kobo,commission_kobo,merchant_net_kobo)
select suborder_id,order_id,case when store_id={literal(ids['store_a'])} then {literal(ids['store_a'])} else {literal(ids['store_b'])} end,
 'paid','delivery',1000000,1000000,50000,950000
from (values {",".join("(" + literal(o['order_id']) + "::uuid," + literal(o['suborder_id']) + "::uuid," + literal(o['store_id']) + "::uuid)" for o in orders)}) x(order_id,suborder_id,store_id);
insert into public.order_items(order_id,order_merchant_id,product_id,product_name,unit_price_kobo,quantity,line_total_kobo)
select order_id,suborder_id,case when store_id={literal(ids['store_a'])} then {literal(ids['product_a'])} else {literal(ids['product_b'])} end,
 case when store_id={literal(ids['store_a'])} then 'Synthetic delivery test item A' else 'Synthetic delivery test item B' end,
 1000000,1,1000000
from (values {",".join("(" + literal(o['order_id']) + "::uuid," + literal(o['suborder_id']) + "::uuid," + literal(o['store_id']) + "::uuid)" for o in orders)}) x(order_id,suborder_id,store_id);
select 'synthetic setup only' as scope,{len(ROLES)} as fixture_users,{len(orders)} as fixture_orders,
 0 as external_notification_recipients;
commit;
"""

    detach = f"""-- Cleanup phase 1: guarded detach; no Storage metadata deletion via SQL.
begin;
set local statement_timeout='30s';
{guard()}
do $$begin
  if (select count(*) from public.courier_kyc_documents where courier_user_id={literal(ids['courier_a'])})<>3 then
    raise exception 'STOP: expected three fixture documents before detach';end if;
  if exists(select 1 from public.delivery_assignments where agent_user_id={literal(ids['courier_a'])}
      and order_id in ({order_ids}) and status not in ('assigned','accepted','in_progress','completed','cancelled')) then
    raise exception 'STOP: unexpected assignment state';end if;
end$$;
delete from public.courier_kyc_documents where courier_user_id={literal(ids['courier_a'])};
update public.courier_profiles set verification_status='draft',is_available=false,
 availability_expires_at=null,location_consent_at=null,location_revoked_at=now()
 where user_id={literal(ids['courier_a'])};
select name from storage.objects where bucket_id='courier-kyc' and owner_id={literal(ids['courier_a'])};
commit;
"""

    expiry = f"""-- SYNTHETIC isolated expiry prerequisite only. No clock/threshold/RLS change.
-- Applies solely to the dedicated {scenarios[4][4]} order; never to real confirmations.
begin;
set local statement_timeout='30s';
{guard()}
do $$begin
  if (select count(*) from public.delivery_confirmations dc
       join public.orders o on o.order_id=dc.order_id
       where o.order_id={literal(ids['order_expiry'])} and o.public_reference like {literal('PAXI-JOURNEY-' + run + '%')})<>1 then
     raise exception 'STOP: synthetic expiry confirmation precondition absent';end if;
end$$;
update public.delivery_confirmations dc set expires_at=now()-interval '1 second'
 where dc.order_id={literal(ids['order_expiry'])} and exists(
   select 1 from public.orders o where o.order_id=dc.order_id
   and o.public_reference like {literal('PAXI-JOURNEY-' + run + '%')});
commit;
"""

    cleanup = f"""-- Cleanup phase 2: only after fixture Storage API deletion succeeded.
begin;
set local statement_timeout='30s';
{guard()}
do $$begin
  if exists(select 1 from storage.objects where bucket_id='courier-kyc'
     and (owner_id={literal(ids['courier_a'])} or name like {literal(ids['courier_a'] + '/%')})) then
    raise exception 'STOP: delete fixture bytes through Storage API first';end if;
  if exists(select 1 from public.admin_audit_events where actor_user_id in ({all_user_ids})
     and not (entity_id in ({",".join(literal(ids[k]) for k in ('courier_a','order_happy','order_race_a','order_race_b','order_regen','order_expiry','order_unrelated_b'))}
       or entity_id in(select assignment_id::text from public.delivery_assignments where order_id in ({order_ids})))) then
    raise exception 'STOP: unexpected audit scope';end if;
  if exists(select 1 from public.delivery_location_pings p join public.delivery_assignments a
       on a.assignment_id=p.assignment_id where a.order_id in ({order_ids})
       and a.agent_user_id<>{literal(ids['courier_a'])})
     then raise exception 'STOP: unexpected ping owner';end if;
end$$;
delete from public.delivery_location_pings where assignment_id in
 (select assignment_id from public.delivery_assignments where order_id in ({order_ids}));
delete from public.delivery_assignments where order_id in ({order_ids});
delete from public.delivery_confirmations where order_id in ({order_ids});
delete from public.order_items where order_id in ({order_ids});
delete from public.order_merchants where order_id in ({order_ids});
delete from public.orders where order_id in ({order_ids});
delete from public.products where product_id in ({literal(ids['product_a'])},{literal(ids['product_b'])})
 and merchant_id in ({literal(ids['store_a'])},{literal(ids['store_b'])});
delete from public.merchants where merchant_id in ({literal(ids['store_a'])},{literal(ids['store_b'])})
 and owner_user_id in ({literal(ids['merchant_a'])},{literal(ids['merchant_b'])});
delete from public.admin_audit_events where actor_user_id in ({all_user_ids});
delete from public.notifications where user_id in ({all_user_ids});
delete from auth.sessions where user_id in ({all_user_ids});
delete from auth.identities where user_id in ({all_user_ids});
delete from auth.users where id in ({all_user_ids})
 and raw_user_meta_data->>'delivery_journey_run'={literal(run)};
select (select count(*) from auth.users where id in ({all_user_ids})) as users_remaining,
 (select count(*) from public.orders where order_id in ({order_ids})) as orders_remaining,
 (select count(*) from public.courier_profiles where user_id={literal(ids['courier_a'])}) as courier_profiles_remaining,
 (select count(*) from storage.objects where bucket_id='courier-kyc' and owner_id={literal(ids['courier_a'])}) as storage_objects_remaining;
commit;
"""

    outputs = {
        "fixture.json": json.dumps(manifest, indent=2) + "\n",
        "setup.sql": setup, "detach.sql": detach, "cleanup.sql": cleanup,
        "expiry-prerequisite.sql": expiry,
        "dependencies.json": json.dumps(manifest["dependencies"], indent=2) + "\n",
    }
    for name, content in outputs.items():
        target = directory / name
        target.write_text(content)
        os.chmod(target, 0o600)
    print(f"Generated {len(ROLES)} identities / {len(orders)} orders / 2 stores in {directory}; nothing executed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory")
    generate(parser.parse_args().directory)
