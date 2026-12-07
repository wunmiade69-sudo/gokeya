-- 0040_gokeya_branding.sql
-- GOKEYA rebrand: additive, DB-backed brand configuration. This migration only
-- creates one new table and seeds it. No existing table, column, RPC, function,
-- storage bucket, order-reference prefix or existing row is renamed or altered.
--
-- SECURITY MODEL:
--   * anon + authenticated get SELECT only (table grant + one RLS select policy).
--   * No INSERT/UPDATE/DELETE grants or RLS policies exist for client roles,
--     so writes are possible only via service_role (which bypasses RLS).
--
-- Intentionally out of scope (left exactly as-is):
--   * the 'Paxi order received' / 'Paxi order update' titles seeded in 0011
--     and stored in existing notification_outbox/notification rows;
--   * the 'PAXI-' transaction-reference prefix;
--   * reserved usernames.
--
-- ROLLBACK (manual; removes only objects created by this migration):
--   revoke all on public.gokeya_branding from anon, authenticated, service_role;
--   drop table if exists public.gokeya_branding;
--   (dropping the table also removes its RLS policy)

create table if not exists public.gokeya_branding (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

alter table public.gokeya_branding enable row level security;

-- Supabase grants broad table privileges to client roles by default; strip
-- them here so this table is strictly read-only for clients.
revoke all on public.gokeya_branding from public, anon, authenticated;

grant select on public.gokeya_branding to anon, authenticated;
grant all on public.gokeya_branding to service_role;

drop policy if exists "public reads gokeya branding" on public.gokeya_branding;
create policy "public reads gokeya branding"
  on public.gokeya_branding for select to anon, authenticated
  using (true);

-- Idempotent seed: ON CONFLICT DO NOTHING never overwrites an existing value.
insert into public.gokeya_branding (key, value) values
  ('product_name', 'GOKEYA'),
  ('parent_brand', 'GOKE'),
  ('tagline', 'A marketplace by GOKE'),
  ('parent_tagline', 'Technology That Moves You Forward.')
on conflict (key) do nothing;
