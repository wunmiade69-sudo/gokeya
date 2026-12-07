-- Admin operations, RBAC, location, delivery, risk and promotions.
-- ADDITIVE + backward compatible. Pending owner approval before applying.

-- 1. Expanded staff roles + permission model
alter table public.staff_roles drop constraint if exists staff_roles_role_check;
alter table public.staff_roles add constraint staff_roles_role_check
  check (role in (
    'super_admin','operations_admin','kyc_reviewer','finance_officer',
    'fulfilment_manager','support_officer','marketing_officer','read_only_analyst',
    -- legacy values preserved
    'admin','support'
  ));

create table if not exists public.staff_permissions (
  role text primary key,
  permissions jsonb not null default '[]'::jsonb,
  description text
);
insert into public.staff_permissions (role, permissions, description) values
  ('super_admin', '["*"]'::jsonb, 'Full platform access including role assignment'),
  ('operations_admin', '["users.read","merchants.read","orders.read","kyc.review","support.manage"]'::jsonb, 'Daily operations'),
  ('kyc_reviewer', '["kyc.read","kyc.review","merchants.read"]'::jsonb, 'KYC review only'),
  ('finance_officer', '["payments.read","refunds.manage","ledger.read"]'::jsonb, 'Payments and refunds'),
  ('fulfilment_manager', '["orders.read","orders.fulfil","delivery.manage","locations.read"]'::jsonb, 'Fulfilment and delivery'),
  ('support_officer', '["support.manage","users.read","orders.read"]'::jsonb, 'Customer support'),
  ('marketing_officer', '["coupons.manage","promotions.manage","referrals.read"]'::jsonb, 'Promotions'),
  ('read_only_analyst', '["analytics.read"]'::jsonb, 'Read-only analytics'),
  ('admin', '["*"]'::jsonb, 'Legacy admin'),
  ('support', '["support.manage"]'::jsonb, 'Legacy support')
on conflict (role) do nothing;
alter table public.staff_permissions enable row level security;
create policy "authenticated read permissions" on public.staff_permissions for select to authenticated using (true);

-- Role assignment: only super admin (AAL2) may assign privileged roles
create or replace function public.admin_set_staff_role(p_user_id uuid, p_role text, p_reason text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_caller uuid := auth.uid();
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'MFA required'; end if;
  if not exists (select 1 from public.staff_roles where user_id = v_caller and role in ('super_admin','admin')) then raise exception 'Not authorized'; end if;
  if p_user_id = v_caller then raise exception 'Cannot change own role'; end if;
  if p_role not in ('super_admin','operations_admin','kyc_reviewer','finance_officer','fulfilment_manager','support_officer','marketing_officer','read_only_analyst','admin','support') then raise exception 'Invalid role'; end if;
  insert into public.staff_roles(user_id, role) values (p_user_id, p_role)
  on conflict (user_id) do update set role = excluded.role;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
  values (v_caller, 'set_staff_role', 'user', p_user_id::text, jsonb_build_object('role', p_role, 'reason', p_reason));
  return true;
end; $$;
revoke execute on function public.admin_set_staff_role(uuid,text,text) from public, anon, authenticated;
grant execute on function public.admin_set_staff_role(uuid,text,text) to service_role;

-- 2. Merchant business locations
alter table public.merchants
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists location_accuracy double precision,
  add column if not exists location_verified_at timestamptz,
  add column if not exists location_status text not null default 'unverified',
  add column if not exists business_location_public boolean not null default false;

create table if not exists public.location_access_log (
  log_id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  resource_type text not null,
  resource_id uuid not null,
  purpose text,
  created_at timestamptz not null default now()
);
alter table public.location_access_log enable row level security;
create policy "staff read location log" on public.location_access_log for select to authenticated using (public.is_staff());
create policy "service role location log" on public.location_access_log for all to service_role using (true) with check (true);

create or replace function public.log_location_access(p_resource_type text, p_resource_id uuid, p_purpose text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.location_access_log(actor_user_id, resource_type, resource_id, purpose)
  values (auth.uid(), p_resource_type, p_resource_id, p_purpose);
  return true;
end; $$;
grant execute on function public.log_location_access(text,uuid,text) to authenticated, service_role;

-- 3. Order delivery coordinates
alter table public.orders
  add column if not exists delivery_latitude double precision,
  add column if not exists delivery_longitude double precision;

-- 4. Delivery agents and assignments
create table if not exists public.delivery_assignments (
  assignment_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  agent_user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'assigned' check (status in ('assigned','accepted','in_progress','completed','cancelled')),
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  accepted_at timestamptz, started_at timestamptz, ended_at timestamptz
);
alter table public.delivery_assignments enable row level security;
create policy "staff manage assignments" on public.delivery_assignments for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "agent reads own assignments" on public.delivery_assignments for select to authenticated using (agent_user_id = auth.uid());
create policy "service role assignments" on public.delivery_assignments for all to service_role using (true) with check (true);

create table if not exists public.delivery_location_pings (
  ping_id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.delivery_assignments(assignment_id) on delete cascade,
  agent_user_id uuid not null references auth.users(id) on delete restrict,
  latitude double precision not null, longitude double precision not null,
  captured_at timestamptz not null default now()
);
alter table public.delivery_location_pings enable row level security;
create policy "ops read pings" on public.delivery_location_pings for select to authenticated using (public.is_staff('fulfilment_manager') or public.is_staff('operations_admin') or public.is_staff('admin'));
create policy "agent writes own pings" on public.delivery_location_pings for insert to authenticated with check (agent_user_id = auth.uid());
create policy "service role pings" on public.delivery_location_pings for all to service_role using (true) with check (true);

create or replace function public.admin_assign_delivery(p_order_id uuid, p_agent_user_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'MFA required'; end if;
  if not (public.is_staff('fulfilment_manager') or public.is_staff('operations_admin') or public.is_staff('admin')) then raise exception 'Not authorized'; end if;
  insert into public.delivery_assignments(order_id, agent_user_id, assigned_by)
  values (p_order_id, p_agent_user_id, auth.uid()) returning assignment_id into v_id;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'assign_delivery', 'order', p_order_id::text, jsonb_build_object('agent', p_agent_user_id));
  return v_id;
end; $$;
revoke execute on function public.admin_assign_delivery(uuid,uuid) from public, anon, authenticated;
grant execute on function public.admin_assign_delivery(uuid,uuid) to service_role;

-- Agent lifecycle RPCs (agent can act only on own assignment)
create or replace function public.delivery_accept(p_assignment_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.delivery_assignments set status='accepted', accepted_at=now()
  where assignment_id=p_assignment_id and agent_user_id=auth.uid() and status='assigned';
  return found;
end; $$;
create or replace function public.delivery_start(p_assignment_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.delivery_assignments set status='in_progress', started_at=now()
  where assignment_id=p_assignment_id and agent_user_id=auth.uid() and status='accepted';
  return found;
end; $$;
create or replace function public.delivery_end(p_assignment_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.delivery_assignments set status='completed', ended_at=now()
  where assignment_id=p_assignment_id and agent_user_id=auth.uid() and status='in_progress';
  return found;
end; $$;
grant execute on function public.delivery_accept(uuid) to authenticated;
grant execute on function public.delivery_start(uuid) to authenticated;
grant execute on function public.delivery_end(uuid) to authenticated;

-- 5. Risk events
create table if not exists public.risk_events (
  event_id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  merchant_id uuid references public.merchants(merchant_id) on delete set null,
  order_id uuid references public.orders(order_id) on delete set null,
  event_type text not null,
  risk_level text not null default 'low' check (risk_level in ('low','medium','high','critical')),
  reason text not null,
  status text not null default 'open' check (status in ('open','investigating','resolved','dismissed')),
  assigned_reviewer uuid references auth.users(id) on delete set null,
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.risk_events enable row level security;
create policy "staff manage risk events" on public.risk_events for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "service role risk events" on public.risk_events for all to service_role using (true) with check (true);

-- 6. Promotion events
create table if not exists public.promotion_events (
  event_id uuid primary key default gen_random_uuid(),
  name text not null, slug text not null unique, description text,
  starts_at timestamptz not null, ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','active','paused','ended')),
  banner_url text, created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.promotion_events enable row level security;
create policy "public reads active events" on public.promotion_events for select to anon, authenticated using (status='active');
create policy "marketing manages events" on public.promotion_events for all to authenticated using (public.is_staff('marketing_officer') or public.is_staff('admin')) with check (public.is_staff('marketing_officer') or public.is_staff('admin'));

-- 7. Coupon additive fields (for full promotion config)
alter table public.merchant_coupons
  add column if not exists campaign text,
  add column if not exists funding_source text not null default 'merchant',
  add column if not exists budget_limit_kobo bigint,
  add column if not exists combinable boolean not null default false,
  add column if not exists new_customer_only boolean not null default false;

-- 8. Permissions for new RPCs
revoke execute on function public.log_location_access(text,uuid,text) from anon;
