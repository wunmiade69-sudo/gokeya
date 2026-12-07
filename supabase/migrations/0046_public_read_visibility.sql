-- 0046_public_read_visibility.sql
-- Restore the public catalogue reads that row level security silently blocked.
--
-- STAGING ONLY in this repository. The production project still requires an
-- owner-approved deployment of this same file.
--
-- THE DEFECT
-- ----------
-- Migration 0044 fixed exactly one instance of this problem (the public
-- voucher list) and documented the cause clearly:
--
--   "Row level security applies to the tables a policy reads."
--
-- Four more policies were never corrected, so the same cause silently broke
-- them in exactly the same way. Each policy asks "is this store approved?"
-- with a subquery against public.merchants. public.merchants has no public
-- read policy: a row is visible only to the owner of the store or to staff.
-- So for an ordinary shopper (and for an anonymous visitor) the subquery was
-- always false, the policy never matched, and the read returned nothing.
--
-- Evidence captured on staging before this migration:
--
--   product 11111111-1111-4111-8111-111111111111
--     is_active = true, approval_status = 'approved'
--     store 4995bb0d-3d52-4049-b31e-b36bc889a8c0 is approved
--
--   service role sees the product      -> 1 row
--   the merchant owner sees it          -> 2 rows
--   staff see it                        -> 1 row
--   an ordinary signed-in customer      -> 0 rows
--   an anonymous visitor                -> 0 rows
--
-- The same check produced 0 rows for:
--
--   public.product_images             (the product gallery on the web)
--   public.product_variants           (the size/colour variants on a product)
--   public.merchant_referral_campaigns (public referral campaigns)
--
-- A fifth policy had a related but different fault.
-- "merchant owners can read order events" joins public.orders to
-- public.merchants in order to decide visibility:
--
--   exists (
--     select 1 from orders o
--       join merchants m on m.merchant_id = o.merchant_id
--     where o.order_id = order_status_events.order_id
--       and (m.owner_user_id = auth.uid() or o.customer_user_id = auth.uid())
--   )
--
-- The join to public.merchants is filtered by the merchants policies, so a
-- customer never saw the merchant row and the "o.customer_user_id = auth.uid()"
-- branch could never fire. The order timeline a shopper sees on their own
-- order was therefore always empty, while the store owner saw it correctly.
--
-- WHAT A CUSTOMER ACTUALLY SAW
-- -----------------------------
-- The customer wishlist reads the saved products directly from public.products
-- and the store name from public.merchants. Both reads returned nothing, so
-- every saved item was rendered as "No longer available" with no name, no
-- price and no picture. The public product gallery never loaded its images.
-- The order timeline was empty.
--
-- THE FIX
-- -------
-- The approval status is read through small SECURITY DEFINER helpers instead
-- of a direct subquery, in the same way migration 0044 did for vouchers:
--
--   public.is_approved_merchant(uuid)
--       the store is approved
--
--   public.is_publicly_listed_product(uuid)
--       the product is active, approved and belongs to an approved store
--
--   public.owns_merchant(uuid)
--       the caller owns the store
--
--   public.order_belongs_to_customer(uuid)
--       the order belongs to the signed-in customer
--
--   public.order_belongs_to_merchant(uuid)
--       the order belongs to a store the signed-in caller owns
--
-- The helpers return a boolean, expose no merchant, product or customer data,
-- and are granted to anon, authenticated and service_role only because a row
-- level security policy has to be able to call them.
--
-- Nothing is widened. Every condition the broken policies already stated is
-- preserved:
--
--   * a product is public only when it is active AND approved AND its store
--     is approved;
--   * an image or a variant is public only when its product is public and,
--     for a variant, the variant itself is active;
--   * a referral campaign is public only when it is active, inside its
--     start/end dates and belongs to an approved store;
--   * an order event is visible to a customer only for their own order and
--     to a store owner only for their own store.
--
-- public.merchants and public.products stay protected by their own policies:
-- no public read policy is added to either table, and no column of either
-- table becomes readable through the helpers.

-- ------------------------------------------------------------------ helpers
-- The approval helper is repeated here so this migration is self-contained
-- and does not depend on 0044 having been applied first. The definition is
-- identical to the one 0044 creates.
create or replace function public.is_approved_merchant(p_merchant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.merchants m
    where m.merchant_id = p_merchant_id
      and m.verification_status = 'approved'
  );
$$;

comment on function public.is_approved_merchant(uuid) is
  'True when the store is approved. Used by row level security policies so a public policy can check a store''s approval status without exposing public.merchants.';

revoke all on function public.is_approved_merchant(uuid) from public;
grant execute on function public.is_approved_merchant(uuid) to anon, authenticated, service_role;

-- True when the product is visible in the public catalogue. SECURITY DEFINER
-- so the products policies do not hide the row from the check itself.
create or replace function public.is_publicly_listed_product(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.products p
    where p.product_id = p_product_id
      and p.is_active = true
      and p.approval_status = 'approved'
      and public.is_approved_merchant(p.merchant_id)
  );
$$;

comment on function public.is_publicly_listed_product(uuid) is
  'True when the product is active, approved and belongs to an approved store. Used by row level security policies so a public policy can check catalogue visibility without exposing public.products.';

revoke all on function public.is_publicly_listed_product(uuid) from public;
grant execute on function public.is_publicly_listed_product(uuid) to anon, authenticated, service_role;

-- True when the signed-in caller owns the store. SECURITY DEFINER so the
-- merchants policies do not hide the row from the check itself.
create or replace function public.owns_merchant(p_merchant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.merchants m
    where m.merchant_id = p_merchant_id
      and m.owner_user_id = auth.uid()
  );
$$;

comment on function public.owns_merchant(uuid) is
  'True when the signed-in account owns the store. Used by row level security policies so a store owner can be recognised without exposing public.merchants.';

revoke all on function public.owns_merchant(uuid) from public;
grant execute on function public.owns_merchant(uuid) to authenticated, service_role;

-- True when the order belongs to the signed-in customer. SECURITY DEFINER so
-- the check does not depend on public.orders being readable by the caller:
-- the order row must not be hidden by its own policy before this test runs.
-- Only a boolean leaves the function, so no customer identity is exposed.
create or replace function public.order_belongs_to_customer(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.orders o
    where o.order_id = p_order_id
      and o.customer_user_id = auth.uid()
  );
$$;

comment on function public.order_belongs_to_customer(uuid) is
  'True when the order belongs to the signed-in customer. Used by row level security policies so a customer can see the history of their own order without exposing public.orders.';

revoke all on function public.order_belongs_to_customer(uuid) from public;
grant execute on function public.order_belongs_to_customer(uuid) to authenticated, service_role;

-- True when the order belongs to a store the signed-in caller owns. Same
-- reasoning as order_belongs_to_customer: the visibility decision must not
-- depend on the row it is deciding about.
create or replace function public.order_belongs_to_merchant(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.orders o
    where o.order_id = p_order_id
      and public.owns_merchant(o.merchant_id)
  );
$$;

comment on function public.order_belongs_to_merchant(uuid) is
  'True when the order belongs to a store the signed-in caller owns. Used by row level security policies so a store owner can see the history of their own orders without exposing public.orders or public.merchants.';

revoke all on function public.order_belongs_to_merchant(uuid) from public;
grant execute on function public.order_belongs_to_merchant(uuid) to authenticated, service_role;

-- ------------------------------------------------------------------ products
drop policy if exists "public can read approved products from approved stores"
  on public.products;

create policy "public can read approved products from approved stores"
  on public.products for select to anon, authenticated
  using (
    is_active = true
    and approval_status = 'approved'
    and public.is_approved_merchant(products.merchant_id)
  );

-- ------------------------------------------------------------- product images
drop policy if exists "public reads product images"
  on public.product_images;

create policy "public reads product images"
  on public.product_images for select to anon, authenticated
  using (
    public.is_publicly_listed_product(product_images.product_id)
  );

-- ----------------------------------------------------------- product variants
drop policy if exists "public reads active variants"
  on public.product_variants;

create policy "public reads active variants"
  on public.product_variants for select to anon, authenticated
  using (
    is_active = true
    and public.is_publicly_listed_product(product_variants.product_id)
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
    and public.is_approved_merchant(merchant_referral_campaigns.merchant_id)
  );

-- ----------------------------------------------------------- order status events
-- The store owner keeps their own view of the order history.
drop policy if exists "merchant owners can read order events"
  on public.order_status_events;

create policy "merchant owners can read order events"
  on public.order_status_events for select to authenticated
  using (
    public.order_belongs_to_merchant(order_status_events.order_id)
  );

-- The customer gets the history of their own order.
drop policy if exists "customers can read order status events for their own orders"
  on public.order_status_events;

create policy "customers can read order status events for their own orders"
  on public.order_status_events for select to authenticated
  using (
    public.order_belongs_to_customer(order_status_events.order_id)
  );
