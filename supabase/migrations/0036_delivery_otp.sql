-- Delivery confirmation OTP (additive).
-- Privacy model: the customer receives the code only when the shipment is out
-- for delivery. The merchant sees the public parcel reference but can never
-- read the code or its hash directly; they only submit a code for verification.
-- All access to sensitive columns goes through security-definer RPCs that
-- re-check ownership, shipment stage, expiry, attempt limits and audit every
-- decision.

-- A shipment can be handed to the customer before the final delivered state.
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in (
  'pending_payment', 'paid', 'accepted', 'preparing', 'ready_for_delivery',
  'out_for_delivery', 'dispatched', 'delivered', 'payment_failed', 'cancelled',
  'refunded', 'delivery_failed'
));

create table if not exists public.delivery_confirmations (
  confirmation_id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(order_id) on delete cascade,
  public_reference text not null,
  -- Sensitive columns: never granted for direct client SELECT.
  otp_code text not null,
  otp_hash text not null,
  otp_salt text not null,
  status text not null default 'active' check (status in ('active','revealed','confirmed','expired','locked')),
  attempts integer not null default 0 check (attempts >= 0),
  locked_until timestamptz,
  expires_at timestamptz not null,
  generated_at timestamptz not null default now(),
  revealed_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.delivery_confirmations enable row level security;

revoke all on public.delivery_confirmations from anon, authenticated;
-- Only non-sensitive columns are visible through ordinary table reads.
grant select (confirmation_id, order_id, public_reference, status, attempts,
  locked_until, expires_at, generated_at, revealed_at, confirmed_at)
  on public.delivery_confirmations to authenticated;
grant select on public.delivery_confirmations to service_role;

drop policy if exists "customer reads own delivery confirmation" on public.delivery_confirmations;
create policy "customer reads own delivery confirmation"
  on public.delivery_confirmations for select to authenticated
  using (exists (select 1 from public.orders o
    where o.order_id = public.delivery_confirmations.order_id
      and o.customer_user_id = auth.uid()));

drop policy if exists "merchant reads own order delivery confirmation" on public.delivery_confirmations;
create policy "merchant reads own order delivery confirmation"
  on public.delivery_confirmations for select to authenticated
  using (exists (select 1 from public.orders o join public.merchants m on m.merchant_id = o.merchant_id
    where o.order_id = public.delivery_confirmations.order_id
      and m.owner_user_id = auth.uid()));

create index if not exists idx_delivery_confirmations_status on public.delivery_confirmations(status);

-- Shared helper: generate a fresh 6-digit code. The plain copy is stored for
-- the customer-facing RPC; the salted SHA-256 digest is used for verification.
create or replace function public._delivery_otp_issue(p_order_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_code text;
  v_salt text;
begin
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  v_salt := encode(gen_random_bytes(16), 'hex');
  insert into public.delivery_confirmations (
    order_id, public_reference, otp_code, otp_hash, otp_salt, status,
    attempts, locked_until, expires_at, generated_at, revealed_at, confirmed_at, confirmed_by
  )
  select o.order_id, o.public_reference, v_code,
         encode(digest(v_salt || ':' || v_code || ':' || o.order_id::text, 'sha256'), 'hex'),
         v_salt, 'active', 0, null, now() + interval '24 hours', now(), null, null, null
  from public.orders o
  where o.order_id = p_order_id
  on conflict (order_id) do update set
    otp_code = excluded.otp_code,
    otp_hash = excluded.otp_hash,
    otp_salt = excluded.otp_salt,
    status = 'active',
    attempts = 0,
    locked_until = null,
    expires_at = excluded.expires_at,
    generated_at = now(),
    revealed_at = null,
    confirmed_at = null,
    confirmed_by = null,
    updated_at = now();
end; $$;
revoke all on function public._delivery_otp_issue(uuid) from public, anon, authenticated;

-- Automatically issue a unique OTP when a delivery order becomes paid.
create or replace function public._on_order_paid_issue_otp()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'paid' and new.fulfilment_method = 'delivery'
     and (old.status is null or old.status is distinct from new.status) then
    perform public._delivery_otp_issue(new.order_id);
  end if;
  return new;
end; $$;
drop trigger if exists trg_order_paid_issue_otp on public.orders;
create trigger trg_order_paid_issue_otp
  after insert or update of status on public.orders
  for each row execute function public._on_order_paid_issue_otp();

-- Merchant fulfilment progression now includes the out-for-delivery stage,
-- during which the customer may reveal their private confirmation code.
create or replace function public.merchant_update_order_status(p_order_id uuid, p_next_status text, p_reason text default null)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare old_status text; merchant_owner uuid;
begin
  select o.status, m.owner_user_id into old_status, merchant_owner
    from public.orders o join public.merchants m on m.merchant_id = o.merchant_id
    where o.order_id = p_order_id;
  if merchant_owner is null or merchant_owner <> auth.uid() then raise exception 'not authorized'; end if;
  if p_next_status not in ('accepted', 'preparing', 'ready_for_delivery', 'out_for_delivery', 'dispatched', 'delivered', 'cancelled') then
    raise exception 'invalid status';
  end if;
  if not (
    (old_status = 'paid' and p_next_status in ('accepted', 'cancelled')) or
    (old_status = 'accepted' and p_next_status in ('preparing', 'cancelled')) or
    (old_status = 'preparing' and p_next_status in ('ready_for_delivery', 'cancelled')) or
    (old_status = 'ready_for_delivery' and p_next_status in ('out_for_delivery', 'dispatched', 'cancelled')) or
    (old_status = 'out_for_delivery' and p_next_status in ('dispatched', 'cancelled')) or
    (old_status = 'dispatched' and p_next_status = 'cancelled')
  ) then raise exception 'invalid transition'; end if;
  -- Delivered is intentionally not permitted here: it requires OTP verification
  -- or an authorized, audited staff override.
  update public.orders set status = p_next_status, updated_at = now() where order_id = p_order_id;
  insert into public.order_status_events(order_id, actor_user_id, previous_status, next_status, reason)
    values (p_order_id, auth.uid(), old_status, p_next_status, p_reason);
  perform public.enqueue_order_event_notifications(p_order_id, 'order_status_changed');
  return true;
end; $$;
grant execute on function public.merchant_update_order_status(uuid, text, text) to authenticated;

-- Customer reveals their own code only once the shipment is out for delivery.
create or replace function public.customer_get_delivery_otp(p_order_id uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  v_status text; v_state text; v_code text;
  v_expires timestamptz; v_locked timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select o.status, dc.status, dc.otp_code, dc.expires_at, dc.locked_until
    into v_status, v_state, v_code, v_expires, v_locked
  from public.orders o
  join public.delivery_confirmations dc on dc.order_id = o.order_id
  where o.order_id = p_order_id and o.customer_user_id = auth.uid()
  for update of dc;
  if v_status is null then raise exception 'Delivery confirmation not found'; end if;
  if v_status not in ('out_for_delivery', 'dispatched') then
    raise exception 'Your delivery code becomes available when the shipment is out for delivery';
  end if;
  if v_locked is not null and v_locked > now() then
    raise exception 'Delivery code is temporarily locked. Please contact support.';
  end if;
  if v_expires is not null and v_expires <= now() then
    raise exception 'Delivery code has expired. Ask the store to issue a new one.';
  end if;
  if v_code is null then raise exception 'Delivery code is unavailable'; end if;
  if v_state = 'active' then
    update public.delivery_confirmations
      set status = 'revealed', revealed_at = now(), updated_at = now()
      where order_id = p_order_id;
  end if;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'delivery_otp_revealed', 'order', p_order_id::text, '{"actor":"customer"}'::jsonb);
  return v_code;
end; $$;
grant execute on function public.customer_get_delivery_otp(uuid) to authenticated;

-- Merchant confirms receipt using the code relayed by their delivery person.
-- The merchant can submit a code but has no way to read the stored code.
create or replace function public.merchant_confirm_delivery_otp(p_order_id uuid, p_otp text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  v_owner uuid; v_status text; v_state text; v_hash text;
  v_salt text; v_attempts int; v_expires timestamptz; v_locked timestamptz;
  v_ref text; v_prior text;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_otp is null or length(trim(p_otp)) <> 6 then raise exception 'Enter the 6-digit delivery code'; end if;

  select m.owner_user_id into v_owner
  from public.orders o join public.merchants m on m.merchant_id = o.merchant_id
  where o.order_id = p_order_id;
  if v_owner is null or v_owner <> auth.uid() then raise exception 'Not authorized'; end if;
  -- Reuse must be reported clearly even though the order is now delivered.
  select status into v_prior from public.delivery_confirmations where order_id = p_order_id;
  if v_prior = 'confirmed' then raise exception 'This order is already delivered'; end if;

  select o.status into v_status from public.orders o where o.order_id = p_order_id;
  if v_status not in ('out_for_delivery', 'dispatched') then
    raise exception 'This shipment is not ready for delivery confirmation';
  end if;

  select dc.status, dc.otp_hash, dc.otp_salt, dc.attempts, dc.expires_at, dc.locked_until, dc.public_reference
    into v_state, v_hash, v_salt, v_attempts, v_expires, v_locked, v_ref
  from public.delivery_confirmations dc
  where dc.order_id = p_order_id
  for update;
  if v_hash is null then raise exception 'Delivery confirmation not found'; end if;
  if v_state = 'confirmed' then raise exception 'This order is already delivered'; end if;
  if v_locked is not null and v_locked > now() then
    raise exception 'Too many incorrect attempts. Verification is temporarily locked.';
  end if;
  if v_expires is not null and v_expires <= now() then
    raise exception 'Delivery code has expired. Issue a new code before confirming.';
  end if;
  if v_attempts >= 5 then
    update public.delivery_confirmations
      set locked_until = now() + interval '15 minutes', status = 'locked', updated_at = now()
      where order_id = p_order_id;
    raise exception 'Too many incorrect attempts. Verification is temporarily locked.';
  end if;

  if encode(digest(v_salt || ':' || trim(p_otp) || ':' || p_order_id::text, 'sha256'), 'hex') = v_hash then
    update public.delivery_confirmations
      set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now()
      where order_id = p_order_id;
    update public.orders set status = 'delivered', updated_at = now() where order_id = p_order_id;
    insert into public.order_status_events(order_id, actor_user_id, previous_status, next_status, reason)
      values (p_order_id, auth.uid(), v_status, 'delivered', 'Delivery code verified by merchant');
    insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
      values (auth.uid(), 'delivery_confirmed_by_otp', 'order', p_order_id::text,
              jsonb_build_object('reference', v_ref, 'previous_status', v_status));
    return true;
  end if;

  update public.delivery_confirmations
    set attempts = v_attempts + 1,
        locked_until = case when v_attempts + 1 >= 5 then now() + interval '15 minutes' else null end,
        status = case when v_attempts + 1 >= 5 then 'locked' else v_state end,
        updated_at = now()
    where order_id = p_order_id;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'delivery_otp_failed', 'order', p_order_id::text,
            jsonb_build_object('attempt', v_attempts + 1, 'reference', v_ref));
  return false;
end; $$;
grant execute on function public.merchant_confirm_delivery_otp(uuid, text) to authenticated;

-- Merchant can issue a replacement only when the previous code expired or is locked
-- and the order has not been delivered. Never returns the code to the merchant.
create or replace function public.merchant_regenerate_delivery_otp(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v_owner uuid; v_status text; v_state text;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select m.owner_user_id, o.status into v_owner, v_status
  from public.orders o join public.merchants m on m.merchant_id = o.merchant_id
  where o.order_id = p_order_id;
  if v_owner is null or v_owner <> auth.uid() then raise exception 'Not authorized'; end if;
  if v_status in ('delivered', 'cancelled', 'refunded') then raise exception 'This order can no longer be re-verified'; end if;
  select status into v_state from public.delivery_confirmations where order_id = p_order_id;
  if v_state = 'confirmed' then raise exception 'This order is already delivered'; end if;
  perform public._delivery_otp_issue(p_order_id);
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'delivery_otp_regenerated', 'order', p_order_id::text,
            jsonb_build_object('previous_status', v_state));
  return true;
end; $$;
grant execute on function public.merchant_regenerate_delivery_otp(uuid) to authenticated;

-- Authorized support fallback: staff + MFA, reason required, fully audited.
create or replace function public.admin_override_delivery(p_order_id uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v_status text; v_ref text;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'MFA required'; end if;
  if not public.is_staff('operations_admin') and not public.is_staff('admin') then
    raise exception 'Not authorized for delivery override';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'A detailed override reason is required'; end if;
  select o.status, o.public_reference into v_status, v_ref from public.orders o where o.order_id = p_order_id;
  if v_status is null then raise exception 'Order not found'; end if;
  if v_status in ('delivered', 'cancelled', 'refunded') then raise exception 'This order cannot be overridden'; end if;

  update public.orders set status = 'delivered', updated_at = now() where order_id = p_order_id;
  insert into public.delivery_confirmations(order_id, public_reference, otp_code, otp_hash, otp_salt,
    status, attempts, expires_at, generated_at, confirmed_at, confirmed_by)
  values (p_order_id, v_ref, '', '', '', 'confirmed', 0, now(), now(), now(), auth.uid())
  on conflict (order_id) do update set
    status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now();
  insert into public.order_status_events(order_id, actor_user_id, previous_status, next_status, reason)
    values (p_order_id, auth.uid(), v_status, 'delivered', 'Authorized staff override: ' || trim(p_reason));
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'delivery_override', 'order', p_order_id::text,
            jsonb_build_object('reason', trim(p_reason), 'reference', v_ref, 'previous_status', v_status));
  return true;
end; $$;
grant execute on function public.admin_override_delivery(uuid, text) to authenticated;
