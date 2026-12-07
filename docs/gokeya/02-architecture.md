# 02 — Architecture summary

- Customer website: vanilla ES modules, SPA router `web/app.js`, static shell `web/index.html`, global `web/styles.css`, 12 component JS/CSS pairs.
- SSR: Cloudflare Pages Functions in `web/functions/` (home, store, product, sitemap, robots, config, 404).
- Merchant workspace: standalone SPA on `:8789` with its own Pages config endpoint.
- Flutter: GoRouter + Riverpod + supabase_flutter; 61 Dart files; 3 unit test files; no native runner.
- Backend: Supabase Auth/Postgres/RLS/Storage/Edge Functions; one shared identity for all portals.
- Payments: Flutterwave hosted checkout, webhook, reconciliation and refund functions.
- Environment: local dev servers `:8788`/`:8789`; staging Supabase; Cloudflare Pages preview `paxi-commerce-live-test`.
