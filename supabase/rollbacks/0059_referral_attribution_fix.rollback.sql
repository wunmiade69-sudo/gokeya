-- 0059_referral_attribution_fix.rollback.sql
--
-- Manual rollback for 0059_referral_attribution_fix.sql.
--
-- Date: 2026-12-01.
--
-- This reverses the referral fix on the STAGING project. It is applied by
-- hand only, and only when the owner asks for it. It is NOT part of the
-- automatic migration path.
--
-- READ THIS BEFORE YOU RUN IT. The definition restored here cannot run at
-- all. Every call raises a PostgreSQL error.
--
-- What it does
-- ------------
--   * restores public.create_referral_attribution(text, uuid, uuid, text,
--     text, bigint) to the definition migration 0017 wrote, exactly as 0017
--     wrote it;
--   * removes the comment 0059 put on the function, because the comment
--     describes the fix that this rollback removes;
--   * restores the privilege state of the function: migration 0017 granted
--     execute to service_role only, and 0059 widened that to anon,
--     authenticated and service_role.
--
-- WARNING
-- -------
-- The definition restored here has a known defect. Rolling back to it puts
-- it back:
--
--   * The function declares a PL/pgSQL variable called "attribution_id" and
--     then writes "returning attribution_id into attribution_id".
--     PostgreSQL cannot tell the column from the variable there, so every
--     call raises:
--
--       42702: column reference "attribution_id" is ambiguous
--
--     In other words the referral path has never worked: a customer who
--     entered a referral code was never given the discount, and no referral
--     was ever recorded.
--   * A checkout that carries a referral code now fails with that error.
--     public.create_marketplace_checkout() calls
--     create_referral_attribution without an exception handler, so the
--     whole checkout transaction is rolled back and the customer is told
--     that the checkout failed.
--   * A campaign that promises a fixed commission
--     (merchant_referral_campaigns.fixed_commission_kobo) paid zero again,
--     because the restored definition only uses commission_bps and
--     max_commission_kobo.
--   * The restored definition no longer returns the merchant_id of the
--     campaign, and it uses "set search_path = public" without pg_temp.
--
-- Keeping the fixed function is safer. If the referral path is not used
-- yet, the right answer is normally to do nothing at all.
--
-- What it does NOT do
-- --------------------
--   * It does not delete any order, payment, referral or merchant record.
--     No row of referral_attributions, referral_codes,
--     merchant_referral_campaigns, commission_ledger, orders,
--     payment_intents, refunds, ledger_entries, payment_attempts, merchants
--     or products is touched.
--   * It does not move money. No provider is contacted, no payout is made
--     and no escrow is created or destroyed.
--
-- Run this inside a transaction so that a failure leaves the database
-- untouched:
--
--   begin;
--   \i supabase/rollbacks/0059_referral_attribution_fix.rollback.sql
--   commit;

-- -----------------------------------------------------------------------------
-- 1. create_referral_attribution goes back to the 0017 definition
-- -----------------------------------------------------------------------------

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

revoke all on function public.create_referral_attribution(text, uuid, uuid, text, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.create_referral_attribution(text, uuid, uuid, text, text, bigint)
  to service_role;

-- -----------------------------------------------------------------------------
-- 2. The comment 0059 added
-- -----------------------------------------------------------------------------

-- The comment described the fix. It is removed so that the function does
-- not carry a note about a defect it has again.
comment on function public.create_referral_attribution(text, uuid, uuid, text, text, bigint) is null;

-- -----------------------------------------------------------------------------
-- Note
-- -----------------------------------------------------------------------------

-- This rollback was written but NOT executed against any database. psql is
-- installed here, but this environment holds no connection string and no
-- password for the staging project, and a manual rollback was not run
-- through the Supabase tooling either. The owner must read this script and
-- run it by hand.
