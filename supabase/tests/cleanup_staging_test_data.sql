-- Remove PAXI staging test fixtures and accounts. STAGING ONLY.
-- Run with service-role privileges after the audit is complete.
-- Every deleted row is one created by STAGING_TEST_ACCOUNTS.md / test_all_accounts.mjs.

delete from public.order_status_events where order_id in (
  '33333333-3333-4333-8333-333333333333', '55555555-5555-4555-8555-555555555555');
delete from public.delivery_confirmations where order_id in (
  '33333333-3333-4333-8333-333333333333', '55555555-5555-4555-8555-555555555555');
delete from public.order_items where order_id in (
  '33333333-3333-4333-8333-333333333333', '55555555-5555-4555-8555-555555555555');
delete from public.refunds where order_id in (
  '33333333-3333-4333-8333-333333333333', '55555555-5555-4555-8555-555555555555');
delete from public.orders where order_id in (
  '33333333-3333-4333-8333-333333333333', '55555555-5555-4555-8555-555555555555');

delete from public.merchant_coupons where code = 'PAXITEST10';
delete from public.support_tickets where subject = 'PAXI TEST SUPPORT TICKET';
delete from public.wishlists where user_id = 'e4e1ed3d-bb7d-42e8-b648-2a0ec40b5d2e';
delete from public.customer_addresses where label = 'PAXI TEST ADDRESS';

delete from public.products where product_id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '66666666-6666-4666-8666-666666666666');

delete from public.admin_audit_events where entity_id in (
  '33333333-3333-4333-8333-333333333333', '55555555-5555-4555-8555-555555555555')
  or action in ('review_kyc', 'set_staff_role', 'delivery_override', 'review_product');

delete from public.merchants where owner_user_id = '3622828b-cf20-4f73-b763-76adcdc23985';
delete from public.staff_roles where user_id in (
  '254ef53c-e925-4676-b36c-7dada95e0110', '3622828b-cf20-4f73-b763-76adcdc23985');
delete from public.user_profiles where user_id in (
  '254ef53c-e925-4676-b36c-7dada95e0110', '3622828b-cf20-4f73-b763-76adcdc23985');
delete from auth.users where id in (
  '254ef53c-e925-4676-b36c-7dada95e0110', '3622828b-cf20-4f73-b763-76adcdc23985');
