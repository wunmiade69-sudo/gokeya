-- Webhook Idempotency Protection
-- Prevents duplicate processing of Flutterwave webhook events.

create table if not exists public.processed_webhook_events (
  event_id uuid primary key default gen_random_uuid(),
  provider text not null default 'flutterwave',
  provider_event_id text not null, -- Flutterwave event ID or webhook ID
  provider_transaction_id bigint, -- transaction ID if applicable
  event_type text not null, -- 'charge.completed', 'refund.completed', etc.
  payload_hash text not null, -- SHA256 of raw payload for deduplication
  processed_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

create index if not exists idx_processed_webhook_txn on public.processed_webhook_events(provider_transaction_id);

alter table public.processed_webhook_events enable row level security;

-- Service role full access (webhook handler)
create policy "service_role full access processed webhook events"
  on public.processed_webhook_events for all to service_role
  using (true) with check (true);

-- RPC: Check and mark webhook as processed (atomic)
create or replace function public.check_and_mark_webhook_processed(
  p_provider text,
  p_provider_event_id text,
  p_provider_transaction_id bigint default null,
  p_event_type text,
  p_payload_hash text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Try to insert (will fail if duplicate due to unique constraint)
  insert into public.processed_webhook_events (
    provider, provider_event_id, provider_transaction_id, event_type, payload_hash
  ) values (
    p_provider, p_provider_event_id, p_provider_transaction_id, p_event_type, p_payload_hash
  ) on conflict (provider, provider_event_id) do nothing;

  return found; -- true if inserted (first time), false if duplicate
end;
$$;

grant execute on function public.check_and_mark_webhook_processed(text, text, bigint, text, text) to service_role;