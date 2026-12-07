-- GOKEYA — Phase 4: customer email address change and profile integrity.
--
-- STAGING ONLY in this repository. The production project still requires an
-- owner-approved deployment of this same file.
--
-- Confirmed defect (staging, 2026-11-29):
--   A customer could not change the email address on their account. The
--   authentication service updates auth.users.email, the "on_auth_user_created"
--   trigger then mirrors that address into public.user_profiles, and the
--   BEFORE UPDATE trigger "protect_profile_protected_fields" rejected the
--   mirror with:
--       "Protected profile fields cannot be changed by the account owner."
--   The whole sign-in update was rolled back, so the change silently failed.
--   Reproduced directly on staging:
--       update auth.users set email = '...' where id = '...';
--       ERROR: Protected profile fields cannot be changed by the account owner.
--
-- Second confirmed defect in the same trigger:
--   handle_new_user() copies full_name, phone_number and username from
--   auth.users.raw_user_meta_data on every email update. Those metadata
--   values are usually empty for a customer who signed up with only an email
--   address, so an email change wiped the customer's name, phone and
--   username from their profile.
--
-- Fix (additive, no table is dropped and no record is rewritten):
--   1. handle_new_user() marks the mirror it performs with a transaction
--      local flag ("gokeya.email_sync"). The flag is set and cleared inside
--      the SECURITY DEFINER mirror function, which only ever runs from the
--      trigger on auth.users, so no customer can set it: the flag is not
--      reachable through the public API.
--   2. protect_profile_protected_fields() accepts that marked mirror only
--      when the email address is the single field that moved. Every other
--      protected field (user_id, account_status, created_at,
--      email_verified_at, phone_verified_at) still raises the exception, and
--      an unmarked email change still raises it too.
--   3. handle_new_user() keeps the existing profile values when the
--      authentication metadata is empty, so an email change can no longer
--      erase a customer's name, phone number or username.
--
-- The email address is still only changed through the authentication service,
-- which requires the confirmation email. No new path to change an email
-- address is created by this migration.
--
-- Rollback: supabase/rollbacks/0045_customer_email_change.rollback.sql

/* ------------------------------------------------------------------ */
/* 1. The profile guard: accept only the marked email mirror           */
/* ------------------------------------------------------------------ */
create or replace function public.protect_profile_protected_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(),'') = 'service_role'
     or coalesce(current_setting('request.jwt.claim.role',true),'') = 'service_role'
     or public.is_staff() then
    return new;
  end if;

  -- The authentication service mirrors a confirmed email address change into
  -- the profile and marks that mirror with a transaction local flag. Only the
  -- email address may move; every other protected field must stay exactly as
  -- it was.
  if coalesce(current_setting('gokeya.email_sync', true), '') = 'on'
     and new.email is distinct from old.email
     and new.user_id is not distinct from old.user_id
     and new.account_status is not distinct from old.account_status
     and new.created_at is not distinct from old.created_at
     and new.email_verified_at is not distinct from old.email_verified_at
     and new.phone_verified_at is not distinct from old.phone_verified_at then
    return new;
  end if;

  if new.user_id is distinct from old.user_id or new.email is distinct from old.email
     or new.account_status is distinct from old.account_status or new.created_at is distinct from old.created_at
     or new.email_verified_at is distinct from old.email_verified_at or new.phone_verified_at is distinct from old.phone_verified_at then
    raise exception 'Protected profile fields cannot be changed by the account owner.';
  end if;
  return new;
end;
$$;

/* ------------------------------------------------------------------ */
/* 2. The mirror: mark it, and never wipe profile fields              */
/* ------------------------------------------------------------------ */
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    -- Mark the mirror so the profile guard accepts the email address move.
    perform set_config('gokeya.email_sync', 'on', true);
  end if;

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
    -- Keep the values the customer already set when the authentication
    -- metadata is empty, so an email change never erases their profile.
    full_name = case when coalesce(excluded.full_name, '') = '' then user_profiles.full_name else excluded.full_name end,
    phone_number = case when coalesce(excluded.phone_number, '') = '' then user_profiles.phone_number else excluded.phone_number end,
    username = case when coalesce(excluded.username, '') = '' then user_profiles.username else excluded.username end,
    email = excluded.email,
    updated_at = now();

  if tg_op = 'UPDATE' then
    perform set_config('gokeya.email_sync', 'off', true);
  end if;
  return new;
end;
$$;

grant execute on function public.protect_profile_protected_fields() to authenticated;
grant execute on function public.handle_new_user() to authenticated;
