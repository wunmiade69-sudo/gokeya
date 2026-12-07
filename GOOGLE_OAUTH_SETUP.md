# Google Sign-In — Implementation Status and Outstanding Configuration

## What has been implemented

### Website (`web/`)
- Uses the Supabase Auth REST endpoint `/auth/v1/authorize?provider=google&redirect_to=...` — the supported Supabase Google OAuth flow.
- Handles the implicit-flow callback (tokens in URL hash), persists the session, refreshes it, and establishes the Supabase user session locally.
- Handles existing accounts through Supabase account linking (same email identity), does not create duplicate users.
- Verifies email confirmation status from the Supabase user before treating the session as verified.
- Sign-in buttons on `/login` and `/register`.

### Flutter Android (`lib/`)
- Uses `google_sign_in` package with `GoogleSignIn.instance.initialize(serverClientId: ...)` and `supabase.auth.signInWithIdToken(provider: OAuthProvider.google, ...)` — the currently documented native approach.
- Handles cancellation, missing ID token, and friendly errors.
- No client secret is stored in the app. Only the **public** Web Client ID and (optionally) iOS Client ID are passed via dart defines.

## Credentials that are NOT available (owner action required)

No Google OAuth client IDs or secrets were supplied, so no credentials were invented.
The code is ready; the dashboard configuration and redirect allowlist are pending.

### Step 1 — Google Cloud / Google Auth Platform
1. Open https://console.cloud.google.com/ and create/select a project.
2. In **Google Auth Platform** (https://console.cloud.google.com/auth/overview):
   - Configure **Audience** (who may sign in).
   - Configure **Data Access (Scopes)**: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Do not add sensitive scopes.
   - Configure **Branding** with the approved PAXI name/logo; submit verification if required.
3. Create OAuth clients under **Clients** (https://console.cloud.google.com/auth/clients):
   - **Web application** client for the website.
     - Authorized JavaScript origins: the exact website origin (and `http://localhost:8788` only for local development).
     - Authorized redirect URI: copy from the Supabase Google provider page (see Step 2).
   - **Android** client for the Flutter app.
     - Provide the app package name and the SHA-1 certificate of the signing key used for the release APK (and a separate SHA-1 for debug builds if testing locally).
   - (Optional) **iOS** client if an iOS build is planned.

### Step 2 — Supabase project (staging `ychrpqszowkdaywtfmca`)
1. Dashboard → **Authentication → Providers → Google**.
2. Enable the provider.
3. Enter the **Web Client ID** and **Client Secret** from Step 1.
4. Under **Client IDs**, add all client IDs comma-separated, with the Web Client ID first.
5. Copy the displayed **Callback URL** and add it to the Web client's Authorized redirect URIs in Google.
6. Do **not** enable "Skip nonce check" unless a client cannot handle nonce verification. The Flutter implementation supplies an ID token obtained from Google's native flow; if nonce mismatch occurs, reassess with the official Flutter guidance.

### Step 3 — Redirect URLs (only after confirming the real domain/package)
Dashboard → **Authentication → URL Configuration**:
- Site URL: the confirmed production website origin (not yet supplied).
- Additional Redirect URLs:
  - `https://<confirmed-domain>/account`
  - `http://localhost:8788/account` (development only)
  - `com.paxi.commerce://login-callback` (Android deep link)
- Do not add URLs for domains or package identifiers that have not been confirmed by the owner.

### Step 4 — Flutter Android deep link
Add to `android/app/src/main/AndroidManifest.xml` inside the Main Activity (when the Android runner is generated):
```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="com.paxi.commerce" android:host="login-callback" />
</intent-filter>
```

### Step 5 — Build defines (never commit real values)
```bash
flutter run --dart-define-from-file=.env.json
```
`.env.json` keys:
```json
{
  "SUPABASE_URL": "https://<project>.supabase.co",
  "SUPABASE_ANON_KEY": "<public anon/publishable key>",
  "GOOGLE_WEB_CLIENT_ID": "<web client id from Google>",
  "GOOGLE_IOS_CLIENT_ID": "",
  "AUTH_REDIRECT_SCHEME": "com.paxi.commerce",
  "AUTH_REDIRECT_HOST": "login-callback"
}
```

## Verification checklist after credentials are supplied

- [ ] Website: Google button initiates redirect to Google consent screen.
- [ ] Website: callback returns to `/account` with an established session.
- [ ] Existing Google email account links to the existing Supabase user (no duplicate).
- [ ] Flutter: native Google sheet opens, returns ID token, Supabase session established.
- [ ] Unverified email is not treated as verified.
- [ ] Cancellation shows a friendly message.

Reference: https://supabase.com/docs/guides/auth/social-sign-in/auth-google and
https://supabase.com/docs/guides/auth/native-mobile-deep-linking ( reviewed 2026-11-27 ).
