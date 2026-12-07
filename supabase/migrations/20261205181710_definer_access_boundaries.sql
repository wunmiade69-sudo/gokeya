-- STAGING ONLY. Preserve signatures, return shapes and owners; no row changes.
-- Apply only after rollback preflight and exact live-definition review.
do $patch$
declare r record; src text; occurrences integer;
begin
  for r in select * from (values
    ('public.get_order_financial_summary(uuid)',
      E'  if not (\n    (v_order.customer_user_id is not null and v_order.customer_user_id = (select auth.uid()))\n    or public.order_belongs_to_merchant(v_order.order_id)\n    or public.is_staff()\n  ) then',
      E'  if (\n    (v_order.customer_user_id is not null and v_order.customer_user_id = (select auth.uid()))\n    or public.order_belongs_to_merchant(v_order.order_id)\n    or public.is_staff()\n  ) is not true then'),
    ('public.get_order_receipt(text)',
      E'  if not (\n    (v_order.customer_user_id is not null and v_order.customer_user_id = (select auth.uid()))\n    or public.order_belongs_to_merchant(v_order.order_id)\n    or public.is_staff()\n  ) then',
      E'  if (\n    (v_order.customer_user_id is not null and v_order.customer_user_id = (select auth.uid()))\n    or public.order_belongs_to_merchant(v_order.order_id)\n    or public.is_staff()\n  ) is not true then'),
    ('public.merchant_advance_order(uuid,text,text)',
      'if merchant_owner is null or merchant_owner <> auth.uid() then',
      'if auth.uid() is null or merchant_owner is distinct from auth.uid() then'),
    ('public.generate_referral_code(uuid,uuid,text,uuid)',
      'v_privileged := public.is_staff();',
      'v_privileged := coalesce(public.is_staff(), false);'),
    ('public.get_product_availability(uuid)',
      'where p.product_id = p_product_id;',
      E'where p.product_id = p_product_id\n    and (public.is_publicly_listed_product(p.product_id)\n      or public.owns_merchant(p.merchant_id)\n      or public.is_staff()\n      or (select auth.role()) = ''service_role'');'),
    ('public.public_product_rating(uuid)',
      'where r.product_id = p_product_id',
      E'where r.product_id = p_product_id\n     and public.is_publicly_listed_product(p_product_id)')
  ) v(signature, old_text, new_text) loop
    src := pg_get_functiondef(r.signature::regprocedure);
    occurrences := (length(src)-length(replace(src,r.old_text,'')))/length(r.old_text);
    if occurrences = 0 and position(r.new_text in src)>0 then continue; end if;
    if occurrences <> 1 then raise exception 'Definition drift: %',r.signature; end if;
    execute replace(src,r.old_text,r.new_text);
  end loop;
end $patch$;

-- Internal helpers are reached only by service-role code or already-guarded
-- SECURITY DEFINER wrappers. Do not grant direct client mutation authority.
do $grants$
declare sig text;
begin
  foreach sig in array array[
    'public.check_and_mark_webhook_processed(text,text,bigint,text,text)',
    'public.claim_notifications_for_delivery(integer)',
    'public.cleanup_expired_identity_evidence()',
    'public.cleanup_expired_stock_reservations()',
    'public.closure_placeholder_password()',
    'public.confirm_stock_reservation(uuid)',
    'public.create_referral_attribution(text,uuid,uuid,text,text,bigint)',
    'public.qualify_referral_attribution(uuid)',
    'public.record_notification_delivery(uuid,text,uuid,text,text,text,jsonb,text)',
    'public.redeem_coupon(uuid,uuid,uuid,text,text,bigint)',
    'public.release_coupon_redemption(uuid)',
    'public.release_stock_reservation(uuid,uuid[])',
    'public.reserve_stock(jsonb,uuid,integer)',
    'public.reverse_referral_commission(uuid,text)',
    'public._on_order_paid_issue_otp()',
    'public.protect_profile_protected_fields()'
  ] loop
    execute 'revoke execute on function '||sig||' from public, anon, authenticated';
    execute 'grant execute on function '||sig||' to service_role';
  end loop;

  -- Preserve authenticated ownership/MFA guards and their callers. Public
  -- catalog, guest reference+phone lookup, RLS helpers and checkout reads stay.
  foreach sig in array array[
    'public.admin_override_delivery(uuid,text)',
    'public.admin_review_product(uuid,text,text)',
    'public.admin_review_referral_commission(uuid,text,text)',
    'public.approve_referral_commission(uuid)',
    'public.claim_username(text)',
    'public.customer_get_delivery_otp(uuid)',
    'public.ensure_customer_profile(text,text,text,text)',
    'public.generate_referral_code(uuid,uuid,text,uuid)',
    'public.get_merchant_financial_summary(uuid)',
    'public.get_order_financial_summary(uuid)',
    'public.get_order_receipt(text)',
    'public.merchant_advance_order(uuid,text,text)',
    'public.merchant_confirm_delivery_otp(uuid,text)',
    'public.merchant_regenerate_delivery_otp(uuid)',
    'public.merchant_submit_product(uuid)',
    'public.pay_referral_commission(uuid)',
    'public.reject_referral_commission(uuid,text)',
    'public.set_identity_evidence_retention(uuid,integer)'
  ] loop
    execute 'revoke execute on function '||sig||' from public, anon';
    execute 'grant execute on function '||sig||' to authenticated, service_role';
  end loop;
end $grants$;
