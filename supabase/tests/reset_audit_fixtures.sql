-- Restore STAGING audit fixtures to their initial state before re-running
-- tool/test_all_accounts.mjs. STAGING ONLY. Run with service-role privileges.

delete from public.order_status_events where order_id in (
  '33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555');
delete from public.delivery_confirmations where order_id in (
  '33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555');
update public.orders set status='paid', updated_at=now() where order_id in (
  '33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555');
select public._delivery_otp_issue('33333333-3333-4333-8333-333333333333');
select public._delivery_otp_issue('55555555-5555-4555-8555-555555555555');
delete from public.products where product_id='66666666-6666-4666-8666-666666666666';
update public.products set approval_status='draft', review_notes=null, reviewed_by=null,
  reviewed_at=null, submitted_at=null where product_id='22222222-2222-4222-8222-222222222222';
update public.merchants set verification_status='approved'
  where owner_user_id='3622828b-cf20-4f73-b763-76adcdc23985';
delete from public.merchant_coupons where code='PAXITEST10';
delete from public.support_tickets where subject='PAXI TEST SUPPORT TICKET';
delete from public.wishlists where user_id='e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e';
delete from public.customer_addresses where label='PAXI TEST ADDRESS';

-- Customer delivery-address baseline. The address audits create and remove
-- their own address, but an interrupted run can leave a duplicate behind, and
-- the settings check reports the number of addresses it finds. Keep exactly
-- the original address, and make it the default one.
delete from public.customer_addresses
  where user_id = 'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e'
    and address_id <> 'e8a4909b-10a6-40fe-a69e-f1c3d0815e48';
update public.customer_addresses
  set full_name = 'Paxi Test', label = 'Home', is_default = true
  where address_id = 'e8a4909b-10a6-40fe-a69e-f1c3d0815e48';
delete from public.staff_roles where user_id='3622828b-cf20-4f73-b763-76adcdc23985';
delete from public.admin_audit_events where entity_id in (
  '33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555')
  or action in ('review_kyc','set_staff_role','delivery_override','review_product');

-- Phase 2: the seeded discovery review (tool/seed_review_fixture.mjs). It is a
-- genuine customer review on the audit fixture product, so it has to be
-- removed explicitly or the product card would keep showing a rating that no
-- longer corresponds to any fixture state.
delete from public.product_reviews where user_id='e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e'
  and product_id='11111111-1111-4111-8111-111111111111';
delete from public.admin_audit_events where action='submit_product_review'
  and entity_type='product_review';

-- Customer profile baseline. The account-settings audit writes a name and a
-- username through the real profile form and restores them afterwards; if a
-- run is interrupted the fixture drifts and the checkout prefill check in
-- tool/test_guest_to_account.mjs no longer matches the profile. The baseline
-- is the account created by tool/test_auth_flows.mjs.
update public.user_profiles
  set full_name = 'Paxi Test',
      display_name = 'PAXI Test Customer',
      username = 'paxi_test_2026',
      phone_number = ''
  where user_id = 'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e';
