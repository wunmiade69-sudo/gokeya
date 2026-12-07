#!/usr/bin/env python3
"""Download a curated, licensed visual asset set from Unsplash.

Usage basis: Unsplash License (https://unsplash.com/license) — free to use
commercially, no attribution required, but documented here as courtesy.
Every URL is a direct Unsplash CDN image with stable photo IDs. No retailer
images, no competitor images, no scraped copyrighted material.
"""
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "assets" / "photos"
OUT.mkdir(parents=True, exist_ok=True)

# name, unsplash id, category, intended usage, width, height
ASSETS = [
    ("hero-shopping", "photo-1483985988355-763728e1935b", "hero", "Homepage cinematic hero", 1600, 900),
    ("store-interior", "photo-1441986300917-64674bd600d8", "hero", "Merchant storefront cover", 1600, 900),
    ("fashion-edit-1", "photo-1490481651871-ab68de25d43d", "fashion", "Category / collection", 900, 1100),
    ("fashion-edit-2", "photo-1483985988355-763728e1935b", "fashion", "Lifestyle collection", 900, 1100),
    ("sneaker-red", "photo-1542291026-7eec264c27ff", "shoes", "Product/hero", 900, 900),
    ("sneaker-white", "photo-1560343090-f0409e92791a", "shoes", "Product", 900, 900),
    ("sneaker-run", "photo-1600185365926-3a2ce3cdb9eb", "shoes", "Product", 900, 900),
    ("headphones-black", "photo-1505740420928-5e560c06d30e", "electronics", "Product", 900, 900),
    ("camera", "photo-1526170375885-4d8ecf77b99f", "electronics", "Product", 900, 900),
    ("phone", "photo-1511707171634-5f897ff02aa9", "phones", "Product", 900, 900),
    ("skincare", "photo-1596462502278-27bfdc403348", "beauty", "Product", 900, 900),
    ("beauty-serum", "photo-1556228720-195a672e8a03", "beauty", "Product", 900, 900),
    ("perfume", "photo-1585386959984-a4155224a1ad", "beauty", "Product", 900, 900),
    ("handbag", "photo-1584917865442-de89df76afd3", "bags", "Product", 900, 900),
    ("watch", "photo-1523275335684-37898b6baf30", "accessories", "Product", 900, 900),
    ("watch-gold", "photo-1546868871-7041f2a55e12", "accessories", "Product", 900, 900),
    ("sunglasses", "photo-1572635196237-14b3f281503f", "accessories", "Product", 900, 900),
]

lines = [
    "# PAXI Commerce — Visual Asset Inventory",
    "",
    "Every external image used in the application is documented here.",
    "",
    "**Source:** Unsplash (https://unsplash.com). **Usage basis:** Unsplash License —",
    "free for commercial and non-commercial use; no attribution required. Source URLs",
    "are recorded below as courtesy and for auditability. No retailer, competitor or",
    "copyrighted product photography is used. No image is reused for unrelated products.",
    "",
    "| Asset | Category | Source | Usage | Size | Format | Optimized |",
    "|---|---|---|---|---|---|---|",
]

for name, photo_id, category, usage, w, h in ASSETS:
    url = f"https://images.unsplash.com/{photo_id}?w={w}&h={h}&fit=crop&q=80&fm=webp"
    dest = OUT / f"{name}.webp"
    try:
        urllib.request.urlretrieve(url, dest)
        size = dest.stat().st_size
        lines.append(f"| `{name}.webp` | {category} | [Unsplash](https://unsplash.com/photos/{photo_id.split('-')[-1]}) · `{photo_id}` | {usage} | {w}×{h} | WebP | Yes (q80) |")
        print(f"OK {name}.webp ({size} bytes)")
    except Exception as e:
        print(f"FAIL {name}: {e}")

(ROOT / "VISUAL_ASSET_INVENTORY.md").write_text("\n".join(lines) + "\n")
print(f"Inventory written: {ROOT / 'VISUAL_ASSET_INVENTORY.md'}")
