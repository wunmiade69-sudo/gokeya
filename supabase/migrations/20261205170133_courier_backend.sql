-- GOKEYA courier backend. STAGING ONLY; no live-record backfill.
-- Timestamp fallback: installed CLI has no matching linux-arm64 binary.
-- Filename matches the verified MCP migration-history version.
-- Existing merchant OTP verification remains the only delivery authority.
begin;
create schema if not exists courier_private;
revoke all on schema courier_private from public, anon;
grant usage on schema courier_private to authenticated, service_role;

create table public.courier_profiles (
  user_id uuid primary key references public.user_profiles(user_id) on delete cascade,
  display_name text not null check(length(display_name) between 2 and 100),
  phone_number text not null check(length(phone_number) between 7 and 30),
  vehicle_type text not null check(vehicle_type in ('bicycle','motorcycle','car','van','on_foot')),
  service_area text not null check(length(service_area) between 2 and 200),
  residential_address text not null check(length(residential_address) between 5 and 500),
  identity_type text not null check(identity_type in ('national_id','passport','drivers_licence','voters_card')),
  verification_status text not null default 'draft' check(verification_status in ('draft','pending','needs_information','approved','rejected','suspended')),
  review_reason text,
  is_available boolean not null default false,
  availability_expires_at timestamptz,
  pickup_area_latitude numeric(5,2), pickup_area_longitude numeric(6,2),
  submitted_at timestamptz, reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(pickup_area_latitude between -90 and 90), check(pickup_area_longitude between -180 and 180),
  check((pickup_area_latitude is null)=(pickup_area_longitude is null))
);
create table public.courier_kyc_documents (
  document_id uuid primary key default gen_random_uuid(),
  courier_user_id uuid not null references public.courier_profiles(user_id) on delete cascade,
  document_type text not null check(document_type in ('government_id','selfie','drivers_licence')),
  file_path text not null unique,
  storage_object_id uuid not null,
  mime_type text not null,
  size_bytes bigint not null check(size_bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  unique(courier_user_id,document_type)
);
alter table public.courier_profiles enable row level security;
alter table public.courier_kyc_documents enable row level security;
revoke all on public.courier_profiles, public.courier_kyc_documents from public, anon, authenticated;
grant select on public.courier_profiles, public.courier_kyc_documents to authenticated;
grant all on public.courier_profiles, public.courier_kyc_documents to service_role;

alter table public.delivery_assignments
  add column order_merchant_id uuid references public.order_merchants(order_merchant_id) on delete restrict,
  add column merchant_id uuid references public.merchants(merchant_id) on delete restrict,
  add column courier_milestone text not null default 'assigned' check(courier_milestone in ('assigned','accepted','package_collected','on_the_way','arriving','delivered','cancelled')),
  add column collected_at timestamptz, add column on_the_way_at timestamptz, add column arriving_at timestamptz,
  add column location_consent_at timestamptz, add column location_revoked_at timestamptz,
  add column last_location_received_at timestamptz;
alter table public.delivery_location_pings
  add column accuracy double precision,
  add column received_at timestamptz not null default clock_timestamp();
create unique index courier_one_active_agent on public.delivery_assignments(agent_user_id) where status in ('assigned','accepted','in_progress');
create unique index courier_one_active_suborder on public.delivery_assignments(order_merchant_id) where order_merchant_id is not null and status in ('assigned','accepted','in_progress');
create unique index courier_one_active_legacy_order on public.delivery_assignments(order_id) where order_merchant_id is null and status in ('assigned','accepted','in_progress');
create index courier_assignments_order on public.delivery_assignments(order_id,assigned_at desc);
create index courier_assignments_merchant on public.delivery_assignments(merchant_id);
create index courier_pings_recent on public.delivery_location_pings(assignment_id,received_at desc);
create index courier_pings_retention on public.delivery_location_pings(received_at);
create index courier_directory_online on public.courier_profiles(availability_expires_at) where is_available and verification_status='approved';
create index courier_profiles_reviewer on public.courier_profiles(verification_status,submitted_at);

create function courier_private.active_user(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.user_profiles where user_id=p_user_id and account_status='active');
$$;
create function courier_private.ops() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(public.is_staff('fulfilment_manager') or public.is_staff('operations_admin') or public.is_staff('admin'),false);
$$;
create function courier_private.reviewer() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(public.is_staff('kyc_reviewer') or public.is_staff('operations_admin') or public.is_staff('admin'),false);
$$;
create function courier_private.editable() returns boolean
language sql stable security definer set search_path='' as $$
  select courier_private.active_user(auth.uid()) and exists(select 1 from public.courier_profiles where user_id=auth.uid() and verification_status in ('draft','needs_information','rejected'));
$$;
create function courier_private.approved(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select courier_private.active_user(p_user_id) and exists(select 1 from public.courier_profiles where user_id=p_user_id and verification_status='approved');
$$;
create function courier_private.live_assignment(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.delivery_assignments a join public.orders o using(order_id)
    left join public.order_merchants om on om.order_merchant_id=a.order_merchant_id
    where a.assignment_id=p_id and a.status in ('assigned','accepted','in_progress')
    and courier_private.approved(a.agent_user_id)
    and o.status in ('paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched')
    and (a.order_merchant_id is null or om.status in ('paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched')));
$$;
create function courier_private.can_view_assignment(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select courier_private.active_user(auth.uid()) and exists(select 1 from public.delivery_assignments a
    join public.orders o using(order_id) join public.merchants m on m.merchant_id=coalesce(a.merchant_id,o.merchant_id)
    where a.assignment_id=p_id and (o.customer_user_id=auth.uid() or m.owner_user_id=auth.uid() or courier_private.ops()));
$$;
create function courier_private.can_view_ping(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select courier_private.can_view_assignment(p_id) and courier_private.live_assignment(p_id)
    and exists(select 1 from public.delivery_assignments a where a.assignment_id=p_id
      and a.status in ('accepted','in_progress') and a.location_consent_at is not null
      and a.location_revoked_at is null and (a.collected_at is not null or courier_private.ops()));
$$;
create policy courier_profile_read on public.courier_profiles for select to authenticated
  using ((user_id=(select auth.uid()) and courier_private.active_user((select auth.uid()))) or courier_private.reviewer());
create policy courier_document_read on public.courier_kyc_documents for select to authenticated
  using ((courier_user_id=(select auth.uid()) and courier_private.active_user((select auth.uid()))) or courier_private.reviewer());
drop policy if exists "staff manage assignments" on public.delivery_assignments;
drop policy if exists "agent reads own assignments" on public.delivery_assignments;
create policy courier_assignment_read on public.delivery_assignments for select to authenticated
 using ((agent_user_id=(select auth.uid()) and courier_private.active_user((select auth.uid()))) or courier_private.can_view_assignment(assignment_id));
drop policy if exists "ops read pings" on public.delivery_location_pings;
drop policy if exists "agent writes own pings" on public.delivery_location_pings;
create policy courier_ping_read on public.delivery_location_pings for select to authenticated
 using (received_at>clock_timestamp()-interval '2 minutes' and captured_at>clock_timestamp()-interval '2 minutes'
   and courier_private.can_view_ping(assignment_id)
   and exists(select 1 from public.delivery_assignments a where a.assignment_id=delivery_location_pings.assignment_id and delivery_location_pings.received_at>=a.location_consent_at));
revoke all on public.delivery_assignments,public.delivery_location_pings from public,anon,authenticated;
grant select on public.delivery_assignments,public.delivery_location_pings to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('courier-kyc','courier-kyc',false,5242880,array['image/jpeg','image/png','application/pdf']);
create policy courier_storage_insert on storage.objects for insert to authenticated
 with check(bucket_id='courier-kyc' and courier_private.editable()
   and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|pdf)$')
   and owner_id=(select auth.uid())::text);
create policy courier_storage_read on storage.objects for select to authenticated
 using(bucket_id='courier-kyc' and ((split_part(name,'/',1)=(select auth.uid())::text and courier_private.active_user((select auth.uid()))) or courier_private.reviewer()));
create policy courier_storage_delete on storage.objects for delete to authenticated
 using(bucket_id='courier-kyc' and split_part(name,'/',1)=(select auth.uid())::text and courier_private.editable()
   and not exists(select 1 from public.courier_kyc_documents d where d.file_path=name));
-- Deliberately no UPDATE policy: no overwrite/upsert, even before submission.

create function courier_private.valid_documents(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select 1 from (values('government_id'),('selfie'),('drivers_licence')) required(kind)
    where (kind<>'drivers_licence' or exists(select 1 from public.courier_profiles where user_id=p_user_id and vehicle_type in ('motorcycle','car','van')))
    and not exists(select 1 from public.courier_kyc_documents d join storage.objects s on s.id=d.storage_object_id
      where d.courier_user_id=p_user_id and d.document_type=kind and s.bucket_id='courier-kyc'
      and s.name=d.file_path and s.owner_id=p_user_id::text and s.metadata->>'mimetype'=d.mime_type
      and s.metadata->>'size'=d.size_bytes::text and d.size_bytes between 1 and 5242880
      and d.mime_type in ('image/jpeg','image/png','application/pdf')
      and (kind<>'selfie' or d.mime_type in ('image/jpeg','image/png'))));
$$;
create function public.courier_save_profile(p_display_name text,p_phone_number text,p_vehicle_type text,p_service_area text,p_residential_address text,p_identity_type text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.courier_profiles;
begin
  if not courier_private.active_user(auth.uid()) then raise exception 'Active sign in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('courier-profile:'||auth.uid()::text,0));
  select * into v from public.courier_profiles where user_id=auth.uid() for update;
  if found and v.verification_status not in ('draft','needs_information','rejected') then raise exception 'Profile is locked for review'; end if;
  insert into public.courier_profiles(user_id,display_name,phone_number,vehicle_type,service_area,residential_address,identity_type)
    values(auth.uid(),trim(p_display_name),trim(p_phone_number),p_vehicle_type,trim(p_service_area),trim(p_residential_address),p_identity_type)
    on conflict(user_id) do update set display_name=excluded.display_name,phone_number=excluded.phone_number,vehicle_type=excluded.vehicle_type,
      service_area=excluded.service_area,residential_address=excluded.residential_address,identity_type=excluded.identity_type,updated_at=now()
    returning * into v;
  return to_jsonb(v)-'pickup_area_latitude'-'pickup_area_longitude';
end; $$;
create function public.courier_attach_document(p_document_type text,p_file_path text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v storage.objects; d public.courier_kyc_documents; n bigint;
begin
  perform 1 from public.courier_profiles where user_id=auth.uid() for update;
  if not courier_private.editable() then raise exception 'Profile is not editable'; end if;
  if p_document_type is null or p_document_type not in ('government_id','selfie','drivers_licence') then raise exception 'Invalid document type'; end if;
  if p_file_path is null or p_file_path !~ ('^'||auth.uid()::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|pdf)$') then raise exception 'Invalid document path'; end if;
  select * into v from storage.objects where bucket_id='courier-kyc' and name=p_file_path and owner_id=auth.uid()::text for share;
  if not found or coalesce(v.metadata->>'size','') !~ '^[0-9]{1,8}$' then raise exception 'Upload metadata is incomplete'; end if;
  n:=(v.metadata->>'size')::bigint;
  if n not between 1 and 5242880 or coalesce(v.metadata->>'mimetype','') not in ('image/jpeg','image/png','application/pdf')
    or (p_document_type='selfie' and v.metadata->>'mimetype' not in ('image/jpeg','image/png'))
    or not ((v.metadata->>'mimetype'='image/jpeg' and p_file_path ~ '\.(jpg|jpeg)$') or (v.metadata->>'mimetype'='image/png' and p_file_path ~ '\.png$') or (v.metadata->>'mimetype'='application/pdf' and p_file_path ~ '\.pdf$')) then raise exception 'Invalid document size or MIME type'; end if;
  insert into public.courier_kyc_documents(courier_user_id,document_type,file_path,storage_object_id,mime_type,size_bytes)
    values(auth.uid(),p_document_type,p_file_path,v.id,v.metadata->>'mimetype',n)
    on conflict(courier_user_id,document_type) do update set file_path=excluded.file_path,storage_object_id=excluded.storage_object_id,mime_type=excluded.mime_type,size_bytes=excluded.size_bytes,created_at=now()
    returning * into d;
  return to_jsonb(d);
end; $$;
create function public.courier_submit_kyc() returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.courier_profiles where user_id=auth.uid() for update;
  if not courier_private.editable() then raise exception 'Profile is not editable'; end if;
  if not courier_private.valid_documents(auth.uid()) then raise exception 'Government ID, selfie and motor vehicle licence where applicable are required'; end if;
  update public.courier_profiles set verification_status='pending',submitted_at=now(),review_reason=null,is_available=false,availability_expires_at=null,updated_at=now() where user_id=auth.uid();
  return true;
end; $$;
create function public.admin_review_courier(p_user_id uuid,p_status text,p_reason text default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare v public.courier_profiles;
begin
  if not courier_private.reviewer() or p_user_id=auth.uid() then raise exception 'Not authorized'; end if;
  select * into v from public.courier_profiles where user_id=p_user_id for update;
  if not found or p_status is null or not ((v.verification_status='pending' and p_status in ('approved','needs_information','rejected')) or (v.verification_status='approved' and p_status='suspended')) then raise exception 'Invalid review transition'; end if;
  if p_status<>'approved' and nullif(trim(p_reason),'') is null then raise exception 'Review reason required'; end if;
  if length(p_reason)>1000 then raise exception 'Review reason too long'; end if;
  if p_status='approved' and (not courier_private.active_user(p_user_id) or not courier_private.valid_documents(p_user_id)) then raise exception 'Valid documents and active account required'; end if;
  update public.courier_profiles set verification_status=p_status,review_reason=nullif(trim(p_reason),''),reviewed_at=now(),reviewed_by=auth.uid(),is_available=false,availability_expires_at=null,updated_at=now() where user_id=p_user_id;
  if p_status='suspended' then
    update public.delivery_assignments set location_revoked_at=clock_timestamp() where agent_user_id=p_user_id and status in ('assigned','accepted','in_progress');
  end if;
  insert into public.admin_audit_events(actor_user_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'courier_review','courier',p_user_id::text,jsonb_build_object('previous_status',v.verification_status,'status',p_status));
  return true;
end; $$;
create function public.courier_set_availability(p_available boolean,p_latitude double precision default null,p_longitude double precision default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.courier_profiles where user_id=auth.uid() for update;
  if not found then raise exception 'Courier profile required'; end if;
  if p_available is null then raise exception 'Availability required'; end if;
  if p_available then
    if not courier_private.approved(auth.uid()) then raise exception 'Approved active courier required'; end if;
    if (p_latitude is null)<>(p_longitude is null) or (p_latitude is not null and not(p_latitude between -90 and 90 and p_longitude between -180 and 180)) then raise exception 'Invalid pickup area'; end if;
  end if;
  update public.courier_profiles set is_available=p_available,availability_expires_at=case when p_available then clock_timestamp()+interval '30 minutes' end,
    pickup_area_latitude=case when p_available then round(p_latitude::numeric,2) end,
    pickup_area_longitude=case when p_available then round(p_longitude::numeric,2) end,updated_at=now() where user_id=auth.uid();
  return true;
end; $$;
create function public.merchant_find_couriers(p_merchant_id uuid,p_query text default '',p_nearby_only boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.merchants; result jsonb;
begin
  select * into m from public.merchants where merchant_id=p_merchant_id;
  if not courier_private.active_user(auth.uid()) or m.merchant_id is null or not(m.owner_user_id=auth.uid() or courier_private.ops()) then raise exception 'Not authorized'; end if;
  if length(p_query)>100 then raise exception 'Search too long'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
    select c.user_id,c.display_name,c.vehicle_type,c.service_area,
      case when m.latitude between -90 and 90 and m.longitude between -180 and 180 and c.pickup_area_latitude is not null
        then round((6371.0*2*asin(sqrt(least(1.0,power(sin(radians((c.pickup_area_latitude-m.latitude)/2)),2)+cos(radians(m.latitude))*cos(radians(c.pickup_area_latitude::float8))*power(sin(radians((c.pickup_area_longitude-m.longitude)/2)),2)))))::numeric,1) end distance_km,
      c.availability_expires_at
    from public.courier_profiles c where c.verification_status='approved' and courier_private.active_user(c.user_id)
      and c.is_available and c.availability_expires_at>statement_timestamp()
      and (coalesce(p_query,'')='' or c.display_name ilike '%'||p_query||'%' or c.service_area ilike '%'||p_query||'%')
      and not exists(select 1 from public.delivery_assignments a where a.agent_user_id=c.user_id and a.status in ('assigned','accepted','in_progress'))
    order by c.display_name,c.user_id limit 100
  ) x where not coalesce(p_nearby_only,false) or x.distance_km<=50;
  return result;
end; $$;
create function public.merchant_assign_courier(p_order_id uuid,p_agent_user_id uuid,p_order_merchant_id uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare o public.orders; om public.order_merchants; c public.courier_profiles; m uuid; n integer; v uuid;
begin
  if not courier_private.active_user(auth.uid()) then raise exception 'Not authorized'; end if;
  -- Every assignment path uses the same lock order: parent order, then courier.
  select * into o from public.orders where order_id=p_order_id for update;
  if not found then raise exception 'Shipment unavailable'; end if;
  if p_order_merchant_id is not null then
    select s.* into om from public.order_merchants s where s.order_merchant_id=p_order_merchant_id and s.order_id=o.order_id for update;
    if not found then raise exception 'Shipment unavailable'; end if;
  else
    select count(*) into n from public.order_merchants s join public.merchants mm using(merchant_id) where s.order_id=o.order_id and (mm.owner_user_id=auth.uid() or courier_private.ops());
    if n>1 then raise exception 'Select an explicit merchant shipment'; end if;
    if n=1 then select s.* into om from public.order_merchants s join public.merchants mm using(merchant_id) where s.order_id=o.order_id and (mm.owner_user_id=auth.uid() or courier_private.ops()) for update of s;
    elsif exists(select 1 from public.order_merchants where order_id=o.order_id) then raise exception 'Shipment unavailable'; end if;
  end if;
  m:=coalesce(om.merchant_id,o.merchant_id);
  if not exists(select 1 from public.merchants where merchant_id=m and (owner_user_id=auth.uid() or courier_private.ops())) then raise exception 'Shipment unavailable'; end if;
  if o.status not in ('paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched')
    or coalesce(om.status,o.status) not in ('paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched')
    or coalesce(om.fulfilment_method,o.fulfilment_method)<>'delivery' then raise exception 'Shipment is not deliverable'; end if;
  select * into c from public.courier_profiles where user_id=p_agent_user_id for update;
  if not found or not courier_private.approved(p_agent_user_id) or not c.is_available or c.availability_expires_at is null or c.availability_expires_at<=clock_timestamp() then raise exception 'Courier is not available'; end if;
  if exists(select 1 from public.delivery_assignments a where a.status in ('assigned','accepted','in_progress')
    and (a.agent_user_id=p_agent_user_id or (a.order_id=o.order_id and (a.order_merchant_id is null or om.order_merchant_id is null or a.order_merchant_id=om.order_merchant_id)))) then raise exception 'Courier or shipment already assigned'; end if;
  insert into public.delivery_assignments(order_id,order_merchant_id,merchant_id,agent_user_id,assigned_by)
    values(o.order_id,om.order_merchant_id,m,p_agent_user_id,auth.uid()) returning assignment_id into v;
  insert into public.admin_audit_events(actor_user_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'courier_assigned','delivery_assignment',v::text,'{}');
  return v;
end; $$;
create or replace function public.admin_assign_delivery(p_order_id uuid,p_agent_user_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if not courier_private.ops() then raise exception 'Not authorized'; end if;
  return public.merchant_assign_courier(p_order_id,p_agent_user_id,null);
end; $$;
create function public.courier_update_milestone(p_assignment_id uuid,p_milestone text) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.delivery_assignments; o public.orders; s text; previous text;
begin
  select * into a from public.delivery_assignments where assignment_id=p_assignment_id;
  if not found or a.agent_user_id is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  select * into o from public.orders where order_id=a.order_id for update;
  select * into a from public.delivery_assignments where assignment_id=p_assignment_id for update;
  if not courier_private.live_assignment(a.assignment_id) then raise exception 'Assignment is inactive'; end if;
  if p_milestone is null or not ((a.courier_milestone='assigned' and p_milestone='accepted') or (a.courier_milestone='accepted' and p_milestone='package_collected') or (a.courier_milestone='package_collected' and p_milestone='on_the_way') or (a.courier_milestone='on_the_way' and p_milestone='arriving')) then raise exception 'Invalid milestone transition'; end if;
  if p_milestone='package_collected' then
    s:=o.status;
    if a.order_merchant_id is not null then select status into s from public.order_merchants where order_merchant_id=a.order_merchant_id for update; end if;
    if s not in ('ready_for_delivery','out_for_delivery','dispatched') then raise exception 'Package is not ready for collection'; end if;
    if a.order_merchant_id is not null then update public.order_merchants set status=case when status='dispatched' then status else 'out_for_delivery' end,updated_at=now() where order_merchant_id=a.order_merchant_id; end if;
    if a.order_merchant_id is null or not exists(select 1 from public.order_merchants where order_id=a.order_id and status not in ('out_for_delivery','dispatched','delivered','cancelled','refunded')) then
      if o.status not in ('out_for_delivery','dispatched') then
        update public.orders set status='out_for_delivery',updated_at=now() where order_id=a.order_id;
        insert into public.order_status_events(order_id,actor_user_id,previous_status,next_status,reason) values(a.order_id,auth.uid(),o.status,'out_for_delivery','Courier package collection');
      end if;
    end if;
  end if;
  update public.delivery_assignments set courier_milestone=p_milestone,status=case when p_milestone='accepted' then 'accepted' else 'in_progress' end,
    accepted_at=case when p_milestone='accepted' then clock_timestamp() else accepted_at end,
    started_at=case when p_milestone='package_collected' then clock_timestamp() else started_at end,
    collected_at=case when p_milestone='package_collected' then clock_timestamp() else collected_at end,
    on_the_way_at=case when p_milestone='on_the_way' then clock_timestamp() else on_the_way_at end,
    arriving_at=case when p_milestone='arriving' then clock_timestamp() else arriving_at end
    where assignment_id=a.assignment_id;
  return true;
end; $$;
create or replace function public.delivery_accept(p_assignment_id uuid) returns boolean
language sql security definer set search_path='' as $$ select public.courier_update_milestone(p_assignment_id,'accepted'); $$;
create or replace function public.delivery_start(p_assignment_id uuid) returns boolean
language sql security definer set search_path='' as $$ select public.courier_update_milestone(p_assignment_id,'package_collected'); $$;
create or replace function public.delivery_end(p_assignment_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not courier_private.active_user(auth.uid()) or not exists(select 1 from public.delivery_assignments where assignment_id=p_assignment_id and agent_user_id=auth.uid()) then raise exception 'Not authorized'; end if;
  -- Completion is performed by the terminal trigger following verified merchant OTP.
  if not exists(select 1 from public.delivery_assignments a join public.delivery_confirmations dc using(order_id) where a.assignment_id=p_assignment_id and a.status='completed' and dc.status='confirmed') then raise exception 'Merchant verified delivery is required'; end if;
  return true;
end; $$;
create function public.courier_set_tracking(p_assignment_id uuid,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.delivery_assignments;
begin
  select * into a from public.delivery_assignments where assignment_id=p_assignment_id for update;
  if not found or a.agent_user_id is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  if p_enabled is null then raise exception 'Consent choice required'; end if;
  if p_enabled and (a.status not in ('accepted','in_progress') or not courier_private.live_assignment(a.assignment_id)) then raise exception 'Active accepted assignment required'; end if;
  update public.delivery_assignments set location_consent_at=case when p_enabled then clock_timestamp() else location_consent_at end,
    location_revoked_at=case when p_enabled then null else clock_timestamp() end where assignment_id=a.assignment_id;
  return true;
end; $$;
create function public.courier_record_location(p_assignment_id uuid,p_latitude double precision,p_longitude double precision,p_accuracy double precision,p_captured_at timestamptz) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.delivery_assignments; t timestamptz:=clock_timestamp();
begin
  select * into a from public.delivery_assignments where assignment_id=p_assignment_id for update;
  if not found or a.agent_user_id is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  if a.status not in ('accepted','in_progress') or not courier_private.live_assignment(a.assignment_id) or a.location_consent_at is null or a.location_revoked_at is not null then raise exception 'Location sharing is inactive'; end if;
  if p_latitude is null or p_longitude is null or p_accuracy is null or p_captured_at is null
    or not(p_latitude between -90 and 90 and p_longitude between -180 and 180 and p_accuracy between 0 and 5000)
    or p_captured_at<t-interval '2 minutes' or p_captured_at>t+interval '30 seconds'
    or p_captured_at<a.location_consent_at-interval '1 second' then raise exception 'Invalid location sample'; end if;
  if a.last_location_received_at is not null and a.last_location_received_at>t-interval '5 seconds' then raise exception 'Location rate limit'; end if;
  if exists(select 1 from public.delivery_location_pings where assignment_id=a.assignment_id and captured_at>=p_captured_at) then raise exception 'Location sample must advance'; end if;
  insert into public.delivery_location_pings(assignment_id,agent_user_id,latitude,longitude,accuracy,captured_at,received_at)
    values(a.assignment_id,auth.uid(),p_latitude,p_longitude,p_accuracy,p_captured_at,t);
  update public.delivery_assignments set last_location_received_at=t where assignment_id=a.assignment_id;
  return true;
end; $$;
create function public.courier_get_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p jsonb; d jsonb; j jsonb;
begin
  if not courier_private.active_user(auth.uid()) then raise exception 'Active sign in required'; end if;
  select to_jsonb(c)-'pickup_area_latitude'-'pickup_area_longitude' into p from public.courier_profiles c where user_id=auth.uid();
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into d from public.courier_kyc_documents x where courier_user_id=auth.uid();
  select coalesce(jsonb_agg(to_jsonb(x) order by x.assigned_at desc),'[]') into j from (
    select a.assignment_id,a.order_id,o.public_reference,a.status,a.courier_milestone,m.display_name merchant_name,
      case when courier_private.live_assignment(a.assignment_id) then m.business_address end pickup_address,
      case when courier_private.live_assignment(a.assignment_id) and a.status in ('accepted','in_progress') then o.house_address end delivery_address,
      case when courier_private.live_assignment(a.assignment_id) then concat_ws(', ',o.lga,o.state) end delivery_area,
      case when courier_private.live_assignment(a.assignment_id) and a.status in ('accepted','in_progress') then o.customer_full_name end customer_name,
      case when courier_private.live_assignment(a.assignment_id) and a.status in ('accepted','in_progress') then o.customer_phone end customer_phone,
      coalesce(om.status,o.status) order_status,a.assigned_at,a.accepted_at,a.started_at,a.collected_at,a.on_the_way_at,a.arriving_at,a.ended_at,a.location_consent_at,a.location_revoked_at
    from public.delivery_assignments a join public.orders o using(order_id)
      join public.merchants m on m.merchant_id=coalesce(a.merchant_id,o.merchant_id)
      left join public.order_merchants om on om.order_merchant_id=a.order_merchant_id
    where a.agent_user_id=auth.uid() order by a.assigned_at desc limit 50
  )x;
  return jsonb_build_object('profile',p,'documents',d,'jobs',j);
end; $$;
create function public.get_delivery_tracking(p_order_id uuid default null,p_public_reference text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; a record; result jsonb:='[]'; loc jsonb; trail jsonb; state text; latest timestamptz;
begin
  if not courier_private.active_user(auth.uid()) then raise exception 'Not authorized'; end if;
  select * into o from public.orders where (p_order_id is not null and order_id=p_order_id) or (p_order_id is null and p_public_reference is not null and public_reference=p_public_reference);
  if not found or (p_public_reference is not null and o.public_reference<>p_public_reference) or not coalesce((o.customer_user_id=auth.uid() or courier_private.ops() or exists(select 1 from public.merchants m where m.owner_user_id=auth.uid() and ((not exists(select 1 from public.order_merchants where order_id=o.order_id) and m.merchant_id=o.merchant_id) or exists(select 1 from public.order_merchants om where om.order_id=o.order_id and om.merchant_id=m.merchant_id)))),false) then raise exception 'Not authorized'; end if;
  for a in select da.*,m.display_name merchant_name,c.display_name courier_name from public.delivery_assignments da
    join public.merchants m on m.merchant_id=coalesce(da.merchant_id,o.merchant_id)
    left join public.courier_profiles c on c.user_id=da.agent_user_id
    where da.order_id=o.order_id and (o.customer_user_id=auth.uid() or courier_private.ops() or m.owner_user_id=auth.uid()) order by da.assigned_at desc limit 100
  loop
    loc:=null; trail:='[]';
    if not courier_private.live_assignment(a.assignment_id) then state:='inactive';
    elsif a.location_consent_at is null or a.location_revoked_at is not null then state:='not_shared';
    elsif a.collected_at is null and not courier_private.ops() then state:='awaiting_collection';
    else
      select jsonb_build_object('latitude',p.latitude,'longitude',p.longitude,'accuracy',p.accuracy,'captured_at',p.captured_at),p.captured_at
        into loc,latest from public.delivery_location_pings p where p.assignment_id=a.assignment_id
          and p.received_at>=a.location_consent_at and p.captured_at>=a.location_consent_at-interval '1 second'
        order by p.received_at desc limit 1;
      if loc is null or latest<statement_timestamp()-interval '2 minutes' then state:='stale';loc:=null;
      else
        state:='live';
        select coalesce(jsonb_agg(x.sample order by x.captured_at),'[]') into trail from (
          select jsonb_build_object('latitude',p.latitude,'longitude',p.longitude,'accuracy',p.accuracy,'captured_at',p.captured_at) sample,p.captured_at
          from public.delivery_location_pings p where p.assignment_id=a.assignment_id and p.received_at>=a.location_consent_at
            and p.captured_at>=greatest(statement_timestamp()-interval '30 minutes',a.location_consent_at-interval '1 second')
          order by p.captured_at desc limit 30)x;
      end if;
    end if;
    result:=result||jsonb_build_array(jsonb_build_object('assignment_id',a.assignment_id,'order_id',o.order_id,'public_reference',o.public_reference,
      'merchant_name',a.merchant_name,'courier_name',a.courier_name,'courier_milestone',a.courier_milestone,'status',a.status,
      'assigned_at',a.assigned_at,'accepted_at',a.accepted_at,'collected_at',a.collected_at,'on_the_way_at',a.on_the_way_at,'arriving_at',a.arriving_at,'ended_at',a.ended_at,
      'location_state',state,'trail',trail,'location',loc));
  end loop;
  return result;
end; $$;

create function courier_private.terminate_shipments() returns trigger
language plpgsql security definer set search_path='' as $$
declare verified boolean;
begin
  if new.status not in ('delivered','cancelled','refunded','payment_failed','delivery_failed') then return new; end if;
  verified:=new.status='delivered' and exists(select 1 from public.delivery_confirmations where order_id=new.order_id and status='confirmed' and confirmed_at is not null);
  if tg_table_name='orders' then
    update public.delivery_assignments set status=case when verified then 'completed' else 'cancelled' end,
      courier_milestone=case when verified then 'delivered' else 'cancelled' end,ended_at=clock_timestamp(),location_revoked_at=clock_timestamp()
      where order_id=new.order_id and status in ('assigned','accepted','in_progress');
  else
    update public.delivery_assignments set status=case when verified then 'completed' else 'cancelled' end,
      courier_milestone=case when verified then 'delivered' else 'cancelled' end,ended_at=clock_timestamp(),location_revoked_at=clock_timestamp()
      where order_merchant_id=new.order_merchant_id and status in ('assigned','accepted','in_progress');
  end if;
  return new;
end; $$;
create trigger courier_order_terminal after update of status on public.orders for each row when(old.status is distinct from new.status) execute function courier_private.terminate_shipments();
create trigger courier_suborder_terminal after update of status on public.order_merchants for each row when(old.status is distinct from new.status) execute function courier_private.terminate_shipments();
create function public.courier_cleanup_locations() returns bigint
language plpgsql security definer set search_path='' as $$
declare n bigint;
begin
  delete from public.delivery_location_pings where received_at<clock_timestamp()-interval '24 hours';
  get diagnostics n=row_count; return n;
end; $$;

-- Explicit allowlist, never inherited PUBLIC execution on privileged functions.
do $$ declare f record; begin
  for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='courier_private' loop
    execute format('revoke all on function %s from public,anon,authenticated',f.signature);
    execute format('grant execute on function %s to service_role',f.signature);
  end loop;
  for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in
    ('courier_save_profile','courier_attach_document','courier_submit_kyc','courier_get_workspace','courier_set_availability','merchant_find_couriers','merchant_assign_courier','courier_update_milestone','courier_set_tracking','courier_record_location','get_delivery_tracking','admin_review_courier','admin_assign_delivery','delivery_accept','delivery_start','delivery_end') loop
    execute format('revoke all on function %s from public,anon,authenticated',f.signature);
    execute format('grant execute on function %s to authenticated,service_role',f.signature);
  end loop;
end; $$;
grant execute on function courier_private.active_user(uuid),courier_private.reviewer(),courier_private.editable(),courier_private.can_view_assignment(uuid),courier_private.can_view_ping(uuid) to authenticated;
revoke all on function public.courier_cleanup_locations() from public,anon,authenticated;
grant execute on function public.courier_cleanup_locations() to service_role;
-- pg_cron is NOT installed on staging. Operations must invoke the service-only
-- cleanup at least hourly (no duplicate scheduler created by this migration).
notify pgrst,'reload schema';
commit;
