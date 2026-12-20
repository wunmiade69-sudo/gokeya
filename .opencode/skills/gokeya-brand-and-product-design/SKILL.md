---
name: gokeya-brand-and-product-design
description: Maintain GOKEYA's approved purple-and-gold brand, accessible marketplace UI, product wording and cross-platform design consistency without redesigning existing web or Flutter experiences.
---

# GOKEYA brand and product design

## Read before designing

Read [project instructions](../../../AGENTS.md), [approved design system](../../../docs/DESIGN_SYSTEM.md), the relevant existing component and `lib/core/theme/app_theme.dart` for Flutter or existing CSS tokens for web. The current implementation and approved design—not a generic template—set visual conventions.

Load `web-design-guidelines` for a requested web accessibility/UX audit, `web-perf` for performance work, and the specific Flutter responsive/layout/widget-test skill only when applicable. `frontend-design` can help explicitly requested new visual work, but never authorizes rebranding or redesigning an existing surface. Load the security skill for personal/financial data, authentication or third-party tracking changes.

## Identity and visual rules

- Product: **GOKEYA**, a marketplace under **GOKE**. Preserve the approved parent tagline, existing original artwork and technical identifiers. Never claim trademark clearance or replace brand assets without permission.
- Approved palette: royal purple `#32105F`, deep purple `#1D0A36`, gold `#D6AD55`, soft gold `#F0D99C`, white `#FFFFFF`, ink `#17131D`, lavender `#F4EFFB`.
- Reuse existing CSS token names and Flutter `AppTheme` aliases; do not scatter new hex constants or remove compatibility aliases. Gold is an accent, not low-contrast text on white.
- Headings use the existing Plus Jakarta Sans/fallback stack and body uses Inter/fallbacks. Flutter font assets are not bundled; do not claim a font is embedded. Use tabular numerals for money and measured metrics.
- Preserve shared semantics with platform-appropriate implementations: existing web SPAs and Material 3 Flutter navigation. Do not add a new design framework, font package, state manager or UI component library without prior reporting/approval.

## Honest marketplace experiences

- Product images are real merchant images; category covers stay labelled as categories. Do not substitute stock/category photography for actual products.
- Do not fabricate reviews, ratings, availability, savings, discount claims, merchant verification, delivery dates, AI results or analytics. Hide unsupported metrics or label missing/stale information honestly.
- Keep commission as merchant accounting, not a customer promotion/surcharge. Separate delivery and authorized discounts in totals without changing financial calculations.
- Preserve single-store bag behavior and explicit store-switch confirmation. Do not imply combined delivery or authorize checkout merely by clicking an AI recommendation.
- Use plain, action-oriented labels such as Courier dashboard, Merchant dashboard, Deliveries and Menu. Do not expose database/migration/configuration jargon in shopper errors.

## Accessibility and verification

- Keep keyboard access, visible focus, meaningful labels, semantic headings, usable contrast, screen-reader states, touch targets of at least 44×44 CSS pixels where applicable, responsive layouts and text scaling.
- Preserve `aria-expanded`/`aria-current`, focus and Escape/backdrop handling. Test loading, empty, error, disabled, offline and cancellation states rather than screenshots alone.
- Honor reduced-motion settings. Reuse approved restrained transitions; no continuous decorative animation or unnecessary visual churn.
- For an actual UI change, execute local isolated browser/widget checks when available and inspect before/after rendering. Do not contact live Auth/payment/notification services during a mock preview. Report missing Flutter/browser tooling and never invent screenshots or device results.
- Document only task-relevant design exceptions and evidence. Source checks do not establish visual/accessibility/runtime acceptance.
