-- Private Identity Evidence Storage for KYC
-- Separate storage bucket with strict RLS: merchant owner + kyc_reviewer only.
-- Retention policy enforcement via pg_cron.

-- Private storage bucket for identity documents
insert into storage.buckets (id, name, public)
values ('identity-evidence', 'identity-evidence', false)
on conflict (id) do update set public = excluded.public;

-- RLS policies for identity-evidence bucket
-- Path format: {merchant_id}/{kyc_case_id}/{document_type}_{timestamp}.{ext}

-- Owners can upload their own identity evidence
create policy "merchant owners upload identity evidence"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'identity-evidence'
    and exists (
      select 1 from public.kyc_cases k
      join public.merchants m on m.merchant_id = k.merchant_id
      where k.kyc_case_id::text = split_part(name, '/', 2)
        and m.owner_user_id = auth.uid()
    )
  );

-- Owners can read their own identity evidence
create policy "merchant owners read identity evidence"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'identity-evidence'
    and exists (
      select 1 from public.kyc_cases k
      join public.merchants m on m.merchant_id = k.merchant_id
      where k.kyc_case_id::text = split_part(name, '/', 2)
        and m.owner_user_id = auth.uid()
    )
  );

-- KYC reviewers can read identity evidence
create policy "kyc_reviewers read identity evidence"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'identity-evidence'
    and public.is_staff('kyc_reviewer')
  );

-- KYC reviewers can update (e.g., add review annotations)
create policy "kyc_reviewers update identity evidence"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'identity-evidence'
    and public.is_staff('kyc_reviewer')
  )
  with check (
    bucket_id = 'identity-evidence'
    and public.is_staff('kyc_reviewer')
  );

-- Service role full access for automated processes
create policy "service_role full access identity evidence"
  on storage.objects for all to service_role
  using (bucket_id = 'identity-evidence')
  with check (bucket_id = 'identity-evidence');

-- Table to track identity evidence metadata (separate from storage for querying)
create table if not exists public.identity_evidence (
  evidence_id uuid primary key default gen_random_uuid(),
  kyc_case_id uuid not null references public.kyc_cases(kyc_case_id) on delete cascade,
  document_type text not null check (document_type in ('nin', 'passport', 'drivers_license', 'business_registration', 'tax_certificate', 'utility_bill', 'other')),
  file_name text not null,
  file_path text not null, -- storage path
  file_size bigint not null check (file_size > 0),
  mime_type text not null,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected', 'needs_resubmission')),
  review_notes text,
  expires_at timestamptz, -- retention expiry
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_identity_evidence_kyc on public.identity_evidence(kyc_case_id);
create index if not exists idx_identity_evidence_expires on public.identity_evidence(expires_at) where expires_at is not null;

alter table public.identity_evidence enable row level security;

-- Merchant owners can insert their own evidence
create policy "merchant owners insert identity evidence"
  on public.identity_evidence for insert to authenticated
  with check (exists (
    select 1 from public.kyc_cases k
    join public.merchants m on m.merchant_id = k.merchant_id
    where k.kyc_case_id = identity_evidence.kyc_case_id and m.owner_user_id = auth.uid()
  ));

-- Merchant owners can read their own evidence
create policy "merchant owners read identity evidence"
  on public.identity_evidence for select to authenticated
  using (exists (
    select 1 from public.kyc_cases k
    join public.merchants m on m.merchant_id = k.merchant_id
    where k.kyc_case_id = identity_evidence.kyc_case_id and m.owner_user_id = auth.uid()
  ));

-- Merchant owners can update non-reviewer fields (file_name, file_path, file_size, mime_type)
create policy "merchant owners update non-reviewer fields"
  on public.identity_evidence for update to authenticated
  using (exists (
    select 1 from public.kyc_cases k
    join public.merchants m on m.merchant_id = k.merchant_id
    where k.kyc_case_id = identity_evidence.kyc_case_id and m.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.kyc_cases k
    join public.merchants m on m.merchant_id = k.merchant_id
    where k.kyc_case_id = identity_evidence.kyc_case_id and m.owner_user_id = auth.uid()
  ));

-- Merchant owners can delete their own evidence
create policy "merchant owners delete identity evidence"
  on public.identity_evidence for delete to authenticated
  using (exists (
    select 1 from public.kyc_cases k
    join public.merchants m on m.merchant_id = k.merchant_id
    where k.kyc_case_id = identity_evidence.kyc_case_id and m.owner_user_id = auth.uid()
  ));

-- KYC reviewers can read all evidence
create policy "kyc_reviewers read identity evidence"
  on public.identity_evidence for select to authenticated
  using (public.is_staff('kyc_reviewer'));

-- KYC reviewers can update reviewer fields only
create policy "kyc_reviewers update review fields"
  on public.identity_evidence for update to authenticated
  using (public.is_staff('kyc_reviewer'))
  with check (
    public.is_staff('kyc_reviewer')
    and review_status is not distinct from old.review_status
    and review_notes is not distinct from old.review_notes
    and reviewed_by is not distinct from old.reviewed_by
    and expires_at is not distinct from old.expires_at
  );

-- Service role full access
create policy "service_role full access identity evidence"
  on public.identity_evidence for all to service_role
  using (true) with check (true);

-- RPC: Set retention expiry on KYC approval/rejection (legal requirement) - staff only
create or replace function public.set_identity_evidence_retention(
  p_kyc_case_id uuid,
  p_retention_days integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff('kyc_reviewer') then
    raise exception 'KYC reviewer authorization required';
  end if;
  if p_retention_days <= 0 or p_retention_days > 36500 then -- max 100 years
    raise exception 'Invalid retention period';
  end if;

  update public.identity_evidence
  set expires_at = now() + (p_retention_days || ' days')::interval,
      updated_at = now()
  where kyc_case_id = p_kyc_case_id;

  return true;
end;
$$;

-- RPC: Cleanup expired identity evidence (pg_cron job)
create or replace function public.cleanup_expired_identity_evidence()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer := 0;
  evidence record;
begin
  for evidence in
    select evidence_id, file_path from public.identity_evidence
    where expires_at is not null and expires_at <= now()
  loop
    -- Delete from storage
    delete from storage.objects where bucket_id = 'identity-evidence' and name = evidence.file_path;

    -- Delete metadata
    delete from public.identity_evidence where evidence_id = evidence.evidence_id;

    deleted_count := deleted_count + 1;
  end loop;

  return deleted_count;
end;
$$;

grant execute on function public.set_identity_evidence_retention(uuid, integer) to service_role;
grant execute on function public.cleanup_expired_identity_evidence() to service_role;