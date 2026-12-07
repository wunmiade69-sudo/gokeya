-- Fix: Super Admin must satisfy every named staff-role check.
-- Previously is_staff('admin'), is_staff('kyc_reviewer') and other role-scoped
-- checks excluded the 'super_admin' role, so a Super Admin could not approve
-- KYC cases, request refunds or override delivery. MFA (aal2) and an active
-- profile are still required. Additive replacement of one function only.

create or replace function public.is_staff(required_role text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (auth.jwt() ->> 'aal') = 'aal2'
    and exists (
      select 1
      from public.staff_roles sr
      join public.user_profiles up on up.user_id = sr.user_id
      where sr.user_id = auth.uid()
        and up.account_status = 'active'
        and (
          required_role is null
          or sr.role = 'super_admin'
          or sr.role = coalesce(required_role, '')
          or sr.role = 'admin'
        )
    );
$$;

revoke all on function public.is_staff(text) from public, anon;
grant execute on function public.is_staff(text) to authenticated, service_role;
