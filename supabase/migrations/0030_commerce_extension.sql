-- Commerce extension: wishlists, customer addresses, product images/variants,
-- store branding, order tracking, reviews, inventory audit.
-- ADDITIVE + backward compatible. Pending owner approval before applying.

-- 1. Customer wishlists
create table if not exists public.wishlists (
  wishlist_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(product_id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);
alter table public.wishlists enable row level security;
create policy "users manage own wishlist" on public.wishlists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2. Customer addresses
create table if not exists public.customer_addresses (
  address_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Home',
  full_name text not null,
  phone text not null,
  address_line1 text not null,
  address_line2 text,
  city text not null,
  state text not null,
  lga text,
  postal_code text,
  delivery_instructions text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.customer_addresses enable row level security;
create policy "users manage own addresses" on public.customer_addresses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create index if not exists idx_customer_addresses_user on public.customer_addresses(user_id);

-- Only one default address per user
create or replace function public.enforce_single_default_address()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_default then
    update public.customer_addresses set is_default = false
    where user_id = new.user_id and address_id <> new.address_id and is_default = true;
  end if;
  return new;
end; $$;
drop trigger if exists enforce_single_default_address on public.customer_addresses;
create trigger enforce_single_default_address before insert or update on public.customer_addresses
  for each row execute function public.enforce_single_default_address();

-- 3. Multiple product images
create table if not exists public.product_images (
  image_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  image_url text not null,
  position integer not null default 0,
  is_primary boolean not null default false,
  alt_text text,
  created_at timestamptz not null default now()
);
alter table public.product_images enable row level security;
create policy "merchant owners manage product images" on public.product_images for all to authenticated
  using (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_images.product_id and m.owner_user_id = auth.uid()))
  with check (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_images.product_id and m.owner_user_id = auth.uid()));
create policy "public reads product images" on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_images.product_id and p.is_active = true and m.verification_status = 'approved'));
create index if not exists idx_product_images_product on public.product_images(product_id, position);

create or replace function public.enforce_single_primary_image()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_primary then
    update public.product_images set is_primary = false
    where product_id = new.product_id and image_id <> new.image_id and is_primary = true;
  end if;
  return new;
end; $$;
drop trigger if exists enforce_single_primary_image on public.product_images;
create trigger enforce_single_primary_image before insert or update on public.product_images
  for each row execute function public.enforce_single_primary_image();

-- 4. Product variants
create table if not exists public.product_variants (
  variant_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  name text not null,
  sku text,
  price_kobo bigint not null check (price_kobo >= 0),
  sale_price_kobo bigint check (sale_price_kobo is null or sale_price_kobo >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.product_variants enable row level security;
create policy "merchant owners manage variants" on public.product_variants for all to authenticated
  using (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_variants.product_id and m.owner_user_id = auth.uid()))
  with check (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_variants.product_id and m.owner_user_id = auth.uid()));
create policy "public reads active variants" on public.product_variants for select to anon, authenticated
  using (is_active = true and exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_variants.product_id and p.is_active = true and m.verification_status = 'approved'));

-- 5. Store branding columns
alter table public.merchants
  add column if not exists store_logo_url text,
  add column if not exists store_cover_url text,
  add column if not exists store_description text;

-- Store assets bucket: public read, owner-only write
insert into storage.buckets (id, name, public) values ('store-assets', 'store-assets', true)
  on conflict (id) do update set public = excluded.public;
create policy "merchant owners upload store assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'store-assets' and exists (
    select 1 from public.merchants m where m.merchant_id::text = split_part(name, '/', 1) and m.owner_user_id = auth.uid()
  ));
create policy "merchant owners update store assets" on storage.objects for update to authenticated
  using (bucket_id = 'store-assets' and exists (
    select 1 from public.merchants m where m.merchant_id::text = split_part(name, '/', 1) and m.owner_user_id = auth.uid()
  ));
create policy "merchant owners delete store assets" on storage.objects for delete to authenticated
  using (bucket_id = 'store-assets' and exists (
    select 1 from public.merchants m where m.merchant_id::text = split_part(name, '/', 1) and m.owner_user_id = auth.uid()
  ));

-- 6. Order tracking reference (merchant-managed fulfilment data, not payment status)
alter table public.orders add column if not exists tracking_reference text;

-- 7. Product reviews (only for real purchases, enforced by app logic)
create table if not exists public.product_reviews (
  review_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(order_id) on delete set null,
  rating integer not null check (rating between 1 and 5),
  title text,
  body text,
  is_approved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.product_reviews enable row level security;
create policy "public reads approved reviews" on public.product_reviews for select to anon, authenticated
  using (is_approved = true);
create policy "users manage own reviews" on public.product_reviews for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 8. Inventory audit history
create table if not exists public.inventory_audit (
  audit_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  previous_quantity integer not null,
  new_quantity integer not null,
  reason text,
  created_at timestamptz not null default now()
);
alter table public.inventory_audit enable row level security;
create policy "merchant owners read inventory audit" on public.inventory_audit for select to authenticated
  using (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = inventory_audit.product_id and m.owner_user_id = auth.uid()));
create policy "service role full inventory audit" on public.inventory_audit for all to service_role
  using (true) with check (true);

-- 9. Grant execute on internal RPCs to service role only
revoke execute on function public.enforce_single_default_address() from public, anon, authenticated;
grant execute on function public.enforce_single_default_address() to service_role;
revoke execute on function public.enforce_single_primary_image() from public, anon, authenticated;
grant execute on function public.enforce_single_primary_image() to service_role;
