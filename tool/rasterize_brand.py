#!/usr/bin/env python3
"""Rasterize brand SVGs to PNG using headless Chromium (no external deps)."""
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "web" / "assets" / "brand"
OUT = ROOT / "web" / "assets" / "brand" / "png"
OUT.mkdir(parents=True, exist_ok=True)

ASSETS = [
    # (svg name, png name, width, height)
    ("paxi-launcher.svg", "android-launcher-48.png", 48, 48),
    ("paxi-launcher.svg", "android-launcher-72.png", 72, 72),
    ("paxi-launcher.svg", "android-launcher-96.png", 96, 96),
    ("paxi-launcher.svg", "android-launcher-144.png", 144, 144),
    ("paxi-launcher.svg", "android-launcher-192.png", 192, 192),
    ("paxi-launcher.svg", "android-launcher-512.png", 512, 512),
    ("favicon.svg", "favicon-16.png", 16, 16),
    ("favicon.svg", "favicon-32.png", 32, 32),
    ("favicon.svg", "favicon-48.png", 48, 48),
    ("favicon.svg", "apple-touch-icon.png", 180, 180),
    ("favicon.svg", "pwa-192.png", 192, 192),
    ("favicon.svg", "pwa-512.png", 512, 512),
    ("paxi-social.svg", "og-image.png", 1200, 630),
    ("paxi-splash.svg", "splash-1080x1920.png", 1080, 1920),
    ("paxi-splash.svg", "splash-1242x2436.png", 1242, 2436),
    ("paxi-main.svg", "wordmark-520x128.png", 520, 128),
]

with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    for svg_name, png_name, w, h in ASSETS:
        svg = BRAND / svg_name
        html = tmp / f"{png_name}.html"
        html.write_text(
            f"<!doctype html><html><head><meta charset='utf-8'>"
            f"<style>html,body{{margin:0;padding:0;width:{w}px;height:{h}px;"
            f"overflow:hidden;background:#FAF8FF}}"
            f"img{{width:100%;height:100%;object-fit:contain;display:block}}</style></head>"
            f"<body><img src='file://{svg}'></body></html>"
        )
        out = OUT / png_name
        cmd = [
            "chromium", "--headless", "--no-sandbox", "--disable-gpu",
            "--hide-scrollbars", f"--window-size={w},{h}",
            "--default-background-color=FAF8FFFF",
            f"--screenshot={out}", html.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, timeout=60)
        if res.returncode == 0 and out.exists():
            print(f"OK {png_name} ({out.stat().st_size} bytes)")
        else:
            print(f"FAIL {png_name}: {res.stderr.decode()[-200:]}")
