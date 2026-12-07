# 05 — Brand reference cleanup report

## Visible brand
GOKEYA — A marketplace by GOKE. Parent tagline: Technology That Moves You Forward.
Verified by `tool/test_gokeya_brand_check.mjs` across 11 routes: no visible PAXI outside technical order references.

## Deliberately preserved (not visible brand)
`paxi_commerce` package name, `com.paxi.commerce` deep link, `paxi-*` storage keys, Supabase identifiers, Edge Function names, `PAXI-` order reference prefix, `paxisupport@gmail.com`, class prefixes, RPC names, URL routes.

## Legacy assets still present but unreferenced
Old `paxi-*.svg` files remain in `web/assets/brand/`, `web/assets/` and `merchant-dashboard/assets/` for historical compatibility. No code references them. Favicons were replaced with GOKEYA artwork.

## Staging fixture data
Test products/orders/users intentionally retain `PAXI TEST ...` labels and `PAXI-TEST-*` references; these are test records, not customer-facing brand copy.
