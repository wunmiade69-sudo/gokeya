#!/usr/bin/env python3
"""Independently check a prepared storefront preview; never upload or deploy.

Usage: python3 tool/verify_pages_preview.py /tmp/opencode/<artifact-directory>
This is a static integrity/completeness check, not Workers runtime acceptance.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def verify(directory: Path) -> dict:
    public = directory / "public"
    manifest = json.loads((directory / "manifest.json").read_text())
    checks = []

    def check(name, okay, detail=None):
        checks.append({"name": name, "okay": bool(okay), "detail": detail})

    entries = manifest["files"]
    names = [entry["path"].lstrip("/") for entry in entries]
    safe = all(name and not PurePosixPath(name).is_absolute()
               and ".." not in PurePosixPath(name).parts for name in names)
    check("safe unique manifest paths", safe and len(names) == len(set(names)))
    if not safe:
        return {"okay": False, "checks": checks}
    actual = {p.relative_to(public).as_posix() for p in public.rglob("*") if p.is_file()}
    check("no unlisted or missing artifact files", actual == set(names))
    check("manifest totals", manifest["fileCount"] == len(entries)
          and manifest["totalBytes"] == sum(e["size"] for e in entries))
    check("preview-only identity", manifest["project"] == "paxi-commerce-live-test"
          and manifest["branch"] == "live-test" and manifest["environment"] == "preview"
          and manifest["status"] == "prepared-not-deployed"
          and manifest["compatibilityDate"] == "2026-11-26")

    # Derive the expected public inventory without importing the preparer.
    expected = {p.name for p in WEB.iterdir() if p.is_file()
                and (re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9-]*\.(js|css)", p.name)
                     or p.name in {"index.html", "favicon.svg", "manifest.webmanifest", "_headers"})}
    types = {".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".ico",
             ".woff", ".woff2", ".ttf", ".otf"}
    expected.update(p.relative_to(WEB).as_posix() for p in (WEB / "assets").rglob("*")
                    if p.is_file() and p.suffix.lower() in types
                    and not any(part.startswith(".") for part in p.relative_to(WEB).parts))
    expected.update({"vendor/qrcode-generator-2.0.4.mjs", "vendor/qrcode-generator-LICENSE.txt",
                     "_worker.js", "_routes.json"})
    check("independent public inventory", actual == expected,
          {"missing": sorted(expected - actual), "extra": sorted(actual - expected)})
    check("no symlinks", not any(p.is_symlink() for p in public.rglob("*")))
    forbidden = re.compile(r"(^|/)(\.[^/]*|node_modules|functions|supabase|docs|tool)(/|$)|"
                           r"(?:\.map|\.dev\.vars|package(?:-lock)?\.json)$")
    check("no private paths or source maps", not any(forbidden.search(n) for n in actual))
    hash_failures, source_failures = [], []
    for entry, name in zip(entries, names):
        file = public / name
        if not file.is_file():
            hash_failures.append(name)
            continue
        data = file.read_bytes()
        if len(data) != entry["size"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
            hash_failures.append(name)
        source = WEB / ({"_worker.js": ".wrangler/out/index.js",
                         "_routes.json": ".wrangler/routes.json"}.get(name, name))
        if not source.is_file() or data != source.read_bytes():
            source_failures.append(name)
    check("all artifact hashes and sizes", not hash_failures, hash_failures)
    check("all staged files equal current build/source", not source_failures, source_failures)

    # Known local public credentials must still be supplied at runtime, not baked in.
    credentials = []
    for config in [WEB / ".dev.vars", ROOT / "merchant-dashboard/.dev.vars"]:
        if config.is_file():
            for line in config.read_text().splitlines():
                key, sep, value = line.partition("=")
                value = value.strip().strip("\"'")
                if sep and value and re.search(r"(?:KEY|TOKEN|SECRET|PASSWORD)$", key.strip()):
                    if len(value) >= 16:
                        credentials.append(value.encode())
    secret_pattern = re.compile(rb"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|"
                                rb"sb_secret_[A-Za-z0-9_-]{16,}|"
                                rb"FLWSECK(?:_TEST|_SECRET)?[-_][A-Za-z0-9_-]{20,}")
    leaks = []
    for name in actual:
        data = (public / name).read_bytes()
        if secret_pattern.search(data) or any(value in data for value in credentials):
            leaks.append(name)
    check("no known local credential values or private-key patterns", not leaks, leaks)

    imports, missing = [], []
    for name in sorted(actual):
        if Path(name).suffix not in {".js", ".mjs"}:
            continue
        text = (public / name).read_text()
        specs = re.findall(r"\b(?:import|export)\s+[^;\n]*?\bfrom\s*['\"]([^'\"]+)['\"]", text)
        specs += re.findall(r"\bimport\s*(?:\(\s*)?['\"]([^'\"]+)['\"]", text)
        for spec in specs:
            imports.append({"file": name, "specifier": spec})
            if spec.startswith("node:") and name == "_worker.js":
                continue
            if not spec.startswith(("./", "../", "/")):
                missing.append({"file": name, "specifier": spec})
                continue
            target = ((public / spec.lstrip("/")) if spec.startswith("/")
                      else public / Path(name).parent / spec).resolve()
            if not target.is_relative_to(public.resolve()) or not target.is_file():
                missing.append({"file": name, "specifier": spec})
    check("literal JavaScript import targets exist", not missing,
          {"importsChecked": len(imports), "missing": missing})
    assets, absent_assets = set(), []
    for name in sorted(actual):
        if Path(name).suffix not in {".js", ".mjs", ".css", ".html", ".webmanifest"}:
            continue
        text = (public / name).read_text()
        refs = re.findall(r"/(?:assets|vendor)/[A-Za-z0-9_./%-]+\.[A-Za-z0-9]+", text)
        refs += re.findall(r"(?:src|href)=[\"'](/[^\"'?#]+\.(?:js|mjs|css|svg|png|webmanifest))[\"']", text)
        for ref in refs:
            assets.add(ref)
            if ref.lstrip("/") not in actual:
                absent_assets.append({"file": name, "reference": ref})
    check("literal public asset references exist", not absent_assets,
          {"uniqueReferencesChecked": len(assets), "missing": absent_assets})
    routes = json.loads((public / "_routes.json").read_text())
    required = {"/", "/help", "/api/config", "/product/*", "/store/*", "/robots.txt", "/sitemap.xml"}
    check("generated function route coverage", routes["version"] == 1
          and required.issubset(routes["include"]) and routes["exclude"] == [])
    worker = (public / "_worker.js").read_text()
    check("compiled Worker contains Help and security disclosure",
          "Passkey sign-in is not available yet" in worker and "not enforced yet" in worker)
    check("Pages file size/count bounds", len(actual) <= 20000
          and all((public / n).stat().st_size <= 25 * 1024 * 1024 for n in actual))
    return {"observedAt": datetime.now(timezone.utc).isoformat(),
            "okay": all(c["okay"] for c in checks), "fileCount": len(actual),
            "totalBytes": sum((public / n).stat().st_size for n in actual),
            "scope": "Static storefront artifact only; no upload, deployment or Workers execution.",
            "checks": checks}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Provide the prepared artifact directory.")
    report = verify(Path(sys.argv[1]).resolve())
    print(json.dumps(report, indent=2))
    raise SystemExit(0 if report["okay"] else 1)
