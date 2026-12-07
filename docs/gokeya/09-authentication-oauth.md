# 09 — Authentication and OAuth

- Customer `/login`, merchant `/merchant/login`, admin `/admin/login`: rebranded screens, unchanged Supabase Auth flows.
- After login the header shows the account email; no "Sign in"/"Create account" links (verified in screenshots).
- Admin login still requires backend `is_staff` and JWT `aal === 'aal2'`; no client-side MFA is fabricated.
- Google sign-in code paths preserved; no client IDs/secrets configured, so end-to-end Google auth is **blocked / not tested**.
- Deep-link scheme `com.paxi.commerce://login-callback` preserved intentionally.
- Tests: auth API 18/18, web login PASS, guest-to-account 4/4, three-account audit 58/58.
