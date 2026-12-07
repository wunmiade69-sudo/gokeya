import { callRpc, page, productCard } from './_shared/ssr.js';

/*
 * The server-rendered homepage.
 *
 * The homepage is a front door, not a second copy of the catalogue. It shows
 * a short, curated selection of real products and sends the shopper to
 * /discover for the full, filterable result set. An old shared link such as
 * /?q=linen is redirected to /discover?q=linen so nothing that used to work
 * is broken.
 */
function homeBody(cards) {
  return `<section class="hero hero-photo">
    <div class="hero-overlay"></div>
    <div class="hero-copy">
      <span class="eyebrow anim-up d1"><i></i> A better way to shop independent</span>
      <h1 class="anim-up d2">Good finds.<br><em>Good people.</em><br><span class="hero-line">One marketplace.</span></h1>
      <p class="anim-up d3">Discover independent Nigerian businesses, explore their products and shop directly from the stores you love.</p>
      <div class="hero-actions anim-up d4">
        <a class="button button-primary" href="/discover">Explore the marketplace <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg></a>
        <a class="button button-ghost" href="/order-track">Track an order</a>
      </div>
      <div class="hero-note anim-up d4"><span class="trust-dot">✓</span> Shop from approved GOKEYA stores</div>
    </div>
  </section>
  <section class="category-rail" id="categories" aria-label="Shop by Market">
    <div id="market-carousel" aria-label="Shop by Market categories"></div>
  </section>
  <section class="benefit-strip" id="how-it-works">
    <div><span class="benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9 12 3l9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21V12h6v9"/></svg></span><div><strong>Independent stores</strong><small>Discover businesses with a story</small></div></div>
    <div><span class="benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M2 2h3l2.4 12.2a1 1 0 0 0 2 1.6h8.7a1 1 0 0 0 2-1.6L22 6H6"/></svg></span><div><strong>Simple shopping</strong><small>Browse, choose and check out</small></div></div>
    <div><span class="benefit-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg></span><div><strong>Secure checkout</strong><small>Payments handled securely</small></div></div>
  </section>
  <section class="featured-strip" id="featured" aria-labelledby="featured-title">
    <div class="section-heading">
      <div><span class="eyebrow">FRESH ON GOKEYA</span><h2 id="featured-title">Featured <em>right now.</em></h2><p>A short selection from the stores that are live today.</p></div>
      <a class="text-link" href="/discover">See every product <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
    </div>
    <div class="product-grid product-grid--featured" id="featured-grid">${cards}</div>
  </section>
  <div id="trust-mount">
      <section class="trust-fallback" aria-labelledby="trust-fallback-title">
        <h2 id="trust-fallback-title">Shop with Confidence. Discover Verified GOKEYA Stores.</h2>
        <p>Merchants and product listings go through GOKEYA's review and approval process before being made available for purchase. Verified badges appear only when the relevant review is genuinely complete.</p>
      </section>
    </div>
  <section class="editorial-section" id="featured-merchants">
    <div class="editorial-copy"><span class="eyebrow">FEATURED STORES</span><h2>Meet the makers behind the marketplace</h2><p>Every GOKEYA store is independently owned and verified. Discover the people who make our marketplace special.</p><a class="text-link" href="/categories">Browse by category <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a></div>
    <div class="editorial-image"><img src="/assets/photos/store-interior-md.webp" srcset="/assets/photos/store-interior-sm.webp 480w, /assets/photos/store-interior-md.webp 900w, /assets/photos/store-interior.webp 1200w" sizes="(max-width:760px) 100vw, 60vw" width="1600" height="900"  alt="A curated independent store" loading="lazy"></div>
  </section>
  `;
}

export async function onRequest({ env, request }) {
  const url = new URL(request.url);
  const canonical = `${url.origin}/`;

  // An old shared catalogue link (/?q=…, /?category=…) belongs to the
  // catalogue now. Send the shopper to the one address that owns it.
  const search = (url.searchParams.get('q') || '').trim();
  const category = (url.searchParams.get('category') || '').trim();
  if (search || category) {
    const target = new URL('/discover', url.origin);
    if (search) target.searchParams.set('q', search);
    if (category) target.searchParams.set('category', category);
    return new Response(null, { status: 302, headers: { Location: `${target.pathname}${target.search}` } });
  }

  try {
    // A short, real selection. Every card below is an approved product from
    // an approved store, taken from the same catalogue search the Discover
    // page uses.
    const response = await callRpc(env, 'search_public_catalog', {
      p_search: null,
      p_category: null,
      p_min_price_kobo: null,
      p_max_price_kobo: null,
      p_on_sale: null,
      p_min_rating: null,
      p_sort: 'newest',
      p_limit: 8,
      p_offset: 0,
    });
    const products = Array.isArray(response?.items) ? response.items : [];
    const cards = products.length
      ? products.map(productCard).join('')
      : '<div class="empty-state"><strong>New stores are getting ready.</strong>Check back soon for products from approved GOKEYA merchants.</div>';
    return page({
      title: 'GOKEYA — Discover stores. Shop with confidence.',
      description: 'Discover independent Nigerian businesses, explore products and shop securely from approved GOKEYA stores.',
      canonical,
      body: homeBody(cards),
      schema: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'GOKEYA', url: canonical, potentialAction: { '@type': 'SearchAction', target: `${url.origin}/discover?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
    });
  } catch (error) {
    console.error('Homepage SSR error:', error);
    return page({
      title: 'GOKEYA — Discover stores. Shop with confidence.',
      description: 'Discover independent Nigerian businesses and shop from approved GOKEYA stores.',
      canonical,
      body: homeBody('<div class="empty-state"><strong>Products are taking a moment.</strong>Please refresh shortly while the marketplace catalogue reconnects.</div>'),
      status: 503,
    });
  }
}
