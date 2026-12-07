#!/usr/bin/env python3
"""Fetch responsive image sizes from the same licensed Unsplash source IDs.

Creates -sm (480px) and -md (900px) WebP variants for category/homepage images
so the browser can pick an appropriate size. Original large assets are retained.
"""
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "assets" / "photos"

# name -> Unsplash photo id (same sources as fetch_category_assets.py / fetch_visual_assets.py)
IMAGES = {
    "fashion-edit-1": "photo-1490481651871-ab68de25d43d",
    "headphones-black": "photo-1505740420928-5e560c06d30e",
    "skincare": "photo-1596462502278-27bfdc403348",
    "foodstuffs-rice-grains": "photo-1586201375761-83865001e31c",
    "drinks-fruit-juice": "photo-1600271886742-f049cd451bba",
    "sneaker-red": "photo-1542291026-7eec264c27ff",
    "handbag": "photo-1584917865442-de89df76afd3",
    "phone": "photo-1511707171634-5f897ff02aa9",
    "hero-shopping": "photo-1483985988355-763728e1935b",
    "store-interior": "photo-1441986300917-64674bd600d8",
}

for name, pid in IMAGES.items():
    for suffix, w, h in (("sm", 480, 600), ("md", 900, 1100)):
        if name in ("hero-shopping", "store-interior"):
            w, h = (800, 450) if suffix == "sm" else (1600, 900)
        url = f"https://images.unsplash.com/{pid}?w={w}&h={h}&fit=crop&q=78&fm=webp"
        dest = OUT / f"{name}-{suffix}.webp"
        try:
            urllib.request.urlretrieve(url, dest)
            print(f"OK {dest.name} ({dest.stat().st_size} bytes)")
        except Exception as e:
            print(f"FAIL {dest.name}: {e}")
