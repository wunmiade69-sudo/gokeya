#!/usr/bin/env python3
"""Download licensed category photography for Foodstuffs and Drinks.

Source: Unsplash (https://unsplash.com/license) — free commercial/non-commercial
use, no attribution required. Source photo IDs documented below for auditability.
No AI-generated art, no cartoons, no retailer images, no repeated stock photos.
"""
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "assets" / "photos"
OUT.mkdir(parents=True, exist_ok=True)

# name, photo id, category, usage, width, height
ASSETS = [
    # Foodstuffs
    ("foodstuffs-rice-grains", "photo-1586201375761-83865001e31c", "foodstuffs", "Rice and grains category tile", 900, 1100),
    ("foodstuffs-cooking-ingredients", "photo-1556911220-bff31c812dba", "foodstuffs", "Cooking ingredients category tile", 900, 1100),
    ("foodstuffs-packaged-food", "photo-1563636619-e9143da7973b", "foodstuffs", "Packaged food / dairy essentials", 900, 1100),
    ("foodstuffs-fruits-vegetables", "photo-1610832958506-aa56368176cf", "foodstuffs", "Fruits and vegetables category tile", 900, 1100),
    ("foodstuffs-grocery-shopping", "photo-1542838132-92c53300491e", "foodstuffs", "Grocery shopping / marketplace", 900, 1100),
    ("foodstuffs-household-essentials", "photo-1504674900247-0877df9cc836", "foodstuffs", "Everyday food essentials", 900, 1100),
    ("foodstuffs-fresh-produce", "photo-1512621776951-a57141f2eefd", "foodstuffs", "Fresh produce / healthy foods", 900, 1100),
    # Drinks
    ("drinks-bottled-water", "photo-1523362628745-0c100150b504", "drinks", "Bottled water category tile", 900, 1100),
    ("drinks-soft-drinks", "photo-1554866585-cd94860890b7", "drinks", "Soft drinks category tile", 900, 1100),
    ("drinks-fruit-juice", "photo-1600271886742-f049cd451bba", "drinks", "Fruit juices category tile", 900, 1100),
    ("drinks-packaged-beverages", "photo-1560023907-5f339617ea30", "drinks", "Packaged beverages", 900, 1100),
    ("drinks-cold-beverage", "photo-1437418747212-8d9709afab22", "drinks", "Cold non-alcoholic beverages", 900, 1100),
    ("drinks-bottle", "photo-1570197788417-0e82375c9371", "drinks", "Bottled drinks detail", 900, 1100),
    ("drinks-refreshing", "photo-1551024709-8f23befc6f87", "drinks", "Refreshing non-alcoholic drinks", 900, 1100),
]

rows = []
for name, photo_id, category, usage, w, h in ASSETS:
    url = f"https://images.unsplash.com/{photo_id}?w={w}&h={h}&fit=crop&q=80&fm=webp"
    dest = OUT / f"{name}.webp"
    try:
        urllib.request.urlretrieve(url, dest)
        rows.append(f"| `{name}.webp` | {category} | [Unsplash](https://unsplash.com) · `{photo_id}` | {usage} | {w}×{h} | WebP | Yes (q80) |")
        print(f"OK {name}.webp ({dest.stat().st_size} bytes)")
    except Exception as e:
        print(f"FAIL {name}: {e}")

inv = ROOT / "VISUAL_ASSET_INVENTORY.md"
text = inv.read_text() if inv.exists() else "# PAXI Commerce — Visual Asset Inventory\n"
text += "\n## Foodstuffs & Drinks category photography (added 2026-11-27)\n\n"
text += "Source: Unsplash License (https://unsplash.com/license). Free commercial use; no attribution required. Source IDs recorded for audit.\n\n"
text += "| Asset | Category | Source | Usage | Size | Format | Optimized |\n|---|---|---|---|---|---|---|\n"
text += "\n".join(rows) + "\n"
inv.write_text(text)
print(f"Inventory updated: {inv}")
