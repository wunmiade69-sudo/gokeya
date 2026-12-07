# Paxi Commerce Flutter App

Nigeria-first Flutter/Dart merchant application foundation for Paxi Commerce.

## Current scope

This starter includes:

- Supabase initialization using the public project URL and anon key.
- Email/Gmail ownership verification using a one-time code delivered by Supabase Auth through the SMTP provider configured in Supabase.
- Registration fields for full name, phone number, Gmail/email, and username.
- Riverpod authentication state and GoRouter protected routing.
- Merchant profile setup for Nigerian business details and State/LGA.
- Manual KYC submission covering identity, motive, sourcing, shipping, fulfilment, and returns.
- A restricted admin metrics foundation for total/active users and merchants.
- A minimal authenticated home shell with the approval gate before selling.
- Public storefront browsing by store slug.
- In-memory customer cart and delivery/pickup checkout form.
- Server-side Flutterwave payment-link creation and webhook reconciliation foundation.

The Flutter app does not send SMTP mail directly. Supabase Auth sends the verification code using the SMTP settings configured in the Supabase dashboard. No SMTP password, Supabase service-role key, Flutterwave secret, NIN, or identity evidence may be shipped in this app.

Migration `0007_product_images.sql` creates the public `product-images` bucket with merchant-scoped upload, update, and delete policies. Migration `0008_storefront_product_images.sql` exposes image URLs through the approved public storefront RPC. Product image selection uses the Flutter `image_picker` package; the app stores only the public image URL in `products.image_url`.

Migrations `0009_fees_admin_mfa.sql` and `0010_admin_fee_audit.sql` add merchant default fees, product fee overrides, server-side fee snapshots on orders, and audit records. Fee rules are percentage basis points plus a fixed NGN amount per sold unit; the Paxi fee is recorded separately and is not added to the customer checkout total. Staff RPCs require a Supabase AAL2 session. The current archive includes an aggregate Flutter admin metrics screen; a separate browser-based staff console, reviewer workflow and refund interface are not included yet.

Migration `0013_production_hardening_public_catalog.sql` fixes merchant self-approval RLS rules, adds public product discovery/detail/sitemap RPCs, and returns delivery configuration and sale prices to storefront clients.

Migration `0011_order_lookup_notification_outbox.sql` adds public order lookup by exact reference and checkout phone, status history, and a provider-neutral `notification_outbox` for in-app, SMTP email, and WhatsApp delivery. A worker or Edge Function should claim queued rows, send through the configured providers, and update `status`, `attempt_count`, `provider_message_id`, and `last_error`.

## Public customer website (Cloudflare Pages)

A separate customer-facing website is included in `web/`. It is designed to deploy as a Cloudflare Pages project with `web/` as the root directory, no build command, and `.` as the build output directory. Its Pages Functions render public home/store/product pages for crawlers and provide the dynamic sitemap, robots and public configuration routes. Checkout reuses the Supabase `create-flutterwave-payment` function and requires a configured Turnstile site/secret pair plus the exact public HTTPS origin.

Follow `LAUNCH_GUIDE.md` for staging and deployment steps. The legal/support routes are placeholders until Paxi supplies approved content, and the site is not considered live until the Supabase migration and Edge Functions, Pages domain/environment, Turnstile, pilot store and payment tests are complete. `tool/website_smoke_test.mjs` can be run with Node to exercise the mocked server-rendered website routes.

## Run locally

1. Install Flutter stable and confirm `flutter doctor` is clean.
2. Copy `.env.json.example` to `.env.json`.
3. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` with the public Supabase project values.
4. Configure Supabase Auth email OTP/templates and the approved SMTP sender in the Supabase dashboard.
5. Run:

```bash
flutter pub get
flutter run --dart-define-from-file=.env.json
```

Build a release with:

```bash
flutter build apk --release --dart-define-from-file=.env.json
```

The Dart define file is ignored by Git. The Supabase anon/publishable key is public and is not a service-role credential. Never put a Supabase service-role key or a Flutterwave secret in the Flutter application.

## Auth flow

1. User submits full name, phone number, email/Gmail, and username.
2. The app calls Supabase Auth `signInWithOtp` with `shouldCreateUser: true` and stores the profile fields as user metadata.
3. Supabase sends a short-lived email code through its configured SMTP provider.
4. User enters the code in the app.
5. The app calls `verifyOTP` and routes the authenticated user to the protected home screen.
6. Merchant KYC and approval remain server-controlled follow-up steps; authentication does not grant selling permissions.

## Merchant verification

After email verification, the user creates a merchant profile and submits manual KYC. The app stores the KYC case in Supabase under the owner’s protected access policy. A merchant remains unable to sell until an authorized Paxi reviewer changes the merchant status to `approved`. NIN and identity evidence require additional private Storage policies before production use.

## Admin dashboard foundation

The `/admin` route is intended for authorized Paxi staff. It reads the protected `admin_metrics` RPC and shows aggregate user and merchant counts. Staff role assignment, record search, KYC evidence review, reviewer messaging, and admin MFA remain backend/admin-console work.

## Customer checkout

Public stores are available at `/store/:slug`. Customers can add products from one merchant to a cart, choose delivery or pickup, enter their full name, phone number, email, address and fulfilment notes, and invoke the protected `create-flutterwave-payment` Supabase Edge Function. The function validates the approved merchant and current product prices, creates the order, creates a payment intent, and returns only a Flutterwave hosted checkout URL. The Flutter app never receives or stores the Flutterwave secret key.

The `flutterwave-webhook` Edge Function requires the webhook hash to be configured, verifies it, independently verifies the transaction amount/reference/currency, and only then updates the payment intent and order status. Refund requests remain `processing` until a final provider status is confirmed. Deploy `reconcile-flutterwave-refunds` as a scheduled job (for example every 10–15 minutes) using the same `x-reconciliation-token` as the payment reconciliation job. Configure `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH`, `FLUTTERWAVE_REDIRECT_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` only in the Supabase Edge Function environment.

## Security notes

- Supabase Row Level Security and server-side policies must be enabled before production data is added.
- Email codes are never stored or logged by the Flutter app.
- Account identity data should be persisted in a protected server profile table through a server-side function or approved RLS policy, not trusted solely from client metadata.
- Manual KYC, NIN, identity evidence, Flutterwave webhooks, fee calculation, and admin authorization belong in the protected Supabase/backend layer.
