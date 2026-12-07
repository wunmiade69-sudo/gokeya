-- Inventory & Atomic Stock Reservation System
-- Adds stock quantity tracking, reservations with TTL, prevents overselling.

-- Add stock columns to products
alter table public.products
  add column if not exists stock_quantity integer not null default 0 check (stock_quantity >= 0),
  add column if not exists reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  add column if not exists low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0);

-- Stock reservations table (short-lived, TTL via pg_cron cleanup)
create table if not exists public.stock_reservations (
  reservation_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  order_id uuid references public.orders(order_id) on delete set null,
  quantity integer not null check (quantity > 0),
  status text not null default 'active' check (status in ('active', 'confirmed', 'released', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_stock_reservations_product on public.stock_reservations(product_id);
create index if not exists idx_stock_reservations_order on public.stock_reservations(order_id);
create index if not exists idx_stock_reservations_expires on public.stock_reservations(expires_at) where status = 'active';

alter table public.stock_reservations enable row level security;

-- Service role manages reservations (checkout, reconciliation workers)
create policy "service_role full access stock reservations"
  on public.stock_reservations for all to service_role
  using (true) with check (true);

-- Merchant owners can view their product reservations
create policy "merchant owners view stock reservations"
  on public.stock_reservations for select to authenticated
  using (exists (
    select 1 from public.products p
    join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = stock_reservations.product_id and m.owner_user_id = auth.uid()
  ));

-- RPC: Reserve stock atomically (call from checkout before payment)
create or replace function public.reserve_stock(
  p_items jsonb,
  p_order_id uuid,
  p_ttl_minutes integer
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_reservation_id uuid;
  v_reserved boolean := true;
  v_reservation_ids uuid[] := '{}';
  v_product_record record;
  v_available_qty integer;
begin
  -- Validate all items first
  for v_item in select * from jsonb_array_elements(p_items) loop
    select stock_quantity, reserved_quantity into v_product_record
    from public.products
    where product_id = (v_item->>'product_id')::uuid
    for update;

    if not found then
      return json_build_object('success', false, 'error', format('Product %s not found', v_item->>'product_id'));
    end if;

    v_available_qty := v_product_record.stock_quantity - v_product_record.reserved_quantity;
    if v_available_qty < (v_item->>'quantity')::int then
      v_reserved := false;
      return json_build_object('success', false, 'error', format('Insufficient stock for product %s. Available: %s', v_item->>'product_id', v_available_qty));
    end if;
  end loop;

  -- All items available, create reservations
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.stock_reservations (product_id, order_id, quantity, expires_at)
    values ((v_item->>'product_id')::uuid, p_order_id, (v_item->>'quantity')::int, now() + (p_ttl_minutes || ' minutes')::interval)
    returning reservation_id into v_reservation_id;

    update public.products
    set reserved_quantity = reserved_quantity + (v_item->>'quantity')::int, updated_at = now()
    where product_id = (v_item->>'product_id')::uuid;

    v_reservation_ids := array_append(v_reservation_ids, v_reservation_id);
  end loop;

  return json_build_object('success', true, 'reservation_ids', v_reservation_ids);
end;
$$;

-- RPC: Confirm reservation (call after payment verification)
create or replace function public.confirm_stock_reservation(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reservation record;
begin
  for v_reservation in
    select sr.reservation_id, sr.product_id, sr.quantity
    from public.stock_reservations sr
    where sr.order_id = p_order_id and sr.status = 'active'
    for update
  loop
    update public.stock_reservations
    set status = 'confirmed', updated_at = now()
    where reservation_id = v_reservation.reservation_id;

    update public.products
    set stock_quantity = stock_quantity - v_reservation.quantity,
        reserved_quantity = reserved_quantity - v_reservation.quantity,
        updated_at = now()
    where product_id = v_reservation.product_id;
  end loop;

  return true;
end;
$$;

-- RPC: Release reservation (call on payment failure, cancellation, expiry)
create or replace function public.release_stock_reservation(
  p_order_id uuid,
  p_reservation_ids uuid[]
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reservation record;
begin
  if p_order_id is not null then
    for v_reservation in
      select sr.reservation_id, sr.product_id, sr.quantity
      from public.stock_reservations sr
      where sr.order_id = p_order_id and sr.status = 'active'
      for update
    loop
      update public.stock_reservations
      set status = 'released', updated_at = now()
      where reservation_id = v_reservation.reservation_id;

      update public.products
      set reserved_quantity = greatest(reserved_quantity - v_reservation.quantity, 0), updated_at = now()
      where product_id = v_reservation.product_id;
    end loop;
  elsif p_reservation_ids is not null then
    for v_reservation in
      select sr.reservation_id, sr.product_id, sr.quantity
      from public.stock_reservations sr
      where sr.reservation_id = any(p_reservation_ids) and sr.status = 'active'
      for update
    loop
      update public.stock_reservations
      set status = 'released', updated_at = now()
      where reservation_id = v_reservation.reservation_id;

      update public.products
      set reserved_quantity = greatest(reserved_quantity - v_reservation.quantity, 0), updated_at = now()
      where product_id = v_reservation.product_id;
    end loop;
  end if;

  return true;
end;
$$;

-- RPC: Cleanup expired reservations (called by pg_cron job)
create or replace function public.cleanup_expired_stock_reservations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released_count integer := 0;
  v_reservation record;
begin
  for v_reservation in
    select sr.reservation_id, sr.product_id, sr.quantity
    from public.stock_reservations sr
    where sr.status = 'active' and sr.expires_at <= now()
    for update
  loop
    update public.stock_reservations
    set status = 'expired', updated_at = now()
    where reservation_id = v_reservation.reservation_id;

    update public.products
    set reserved_quantity = greatest(reserved_quantity - v_reservation.quantity, 0), updated_at = now()
    where product_id = v_reservation.product_id;

    v_released_count := v_released_count + 1;
  end loop;

  return v_released_count;
end;
$$;

-- RPC: Get available stock for product (public)
create or replace function public.get_product_availability(p_product_id uuid)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'product_id', p.product_id,
    'stock_quantity', p.stock_quantity,
    'reserved_quantity', p.reserved_quantity,
    'available_quantity', p.stock_quantity - p.reserved_quantity,
    'stock_status', p.stock_status,
    'low_stock_threshold', p.low_stock_threshold
  )
  from public.products p
  where p.product_id = p_product_id
    and p.is_active = true
    and exists (select 1 from public.merchants m where m.merchant_id = p.merchant_id and m.verification_status = 'approved');
$$;

grant execute on function public.reserve_stock(jsonb, uuid, integer) to service_role;
grant execute on function public.confirm_stock_reservation(uuid) to service_role;
grant execute on function public.release_stock_reservation(uuid, uuid[]) to service_role;
grant execute on function public.cleanup_expired_stock_reservations() to service_role;
grant execute on function public.get_product_availability(uuid) to anon, authenticated;