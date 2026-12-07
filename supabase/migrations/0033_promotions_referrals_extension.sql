-- Additive schema for the promotions and referrals workspaces.
-- Pending owner approval before applying to shared Supabase.

-- 1. Promotion events: extend the base table created in 0032
alter table public.promotion_events
  add column if not exists merchant_id uuid references public.merchants(merchant_id) on delete cascade,
  add column if not exists campaign_type text not null default 'other',
  add column if not exists headline text,
  add column if not exists subheadline text,
  add column if not exists cta_label text,
  add column if not exists cta_url text,
  add column if not exists theme jsonb not null default '{}'::jsonb,
  add column if not exists is_public boolean not null default true,
  add column if not exists sort_order integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

create policy "merchant owners read own events" on public.promotion_events for select to authenticated
  using (merchant_id is not null and exists (select 1 from public.merchants m where m.merchant_id = promotion_events.merchant_id and m.owner_user_id = auth.uid()));
create policy "merchant owners manage own events" on public.promotion_events for all to authenticated
  using (merchant_id is not null and exists (select 1 from public.merchants m where m.merchant_id = promotion_events.merchant_id and m.owner_user_id = auth.uid()))
  with check (merchant_id is not null and exists (select 1 from public.merchants m where m.merchant_id = promotion_events.merchant_id and m.owner_user_id = auth.uid()));

-- 2. Coupon additive fields (campaign/funding_source/budget/combinable/new_customer_only already in 0032)
alter table public.merchant_coupons
  add column if not exists delivery_discount boolean not null default false,
  add column if not exists event_id uuid references public.promotion_events(event_id) on delete set null;

-- Staff/admin read on redemptions for monitoring
create policy "staff read coupon redemptions" on public.coupon_redemptions for select to authenticated
  using (public.is_staff() or exists (select 1 from public.merchant_coupons mc where mc.coupon_id = coupon_redemptions.coupon_id and exists (select 1 from public.merchants m where m.merchant_id = mc.merchant_id and m.owner_user_id = auth.uid())));

-- 3. Referral additive fields
alter table public.referral_attributions
  add column if not exists link_opened_at timestamptz,
  add column if not exists registered_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists first_order_at timestamptz,
  add column if not exists is_self_referral boolean not null default false;

alter table public.merchant_referral_campaigns
  add column if not exists fixed_commission_kobo bigint;

create table if not exists public.referral_commission_audit (
  audit_id uuid primary key default gen_random_uuid(),
  attribution_id uuid not null references public.referral_attributions(attribution_id) on delete cascade,
  action text not null,
  reason text,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.referral_commission_audit enable row level security;
create policy "staff read referral audit" on public.referral_commission_audit for select to authenticated using (public.is_staff());
create policy "service role referral audit" on public.referral_commission_audit for all to service_role using (true) with check (true);

-- Staff read access
create policy "staff read referral attributions" on public.referral_attributions for select to authenticated using (public.is_staff());
create policy "staff read commission ledger" on public.commission_ledger for select to authenticated using (public.is_staff());
create policy "staff read attributed order events" on public.order_status_events for select to authenticated
  using (exists (select 1 from public.referral_attributions ra where ra.order_id = order_status_events.order_id));

-- 4. Audited admin review RPC
create or replace function public.admin_review_referral_commission(p_attribution_id uuid, p_action text, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_ok boolean;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'MFA required'; end if;
  if not public.is_staff('admin') then raise exception 'Not authorized'; end if;
  if trim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  if p_action = 'approve' then v_ok := public.approve_referral_commission(p_attribution_id);
  elsif p_action = 'reject' then v_ok := public.reject_referral_commission(p_attribution_id, p_reason);
  elsif p_action = 'reverse' then v_ok := public.reverse_referral_commission(p_attribution_id, p_reason);
  else raise exception 'Invalid action'; end if;
  insert into public.referral_commission_audit(attribution_id, action, reason, actor_user_id)
  values (p_attribution_id, p_action, p_reason, auth.uid());
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'referral_commission_' || p_action, 'attribution', p_attribution_id::text, jsonb_build_object('reason', p_reason));
  return v_ok;
end; $$;
grant execute on function public.admin_review_referral_commission(uuid,text,text) to authenticated;
