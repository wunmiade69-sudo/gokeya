-- 0042_phase1_security_hardening.rollback.sql
-- Manual rollback for GOKEYA migration 0042 (Phase 1 security hardening).
--
-- This file is NOT a Supabase migration: it lives outside supabase/migrations/
-- so `supabase db push` can never apply it by accident. Run it manually only
-- if the hardening has to be reverted.
--
-- It restores the exact pre-0042 behaviour of the three replaced functions and
-- removes the objects created by 0042.
--
-- WARNING: reverting re-opens the three authorisation gaps documented in
-- docs/KNOWN_ISSUES.md (High, item 5).

-- 1. Remove the rate-limit objects created by 0042.
drop function if exists public.rpc_rate_limit_hit(text, integer, integer);
drop function if exists public.rpc_client_fingerprint();
drop table if exists public.rpc_rate_limit_counters;

-- 2. Restore the previous lookup_public_order definition (0013).
create or replace function public.lookup_public_order(p_public_reference text, p_customer_phone text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
  normalized_reference text;
begin
  normalized_reference := regexp_replace(upper(trim(coalesce(p_public_reference, ''))), '^PAXI-', '');
  if length(normalized_reference) <> 18 or normalized_reference !~ '^[A-F0-9]{18}$'
     or length(regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g')) < 7 then
    return null;
  end if;

  select json_build_object(
    'public_reference', 'PAXI-' || o.public_reference,
    'merchant_name', m.display_name,
    'status', o.status,
    'fulfilment_method', o.fulfilment_method,
    'state', o.state,
    'lga', o.lga,
    'total_kobo', o.total_kobo,
    'currency', o.currency,
    'created_at', o.created_at,
    'items', coalesce((
      select json_agg(json_build_object(
        'product_name', oi.product_name,
        'quantity', oi.quantity,
        'line_total_kobo', oi.line_total_kobo
      )) from public.order_items oi where oi.order_id = o.order_id
    ), '[]'::json),
    'events', coalesce((
      select json_agg(json_build_object(
        'previous_status', e.previous_status,
        'next_status', e.next_status,
        'reason', e.reason,
        'created_at', e.created_at
      ) order by e.created_at)
      from public.order_status_events e where e.order_id = o.order_id
    ), '[]'::json)
  ) into result
  from public.orders o
  join public.merchants m on m.merchant_id = o.merchant_id
  where o.public_reference = normalized_reference
    and regexp_replace(o.customer_phone, '[^0-9]', '', 'g') = regexp_replace(trim(p_customer_phone), '[^0-9]', '', 'g');

  return result;
end;
$$;

grant execute on function public.lookup_public_order(text, text) to anon, authenticated;

-- 3. Restore the previous generate_referral_code definition (0017).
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
  if not exists (
    select 1 from public.merchant_referral_campaigns
    where campaign_id = p_campaign_id
      and is_active = true
      and (expires_at is null or expires_at > now())
      and starts_at <= now()
  ) then
    return json_build_object('success', false, 'error', 'Campaign not found or inactive');
  end if;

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
    'referral_link', format('https://paxi.com/r/%s', code_record.code)
  );
end;
$$;

grant execute on function public.generate_referral_code(uuid, uuid, text, uuid) to authenticated, service_role;

-- 4. Restore the previous log_location_access definition (0032).
create or replace function public.log_location_access(p_resource_type text, p_resource_id uuid, p_purpose text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.location_access_log(actor_user_id, resource_type, resource_id, purpose)
  values (auth.uid(), p_resource_type, p_resource_id, p_purpose);
  return true;
end; $$;

grant execute on function public.log_location_access(text,uuid,text) to authenticated, service_role;
revoke execute on function public.log_location_access(text,uuid,text) from anon;
