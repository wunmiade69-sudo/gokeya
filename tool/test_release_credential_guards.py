#!/usr/bin/env python3
"""Synthetic-only coverage of both independent release credential guards."""
import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    passed = 0
    for module, attribute in [(load("package_release"), "BLOCKING_PATTERNS"),
                              (load("verify_release_package"), "SECRET_PATTERNS")]:
        patterns = [re.compile(pattern) for pattern, label, _ in getattr(module, attribute)
                    if "Flutterwave" in label]
        assert patterns
        for separator in ("-", "_", ""):
            synthetic = "FLW" + "SECK_TEST" + separator + "Q" * 32
            assert any(pattern.search(synthetic) for pattern in patterns), separator
            passed += 1
        assert any(pattern.search("FLW" + "SECK_SECRET_" + "Q" * 32) for pattern in patterns)
        passed += 1
        assert not any(pattern.search("FLW" + "SECK_TEST-") for pattern in patterns)
        passed += 1
    print(f"PASS: {passed}/{passed} synthetic release credential-pattern checks; no real keys used.")


if __name__ == "__main__":
    main()
