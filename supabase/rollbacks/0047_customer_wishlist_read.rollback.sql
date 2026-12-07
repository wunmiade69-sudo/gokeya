-- 0047_customer_wishlist_read.rollback.sql
-- Manual rollback for 0047_customer_wishlist_read.sql.
--
-- This removes the single-call wishlist read. The customer wishlist then has
-- to be assembled in the browser from public.wishlists, public.products and
-- public.merchants again. The merchants read returns nothing for a shopper,
-- so the store name is blank and an item whose store is not approved is
-- reported as unavailable.
--
-- Keep this file outside the automatic migration path: it is applied by hand
-- only, and only when the owner asks for it.

revoke all on function public.get_customer_wishlist() from authenticated, service_role;
drop function if exists public.get_customer_wishlist();

drop index if exists public.wishlists_user_id_created_at_idx;
