-- Customer order lookup and provider-neutral notification outbox.

create table if not exists public.notification_outbox (
  notification_outbox_id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(order_id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  channel text not null check (channel in ('in_app', 'email', 'whatsapp')),
  recipient_email text,
  recipient_phone text,
  title text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'processing', 'sent', 'failed')),
  provider_message_id text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (order_id, event_type, channel)
);

alter table public.notification_outbox enable row level security;

create or replace function public.enqueue_order_event_notifications(p_order_id uuid, p_event_type text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare order_row record; inserted_count integer := 0; notification_title text; notification_body text;
begin
  select o.order_id, o.customer_user_id, o.customer_email, o.customer_phone, o.public_reference, o.status
    into order_row from public.orders o where o.order_id = p_order_id;
  if order_row.order_id is null then raise exception 'order not found'; end if;
  notification_title := case when p_event_type = 'order_created' then 'Paxi order received' when p_event_type = 'payment_confirmed' then 'Payment confirmed' else 'Paxi order update' end;
  notification_body := format('Order %s is now %s.', order_row.public_reference, replace(order_row.status, '_', ' '));
  insert into public.notification_outbox(order_id, user_id, event_type, channel, recipient_email, recipient_phone, title, body)
  values
    (p_order_id, order_row.customer_user_id, p_event_type, 'in_app', order_row.customer_email, order_row.customer_phone, notification_title, notification_body),
    (p_order_id, order_row.customer_user_id, p_event_type, 'email', order_row.customer_email, order_row.customer_phone, notification_title, notification_body),
    (p_order_id, order_row.customer_user_id, p_event_type, 'whatsapp', order_row.customer_email, order_row.customer_phone, notification_title, notification_body)
  on conflict (order_id, event_type, channel) do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

create or replace function public.lookup_public_order(p_public_reference text, p_customer_phone text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare result json;
begin
  select json_build_object(
    'public_reference', o.public_reference,
    'merchant_name', m.display_name,
    'status', o.status,
    'fulfilment_method', o.fulfilment_method,
    'state', o.state,
    'lga', o.lga,
    'total_kobo', o.total_kobo,
    'currency', o.currency,
    'created_at', o.created_at,
    'items', coalesce((select json_agg(json_build_object('product_name', oi.product_name, 'quantity', oi.quantity, 'line_total_kobo', oi.line_total_kobo)) from public.order_items oi where oi.order_id = o.order_id), '[]'::json),
    'events', coalesce((select json_agg(json_build_object('previous_status', e.previous_status, 'next_status', e.next_status, 'reason', e.reason, 'created_at', e.created_at) order by e.created_at) from public.order_status_events e where e.order_id = o.order_id), '[]'::json)
  ) into result
  from public.orders o join public.merchants m on m.merchant_id = o.merchant_id
  where o.public_reference = upper(trim(p_public_reference))
    and regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = regexp_replace(trim(p_customer_phone), '[^0-9]', '', 'g');
  return result;
end;
$$;

grant execute on function public.lookup_public_order(text, text) to anon, authenticated;
grant execute on function public.enqueue_order_event_notifications(uuid, text) to authenticated;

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
  perform public.enqueue_order_event_notifications(p_order_id, 'order_status_changed');
  return true;
end;
$$;
