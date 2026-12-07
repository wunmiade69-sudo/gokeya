# PAXI Commerce — UI corrections, full-role audit & completion report (Part 2)

## A. Human-style visual and interaction corrections

| Requirement | Previous state | Files changed / created | Tests |
|---|---|---|---|
| Real swipe-first carousel | Synthetic pointer events passed but a real finger swipe did not slide — Chromium implicit pointer capture fired `lostpointercapture` mid-swipe, restoring snap and cancelling the drag | `web/market-carousel.js` — removed explicit `setPointerCapture`, added axis lock and non-passive `touchmove` with `preventDefault()` only for horizontal intent; `tool/test_carousel_human.mjs` | **9/9 PASS** with real CDP `Input.dispatchTouchEvent`, `Input.dispatchMouseEvent` drag and `mouseWheel` deltaX; vertical swipes still scroll the page; taps navigate, drags do not |
| Guest browse → order requires account | Checkout was open to guests and the generic `?next=` handler could loop | `web/app.js`, `web/auth.js` — validated `safeDestination()`, checkout intent, login/register/OAuth `next` handling, profile prefill, `customer_user_id` on payment, cross-tab storage sync | `tool/test_guest_to_account.mjs` **4/4 PASS** |
| Typography, all screen sizes, footer | Small labels, cramped very-small screens, footer link problems | `web/styles.css`, `web/index.html`, `web/functions/_shared/ssr.js` — font stacks, ≥11px labels, mobile footer grid, ≤360px rules | `tool/test_responsive_human.mjs` **PASS** at 1440, 1280, 820, 390, 375, 360 and 320px; all six footer links open real content |
| "Shop with Peace" logo | Plain PAXI mark | NEW `web/assets/brand/paxi-peace.svg` + compact variant, generator updated; applied in header, footer and auth card | Verified in all shells and viewports |
| Merchant link active | Footer pointed to `/merchant` info page | Footer now points to `/merchant/login` in static and SSR shells | Responsive test opens it successfully |
| Real product images + descriptions | Labelled test products had no image or generic description | Staging fixtures updated with licensed local WebP category photography and honest descriptions (explicitly marked as staging demonstrations, not merchant photos) | `tool/test_human_browse.mjs` PASS — search "appliances" shows truthful empty state; "test" finds real fixtures; product page renders real image, title, price |
| Same-origin image URL bug | `assetUrl()` rejected `/assets/...` on `http://` origins, so product photos were blank locally | `web/app.js` — allow same-origin http/https and remote https only | Product detail now shows the licensed image |

## B. Three-account role audit

`tool/test_all_accounts.mjs` — **58/58 PASS** (see `STAGING_TEST_ACCOUNTS.md`).
`tool/test_portal_ui_actions.mjs` — **6/6 PASS** for all three dashboards.
Real accounts: customer, approved merchant, MFA-enrolled Super Admin (AAL2).

Two genuine backend bugs were found and fixed with approved additive migrations:
- `0037_staff_super_admin_fix.sql` — `is_staff(role)` excluded `super_admin` from role-scoped checks.
- `0038_staff_role_rpc_grant.sql` — staff-role assignment was service-role-only.

A third bug was found in this round:
- `merchant-dashboard/app.js` `getSession()` returned the raw user object while `handleRoute()` checked `session.user`, so any full page reload logged the merchant out. Fixed; `tool/test_merchant_flow.mjs` now **19/19 PASS**.

## C. Reviews & ratings

- NEW `web/product-reviews.js`, `web/product-reviews.css`, migration `0039_reviews_ratings.sql` (applied to staging).
- Server-side eligibility: only a delivered purchase may be reviewed; one review per user/product; pending moderation; admin moderation requires staff + AAL2 and writes audit events.
- Public aggregate RPC is truthful (approved reviews only, no fabricated ratings).
- Customer dashboard gained a Reviews section; product pages mount a ratings block; admin moderation available at `/admin/reviews`; routes wired in `web/app.js`.
- `tool/test_reviews_ui.mjs` PASS — product block, customer workspace and admin workspace all load with real accounts.

## D. Merchant workspace

`merchant-dashboard/` — hamburger drawer, full Settings section with real save via `merchant_update_fulfilment_settings`, reliable product-review link, correct unapproved-merchant warnings, fixed store toggles and referral code generation. Dev config now points to the same staging Supabase project. 19/19 checks pass.

## E. Remaining blockers (unchanged)

Flutter SDK / APK build, Google OAuth credentials, live payment sandbox tests, notification provider credentials, consolidated interstate shipping, formal returns/disputes module, and owner-approved legal content. Payments and ads remain disabled. No production deployment performed.
