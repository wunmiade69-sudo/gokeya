# 08 — Cloudflare configuration

- Pages preview: `997ee135.paxi-commerce-live-test.pages.dev` (existing; not re-deployed by this work).
- Functions routing: `/`, `/store/:slug`, `/product/:id`, `/sitemap.xml`, `/robots.txt`, `/api/config`, catch-all 404.
- `_headers`: HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy and strict CSP; no security weakening for the rebrand.
- SEO/OG/manifest now use GOKEYA assets and metadata; generated Wrangler bundle re-built and verified (33 GOKEYA strings, 0 old brand).
- No domain, DNS or production environment change was made.
