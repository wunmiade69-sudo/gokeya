-- 0039_reviews_ratings.sql
-- Customer product reviews & ratings. ADDITIVE and reversible.
--
-- Builds on public.product_reviews from 0030 (rating 1..5, is_approved default
-- false, RLS: public reads approved / users manage own). This migration only
-- adds columns, indexes, one guard trigger and three RPCs.
--
-- SECURITY MODEL (never trust client flags):
--   * submit_product_review is the ONLY supported write path for customers.
--     It is SECURITY DEFINER, re-checks auth.uid(), the delivered order /
--     order_items join, rating limits, text limits and one-review-per-user.
--     It sets is_approved=false, verified_purchase=true and merchant_id itself.
--   * admin_moderate_review requires MFA (aal2) AND public.is_staff(), writes
--     the decision to admin_audit_events, and is the only way to approve.
--   * public_product_rating is anon-safe and counts ONLY approved reviews.
--   * The guard trigger blocks direct REST inserts on product_reviews and
--     blocks direct changes to trust fields (including is_approved), closing
--     the "user self-approves their own review via REST PATCH" loophole in the
--     original 0030 RLS policy. Customers may only edit rating/title/body of a
--     PENDING review via REST PATCH.
--
-- ROLLBACK (manual, data-destructive for the new fields):
--   drop trigger if exists product_reviews_guard on public.product_reviews;
--   drop function if exists public.tg_product_reviews_guard();
--   drop function if exists public.public_product_rating(uuid);
--   drop function if exists public.admin_moderate_review(uuid, boolean, text);
--   drop function if exists public.submit_product_review(uuid, integer, text, text);
--   alter table public.product_reviews
--     drop column if exists moderation_reason, drop column if exists moderated_at,
--     drop column if exists moderated_by, drop column if exists updated_at,
--     drop column if exists helpful_count, drop column if exists verified_purchase,
--     drop column if exists merchant_id;

-- ---------------------------------------------------------------------------
-- 1. Additive columns
-- ---------------------------------------------------------------------------
alter table public.product_reviews
  add column if not exists merchant_id uuid
    references public.merchants(merchant_id) on delete set null,
  add column if not exists verified_purchase boolean not null default false,
  add column if not exists helpful_count integer not null default 0
    check (helpful_count >= 0),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists moderated_by uuid references auth.users(id) on delete set null,
  add column if not exists moderated_at timestamptz,
  add column if not exists moderation_reason text;

create index if not exists idx_product_reviews_product_approved
  on public.product_reviews(product_id, is_approved, created_at desc);
create index if not exists idx_product_reviews_merchant_approved
  on public.product_reviews(merchant_id, is_approved);
-- Hard guarantee: one review per user per product (the RPC also checks this
-- explicitly so it can return a friendly error instead of a constraint error).
create unique index if not exists uq_product_reviews_user_product
  on public.product_reviews(user_id, product_id);

-- ---------------------------------------------------------------------------
-- 2. Guard trigger: RLS alone is not enough for trust fields
-- ---------------------------------------------------------------------------
create or replace function public.tg_product_reviews_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Trusted server paths: the definer RPCs (owned by postgres) and service_role.
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    raise exception 'Reviews can only be submitted through the secure review RPC.';
  end if;

  -- Only a pending review can be edited by its owner (RLS restricts the row).
  if old.is_approved then
    raise exception 'Approved reviews cannot be edited.';
  end if;
  if new.user_id is distinct from old.user_id
     or new.product_id is distinct from old.product_id
     or new.order_id is distinct from old.order_id
     or new.merchant_id is distinct from old.merchant_id
     or new.verified_purchase is distinct from old.verified_purchase
     or new.helpful_count is distinct from old.helpful_count
     or new.is_approved is distinct from old.is_approved
     or new.moderated_by is distinct from old.moderated_by
     or new.moderated_at is distinct from old.moderated_at
     or new.moderation_reason is distinct from old.moderation_reason
     or new.created_at is distinct from old.created_at
     or new.review_id is distinct from old.review_id then
    raise exception 'Only rating, title and body of a pending review can be changed.';
  end if;

  new.updated_at := now();

  if new.rating is null or new.rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5.';
  end if;
  if new.title is not null and (char_length(btrim(new.title)) < 3 or char_length(btrim(new.title)) > 120) then
    raise exception 'Title must be between 3 and 120 characters.';
  end if;
  if new.body is not null and (char_length(btrim(new.body)) < 10 or char_length(btrim(new.body)) > 4000) then
    raise exception 'Review body must be between 10 and 4000 characters.';
  end if;
  return new;
end;
$$;

drop trigger if exists product_reviews_guard on public.product_reviews;
create trigger product_reviews_guard before insert or update on public.product_reviews
  for each row execute function public.tg_product_reviews_guard();

-- ---------------------------------------------------------------------------
-- 3. Customer submission RPC (server-side eligibility; one review per product)
-- ---------------------------------------------------------------------------
create or replace function public.submit_product_review(
  p_product_id uuid,
  p_rating integer,
  p_title text,
  p_body text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_merchant uuid;
  v_order uuid;
  v_review uuid;
begin
  if v_customer is null then
    raise exception 'Sign in to review a product.';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5.';
  end if;
  if char_length(v_title) < 3 or char_length(v_title) > 120 then
    raise exception 'Title must be between 3 and 120 characters.';
  end if;
  if char_length(v_body) < 10 or char_length(v_body) > 4000 then
    raise exception 'Review body must be between 10 and 4000 characters.';
  end if;

  -- Eligibility is decided here, never in the browser.
  if not exists (
    select 1
      from public.order_items oi
      join public.orders o on o.order_id = oi.order_id
     where oi.product_id = p_product_id
       and o.customer_user_id = v_customer
       and o.status = 'delivered'
  ) then
    raise exception 'You can only review products from a delivered order.';
  end if;

  if exists (
    select 1 from public.product_reviews pr
     where pr.user_id = v_customer and pr.product_id = p_product_id
  ) then
    raise exception 'You have already reviewed this product.';
  end if;

  select p.merchant_id into v_merchant
    from public.products p where p.product_id = p_product_id;
  if v_merchant is null then
    raise exception 'Product not found.';
  end if;

  select o.order_id into v_order
    from public.orders o
    join public.order_items oi on oi.order_id = o.order_id
   where oi.product_id = p_product_id
     and o.customer_user_id = v_customer
     and o.status = 'delivered'
   order by o.updated_at desc nulls last, o.created_at desc
   limit 1;

  insert into public.product_reviews (
    product_id, user_id, order_id, rating, title, body,
    is_approved, verified_purchase, merchant_id, updated_at
  ) values (
    p_product_id, v_customer, v_order, p_rating, v_title, v_body,
    false, true, v_merchant, now()
  )
  returning review_id into v_review;

  insert into public.admin_audit_events (actor_user_id, action, entity_type, entity_id, metadata)
  values (
    v_customer, 'submit_product_review', 'product_review', v_review::text,
    jsonb_build_object(
      'product_id', p_product_id, 'merchant_id', v_merchant,
      'rating', p_rating, 'verified_purchase', true
    )
  );

  return v_review;
end;
$$;

revoke all on function public.submit_product_review(uuid, integer, text, text) from public, anon;
grant execute on function public.submit_product_review(uuid, integer, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Staff + MFA moderation RPC (the only approval path)
-- ---------------------------------------------------------------------------
create or replace function public.admin_moderate_review(
  p_review_id uuid,
  p_approved boolean,
  p_reason text
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_review public.product_reviews%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'MFA required';
  end if;
  if not public.is_staff() then
    raise exception 'Not authorized';
  end if;
  if p_approved is null then
    raise exception 'A moderation decision is required.';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 1000 then
    raise exception 'A moderation reason of at least 5 characters is required.';
  end if;

  select * into v_review from public.product_reviews where review_id = p_review_id;
  if not found then
    raise exception 'Review not found.';
  end if;

  update public.product_reviews
     set is_approved = p_approved,
         moderation_reason = v_reason,
         moderated_by = auth.uid(),
         moderated_at = now(),
         updated_at = now()
   where review_id = p_review_id;

  insert into public.admin_audit_events (actor_user_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(),
    case when p_approved then 'approve_product_review' else 'reject_product_review' end,
    'product_review',
    p_review_id::text,
    jsonb_build_object(
      'product_id', v_review.product_id, 'user_id', v_review.user_id,
      'approved', p_approved, 'reason', v_reason
    )
  );

  return true;
end;
$$;

revoke all on function public.admin_moderate_review(uuid, boolean, text) from public, anon;
grant execute on function public.admin_moderate_review(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Public aggregate RPC (anon-safe; approved reviews only)
-- ---------------------------------------------------------------------------
create or replace function public.public_product_rating(p_product_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_avg numeric;
  v_count integer;
begin
  select round(avg(r.rating)::numeric, 2), count(*)::int
    into v_avg, v_count
    from public.product_reviews r
   where r.product_id = p_product_id
     and r.is_approved = true;

  return jsonb_build_object(
    'product_id', p_product_id,
    'average_rating', coalesce(v_avg, 0),
    'review_count', coalesce(v_count, 0)
  )::json;
end;
$$;

revoke all on function public.public_product_rating(uuid) from public;
grant execute on function public.public_product_rating(uuid) to anon, authenticated;

-- Fail the migration if the intended privilege boundaries are not in place.
do $$
begin
  if not has_function_privilege('anon', 'public.public_product_rating(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.submit_product_review(uuid,integer,text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.admin_moderate_review(uuid,boolean,text)', 'EXECUTE') then
    raise exception 'Expected review RPC grants are missing';
  end if;
  if has_function_privilege('anon', 'public.submit_product_review(uuid,integer,text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.admin_moderate_review(uuid,boolean,text)', 'EXECUTE') then
    raise exception 'Privileged review RPCs are reachable by anon';
  end if;
end;
$$;
