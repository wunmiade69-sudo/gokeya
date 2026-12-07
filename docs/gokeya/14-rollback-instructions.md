# 14 — Rollback instructions

- **Migrations:** 0040 rollback = revoke privileges and `drop table public.gokeya_branding`; 0041 rollback = restore titles and recreate the old function from migration 0011 (both documented in the migration headers). Apply only after owner approval.
- **Source:** restore the pre-rebrand package `/sdcard/Download/paxi-commerce-complete.zip` (PAXI build) if a source rollback is required.
- **Assets:** GOKEYA assets are new files; removing them does not delete legacy assets. Favicons can be restored from the legacy package.
- **Staging fixtures:** `supabase/tests/reset_audit_fixtures.sql` and `cleanup_staging_test_data.sql` exist for test data only.
- **Payment migrations:** migrations `0049`–`0063` have manual scripts in `supabase/rollbacks/`. They have **not** been executed. Read each script and the migration history carefully before an owner-approved rollback; a rollback can remove payment capabilities and is not a routine test cleanup. `0063_payment_status_pending_intent.rollback.sql` restores the prior status-function behavior, including its pending-intent display defect.
- **Production:** no production changes were made, so no production rollback is currently required.
