# PAXI Commerce — Unified Purple Design System

This is the single source of truth for the visual identity shared by the customer
website, merchant dashboard and Flutter application. Product imagery must come
from real approved catalogue records.

## Brand palette (violet identity)

| Token | Hex | Use |
|---|---|---|
| Primary purple | `#6D28D9` | Primary actions, focus, active states |
| Deep purple | `#4C1D95` | Hover/pressed, secondary headings |
| Secondary purple | `#8B5CF6` | Highlights, gradients, accents |
| Soft lavender | `#EDE9FE` | Soft surfaces, selected states |
| Light background | `#FAF8FF` | Page background |
| Dark background | `#171124` | Ink, primary button, dark text |
| Dark surface | `#211A30` | Dark cards/sections |
| Amber | `#F59E0B` | Sale/spark accents (sparingly) |
| Coral | `#F43F5E` | Errors only |

Use purple for action and status; keep body surfaces light. Avoid multiple
competing gradients, glassmorphism, glowing borders and decorative noise.

## Typography

- **Display/headings:** Sora (700–800), tight letter spacing on large headings.
- **Body/UI:** Inter (400–700), 1.6–1.8 line height.
- **Eyebrow:** 10–11px uppercase, 1.9–2px tracking, violet.
- Never use unimported fonts. The Flutter app uses Sora/Inter family names with
  system fallback until font files are bundled.

## Spacing and shape

- 4px base rhythm; common gaps 8, 12, 16, 24, 32, 48, 64.
- Radii: 10–14px controls, 16–20px cards, 24px dialogs/sheets.
- Shadows: subtle, violet-tinted (`rgba(23,17,36,...)`), not glowing.

## Components

- Primary button: deep ink/purple, white text, 12–14px radius, 54px mobile height.
- Secondary button: white with violet border and violet text.
- Inputs: white surface, 1px line, violet focus ring, visible labels.
- Product card: square image crop, store label, title, effective price (sale
  strikethrough), add-to-bag action.
- Bottom navigation: fixed mobile, safe-area padding, animated selection.
- Dialogs/sheets: smooth slide/fade, clear close control, named for a11y.

## Motion

- Website: GSAP + ScrollTrigger + Lenis from CDN, with a reduced-motion bail-out
  and an IntersectionObserver fallback. Motion never blocks checkout.
- Flutter: AnimationController, AnimatedSwitcher, Hero and implicit animations.
- Respect `prefers-reduced-motion` / `MediaQuery.disableAnimations`.
- Durations: fast 140ms, base 240ms, slow 420ms; ease `cubic-bezier(.22,1,.36,1)`.

## Accessibility

- WCAG AA text contrast; focus indicators at least 3:1.
- Semantic buttons, labels, named dialogs, keyboard-operable controls.
- No important state conveyed by colour alone.
