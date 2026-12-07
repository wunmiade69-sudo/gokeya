#!/usr/bin/env python3
"""Generate the original PAXI Commerce brand asset family as clean, flat SVGs.

Concept: "The Paxi Connect Mark" — a custom P lettermark formed from a stem and
an interlocking loop, with a diamond accent representing the buyer/seller
connection. No nested <svg> elements (they fail to render inside <img> tags).
No emoji, no copied marks. Typography uses proper font-family rendering.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "assets" / "brand"
DASH = ROOT / "merchant-dashboard" / "assets" / "brand"

MARK = "M21 51 L21 13 L35 13 C46 13 51 19 51 27.5 C51 36 46 42 35 42 L21 42"
SPARK = "M49 8.5 L50.6 12.4 L54.5 14 L50.6 15.6 L49 19.5 L47.4 15.6 L43.5 14 L47.4 12.4 Z"
GRAD = ('<linearGradient id="pg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">'
        '<stop stop-color="#8B5CF6"/><stop offset="0.55" stop-color="#6D28D9"/>'
        '<stop offset="1" stop-color="#4C1D95"/></linearGradient>')


def mark_inner(stem="#FFFFFF", spark="#DDD6FE", tile=True):
    """Flat inner content for the 64x64 symbol — safe to inline in any SVG."""
    t = '<rect x="2" y="2" width="60" height="60" rx="17" fill="url(#pg)"/>' if tile else ''
    return (f'<defs>{GRAD}</defs>{t}'
            f'<path d="{MARK}" stroke="{stem}" stroke-width="8" stroke-linecap="round" '
            f'stroke-linejoin="round" fill="none"/>'
            f'<path d="{SPARK}" fill="{spark}"/>')


def symbol(size=64):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
            f'viewBox="0 0 64 64" fill="none" role="img" aria-label="Paxi brand symbol">'
            f'{mark_inner()}</svg>')


def wordmark(x, y, name_size, sub_size, name_color, sub_color, tracking, anchor=None):
    a = f' text-anchor="{anchor}"' if anchor else ''
    return (f'<text x="{x}" y="{y}"{a} font-family="Sora,Inter,system-ui,sans-serif" '
            f'font-weight="800" font-size="{name_size}" letter-spacing="-1" fill="{name_color}">paxi</text>'
            f'<text x="{x}" y="{y + sub_size + 5}"{a} font-family="Sora,Inter,system-ui,sans-serif" '
            f'font-weight="700" font-size="{sub_size}" letter-spacing="{tracking}" fill="{sub_color}">COMMERCE</text>')


def horizontal(width=260, height=64, variant="purple", merchant=False, dark=False):
    if variant == "white":
        inner = mark_inner("#FFFFFF", "#FFFFFF")
        name, sub = "#FFFFFF", "#DDD6FE"
    elif variant == "dark":
        inner = mark_inner("#171124", "#6D28D9")
        name, sub = "#171124", "#6D28D9"
    else:
        inner = mark_inner()
        name, sub = ("#FAF8FF", "#DDD6FE") if dark else ("#171124", "#6D28D9")
    sub_text = ('<text x="76" y="44" font-family="Sora,Inter,system-ui,sans-serif" '
                f'font-weight="700" font-size="10" letter-spacing="3.2" fill="{sub}">'
                + ("MERCHANT" if merchant else "COMMERCE") + '</text>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 {width} {height}" fill="none" role="img" aria-label="Paxi Commerce">'
            f'{inner}<text x="76" y="29" font-family="Sora,Inter,system-ui,sans-serif" '
            f'font-weight="800" font-size="24" letter-spacing="-1" fill="{name}">paxi</text>'
            f'{sub_text}</svg>')


def vertical(width=180, height=190):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 180 190" fill="none" role="img" aria-label="Paxi Commerce">'
            f'<g transform="translate(42,8) scale(1.5)">{mark_inner()}</g>'
            f'{wordmark(90, 140, 30, 11, "#171124", "#6D28D9", 4, "middle")}</svg>')


def launcher(size=512):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
            f'viewBox="0 0 64 64" fill="none" role="img" aria-label="Paxi">'
            f'<rect width="64" height="64" rx="14" fill="url(#pg)"/>{mark_inner(tile=False)}</svg>')


def splash(width=1080, height=1080):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 540 540" fill="none" role="img" aria-label="Paxi Commerce">'
            f'<rect width="540" height="540" fill="#FAF8FF"/>'
            f'<circle cx="270" cy="210" r="110" fill="#EDE9FE"/>'
            f'<g transform="translate(192,132) scale(3)">{mark_inner()}</g>'
            f'{wordmark(270, 380, 54, 16, "#171124", "#6D28D9", 7, "middle")}</svg>')


def social():
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" '
            'viewBox="0 0 400 400" fill="none" role="img" aria-label="Paxi Commerce">'
            '<rect width="400" height="400" rx="80" fill="#FAF8FF"/>'
            '<g transform="translate(118,40) scale(2.55)">' + mark_inner() + '</g>'
            + wordmark(200, 300, 52, 15, "#171124", "#6D28D9", 6, "middle") + '</svg>')


def peace_lockup(compact=False):
    """Original 'Shop with Peace' lockup: connect mark + paxi + tagline.

    The compact variant keeps the tagline large enough to read in a mobile
    header instead of shrinking the full lockup into an unreadable icon.
    """
    if compact:
        width, height, tile, tx, ty, scale = 172, 46, 40, 0, 3, 0.625
        name, name_y, name_size = 20, 20, 20
        sub, sub_y, sub_size, tracking = 8, 29, 8, 1.6
        tag, tag_y, tag_size, x = 'Shop with Peace', 42, 12, 46
    else:
        width, height, tile, tx, ty, scale = 300, 64, 56, 2, 4, 0.875
        name, name_y, name_size = 26, 28, 26
        sub, sub_y, sub_size, tracking = 10, 41, 10, 3.2
        tag, tag_y, tag_size, x = 'Shop with Peace', 57, 13.5, 68
    inner = (f'<g transform="translate({tx} {ty}) scale({scale})">{mark_inner()}</g>'
             f'<text x="{x}" y="{name_y}" font-family="Sora,Inter,system-ui,sans-serif" '
             f'font-weight="800" font-size="{name_size}" letter-spacing="-1" fill="#171124">paxi</text>'
             f'<text x="{x}" y="{sub_y}" font-family="Sora,Inter,system-ui,sans-serif" '
             f'font-weight="700" font-size="{sub_size}" letter-spacing="{tracking}" fill="#6D28D9">COMMERCE</text>'
             f'<text x="{x}" y="{tag_y}" font-family="Inter,system-ui,sans-serif" '
             f'font-weight="700" font-size="{tag_size}" fill="#4C1D95">{tag}</text>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 {width} {height}" fill="none" role="img" '
            f'aria-label="Paxi Commerce — {tag}">{inner}</svg>')


files = {
    "paxi-main.svg": horizontal(),
    "paxi-symbol.svg": symbol(),
    "paxi-horizontal.svg": horizontal(),
    "paxi-vertical.svg": vertical(),
    "paxi-white.svg": horizontal(variant="white"),
    "paxi-dark.svg": horizontal(variant="dark"),
    "paxi-purple.svg": horizontal(),
    "paxi-launcher.svg": launcher(),
    "favicon.svg": symbol(),
    "paxi-social.svg": social(),
    "paxi-splash.svg": splash(),
    "paxi-merchant.svg": horizontal(merchant=True),
}

# New "Shop with Peace" lockups are written only to the web brand folder; the
# merchant dashboard asset set is deliberately left untouched.
peace = {
    "paxi-peace.svg": peace_lockup(),
    "paxi-peace-compact.svg": peace_lockup(compact=True),
}

for folder in (OUT, DASH):
    folder.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        (folder / name).write_text(content.strip() + "\n")

OUT.mkdir(parents=True, exist_ok=True)
for name, content in peace.items():
    (OUT / name).write_text(content.strip() + "\n")

(ROOT / "web" / "favicon.svg").write_text(files["favicon.svg"].strip() + "\n")
(ROOT / "merchant-dashboard" / "favicon.svg").write_text(files["favicon.svg"].strip() + "\n")
print(f"Generated {len(files)} flat brand SVGs + {len(peace)} 'Shop with Peace' lockups (no nested <svg>)")
