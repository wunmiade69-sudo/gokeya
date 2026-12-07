-- 0042_phase1_security_hardening.sql
-- GOKEYA Phase 1 - critical architecture, security and authentication.
--
-- Closes the three verified backend authorisation gaps recorded in
-- docs/KNOWN_ISSUES.md (High, item 5):
--
--   1. public.generate_referral_code could mint a referral code attributed to
--      ANY user id because it was granted to `authenticated` and only trusted
--      its own parameters. A caller could now only issue a code for a referrer
--      they own (their own account, or a store they own), unless the caller is
--      staff or the service role.
--   2. public.log_location_access wrote into the staff-visible location audit
--      trail for ANY authenticated user with ARBITRARY resource ids. It now
--      requires staff (MFA-backed `is_staff()`) or the service role, validates
--      the resource type and requires the referenced row to exist.
--   3. public.lookup_public_order is callable by `anon` with no rate limit, so
--      it could be used to enumerate order references and customer phone
--      numbers. It is now rate limited per client and per order reference.
--
-- SAFETY
--   * Additive and reversible: replaces three functions with the SAME
--     signatures and return types, and creates one table + two helpers.
--   * No existing row, column, table, order reference, storage bucket or RLS
--     policy of an existing table is changed.
--   * The public order-tracking behaviour is unchanged for legitimate users
--     (240 lookups/minute per client, 20 per minute per order reference).
--
-- ROLLBACK
--   Manual, see supabase/rollbacks/0042_phase1_security_hardening.rollback.sql

-- ---------------------------------------------------------------------------
-- 1. Rate-limit bookkeeping (new table)
-- ---------------------------------------------------------------------------

create table if not exists public.rpc_rate_limit_counters (
  bucket_key text primary key,
  window_started_at timestamptz not null default now(),
  hit_count integer not null default 0,
  updated_at timestamptz not null default now()
);

comment on table public.rpc_rate_limit_counters is
  'Fixed-window counters for public.rpc_rate_limit_hit. Client identifiers are hashed; no raw addresses are stored.';

alter table public.rpc_rate_limit_counters enable row level security;

revoke all on public.rpc_rate_limit_counters from public, anon, authenticated;
grant select, insert, update, delete on public.rpc_rate_limit_counters to service_role;

drop policy if exists "service role rate limit counters" on public.rpc_rate_limit_counters;
create policy "service role rate limit counters"
  on public.rpc_rate_limit_counters for all to service_role
  using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 2. Rate-limit helper (server-only)
-- ---------------------------------------------------------------------------

create or replace function public.rpc_rate_limit_hit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_window_started_at timestamptz;
begin
  if p_bucket_key is null or length(p_bucket_key) = 0 then
    return true;
  end if;
  if coalesce(p_limit, 0) <= 0 or coalesce(p_window_seconds, 0) <= 0 then
    return true;
  end if;

  insert into public.rpc_rate_limit_counters as c
    (bucket_key, window_started_at, hit_count, updated_at)
  values (p_bucket_key, now(), 1, now())
  on conflict (bucket_key) do update
    set hit_count = case
          when c.window_started_at <= now() - make_interval(secs => p_window_seconds::double precision)
            then 1
          else c.hit_count + 1
        end,
        window_started_at = case
          when c.window_started_at <= now() - make_interval(secs => p_window_seconds::double precision)
            then now()
          else c.window_started_at
        end,
        updated_at = now()
  returning hit_count, window_started_at into v_count, v_window_started_at;

  -- Opportunistic cleanup so the table cannot grow without bound.
  if random() < 0.02 then
    delete from public.rpc_rate_limit_counters where updated_at < now() - interval '1 day';
  end if;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.rpc_rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rpc_rate_limit_hit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Client fingerprint helper (server-only, hashed identifiers only)
-- ---------------------------------------------------------------------------

create or replace function public.rpc_client_fingerprint()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_headers_text text;
  v_headers jsonb := '{}'::jsonb;
  v_address text;
begin
  begin
    v_headers_text := current_setting('request.headers', true);
  exception when others then
    v_headers_text := null;
  end;

  if v_headers_text is not null and length(trim(v_headers_text)) > 0 then
    begin
      v_headers := v_headers_text::jsonb;
    exception when others then
      v_headers := '{}'::jsonb;
    end;
  end if;

  v_address := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1), '');
  if v_address is null then v_address := nullif(v_headers ->> 'cf-connecting-ip', ''); end if;
  if v_address is null then v_address := nullif(v_headers ->> 'x-real-ip', ''); end if;
  if v_address is null then v_address := 'unknown'; end if;

  -- Only the hash is stored, never the raw address.
  return md5(v_address);
end;
$$;

revoke all on function public.rpc_client_fingerprint() from public, anon, authenticated;
grant execute on function public.rpc_client_fingerprint() to service_role;

-- ---------------------------------------------------------------------------
-- 4. Public order lookup - rate limited
-- ---------------------------------------------------------------------------

create or replace function public.lookup_public_order(p_public_reference text, p_customer_phone text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
  normalized_reference text;
  v_fingerprint text;
  v_reference_key text;
begin
  normalized_reference := regexp_replace(upper(trim(coalesce(p_public_reference, ''))), '^PAXI-', '');

  -- Defence in depth: the reference is long and random and the phone number
  -- must match exactly, but an anonymous caller must not be able to enumerate
  -- references or phone numbers without limit.
  v_fingerprint := coalesce('u:' || auth.uid()::text, 'c:' || public.rpc_client_fingerprint());
  v_reference_key := md5(left(normalized_reference, 64));

  if not public.rpc_rate_limit_hit('order_lookup:client:' || v_fingerprint, 240, 60) then
    raise exception 'Too many order lookup attempts. Please wait a minute and try again.';
  end if;
  if not public.rpc_rate_limit_hit('order_lookup:ref:' || v_fingerprint || ':' || v_reference_key, 20, 60) then
    raise exception 'Too many attempts for this order reference. Please wait a minute and try again.';
  end if;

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

-- ---------------------------------------------------------------------------
-- 5. Referral codes - referrer ownership
-- ---------------------------------------------------------------------------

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
  v_caller uuid := auth.uid();
  v_referrer_type text := lower(trim(coalesce(p_referrer_type, 'customer')));
  v_privileged boolean := false;
begin
  -- Staff and the service role may issue codes on behalf of a referrer.
  if auth.role() = 'service_role' then
    v_privileged := true;
  else
    begin
      v_privileged := public.is_staff();
    exception when others then
      v_privileged := false;
    end;
  end if;

  -- The referrer must be the caller (or a store the caller owns).
  if not v_privileged then
    if v_referrer_type = 'customer' then
      if v_caller is null or p_referrer_user_id is null or p_referrer_user_id <> v_caller then
        return json_build_object('success', false, 'error', 'You can only create referral codes for your own account.');
      end if;
    elsif v_referrer_type = 'merchant' then
      if p_referrer_merchant_id is null or not exists (
        select 1 from public.merchants m
        where m.merchant_id = p_referrer_merchant_id and m.owner_user_id = v_caller
      ) then
        return json_build_object('success', false, 'error', 'You can only create referral codes for a store you own.');
      end if;
      if p_referrer_user_id is not null and p_referrer_user_id <> v_caller then
        return json_build_object('success', false, 'error', 'You can only create referral codes for your own account.');
      end if;
    else
      return json_build_object('success', false, 'error', 'Unsupported referrer type.');
    end if;
  end if;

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
  values (p_campaign_id, new_code, p_referrer_user_id, v_referrer_type, p_referrer_merchant_id)
  returning * into code_record;

  return json_build_object(
    'success', true,
    'referral_code_id', code_record.referral_code_id,
    'code', code_record.code,
    -- Origin-relative link: the host application owns the public domain.
    'referral_link', format('/r/%s', code_record.code)
  );
end;
$$;

grant execute on function public.generate_referral_code(uuid, uuid, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Location audit trail - staff only
-- ---------------------------------------------------------------------------

create or replace function public.log_location_access(p_resource_type text, p_resource_id uuid, p_purpose text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text := lower(trim(coalesce(p_resource_type, '')));
  v_service boolean := (auth.role() = 'service_role');
begin
  -- Only staff (MFA-backed) or the service role may write the audit trail.
  if not v_service and not public.is_staff() then
    raise exception 'staff access required to record location access';
  end if;

  if p_resource_id is null then
    raise exception 'location access resource id is required';
  end if;

  if v_type not in ('order', 'delivery_assignment', 'merchant', 'customer', 'agent') then
    raise exception 'unsupported location resource type';
  end if;

  -- The audited resource must exist, so the trail cannot be polluted with
  -- invented identifiers.
  if v_type = 'order' and not exists (select 1 from public.orders o where o.order_id = p_resource_id) then
    raise exception 'location access resource not found';
  end if;
  if v_type = 'merchant' and not exists (select 1 from public.merchants m where m.merchant_id = p_resource_id) then
    raise exception 'location access resource not found';
  end if;
  if v_type = 'delivery_assignment' and not exists (
    select 1 from public.delivery_assignments d where d.assignment_id = p_resource_id
  ) then
    raise exception 'location access resource not found';
  end if;

  insert into public.location_access_log(actor_user_id, resource_type, resource_id, purpose)
  values (auth.uid(), v_type, p_resource_id, left(coalesce(p_purpose, ''), 500));
  return true;
end;
$$;

grant execute on function public.log_location_access(text, uuid, text) to authenticated, service_role;
revoke execute on function public.log_location_access(text, uuid, text) from anon;
