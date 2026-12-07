-- Complete fee override visibility and audit sensitive KYC decisions.

create or replace function public.admin_list_fee_rules(p_search text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'admin MFA required'; end if;
  return coalesce((select json_agg(row_to_json(rows)) from (
    select m.merchant_id, m.business_name, m.display_name,
      coalesce(mfr.fee_bps, 0) as merchant_fee_bps,
      coalesce(mfr.fee_kobo_per_unit, 0) as merchant_fee_kobo_per_unit,
      coalesce((select json_agg(json_build_object(
        'product_id', p.product_id,
        'product_name', p.name,
        'fee_bps', coalesce(pfr.fee_bps, 0),
        'fee_kobo_per_unit', coalesce(pfr.fee_kobo_per_unit, 0),
        'has_override', pfr.product_fee_rule_id is not null
      ) order by p.name) from public.products p left join public.product_fee_rules pfr on pfr.product_id = p.product_id where p.merchant_id = m.merchant_id and p.is_active = true), '[]'::json) as product_overrides
    from public.merchants m left join public.merchant_fee_rules mfr on mfr.merchant_id = m.merchant_id
    where p_search = '' or m.merchant_id::text ilike '%' || p_search || '%' or m.business_name ilike '%' || p_search || '%'
    order by m.business_name limit 100
  ) rows), '[]'::json);
end;
$$;

create or replace function public.admin_review_kyc(p_merchant_id uuid, p_status text, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('kyc_reviewer') then raise exception 'admin MFA required'; end if;
  if p_status not in ('approved', 'rejected', 'needs_more_information', 'suspended') then raise exception 'invalid status'; end if;
  update public.merchants set verification_status = p_status, updated_at = now() where merchant_id = p_merchant_id;
  update public.kyc_cases set decision_reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now(), review_notes = p_reason, updated_at = now() where merchant_id = p_merchant_id;
  insert into public.admin_audit_events(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(), 'review_kyc', 'merchant', p_merchant_id::text, jsonb_build_object('status', p_status, 'reason', p_reason));
  return true;
end;
$$;
