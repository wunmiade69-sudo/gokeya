# 06 — Backend compatibility

- No Supabase project, table, column, RPC, bucket or auth setting was renamed.
- Existing Auth users, profiles, merchants, orders, payments, reviews, coupons, referrals, audit logs and storage objects were untouched.
- Payment reference prefix `PAXI-` preserved in DB normalisation and all four payment functions.
- RLS, MFA/AAL2 gates, merchant/product approval and stock reservation logic unchanged.
- Additive migrations 0040/0041 applied to staging only. No production database change.
- 58/58 three-account action audit passed after rebrand (staging).
