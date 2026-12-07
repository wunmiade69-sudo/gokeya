-- Flutterwave reconciliation and refund state.

alter table public.payment_intents add column if not exists provider_transaction_id bigint;
alter table public.payment_intents add column if not exists reconciliation_status text not null default 'unverified' check (reconciliation_status in ('unverified', 'verified', 'mismatch', 'error'));
alter table public.payment_intents add column if not exists last_reconciled_at timestamptz;
alter table public.payment_intents add column if not exists refunded_kobo bigint not null default 0 check (refunded_kobo >= 0);

create table if not exists public.refunds (
  refund_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete restrict,
  payment_intent_id uuid not null references public.payment_intents(payment_intent_id) on delete restrict,
  amount_kobo bigint not null check (amount_kobo > 0),
  reason text not null,
  status text not null default 'requested' check (status in ('requested', 'processing', 'successful', 'failed')),
  provider_refund_id text,
  provider_payload jsonb,
  requested_by uuid not null references auth.users(id) on delete restrict,
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_error text
);

create unique index if not exists refunds_one_active_request
  on public.refunds(order_id, amount_kobo, status)
  where status in ('requested', 'processing');

alter table public.refunds enable row level security;
create policy "customers can read own refunds"
  on public.refunds for select to authenticated
  using (exists (select 1 from public.orders o where o.order_id = refunds.order_id and o.customer_user_id = auth.uid()));

create or replace function public.admin_request_refund(p_order_id uuid, p_amount_kobo bigint, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare payment_row record; already_refunded bigint; new_refund uuid;
begin
  if not public.is_staff('admin') then raise exception 'admin MFA required'; end if;
  if p_amount_kobo <= 0 or length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'invalid refund request'; end if;
  select pi.payment_intent_id, pi.amount_kobo, pi.status, pi.refunded_kobo into payment_row from public.payment_intents pi where pi.order_id = p_order_id for update;
  if payment_row.payment_intent_id is null or payment_row.status <> 'successful' then raise exception 'payment is not refundable'; end if;
  select coalesce(sum(r.amount_kobo) filter (where r.status in ('requested', 'processing', 'successful')), 0) into already_refunded from public.refunds r where r.order_id = p_order_id;
  if already_refunded + p_amount_kobo > payment_row.amount_kobo then raise exception 'refund exceeds captured payment'; end if;
  insert into public.refunds(order_id, payment_intent_id, amount_kobo, reason, requested_by) values (p_order_id, payment_row.payment_intent_id, p_amount_kobo, trim(p_reason), auth.uid()) returning refund_id into new_refund;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(), 'request_refund', 'order', p_order_id::text, jsonb_build_object('refund_id', new_refund, 'amount_kobo', p_amount_kobo, 'reason', trim(p_reason)));
  return new_refund;
end;
$$;

grant execute on function public.admin_request_refund(uuid, bigint, text) to authenticated;
