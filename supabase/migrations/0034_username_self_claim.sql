-- Allow a user to re-claim/keep their own username during onboarding.
-- Additive fix: check_username_available now ignores the caller's own profile.
create or replace function public.check_username_available(p_username text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(coalesce(p_username, '')));
  v_taken boolean;
  v_suggestion text;
begin
  if v_clean !~ '^[a-z0-9_]{3,24}$' then
    return json_build_object('available', false, 'reason', 'Use 3–24 lowercase letters, numbers or underscores.');
  end if;

  if exists (select 1 from public.reserved_usernames where name = v_clean) then
    return json_build_object('available', false, 'reason', 'This username is reserved.');
  end if;

  -- The caller's own current username is not "taken" for them.
  select exists (
    select 1 from public.user_profiles
    where username_key = v_clean and user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
  ) into v_taken;

  if not v_taken then
    return json_build_object('available', true, 'suggestion', v_clean);
  end if;

  select v_clean || n into v_suggestion
  from generate_series(1, 99) as n
  where not exists (select 1 from public.user_profiles where username_key = v_clean || n)
    and not exists (select 1 from public.reserved_usernames where name = v_clean || n)
  limit 1;

  return json_build_object('available', false, 'reason', 'This username is already taken.', 'suggestion', coalesce(v_suggestion, ''));
end;
$$;
grant execute on function public.check_username_available(text) to anon, authenticated;
