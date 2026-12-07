# Post-Launch Legal Requirements (DEFERRED)

**Status: DEFERRED BY OWNER INSTRUCTION.**

The owner explicitly directed that application functionality be completed first.
No legal documents have been drafted in this phase. This checklist records what
must be supplied or approved before any paid advertising or live-money launch.
Do not mark the platform ready for paid traffic while these remain outstanding.

## Documents required (owner-approved content only)

- [ ] Privacy policy — data collected, purposes, retention, processors (Supabase, Flutterwave, Cloudflare, email/WhatsApp providers), contact address.
- [ ] Terms of service — merchant/customer rights and obligations, acceptable use, dispute handling.
- [ ] Cookie/analytics notice — consistent with the consent banner implementation.
- [ ] Shipping and delivery policy — delivery zones, timeframes, pickup rules.
- [ ] Refund and returns policy — eligibility, process, timelines, who bears cost.
- [ ] Commission/referral terms — when commissions are pending, eligible, approved, reversed.
- [ ] Acceptable-use and prohibited-products policy for merchants.

## Identity and contact details required

- [ ] Registered business name and legal entity.
- [ ] Registered address.
- [ ] Data protection contact (if applicable).
- [ ] Verified support channels. The functional support address used in code is **paxisupport@gmail.com** (mailto link and support ticket form); confirm this is the approved public inbox.

## Where placeholders remain in the application

- `web/app.js` — `/privacy`, `/terms`, `/shipping-returns` render explicit placeholder notices (intentionally not legal text).
- `web/index.html` and `web/functions/_shared/ssr.js` — footer links point to those placeholder routes.
- `merchant-dashboard/app.js` — support note references `paxisupport@gmail.com`.
- Flutter `SupportPage` — uses `paxisupport@gmail.com` and a real backend ticket form (no fake ticket system).

## Rule

The functional application may be completed and staged. The disposition must
remain **NO-GO for paid advertising and live payments** until the owner supplies
approved legal copy and the support identity is confirmed.
