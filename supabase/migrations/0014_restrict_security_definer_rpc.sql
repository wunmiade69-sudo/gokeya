-- Supabase grants EXECUTE on newly created functions to PUBLIC by default.
-- Revoke that default for future postgres-owned functions and explicitly scope
-- the currently deployed SECURITY DEFINER RPCs to their intended callers.

alter default privileges for role postgres
  revoke execute on functions from public, anon, authenticated, service_role;

do $$
declare
  routine record;
begin
  for routine in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
  loop
    execute format(
      'revoke all privileges on function %s from public, anon, authenticated, service_role',
      routine.signature
    );
  end loop;
end;
$$;

-- Public, intentionally data-limited customer RPCs.
grant execute on function public.get_public_catalog(text, text, integer) to anon, authenticated;
grant execute on function public.get_public_product(uuid) to anon, authenticated;
grant execute on function public.get_public_sitemap_entries() to anon, authenticated;
grant execute on function public.get_public_storefront(text) to anon, authenticated;
grant execute on function public.lookup_public_order(text, text) to anon, authenticated;

-- Authenticated merchant and staff operations enforce owner/role/AAL2 checks
-- inside each function and remain unavailable to anonymous callers.
grant execute on function public.is_staff(text) to authenticated;
grant execute on function public.admin_metrics() to authenticated;
grant execute on function public.admin_list_users(text) to authenticated;
grant execute on function public.admin_list_merchants(text) to authenticated;
grant execute on function public.admin_list_transactions(text) to authenticated;
grant execute on function public.admin_list_kyc_cases() to authenticated;
grant execute on function public.admin_review_kyc(uuid, text, text) to authenticated;
grant execute on function public.admin_list_fee_rules(text) to authenticated;
grant execute on function public.admin_set_merchant_fee(uuid, integer, bigint) to authenticated;
grant execute on function public.admin_set_product_fee(uuid, integer, bigint) to authenticated;
grant execute on function public.admin_request_refund(uuid, bigint, text) to authenticated;
grant execute on function public.merchant_dashboard_metrics(uuid) to authenticated;
grant execute on function public.merchant_orders(uuid) to authenticated;
grant execute on function public.merchant_update_fulfilment_settings(uuid, boolean, boolean, text, text, bigint) to authenticated;
grant execute on function public.merchant_update_order_status(uuid, text, text) to authenticated;

-- Outbox writes and refund settlement are backend-only service operations.
grant execute on function public.enqueue_order_event_notifications(uuid, text) to service_role;
grant execute on function public.settle_confirmed_refund(uuid) to service_role;

-- Fail the migration if any privileged routine remains reachable via anon or
-- PUBLIC, or if the intended public catalogue/lookup grants were removed.
do $$
begin
  if has_function_privilege('anon', 'public.admin_metrics()', 'EXECUTE')
     or has_function_privilege('anon', 'public.admin_request_refund(uuid,bigint,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.merchant_orders(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE') then
    raise exception 'Internal SECURITY DEFINER routines remain callable by an API role';
  end if;

  if not has_function_privilege('anon', 'public.get_public_catalog(text,text,integer)', 'EXECUTE')
     or not has_function_privilege('anon', 'public.lookup_public_order(text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.admin_metrics()', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.enqueue_order_event_notifications(uuid,text)', 'EXECUTE') then
    raise exception 'Expected application RPC grants are missing';
  end if;
end;
$$;
