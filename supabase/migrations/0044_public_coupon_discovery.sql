-- 0044_public_coupon_discovery.sql
-- Customer voucher discovery: make the store's active vouchers visible.
--
-- STAGING ONLY in this repository. The production project still requires an
-- owner-approved deployment of this same file.
--
-- THE DEFECT
-- ----------
-- Migration 0016 added a read policy so customers could see the active
-- vouchers of an approved store:
--
--   create policy "public can view active coupons for approved merchants"
--     on public.merchant_coupons for select to anon, authenticated
--     using (
--       is_active = true
--       and (expires_at is null or expires_at > now())
--       and starts_at <= now()
--       and exists (
--         select 1 from public.merchants m
--         where m.merchant_id = merchant_coupons.merchant_id
--           and m.verification_status = 'approved'
--       )
--     );
--
-- Row level security applies to the tables a policy reads. public.merchants
-- has no public read policy: a customer may only read a merchant row when
-- they own it (owner_user_id = auth.uid()) or when they are staff. So the
-- EXISTS subquery was always false for an ordinary shopper, the policy never
-- matched a row, and the checkout's voucher list was ALWAYS empty. The
-- evidence on staging before this migration:
--
--   service role sees 2 vouchers
--   anon sees 0 vouchers
--   a signed-in customer sees 0 vouchers
--
-- The vouchers themselves were never broken: validate_coupon() is SECURITY
-- DEFINER, so a code could still be typed in and applied. Only discovery was
-- broken.
--
-- THE FIX
-- -------
-- The store's approval status is read through a small SECURITY DEFINER
-- helper instead of a direct subquery. The helper is granted to anon and
-- authenticated only because a row level security policy has to be able to
-- call it; it returns a boolean and exposes no merchant data.
--
-- public.merchants stays private: no public read policy is added, and no
-- merchant column becomes visible to the public catalogue.
--
-- The policy itself is unchanged apart from the helper, so a voucher is
-- still only visible when it is active, inside its start/end dates and
-- belongs to an approved store.

-- ------------------------------------------------------------------ helper
create or replace function public.is_approved_merchant(p_merchant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.merchants m
    where m.merchant_id = p_merchant_id
      and m.verification_status = 'approved'
  );
$$;

comment on function public.is_approved_merchant(uuid) is
  'True when the store is approved. Used by row level security policies so a public policy can check a store''s approval status without exposing public.merchants.';

revoke all on function public.is_approved_merchant(uuid) from public;
grant execute on function public.is_approved_merchant(uuid) to anon, authenticated, service_role;

-- ------------------------------------------------------------------ policy
drop policy if exists "public can view active coupons for approved merchants"
  on public.merchant_coupons;

create policy "public can view active coupons for approved merchants"
  on public.merchant_coupons for select to anon, authenticated
  using (
    is_active = true
    and (expires_at is null or expires_at > now())
    and starts_at <= now()
    and public.is_approved_merchant(merchant_coupons.merchant_id)
  );
