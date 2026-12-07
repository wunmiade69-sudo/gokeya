# 01 — Initial repository audit (before rebrand)

- Surfaces: customer website (`web/`), merchant dashboard (`merchant-dashboard/`), Flutter app (`lib/`), Supabase (`supabase/`), Cloudflare Pages functions.
- Single Supabase project `ychrpqszowkdaywtfmca`; 39 applied migrations, 7 active Edge Functions.
- 832 source files excluding node_modules; web had 662 visible "paxi" literals, Flutter 117, merchant 171.
- Design was purple-based (#6D28D9 etc.), Sora/Inter; support address `paxisupport@gmail.com`.
- No `GOKEYA` reference existed anywhere in the repository.
- No Flutter/Dart SDK, no `android/`/`ios/` runner, no adb/gradle; Chromium, Node, Python and local Wrangler available.
- No Git repository.
- Full detailed audit was presented in conversation and is summarised in `02-architecture.md`.
