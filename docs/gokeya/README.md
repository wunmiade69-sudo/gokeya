# GOKEYA — project documentation index

All documentation is in this directory. Source assets are in `web/assets/brand/`; evidence screenshots are in `evidence/`.

## Release safety

- No production changes were made. Work is complete only on staging and local source.
- The repository is **not a Git repository**; no development branch or commits could be created. This is an outstanding owner decision (see `13-outstanding-issues.md`).
- Current disposition: **NO-GO** for production, live payments and ads (see `23-final-acceptance-report.md`).

## Documents

Latest provider-testing continuation:
`35-flutterwave-sandbox-verification-20261206.md` — real TEST captures,
verification, refund-initiation failures/boundaries, confirmed hold void, local
reconciliation repairs, source/deployed drift and key-removal confirmation.

1. `01-initial-audit.md` — pre-change repository audit
2. `02-architecture.md` — architecture summary
3. `03-implementation-report.md` — implementation summary
4. `04-files-and-components-changed.md` — change inventory
5. `05-brand-reference-cleanup.md` — brand inventory and cleanup
6. `06-backend-compatibility.md` — Supabase compatibility
7. `07-database-migrations.md` — additive migrations 0040/0041
8. `08-cloudflare-configuration.md` — Pages/Functions/headers
9. `09-authentication-oauth.md` — auth and OAuth state
10. `10-payment-integration.md` — original Flutterwave integration notes
11. `11-security-findings.md` — security findings and severity
12. `12-known-limitations.md` — limitations
13. `13-outstanding-issues.md` — owner actions
14. `14-rollback-instructions.md` — rollback paths
15. `15-deployment-instructions.md` — staged deployment guidance
16. `evidence/TEST_EVIDENCE.md` — real test evidence table
17. `23-final-acceptance-report.md` — executive summary and classifications
18. `24-phase1-security-remediation.md` — **Phase 1** architecture/security/authentication report (complete on staging)
19. `25-phase2-product-discovery.md` — **Phase 2** product discovery, facets and ratings report (complete on staging)
20. `26-phase3-phase4-human-audit.md` — **Phases 3–4 and the human-centred audit**: the seventeen-point, severity-rated report for the customer website, the merchant portal, the staff control centre and the Android app (complete on staging; Android implemented but untested). §8 records **Phase 5** — one address per screen, the public-read repair and account closure.
21. `REMEDIATION_FINDINGS.md` — pre-change audit findings and the implementation plan that followed
22. `27-payment-system.md` — provider-independent payment, money, settlement, security, staging-test evidence and launch gates
23. `28-human-staging-audit.md` — 4 December shopper/payment and merchant/staff usability audit, browser-only transaction simulation, measured route coverage, REST security checks and remaining verification gaps

### Phase 3–4 artefacts

- `supabase/migrations/0044_public_coupon_discovery.sql` + `supabase/rollbacks/0044_public_coupon_discovery.rollback.sql`
- `supabase/migrations/0045_customer_email_change.sql` + `supabase/rollbacks/0045_customer_email_change.rollback.sql`
- `supabase/tests/seed_voucher_fixtures.sql` — idempotent staging fixtures for the voucher suite
- `lib/core/services/haptics_service.dart` — Android haptic feedback with an account-screen opt-out
- `lib/features/storefront/presentation/cart_action.dart`, `lib/features/customer/presentation/saved_addresses.dart`

### Phase 5 artefacts

- `supabase/migrations/0046_public_read_visibility.sql` + `supabase/rollbacks/0046_public_read_visibility.rollback.sql`
- `supabase/migrations/0047_customer_wishlist_read.sql` + `supabase/rollbacks/0047_customer_wishlist_read.rollback.sql`
- `supabase/migrations/0048_customer_account_closure.sql` + `supabase/rollbacks/0048_customer_account_closure.rollback.sql`
- `supabase/tests/0046_public_read_visibility_test.sql`, `0047_customer_wishlist_read_test.sql`,
  `0048_customer_account_closure_test.sql`
- `web/categories-page.js` — the one "Shop by category" screen, with live server counts
- `web/wishlist-page.js` — the customer's saved items on their own address
- `tool/test_site_navigation.mjs` — the information-architecture and back-navigation suite (41/41)
- `tool/test_portal_back_navigation.mjs` — merchant and staff back-navigation suite (47/47)
- `lib/core/services/network_resilience.dart`, `lib/core/widgets/network_image.dart` — Android
  retry/backoff, friendly errors and the single remote-image widget

### Evidence

- `evidence/responsive/` — 20 PNGs + `responsive-sweep.json` (40 measurements across 10 viewports)
- `evidence/roles/` — `role-separation.json` + 29 PNGs (23 role checks)
- `evidence/settings/` — `customer-settings.json` + 9 PNGs (20 settings checks)
- `evidence/journeys/` — 21 journey screenshots
