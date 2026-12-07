-- 0044_public_coupon_discovery.rollback.sql
-- Manual rollback for 0044_public_coupon_discovery.sql.
--
-- This restores the previous (broken) policy exactly. The vouchers become
-- invisible to customers again in the voucher list at checkout; codes that
-- are typed in by hand keep working, because validate_coupon() is SECURITY
-- DEFINER and is not affected by this policy.
--
-- Keep this file outside the automatic migration path: it is applied by hand
-- only, and only when the owner asks for it.

drop policy if exists "public can view active coupons for approved merchants"
  on public.merchant_coupons;

create policy "public can view active coupons for approved merchants"
  on public.merchant_coupons for select to anon, authenticated
  using (
    is_active = true
    and (expires_at is null or expires_at > now())
    and starts_at <= now()
    and exists (
      select 1
      from public.merchants m
      where m.merchant_id = merchant_coupons.merchant_id
        and m.verification_status = 'approved'
    )
  );

revoke all on function public.is_approved_merchant(uuid) from anon, authenticated, service_role;
drop function if exists public.is_approved_merchant(uuid);
