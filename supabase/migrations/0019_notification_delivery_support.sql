-- Notification Delivery Worker Support
-- Templates, provider configs, enhanced outbox with priority/scheduling.

create table if not exists public.notification_templates (
  template_id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants(merchant_id) on delete cascade, -- null = global template
  event_type text not null,
  channel text not null check (channel in ('email', 'whatsapp', 'in_app', 'push')),
  subject text, -- for email
  body_template text not null, -- templated with {{variables}}
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, event_type, channel)
);

create table if not exists public.provider_configs (
  config_id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('resend', 'sendgrid', 'twilio_whatsapp', 'meta_whatsapp', 'fcm')),
  config_name text not null, -- e.g., 'primary_email', 'whatsapp_business'
  config_json jsonb not null, -- API keys, sender IDs, etc. (encrypted at rest recommended)
  is_active boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, config_name)
);

-- Extend notification_outbox with priority and scheduling
alter table public.notification_outbox
  add column if not exists priority integer not null default 0 check (priority >= 0),
  add column if not exists scheduled_at timestamptz not null default now(),
  add column if not exists template_id uuid references public.notification_templates(template_id) on delete set null;

create index if not exists idx_notification_outbox_scheduled on public.notification_outbox(scheduled_at) where status = 'queued';
create index if not exists idx_notification_outbox_priority on public.notification_outbox(priority desc, scheduled_at) where status = 'queued';

-- Notification delivery log for audit/debugging
create table if not exists public.notification_delivery_log (
  log_id uuid primary key default gen_random_uuid(),
  notification_outbox_id uuid not null references public.notification_outbox(notification_outbox_id) on delete cascade,
  provider text not null,
  provider_config_id uuid references public.provider_configs(config_id) on delete set null,
  recipient text not null,
  subject text,
  body_preview text,
  status text not null check (status in ('sent', 'failed', 'bounced', 'delivered', 'read')),
  provider_message_id text,
  provider_response jsonb,
  error_message text,
  attempt_number integer not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_delivery_log_outbox on public.notification_delivery_log(notification_outbox_id);
create index if not exists idx_notification_delivery_log_created on public.notification_delivery_log(created_at);

alter table public.notification_templates enable row level security;
alter table public.provider_configs enable row level security;
alter table public.notification_delivery_log enable row level security;

-- Merchant owners can manage their own templates (not global)
create policy "merchant owners manage own notification templates"
  on public.notification_templates for all to authenticated
  using (
    merchant_id is not null
    and exists (select 1 from public.merchants m where m.merchant_id = notification_templates.merchant_id and m.owner_user_id = auth.uid())
  )
  with check (
    merchant_id is not null
    and exists (select 1 from public.merchants m where m.merchant_id = notification_templates.merchant_id and m.owner_user_id = auth.uid())
  );

-- Staff can manage global templates
create policy "staff manage global notification templates"
  on public.notification_templates for all to authenticated
  using (merchant_id is null and public.is_staff())
  with check (merchant_id is null and public.is_staff());

-- Service role full access for delivery worker
create policy "service_role full access notification templates"
  on public.notification_templates for all to service_role
  using (true) with check (true);

-- Service role full access for delivery worker
create policy "service_role full access notification templates"
  on public.notification_templates for all to service_role
  using (true) with check (true);

-- Provider configs: admin only
create policy "admin manage provider configs"
  on public.provider_configs for all to authenticated
  using (public.is_staff('admin'))
  with check (public.is_staff('admin'));

create policy "service_role full access provider configs"
  on public.provider_configs for all to service_role
  using (true) with check (true);

-- Delivery log: service_role write, staff read
create policy "service_role insert delivery log"
  on public.notification_delivery_log for insert to service_role
  with check (true);

create policy "staff read delivery log"
  on public.notification_delivery_log for select to authenticated
  using (public.is_staff());

-- RPC: Get next batch of notifications to deliver (worker claims them)
create or replace function public.claim_notifications_for_delivery(p_batch_size integer default 50)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed json;
  claim_count integer;
begin
  -- Atomically claim queued notifications that are due
  update public.notification_outbox
  set status = 'processing', attempt_count = attempt_count + 1, updated_at = now()
  where notification_outbox_id in (
    select notification_outbox_id
    from public.notification_outbox
    where status = 'queued'
      and scheduled_at <= now()
    order by priority desc, scheduled_at
    limit p_batch_size
    for update skip locked
  )
  returning notification_outbox_id, order_id, user_id, event_type, channel,
           recipient_email, recipient_phone, title, body, attempt_count
  into claimed;

  get diagnostics claim_count = row_count;

  return json_build_object('claimed', claim_count, 'notifications', coalesce(claimed, '[]'::json));
end;
$$;

-- RPC: Record delivery result
create or replace function public.record_notification_delivery(
  p_notification_outbox_id uuid,
  p_provider text,
  p_provider_config_id uuid default null,
  p_recipient text,
  p_status text,
  p_provider_message_id text default null,
  p_provider_response jsonb default null,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  outbox_record record;
begin
  insert into public.notification_delivery_log (
    notification_outbox_id, provider, provider_config_id, recipient,
    status, provider_message_id, provider_response, error_message,
    attempt_number
  )
  select notification_outbox_id, p_provider, p_provider_config_id, p_recipient,
         p_status, p_provider_message_id, p_provider_response, p_error_message,
         attempt_count
  from public.notification_outbox
  where notification_outbox_id = p_notification_outbox_id;

  -- Update outbox status
  if p_status = 'sent' then
    update public.notification_outbox
    set status = 'sent', sent_at = now(), provider_message_id = p_provider_message_id, last_error = null
    where notification_outbox_id = p_notification_outbox_id;
  else
    update public.notification_outbox
    set status = 'failed', last_error = p_error_message
    where notification_outbox_id = p_notification_outbox_id;
  end if;

  return true;
end;
$$;

grant execute on function public.claim_notifications_for_delivery(integer) to service_role;
grant execute on function public.record_notification_delivery(uuid, text, uuid, text, text, text, jsonb, text) to service_role;