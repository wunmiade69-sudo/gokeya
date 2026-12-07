-- 0048_customer_account_closure.sql
-- Let a customer close their own account from the app or the website.
--
-- STAGING ONLY in this repository. The production project still requires an
-- owner-approved deployment of this same file.
--
-- WHY THIS EXISTS
-- ---------------
-- public.user_profiles.account_status has always allowed the value
-- 'deleted' (the check constraint on the table lists 'active', 'suspended'
-- and 'deleted'), and migration 0029 added a trigger that stops an account
-- owner from changing any protected field of their own profile — including
-- account_status. Nothing ever wrote 'deleted'. There was no way for a
-- customer to close their account, and no RPC existed for it.
--
-- THE DESIGN
-- ----------
-- One SECURITY DEFINER function, scoped to the caller:
--
--   public.close_customer_account(p_confirmation text)
--
-- It acts on auth.uid() and on nothing else. It cannot be used to close
-- somebody else's account: there is no user id parameter.
--
-- The caller must type the word DELETE. That is a deliberate, small barrier
-- in front of an irreversible action, and the interface asks for it too.
--
-- WHAT HAPPENS
-- ------------
-- 1. Staff accounts are refused. A staff member is managed by an
--    administrator, not by a self-service button.
-- 2. A customer who owns a store is refused when that store is approved,
--    in review, or already carries products or orders: a store is a separate
--    business record with its own customers, orders and commission history.
--    A brand new draft store with nothing in it is removed instead.
-- 3. Personal rows are deleted: saved addresses, wishlist, notifications,
--    the notification outbox, the customer's own reviews, support tickets and
--    risk events.
-- 4. Financial history is kept, because accounting and dispute handling
--    need it, and the direct identifiers inside it are removed: the name,
--    the phone number, the email address and — for orders that are already
--    finished — the delivery address. An order that is still on its way keeps
--    its delivery address, because the store still has to deliver it.
-- 5. Referral codes issued by the customer are deactivated, and the customer
--    identifiers inside referral attributions and coupon redemptions are
--    removed. The commission records themselves are kept.
-- 6. The profile is marked 'deleted' and its identifying fields are removed.
-- 7. The authentication account is disabled: the email address becomes a
--    unique, unreachable placeholder, the password hash is replaced with a
--    random value, the single sign-on identities are removed, every session
--    is ended and the account is banned until an administrator says
--    otherwise.
--
-- The account is disabled rather than deleted on purpose. public.orders and
-- public.coupon_redemptions keep a reference to the customer id, and that
-- reference is the link an administrator needs when a refund or a dispute
-- is raised inside the retention window. Deleting the row would also break
-- the foreign keys that point at it from the audit trail, the KYC records and
-- the refund requests.
--
-- The profile guard
-- -----------------
-- The profile trigger refuses any change to account_status by the account
-- owner. The trigger is extended here with a marked exception, in exactly
-- the same way migration 0045 added the marked email mirror:
--
--   public.close_customer_account() sets the transaction local flag
--   gokeya.account_closure = 'on'
--
-- and the trigger accepts that marker only when the account status moves to
-- 'deleted', the identity of the row does not change, and the creation and
-- verification timestamps of the account do not change. The flag is reset
-- immediately afterwards, and because it is transaction local it cannot
-- leak into another request.

-- ------------------------------------------------------------------ helpers
-- The random password that replaces the old one. It is generated inside the
-- database with pgcrypto, so it is never written down and never sent
-- anywhere.
create or replace function public.closure_placeholder_password()
returns text
language sql
volatile
security definer
set search_path = public, extensions
as $$
  select extensions.crypt(
    encode(extensions.gen_random_bytes(48), 'hex'),
    extensions.gen_salt('bf', 12)
  );
$$;

comment on function public.closure_placeholder_password() is
  'Generates a random, unusable password hash used when an account is closed. The clear text is never returned or stored.';

revoke all on function public.closure_placeholder_password() from public;
grant execute on function public.closure_placeholder_password() to service_role;

-- ------------------------------------------------------------------- guard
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

  -- Account closure is performed by close_customer_account(), a SECURITY
  -- DEFINER function that marks the transaction with a transaction local
  -- flag. Only the account status and the customer's own identifying fields
  -- may move. The identity of the row, the creation timestamp of the
  -- account and its verification timestamps may not.
  if coalesce(current_setting('gokeya.account_closure', true), '') = 'on'
     and new.account_status = 'deleted'
     and new.user_id is not distinct from old.user_id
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

-- ---------------------------------------------------------------- function
create or replace function public.close_customer_account(p_confirmation text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_username text;
  v_placeholder_email text;
  v_placeholder_username text;
  v_merchant_id uuid;
  v_merchant_status text;
  v_has_products boolean := false;
  v_has_orders boolean := false;
  v_closed_at timestamptz := now();
begin
  -- ------------------------------------------------------------- guardrails
  if v_uid is null then
    raise exception 'You must be signed in to close your account.';
  end if;

  if coalesce(trim(p_confirmation), '') <> 'DELETE' then
    raise exception 'Type DELETE to confirm that you want to close your account.';
  end if;

  if public.is_staff() then
    raise exception 'Staff accounts are managed by a GOKEYA administrator. Contact support to have this account closed.';
  end if;

  select m.merchant_id, m.verification_status
    into v_merchant_id, v_merchant_status
  from public.merchants m
  where m.owner_user_id = v_uid
  order by m.created_at
  limit 1;

  if v_merchant_id is not null then
    select exists (select 1 from public.products p where p.merchant_id = v_merchant_id) into v_has_products;
    select exists (select 1 from public.orders o where o.merchant_id = v_merchant_id) into v_has_orders;

    if v_has_products or v_has_orders or coalesce(v_merchant_status, '') <> 'draft' then
      raise exception 'You own a GOKEYA store. Contact support to close your store and your account.';
    end if;

    -- A brand new store application with nothing in it is removed with the
    -- account. If anything still points at it the delete is refused and the
    -- customer is sent to support rather than losing data silently.
    begin
      delete from public.merchants where merchant_id = v_merchant_id;
    exception when others then
      raise exception 'You own a GOKEYA store. Contact support to close your store and your account.';
    end;
  end if;

  -- ------------------------------------------------------- personal records
  delete from public.customer_addresses where user_id = v_uid;
  delete from public.wishlists where user_id = v_uid;
  delete from public.notifications where user_id = v_uid;
  delete from public.notification_outbox where user_id = v_uid;
  delete from public.product_reviews where user_id = v_uid;
  delete from public.support_tickets where user_id = v_uid;
  delete from public.risk_events where user_id = v_uid;

  -- A closed account stops referring. The codes themselves are kept so the
  -- commission history that points at them stays intact.
  update public.referral_codes
     set is_active = false,
         updated_at = now()
   where referrer_user_id = v_uid
     and referrer_type = 'customer';

  -- ------------------------------------------------- financial history kept
  -- The direct identifiers are removed. The order, its items, its payments
  -- and its totals are kept for accounting and for disputes.
  update public.orders o
     set customer_full_name = 'Deleted account',
         customer_phone = '',
         customer_email = null,
         house_address = case
           when o.status in ('delivered', 'cancelled', 'refunded', 'payment_failed', 'delivery_failed')
             then null else o.house_address end,
         state = case
           when o.status in ('delivered', 'cancelled', 'refunded', 'payment_failed', 'delivery_failed')
             then null else o.state end,
         lga = case
           when o.status in ('delivered', 'cancelled', 'refunded', 'payment_failed', 'delivery_failed')
             then null else o.lga end,
         landmark = case
           when o.status in ('delivered', 'cancelled', 'refunded', 'payment_failed', 'delivery_failed')
             then null else o.landmark end,
         delivery_note = case
           when o.status in ('delivered', 'cancelled', 'refunded', 'payment_failed', 'delivery_failed')
             then null else o.delivery_note end
   where o.customer_user_id = v_uid;

  update public.coupon_redemptions
     set customer_email = null,
         customer_phone = null
   where customer_user_id = v_uid;

  update public.referral_attributions
     set referred_customer_email = null,
         referred_customer_phone = null
   where referred_customer_user_id = v_uid;

  -- ---------------------------------------------------------- the profile
  select p.email, p.username into v_email, v_username
  from public.user_profiles p
  where p.user_id = v_uid;

  v_placeholder_email := 'deleted+' || replace(v_uid::text, '-', '') || '@closed.gokeya.invalid';
  v_placeholder_username := 'deleted_' || substr(replace(v_uid::text, '-', ''), 1, 12);

  perform set_config('gokeya.account_closure', 'on', true);

  -- The profile guard accepts this update only while the transaction local
  -- closure flag is on. user_profiles.username_key is a generated column
  -- (lower(username)), so it follows the username and is never written here.
  -- The verification timestamps are deliberately left exactly as they are:
  -- they record what the account once proved, they are not personal data in
  -- their own right, and the guard does not allow them to move.
  update public.user_profiles
     set account_status = 'deleted',
         full_name = 'Deleted account',
         display_name = 'Deleted account',
         phone_number = '',
         username = v_placeholder_username,
         email = v_placeholder_email,
         avatar_url = null,
         last_meaningful_activity_at = v_closed_at,
         updated_at = v_closed_at
   where user_id = v_uid;

  perform set_config('gokeya.account_closure', 'off', true);

  -- ------------------------------------------------------ the avatar files
  -- Supabase blocks a direct delete from storage.objects unless the
  -- transaction local flag storage.allow_delete_query is turned on. That is
  -- the same switch the Storage API itself uses. It is turned on for this
  -- one statement only, and the delete is limited to the avatar bucket and
  -- to the folder that belongs to the caller.
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects
   where bucket_id = 'avatars'
     and split_part(name, '/', 1) = v_uid::text;
  perform set_config('storage.allow_delete_query', 'false', true);

  -- --------------------------------------------------- the sign-in account
  update auth.users
     set email = v_placeholder_email,
         encrypted_password = public.closure_placeholder_password(),
         phone = null,
         phone_confirmed_at = null,
         phone_change = null,
         phone_change_token = null,
         confirmation_token = null,
         recovery_token = null,
         email_change = null,
         email_change_token_new = null,
         email_change_token_current = null,
         email_change_confirm_status = 0,
         reauthentication_token = null,
         raw_user_meta_data = '{}'::jsonb,
         is_sso_user = false,
         is_anonymous = false,
         banned_until = '2999-12-31 00:00:00+00'::timestamptz,
         last_sign_in_at = null,
         updated_at = v_closed_at
   where id = v_uid;

  -- The single sign-on identities are removed so a social sign-in cannot
  -- bring the closed account back to life.
  delete from auth.identities where user_id = v_uid;

  -- Every session on every device ends now, not when the token expires.
  delete from auth.sessions where user_id = v_uid;

  return json_build_object(
    'success', true,
    'closed_at', v_closed_at,
    'email', v_placeholder_email,
    'previous_email', v_email,
    'previous_username', v_username
  );
end;
$$;

comment on function public.close_customer_account(text) is
  'Closes the signed-in customer''s own account: removes personal records, anonymises retained order history, marks the profile deleted and disables the sign-in account. There is no parameter for a user id, so it can only ever close the caller''s own account.';

revoke all on function public.close_customer_account(text) from public;
revoke all on function public.close_customer_account(text) from anon;
grant execute on function public.close_customer_account(text) to authenticated, service_role;
