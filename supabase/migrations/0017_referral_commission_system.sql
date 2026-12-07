-- Merchant Referral Commission System
-- Configurable campaigns, codes, links, attribution, commission lifecycle (PENDING→ELIGIBLE→APPROVED→PAID),
-- REVERSED/REJECTED states, fraud prevention, audit ledger.

create table if not exists public.merchant_referral_campaigns (
  campaign_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  name text not null,
  description text,
  commission_bps integer not null check (commission_bps between 0 and 10000),
  customer_discount_bps integer not null default 0 check (customer_discount_bps between 0 and 10000),
  max_commission_kobo bigint check (max_commission_kobo is null or max_commission_kobo > 0),
  min_order_kobo bigint not null default 0 check (min_order_kobo >= 0),
  applies_to text not null default 'store' check (applies_to in ('store', 'product', 'category')),
  product_ids uuid[] default '{}',
  category_ids uuid[] default '{}',
  is_active boolean not null default true,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.referral_codes (
  referral_code_id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.merchant_referral_campaigns(campaign_id) on delete cascade,
  code text not null,
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  referrer_type text not null default 'customer' check (referrer_type in ('customer', 'merchant', 'affiliate')),
  referrer_merchant_id uuid references public.merchants(merchant_id) on delete cascade,
  is_active boolean not null default true,
  usage_count integer not null default 0 check (usage_count >= 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, code)
);

create table if not exists public.referral_attributions (
  attribution_id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.merchant_referral_campaigns(campaign_id) on delete cascade,
  referral_code_id uuid not null references public.referral_codes(referral_code_id) on delete cascade,
  referred_customer_user_id uuid not null references auth.users(id) on delete cascade,
  referred_customer_email text,
  referred_customer_phone text,
  order_id uuid not null references public.orders(order_id) on delete cascade,
  order_kobo bigint not null check (order_kobo > 0),
  commission_kobo bigint not null check (commission_kobo >= 0),
  customer_discount_kobo bigint not null default 0 check (customer_discount_kobo >= 0),
  status text not null default 'PENDING' check (status in ('PENDING', 'ELIGIBLE', 'APPROVED', 'PAID', 'REVERSED', 'REJECTED')),
  qualified_at timestamptz,
  approved_at timestamptz,
  paid_at timestamptz,
  reversed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, referral_code_id)
);

create table if not exists public.commission_ledger (
  ledger_id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(merchant_id) on delete cascade,
  attribution_id uuid not null references public.referral_attributions(attribution_id) on delete cascade,
  entry_type text not null check (entry_type in ('COMMISSION_EARNED', 'COMMISSION_REVERSED', 'COMMISSION_PAID', 'COMMISSION_ADJUSTED')),
  amount_kobo bigint not null,
  balance_after_kobo bigint not null,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_referral_campaigns_merchant on public.merchant_referral_campaigns(merchant_id);
create index if not exists idx_referral_codes_campaign on public.referral_codes(campaign_id);
create index if not exists idx_referral_codes_referrer on public.referral_codes(referrer_user_id);
create index if not exists idx_referral_attributions_campaign on public.referral_attributions(campaign_id);
create index if not exists idx_referral_attributions_referrer on public.referral_attributions(referral_code_id);
create index if not exists idx_referral_attributions_customer on public.referral_attributions(referred_customer_user_id);
create index if not exists idx_referral_attributions_status on public.referral_attributions(status);
create index if not exists idx_commission_ledger_merchant on public.commission_ledger(merchant_id);
create index if not exists idx_commission_ledger_attribution on public.commission_ledger(attribution_id);

alter table public.merchant_referral_campaigns enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referral_attributions enable row level security;
alter table public.commission_ledger enable row level security;

-- Merchant owners manage their campaigns
create policy "merchant owners manage referral campaigns"
  on public.merchant_referral_campaigns for all to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = merchant_referral_campaigns.merchant_id and m.owner_user_id = auth.uid()))
  with check (exists (select 1 from public.merchants m where m.merchant_id = merchant_referral_campaigns.merchant_id and m.owner_user_id = auth.uid()));

-- Merchant owners manage their referral codes
create policy "merchant owners manage referral codes"
  on public.referral_codes for all to authenticated
  using (exists (
    select 1 from public.merchant_referral_campaigns c
    join public.merchants m on m.merchant_id = c.merchant_id
    where c.campaign_id = referral_codes.campaign_id and m.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.merchant_referral_campaigns c
    join public.merchants m on m.merchant_id = c.merchant_id
    where c.campaign_id = referral_codes.campaign_id and m.owner_user_id = auth.uid()
  ));

-- Customers can view active campaigns for approved merchants (public storefront)
create policy "public can view active referral campaigns"
  on public.merchant_referral_campaigns for select to anon, authenticated
  using (
    is_active = true
    and (expires_at is null or expires_at > now())
    and starts_at <= now()
    and exists (select 1 from public.merchants m where m.merchant_id = merchant_referral_campaigns.merchant_id and m.verification_status = 'approved')
  );

-- Customers can view their own referral codes
create policy "customers can view own referral codes"
  on public.referral_codes for select to authenticated
  using (referrer_user_id = auth.uid());

-- Customers can view their own attributions
create policy "customers can view own referral attributions"
  on public.referral_attributions for select to authenticated
  using (referred_customer_user_id = auth.uid());

-- Referrers can view attributions for their codes
create policy "referrers can view their referral attributions"
  on public.referral_attributions for select to authenticated
  using (exists (
    select 1 from public.referral_codes rc where rc.referral_code_id = referral_attributions.referral_code_id and rc.referrer_user_id = auth.uid()
  ));

-- Merchant owners can view all attributions for their campaigns
create policy "merchant owners view campaign attributions"
  on public.referral_attributions for select to authenticated
  using (exists (
    select 1 from public.merchant_referral_campaigns c
    join public.merchants m on m.merchant_id = c.merchant_id
    where c.campaign_id = referral_attributions.campaign_id and m.owner_user_id = auth.uid()
  ));

-- Service role can insert attributions (from checkout)
create policy "service_role can insert referral attributions"
  on public.referral_attributions for insert to service_role
  with check (true);

-- Service role can update attribution status (from reconciliation worker)
create policy "service_role can update referral attributions"
  on public.referral_attributions for update to service_role
  using (true) with check (true);

-- Service role can manage commission ledger
create policy "service_role full access commission ledger"
  on public.commission_ledger for all to service_role
  using (true) with check (true);

-- Merchant owners can view commission ledger
create policy "merchant owners view commission ledger"
  on public.commission_ledger for select to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = commission_ledger.merchant_id and m.owner_user_id = auth.uid()));

-- RPC: Create referral attribution at checkout (server-side, atomic)
create or replace function public.create_referral_attribution(
  p_referral_code text,
  p_order_id uuid,
  p_referred_customer_user_id uuid,
  p_referred_customer_email text,
  p_referred_customer_phone text,
  p_order_kobo bigint
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  code_record record;
  campaign record;
  commission_kobo bigint;
  discount_kobo bigint;
  attribution_id uuid;
  is_self_referral boolean := false;
begin
  p_referral_code := upper(trim(p_referral_code));

  -- Find referral code
  select rc.*, c.merchant_id, c.commission_bps, c.customer_discount_bps, c.max_commission_kobo, c.min_order_kobo, c.applies_to, c.product_ids, c.category_ids
  into code_record
  from public.referral_codes rc
  join public.merchant_referral_campaigns c on c.campaign_id = rc.campaign_id
  where rc.code = p_referral_code
    and rc.is_active = true
    and (rc.usage_limit is null or rc.usage_count < rc.usage_limit)
    and c.is_active = true
    and (c.expires_at is null or c.expires_at > now())
    and c.starts_at <= now();

  if not found then
    return json_build_object('success', false, 'error', 'Invalid or expired referral code');
  end if;

  -- Prevent self-referral
  if code_record.referrer_user_id = p_referred_customer_user_id then
    is_self_referral := true;
    return json_build_object('success', false, 'error', 'Self-referral not allowed');
  end if;

  -- Check minimum order
  if p_order_kobo < code_record.min_order_kobo then
    return json_build_object('success', false, 'error', format('Minimum order of %s required for referral', (code_record.min_order_kobo / 100)::text));
  end if;

  -- Calculate commission
  commission_kobo := (p_order_kobo * code_record.commission_bps) / 10000;
  if code_record.max_commission_kobo is not null and commission_kobo > code_record.max_commission_kobo then
    commission_kobo := code_record.max_commission_kobo;
  end if;

  -- Calculate customer discount
  discount_kobo := (p_order_kobo * code_record.customer_discount_bps) / 10000;

  -- Insert attribution (unique constraint prevents duplicate attribution per order+code)
  insert into public.referral_attributions (
    campaign_id, referral_code_id, referred_customer_user_id,
    referred_customer_email, referred_customer_phone, order_id,
    order_kobo, commission_kobo, customer_discount_kobo, status
  ) values (
    code_record.campaign_id, code_record.referral_code_id, p_referred_customer_user_id,
    p_referred_customer_email, p_referred_customer_phone, p_order_id,
    p_order_kobo, commission_kobo, discount_kobo, 'PENDING'
  ) returning attribution_id into attribution_id;

  if not found then
    return json_build_object('success', false, 'error', 'Referral already attributed for this order');
  end if;

  -- Increment referral code usage
  update public.referral_codes
  set usage_count = usage_count + 1, updated_at = now()
  where referral_code_id = code_record.referral_code_id;

  -- Record in commission ledger
  insert into public.commission_ledger (merchant_id, attribution_id, entry_type, amount_kobo, balance_after_kobo, description)
  select
    c.merchant_id,
    attribution_id,
    'COMMISSION_EARNED',
    commission_kobo,
    coalesce((select sum(amount_kobo) from public.commission_ledger where merchant_id = c.merchant_id and entry_type in ('COMMISSION_EARNED', 'COMMISSION_REVERSED')), 0) + commission_kobo,
    format('Referral commission for order %s', (select public_reference from public.orders where order_id = p_order_id))
  from public.merchant_referral_campaigns c
  where c.campaign_id = code_record.campaign_id;

  return json_build_object(
    'success', true,
    'attribution_id', attribution_id,
    'commission_kobo', commission_kobo,
    'customer_discount_kobo', discount_kobo,
    'campaign_id', code_record.campaign_id
  );
end;
$$;

-- RPC: Qualify attribution (when order reaches qualifying status - e.g., delivered)
create or replace function public.qualify_referral_attribution(p_attribution_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  attr record;
begin
  select * into attr
  from public.referral_attributions
  where attribution_id = p_attribution_id
  for update;

  if not found then
    return false;
  end if;

  if attr.status <> 'PENDING' then
    return false;
  end if;

  update public.referral_attributions
  set status = 'ELIGIBLE', qualified_at = now(), updated_at = now()
  where attribution_id = p_attribution_id;

  return true;
end;
$$;

-- RPC: Approve commission (staff action with MFA)
create or replace function public.approve_referral_commission(p_attribution_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  attr record;
  merchant_owner uuid;
begin
  if not public.is_staff('admin') then
    raise exception 'admin MFA required';
  end if;

  select ra.*, c.merchant_id into attr
  from public.referral_attributions ra
  join public.merchant_referral_campaigns c on c.campaign_id = ra.campaign_id
  where ra.attribution_id = p_attribution_id
  for update;

  if not found then
    return false;
  end if;

  if attr.status <> 'ELIGIBLE' then
    return false;
  end if;

  update public.referral_attributions
  set status = 'APPROVED', approved_at = now(), updated_at = now()
  where attribution_id = p_attribution_id;

  return true;
end;
$$;

-- RPC: Mark commission as paid (owner-approved payout process)
create or replace function public.pay_referral_commission(p_attribution_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  attr record;
begin
  if not public.is_staff('admin') then
    raise exception 'admin MFA required';
  end if;

  select * into attr
  from public.referral_attributions
  where attribution_id = p_attribution_id
  for update;

  if not found then
    return false;
  end if;

  if attr.status <> 'APPROVED' then
    return false;
  end if;

  update public.referral_attributions
  set status = 'PAID', paid_at = now(), updated_at = now()
  where attribution_id = p_attribution_id;

  insert into public.commission_ledger (merchant_id, attribution_id, entry_type, amount_kobo, balance_after_kobo, description)
  select
    c.merchant_id,
    p_attribution_id,
    'COMMISSION_PAID',
    -attr.commission_kobo,
    coalesce((select sum(amount_kobo) from public.commission_ledger where merchant_id = c.merchant_id and entry_type in ('COMMISSION_EARNED', 'COMMISSION_REVERSED', 'COMMISSION_PAID')), 0) - attr.commission_kobo,
    format('Commission payout for attribution %s', p_attribution_id)
  from public.merchant_referral_campaigns c
  join public.referral_attributions ra on ra.campaign_id = c.campaign_id
  where ra.attribution_id = p_attribution_id;

  return true;
end;
$$;

-- RPC: Reverse commission (on refund or rejection)
create or replace function public.reverse_referral_commission(p_attribution_id uuid, p_reason text default 'Refund processed')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  attr record;
begin
  select * into attr
  from public.referral_attributions
  where attribution_id = p_attribution_id
  for update;

  if not found then
    return false;
  end if;

  if attr.status in ('REVERSED', 'REJECTED') then
    return true; -- already reversed
  end if;

  update public.referral_attributions
  set status = 'REVERSED', reversed_at = now(), rejection_reason = p_reason, updated_at = now()
  where attribution_id = p_attribution_id;

  -- Record reversal in ledger
  insert into public.commission_ledger (merchant_id, attribution_id, entry_type, amount_kobo, balance_after_kobo, description)
  select
    c.merchant_id,
    p_attribution_id,
    'COMMISSION_REVERSED',
    -attr.commission_kobo,
    coalesce((select sum(amount_kobo) from public.commission_ledger where merchant_id = c.merchant_id and entry_type in ('COMMISSION_EARNED', 'COMMISSION_REVERSED', 'COMMISSION_PAID')), 0) - attr.commission_kobo,
    p_reason
  from public.merchant_referral_campaigns c
  join public.referral_attributions ra on ra.campaign_id = c.campaign_id
  where ra.attribution_id = p_attribution_id;

  return true;
end;
$$;

-- RPC: Reject commission (staff action)
create or replace function public.reject_referral_commission(p_attribution_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('admin') then
    raise exception 'admin MFA required';
  end if;

  update public.referral_attributions
  set status = 'REJECTED', rejection_reason = p_reason, updated_at = now()
  where attribution_id = p_attribution_id and status in ('PENDING', 'ELIGIBLE');

  return found;
end;
$$;

-- RPC: Generate referral code for a customer
create or replace function public.generate_referral_code(
  p_campaign_id uuid,
  p_referrer_user_id uuid,
  p_referrer_type text default 'customer',
  p_referrer_merchant_id uuid default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
  code_record record;
  attempt integer := 0;
begin
  -- Verify campaign exists and is active
  if not exists (
    select 1 from public.merchant_referral_campaigns
    where campaign_id = p_campaign_id
      and is_active = true
      and (expires_at is null or expires_at > now())
      and starts_at <= now()
  ) then
    return json_build_object('success', false, 'error', 'Campaign not found or inactive');
  end if;

  -- Generate unique code
  loop
    new_code := upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 8));
    exit when not exists (select 1 from public.referral_codes where campaign_id = p_campaign_id and code = new_code);
    attempt := attempt + 1;
    if attempt > 10 then
      return json_build_object('success', false, 'error', 'Could not generate unique code');
    end if;
  end loop;

  insert into public.referral_codes (campaign_id, code, referrer_user_id, referrer_type, referrer_merchant_id)
  values (p_campaign_id, new_code, p_referrer_user_id, p_referrer_type, p_referrer_merchant_id)
  returning * into code_record;

  return json_build_object(
    'success', true,
    'referral_code_id', code_record.referral_code_id,
    'code', code_record.code,
    'referral_link', format('https://paxi.com/r/%s', code_record.code) -- placeholder, actual domain in config
  );
end;
$$;

grant execute on function public.create_referral_attribution(text, uuid, uuid, text, text, bigint) to service_role;
grant execute on function public.qualify_referral_attribution(uuid) to service_role;
grant execute on function public.approve_referral_commission(uuid) to authenticated;
grant execute on function public.pay_referral_commission(uuid) to authenticated;
grant execute on function public.reverse_referral_commission(uuid, text) to service_role;
grant execute on function public.reject_referral_commission(uuid, text) to authenticated;
grant execute on function public.generate_referral_code(uuid, uuid, text, uuid) to authenticated, service_role;