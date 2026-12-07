#!/usr/bin/env python3
"""Independently verify a built GOKEYA release archive.

This script deliberately does NOT import `package_release.py`. It re-opens the
finished zip as a stranger would and checks the archive itself, so a defect in
the packager cannot hide behind the packager's own report.

Usage:
    python3 tool/verify_release_package.py [archive]

The default archive is the one `tool/package_release.py` writes:
    /sdcard/Download/gokeya-commerce-complete.zip
"""

from __future__ import annotations

import json
import os
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ARCHIVE = Path("/sdcard/Download/gokeya-commerce-complete.zip")
MANIFEST_NAME = "GOKEYA_PACKAGE_MANIFEST.json"

FORBIDDEN_SEGMENTS = (
    "node_modules",
    ".npm-cache",
    ".wrangler",
    "__pycache__",
    ".dart_tool",
    ".gradle",
    "build",
    ".git",
)

# Files that must exist in the archive for the release to be complete.
REQUIRED_FILES = (
    # Phase 1
    "supabase/migrations/0042_phase1_security_hardening.sql",
    "supabase/rollbacks/0042_phase1_security_hardening.rollback.sql",
    "supabase/tests/0042_security_hardening_test.sql",
    "tool/test_auth_access_control.mjs",
    "tool/prepare_test_sessions.py",
    "tool/run_test_suite.sh",
    "tool/package_release.py",
    "tool/verify_release_package.py",
    "docs/gokeya/24-phase1-security-remediation.md",
    # Phase 2
    "supabase/migrations/0043_product_discovery_facets.sql",
    "supabase/rollbacks/0043_product_discovery_facets.rollback.sql",
    "supabase/tests/0043_product_discovery_test.sql",
    "web/product-rating.js",
    "web/product-discovery.js",
    "web/product-discovery.css",
    "tool/test_product_discovery.mjs",
    "tool/seed_review_fixture.mjs",
    "docs/gokeya/25-phase2-product-discovery.md",
    # Phase 3 — public coupon discovery
    "supabase/migrations/0044_public_coupon_discovery.sql",
    "supabase/rollbacks/0044_public_coupon_discovery.rollback.sql",
    "tool/test_voucher_flow.mjs",
    "supabase/tests/seed_voucher_fixtures.sql",
    # Phase 4 — customer email change
    "supabase/migrations/0045_customer_email_change.sql",
    "supabase/rollbacks/0045_customer_email_change.rollback.sql",
    # Human-centred audit — customer website and Android app
    "lib/core/services/haptics_service.dart",
    "lib/features/storefront/presentation/cart_action.dart",
    "lib/features/customer/presentation/saved_addresses.dart",
    "docs/gokeya/26-phase3-phase4-human-audit.md",
    "docs/gokeya/REMEDIATION_FINDINGS.md",
    # Phase 5 — one address per screen, and account closure
    "supabase/migrations/0046_public_read_visibility.sql",
    "supabase/rollbacks/0046_public_read_visibility.rollback.sql",
    "supabase/tests/0046_public_read_visibility_test.sql",
    "supabase/migrations/0047_customer_wishlist_read.sql",
    "supabase/rollbacks/0047_customer_wishlist_read.rollback.sql",
    "supabase/tests/0047_customer_wishlist_read_test.sql",
    "supabase/migrations/0048_customer_account_closure.sql",
    "supabase/rollbacks/0048_customer_account_closure.rollback.sql",
    "supabase/tests/0048_customer_account_closure_test.sql",
    "web/categories-page.js",
    "web/wishlist-page.js",
    "tool/test_site_navigation.mjs",
    # Android — route consolidation, shared image handling, account closure
    "lib/core/services/network_resilience.dart",
    "lib/core/widgets/network_image.dart",
    "lib/features/customer/presentation/account_closed_page.dart",
    # Payments — staging-only schema, shared browser/native surfaces, tests
    "supabase/migrations/0049_payment_architecture.sql",
    "supabase/rollbacks/0049_payment_architecture.rollback.sql",
    "supabase/migrations/0050_payment_settlement_functions.sql",
    "supabase/rollbacks/0050_payment_settlement_functions.rollback.sql",
    "supabase/migrations/0051_payment_ledger_prepayment_correction.sql",
    "supabase/rollbacks/0051_payment_ledger_prepayment_correction.rollback.sql",
    "supabase/migrations/0052_payment_payout_eligibility_hold_fix.sql",
    "supabase/rollbacks/0052_payment_payout_eligibility_hold_fix.rollback.sql",
    "supabase/migrations/0053_payment_receipt_intent_selection.sql",
    "supabase/rollbacks/0053_payment_receipt_intent_selection.rollback.sql",
    "supabase/migrations/0054_payment_table_privileges.sql",
    "supabase/rollbacks/0054_payment_table_privileges.rollback.sql",
    "supabase/migrations/0055_payment_ledger_delete_guard_fix.sql",
    "supabase/rollbacks/0055_payment_ledger_delete_guard_fix.rollback.sql",
    "supabase/migrations/0056_payment_checkout_atomicity.sql",
    "supabase/rollbacks/0056_payment_checkout_atomicity.rollback.sql",
    "supabase/migrations/0057_payment_refunds_and_status.sql",
    "supabase/rollbacks/0057_payment_refunds_and_status.rollback.sql",
    "supabase/migrations/0058_payment_refund_items_and_stock.sql",
    "supabase/rollbacks/0058_payment_refund_items_and_stock.rollback.sql",
    "supabase/migrations/0059_referral_attribution_fix.sql",
    "supabase/rollbacks/0059_referral_attribution_fix.rollback.sql",
    "supabase/migrations/0060_payment_checkout_coupon_record_fix.sql",
    "supabase/rollbacks/0060_payment_checkout_coupon_record_fix.rollback.sql",
    "supabase/migrations/0061_payment_item_refund_currency_fix.sql",
    "supabase/rollbacks/0061_payment_item_refund_currency_fix.rollback.sql",
    "supabase/migrations/0062_payment_privilege_hardening.sql",
    "supabase/rollbacks/0062_payment_privilege_hardening.rollback.sql",
    "supabase/migrations/0063_payment_status_pending_intent.sql",
    "supabase/rollbacks/0063_payment_status_pending_intent.rollback.sql",
    "supabase/tests/0049_payment_architecture_test.sql",
    "supabase/tests/0058_payment_checkout_atomicity_test.sql",
    "web/payments.js",
    "web/payment-views.js",
    "web/payment-status.js",
    "web/receipt.js",
    "web/admin-payments.js",
    "merchant-dashboard/app.js",
    "merchant-dashboard/finance-view.js",
    "tool/test_merchant_finance.mjs",
    "lib/features/payments/domain/payment_models.dart",
    "lib/features/payments/data/payment_repository.dart",
    "lib/features/payments/presentation/payment_status_page.dart",
    "lib/features/payments/presentation/payment_receipt_page.dart",
    "lib/features/payments/presentation/payment_receipt_pdf.dart",
    "lib/features/merchant/presentation/merchant_finance_providers.dart",
    "lib/features/merchant/presentation/merchant_finance_page.dart",
    "tool/test_payment_views.mjs",
    "pubspec.yaml",
    "docs/gokeya/27-payment-system.md",
    # Human-style staging audit and browser-only financial simulation
    "tool/test_human_payment_journey.mjs",
    "tool/test_human_portal_audit.mjs",
    "tool/test_staging_lookup_limits.mjs",
    "docs/gokeya/28-human-staging-audit.md",
    # Courier integration, security recovery, plain wording and merchant commission
    "web/app.js",
    "web/courier-api.js",
    "web/courier-portal.js",
    "web/courier-location.js",
    "web/courier-review.js",
    "web/courier-tracking.js",
    "web/courier.css",
    "merchant-dashboard/courier-selector.js",
    "lib/features/storefront/presentation/checkout_page.dart",
    "lib/features/merchant/presentation/merchant_dashboard_page.dart",
    "tool/test_courier_browser.mjs",
    "tool/test_courier_helpers.mjs",
    "tool/test_courier_staging_reads.mjs",
    "tool/test_portal_audit_helpers.mjs",
    "tool/test_merchant_commission.mjs",
    "tool/test_commission_browser.mjs",
    "tool/test_plain_language.mjs",
    "tool/test_public_rpc_timeouts.mjs",
    "tool/test_font_loading.mjs",
    "supabase/migrations/20261205170133_courier_backend.sql",
    "supabase/migrations/20261205171254_courier_collection_privacy.sql",
    "supabase/migrations/20261205171928_courier_supporting_indexes.sql",
    "supabase/migrations/20261205173851_public_catalog_moderation.sql",
    "supabase/migrations/20261205181710_definer_access_boundaries.sql",
    "supabase/tests/courier_backend_permissions_flow_test.sql",
    "supabase/tests/merchant_commission_readonly_test.sql",
    "supabase/tests/public_catalog_moderation_test.sql",
    "supabase/tests/definer_access_boundaries_test.sql",
    "docs/CURRENT_STATUS.md",
    "docs/TEST_RESULTS.md",
    "docs/KNOWN_ISSUES.md",
    "docs/DESIGN_SYSTEM.md",
    "docs/gokeya/29-courier-backend.md",
    "docs/gokeya/30-portal-audit-repair.md",
    "docs/gokeya/31-catalog-and-definer-security-20261205.md",
    "docs/gokeya/32-full-regression-recovery-20261205.md",
    "docs/gokeya/33-plain-language-courier-commission-20261205.md",
    "docs/gokeya/courier-frontend-verification-20261205.md",
    # Real staging merchant -> courier -> customer delivery verification
    "web/customer-dashboard.js",
    "supabase/migrations/20261206011510_single_store_delivery_handoff.sql",
    "supabase/tests/delivery_handoff_integration_test.sql",
    "tool/delivery_journey_fixture.py",
    "tool/test_delivery_journey_staging.mjs",
    "tool/cleanup_delivery_journey_storage.mjs",
    "tool/test_customer_delivery_code.mjs",
    "docs/DATABASE_SCHEMA.md",
    "docs/gokeya/34-delivery-journey-verification-20261206.md",
    "tool/test_flutterwave_sandbox.mjs",
    "tool/test_flutterwave_handlers.mjs",
    "tool/test_release_credential_guards.py",
    "test/features/payments/domain/payment_models_test.dart",
    "docs/gokeya/35-flutterwave-sandbox-verification-20261206.md",
    # GitHub-informed provider, delivery-role and Auth-readiness continuation
    "web/auth.js",
    "supabase/functions/_shared/payment/flutterwave.ts",
    "supabase/functions/_shared/payment/money.ts",
    "supabase/functions/_shared/payment/types.ts",
    "supabase/functions/flutterwave-webhook/index.ts",
    "supabase/functions/reconcile-flutterwave-payments/index.ts",
    "supabase/functions/reconcile-flutterwave-refunds/index.ts",
    "tool/test_auth_resilience.mjs",
    "tool/test_auth_transport_browser.mjs",
    "tool/test_web_login.mjs",
    "tool/test_flutterwave_adapter_contract.mjs",
    "tool/test_delivery_role_contract.mjs",
    "docs/gokeya/36-product-readiness-review-20261206.md",
    "docs/gokeya/36a-payment-contract-review-20261206.md",
    "docs/gokeya/36b-delivery-role-integration-20261206.md",
    "docs/gokeya/36c-auth-browser-verification-20261206.md",
    # Guarded passkey/cart integration and the Help/existing-preview continuation
    "web/passkey-client.js",
    "web/cart-validation.js",
    "web/help-page.js",
    "web/functions/help.js",
    "tool/test_passkey_client.mjs",
    "tool/test_passkey_browser.mjs",
    "tool/test_cart_validation.mjs",
    "tool/test_help_page.mjs",
    "tool/test_storefront_ui_browser.mjs",
    "tool/prepare_pages_preview.mjs",
    "tool/verify_pages_preview.py",
    "docs/gokeya/39-medusa-passkey-integration-20261207.md",
    "docs/gokeya/40-help-guides-preview-readiness-20261207.md",
)

# Example configuration templates that must stay in the archive.
EXAMPLE_FILES = (
    ".env.example",
    ".env.json.example",
    "merchant-dashboard/.dev.vars.example",
)

# A value that contains one of these markers is documentation, not secret
# material. The list is intentionally written independently of the packager.
PLACEHOLDER_MARKERS = (
    "your_", "your-", "your.", "<", ">", "xxx", "changeme", "change_me",
    "replace", "placeholder", "example", "todo", "...", "dummy", "sample",
    "insert_", "insert-", "notreal", "not_real", "fake", "here", "abcdef",
)

# (pattern, label, capture group) — a match blocks only when the captured value
# is real secret material rather than a documented placeholder.
SECRET_PATTERNS = (
    (r"sb_secret_[A-Za-z0-9_\-]{20,}", "Supabase secret (sb_secret_) key", None),
    (r"\beyJ[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}", "JWT-shaped token", None),
    (r"-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----", "private-key block", None),
    (r"(?i)\bFLWSECK_(?:TEST|SECRET)[A-Za-z0-9_\-]{10,}", "Flutterwave secret/encryption key", None),
    (r"(?i)SUPABASE_SERVICE_ROLE_KEY\s*[=:]\s*[\"']?([^\s\"']{12,})", "service-role key assignment", 1),
    (r"(?i)SERVICE_ROLE_KEY\s*[=:]\s*[\"']?([^\s\"']{12,})", "service-role key assignment", 1),
    (r"(?i)FLUTTERWAVE_SECRET_KEY\s*[=:]\s*[\"']?([^\s\"']{12,})", "payment secret assignment", 1),
    (r"(?i)TURNSTILE_SECRET_KEY\s*[=:]\s*[\"']?([^\s\"']{12,})", "turnstile secret assignment", 1),
    (r"(?i)SMTP_PASSWORD\s*[=:]\s*[\"']?([^\s\"']{10,})", "smtp password assignment", 1),
)

CHECKS: list[tuple[str, bool, str]] = []


def is_placeholder(value: str) -> bool:
    lowered = str(value or "").strip().lower()
    if not lowered:
        return True
    return any(marker in lowered for marker in PLACEHOLDER_MARKERS)


def check(name: str, ok: bool, detail: str = "") -> None:
    CHECKS.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f" — {detail}" if detail else ""))


def main() -> int:
    archive_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_ARCHIVE
    if not archive_path.exists():
        print(f"The archive {archive_path} does not exist. Build it with tool/package_release.py.")
        return 1

    with zipfile.ZipFile(archive_path) as archive:
        names = archive.namelist()
        bad = archive.testzip()
        check("Zip CRC integrity (every entry readable)", bad is None, bad or "all entries readable")

        forbidden = [
            name
            for name in names
            if any(part in FORBIDDEN_SEGMENTS for part in Path(name).parts)
            or Path(name).name == ".dev.vars"
        ]
        check(
            "No forbidden path segment and no .dev.vars",
            not forbidden,
            ", ".join(forbidden[:5]) if forbidden else "none found",
        )

        if MANIFEST_NAME not in names:
            check("Manifest present", False, MANIFEST_NAME)
            return report()
        manifest = json.loads(archive.read(MANIFEST_NAME).decode())

        listed = manifest.get("files", [])
        archive_files = [name for name in names if name != MANIFEST_NAME]
        check(
            "Manifest file list matches the archive in both directions",
            sorted(listed) == sorted(archive_files),
            f"manifest {len(listed)} / archive {len(archive_files)}",
        )
        check(
            "Manifest file_count matches the listed files",
            manifest.get("file_count") == len(listed),
            f"file_count={manifest.get('file_count')} listed={len(listed)}",
        )
        check(
            "Manifest credential_scan result is PASS",
            (manifest.get("credential_scan") or {}).get("result") == "PASS",
            str((manifest.get("credential_scan") or {}).get("result")),
        )

        missing = [name for name in REQUIRED_FILES if name not in names]
        check(
            "All required project phases and payment code, migrations, rollbacks, tests and docs present",
            not missing,
            ", ".join(missing[:5]) if missing else f"{len(REQUIRED_FILES)} required files present",
        )
        empty = [
            name
            for name in REQUIRED_FILES
            if name in names and archive.getinfo(name).file_size == 0
        ]
        check("No required file is empty", not empty, ", ".join(empty[:5]) if empty else "none empty")

        missing_examples = [name for name in EXAMPLE_FILES if name not in names]
        check(
            "Example configuration templates present",
            not missing_examples,
            ", ".join(missing_examples) if missing_examples else ", ".join(EXAMPLE_FILES),
        )

        # Read every text entry once and scan the contents.
        blobs: dict[str, bytes] = {}
        for name in archive_files:
            try:
                blobs[name] = archive.read(name)
            except Exception:  # pragma: no cover - CRC check already covers this
                continue
        mismatched = []
        for name in archive_files:
            relative = Path(name)
            if relative.is_absolute() or ".." in relative.parts:
                mismatched.append(name)
                continue
            source = ROOT / relative
            if not source.is_file() or blobs.get(name) != source.read_bytes():
                mismatched.append(name)
        check(
            "Every archived source file matches current local bytes",
            not mismatched,
            ", ".join(mismatched[:5]) if mismatched else f"{len(archive_files)} files match",
        )
        text = "\n".join(
            data.decode("utf-8", "ignore")
            for name, data in blobs.items()
            if not name.endswith((".png", ".jpg", ".jpeg", ".webp", ".zip", ".woff", ".woff2"))
        )

        hits: dict[str, list[str]] = {}
        for pattern, label, group in SECRET_PATTERNS:
            for name, data in blobs.items():
                if name.endswith((".png", ".jpg", ".jpeg", ".webp", ".zip", ".woff", ".woff2")):
                    continue
                try:
                    content = data.decode("utf-8", "ignore")
                except Exception:
                    continue
                for match in re.finditer(pattern, content):
                    value = match.group(group) if group else match.group(0)
                    if group and is_placeholder(value):
                        continue
                    hits.setdefault(label, []).append(f"{name}: {match.group(0)[:60]}")

        for _, label, _ in SECRET_PATTERNS:
            found = hits.get(label, [])
            check(
                f"No {label} in the archive",
                not found,
                found[0] if found else "none found",
            )

        # The real local secret values must not appear anywhere. Only values
        # that are actually secret material are compared — the local URL and
        # the documented staging project id are not secrets.
        local_values: list[tuple[str, str]] = []
        for dev_vars in (
            ROOT / "web" / ".dev.vars",
            ROOT / "merchant-dashboard" / ".dev.vars",
        ):
            if dev_vars.exists():
                for line in dev_vars.read_text(encoding="utf-8", errors="ignore").splitlines():
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    key, value = line.split("=", 1)
                    key = key.strip()
                    value = value.strip().strip('"').strip("'")
                    if len(value) < 20:
                        continue
                    if not re.search(r"KEY|SECRET|PASSWORD|TOKEN", key, re.I):
                        continue
                    local_values.append((f"{dev_vars.name}:{key}", value))

        for label, value in local_values:
            check(
                f"The literal local secret value is absent ({label})",
                value not in text,
                "not present" if value not in text else "FOUND IN ARCHIVE",
            )

        mfa_secret_path = Path("/tmp/paxi_mfa_secret.json")
        if mfa_secret_path.exists():
            try:
                mfa = json.loads(mfa_secret_path.read_text(encoding="utf-8"))
                secret = str(mfa.get("secret") or mfa.get("totp_secret") or "")
            except Exception:
                secret = ""
            if secret:
                check(
                    "The literal staging MFA TOTP secret is absent",
                    secret not in text,
                    "not present" if secret not in text else "FOUND IN ARCHIVE",
                )
            else:
                check("The literal staging MFA TOTP secret is absent", True, "no secret file to compare")

    return report()


def report() -> int:
    passed = sum(1 for _, ok, _ in CHECKS if ok)
    total = len(CHECKS)
    print(f"\n{passed}/{total} independent package checks passed.")
    if passed != total:
        print("FAILED: the archive did not pass every independent check.")
        return 1
    print("The archive is verified independently of the packager.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
