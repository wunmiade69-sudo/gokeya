-- Merchant catalog foundation.

create table if not exists public.categories (
  category_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (merchant_id, name)
);

create table if not exists public.products (
  product_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  category_id uuid references public.categories(category_id) on delete set null,
  name text not null,
  description text not null default '',
  price_kobo bigint not null check (price_kobo >= 0),
  sale_price_kobo bigint check (sale_price_kobo is null or sale_price_kobo >= 0),
  sku text,
  stock_status text not null default 'in_stock' check (stock_status in ('in_stock', 'low_stock', 'out_of_stock', 'service')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.categories enable row level security;
alter table public.products enable row level security;

create policy "merchant owners manage categories"
  on public.categories for all to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = public.categories.merchant_id and m.owner_user_id = auth.uid() and m.verification_status in ('draft', 'needs_more_information', 'approved')))
  with check (exists (select 1 from public.merchants m where m.merchant_id = public.categories.merchant_id and m.owner_user_id = auth.uid()));

create policy "merchant owners manage products"
  on public.products for all to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = public.products.merchant_id and m.owner_user_id = auth.uid() and m.verification_status in ('draft', 'needs_more_information', 'approved')))
  with check (exists (select 1 from public.merchants m where m.merchant_id = public.products.merchant_id and m.owner_user_id = auth.uid()));

create policy "public can read active approved products"
  on public.products for select to anon, authenticated
  using (is_active = true and exists (select 1 from public.merchants m where m.merchant_id = public.products.merchant_id and m.verification_status = 'approved'));
