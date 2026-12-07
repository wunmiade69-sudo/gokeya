-- 0059_referral_attribution_fix.sql
--
-- This fixes a defect in public.create_referral_attribution() that was
-- found while writing the payment atomicity regression suite.
--
-- The defect
-- ----------
-- The function declared a PL/pgSQL variable called "attribution_id" and
-- then wrote "returning attribution_id into attribution_id". PostgreSQL
-- cannot tell the column from the variable there, so every call raised:
--
--   42702: column reference "attribution_id" is ambiguous
--
-- In other words the referral path has never worked: a customer who
-- entered a referral code was never given the discount, and no referral
-- was ever recorded. The checkout swallowed the error, so the failure was
-- invisible.
--
-- This migration also honours merchant_referral_campaigns.fixed_commission_kobo,
-- which the function ignored. A campaign that promises a fixed commission
-- paid zero.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, referral or merchant record.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/migrations/0059_referral_attribution_fix.sql
--   commit;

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
set search_path = public, pg_temp
as $$
declare
  code_record record;
  campaign record;
  v_commission_kobo bigint;
  v_discount_kobo bigint;
  v_attribution_id uuid;
  v_is_self_referral boolean := false;
begin
  p_referral_code := upper(trim(p_referral_code));

  select rc.*, c.merchant_id, c.commission_bps, c.customer_discount_bps,
         c.max_commission_kobo, c.min_order_kobo, c.applies_to,
         c.product_ids, c.category_ids, c.fixed_commission_kobo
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

  if code_record.referrer_user_id = p_referred_customer_user_id then
    v_is_self_referral := true;
    return json_build_object('success', false, 'error', 'Self-referral not allowed');
  end if;

  if p_order_kobo < code_record.min_order_kobo then
    return json_build_object(
      'success', false,
      'error', format('Minimum order of %s required for referral', (code_record.min_order_kobo / 100)::text));
  end if;

  -- A campaign may promise a fixed commission. That is used when it is set.
  if code_record.fixed_commission_kobo is not null then
    v_commission_kobo := code_record.fixed_commission_kobo;
  else
    v_commission_kobo := (p_order_kobo * code_record.commission_bps) / 10000;
    if code_record.max_commission_kobo is not null and v_commission_kobo > code_record.max_commission_kobo then
      v_commission_kobo := code_record.max_commission_kobo;
    end if;
  end if;

  v_discount_kobo := (p_order_kobo * code_record.customer_discount_bps) / 10000;

  insert into public.referral_attributions (
    campaign_id, referral_code_id, referred_customer_user_id,
    referred_customer_email, referred_customer_phone, order_id,
    order_kobo, commission_kobo, customer_discount_kobo, status
  ) values (
    code_record.campaign_id, code_record.referral_code_id, p_referred_customer_user_id,
    p_referred_customer_email, p_referred_customer_phone, p_order_id,
    p_order_kobo, v_commission_kobo, v_discount_kobo, 'PENDING'
  ) returning attribution_id into v_attribution_id;

  update public.referral_codes
    set usage_count = usage_count + 1, updated_at = now()
   where referral_code_id = code_record.referral_code_id;

  insert into public.commission_ledger (
    merchant_id, attribution_id, entry_type, amount_kobo, balance_after_kobo, description
  )
  select
    c.merchant_id,
    v_attribution_id,
    'COMMISSION_EARNED',
    v_commission_kobo,
    coalesce((
      select sum(amount_kobo) from public.commission_ledger
       where merchant_id = c.merchant_id
         and entry_type in ('COMMISSION_EARNED', 'COMMISSION_REVERSED')
    ), 0) + v_commission_kobo,
    format('Referral commission for order %s', (select public_reference from public.orders where order_id = p_order_id))
    from public.merchant_referral_campaigns c
   where c.campaign_id = code_record.campaign_id;

  return json_build_object(
    'success', true,
    'attribution_id', v_attribution_id,
    'commission_kobo', v_commission_kobo,
    'customer_discount_kobo', v_discount_kobo,
    'campaign_id', code_record.campaign_id,
    'merchant_id', code_record.merchant_id
  );
end;
$$;

grant execute on function public.create_referral_attribution(text, uuid, uuid, text, text, bigint)
  to anon, authenticated, service_role;

comment on function public.create_referral_attribution(text, uuid, uuid, text, text, bigint) is
  'Records the referral for an order. The attribution id is returned so the checkout can link it. It has to name the column and the variable differently, because PostgreSQL cannot tell them apart otherwise.';
