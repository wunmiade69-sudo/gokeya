# PAXI COMMERCE — IMPLEMENTATION PLAN

## Current State (Verified 2026-11-26)

**Supabase Project:** `ychrpqszowkdaywtfmca` (eu-west-1)
- 14 migrations applied (0001–0014)
- 5 Edge Functions deployed and ACTIVE
- Tables: user_profiles, staff_roles, merchants, kyc_cases, kyc_messages, categories, products, orders, order_items, payment_intents, order_status_events, notifications, merchant_fee_rules, product_fee_rules, admin_audit_events, notification_outbox, refunds
- RLS enabled on all tables
- **Critical gaps:** `admin_audit_events` and `notification_outbox` have RLS but NO policies

**Flutter App:** Complete merchant app with auth, KYC, catalog, orders, storefront, checkout
**Web Storefront:** Cloudflare Pages with SSR home/store/product, SPA cart/checkout/order-track, consent-gated analytics

---

## PHASE 1: DATABASE FOUNDATION (Migrations)

### 1.1 Fix RLS Policy Gaps (CRITICAL)
- [ ] Add policies for `admin_audit_events` (service_role full, staff read)
- [ ] Add policies for `notification_outbox` (service_role full)

### 1.2 Coupon System Tables
- [ ] `merchant_coupons` — coupon definitions with all rules
- [ ] `coupon_redemptions` — atomic redemption tracking
- [ ] RLS policies + RPCs for validation/redemption

### 1.3 Referral Commission System Tables
- [ ] `merchant_referral_campaigns` — campaign config per merchant
- [ ] `referral_codes` — generated codes/links per campaign
- [ ] `referral_attributions` — customer → referrer mapping
- [ ] `referral_commissions` — PENDING→ELIGIBLE→APPROVED→PAID lifecycle
- [ ] `commission_ledger` — auditable financial ledger
- [ ] RLS policies + RPCs for commission calculation/reversal

### 1.4 Inventory & Stock Reservation
- [ ] Add `stock_quantity` + `reserved_quantity` to products
- [ ] `stock_reservations` table with TTL/expiry
- [ ] RPCs: `reserve_stock`, `release_stock`, `confirm_stock`
- [ ] Prevent overselling at checkout

### 1.5 Notification Delivery Worker Support
- [ ] Add `notification_templates` table
- [ ] Add `provider_configs` table (email/WhatsApp credentials)
- [ ] Extend `notification_outbox` with priority, scheduled_at

### 1.6 Merchant Web Dashboard Support
- [ ] `merchant_sessions` or leverage Supabase Auth session
- [ ] `merchant_web_settings` for dashboard preferences

### 1.7 Identity Evidence Storage (Private)
- [ ] Private storage bucket for NIN/identity docs
- [ ] RLS policies: owner + kyc_reviewer only

---

## PHASE 2: EDGE FUNCTIONS COMPLETION

### 2.1 Flutterwave Integration Hardening
- [ ] Webhook: Add idempotency key persistence (`processed_webhook_events`)
- [ ] Payment: Add stock reservation before order creation
- [ ] Payment: Apply coupon discount server-side
- [ ] Payment: Apply referral discount server-side
- [ ] Reconciliation: Handle coupon/referral tracking
- [ ] Refund: Reverse coupon usage count
- [ ] Refund: Reverse referral commission on qualifying refunds

### 2.2 New Edge Functions
- [ ] `send-notification` — worker claiming from outbox
- [ ] `process-referral-commission` — scheduled commission lifecycle
- [ ] `reserve-inventory` — atomic stock reservation

---

## PHASE 3: MERCHANT WEB DASHBOARD (New Browser App)

### 3.1 Architecture
- Cloudflare Pages project: `paxi-merchant-dashboard`
- React + Vite + TypeScript (or vanilla JS modules like storefront)
- Supabase Auth with merchant ownership verification
- Pages Functions for server-side operations

### 3.2 Pages
- [ ] `/login` — merchant email/password or magic link
- [ ] `/dashboard` — overview metrics, charts
- [ ] `/store` — store profile, slug, fulfilment settings
- [ ] `/products` — list, create, edit, archive, bulk actions
- [ ] `/products/:id` — product detail with variants, images, pricing
- [ ] `/inventory` — stock levels, reservations, low-stock alerts
- [ ] `/orders` — order management, status transitions, fulfilment
- [ ] `/coupons` — coupon CRUD, usage analytics
- [ ] `/referrals` — campaign config, code generation, commission tracking
- [ ] `/analytics` — sales, conversion, customer acquisition
- [ ] `/settings` — account, team, notifications, payout

### 3.3 Components
- [ ] Data tables with sorting/filtering/pagination
- [ ] Forms with validation (Zod or native)
- [ ] Image upload with preview
- [ ] Charts (Chart.js or similar)
- [ ] Real-time updates via Supabase Realtime

---

## PHASE 4: WEB STOREFRONT MOTION DESIGN UPGRADE

### 4.1 Dependencies
- [ ] Add GSAP + ScrollTrigger + Lenis via CDN or npm
- [ ] Update build process for ES modules

### 4.2 Motion System
- [ ] Lenis smooth scroll initialization
- [ ] GSAP ScrollTrigger defaults (respect reduced-motion)
- [ ] Custom CSS animation utilities

### 4.3 Implementations
- [ ] Cinematic homepage entrance (hero, product grid stagger)
- [ ] Scroll-triggered product reveals (IntersectionObserver + GSAP)
- [ ] Animated product galleries (image transitions, zoom)
- [ ] Interactive category navigation (animated filter chips)
- [ ] Product image transitions (cross-fade, parallax)
- [ ] Smooth cart drawer (slide, item animations)
- [ ] Animated checkout progression (step indicators, progress)
- [ ] Loading skeletons (shimmer, pulse)
- [ ] Button feedback (ripple, scale, magnetic)
- [ ] Page transitions (view transitions API where supported)
- [ ] Mobile bottom nav transitions (slide, scale)

---

## PHASE 5: FLUTTER APP ENHANCEMENTS

### 5.1 Coupon Support
- [ ] Coupon input field in checkout
- [ ] Coupon validation RPC call
- [ ] Display discount in order summary

### 5.2 Referral Support
- [ ] Referral code input in registration/onboarding
- [ ] Share referral link UI

### 5.3 Inventory Awareness
- [ ] Show stock status in catalog
- [ ] Handle reservation failures gracefully

---

## PHASE 6: ADMINISTRATIVE STAFF CONSOLE

### 6.1 Architecture
- Separate Cloudflare Pages project or protected route in merchant dashboard
- Requires `staff_roles` with `admin`/`kyc_reviewer`/`support`
- AAL2/MFA enforcement via `is_staff()` RPC

### 6.2 Pages
- [ ] `/admin/merchants` — list, search, KYC review, approve/reject/suspend
- [ ] `/admin/users` — user management, status
- [ ] `/admin/orders` — transaction monitoring, refund initiation
- [ ] `/admin/refunds` — refund queue, approve/process
- [ ] `/admin/coupons` — coupon monitoring, abuse detection
- [ ] `/admin/referrals` — commission monitoring, payout approval
- [ ] `/admin/support` — support cases, KYC messages
- [ ] `/admin/audit` — audit log viewer
- [ ] `/admin/settings` — system config, feature flags

---

## PHASE 7: NOTIFICATIONS & INVENTORY WORKERS

### 7.1 Notification Delivery Worker
- [ ] Cloudflare Worker or Supabase pg_cron job
- [ ] Claims queued notifications from `notification_outbox`
- [ ] Sends via Resend (email), Twilio/WhatsApp Business API
- [ ] Retry with exponential backoff
- [ ] Dead-letter after max attempts

### 7.2 Inventory Reservation Worker
- [ ] Cleanup expired reservations (pg_cron)
- [ ] Monitor stock levels, alert merchants

---

## PHASE 8: ADVERTISING READINESS

### 8.1 Legal Pages (Owner Content Required)
- [ ] `/privacy` — privacy policy
- [ ] `/terms` — terms of service
- [ ] `/shipping-returns` — shipping & returns policy
- [ ] `/support` — customer support contacts

### 8.2 SEO & Structured Data
- [ ] Product schema on all product pages
- [ ] Store schema on store pages
- [ ] Breadcrumb schema
- [ ] FAQ schema where applicable

### 8.3 Analytics Integration
- [ ] Meta Pixel (consent-gated)
- [ ] GA4 (consent-gated)
- [ ] Google Ads conversion tracking (purchase only after verified order)
- [ ] Consent banner with granular controls

---

## PHASE 9: TESTING & VERIFICATION

### 9.1 Unit Tests
- [ ] Coupon calculation (percentage, fixed, min/max, limits)
- [ ] Coupon concurrency (atomic redemption)
- [ ] Referral attribution (self-referral prevention, duplicate)
- [ ] Commission calculation (percentage, tiers, caps)
- [ ] Refund reversal (commission, coupon usage)
- [ ] Inventory reservation (concurrent, expiry)
- [ ] Payment idempotency (webhook duplicate)
- [ ] Merchant authorization (RLS, ownership)

### 9.2 Integration Tests
- [ ] Full checkout flow with coupon + referral
- [ ] Order → payment → webhook → reconciliation
- [ ] Refund → commission reversal → notification
- [ ] Merchant dashboard CRUD operations

### 9.3 E2E Tests
- [ ] Customer journey: search → store → product → cart → checkout → payment → track
- [ ] Merchant journey: login → products → orders → coupons → referrals → analytics
- [ ] Admin journey: KYC review → approve → monitor → refund

### 9.4 Performance
- [ ] Lighthouse CI on storefront
- [ ] Mobile performance budgets
- [ ] Animation frame rate (60fps)

---

## PHASE 10: DEPLOYMENT

### 10.1 Staging Environment
- [ ] Separate Supabase staging project
- [ ] Cloudflare Pages preview deployments
- [ ] Flutterwave test mode
- [ ] Turnstile test keys

### 10.2 Production Deployment
- [ ] Production Supabase project
- [ ] Cloudflare Pages production deployment
- [ ] Custom domain + DNS
- [ ] Production secrets
- [ ] Monitoring + alerts

---

## DEPENDENCY ORDER

```
Phase 1 (DB) → Phase 2 (Edge Functions) → Phase 3 (Merchant Dashboard)
                                              ↓
Phase 4 (Motion) → Phase 5 (Flutter) → Phase 6 (Admin Console)
                                              ↓
Phase 7 (Workers) → Phase 8 (Legal/SEO) → Phase 9 (Tests) → Phase 10 (Deploy)
```

---

## CRITICAL PATH ITEMS (Must Complete First)

1. **RLS policy fixes** — blocks notification worker, admin audit
2. **Coupon/Referral/Inventory tables** — foundation for all commerce features
3. **Webhook idempotency** — prevents duplicate order processing
4. **Stock reservation** — prevents overselling
5. **Merchant dashboard auth** — required for merchant operations

---

## OWNER INPUTS REQUIRED

- [ ] Legal page content (privacy, terms, shipping/returns, support)
- [ ] Company details for SEO/structured data
- [ ] Flutterwave live credentials (when ready)
- [ ] Turnstile production site/secret keys
- [ ] Email provider credentials (Resend/SendGrid)
- [ ] WhatsApp Business API credentials (if using)
- [ ] Meta Pixel ID, GA4 Measurement ID, Google Ads ID
- [ ] Approved payout process for referral commissions
- [ ] Identity evidence retention/deletion policy