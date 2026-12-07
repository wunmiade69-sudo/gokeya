-- 0048_customer_account_closure.rollback.sql
-- Manual rollback for 0048_customer_account_closure.sql.
--
-- This removes the self-service account closure:
--   * public.close_customer_account(text) is dropped, so the "Close account"
--     button in the app and on the website stops working;
--   * the marked exception in the profile guard is removed, so an account
--     owner can no longer move their own account_status even by hand.
--
-- IMPORTANT
-- ---------
-- Running this rollback does NOT reopen an account that has already been
-- closed. A closed account is disabled in auth.users: its email address was
-- replaced with an unreachable placeholder, its password hash was replaced
-- with a random value, its single sign-on identities were removed, its
-- sessions were ended and it was banned until 2999. An administrator who
-- wants to restore a specific closed account has to do it by hand in the
-- Supabase dashboard, and the personal data that was deleted is gone.
--
-- Keep this file outside the automatic migration path: it is applied by hand
-- only, and only when the owner asks for it.

revoke all on function public.close_customer_account(text) from authenticated, service_role;
drop function if exists public.close_customer_account(text);

revoke all on function public.closure_placeholder_password() from service_role;
drop function if exists public.closure_placeholder_password();

-- Restore the profile guard to the version that migration 0045 left behind:
-- the marked email mirror is kept, the marked closure exception is removed.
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

grant execute on function public.protect_profile_protected_fields() to authenticated;
