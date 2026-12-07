-- 0046_public_read_visibility.rollback.sql
-- Manual rollback for 0046_public_read_visibility.sql.
--
-- This restores the previous (broken) policies exactly. After it is applied:
--   * an ordinary shopper and an anonymous visitor can no longer read
--     public.products, public.product_images or public.product_variants
--     directly, so the customer wishlist renders every saved item as
--     "No longer available" and the public product gallery stays empty;
--   * public.merchant_referral_campaigns becomes invisible to the public;
--   * a customer can no longer read the status history of their own order.
--
-- Keep this file outside the automatic migration path: it is applied by hand
-- only, and only when the owner asks for it.

-- ------------------------------------------------------------------ products
drop policy if exists "public can read approved products from approved stores"
  on public.products;

create policy "public can read approved products from approved stores"
  on public.products for select to anon, authenticated
  using (
    is_active = true
    and approval_status = 'approved'
    and exists (
      select 1
      from public.merchants m
      where m.merchant_id = products.merchant_id
        and m.verification_status = 'approved'
    )
  );

-- ------------------------------------------------------------- product images
drop policy if exists "public reads product images"
  on public.product_images;

create policy "public reads product images"
  on public.product_images for select to anon, authenticated
  using (
    exists (
      select 1
      from public.products p
      join public.merchants m on m.merchant_id = p.merchant_id
      where p.product_id = product_images.product_id
        and p.is_active = true
        and m.verification_status = 'approved'
    )
  );

-- ----------------------------------------------------------- product variants
drop policy if exists "public reads active variants"
  on public.product_variants;

create policy "public reads active variants"
  on public.product_variants for select to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1
      from public.products p
      join public.merchants m on m.merchant_id = p.merchant_id
      where p.product_id = product_variants.product_id
        and p.is_active = true
        and m.verification_status = 'approved'
    )
  );

-- ------------------------------------------------- merchant referral campaigns
drop policy if exists "public can view active referral campaigns"
  on public.merchant_referral_campaigns;

create policy "public can view active referral campaigns"
  on public.merchant_referral_campaigns for select to anon, authenticated
  using (
    is_active = true
    and (expires_at is null or expires_at > now())
    and starts_at <= now()
    and exists (
      select 1
      from public.merchants m
      where m.merchant_id = merchant_referral_campaigns.merchant_id
        and m.verification_status = 'approved'
    )
  );

-- ----------------------------------------------------------- order status events
drop policy if exists "merchant owners can read order events"
  on public.order_status_events;

drop policy if exists "customers can read order status events for their own orders"
  on public.order_status_events;

create policy "merchant owners can read order events"
  on public.order_status_events for select to authenticated
  using (
    exists (
      select 1
      from public.orders o
      join public.merchants m on m.merchant_id = o.merchant_id
      where o.order_id = order_status_events.order_id
        and (m.owner_user_id = auth.uid() or o.customer_user_id = auth.uid())
    )
  );

-- ------------------------------------------------------------------ helpers
drop policy if exists "public reads product images" on public.product_images;

revoke all on function public.order_belongs_to_merchant(uuid) from authenticated, service_role;
drop function if exists public.order_belongs_to_merchant(uuid);

revoke all on function public.order_belongs_to_customer(uuid) from authenticated, service_role;
drop function if exists public.order_belongs_to_customer(uuid);

revoke all on function public.owns_merchant(uuid) from authenticated, service_role;
drop function if exists public.owns_merchant(uuid);

revoke all on function public.is_publicly_listed_product(uuid) from anon, authenticated, service_role;
drop function if exists public.is_publicly_listed_product(uuid);

revoke all on function public.is_approved_merchant(uuid) from anon, authenticated, service_role;
drop function if exists public.is_approved_merchant(uuid);
