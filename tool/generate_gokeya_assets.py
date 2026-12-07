#!/usr/bin/env python3
"""Generate the ORIGINAL GOKE / GOKEYA brand asset family.

Everything in this file is original vector artwork created for this project.
No third-party logos, icons, typefaces-as-artwork or copyrighted imagery are
used. Only geometric primitives (paths, circles, rectangles) and system text
rendering are used.

Concept
-------
GOKE     : a geometric crown ascending a rising hill, where the hill doubles as
           a subtle "G" monogram. Ambition, growth, leadership, progress.
GOKEYA   : a related but distinct ascending path that resolves into a four-point
           spark (the "crown spark"). Growth, discovery, trusted marketplace.

Taglines
--------
GOKE     : "Technology That Moves You Forward."
GOKEYA   : "GOKEYA — A marketplace by GOKE"

Outputs
-------
16 SVG source files  -> web/assets/brand/
12 PNG exports       -> web/assets/brand/png/
 3 app PNG exports   -> lib/assets/brand/

Rasterization uses locally installed headless Chromium; no network access and
no Python imaging dependencies are required.
"""
from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "web" / "assets" / "brand"
PNG_OUT = BRAND / "png"
LIB_OUT = ROOT / "lib" / "assets" / "brand"
CHROMIUM = "/usr/bin/chromium"

# ---------------------------------------------------------------------------
# Approved palette and type stack
# ---------------------------------------------------------------------------
PURPLE = "#32105F"      # Royal Purple
DEEP = "#1D0A36"        # Deep Purple
GOLD = "#D6AD55"        # Gold
SOFT_GOLD = "#F0D99C"   # Soft Gold
WHITE = "#FFFFFF"
INK = "#17131D"
LAVENDER = "#F4EFFB"

FONT = "Sora,Inter,'DejaVu Sans','Liberation Sans',Arial,sans-serif"

# Shared purple tile gradient (used by both the parent and marketplace marks).
TILE_GRADIENT = (
    '<linearGradient id="tile" x1="0" y1="0" x2="64" y2="64" '
    'gradientUnits="userSpaceOnUse">'
    '<stop stop-color="' + PURPLE + '"/>'
    '<stop offset="1" stop-color="' + DEEP + '"/>'
    '</linearGradient>'
)

# Soft gold radial glow used on dark/splash compositions.
GLOW_GRADIENT = (
    '<radialGradient id="glow">'
    '<stop stop-color="' + GOLD + '" stop-opacity="0.26"/>'
    '<stop offset="1" stop-color="' + GOLD + '" stop-opacity="0"/>'
    '</radialGradient>'
)


# ---------------------------------------------------------------------------
# Original symbol geometry (authored in a 64 x 64 coordinate space)
# ---------------------------------------------------------------------------
# GOKE: the ring is a "G" whose rising arc is the hill; the crown sits on the
# summit and a fine ridge inside the bowl suggests the mountain ascent.
GOKE_G = "M44 22 A17 17 0 1 0 44 46 V36 H34"
GOKE_CROWN = "M22 20 L22 11 L27 15 L32 7 L37 15 L42 11 L42 20 Z"
GOKE_RIDGE = "M21 44 L28 35 L33 40 L40 32"

# GOKEYA: ascending path + crown-spark. Deliberately not a cart/bag cliche.
GOKEYA_PATH = "M11 49 C23 49 23 37 34 37 C44 37 45 27 51 25"
GOKEYA_SPARK = (
    "M51 6 L53.6 13.4 L61 16 L53.6 18.6 L51 26 "
    "L48.4 18.6 L41 16 L48.4 13.4 Z"
)


def goke_inner(ring=GOLD, crown=SOFT_GOLD, ridge=SOFT_GOLD, gem=WHITE):
    """GOKE mark contents without a background tile (safe to inline)."""
    return (
        f'<path d="{GOKE_G}" stroke="{ring}" stroke-width="7" '
        f'stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
        f'<path d="{GOKE_RIDGE}" stroke="{ridge}" stroke-width="3" '
        f'stroke-linecap="round" stroke-linejoin="round" fill="none" '
        f'opacity="0.62"/>'
        f'<path d="{GOKE_CROWN}" fill="{crown}"/>'
        f'<rect x="22" y="20" width="20" height="4.5" rx="2" fill="{ring}"/>'
        f'<circle cx="22" cy="11" r="1.8" fill="{gem}"/>'
        f'<circle cx="32" cy="7" r="1.8" fill="{gem}"/>'
        f'<circle cx="42" cy="11" r="1.8" fill="{gem}"/>'
    )


def gokeya_inner(path=GOLD, spark=SOFT_GOLD, node=WHITE):
    """GOKEYA mark contents without a background tile (safe to inline)."""
    return (
        f'<path d="{GOKEYA_PATH}" stroke="{path}" stroke-width="6.5" '
        f'stroke-linecap="round" fill="none"/>'
        f'<circle cx="11" cy="49" r="3.6" fill="{node}"/>'
        f'<path d="{GOKEYA_SPARK}" fill="{spark}"/>'
    )


def svg_open(w, h, label):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
        f'viewBox="0 0 {w} {h}" fill="none" role="img" aria-label="{label}">'
    )


def text(x, y, size, content, fill, weight=800, tracking=0, anchor=None,
         opacity=None):
    a = f' text-anchor="{anchor}"' if anchor else ""
    o = f' opacity="{opacity}"' if opacity is not None else ""
    return (
        f'<text x="{x}" y="{y}"{a} font-family="{FONT}" font-weight="{weight}" '
        f'font-size="{size}" letter-spacing="{tracking}" fill="{fill}"{o}>'
        f'{content}</text>'
    )


def tile(x, y, size, radius, inner, scale):
    """Purple gradient tile with inner mark scaled from the 64-unit space."""
    s = size / 64.0
    return (
        f'<defs>{TILE_GRADIENT}</defs>'
        f'<rect x="{x}" y="{y}" width="{size}" height="{size}" '
        f'rx="{radius}" fill="url(#tile)"/>'
        f'<g transform="translate({x} {y}) scale({s:.4f})">{inner}</g>'
    )


def outline_tile(x, y, size, radius, inner, scale, stroke):
    """Transparent tile used by monochrome variants."""
    s = scale if scale else size / 64.0
    return (
        f'<rect x="{x}" y="{y}" width="{size}" height="{size}" rx="{radius}" '
        f'fill="none" stroke="{stroke}" stroke-width="1.6" stroke-opacity="0.55"/>'
        f'<g transform="translate({x} {y}) scale({s:.4f})">{inner}</g>'
    )


# ---------------------------------------------------------------------------
# 16 SVG source files -- each is an independent string constant
# ---------------------------------------------------------------------------

GOKE_HORIZONTAL = svg_open(560, 140, "GOKE - Technology That Moves You Forward") + (
    tile(10, 22, 96, 22, goke_inner(), 1.5)
    + text(124, 84, 58, "GOKE", PURPLE, 800, 2)
    + '<rect x="126" y="94" width="62" height="2.5" rx="1.25" fill="' + GOLD + '"/>'
    + text(126, 119, 15, "Technology That Moves You Forward.", DEEP, 600, 0.3)
    + '</svg>'
)

GOKE_STACKED = svg_open(320, 320, "GOKE - stacked brand lockup") + (
    tile(96, 22, 128, 30, goke_inner(), 2)
    + text(160, 216, 68, "GOKE", PURPLE, 800, 4, "middle")
    + '<rect x="140" y="234" width="40" height="3" rx="1.5" fill="' + GOLD + '"/>'
    + text(160, 266, 12, "Technology That Moves You Forward.", DEEP, 600, 0, "middle")
    + '</svg>'
)

GOKE_SYMBOL = svg_open(64, 64, "GOKE brand symbol - crown on mountain G") + (
    tile(0, 0, 64, 14, goke_inner(), 1) + '</svg>'
)

GOKEYA_HORIZONTAL = svg_open(520, 128, "GOKEYA - A marketplace by GOKE") + (
    tile(8, 20, 88, 20, gokeya_inner(), 1.375)
    + text(112, 73, 50, "GOKEYA", PURPLE, 800, 1.6)
    + '<rect x="114" y="84" width="46" height="2.5" rx="1.25" fill="' + GOLD + '"/>'
    + text(114, 106, 12.5, "MARKETPLACE BY GOKE", DEEP, 700, 2.2)
    + '</svg>'
)

GOKEYA_COMPACT = svg_open(300, 96, "GOKEYA compact mobile mark") + (
    tile(6, 12, 72, 16, gokeya_inner(), 1.125)
    + text(92, 57, 39, "GOKEYA", PURPLE, 800, 1.1)
    + '</svg>'
)

GOKEYA_SYMBOL = svg_open(64, 64, "GOKEYA marketplace symbol - ascending path and spark") + (
    tile(0, 0, 64, 14, gokeya_inner(), 1) + '</svg>'
)

GOKEYA_LOCKUP = svg_open(760, 200, "GOKEYA and GOKE combined brand lockup") + (
    tile(8, 18, 100, 22, gokeya_inner(), 1.5625)
    + text(128, 84, 64, "GOKEYA", PURPLE, 800, 1.6)
    + '<rect x="130" y="98" width="60" height="3" rx="1.5" fill="' + GOLD + '"/>'
    + text(130, 126, 16, "Marketplace by GOKE", DEEP, 700, 0.4)
    + '<rect x="440" y="34" width="2" height="120" rx="1" fill="' + GOLD + '" opacity="0.8"/>'
    + '<g transform="translate(474 62) scale(0.85)">' + goke_inner() + '</g>'
    + text(544, 88, 38, "GOKE", PURPLE, 800, 1.2)
    + text(546, 114, 9.5, "Technology That Moves You Forward.", DEEP, 600, 0)
    + '</svg>'
)

GOKEYA_WHITE = svg_open(520, 128, "GOKEYA white mark for dark backgrounds") + (
    outline_tile(8, 20, 88, 20, gokeya_inner(WHITE, WHITE, WHITE), 1.375, WHITE)
    + text(112, 73, 50, "GOKEYA", WHITE, 800, 1.6)
    + '<rect x="114" y="84" width="46" height="2.5" rx="1.25" fill="' + WHITE + '" opacity="0.7"/>'
    + text(114, 106, 12.5, "MARKETPLACE BY GOKE", WHITE, 700, 2.2, opacity=0.85)
    + '</svg>'
)

GOKEYA_BLACK = svg_open(520, 128, "GOKEYA black mark for light backgrounds") + (
    outline_tile(8, 20, 88, 20, gokeya_inner(INK, INK, INK), 1.375, INK)
    + text(112, 73, 50, "GOKEYA", INK, 800, 1.6)
    + '<rect x="114" y="84" width="46" height="2.5" rx="1.25" fill="' + INK + '" opacity="0.7"/>'
    + text(114, 106, 12.5, "MARKETPLACE BY GOKE", INK, 700, 2.2, opacity=0.85)
    + '</svg>'
)

GOKEYA_GOLD_ON_PURPLE = svg_open(560, 140, "GOKEYA gold on royal purple") + (
    '<defs>' + GLOW_GRADIENT + '</defs>'
    '<rect width="560" height="140" rx="16" fill="' + PURPLE + '"/>'
    '<circle cx="90" cy="70" r="110" fill="url(#glow)"/>'
    '<rect x="12" y="18" width="104" height="104" rx="22" fill="none" '
    'stroke="' + GOLD + '" stroke-width="2" stroke-opacity="0.85"/>'
    '<g transform="translate(12 18) scale(1.625)">'
    + gokeya_inner(GOLD, SOFT_GOLD, SOFT_GOLD) + '</g>'
    + text(136, 78, 56, "GOKEYA", SOFT_GOLD, 800, 1.5)
    + '<rect x="138" y="90" width="54" height="2.5" rx="1.25" fill="' + GOLD + '"/>'
    + text(138, 114, 13, "MARKETPLACE BY GOKE", SOFT_GOLD, 700, 3, opacity=0.9)
    + '</svg>'
)

GOKEYA_PURPLE_ON_WHITE = svg_open(560, 140, "GOKEYA royal purple on white") + (
    '<rect width="560" height="140" rx="16" fill="' + WHITE + '"/>'
    '<rect x="1" y="1" width="558" height="138" rx="15" fill="none" '
    'stroke="' + LAVENDER + '" stroke-width="2"/>'
    + tile(12, 18, 104, 22, gokeya_inner(), 1.625)
    + text(136, 78, 56, "GOKEYA", PURPLE, 800, 1.5)
    + '<rect x="138" y="90" width="54" height="2.5" rx="1.25" fill="' + GOLD + '"/>'
    + text(138, 114, 13, "MARKETPLACE BY GOKE", DEEP, 700, 3)
    + '</svg>'
)

SOCIAL_GOKEYA = svg_open(400, 400, "GOKEYA social profile icon") + (
    '<rect width="400" height="400" rx="88" fill="' + LAVENDER + '"/>'
    '<defs>' + GLOW_GRADIENT + '</defs>'
    '<circle cx="200" cy="150" r="150" fill="url(#glow)"/>'
    + tile(100, 44, 200, 44, gokeya_inner(), 3.125)
    + text(200, 318, 58, "GOKEYA", PURPLE, 800, 1.2, "middle")
    + text(200, 350, 14, "MARKETPLACE BY GOKE", DEEP, 700, 2.4, "middle")
    + '</svg>'
)

ANDROID_LAUNCHER_GOKEYA = svg_open(64, 64, "GOKEYA Android launcher icon") + (
    tile(0, 0, 64, 14, gokeya_inner(), 1) + '</svg>'
)

ANDROID_ADAPTIVE_GOKEYA = svg_open(108, 108, "GOKEYA adaptive icon foreground") + (
    '<desc>Foreground artwork is contained within the central 66 percent '
    'safe circle (radius 35.64 around 54,54). Background layer is transparent.</desc>'
    '<g transform="translate(16.2 25.1) scale(1.05)">' + gokeya_inner() + '</g>'
    '</svg>'
)

SPLASH_GOKEYA = svg_open(1080, 1920, "GOKEYA splash screen artwork") + (
    '<defs>' + GLOW_GRADIENT + '</defs>'
    '<rect width="1080" height="1920" fill="' + DEEP + '"/>'
    '<circle cx="540" cy="720" r="470" fill="url(#glow)"/>'
    '<circle cx="540" cy="720" r="300" fill="none" stroke="' + GOLD + '" '
    'stroke-opacity="0.18" stroke-width="2"/>'
    '<g transform="translate(390 440) scale(4.6875)">'
    + gokeya_inner() + '</g>'
    + text(540, 880, 118, "GOKEYA", SOFT_GOLD, 800, 2, "middle")
    + text(540, 932, 30, "MARKETPLACE BY GOKE", SOFT_GOLD, 700, 6, "middle", 0.9)
    + '<rect x="470" y="966" width="140" height="3" rx="1.5" fill="' + GOLD + '"/>'
    + text(540, 1690, 27, "Technology That Moves You Forward.", LAVENDER,
           600, 0.4, "middle", 0.85)
    + '</svg>'
)

MANIFEST_ICON_GOKEYA = svg_open(512, 512, "GOKEYA PWA manifest icon") + (
    '<defs>' + TILE_GRADIENT + GLOW_GRADIENT + '</defs>'
    '<rect width="512" height="512" rx="112" fill="url(#tile)"/>'
    '<circle cx="256" cy="256" r="220" fill="url(#glow)"/>'
    '<rect x="14" y="14" width="484" height="484" rx="100" fill="none" '
    'stroke="' + GOLD + '" stroke-width="3" stroke-opacity="0.45"/>'
    '<g transform="scale(8)">' + gokeya_inner() + '</g>'
    '</svg>'
)

SVGS = {
    "goke-horizontal.svg": GOKE_HORIZONTAL,
    "goke-stacked.svg": GOKE_STACKED,
    "goke-symbol.svg": GOKE_SYMBOL,
    "gokeya-horizontal.svg": GOKEYA_HORIZONTAL,
    "gokeya-compact.svg": GOKEYA_COMPACT,
    "gokeya-symbol.svg": GOKEYA_SYMBOL,
    "gokeya-lockup.svg": GOKEYA_LOCKUP,
    "gokeya-white.svg": GOKEYA_WHITE,
    "gokeya-black.svg": GOKEYA_BLACK,
    "gokeya-gold-on-purple.svg": GOKEYA_GOLD_ON_PURPLE,
    "gokeya-purple-on-white.svg": GOKEYA_PURPLE_ON_WHITE,
    "social-gokeya.svg": SOCIAL_GOKEYA,
    "android-launcher-gokeya.svg": ANDROID_LAUNCHER_GOKEYA,
    "android-adaptive-gokeya.svg": ANDROID_ADAPTIVE_GOKEYA,
    "splash-gokeya.svg": SPLASH_GOKEYA,
    "manifest-icon-gokeya.svg": MANIFEST_ICON_GOKEYA,
}

# ---------------------------------------------------------------------------
# Raster plan: (source SVG, output PNG, width, height, background, fit mode)
# "contain" keeps the whole artwork visible; "cover" fills the canvas.
# ---------------------------------------------------------------------------
RASTER = [
    ("gokeya-symbol.svg", "gokeya-48.png", 48, 48, WHITE, "contain"),
    ("gokeya-symbol.svg", "gokeya-72.png", 72, 72, WHITE, "contain"),
    ("gokeya-symbol.svg", "gokeya-96.png", 96, 96, WHITE, "contain"),
    ("gokeya-symbol.svg", "gokeya-144.png", 144, 144, WHITE, "contain"),
    ("gokeya-symbol.svg", "gokeya-192.png", 192, 192, WHITE, "contain"),
    ("gokeya-symbol.svg", "gokeya-512.png", 512, 512, WHITE, "contain"),
    ("android-launcher-gokeya.svg", "android-launcher-gokeya-192.png",
     192, 192, WHITE, "contain"),
    ("android-adaptive-gokeya.svg", "android-adaptive-gokeya-192.png",
     192, 192, PURPLE, "contain"),
    ("gokeya-white.svg", "og-image-gokeya.png", 1200, 630, DEEP, "og"),
    ("gokeya-symbol.svg", "apple-touch-icon-gokeya.png",
     180, 180, WHITE, "contain"),
    ("splash-gokeya.svg", "splash-gokeya-1080x1920.png",
     1080, 1920, DEEP, "contain"),
    ("social-gokeya.svg", "social-gokeya-400.png", 400, 400, LAVENDER, "contain"),
    # lib/assets/brand
    ("android-launcher-gokeya.svg", "gokeya-launcher.png", 512, 512, WHITE, "contain"),
    ("splash-gokeya.svg", "gokeya-splash.png", 800, 1600, DEEP, "contain"),
    ("gokeya-horizontal.svg", "gokeya-wordmark.png", 520, 128, WHITE, "contain"),
]


def rasterize():
    PNG_OUT.mkdir(parents=True, exist_ok=True)
    LIB_OUT.mkdir(parents=True, exist_ok=True)
    failures = []
    with tempfile.TemporaryDirectory(prefix="gokeya-") as tmp:
        tmp = Path(tmp)
        for svg_name, png_name, w, h, bg, fit in RASTER:
            svg = BRAND / svg_name
            if fit == "og":
                # Intentional OG composition: deep-purple field with a subtle
                # gold halo behind a centered GOKEYA + GOKE lockup.
                img_style = "width:960px;height:auto;display:block"
                body_style = (
                    "display:flex;align-items:center;justify-content:center;"
                    "background:radial-gradient(circle at 50% 45%, "
                    "#32105F 0%, #1D0A36 72%)"
                )
            else:
                img_style = (
                    "width:100%;height:100%;object-fit:" + fit + ";display:block"
                )
                body_style = "margin:0;background:" + bg
            html = (
                "<!doctype html><html><head><meta charset='utf-8'><style>"
                "html,body{margin:0;padding:0;width:" + str(w) + "px;height:"
                + str(h) + "px;overflow:hidden;" + body_style + "}"
                "img{" + img_style + "}</style></head>"
                "<body><img src='file://" + str(svg) + "'></body></html>"
            )
            page = tmp / (png_name + ".html")
            page.write_text(html)
            out = PNG_OUT / png_name if not (
                png_name in ("gokeya-launcher.png", "gokeya-splash.png",
                             "gokeya-wordmark.png")
            ) else LIB_OUT / png_name
            cmd = [
                CHROMIUM, "--headless", "--no-sandbox", "--disable-gpu",
                "--hide-scrollbars", "--disable-dev-shm-usage",
                "--force-device-scale-factor=1",
                "--window-size=" + str(w) + "," + str(h),
                "--default-background-color=" + bg.lstrip("#") + "FF",
                "--screenshot=" + str(out), page.as_uri(),
            ]
            res = subprocess.run(cmd, capture_output=True, timeout=90)
            if res.returncode == 0 and out.exists() and out.stat().st_size > 0:
                print("OK  " + png_name + "  (" + str(out.stat().st_size) + " bytes)")
            else:
                failures.append(png_name)
                print("FAIL " + png_name + ": " + res.stderr.decode()[-300:])
    return failures


def main():
    BRAND.mkdir(parents=True, exist_ok=True)
    for name, content in SVGS.items():
        (BRAND / name).write_text(content.strip() + "\n", encoding="utf-8")
        print("SVG " + name)
    failures = rasterize()
    if failures:
        raise SystemExit("Rasterization failed: " + ", ".join(failures))
    print("Generated 16 SVGs and 15 PNGs (12 web + 3 lib).")


if __name__ == "__main__":
    main()
