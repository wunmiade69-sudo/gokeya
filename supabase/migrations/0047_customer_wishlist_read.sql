-- 0047_customer_wishlist_read.sql
-- Give the wishlist its own, honest read path.
--
-- STAGING ONLY in this repository. The production project still requires an
-- owner-approved deployment of this same file.
--
-- THE DEFECT
-- ----------
-- The customer wishlist was assembled in the browser from three separate
-- REST reads:
--
--   1. public.wishlists      — the customer's own saved rows
--   2. public.products       — the saved products
--   3. public.merchants      — the store that sells them
--
-- Read 3 never worked for a shopper. public.merchants has no public read
-- policy: a store row is visible only to the owner of the store or to staff.
-- So every saved item rendered with a blank store name, and after migration
-- 0046 the product read also began returning nothing for products whose store
-- is not approved.
--
-- The result on screen was "No longer available" for everything the customer
-- had saved, with no name, no price and no picture.
--
-- THE FIX
-- -------
-- One SECURITY DEFINER function returns the whole saved list in a single
-- round trip:
--
--   public.get_customer_wishlist()
--
-- It is scoped to the caller in the WHERE clause itself:
--
--   where w.user_id = auth.uid()
--
-- so it can only ever return the caller's own saved rows. The function is
-- granted to `authenticated` only; an anonymous visitor cannot call it.
--
-- The product and store columns are joined through the same visibility rule
-- the public catalogue uses:
--
--   products   is_active = true and approval_status = 'approved'
--   merchants  verification_status = 'approved'
--
-- A saved product that is still public keeps its name, price, picture and
-- store. A saved product that is no longer public — deactivated, withdrawn
-- from approval, or belonging to a store that is no longer approved — is
-- returned with `available = false` and no product details, so the interface
-- can say "No longer available" without inventing data and without exposing
-- a withdrawn listing.
--
-- A product that is simply out of stock is still public, so it keeps its
-- details and reports its real `stock_status`.

-- ------------------------------------------------------------------ function
create or replace function public.get_customer_wishlist()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(json_agg(row_to_json(items) order by items.saved_at desc), '[]'::json)
  from (
    select
      w.product_id,
      w.created_at as saved_at,
      (p.product_id is not null and m.merchant_id is not null) as available,
      p.name,
      p.description,
      p.price_kobo,
      case
        when p.sale_price_kobo is not null and p.sale_price_kobo < p.price_kobo
          then p.sale_price_kobo
        else null
      end as sale_price_kobo,
      p.stock_status,
      p.image_url,
      m.display_name as store_name,
      m.store_slug
    from public.wishlists w
    left join public.products p
      on p.product_id = w.product_id
     and p.is_active = true
     and p.approval_status = 'approved'
    left join public.merchants m
      on m.merchant_id = p.merchant_id
     and m.verification_status = 'approved'
    where w.user_id = auth.uid()
  ) items;
$$;

comment on function public.get_customer_wishlist() is
  'Returns the signed-in customer''s saved products with the store name and the real availability of each item. Scoped to auth.uid(); exposes only publicly listed products.';

revoke all on function public.get_customer_wishlist() from public;
revoke all on function public.get_customer_wishlist() from anon;
grant execute on function public.get_customer_wishlist() to authenticated, service_role;

-- ------------------------------------------------------------------- index
-- The function reads the caller's saved rows by user_id. Without an index
-- this is a sequential scan of the wishlist table on every page load.
create index if not exists wishlists_user_id_created_at_idx
  on public.wishlists (user_id, created_at desc);
