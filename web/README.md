# Paxi Commerce customer website (Cloudflare Pages)

This is a separate public customer website. It reuses the existing Supabase schema and Edge Function checkout without replacing the Flutter merchant application.

## Cloudflare Pages configuration

- **Root directory:** `web`
- **Build command:** leave blank (static HTML/CSS/JS; Pages Functions are in `web/functions`)
- **Build output directory:** `.`

## Current preview

- Project: `paxi-commerce-live-test`
- Preview: <https://997ee135.paxi-commerce-live-test.pages.dev>
- The preview deployment is separate from production and has no custom domain or DNS changes.
- Supabase URL and public anon key are set for the preview environment. The catalogue remains empty until a test merchant is approved and publishes products.

## Local live testing

Run from the `web/` directory:

```bash
npm run dev
```

The local Node server listens on `0.0.0.0:8788`, serves the customer SPA and static assets, and reads `.dev.vars` for the public Supabase URL and anon key. `.dev.vars` is gitignored. On the same phone, open <http://localhost:8788>. Local checkout remains blocked until Turnstile and Flutterwave test configuration is supplied.

Set these as Cloudflare Pages environment variables (these are public client values):

- `SUPABASE_URL` — the project HTTPS URL
- `SUPABASE_ANON_KEY` — the Supabase publishable/anon key
- `TURNSTILE_SITE_KEY` — Cloudflare Turnstile public site key for checkout bot protection

Never put `SUPABASE_SERVICE_ROLE_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH`, or `RECONCILIATION_JOB_TOKEN` in the website environment or browser code.

The `/api/config` Pages Function returns only the public Supabase URL, anon key, Turnstile site key and optional public advertising IDs. The homepage, store and product routes are server-rendered by Pages Functions so crawlers receive store/product titles, descriptions, canonical URLs, structured data and visible catalogue content. The dynamic `sitemap.xml` function uses the public sitemap RPC.

## Routes

- `/` — server-rendered marketplace homepage and product discovery
- `/store/:slug` — public merchant store
- `/product/:id` — product detail and SEO page
- `/checkout` — cart and hosted Flutterwave checkout
- `/payment-result` — safe return page; it does not treat redirect parameters as payment proof
- `/order-track` — order lookup by exact reference and checkout phone

Policy pages currently explain that final policy content needs Paxi approval. Replace them with approved legal terms, privacy notice, shipping/returns rules and support contact before advertising.

## Important

The preview is live for web review. Checkout is intentionally blocked until Turnstile and Flutterwave test configuration is complete. Production remains unavailable until owner-approved policies, production configuration, and operational workflows are ready.

Optional Cloudflare Pages environment variables for ads measurement:

- `META_PIXEL_ID`
- `GA_MEASUREMENT_ID`
- `GOOGLE_ADS_ID`
- `GOOGLE_ADS_CONVERSION_LABEL`

Supabase Edge Function secrets required for browser checkout protection:

- `PUBLIC_WEB_ORIGIN` — the exact HTTPS public website origin, e.g. `https://shop.example.com`
- `TURNSTILE_SECRET_KEY` — the matching Cloudflare Turnstile secret key

Browser checkout is intentionally blocked until the Turnstile site key, secret key and exact HTTPS public origin are configured. The Edge Function verifies both the submitted Turnstile token (including the expected action and hostname) and the request origin. Native Flutter checkout remains a separate non-browser client flow; do not expose the service-role or provider secrets in the app.

The site does not load marketing/analytics scripts until a visitor accepts the optional consent banner. It tracks page views, product views, add-to-cart and checkout initiation after consent. A purchase conversion is sent only after the order lookup RPC confirms a paid/fulfilled order; the Flutterwave return URL alone is never treated as proof of payment. Do not configure tracking IDs until the privacy notice is final and consent wording is approved.
