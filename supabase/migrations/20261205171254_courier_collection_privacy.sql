-- STAGING ONLY. Collection privacy applies to each sample, not just whether
-- the assignment has since collected. Never reveal travel-to-pickup history.
-- Filename matches verified MCP migration-history version.
begin;
create function courier_private.ping_visible(p_assignment_id uuid,p_captured_at timestamptz,p_received_at timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
  select courier_private.can_view_ping(p_assignment_id) and exists(
    select 1 from public.delivery_assignments a where a.assignment_id=p_assignment_id
      and p_received_at>=a.location_consent_at
      and (courier_private.ops() or p_captured_at>=a.collected_at));
$$;
revoke all on function courier_private.ping_visible(uuid,timestamptz,timestamptz) from public,anon;
grant execute on function courier_private.ping_visible(uuid,timestamptz,timestamptz) to authenticated,service_role;
drop policy courier_ping_read on public.delivery_location_pings;
create policy courier_ping_read on public.delivery_location_pings for select to authenticated
 using(received_at>clock_timestamp()-interval '2 minutes' and captured_at>clock_timestamp()-interval '2 minutes'
   and courier_private.ping_visible(assignment_id,captured_at,received_at));

create or replace function public.get_delivery_tracking(p_order_id uuid default null,p_public_reference text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; a record; result jsonb:='[]'; loc jsonb; trail jsonb; state text; latest timestamptz; visible_from timestamptz;
begin
  if not courier_private.active_user(auth.uid()) then raise exception 'Not authorized'; end if;
  select * into o from public.orders where (p_order_id is not null and order_id=p_order_id) or (p_order_id is null and p_public_reference is not null and public_reference=p_public_reference);
  if not found or (p_public_reference is not null and o.public_reference<>p_public_reference) or not coalesce((o.customer_user_id=auth.uid() or courier_private.ops() or exists(select 1 from public.merchants m where m.owner_user_id=auth.uid() and ((not exists(select 1 from public.order_merchants where order_id=o.order_id) and m.merchant_id=o.merchant_id) or exists(select 1 from public.order_merchants om where om.order_id=o.order_id and om.merchant_id=m.merchant_id)))),false) then raise exception 'Not authorized'; end if;
  for a in select da.*,m.display_name merchant_name,c.display_name courier_name from public.delivery_assignments da
    join public.merchants m on m.merchant_id=coalesce(da.merchant_id,o.merchant_id)
    left join public.courier_profiles c on c.user_id=da.agent_user_id
    where da.order_id=o.order_id and (o.customer_user_id=auth.uid() or courier_private.ops() or m.owner_user_id=auth.uid()) order by da.assigned_at desc limit 100
  loop
    loc:=null; trail:='[]';
    if not courier_private.live_assignment(a.assignment_id) then state:='inactive';
    elsif a.location_consent_at is null or a.location_revoked_at is not null then state:='not_shared';
    elsif a.collected_at is null and not courier_private.ops() then state:='awaiting_collection';
    else
      visible_from:=greatest(a.location_consent_at-interval '1 second',case when courier_private.ops() then '-infinity'::timestamptz else a.collected_at end);
      select jsonb_build_object('latitude',p.latitude,'longitude',p.longitude,'accuracy',p.accuracy,'captured_at',p.captured_at),p.captured_at
        into loc,latest from public.delivery_location_pings p where p.assignment_id=a.assignment_id
          and p.received_at>=a.location_consent_at and p.captured_at>=visible_from
        order by p.received_at desc limit 1;
      if loc is null or latest<statement_timestamp()-interval '2 minutes' then state:='stale';loc:=null;
      else
        state:='live';
        select coalesce(jsonb_agg(x.sample order by x.captured_at),'[]') into trail from (
          select jsonb_build_object('latitude',p.latitude,'longitude',p.longitude,'accuracy',p.accuracy,'captured_at',p.captured_at) sample,p.captured_at
          from public.delivery_location_pings p where p.assignment_id=a.assignment_id and p.received_at>=a.location_consent_at
            and p.captured_at>=greatest(statement_timestamp()-interval '30 minutes',visible_from)
          order by p.captured_at desc limit 30)x;
      end if;
    end if;
    result:=result||jsonb_build_array(jsonb_build_object('assignment_id',a.assignment_id,'order_id',o.order_id,'public_reference',o.public_reference,
      'merchant_name',a.merchant_name,'courier_name',a.courier_name,'courier_milestone',a.courier_milestone,'status',a.status,
      'assigned_at',a.assigned_at,'accepted_at',a.accepted_at,'collected_at',a.collected_at,'on_the_way_at',a.on_the_way_at,'arriving_at',a.arriving_at,'ended_at',a.ended_at,
      'location_state',state,'trail',trail,'location',loc));
  end loop;
  return result;
end; $$;
revoke all on function public.get_delivery_tracking(uuid,text) from public,anon;
grant execute on function public.get_delivery_tracking(uuid,text) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
