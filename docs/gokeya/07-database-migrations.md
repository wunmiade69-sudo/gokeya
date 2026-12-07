# 07 — Database migration report

| Migration | Type | Effect | Status |
|---|---|---|---|
| 0040_gokeya_branding | Additive | `public.gokeya_branding` table (key/value), read-only for clients, seeded GOKEYA/GOKE/taglines | Applied to staging; SQL assertions passed |
| 0041_gokeya_notification_titles | Additive function replacement + data update | GOKEYA notification titles; 3 legacy outbox titles updated | Applied to staging; 0 legacy titles remain |

Manual rollback SQL is recorded in each migration header. No applied migration was edited. No destructive DDL. Migration 0040 also has a dedicated SQL test file.

Note: remote staging contains migrations 0023–0028 which have no local files; this pre-existing drift is documented and was not altered.
