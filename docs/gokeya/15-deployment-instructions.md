# 15 — Deployment instructions (staged, approval-gated)

1. Local: `cd web && npm run dev` (`:8788`); `cd merchant-dashboard && npm run dev` (`:8789`).
2. Functions build: `npm run build:functions` in each app (local Wrangler 4.168.0; merchant dashboard may need `npm install`).
3. Staging: apply only approved additive migrations to `ychrpqszowkdaywtfmca`; run `tool/test_*.mjs` suites and SQL tests.
4. Production (NOT performed): requires explicit owner approval for domain/DNS, Cloudflare Pages env vars, Supabase production project, payment credentials, Auth redirect URLs and Google OAuth origins. Preserve old URLs with redirects; verify HTTPS and search indexing.
5. Never overwrite production configuration with development values.
