import { callRpc, escapeHtml, money, page } from '../_shared/ssr.js';

export async function onRequest({ params, env, request }) {
  const pageUrl = new URL(request.url);
  const canonical = `${pageUrl.origin}${pageUrl.pathname}`;
  const id = String(params.id || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return page({ title: 'Product unavailable | GOKEYA', description: 'This product is not available.', canonical, body: '<div class="page-wrap"><div class="empty-state"><strong>Product not found</strong>This product link is not valid.</div></div>', status: 404 });
  }
  try {
    const product = await callRpc(env, 'get_public_product', { p_product_id: id });
    if (!product?.product_id) throw new Error('Product unavailable');
    const image = product.image_url && /^https:\/\//i.test(product.image_url) ? product.image_url : '';
    const price = product.sale_price_kobo ?? product.price_kobo;
    const description = (product.description || `Shop ${product.name} from ${product.store_name} on GOKEYA.`).slice(0, 155);
    const body = `<div class="page-wrap"><p><a class="text-link" href="/store/${encodeURIComponent(product.store_slug)}">← Back to ${escapeHtml(product.store_name)}</a></p><div class="product-detail"><div class="product-detail-image product-image">${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}">` : '<span class="product-placeholder">P</span>'}</div><div><span class="eyebrow">${escapeHtml(product.store_name)}</span><h1 class="product-detail-title">${escapeHtml(product.name)}</h1><p class="product-detail-description">${escapeHtml(product.description || 'Contact the store for more product details.')}</p><div class="product-detail-price">${money(price)}</div><a class="button button-primary" href="/store/${encodeURIComponent(product.store_slug)}">Visit store to order <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a><p class="store-terms">Sold by <strong>${escapeHtml(product.store_name)}</strong> · ${escapeHtml([product.lga, product.state].filter(Boolean).join(', '))}</p></div></div></div>`;
    return page({ title: `${product.name} | ${product.store_name} | GOKEYA`, description, canonical, body, schema: { '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.description || undefined, image: image || undefined, offers: { '@type': 'Offer', priceCurrency: 'NGN', price: (Number(price) / 100).toFixed(2), availability: 'https://schema.org/InStock', url: canonical }, brand: { '@type': 'Brand', name: product.store_name } } });
  } catch (error) {
    console.error('Product SSR error:', error);
    const isNotFound = error.message === 'Product unavailable';
    return page({
      title: 'Product unavailable | GOKEYA',
      description: isNotFound ? 'This product is not available.' : 'This product is currently unavailable.',
      canonical,
      body: `<div class="page-wrap"><div class="empty-state"><strong>${isNotFound ? 'Product not found' : 'Product unavailable'}</strong>${isNotFound ? 'This product link is not valid.' : 'This product may be sold out or no longer listed.<p><a class="text-link" href="/">Browse the marketplace →</a></p>'}</div></div>`,
      status: isNotFound ? 404 : 503,
    });
  }
}
