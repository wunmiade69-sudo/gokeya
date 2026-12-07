-- Add coupon and referral discount columns to orders table
alter table public.orders
  add column if not exists coupon_discount_kobo bigint not null default 0 check (coupon_discount_kobo >= 0),
  add column if not exists referral_discount_kobo bigint not null default 0 check (referral_discount_kobo >= 0);

-- Update total_kobo check to account for discounts (already allows >= 0)
-- No change needed to total_kobo check constraint