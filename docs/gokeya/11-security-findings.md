# 11 — Security findings

## Preserved controls
RLS on all public tables; SECURITY DEFINER RPCs with explicit grants; MFA/AAL2 on privileged RPCs; column-level protection of delivery OTP fields; private identity evidence bucket; payment webhook signature + idempotency; audit events.

## Findings observed during audit (pre-existing, not introduced by rebrand)
- Severity medium: `generate_referral_code` granted to authenticated with no ownership check on referrer parameters. → **Fixed on staging** by migration `0042_phase1_security_hardening` (see `24-phase1-security-remediation.md`); production application awaits owner approval.
- Severity medium: `log_location_access` granted to authenticated with arbitrary resource IDs. → **Fixed on staging** by migration `0042_phase1_security_hardening`.
- Severity medium: `lookup_public_order` anon-callable with no DB rate limit. → **Fixed on staging** by migration `0042_phase1_security_hardening` (240/min per client, 20/min per order reference).
- Severity low: two refund functions use an undefined `stock_quantity` identifier; `refund-flutterwave` reads `order.order_id` not selected. — **Still open.**
- Severity low: `send-notification` templates scoping condition may apply merchant templates broadly. — **Still open.**
- Severity low: `0014` default-privilege hardening applies only to objects created by `postgres`. — **Still open.**

The rebrand changed none of these. The three medium findings were fixed later, in a separate,
owner-approved phase (Phase 1) with a dedicated SQL regression suite. The low-severity items
remain open and are tracked in `../../docs/KNOWN_ISSUES.md`.
