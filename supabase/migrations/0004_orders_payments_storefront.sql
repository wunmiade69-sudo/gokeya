-- Customer storefront, orders, and server-owned payment state.

alter table public.merchants add column if not exists store_slug text;
create unique index if not exists merchants_store_slug_unique on public.merchants(store_slug) where store_slug is not null;

create table if not exists public.orders (
  order_id uuid primary key default gen_random_uuid(),
  public_reference text not null unique,
  merchant_id uuid not null references public.merchants(merchant_id) on delete restrict,
  customer_user_id uuid references auth.users(id) on delete set null,
  customer_full_name text not null,
  customer_phone text not null,
  customer_email text,
  fulfilment_method text not null check (fulfilment_method in ('delivery', 'pickup')),
  house_address text,
  state text,
  lga text,
  landmark text,
  delivery_note text,
  subtotal_kobo bigint not null check (subtotal_kobo >= 0),
  delivery_fee_kobo bigint not null default 0 check (delivery_fee_kobo >= 0),
  paxi_fee_kobo bigint not null default 0 check (paxi_fee_kobo >= 0),
  total_kobo bigint not null check (total_kobo >= 0),
  currency text not null default 'NGN',
  status text not null default 'pending_payment' check (status in ('pending_payment', 'paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered', 'payment_failed', 'cancelled', 'refunded', 'delivery_failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  order_item_id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(order_id) on delete cascade,
  product_id uuid not null references public.products(product_id) on delete restrict,
  product_name text not null,
  unit_price_kobo bigint not null check (unit_price_kobo >= 0),
  quantity integer not null check (quantity > 0),
  line_total_kobo bigint not null check (line_total_kobo >= 0)
);

create table if not exists public.payment_intents (
  payment_intent_id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(order_id) on delete cascade,
  provider text not null default 'flutterwave',
  provider_reference text,
  amount_kobo bigint not null check (amount_kobo >= 0),
  currency text not null default 'NGN',
  status text not null default 'created' check (status in ('created', 'pending', 'successful', 'failed', 'refunded')),
  payment_link text,
  provider_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payment_intents enable row level security;

create policy "customers can read their own orders"
  on public.orders for select to authenticated
  using (customer_user_id = auth.uid());

create policy "merchant owners can read their orders"
  on public.orders for select to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = public.orders.merchant_id and m.owner_user_id = auth.uid()));

create policy "customers can read their order items"
  on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.order_id = public.order_items.order_id and o.customer_user_id = auth.uid()));

create policy "merchant owners can read their order items"
  on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o join public.merchants m on m.merchant_id = o.merchant_id where o.order_id = public.order_items.order_id and m.owner_user_id = auth.uid()));

create policy "customers can read their payment intents"
  on public.payment_intents for select to authenticated
  using (exists (select 1 from public.orders o where o.order_id = public.payment_intents.order_id and o.customer_user_id = auth.uid()));

create or replace function public.get_public_storefront(p_slug text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare result json;
begin
  select json_build_object(
    'merchant_id', m.merchant_id,
    'store_slug', m.store_slug,
    'display_name', m.display_name,
    'category', m.category,
    'business_phone', m.business_phone,
    'state', m.state,
    'lga', m.lga,
    'products', coalesce((select json_agg(json_build_object(
      'product_id', p.product_id,
      'merchant_id', p.merchant_id,
      'name', p.name,
      'description', p.description,
      'price_kobo', p.price_kobo,
      'sale_price_kobo', p.sale_price_kobo,
      'stock_status', p.stock_status
    ) order by p.created_at desc) from public.products p where p.merchant_id = m.merchant_id and p.is_active = true), '[]'::json)
  ) into result
  from public.merchants m
  where m.store_slug = p_slug and m.verification_status = 'approved';
  return result;
end;
$$;
