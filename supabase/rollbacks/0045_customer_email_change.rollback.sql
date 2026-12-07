-- GOKEYA — rollback of 0045_customer_email_change.sql
--
-- Restores the previous trigger function so the owner can no longer change
-- the email address on their own profile. The email mirror in
-- handle_new_user() is also restored to its previous behaviour.

create or replace function public.protect_profile_protected_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(),'') = 'service_role' or coalesce(current_setting('request.jwt.claim.role',true),'') = 'service_role' or public.is_staff() then return new; end if;
  if new.user_id is distinct from old.user_id or new.email is distinct from old.email
     or new.account_status is distinct from old.account_status or new.created_at is distinct from old.created_at
     or new.email_verified_at is distinct from old.email_verified_at or new.phone_verified_at is distinct from old.phone_verified_at then
    raise exception 'Protected profile fields cannot be changed by the account owner.';
  end if;
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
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
