-- Corrective addendum to 0030: product_images needs merchant_id for the uploader.
alter table public.product_images add column if not exists merchant_id uuid references public.merchants(merchant_id) on delete cascade;

update public.product_images pi
set merchant_id = p.merchant_id
from public.products p
where pi.product_id = p.product_id and pi.merchant_id is null;

drop policy if exists "merchant owners manage product images" on public.product_images;
drop policy if exists "public reads product images" on public.product_images;

create policy "merchant owners manage product images"
  on public.product_images for all to authenticated
  using (exists (select 1 from public.merchants m where m.merchant_id = product_images.merchant_id and m.owner_user_id = auth.uid()))
  with check (exists (select 1 from public.merchants m where m.merchant_id = product_images.merchant_id and m.owner_user_id = auth.uid()));

create policy "public reads product images"
  on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p join public.merchants m on m.merchant_id = p.merchant_id
    where p.product_id = product_images.product_id and p.is_active = true and m.verification_status = 'approved'));

create index if not exists idx_product_images_merchant on public.product_images(merchant_id);
