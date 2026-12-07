-- Fulfilment settings, order lifecycle, and notification records.

alter table public.merchants add column if not exists delivery_enabled boolean not null default true;
alter table public.merchants add column if not exists pickup_enabled boolean not null default true;
alter table public.merchants add column if not exists pickup_instructions text not null default '';
alter table public.merchants add column if not exists delivery_terms text not null default '';
alter table public.merchants add column if not exists default_delivery_fee_kobo bigint not null default 0 check (default_delivery_fee_kobo >= 0);

create table if not exists public.order_status_events (
  order_status_event_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  previous_status text not null,
  next_status text not null,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  notification_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  channel text not null check (channel in ('in_app', 'email', 'whatsapp')),
  title text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'read')),
  provider_message_id text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

alter table public.order_status_events enable row level security;
alter table public.notifications enable row level security;

create policy "merchant owners can read order events"
  on public.order_status_events for select to authenticated
  using (exists (select 1 from public.orders o join public.merchants m on m.merchant_id = o.merchant_id where o.order_id = public.order_status_events.order_id and (m.owner_user_id = auth.uid() or o.customer_user_id = auth.uid())));

create policy "users can read own notifications"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

create or replace function public.merchant_orders(p_merchant_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.merchants where merchant_id = p_merchant_id and owner_user_id = auth.uid()) then raise exception 'not authorized'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select o.order_id, o.public_reference, o.customer_full_name, o.customer_phone, o.fulfilment_method, o.house_address, o.state, o.lga, o.landmark, o.delivery_note, o.total_kobo, o.currency, o.status, o.created_at,
      coalesce((select json_agg(json_build_object('product_name', oi.product_name, 'quantity', oi.quantity, 'line_total_kobo', oi.line_total_kobo)) from public.order_items oi where oi.order_id = o.order_id), '[]'::json) as items
    from public.orders o where o.merchant_id = p_merchant_id order by o.created_at desc limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.merchant_update_fulfilment_settings(
  p_merchant_id uuid,
  p_delivery_enabled boolean,
  p_pickup_enabled boolean,
  p_delivery_terms text,
  p_pickup_instructions text,
  p_default_delivery_fee_kobo bigint
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.merchants where merchant_id = p_merchant_id and owner_user_id = auth.uid()) then raise exception 'not authorized'; end if;
  if p_default_delivery_fee_kobo < 0 then raise exception 'delivery fee cannot be negative'; end if;
  update public.merchants
  set delivery_enabled = p_delivery_enabled,
      pickup_enabled = p_pickup_enabled,
      delivery_terms = coalesce(p_delivery_terms, ''),
      pickup_instructions = coalesce(p_pickup_instructions, ''),
      default_delivery_fee_kobo = p_default_delivery_fee_kobo,
      updated_at = now()
  where merchant_id = p_merchant_id;
  return true;
end;
$$;

create or replace function public.merchant_update_order_status(p_order_id uuid, p_next_status text, p_reason text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare old_status text; merchant_owner uuid;
begin
  select o.status, m.owner_user_id into old_status, merchant_owner from public.orders o join public.merchants m on m.merchant_id = o.merchant_id where o.order_id = p_order_id;
  if merchant_owner is null or merchant_owner <> auth.uid() then raise exception 'not authorized'; end if;
  if p_next_status not in ('accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered', 'cancelled') then raise exception 'invalid status'; end if;
  if not ((old_status = 'paid' and p_next_status in ('accepted', 'cancelled')) or (old_status = 'accepted' and p_next_status in ('preparing', 'cancelled')) or (old_status = 'preparing' and p_next_status in ('ready_for_delivery', 'cancelled')) or (old_status = 'ready_for_delivery' and p_next_status in ('dispatched', 'delivered')) or (old_status = 'dispatched' and p_next_status = 'delivered')) then raise exception 'invalid transition'; end if;
  update public.orders set status = p_next_status, updated_at = now() where order_id = p_order_id;
  insert into public.order_status_events(order_id, actor_user_id, previous_status, next_status, reason) values (p_order_id, auth.uid(), old_status, p_next_status, p_reason);
  return true;
end;
$$;
