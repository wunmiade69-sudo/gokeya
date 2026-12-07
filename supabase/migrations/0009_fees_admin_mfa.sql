-- Configurable merchant fees and MFA-gated staff operations.
-- Fee values are stored as basis points plus a fixed NGN-kobo amount per sold unit.

create table if not exists public.merchant_fee_rules (
  merchant_fee_rule_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null unique references public.merchants(merchant_id) on delete cascade,
  fee_bps integer not null default 0 check (fee_bps between 0 and 10000),
  fee_kobo_per_unit bigint not null default 0 check (fee_kobo_per_unit >= 0),
  effective_from timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.product_fee_rules (
  product_fee_rule_id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products(product_id) on delete cascade,
  fee_bps integer not null check (fee_bps between 0 and 10000),
  fee_kobo_per_unit bigint not null default 0 check (fee_kobo_per_unit >= 0),
  effective_from timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_events (
  admin_audit_event_id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.merchant_fee_rules enable row level security;
alter table public.product_fee_rules enable row level security;
alter table public.admin_audit_events enable row level security;

create policy "merchant owners read own fee rule"
  on public.merchant_fee_rules for select to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = merchant_fee_rules.merchant_id and m.owner_user_id = auth.uid()));

create policy "merchant owners read own product fee rule"
  on public.product_fee_rules for select to authenticated
  using (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id where p.product_id = product_fee_rules.product_id and m.owner_user_id = auth.uid()));

create or replace function public.is_staff(required_role text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (auth.jwt() ->> 'aal') = 'aal2'
    and exists (
      select 1 from public.staff_roles sr
      join public.user_profiles up on up.user_id = sr.user_id
      where sr.user_id = auth.uid()
        and up.account_status = 'active'
        and (required_role is null or sr.role = required_role or sr.role = 'admin')
    );
$$;

create or replace function public.admin_list_fee_rules(p_search text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'admin MFA required'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select m.merchant_id, m.business_name, m.display_name,
      coalesce(mfr.fee_bps, 0) as merchant_fee_bps,
      coalesce(mfr.fee_kobo_per_unit, 0) as merchant_fee_kobo_per_unit,
      coalesce((select json_agg(json_build_object(
        'product_id', p.product_id,
        'product_name', p.name,
        'fee_bps', pfr.fee_bps,
        'fee_kobo_per_unit', pfr.fee_kobo_per_unit
      ) order by p.name) from public.products p join public.product_fee_rules pfr on pfr.product_id = p.product_id where p.merchant_id = m.merchant_id), '[]'::json) as product_overrides
    from public.merchants m left join public.merchant_fee_rules mfr on mfr.merchant_id = m.merchant_id
    where p_search = '' or m.merchant_id::text ilike '%' || p_search || '%' or m.business_name ilike '%' || p_search || '%'
    order by m.business_name limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.admin_set_merchant_fee(p_merchant_id uuid, p_fee_bps integer, p_fee_kobo_per_unit bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_fee_bps not between 0 and 10000 or p_fee_kobo_per_unit < 0 then raise exception 'invalid fee'; end if;
  insert into public.merchant_fee_rules(merchant_id, fee_bps, fee_kobo_per_unit, updated_by, updated_at)
  values (p_merchant_id, p_fee_bps, p_fee_kobo_per_unit, auth.uid(), now())
  on conflict (merchant_id) do update set fee_bps = excluded.fee_bps, fee_kobo_per_unit = excluded.fee_kobo_per_unit, updated_by = excluded.updated_by, updated_at = now();
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(), 'set_merchant_fee', 'merchant', p_merchant_id::text, jsonb_build_object('fee_bps', p_fee_bps, 'fee_kobo_per_unit', p_fee_kobo_per_unit));
  return true;
end;
$$;

create or replace function public.admin_set_product_fee(p_product_id uuid, p_fee_bps integer, p_fee_kobo_per_unit bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_fee_bps not between 0 and 10000 or p_fee_kobo_per_unit < 0 then raise exception 'invalid fee'; end if;
  insert into public.product_fee_rules(product_id, fee_bps, fee_kobo_per_unit, updated_by, updated_at)
  values (p_product_id, p_fee_bps, p_fee_kobo_per_unit, auth.uid(), now())
  on conflict (product_id) do update set fee_bps = excluded.fee_bps, fee_kobo_per_unit = excluded.fee_kobo_per_unit, updated_by = excluded.updated_by, updated_at = now();
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(), 'set_product_fee', 'product', p_product_id::text, jsonb_build_object('fee_bps', p_fee_bps, 'fee_kobo_per_unit', p_fee_kobo_per_unit));
  return true;
end;
$$;

create or replace function public.admin_list_transactions(p_search text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'admin MFA required'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select o.order_id, o.public_reference, o.merchant_id, o.customer_full_name, o.customer_phone, o.fulfilment_method, o.subtotal_kobo, o.paxi_fee_kobo, o.delivery_fee_kobo, o.total_kobo, o.currency, o.status, o.created_at, p.provider, p.provider_reference, p.status as payment_status
    from public.orders o left join public.payment_intents p on p.order_id = o.order_id
    where p_search = '' or o.public_reference ilike '%' || p_search || '%' or o.order_id::text ilike '%' || p_search || '%' or o.merchant_id::text ilike '%' || p_search || '%'
    order by o.created_at desc limit 100
  ) rows), '[]'::json);
end;
$$;
