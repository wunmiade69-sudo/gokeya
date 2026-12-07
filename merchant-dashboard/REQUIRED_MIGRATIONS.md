# Required Supabase migrations (documentation only)

These changes are **not applied** by this dashboard. Apply them with the Supabase CLI / SQL editor in the order below if you want the corresponding features to work beyond their fallbacks. All queries are scoped to the authenticated merchant (`merchant_id` + RLS), and no migration here grants merchants the ability to change payment state.

Existing infrastructure already in this repository (do not duplicate):

- `storage.buckets` entry `product-images` (public read, owner-scoped write) — `supabase/migrations/0007_product_images.sql`.
- `products.image_url` — `0007_product_images.sql`.
- `products.stock_quantity`, `products.reserved_quantity`, `products.low_stock_threshold` — `0018_inventory_stock_reservation.sql`.
- `merchants.verification_status` — `0002_merchants_kyc_admin.sql` (values include `draft`, `submitted`, `under_review`, `approved`, `rejected`, `suspended`, plus `needs_more_information` and `expired`).
- `merchant_update_order_status(uuid, text, text)` RPC with strict transition checking — `0011_order_lookup_notification_outbox.sql` (also `0006`).
- `coupon_redemptions`, `merchant_coupons`, `referral_attributions`, `merchant_referral_campaigns` — `0016`, `0017`.
- Merchant-owner SELECT on `referral_attributions` — `0017`.

---

## 1. `product_images` table (multi-image galleries)

The uploader probes this table via REST. If it is missing, it falls back to `products.image_url` (primary image only) and displays a notice to the merchant.

```sql
create table if not exists public.product_images (
  image_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  image_url text not null,
  position integer not null default 0 check (position >= 0),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_images_product on public.product_images(product_id, position);

alter table public.product_images enable row level security;

create policy "merchant owners manage product images"
  on public.product_images for all to authenticated
  using (exists (
    select 1 from public.merchants m
    where m.merchant_id = public.product_images.merchant_id and m.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.merchants m
    where m.merchant_id = public.product_images.merchant_id and m.owner_user_id = auth.uid()
  ));

-- Public storefront reads (optional; only approved merchants are shown publicly).
create policy "public can read product images of approved stores"
  on public.product_images for select to anon, authenticated
  using (exists (
    select 1 from public.merchants m
    where m.merchant_id = public.product_images.merchant_id
      and m.verification_status = 'approved'
  ));

-- Only one primary image per product.
create unique index if not exists product_images_single_primary
  on public.product_images(product_id) where is_primary;
```

The uploader writes `product_id`, `merchant_id`, `image_url`, `position`, `is_primary`; updates `position`/`is_primary` when reordered or re-selected; deletes rows on removal; and always mirrors the primary URL into `products.image_url` for the current storefront function (`get_public_storefront`, `0008`). Consider extending that function to return a `images` array from `product_images`.

Note: the existing storage insert policy from `0007` allows uploads only while `verification_status` is `draft`, `needs_more_information` or `approved`. Merchants in `submitted` / `under_review` will see a storage policy error until that policy is widened (if desired).

## 2. Store branding (`store-assets` bucket + merchant columns)

Files are uploaded to `store-assets/{merchant_id}/{logo|cover}/{timestamp}-{filename}`. Public URLs are saved to `merchants.store_logo_url` and `merchants.store_cover_url`.

```sql
insert into storage.buckets (id, name, public)
values ('store-assets', 'store-assets', true)
on conflict (id) do update set public = excluded.public;

alter table public.merchants
  add column if not exists store_logo_url text,
  add column if not exists store_cover_url text;

create policy "merchant owners upload store assets"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'store-assets'
    and exists (
      select 1 from public.merchants m
      where m.merchant_id::text = split_part(name, '/', 1)
        and m.owner_user_id = auth.uid()
    )
  );

create policy "merchant owners update store assets"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'store-assets'
    and exists (
      select 1 from public.merchants m
      where m.merchant_id::text = split_part(name, '/', 1)
        and m.owner_user_id = auth.uid()
    )
  );

create policy "merchant owners delete store assets"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'store-assets'
    and exists (
      select 1 from public.merchants m
      where m.merchant_id::text = split_part(name, '/', 1)
        and m.owner_user_id = auth.uid()
    )
  );

create policy "public can read store assets"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'store-assets');
```

**RLS caveat:** the existing policy `owners can update editable merchant` (`0013`) only permits owner updates while `verification_status` is `draft`, `needs_more_information` or `submitted`. An approved merchant therefore cannot save branding until a policy allows it. Do **not** simply allow owners to update every merchant column — that would let them self-approve. Prefer a narrow trigger that restricts owner-writable columns, for example:

```sql
create or replace function public.protect_owner_merchant_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('request.jwt.claim.role', true) = 'service_role'
     or public.is_staff('kyc_reviewer') then
    return new;
  end if;
  if new.business_name is distinct from old.business_name
     or new.display_name is distinct from old.display_name
     or new.category is distinct from old.category
     or new.verification_status is distinct from old.verification_status
     or new.owner_user_id is distinct from old.owner_user_id then
    raise exception 'Only draft merchants or staff may change core profile or verification fields.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_owner_merchant_fields on public.merchants;
create trigger trg_protect_owner_merchant_fields
  before update on public.merchants
  for each row execute function public.protect_owner_merchant_fields();

drop policy if exists "owners can update own merchant branding" on public.merchants;
create policy "owners can update own merchant branding"
  on public.merchants for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());
```

## 3. Order tracking reference

`orders.tracking_reference` does not exist yet. Add the column plus an owner update path that is **limited to this column only** (never `status`, `payment_intent`, totals, etc.):

```sql
alter table public.orders add column if not exists tracking_reference text;

create or replace function public.protect_order_owner_updates()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('request.jwt.claim.role', true) = 'service_role'
     or public.is_staff() then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.total_kobo is distinct from old.total_kobo
     or new.subtotal_kobo is distinct from old.subtotal_kobo
     or new.delivery_fee_kobo is distinct from old.delivery_fee_kobo
     or new.paxi_fee_kobo is distinct from old.paxi_fee_kobo
     or new.customer_user_id is distinct from old.customer_user_id
     or new.fulfilment_method is distinct from old.fulfilment_method then
    raise exception 'Merchants may only update the tracking reference.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_order_owner_updates on public.orders;
create trigger trg_protect_order_owner_updates
  before update on public.orders
  for each row execute function public.protect_order_owner_updates();

create policy "merchant owners can update order tracking"
  on public.orders for update to authenticated
  using (exists (
    select 1 from public.merchants m
    where m.merchant_id = public.orders.merchant_id and m.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.merchants m
    where m.merchant_id = public.orders.merchant_id and m.owner_user_id = auth.uid()
  ));
```

Alternatively expose an RPC `merchant_update_order_tracking(p_order_id uuid, p_tracking_reference text)` that checks ownership and updates only this column.

Merchant status changes must continue to go through `merchant_update_order_status`. The dashboard never patches `orders.status`; payment states (`pending_payment`, `paid`, `payment_failed`, `refunded`) are server-owned.

## 4. Coupon redemption analytics

`coupon_redemptions` currently grants SELECT to customers (own rows) and INSERT to `service_role`, but not to merchant owners. Analytics shows coupon usage counts from `merchant_coupons.usage_count` and explicitly labels that discount totals are unavailable until this policy exists:

```sql
create policy "merchant owners can read coupon redemptions"
  on public.coupon_redemptions for select to authenticated
  using (exists (
    select 1 from public.merchant_coupons c
    join public.merchants m on m.merchant_id = c.merchant_id
    where c.coupon_id = public.coupon_redemptions.coupon_id
      and m.owner_user_id = auth.uid()
  ));
```

## 5. Inventory editability note

Merchants update `products.stock_quantity` and `products.low_stock_threshold` via REST; RLS already permits owner-scoped updates (`0003`, `0018`). `reserved_quantity` is maintained by the reservation RPCs in `0018` and must not be writable by the dashboard. Quantities on paid orders are historical records (see `order_items`) and cannot be edited — refunds/reconciliation are server-side only.
