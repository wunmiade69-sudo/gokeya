-- GOKEYA notification branding (additive; replaces one function definition).
-- Safe, idempotent, no schema drops, no identifier renames.
-- DO NOT APPLY WITHOUT OWNER APPROVAL. Staging only until approved.
--
-- What it changes:
--   1. public.enqueue_order_event_notifications() now writes GOKEYA titles.
--   2. Existing outbox rows with the two legacy titles are updated in place.
--      Historical order references (PAXI-...) and all technical identifiers stay.
--
-- Manual rollback:
--   update public.notification_outbox set title='Paxi order received' where title='GOKEYA order received';
--   update public.notification_outbox set title='Paxi order update' where title='GOKEYA order update';
--   -- then recreate the old function from migration 0011 if a full revert is required.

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
  notification_title := case
    when p_event_type = 'order_created' then 'GOKEYA order received'
    when p_event_type = 'payment_confirmed' then 'GOKEYA payment confirmed'
    else 'GOKEYA order update'
  end;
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

-- Existing queued/sent notification titles (visible in customer in-app list).
update public.notification_outbox
  set title = 'GOKEYA order received'
  where title = 'Paxi order received';

update public.notification_outbox
  set title = 'GOKEYA order update'
  where title = 'Paxi order update';

update public.notification_outbox
  set title = 'GOKEYA payment confirmed'
  where title = 'Payment confirmed';
