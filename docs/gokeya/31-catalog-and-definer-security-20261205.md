# Catalog and function-access security recovery — 5 December 2026

## Outcome and scope

The public catalog moderation repair was recovered and independently checked;
targeted function-access hardening was then applied to **staging only** at
`https://ychrpqszowkdaywtfmca.supabase.co`. There was no production deployment,
provider activation, payout, DNS change or unrelated connection change.

Recorded migrations:

- `20261205173851_public_catalog_moderation.sql`: approval predicates on the
  single-product, storefront and sitemap RPCs.
- `20261205181710_definer_access_boundaries.sql`: targeted grants and six
  fail-closed function-body changes; no persistent business-row migration.

The latter local migration is byte-identical to the reviewed applied draft:
SHA-256 `303c8b8186a310ab4bd347872a1af5ad9d51a006216b15edcffd400f52c335d9`.
All original 53 function signatures and owners were preserved. This is a focused
review of the original anonymously executable definers, **not a complete audit**
of authenticated-only functions, payments, RLS, providers or production readiness.

## Reproduced problems and surgical repairs

| Surface | Reproduced issue / review finding | Applied boundary |
|---|---|---|
| Product/storefront/sitemap reads | Unapproved products could bypass moderation through three catalog RPCs; original regression was 2187/2241, with 54 failures. | Preserve existing response shapes and require product approval on these paths. All three deployed definitions match the local migration after whitespace normalization. |
| Private order finance and receipt | Anonymous NULL-valued authorization expressions could bypass an `IF NOT (...)` refusal. The corrected synthetic diagnostic reproduced private receipt disclosure. | Test the permission expression with `IS NOT TRUE`; revoke anonymous direct execution while preserving ownership/MFA checks for account callers. |
| Merchant order transition | Missing subject could bypass a NULL-sensitive owner comparison. | Explicit missing-subject refusal and `IS DISTINCT FROM` ownership comparison; account-only direct execution. |
| Referral-code delegation | A missing-AAL staff predicate could yield NULL privilege state. | Coalesce staff privilege to false; preserve own-account and MFA-authorized delegation. |
| Hidden inventory | Public availability exposed inventory for an unlisted product. | Require public listing or authoritative merchant-owner/staff/service access. |
| Hidden ratings | Public rating aggregate exposed an unlisted product's reviews. | Restrict public aggregate rows to publicly listed products. |
| Internal mutation helpers | Direct anonymous execution included reproduced stock changes and webhook-deduplication writes; other internal functions had overly broad grants. | Remove PUBLIC/anon/authenticated execution from 14 internal helpers and two trigger functions; retain service execution and guarded definer-wrapper calls. |
| Account operations | Public execution was unnecessary even for functions already refusing unauthenticated callers. | Remove PUBLIC/anon execution from 18 account operations; retain authenticated/service execution and body guards. |

The historical diagnostic matched **27/27 expected observations** after fixing
its uppercase reference fixture. Matching a reproduced vulnerability was a
diagnostic result, not security acceptance. Globally scoped cleanup and
notification-claim functions were not invoked with privilege during diagnostics.

## Disposition of all 53 original anonymous definers

The exact signature/grant matrix is in
`/tmp/opencode/gokeya-public-catalog-security-20261205/independent-recovery-verification.json`
under `warningReview`, and in the 53-signature inventory in
`supabase/tests/definer_access_boundaries_test.sql`. Names below have their
existing overloads/signatures preserved; the inventory is the exact reference.

### Internal helpers and triggers — 16

Direct client execution removed; service execution retained. The two trigger
functions still run through their native triggers, not as client RPCs.

| Function | Disposition |
|---|---|
| `_on_order_paid_issue_otp` | Trigger; no direct client execution |
| `check_and_mark_webhook_processed` | Internal webhook deduplication |
| `claim_notifications_for_delivery` | Internal notification worker |
| `cleanup_expired_identity_evidence` | Internal retention cleanup |
| `cleanup_expired_stock_reservations` | Internal stock cleanup |
| `closure_placeholder_password` | Internal account-closure helper |
| `confirm_stock_reservation` | Internal stock mutation |
| `create_referral_attribution` | Internal attribution mutation |
| `protect_profile_protected_fields` | Trigger; no direct client execution |
| `qualify_referral_attribution` | Internal referral qualification |
| `record_notification_delivery` | Internal delivery logging |
| `redeem_coupon` | Internal coupon mutation |
| `release_coupon_redemption` | Internal coupon mutation |
| `release_stock_reservation` | Internal stock mutation |
| `reserve_stock` | Internal stock mutation |
| `reverse_referral_commission` | Internal referral reversal |

### Account operations — 18

Authenticated/service direct execution retained; anonymous execution removed.
Function ownership, role and MFA checks remain authoritative.

| Function | Existing access model retained |
|---|---|
| `admin_override_delivery` | Authorized MFA staff override |
| `admin_review_product` | Authorized staff product review |
| `admin_review_referral_commission` | Authorized staff commission review |
| `approve_referral_commission` | Authorized MFA finance operation |
| `claim_username` | Signed-in account operation |
| `customer_get_delivery_otp` | Customer-owned order |
| `ensure_customer_profile` | Signed-in account profile |
| `generate_referral_code` | Own account/store or authorized MFA delegation |
| `get_merchant_financial_summary` | Authoritative ownership/staff checks |
| `get_order_financial_summary` | Customer/merchant ownership or authorized staff |
| `get_order_receipt` | Customer/merchant ownership or authorized staff |
| `merchant_advance_order` | Authoritative merchant ownership |
| `merchant_confirm_delivery_otp` | Merchant ownership and existing OTP rules |
| `merchant_regenerate_delivery_otp` | Existing merchant/OTP rules |
| `merchant_submit_product` | Merchant-owned product |
| `pay_referral_commission` | Authorized MFA finance operation |
| `reject_referral_commission` | Authorized MFA finance operation |
| `set_identity_evidence_retention` | Authorized KYC reviewer |

### Intentional public APIs/helpers — 19

Their prior public grants were preserved. Public reachability is intentional,
not permission to return arbitrary private data or to mutate internal state.

| Function | Intended public purpose |
|---|---|
| `check_username_available` | Registration availability |
| `get_available_payment_methods` | Public checkout configuration |
| `get_financial_rules` | Existing public fee rules |
| `get_order_payment_status` | Existing checked guest payment status |
| `get_product_availability` | Listed inventory; owner/staff/service exception |
| `get_public_catalog` | Moderated catalog |
| `get_public_order_receipt` | Existing checked guest receipt |
| `get_public_product` | Moderated single-product read |
| `get_public_sitemap_entries` | Moderated public discovery |
| `get_public_storefront` | Moderated storefront |
| `is_approved_merchant` | Existing public/RLS predicate |
| `is_publicly_listed_product` | Existing public/RLS predicate |
| `lookup_public_order` | Existing reference/phone lookup; no GPS grant |
| `order_belongs_to_customer` | Existing subject-aware ownership/RLS predicate |
| `order_belongs_to_merchant` | Existing subject-aware ownership/RLS predicate |
| `owns_merchant` | Existing subject-aware ownership/RLS predicate |
| `public_product_rating` | Listed-product review aggregate |
| `search_public_catalog` | Moderated catalog search |
| `validate_coupon` | Existing public checkout validation |

Five public APIs already omitted a direct service-role grant; that baseline was
preserved rather than broadened for a test: `get_public_catalog`,
`get_public_product`, `get_public_sitemap_entries`, `get_public_storefront` and
`lookup_public_order`.

## Executed acceptance and retained failures

Evidence root: `/tmp/opencode/gokeya-public-catalog-security-20261205/`.

| Check | Verified result | Evidence / boundary |
|---|---|---|
| Original catalog regression | **2187/2241; FAIL** | `evidence-regression-before.json`; 54 failures retained. |
| Catalog after repair | **2241/2241 PASS** | `evidence-regression-after.json`; fresh post-hardening rerun in `evidence-catalog-fresh-regression.json`. |
| Initial anonymous diagnostic | **1 mismatch; retained** | `evidence-recovery-anon-diagnostic.json`; receipt fixture used a lowercase UUID reference. |
| Corrected pre-change diagnostic | **27 matched observations** | `evidence-anon-corrected-before.json`; includes reproduced receipt disclosure; not post-fix acceptance. |
| Initial boundary preflight | **223/228; FAIL** | `evidence-definer-preflight.json`; five incorrect service-grant expectations, not five new application defects. |
| Corrected rollback preflight | **228/228 PASS** | `evidence-definer-preflight-v2.json`; migration DDL and synthetic fixtures rolled back together. |
| Applied boundary regression | **228/228 PASS** | `evidence-definer-after-regression.json`; actual SQL role switching, NULL/missing-sub/MFA/ownership checks, hidden reads and selected service mutation compatibility; whole transaction rolled back. |
| Fresh courier backend | **150/150 PASS** | `evidence-fresh-courier_backend_permissions_flow_test.json`; rollback-only role/permission/flow tests. |
| Fresh security / visibility regressions | **All PASS** | `evidence-fresh-0042_security_hardening_test.json`: 10 checks plus cleanup; `evidence-fresh-0046_public_read_visibility_test.json`: 16 plus cleanup. |
| Fresh payment SQL regressions | **All PASS** | `0049`: 47 result rows plus cleanup; `0058`: 25 grouped rows plus 3 cleanup proofs. Database simulations, not provider-hosted round trips. |
| Independent recovery artifact validation | **207/207 PASS** | `verify_recovered_evidence.py` and `independent-recovery-verification.json`; exact changed-body set, owners/signatures/grants, migration identity, retained failures, cleanup and courier capture geometry. Not another live test execution. |

Post-test verification found zero new `dab-`, `atri-` or `cmod-` fixture
users/stores/products and zero corresponding webhook fixtures. Payment providers
remained disabled. See `evidence-definer-post-cleanup.json`.

Baseline for the full frontend regression:

- Public function definition/grant/owner fingerprint:
  `fcebc4bd47bfb49f399092e467782e42`.
- Public/storage policy fingerprint: `b2ee6a656b4132dbfdde39f217a23c1e`.

The full 22-suite regression is separate evidence at
`/tmp/opencode/gokeya-full-regression-20261205/`. It completed at **19:04:11 UTC**
with **20 PASS / 2 FAIL**, exit 1; 308 frozen source files stayed unchanged.
This is not a release pass. Subsequent read-timeout recovery and verification
are covered in report 32. Before the run, only existing
synthetic audit fixtures were reset, using `reset-fixtures-preserve-audit.sql`:
both broad audit-event deletion statements were removed. No audit history was
deleted. The post-run backend and policy fingerprints matched this baseline;
see `evidence-full-regression-backend-after.json`. The release rebuild remains due.

## Post-hardening advisor refresh and remaining security work

Primary staging identity was verified again before the successful advisor read
at **18:46:02 UTC on 5 December 2026**. Security, performance and health check
coverage all reported complete. The previous `ECONNRESET` attempt failed before
an advisor call; it is not represented as clean coverage.

| Advisor check | Count after hardening | Interpretation / remaining work |
|---|---:|---|
| Anonymous executable definers | 19 | Reduced from 53; the 19 intended public entries above remain flagged by the structural linter. |
| Authenticated executable definers | 77 | Reduced from 92; broader authenticated-only review remains. Count is not a vulnerability count. |
| Leaked-password protection disabled | 1 | Unresolved Auth configuration/owner gate. |
| RLS init-plan | 57 | Unresolved performance review. |
| Multiple permissive policies | 37 | Unresolved policy/performance review. |
| RLS enabled, no policy | 1 | `reserved_usernames`; inspect intended mediated access before any grant/policy change. No blanket access was added. |
| Unindexed foreign keys | 71 | Performance assessment remains; no blanket index migration. |
| Unused indexes | 17 | Workload review remains; no indexes dropped. |

Raw result and official remediation URLs are retained in
`evidence-definer-after-issues.json`. No zero-warning or complete-security claim
is made. Operational GPS-retention scheduling, actual Storage/KYC/device tests,
true concurrent-session integration, external provider verification and Android
execution remain the gates documented in the courier and canonical reports.
