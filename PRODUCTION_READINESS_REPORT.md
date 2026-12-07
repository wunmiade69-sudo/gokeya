# PAXI Commerce — Production Readiness Report

**Date:** 2026-11-27
**Scope:** Purple rebrand + authentication + profile/support implementation across website, merchant dashboard and Flutter source.
**Disposition:** **NO-GO for paid advertising and live payments.** Functional product work is complete and staged; owner credentials, legal content and Flutter build tooling remain outstanding.

---

## 1. What was implemented in this phase

### Unified purple identity (website + dashboard + Flutter)
- Purple tokens: `#6D28D9` primary, `#4C1D95` deep, `#8B5CF6` secondary, `#EDE9FE` soft, `#FAF8FF` light, `#171124` dark, `#211A30` dark surface.
- New logo set: `web/assets/paxi-mark.svg`, `paxi-logo.svg`, `paxi-hero.svg`, `favicon.svg` (recoloured to violet, same recognisable P monogram).
- Website CSS fully converted (central tokens + all hardcoded values); merchant dashboard CSS converted; stale Manrope references replaced with Sora.
- Flutter `AppTheme` rewritten with the same violet palette, Sora/Inter typography, component themes, page transitions, and motion durations.
- `web/DESIGN_SYSTEM.md` updated as the single source of truth.

### Website authentication (`web/auth.js` + `web/app.js`)
- Email + password registration with client validation, password visibility, confirm password, terms acknowledgement, username availability pre-check.
- Email + password login with friendly errors and session persistence.
- Google sign-in via Supabase supported `/auth/v1/authorize?provider=google` OAuth flow with implicit-callback handling, session establishment and existing-account handling.
- Forgot password / reset password screens.
- First-login username setup onboarding via `claim_username` RPC.
- Customer account: profile edit, display name, phone, avatar upload, password/security, session management, sign out, order tracking link, support link.
- `/support`: clickable `mailto:paxisupport@gmail.com` plus a real backend support-ticket form (no fake system).
- Auth-aware header (sign in / create account / account menu).
- Legal routes remain explicit placeholders (per owner instruction not to draft legal documents).

### Flutter application
- **Auth:** `AuthRepository` now supports password sign-up/sign-in, password reset/change, native Google sign-in via `google_sign_in` + `signInWithIdToken`, legacy OTP kept for compatibility.
- **Validation:** shared `AuthValidators` (username format, reserved names, email, password).
- **Screens added:** `LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `UsernameSetupPage`, `AccountPage`, `SupportPage`.
- **Navigation:** router updated with new public/protected route rules; merchant dashboard now reachable from Home (previous orphaned screen fixed); 404 handling added.
- **Motion:** `PaxiEntrance` (AnimationController), `AnimatedSwitcher` bottom-nav shell, Hero logo transitions, implicit buttons, reduced-motion friendly.
- **Dependencies:** `google_sign_in ^6.2.1` added; Dart SDK constraint corrected to `>=3.5.0`.
- **Support:** `paxisupport@gmail.com` used consistently in Flutter.

### Supabase (staging project `ychrpqszowkdaywtfmca`)
- Migration **0029_customer_profile_and_support** applied after explicit owner approval:
  - case-insensitive unique usernames (`username_key`), reserved usernames table, `check_username_available`, `claim_username`, `ensure_customer_profile` RPCs.
  - protected-field trigger on `user_profiles`.
  - avatars bucket with owner-only write policies.
  - `support_tickets` table with ownership-scoped RLS.
- Verified: reserved name rejected, available name accepted; table present.
- Project now has 29 migrations and 7 active Edge Functions.

### Merchant dashboard
- Production `/api/config` Pages Function added (previously missing).
- Fixed auth to store and reuse the user access token (previously anon-key-only, so RLS requests could not work).
- Removed dead `get_public_storefront` call; purple styling and auth links updated.

---

## 2. Verification performed

| Check | Result |
|---|---|
| `node --check` on all web JS (`app.js`, `auth.js`, dashboard `app.js`) | PASS |
| `node tool/website_smoke_test.mjs` | PASS |
| `npm run build:functions` (Wrangler 4.168.0) | PASS |
| Local server `http://localhost:8788` routes (`/`, `/login`, `/register`, `/support`, `/account`, assets, `/auth.js`) | HTTP 200 |
| Supabase migration 0029 applied + RPC behaviour verified | PASS |
| Migration count / Edge Function status | 29 migrations, 7 ACTIVE functions |
| Complete source zip saved to `/sdcard/Download/paxi-commerce-complete.zip` | 99MB, integrity verified |
| Purple palette grep (no residual green tokens) | PASS |
| Google documentation reviewed (official Supabase docs, 2026-11-27) | Done |

---

## 3. Deliverables status

| # | Deliverable | Status |
|---|---|---|
| 1 | Redesigned purple website | Done |
| 2 | Redesigned purple Flutter APK | Source done; **APK not built** (no Flutter SDK / android runner in environment) |
| 3 | Unified design system | Done (`DESIGN_SYSTEM.md`, `AppTheme`) |
| 4 | Complete email signup and login | Done (website + Flutter) |
| 5 | Google sign-in website + Android | Code implemented; **credentials/dashboard config pending** |
| 6 | Username and profile system | Done + migration applied |
| 7 | Password recovery | Done |
| 8 | Support with `paxisupport@gmail.com` | Done |
| 9 | Improved merchant/customer dashboards | Done |
| 10 | Improved shopping experience | Preserved + auth/profile integration |
| 11 | Coupon and referral features | Previously implemented, preserved |
| 12 | Supabase migrations and security changes | 0029 applied; documented |
| 13 | Automated tests | Added `test/auth_validation_test.dart`; cannot run without Flutter |
| 14 | Updated Android build | **Blocked** — no Flutter SDK, no `android/` runner |
| 15 | Updated website build | PASS |
| 16 | Visual comparison/review | Purple consistency verified programmatically |
| 17 | Remaining blockers | Listed below |
| 18 | Deferred legal checklist | `POST_LAUNCH_LEGAL_REQUIREMENTS.md` |

---

## 4. Remaining blockers (owner / environment)

1. **Google OAuth credentials** — Web + Android client IDs/secrets not supplied. Exact setup in `GOOGLE_OAUTH_SETUP.md`. Do not invent credentials.
2. **Supabase Google provider** — must be enabled and redirect URLs confirmed (`https://<production-domain>/account`, `com.paxi.commerce://login-callback`).
3. **Flutter SDK / Android runner** — `flutter` and `dart` are not installed, and `android/`/`ios/` directories are absent. Cannot run `flutter analyze`, `flutter test`, or build an APK in this environment. This must be done on a Flutter-enabled machine; generate platform runners first.
4. **Legal content** — deferred by owner; see `POST_LAUNCH_LEGAL_REQUIREMENTS.md`. Keep NO-GO for ads.
5. **Secrets** — Edge Function secrets (Flutterwave, Turnstile, notification worker, webhook hash) still need configuration in the Supabase dashboard.
6. **Pilot data** — no approved merchant/products in staging; shopping flow cannot be exercised end-to-end with real data.
7. **E2E tests** — browser/device journeys and Flutter widget tests not run.

---

## 5. Go-live rule

Change disposition to **GO** only after: Google OAuth configured and tested, Flutter APK built and tested on Android, legal content approved, secrets configured, pilot merchant/products live, payment sandbox tests passed, and daily operations owner assigned. Do not mark a gate passed solely because source code exists.
