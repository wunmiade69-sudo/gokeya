# GOKEYA design system

## Brand

- Product: **GOKEYA** — *A marketplace by GOKE*. Parent: **GOKE** — *Technology That Moves You Forward.*
- Logo direction (implemented): a geometric crown ascending a hill forming a subtle **G** (GOKE), and a related ascending path/crown-spark symbol for GOKEYA. Original artwork only; no third-party logos; no trademark claim.

## Colour palette (approved, verified in code)

| Token | Hex | Use |
|---|---|---|
| Royal Purple | `#32105F` | Primary brand colour, headings, primary buttons |
| Deep Purple | `#1D0A36` | Dark surfaces, gradients, headers |
| Gold | `#D6AD55` | Premium accent: borders, icons, small marks, dark-surface highlights |
| Soft Gold | `#F0D99C` | Subtle highlights on dark surfaces |
| White | `#FFFFFF` | Surfaces, text on purple |
| Ink | `#17131D` | Primary body text |
| Lavender | `#F4EFFB` | Soft backgrounds, cards, selected states |

Rules: gold is **never** used for low-contrast text on white; use royal purple for text on light surfaces.
Website and merchant tokens keep their existing variable names with these values; Flutter uses
`AppTheme` tokens (`primary`, `primaryDeep`, `primaryLight`, `softLavender`, `ink`).

## Typography

- Headings: **Plus Jakarta Sans** (fallback Manrope, then system-ui).
- Body: **Inter** (then system-ui).
- Prices, balances, analytics: `font-variant-numeric: tabular-nums` on web; `FontFeature.tabularFigures()` in Flutter.
- Minimum readable sizes: body ≥ 13 px on mobile; eyebrow/label ≥ 11 px. No font asset files are bundled in the Flutter app, so platform fallback applies — a known limitation.

## Component vocabulary (shared semantics, platform-specific implementation)

### Plain wording and money display

- Use **Courier dashboard**, **Deliveries**, **Merchant dashboard**, **Menu** and
  specific page names. Avoid abstract technical labels in visible copy, page
  titles, accessibility labels and errors.
- Explain what people can do and what happens next. Do not expose server
  configuration names or require customers to understand database migrations.
- Keep technical API, package, session, storage and CSS identifiers unchanged;
  changing copy must not create a second sign-in system or break existing links.
- Commission is a merchant accounting deduction, not a customer promotion or
  surcharge. Customer totals show actual products, independently authorized
  discounts, delivery and the amount charged; merchant Finance shows deductions.

### Components

Buttons, inputs/forms, cards, product cards, merchant cards, navigation (sidebar/rail/bottom nav/drawer), menus, modals/dialogs, tables, charts, tabs, search fields, status indicators, notifications, loading skeletons, empty states, error states, confirmation dialogs.

## Motion

- Web durations 140/240/420 ms with `cubic-bezier(.22,1,.36,1)`; Flutter 140/240/420 ms with `Curves.easeOutCubic`.
- Motion only on entrance/reveal and hover; no continuous background animation; full `prefers-reduced-motion` support on web and equivalent Flutter accessibility settings.

## Imagery

- Licensed category photography lives in `web/assets/photos/` (55 WebP files, Unsplash licence, evidence recorded in `VISUAL_ASSET_INVENTORY.md`).
- Product images come from merchants (`product-images` bucket) and must never be substituted with category photography.
- Category covers are labelled as category covers, not products.

## Accessibility requirements

- Touch targets ≥ 44×44 px; visible focus rings (3 px) on web; semantic labels for icon-only controls.
- Navigation elements expose `aria-expanded`, `aria-current`, and Escape/backdrop behaviour where a drawer is used.
- Flutter navigation uses Material 3 semantics with labels and selected/unselected icon pairs.

## Design direction — implemented in Phase 2

- Marketplace-grade product discovery: search-first discovery surface, category chips, price/on-sale/rating filter facets, verified-store data, review ratings on cards. **Implemented (2026-11-28)** — `web/product-discovery.js`, `web/product-discovery.css`, `web/product-rating.js`. Gold is used as an accent only; a facet with nothing behind it is not rendered, and a card shows no rating at all until an approved review really exists.
- Consistent 8-pt spacing scale rounded radii (10/12/16/24 px), layered neutral surfaces instead of heavy gradients, restrained gold accents.
- No empty decorative cards, no fabricated reviews, no fake discount claims.
