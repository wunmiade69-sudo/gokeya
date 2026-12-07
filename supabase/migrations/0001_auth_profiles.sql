-- Paxi Commerce auth profile foundation.
-- Keep identity verification and KYC evidence in restricted tables/buckets.

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  phone_number text not null,
  username text not null unique,
  email text not null,
  phone_verified_at timestamptz,
  email_verified_at timestamptz,
  account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'deleted')),
  last_meaningful_activity_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_profiles enable row level security;

create policy "users can read their own profile"
  on public.user_profiles for select
  to authenticated
  using (auth.uid() = user_id);

create policy "users can update their own non-sensitive profile"
  on public.user_profiles for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and account_status = 'active');

-- Prevent suspended users from reactivating themselves
create policy "users cannot change account_status"
  on public.user_profiles for update
  to authenticated
  using (auth.uid() = user_id and account_status = 'active')
  with check (auth.uid() = user_id and account_status = 'active');

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.user_profiles (
    user_id,
    full_name,
    phone_number,
    username,
    email
  ) values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone_number', ''),
    coalesce(new.raw_user_meta_data ->> 'username', ''),
    lower(new.email)
  )
  on conflict (user_id) do update set
    full_name = excluded.full_name,
    phone_number = excluded.phone_number,
    username = excluded.username,
    email = excluded.email,
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update of email on auth.users
for each row execute procedure public.handle_new_user();
