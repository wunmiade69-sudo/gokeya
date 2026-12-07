-- Fix RLS policy gaps for admin_audit_events and notification_outbox
-- These tables have RLS enabled but no policies, blocking all access.

-- admin_audit_events: service_role full access, staff read access
create policy "service_role full access on admin_audit_events"
  on public.admin_audit_events for all to service_role
  using (true) with check (true);

create policy "staff can read audit events"
  on public.admin_audit_events for select to authenticated
  using (public.is_staff());

-- notification_outbox: service_role full access for delivery worker
create policy "service_role full access on notification_outbox"
  on public.notification_outbox for all to service_role
  using (true) with check (true);

-- Also ensure authenticated users can read their own notifications (existing table)
-- This should already exist but verify
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'notifications' and policyname = 'users can read own notifications'
  ) then
    create policy "users can read own notifications"
      on public.notifications for select to authenticated
      using (user_id = auth.uid());
  end if;
end $$;