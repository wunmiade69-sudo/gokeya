-- 0040_gokeya_branding_test.sql
-- GOKEYA branding configuration tests. Run against staging AFTER migration 0040.
-- The whole file is a single DO block: any failed assertion aborts the
-- statement and PostgreSQL rolls back everything done inside it.
-- This test creates no fixtures: it only reads the rows seeded by migration
-- 0040 and probes denied writes, so it leaves no data behind on any path.

do $$
declare
  v_value text;
begin
  -- 1. All four seeded branding rows exist with the expected values.
  if (select value from public.gokeya_branding where key = 'product_name') is distinct from 'GOKEYA'
     or (select value from public.gokeya_branding where key = 'parent_brand') is distinct from 'GOKE'
     or (select value from public.gokeya_branding where key = 'tagline') is distinct from 'A marketplace by GOKE'
     or (select value from public.gokeya_branding where key = 'parent_tagline') is distinct from 'Technology That Moves You Forward.' then
    raise exception 'FAIL 1: GOKEYA branding rows missing or incorrect';
  end if;
  raise notice 'PASS 1: seeded GOKEYA branding rows exist';

  -- 2. anon and authenticated can read (privilege + RLS).
  if not has_table_privilege('anon', 'public.gokeya_branding', 'SELECT')
     or not has_table_privilege('authenticated', 'public.gokeya_branding', 'SELECT') then
    raise exception 'FAIL 2: anon/authenticated cannot SELECT branding';
  end if;
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
    select value into v_value from public.gokeya_branding where key = 'product_name';
    execute 'reset role';
  exception when others then
    execute 'reset role';
    raise exception 'FAIL 2: anon read failed: %', sqlerrm;
  end;
  if v_value is distinct from 'GOKEYA' then
    raise exception 'FAIL 2: anon read returned %', v_value;
  end if;
  raise notice 'PASS 2: anon can read GOKEYA branding';

  -- 3. Only service_role holds write privileges.
  if has_table_privilege('anon', 'public.gokeya_branding', 'INSERT')
     or has_table_privilege('anon', 'public.gokeya_branding', 'UPDATE')
     or has_table_privilege('anon', 'public.gokeya_branding', 'DELETE')
     or has_table_privilege('authenticated', 'public.gokeya_branding', 'INSERT')
     or has_table_privilege('authenticated', 'public.gokeya_branding', 'UPDATE')
     or has_table_privilege('authenticated', 'public.gokeya_branding', 'DELETE') then
    raise exception 'FAIL 3: a client role holds a write privilege on branding';
  end if;
  if not has_table_privilege('service_role', 'public.gokeya_branding', 'INSERT') then
    raise exception 'FAIL 3: service_role cannot write branding';
  end if;
  raise notice 'PASS 3: write privileges are service_role-only';

  -- 4. A real anon INSERT is rejected with the expected privilege failure.
  --    If it were ever allowed, the FAIL 4 raise aborts the DO statement and
  --    the probe row is rolled back, so no fixture is left behind.
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
    insert into public.gokeya_branding (key, value) values ('anon_write_probe', 'blocked');
    execute 'reset role';
    raise exception 'FAIL 4: anon INSERT unexpectedly succeeded';
  exception when others then
    execute 'reset role';
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%permission denied%' then
      raise exception 'FAIL 4: unexpected anon INSERT error: %', sqlerrm;
    end if;
  end;
  raise notice 'PASS 4: anon INSERT denied';

  raise notice 'ALL GOKEYA BRANDING TESTS PASSED';
end $$;
