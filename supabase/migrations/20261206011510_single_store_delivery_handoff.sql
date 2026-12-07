-- STAGING ONLY. No backfill or existing-record rewrite; providers stay disabled.
-- Repair existing single-store merchant handoffs, not a second delivery system.
-- CLI unavailable on linux-arm64; canonical filename follows MCP history version.
begin;
create or replace function public.merchant_update_order_status(p_order_id uuid,p_next_status text,p_reason text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.orders; owner_id uuid; shipment_count integer; same_store boolean; s public.order_merchants;
begin
  if auth.uid() is null then raise exception 'not authorized'; end if;
  select * into o from public.orders where order_id=p_order_id for update;
  select m.owner_user_id into owner_id from public.merchants m where m.merchant_id=o.merchant_id;
  if owner_id is null or owner_id is distinct from auth.uid() then raise exception 'not authorized'; end if;
  if p_next_status is null or p_next_status not in ('accepted','preparing','ready_for_delivery','out_for_delivery','dispatched','delivered','cancelled') then raise exception 'invalid status'; end if;
  -- Parent first, then shipment: same order as assignment/collection/confirmation.
  perform 1 from public.order_merchants where order_id=o.order_id order by order_merchant_id for update;
  select count(*),coalesce(bool_and(merchant_id=o.merchant_id),true) into shipment_count,same_store
    from public.order_merchants where order_id=o.order_id;
  if shipment_count>1 or not same_store then raise exception 'This order needs shipment-specific fulfilment. Contact delivery support.'; end if;
  if not ((o.status='paid' and p_next_status in ('accepted','cancelled'))
    or (o.status='accepted' and p_next_status in ('preparing','cancelled'))
    or (o.status='preparing' and p_next_status in ('ready_for_delivery','cancelled'))
    or (o.status='ready_for_delivery' and p_next_status in ('out_for_delivery','dispatched','cancelled'))
    or (o.status='out_for_delivery' and p_next_status in ('dispatched','cancelled'))
    or (o.status='dispatched' and p_next_status='cancelled')) then raise exception 'invalid transition'; end if;
  if shipment_count=1 then
    select * into s from public.order_merchants where order_id=o.order_id;
    if s.status not in ('paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched') then
      raise exception 'This shipment is not active. Refresh the order before continuing.';
    end if;
    if p_next_status<>'cancelled' and array_position(array['paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched'],s.status)
       >array_position(array['paid','accepted','preparing','ready_for_delivery','out_for_delivery','dispatched'],p_next_status) then
      raise exception 'This shipment is ahead of the order. Refresh before changing fulfilment.';
    end if;
    update public.order_merchants set status=p_next_status,updated_at=now() where order_merchant_id=s.order_merchant_id;
  end if;
  update public.orders set status=p_next_status,updated_at=now() where order_id=o.order_id;
  insert into public.order_status_events(order_id,actor_user_id,previous_status,next_status,reason)
    values(o.order_id,auth.uid(),o.status,p_next_status,p_reason);
  perform public.enqueue_order_event_notifications(o.order_id,'order_status_changed');
  return true;
end; $$;

create or replace function public.merchant_confirm_delivery_otp(p_order_id uuid,p_otp text)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.orders; owner_id uuid; dc public.delivery_confirmations; shipment_count integer; same_store boolean; shipment_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_otp is null or trim(p_otp)!~'^[0-9]{6}$' then raise exception 'Enter the 6-digit delivery code'; end if;
  select * into o from public.orders where order_id=p_order_id for update;
  select m.owner_user_id into owner_id from public.merchants m where m.merchant_id=o.merchant_id;
  if owner_id is null or owner_id is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  perform 1 from public.order_merchants where order_id=o.order_id order by order_merchant_id for update;
  select count(*),coalesce(bool_and(merchant_id=o.merchant_id),true) into shipment_count,same_store
    from public.order_merchants where order_id=o.order_id;
  if shipment_count>1 or not same_store then raise exception 'This order needs shipment-specific fulfilment. Contact delivery support.'; end if;
  select * into dc from public.delivery_confirmations where order_id=o.order_id for update;
  if dc.status='confirmed' then raise exception 'This order is already delivered'; end if;
  if o.status not in ('out_for_delivery','dispatched') then raise exception 'This shipment is not ready for delivery confirmation'; end if;
  if dc.otp_hash is null then raise exception 'Delivery confirmation not found'; end if;
  if dc.locked_until is not null and dc.locked_until>now() then raise exception 'Too many incorrect attempts. Verification is temporarily locked.'; end if;
  if dc.expires_at is not null and dc.expires_at<=now() then raise exception 'Delivery code has expired. Issue a new code before confirming.'; end if;
  if dc.attempts>=5 then raise exception 'Too many incorrect attempts. Verification is temporarily locked.'; end if;
  if shipment_count=1 then
    select order_merchant_id into shipment_id from public.order_merchants where order_id=o.order_id;
    if exists(select 1 from public.order_merchants where order_merchant_id=shipment_id and status in ('cancelled','refunded','delivered','payment_failed','delivery_failed')) then
      raise exception 'This shipment is not active. Refresh the order before continuing.';
    end if;
  end if;
  if encode(extensions.digest(dc.otp_salt||':'||trim(p_otp)||':'||o.order_id::text,'sha256'),'hex')=dc.otp_hash then
    update public.delivery_confirmations set status='confirmed',confirmed_at=now(),confirmed_by=auth.uid(),updated_at=now() where order_id=o.order_id;
    -- Confirmation precedes terminal triggers; only verified delivery completes a courier.
    update public.orders set status='delivered',updated_at=now() where order_id=o.order_id;
    if shipment_id is not null then perform public.record_verified_delivery(shipment_id,now()); end if;
    insert into public.order_status_events(order_id,actor_user_id,previous_status,next_status,reason)
      values(o.order_id,auth.uid(),o.status,'delivered','Delivery code verified by merchant');
    insert into public.admin_audit_events(actor_user_id,action,entity_type,entity_id,metadata)
      values(auth.uid(),'delivery_confirmed_by_otp','order',o.order_id::text,jsonb_build_object('reference',dc.public_reference,'previous_status',o.status));
    return true;
  end if;
  update public.delivery_confirmations set attempts=dc.attempts+1,
    locked_until=case when dc.attempts+1>=5 then now()+interval '15 minutes' else null end,
    status=case when dc.attempts+1>=5 then 'locked' else dc.status end,updated_at=now() where order_id=o.order_id;
  insert into public.admin_audit_events(actor_user_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'delivery_otp_failed','order',o.order_id::text,jsonb_build_object('attempt',dc.attempts+1,'reference',dc.public_reference));
  return false;
end; $$;

create or replace function public.admin_override_delivery(p_order_id uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.orders; shipment_count integer; same_store boolean; shipment_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'MFA required'; end if;
  if not coalesce(public.is_staff('operations_admin') or public.is_staff('admin'),false) then raise exception 'Not authorized for delivery override'; end if;
  if length(trim(coalesce(p_reason,'')))<10 then raise exception 'A detailed override reason is required'; end if;
  select * into o from public.orders where order_id=p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status in ('delivered','cancelled','refunded') then raise exception 'This order cannot be overridden'; end if;
  perform 1 from public.order_merchants where order_id=o.order_id order by order_merchant_id for update;
  select count(*),coalesce(bool_and(merchant_id=o.merchant_id),true) into shipment_count,same_store
    from public.order_merchants where order_id=o.order_id;
  if shipment_count>1 or not same_store then raise exception 'This order needs shipment-specific fulfilment. Contact delivery support.'; end if;
  if shipment_count=1 then
    select order_merchant_id into shipment_id from public.order_merchants where order_id=o.order_id;
    if exists(select 1 from public.order_merchants where order_merchant_id=shipment_id and status in ('cancelled','refunded','delivered')) then raise exception 'This shipment cannot be overridden'; end if;
  end if;
  insert into public.delivery_confirmations(order_id,public_reference,otp_code,otp_hash,otp_salt,status,attempts,expires_at,generated_at,confirmed_at,confirmed_by)
    values(o.order_id,o.public_reference,'','','','confirmed',0,now(),now(),now(),auth.uid())
    on conflict(order_id) do update set status='confirmed',confirmed_at=now(),confirmed_by=auth.uid(),updated_at=now();
  update public.orders set status='delivered',updated_at=now() where order_id=o.order_id;
  if shipment_id is not null then perform public.record_verified_delivery(shipment_id,now()); end if;
  insert into public.order_status_events(order_id,actor_user_id,previous_status,next_status,reason)
    values(o.order_id,auth.uid(),o.status,'delivered','Authorized staff override: '||trim(p_reason));
  insert into public.admin_audit_events(actor_user_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'delivery_override','order',o.order_id::text,jsonb_build_object('reason',trim(p_reason),'reference',o.public_reference,'previous_status',o.status));
  return true;
end; $$;
-- CREATE OR REPLACE preserves the existing ACLs: no new endpoint/grant/helper.
commit;
