# GOKEYA — approved brand specification

## Brand architecture

- **Parent technology brand:** GOKE.
- **Marketplace product:** GOKEYA.
- **Relationship line:** "GOKEYA — A marketplace by GOKE". Use "Marketplace by GOKE" where the relationship is useful; do not write "GOKEYA Market" unnecessarily.
- **Parent tagline:** "Technology That Moves You Forward."
- **Marketplace personality:** premium, elegant, trustworthy, modern, African-rooted but internationally appealing, accessible, professional, technology-driven.

## Naming rules

- GOKEYA is the principal customer-facing product name.
- Treat GOKEYA and GOKE as invented brand names. Do **not** invent a dictionary meaning, etymology or cultural claim.
- Do **not** claim legal registration, trademark clearance or ownership of marks. Clearance is a separate owner-approved task (see `GOKEYA_LEGAL_CLEARANCE_CHECKLIST.md`).
- PAXI must not appear as a visible customer-facing brand after rebranding, except where required for historical records or technical compatibility (order reference prefix, technical identifiers, legacy records).

## Approved palette

| Token | Hex | Use |
|---|---|---|
| Royal Purple | `#32105F` | Primary brand colour, headings, primary buttons |
| Deep Purple | `#1D0A36` | Dark surfaces, gradients, footer |
| Gold | `#D6AD55` | Premium accent, borders, small marks, icons — never low-contrast text on white |
| Soft Gold | `#F0D99C` | Subtle highlights on dark surfaces |
| White | `#FFFFFF` | Surfaces, text on purple |
| Ink | `#17131D` | Primary body text |
| Lavender | `#F4EFFB` | Soft backgrounds, cards, selected states |

## Typography

- Headings: Plus Jakarta Sans, Manrope fallback.
- Body: Inter.
- Prices, balances, analytics: tabular numerals.
- Website and Flutter share the identity while respecting platform interaction patterns.

## Asset set

Original editable SVG sources live in `web/assets/brand/`:
`goke-horizontal.svg`, `goke-stacked.svg`, `goke-symbol.svg`, `gokeya-horizontal.svg`, `gokeya-compact.svg`, `gokeya-symbol.svg`, `gokeya-lockup.svg`, `gokeya-white.svg`, `gokeya-black.svg`, `gokeya-gold-on-purple.svg`, `gokeya-purple-on-white.svg`, `social-gokeya.svg`, `android-launcher-gokeya.svg`, `android-adaptive-gokeya.svg`, `splash-gokeya.svg`, `manifest-icon-gokeya.svg`.

PNG exports live in `web/assets/brand/png/` and `lib/assets/brand/`. See `GOKEYA_ASSET_INVENTORY.md`.

## GOKE symbol concept

A geometric crown ascending a hill/mountain with a subtle G monogram: ambition, leadership, growth, achievement, innovation, reliability and progress. The GOKEYA symbol is related but distinct — an ascending path/crown spark suitable for ecommerce and app icons. No generic shopping-cart clip art as the main logo. No third-party or copyrighted artwork.

## Technical identifiers deliberately preserved

`paxi_commerce` (package name), `com.paxi.commerce` (deep-link scheme), Supabase table/column/RPC names, Edge Function names, storage bucket names, session keys (`paxi-auth-session`, `paxi-merchant-session`), cart/checkout/consent keys, `PAXI-` order reference prefix, API routes, `paxisupport@gmail.com` (authorized contact retained until a replacement is supplied and approved).
