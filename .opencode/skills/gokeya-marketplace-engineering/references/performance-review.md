# Focused performance review

- Bound pagination, result counts, payload sizes, context, loops, retries and deadlines; avoid full-table/catalogue reads, N+1 calls or unbounded provider/tool chains.
- Check indexes and query plans only in the authorized environment using appropriate Supabase/Postgres guidance. A regex or in-memory fake does not prove query performance.
- Keep existing lazy-loading and route boundaries; do not add frameworks, SDKs, large client bundles or global listeners for a small feature.
- Keep responsive UI work off critical input/animation paths. Verify cancellation, stale-request cleanup, loading/error states and reduced-motion behavior.
- For budgets/accounting, assess concurrent reservations, stale cache/kill state and unknown outcomes rather than assuming a single-request test proves safe scale.
- Record measured environment, sample, command and limitations. Do not claim Core Web Vitals, latency, model quality, throughput or savings without measurements.
- Check disk/memory before browser captures, dependency downloads or builds. Do not delete user files/caches or terminate unrelated processes to make room without permission.
