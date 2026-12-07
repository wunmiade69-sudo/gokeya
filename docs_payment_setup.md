# Storefront and Flutterwave setup

Apply migrations `0001` through `0013` to the Supabase project. Set a non-empty `store_slug` and `approved` verification status for a pilot merchant before testing a public store.

Deploy the payment Edge Functions:

```bash
supabase functions deploy create-flutterwave-payment
supabase functions deploy flutterwave-webhook
supabase functions deploy reconcile-flutterwave-payments
supabase functions deploy refund-flutterwave
supabase functions deploy reconcile-flutterwave-refunds
```

Set these secrets in the Supabase Edge Function environment. Do not put them in `.env`, Flutter source, Cloudflare client code, or the public storefront. `PUBLIC_WEB_ORIGIN` and `TURNSTILE_SECRET_KEY` are required for browser checkout:

```text
FLUTTERWAVE_SECRET_KEY=FLWSECK_TEST-...
FLUTTERWAVE_WEBHOOK_HASH=your-webhook-hash
FLUTTERWAVE_REDIRECT_URL=https://your-domain.example/payment-result
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
SUPABASE_ANON_KEY=...
RECONCILIATION_JOB_TOKEN=use-a-long-random-secret
PUBLIC_WEB_ORIGIN=https://shop.example.com
TURNSTILE_SECRET_KEY=your-cloudflare-turnstile-secret
```

Configure the Flutterwave webhook URL to the deployed `flutterwave-webhook` function URL. Use sandbox keys for development and replace them with production values only after merchant settlement, refund behavior, webhook verification, and compliance review are complete.

The Flutter app calls `create-flutterwave-payment`; it never calls Flutterwave directly. Browser requests from the public website are restricted to `PUBLIC_WEB_ORIGIN` and must provide a valid Cloudflare Turnstile token verified against `TURNSTILE_SECRET_KEY`. Native Flutter clients do not send a browser Origin header and use their native app flow. The Edge Function recalculates product totals from Supabase data, creates the order, creates the payment intent, and returns the hosted payment URL. Webhook confirmation—not the browser redirect—is the source of truth for marking an order paid.

The webhook re-verifies the Flutterwave transaction and compares its transaction reference, currency, and amount before updating the order. `reconcile-flutterwave-payments` is a backup job for `created` and `pending` payment intents. Invoke it from a trusted scheduler with the `x-reconciliation-token` header; do not expose that token to Flutter or Cloudflare client code. Run it at least hourly and alert on non-zero `mismatched` or `errors` results. Run `reconcile-flutterwave-refunds` every 10–15 minutes; a Flutterwave v3 refund response with status `completed` means initiated/pending disbursement, not final customer receipt, so the refund stays in `processing` until the provider reports a final successful state. Alert on refund reconciliation errors and keep processing refunds visible to staff.

The refund authorization RPC requires an admin AAL2/MFA session, but the uploaded app does not contain a staff refund interface. Do not expose `refund-flutterwave` from the public storefront; add a protected staff interface or invoke it through a controlled internal admin workflow. `refund-flutterwave` first creates an admin-authorized refund record, re-verifies the captured transaction, then calls Flutterwave’s transaction refund endpoint. It supports partial refunds, prevents refunds above the captured amount, stores the provider response, and marks the order `refunded` only after a full refund succeeds. Refund status is reconciled by the scheduled `reconcile-flutterwave-refunds` function. Do not configure a callback URL until a verified callback receiver has been implemented.
