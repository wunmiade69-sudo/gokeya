-- Product images are public storefront assets; uploads remain merchant-scoped.

alter table public.products add column if not exists image_url text;

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = excluded.public;

create policy "merchant owners upload product images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.merchants m
      where m.merchant_id::text = split_part(name, '/', 1)
        and m.owner_user_id = auth.uid()
        and m.verification_status in ('draft', 'needs_more_information', 'approved')
    )
  );

create policy "merchant owners update product images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.merchants m
      where m.merchant_id::text = split_part(name, '/', 1)
        and m.owner_user_id = auth.uid()
    )
  );

create policy "merchant owners delete product images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.merchants m
      where m.merchant_id::text = split_part(name, '/', 1)
        and m.owner_user_id = auth.uid()
    )
  );

create policy "public can read product images"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images');
