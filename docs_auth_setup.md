# Authentication setup checklist

## Supabase Auth

1. In Supabase Auth, enable email OTP / magic-code sign-in.
2. Configure the approved SMTP provider and sender identity. The Flutter app never connects to SMTP directly.
3. Set the email OTP template to include the short-lived code variable supported by the configured Supabase Auth version.
4. Configure the allowed redirect URLs for local, staging, and production app/web environments.
5. Enable rate limits for email OTP requests and verification attempts.

## Database

Apply `supabase/migrations/0001_auth_profiles.sql` through the Supabase migration workflow. Before production, review the trigger, RLS policies, username uniqueness behavior, and admin-only access policies with the backend owner.

## Account flow

- Registration collects full name, phone number, Gmail/email, and username.
- Supabase Auth sends the verification code through configured SMTP.
- The client calls `verifyOTP` and receives a Supabase session.
- The database trigger upserts the protected `user_profiles` row.
- Authentication does not grant merchant selling permission; manual KYC and merchant approval remain separate server-side gates.
