import { callRpc, escapeHtml, page, productCard } from '../_shared/ssr.js';

export async function onRequest({ params, env, request }) {
  const pageUrl = new URL(request.url);
  const canonical = `${pageUrl.origin}${pageUrl.pathname}`;
  const slug = String(params.slug || '').toLowerCase().trim();
  if (!/^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$/.test(slug)) {
    return page({ title: 'Store unavailable | GOKEYA', description: 'This GOKEYA store is not available.', canonical, body: '<div class="page-wrap"><div class="empty-state"><strong>Store not found</strong>This store link is not valid.</div></div>', status: 404 });
  }
  try {
    const store = await callRpc(env, 'get_public_storefront', { p_slug: slug });
    if (!store?.merchant_id) throw new Error('Store unavailable');
    const products = (store.products || []).filter((product) => product.stock_status !== 'out_of_stock');
    const location = [store.lga, store.state].filter(Boolean).join(', ');
    const description = `Shop products from ${store.display_name}, an approved GOKEYA store${location ? ` in ${location}` : ' in Nigeria'}.`;
    const body = `<div class="page-wrap"><section class="store-hero"><span class="eyebrow">APPROVED GOKEYA STORE</span><h1>${escapeHtml(store.display_name)}</h1><div class="store-meta">${escapeHtml(store.category || 'Independent store')}${location ? ` · ${escapeHtml(location)}` : ''}</div><div class="store-terms">${store.delivery_enabled ? `Delivery: ${escapeHtml(store.delivery_terms || 'Delivery terms confirmed at checkout.')}` : 'Delivery is not available.'}${store.pickup_enabled ? ` &nbsp;|&nbsp; Pickup: ${escapeHtml(store.pickup_instructions || 'Pickup instructions shared after ordering.')}` : ' Pickup is not available.'}</div></section><div class="section-heading"><div><span class="eyebrow">SHOP THIS STORE</span><h2>Products <em>(${products.length})</em></h2></div><a class="text-link" href="/">Browse marketplace →</a></div><div class="product-grid">${products.length ? products.map((product) => productCard({ ...product, store_name: store.display_name })).join('') : '<div class="empty-state"><strong>No products available yet.</strong>Please check this store again soon.</div>'}</div></div>`;
    return page({ title: `${store.display_name} | GOKEYA`, description, canonical, body, schema: { '@context': 'https://schema.org', '@type': 'Store', name: store.display_name, url: new URL(request.url).origin + `/store/${encodeURIComponent(slug)}`, telephone: store.business_phone || undefined, address: { '@type': 'PostalAddress', addressLocality: store.lga || undefined, addressRegion: store.state || undefined, addressCountry: 'NG' }, priceRange: 'NGN' } });
  } catch (error) {
    console.error('Store SSR error:', error);
    const isNotFound = error.message === 'Store unavailable';
    return page({
      title: 'Store unavailable | GOKEYA',
      description: isNotFound ? 'This GOKEYA store is not available.' : 'This GOKEYA store is currently unavailable.',
      canonical,
      body: `<div class="page-wrap"><div class="empty-state"><strong>${isNotFound ? 'Store not found' : 'Store unavailable'}</strong>${isNotFound ? 'This store link is not valid.' : 'This store may not be approved or its address may have changed.<p><a class="text-link" href="/">Return to the marketplace →</a></p>'}</div></div>`,
      status: isNotFound ? 404 : 503,
    });
  }
}
