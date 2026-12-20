# GOKEYA security review checklist

Record pass/fail/blocked/not-applicable with file locations and executed evidence; unchecked items are not passes.

## Trust boundaries

- Caller/session independently verified; suspended/deleted/stale sessions handled according to the actual contract.
- Roles/capabilities and staff AAL2 enforced server-side; no client role or user-editable JWT metadata trusted.
- Ownership checked for customer, merchant suborder/line, courier assignment and staff action; same-parent cross-merchant cases included.
- Supabase grants, RLS, views, function EXECUTE/search_path/definer privileges and Storage access reviewed together.
- Approved environment/project verified before any separately authorized remote operation; no substitute connector or implicit remote DSN.

## Inputs, outputs and secrets

- Strict type/size/enum validation, URL allowlists, parameterized SQL, escaped output and validated uploads.
- No keys/tokens/passwords/OTPs/MFA/signing material or private payloads in client code, logs, fixtures, screenshots, skill files or Git history.
- Untrusted catalogue/model/log content cannot grant tools, change policy, select endpoints or inject HTML/SQL/code.
- Request/usage limits, concurrency, idempotency, retry bounds, cancellation, expiry and safe error messages tested.

## Business effects and privacy

- Existing commission base, processing-fee bearer, separate delivery, merchant suborders and verified payment/refund/delivery transitions preserved.
- 48-hour eligibility does not move money; no unauthorized escrow/custody, live activation or autonomous financial action.
- Consent, purpose limitation, minimization, access restrictions, retention/deletion and revocation defined and tested where applicable.
- Private KYC/location data scoped, signed URLs expire, logs redact sensitive fields, stale/revoked location is hidden.
- All AI keys remain server-side; mock-only egress denial, budget reservations, kill state, no paid fallback and approval replay controls tested.

## Evidence and decision

- Include adversarial/negative tests and meaningful behavior assertions, not just source-string checks.
- Identify what mocks/static tests cannot prove: live RLS/grants, hosted policy, native permissions, provider capability and real operational retention.
- List findings by severity, preconditions, impact and remediation. Do not claim a live exploit without demonstrating it in an authorized environment.
- Resolve Critical/Required findings or document the appropriate owner decision and remaining acceptance block. Security review cannot be silently skipped because a companion skill or tool is missing.
