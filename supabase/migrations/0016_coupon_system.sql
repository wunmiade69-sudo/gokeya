-- Merchant Coupon System
-- Supports percentage/fixed discounts, custom codes, date ranges, usage limits,
-- minimum purchase, max discount, product/category restrictions, store-wide coupons.

create table if not exists public.merchant_coupons (
  coupon_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value bigint not null check (discount_value > 0),
  min_purchase_kobo bigint not null default 0 check (min_purchase_kobo >= 0),
  max_discount_kobo bigint check (max_discount_kobo is null or max_discount_kobo > 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  per_customer_limit integer not null default 1 check (per_customer_limit > 0),
  applies_to text not null default 'store' check (applies_to in ('store', 'product', 'category')),
  product_ids uuid[] default '{}',
  category_ids uuid[] default '{}',
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  is_active boolean not null default true,
  usage_count integer not null default 0 check (usage_count >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, code)
);

create table if not exists public.coupon_redemptions (
  redemption_id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.merchant_coupons(coupon_id) on delete cascade,
  order_id uuid not null references public.orders(order_id) on delete cascade,
  customer_user_id uuid references auth.users(id) on delete set null,
  customer_email text,
  customer_phone text,
  discount_applied_kobo bigint not null check (discount_applied_kobo >= 0),
  created_at timestamptz not null default now(),
  unique (coupon_id, order_id)
);

create index if not exists idx_merchant_coupons_merchant on public.merchant_coupons(merchant_id);
create index if not exists idx_merchant_coupons_code on public.merchant_coupons(code);
create index if not exists idx_coupon_redemptions_coupon on public.coupon_redemptions(coupon_id);
create index if not exists idx_coupon_redemptions_order on public.coupon_redemptions(order_id);

alter table public.merchant_coupons enable row level security;
alter table public.coupon_redemptions enable row level security;

-- Merchant owners can manage their coupons
create policy "merchant owners manage coupons"
  on public.merchant_coupons for all to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = merchant_coupons.merchant_id and m.owner_user_id = auth.uid()))
  with check (exists (select 1 from public.merchants m where m.merchant_id = merchant_coupons.merchant_id and m.owner_user_id = auth.uid()));

-- Customers can view active coupons for public storefront (limited fields)
create policy "public can view active coupons for approved merchants"
  on public.merchant_coupons for select to anon, authenticated
  using (
    is_active = true
    and (expires_at is null or expires_at > now())
    and starts_at <= now()
    and exists (select 1 from public.merchants m where m.merchant_id = merchant_coupons.merchant_id and m.verification_status = 'approved')
  );

-- Customers can read their own redemptions
create policy "customers can read own coupon redemptions"
  on public.coupon_redemptions for select to authenticated
  using (
    customer_user_id = auth.uid()
    or exists (select 1 from public.orders o where o.order_id = coupon_redemptions.order_id and o.customer_user_id = auth.uid())
  );

-- Service role can insert redemptions (from checkout edge function)
create policy "service_role can insert coupon redemptions"
  on public.coupon_redemptions for insert to service_role
  with check (true);

-- RPC: Validate and calculate coupon discount (server-side, atomic)
create or replace function public.validate_coupon(
  p_code text,
  p_merchant_id uuid,
  p_subtotal_kobo bigint,
  p_product_ids uuid[],
  p_category_ids uuid[],
  p_customer_user_id uuid default null,
  p_customer_email text default null,
  p_customer_phone text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  coupon record;
  customer_redemptions integer;
  discount_kobo bigint;
  eligible boolean := false;
  error_msg text;
begin
  -- Normalize code
  p_code := upper(trim(p_code));

  -- Find coupon
  select * into coupon
  from public.merchant_coupons
  where merchant_id = p_merchant_id
    and code = p_code
    and is_active = true
    and (expires_at is null or expires_at > now())
    and starts_at <= now();

  if not found then
    return json_build_object('valid', false, 'error', 'Coupon not found or expired');
  end if;

  -- Check usage limit
  if coupon.usage_limit is not null and coupon.usage_count >= coupon.usage_limit then
    return json_build_object('valid', false, 'error', 'Coupon usage limit reached');
  end if;

  -- Check per-customer limit
  if p_customer_user_id is not null then
    select count(*) into customer_redemptions
    from public.coupon_redemptions
    where coupon_id = coupon.coupon_id and customer_user_id = p_customer_user_id;
  elsif p_customer_email is not null then
    select count(*) into customer_redemptions
    from public.coupon_redemptions
    where coupon_id = coupon.coupon_id and lower(customer_email) = lower(p_customer_email);
  elsif p_customer_phone is not null then
    select count(*) into customer_redemptions
    from public.coupon_redemptions
    where coupon_id = coupon.coupon_id and regexp_replace(customer_phone, '[^0-9]', '', 'g') = regexp_replace(p_customer_phone, '[^0-9]', '', 'g');
  else
    customer_redemptions := 0;
  end if;

  if customer_redemptions >= coupon.per_customer_limit then
    return json_build_object('valid', false, 'error', 'Customer has reached the usage limit for this coupon');
  end if;

  -- Check minimum purchase
  if p_subtotal_kobo < coupon.min_purchase_kobo then
    return json_build_object('valid', false, 'error', format('Minimum purchase of %s required', (coupon.min_purchase_kobo / 100)::text));
  end if;

  -- Check applicability
  eligible := false;
  if coupon.applies_to = 'store' then
    eligible := true;
  elsif coupon.applies_to = 'product' then
    eligible := p_product_ids && coupon.product_ids;
  elsif coupon.applies_to = 'category' then
    eligible := p_category_ids && coupon.category_ids;
  end if;

  if not eligible then
    return json_build_object('valid', false, 'error', 'Coupon not applicable to items in cart');
  end if;

  -- Calculate discount
  if coupon.discount_type = 'percentage' then
    discount_kobo := (p_subtotal_kobo * coupon.discount_value) / 10000;
  else
    discount_kobo := coupon.discount_value;
  end if;

  -- Apply max discount cap
  if coupon.max_discount_kobo is not null and discount_kobo > coupon.max_discount_kobo then
    discount_kobo := coupon.max_discount_kobo;
  end if;

  -- Cannot exceed subtotal
  if discount_kobo > p_subtotal_kobo then
    discount_kobo := p_subtotal_kobo;
  end if;

  return json_build_object(
    'valid', true,
    'coupon_id', coupon.coupon_id,
    'code', coupon.code,
    'name', coupon.name,
    'discount_type', coupon.discount_type,
    'discount_value', coupon.discount_value,
    'discount_applied_kobo', discount_kobo
  );
end;
$$;

-- RPC: Atomically redeem coupon (call from checkout after payment verification)
create or replace function public.redeem_coupon(
  p_coupon_id uuid,
  p_order_id uuid,
  p_customer_user_id uuid default null,
  p_customer_email text default null,
  p_customer_phone text default null,
  p_discount_applied_kobo bigint
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Insert redemption (unique constraint on coupon_id + order_id prevents double redemption)
  insert into public.coupon_redemptions (coupon_id, order_id, customer_user_id, customer_email, customer_phone, discount_applied_kobo)
  values (p_coupon_id, p_order_id, p_customer_user_id, p_customer_email, p_customer_phone, p_discount_applied_kobo)
  on conflict (coupon_id, order_id) do nothing;

  -- Increment usage count (only if redemption was inserted)
  if found then
    update public.merchant_coupons
    set usage_count = usage_count + 1, updated_at = now()
    where coupon_id = p_coupon_id;
    return true;
  end if;

  return false;
end;
$$;

-- RPC: Release coupon redemption (call on refund)
create or replace function public.release_coupon_redemption(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  redemption record;
begin
  select cr.coupon_id, cr.discount_applied_kobo into redemption
  from public.coupon_redemptions cr
  where cr.order_id = p_order_id
  limit 1;

  if not found then
    return false;
  end if;

  delete from public.coupon_redemptions where order_id = p_order_id;

  update public.merchant_coupons
  set usage_count = greatest(usage_count - 1, 0), updated_at = now()
  where coupon_id = redemption.coupon_id;

  return true;
end;
$$;

grant execute on function public.validate_coupon(text, uuid, bigint, uuid[], uuid[], uuid, text, text) to anon, authenticated, service_role;
grant execute on function public.redeem_coupon(uuid, uuid, uuid, text, text, bigint) to service_role;
grant execute on function public.release_coupon_redemption(uuid) to service_role;