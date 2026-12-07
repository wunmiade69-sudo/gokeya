# GOKE / GOKEYA Brand Asset Inventory

This document records every source file and export created for the original
GOKE parent brand and GOKEYA marketplace identity.

## Ownership, originality and licence

All artwork listed below is **original work created specifically for this
project**. Every mark was authored from geometric SVG primitives (paths,
circles, rectangles, gradient stops) and system-rendered text. No third-party
logo, icon set, stock illustration, typeface-as-artwork or copyrighted image
was copied, traced or embedded.

The artwork is released to this project for unrestricted internal use and
modification (equivalent in spirit to a CC0 / public-domain dedication by the
author). No trademark or legal registration is claimed or implied by this
document, and no dictionary meaning is asserted for the names GOKE or GOKEYA.

## Brand concept

- **GOKE** — a geometric crown ascending a rising hill; the hill is shaped as
  a subtle `G` monogram. Meaning: ambition, growth, leadership, progress.
- **GOKEYA** — an ascending path resolving into a four-point "crown spark",
  related to GOKE but distinct. A marketplace symbol that deliberately avoids
  the shopping-cart cliche.
- **GOKEYA relationship** — "GOKEYA — A marketplace by GOKE".
- **GOKE parent tagline** — "Technology That Moves You Forward."

Approved palette: Royal Purple `#32105F`, Deep Purple `#1D0A36`, Gold
`#D6AD55`, Soft Gold `#F0D99C`, White `#FFFFFF`, Ink `#17131D`, Lavender
`#F4EFFB`.

## Generator

| File | Description |
|---|---|
| `tool/generate_gokeya_assets.py` | Pure-local Python generator. Holds all 16 SVG documents as string constants and rasterizes the PNGs with locally installed headless Chromium (`/usr/bin/chromium`). No network access, no image library dependencies. |

## SVG source files — `web/assets/brand/`

| File | Description |
|---|---|
| `goke-horizontal.svg` | GOKE wordmark with the crown-on-mountain `G` symbol, horizontal, with the parent tagline. |
| `goke-stacked.svg` | Same parent identity in a centred stacked arrangement. |
| `goke-symbol.svg` | Standalone GOKE crown / mountain / `G` symbol, square viewBox. |
| `gokeya-horizontal.svg` | Primary GOKEYA wordmark with the related marketplace symbol and a small `MARKETPLACE BY GOKE` line. |
| `gokeya-compact.svg` | Compact mobile variant: symbol + shorter wordmark, tagline omitted for legibility. |
| `gokeya-symbol.svg` | Standalone GOKEYA marketplace symbol (ascending path + crown spark), square viewBox. |
| `gokeya-lockup.svg` | Combined GOKEYA + GOKE lockup with "Marketplace by GOKE" and the parent tagline. |
| `gokeya-white.svg` | White monochrome GOKEYA mark for dark backgrounds. |
| `gokeya-black.svg` | Ink monochrome GOKEYA mark for light backgrounds. |
| `gokeya-gold-on-purple.svg` | Gold GOKEYA wordmark on a Royal Purple panel with a soft gold halo. |
| `gokeya-purple-on-white.svg` | Royal Purple GOKEYA wordmark on a white panel. |
| `social-gokeya.svg` | Square social profile icon on Lavender with the halo treatment. |
| `android-launcher-gokeya.svg` | Square Android launcher artwork: purple gradient tile + marketplace symbol. |
| `android-adaptive-gokeya.svg` | Adaptive icon artwork with a transparent background and foreground contained within the central 66% safe circle (r = 35.64 around 54,54). |
| `splash-gokeya.svg` | Portrait splash artwork: centred lockup on Deep Purple with a subtle gold glow. |
| `manifest-icon-gokeya.svg` | Square PWA icon artwork with gradient tile, halo and gold inner border. |

## PNG exports — `web/assets/brand/png/`

| File | Size | Source SVG |
|---|---|---|
| `gokeya-48.png` | 48 × 48 | `gokeya-symbol.svg` |
| `gokeya-72.png` | 72 × 72 | `gokeya-symbol.svg` |
| `gokeya-96.png` | 96 × 96 | `gokeya-symbol.svg` |
| `gokeya-144.png` | 144 × 144 | `gokeya-symbol.svg` |
| `gokeya-192.png` | 192 × 192 | `gokeya-symbol.svg` |
| `gokeya-512.png` | 512 × 512 | `gokeya-symbol.svg` |
| `android-launcher-gokeya-192.png` | 192 × 192 | `android-launcher-gokeya.svg` |
| `android-adaptive-gokeya-192.png` | 192 × 192 | `android-adaptive-gokeya.svg` (rendered on Royal Purple) |
| `og-image-gokeya.png` | 1200 × 630 | `gokeya-white.svg` on a Deep Purple gradient field |
| `apple-touch-icon-gokeya.png` | 180 × 180 | `gokeya-symbol.svg` |
| `splash-gokeya-1080x1920.png` | 1080 × 1920 | `splash-gokeya.svg` |
| `social-gokeya-400.png` | 400 × 400 | `social-gokeya.svg` |

## PNG exports — `lib/assets/brand/`

| File | Size | Source SVG |
|---|---|---|
| `gokeya-launcher.png` | 512 × 512 | `android-launcher-gokeya.svg` |
| `gokeya-splash.png` | 800 × 1600 | `splash-gokeya.svg` (scaled from the 1080 × 1920 artwork) |
| `gokeya-wordmark.png` | 520 × 128 | `gokeya-horizontal.svg` |

## Web app manifest — `web/manifest.webmanifest`

New PWA manifest with name "GOKEYA — Marketplace by GOKE", short name
"GOKEYA", the approved description, Royal Purple theme, white background and
icons pointing to `gokeya-192.png`, `gokeya-512.png` and
`android-adaptive-gokeya-192.png` (maskable).

## Notes

- This inventory is a new document. The existing `VISUAL_ASSET_INVENTORY.md`
  was not modified.
- No existing brand SVG, favicon, PNG, application code or stylesheet was
  modified. All new filenames are unique to the GOKE / GOKEYA asset family.
- `goke-*` and `gokeya-*` SVGs contain no nested `<svg>` elements and are safe
  to reference from `<img>` tags and CSS backgrounds.
