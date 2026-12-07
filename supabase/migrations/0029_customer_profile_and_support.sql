-- Customer profile, username and support ticket foundation.
-- ADDITIVE + backward compatible. Existing user_profiles rows are preserved.
-- NOTE: pending owner confirmation before applying to shared Supabase.

-- 1. Case-insensitive unique usernames
alter table public.user_profiles
  add column if not exists username_key text generated always as (lower(username)) stored,
  add column if not exists avatar_url text,
  add column if not exists display_name text;

drop constraint if exists user_profiles_username_key on public.user_profiles;

create unique index if not exists user_profiles_username_key_ci
  on public.user_profiles (username_key);

-- 2. Reserved usernames
create table if not exists public.reserved_usernames (
  name text primary key
);

insert into public.reserved_usernames (name)
values ('admin'), ('administrator'), ('paxi'), ('paxicommerce'), ('support'),
       ('help'), ('team'), ('staff'), ('root'), ('system'), ('null'), ('me'),
       ('you'), ('api'), ('www'), ('mail'), ('info'), ('sales'), ('security'),
       ('moderator'), ('owner'), ('test'), ('anonymous')
on conflict (name) do nothing;

-- 3. Username availability check (public, no PII)
create or replace function public.check_username_available(p_username text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(coalesce(p_username, '')));
  v_taken boolean;
  v_suggestion text;
begin
  if v_clean !~ '^[a-z0-9_]{3,24}$' then
    return json_build_object('available', false, 'reason', 'Use 3–24 lowercase letters, numbers or underscores.');
  end if;

  if exists (select 1 from public.reserved_usernames where name = v_clean) then
    return json_build_object('available', false, 'reason', 'This username is reserved.');
  end if;

  select exists (select 1 from public.user_profiles where username_key = v_clean) into v_taken;
  if not v_taken then
    return json_build_object('available', true, 'suggestion', v_clean);
  end if;

  -- Suggest a free variant
  select v_clean || n into v_suggestion
  from generate_series(1, 99) as n
  where not exists (select 1 from public.user_profiles where username_key = v_clean || n)
    and not exists (select 1 from public.reserved_usernames where name = v_clean || n)
  limit 1;

  return json_build_object('available', false, 'reason', 'This username is already taken.', 'suggestion', coalesce(v_suggestion, ''));
end;
$$;

grant execute on function public.check_username_available(text) to anon, authenticated;

-- 4. Claim username for the authenticated user (server-authoritative)
create or replace function public.claim_username(p_username text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(coalesce(p_username, '')));
  v_result json;
begin
  if auth.uid() is null then
    raise exception 'Sign in required';
  end if;
  v_result := public.check_username_available(v_clean);
  if (v_result->>'available')::boolean is not true then
    return v_result;
  end if;

  update public.user_profiles
  set username = v_clean, updated_at = now()
  where user_id = auth.uid();

  if not found then
    raise exception 'Profile not found';
  end if;

  return json_build_object('available', true, 'username', v_clean);
end;
$$;

grant execute on function public.claim_username(text) to authenticated;

-- 5. Ensure customer profile exists after email/Google auth (idempotent)
create or replace function public.ensure_customer_profile(p_full_name text default null, p_phone text default null, p_username text default null, p_avatar_url text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user record;
  v_name text;
  v_username text;
  v_profile public.user_profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in required';
  end if;

  select * into v_user from auth.users where id = auth.uid();
  if not found then raise exception 'Auth user not found'; end if;

  v_name := coalesce(nullif(trim(p_full_name), ''), v_user.raw_user_meta_data->>'full_name', split_part(coalesce(v_user.email, ''), '@', 1), 'Paxi Customer');

  select * into v_profile from public.user_profiles where user_id = auth.uid();
  if found then
    -- Do not overwrite protected attributes; fill only missing safe fields
    update public.user_profiles
    set full_name = case when coalesce(full_name, '') = '' then v_name else full_name end,
        avatar_url = coalesce(avatar_url, p_avatar_url),
        display_name = coalesce(display_name, nullif(trim(p_full_name), '')),
        updated_at = now()
    where user_id = auth.uid()
    returning * into v_profile;
  else
    v_username := lower(trim(coalesce(p_username, '')));
    if v_username = '' or not (select available from json_to_record(public.check_username_available(v_username)) as x(available boolean)) then
      v_username := lower(regexp_replace(split_part(coalesce(v_user.email, 'customer'), '@', 1), '[^a-z0-9_]', '', 'g'));
      if length(v_username) < 3 then v_username := 'customer'; end if;
      if v_username !~ '^[a-z0-9_]{3,24}$' then v_username := 'paxi_customer'; end if;
      -- make unique if needed
      if exists (select 1 from public.user_profiles where username_key = v_username) then
        select (public.check_username_available(v_username)->>'suggestion') into v_username;
      end if;
    end if;

    insert into public.user_profiles (user_id, full_name, phone_number, username, email, avatar_url, display_name, email_verified_at)
    values (
      auth.uid(), v_name, coalesce(p_phone, ''), v_username,
      lower(coalesce(v_user.email, '')), p_avatar_url, v_name,
      case when coalesce(v_user.email_confirmed_at, v_user.confirmed_at) is not null then now() else null end
    )
    returning * into v_profile;
  end if;

  return row_to_json(v_profile);
end;
$$;

grant execute on function public.ensure_customer_profile(text, text, text, text) to authenticated;

-- 6. Protect protected profile columns from owner writes
create or replace function public.protect_profile_protected_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'service_role'
     or coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or public.is_staff() then
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.email is distinct from old.email
     or new.account_status is distinct from old.account_status
     or new.created_at is distinct from old.created_at
     or new.email_verified_at is distinct from old.email_verified_at
     or new.phone_verified_at is distinct from old.phone_verified_at then
    raise exception 'Protected profile fields cannot be changed by the account owner.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_protected_fields on public.user_profiles;
create trigger protect_profile_protected_fields
  before update on public.user_profiles
  for each row execute function public.protect_profile_protected_fields();

-- 7. Avatar storage bucket: public read (optional public display info),
--    owner-only upload/update/delete.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = excluded.public;

create policy "users upload own avatar"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

create policy "users read own avatar"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

create policy "users delete own avatar"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

-- 8. Support tickets (real, ownership-scoped; staff can respond)
create table if not exists public.support_tickets (
  ticket_id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  customer_email text not null,
  customer_name text not null default '',
  order_reference text,
  category text not null default 'general' check (category in ('general','order','payment','refund','account','merchant','technical')),
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open','pending','resolved','closed')),
  staff_response text,
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.support_tickets enable row level security;

create policy "users read own tickets"
  on public.support_tickets for select to authenticated
  using (user_id = auth.uid() or public.is_staff('support'));

create policy "users create own tickets"
  on public.support_tickets for insert to authenticated
  with check (user_id = auth.uid());

create policy "staff respond to tickets"
  on public.support_tickets for update to authenticated
  using (public.is_staff('support'))
  with check (public.is_staff('support'));

create policy "service role full access support tickets"
  on public.support_tickets for all to service_role
  using (true) with check (true);
