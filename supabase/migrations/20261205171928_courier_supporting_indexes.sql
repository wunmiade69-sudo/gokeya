-- Courier-only supporting indexes identified during staging advisor review.
-- Filename matches the verified MCP migration-history version.
begin;
create index courier_profiles_reviewed_by on public.courier_profiles(reviewed_by);
create index courier_assignments_agent_history on public.delivery_assignments(agent_user_id,assigned_at desc);
create index courier_assignments_suborder_history on public.delivery_assignments(order_merchant_id);
create index courier_assignments_assigned_by on public.delivery_assignments(assigned_by);
create index courier_pings_agent on public.delivery_location_pings(agent_user_id);
commit;
