-- Merchant verification and admin operations foundation.
-- Sensitive identity fields are only accessible to the merchant owner and authorized KYC staff.

create table if not exists public.staff_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'kyc_reviewer', 'support')),
  created_at timestamptz not null default now()
);

create or replace function public.is_staff(required_role text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_roles
    where user_id = auth.uid()
      and (required_role is null or role = required_role or role = 'admin')
  );
$$;

create table if not exists public.merchants (
  merchant_id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete restrict,
  business_name text not null default '',
  display_name text not null default '',
  category text not null default 'mixed_retail',
  business_phone text not null default '',
  business_address text not null default '',
  state text not null default '',
  lga text not null default '',
  verification_status text not null default 'draft'
    check (verification_status in ('draft', 'submitted', 'needs_more_information', 'under_review', 'approved', 'rejected', 'suspended', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kyc_cases (
  kyc_case_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null unique references public.merchants(merchant_id) on delete cascade,
  full_name text not null,
  phone_number text not null,
  email text not null,
  nin text,
  identity_type text,
  identity_reference text,
  residential_address text not null,
  business_motive text not null,
  product_source text not null,
  source_details text not null,
  shipping_plan text not null,
  fulfilment_time text not null,
  returns_plan text not null,
  review_notes text,
  decision_reason text,
  reviewed_by uuid references auth.users(id),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  next_review_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kyc_messages (
  kyc_message_id uuid primary key default gen_random_uuid(),
  kyc_case_id uuid not null references public.kyc_cases(kyc_case_id) on delete cascade,
  sender_user_id uuid not null references auth.users(id) on delete restrict,
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.staff_roles enable row level security;
alter table public.merchants enable row level security;
alter table public.kyc_cases enable row level security;
alter table public.kyc_messages enable row level security;

create policy "staff can read their own role"
  on public.staff_roles for select to authenticated
  using (user_id = auth.uid());

create policy "owners can read their merchant"
  on public.merchants for select to authenticated
  using (owner_user_id = auth.uid() or public.is_staff());

create policy "owners can create their merchant"
  on public.merchants for insert to authenticated
  with check (owner_user_id = auth.uid());

create policy "owners can update draft merchant"
  on public.merchants for update to authenticated
  using (owner_user_id = auth.uid() and verification_status in ('draft', 'needs_more_information'))
  with check (owner_user_id = auth.uid());

create policy "staff can update merchant verification"
  on public.merchants for update to authenticated
  using (public.is_staff('kyc_reviewer'))
  with check (public.is_staff('kyc_reviewer'));

create policy "owners can read their kyc case"
  on public.kyc_cases for select to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = public.kyc_cases.merchant_id and m.owner_user_id = auth.uid()) or public.is_staff('kyc_reviewer'));

create policy "owners can create their kyc case"
  on public.kyc_cases for insert to authenticated
  with check (exists (select 1 from public.merchants m where m.merchant_id = public.kyc_cases.merchant_id and m.owner_user_id = auth.uid()));

create policy "owners can update an editable kyc case"
  on public.kyc_cases for update to authenticated
  using (
    exists (select 1 from public.merchants m where m.merchant_id = public.kyc_cases.merchant_id and m.owner_user_id = auth.uid())
    and (
      public.kyc_cases.reviewed_at is null
      or public.kyc_cases.verification_status = 'needs_more_information'
    )
  )
  with check (exists (select 1 from public.merchants m where m.merchant_id = public.kyc_cases.merchant_id and m.owner_user_id = auth.uid()));

create policy "reviewers can update kyc cases"
  on public.kyc_cases for update to authenticated
  using (public.is_staff('kyc_reviewer'))
  with check (public.is_staff('kyc_reviewer'));

create policy "participants can read kyc messages"
  on public.kyc_messages for select to authenticated
  using (
    sender_user_id = auth.uid()
    or exists (
      select 1 from public.kyc_cases k
      join public.merchants m on m.merchant_id = k.merchant_id
      where k.kyc_case_id = public.kyc_messages.kyc_case_id and m.owner_user_id = auth.uid()
    )
    or public.is_staff('kyc_reviewer')
  );

create policy "participants can send kyc messages"
  on public.kyc_messages for insert to authenticated
  with check (
    sender_user_id = auth.uid()
    and (
      -- Owner can send messages
      exists (select 1 from public.kyc_cases k
        join public.merchants m on m.merchant_id = k.merchant_id
        where k.kyc_case_id = kyc_messages.kyc_case_id and m.owner_user_id = auth.uid())
      or
      -- Reviewer can send messages
      public.is_staff('kyc_reviewer')
    )
  );

create or replace function public.admin_metrics()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  if not public.is_staff() then
    raise exception 'not authorized';
  end if;
  select json_build_object(
    'total_users', (select count(*) from public.user_profiles),
    'active_users', (select count(*) from public.user_profiles where account_status = 'active'),
    'total_merchants', (select count(*) from public.merchants),
    'approved_merchants', (select count(*) from public.merchants where verification_status = 'approved'),
    'pending_kyc', (select count(*) from public.merchants where verification_status in ('submitted', 'under_review', 'needs_more_information')),
    'suspended_merchants', (select count(*) from public.merchants where verification_status = 'suspended')
  ) into result;
  return result;
end;
$$;
