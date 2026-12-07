import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const env = {
  SUPABASE_URL: 'https://paxi-test.supabase.co',
  SUPABASE_ANON_KEY: 'public-test-anon-key',
  TURNSTILE_SITE_KEY: 'turnstile-public-site-key',
  META_PIXEL_ID: '123456789',
};

const productId = '123e4567-e89b-42d3-a456-426614174000';
const product = {
  product_id: productId,
  merchant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Test <Handmade> Bag',
  description: 'A sample product for smoke tests.',
  price_kobo: 125000,
  sale_price_kobo: 99000,
  stock_status: 'in_stock',
  image_url: 'https://images.example.test/bag.jpg',
  store_name: 'Test & Co',
  store_slug: 'test-co',
  store_category: 'fashion',
  state: 'Lagos',
  lga: 'Ikeja',
  average_rating: 0,
  review_count: 0,
};
const store = {
  merchant_id: product.merchant_id,
  store_slug: product.store_slug,
  display_name: product.store_name,
  category: 'fashion',
  business_phone: '+2348000000000',
  state: 'Lagos',
  lga: 'Ikeja',
  delivery_enabled: true,
  pickup_enabled: true,
  delivery_terms: 'Delivery in 1–3 working days',
  pickup_instructions: 'Pickup details after payment',
  default_delivery_fee_kobo: 150000,
  products: [product],
};

const calls = [];
globalThis.fetch = async (url, options = {}) => {
  const parsed = new URL(url);
  const rpc = parsed.pathname.split('/').pop();
  const args = JSON.parse(options.body || '{}');
  calls.push({ rpc, args });
  let result;
  switch (rpc) {
    case 'get_public_catalog': result = [product]; break;
    // The server-rendered homepage uses the faceted discovery function, which
    // returns the rows together with the facet metadata.
    case 'search_public_catalog': result = {
      items: [product],
      total: 1,
      facets: {
        categories: [{ value: 'fashion', count: 1 }],
        price: { min_kobo: 99000, max_kobo: 99000 },
        on_sale_count: 1,
        ratings: [{ min_rating: 1, count: 0 }, { min_rating: 2, count: 0 }, { min_rating: 3, count: 0 }, { min_rating: 4, count: 0 }],
      },
    }; break;
    case 'get_public_storefront': result = store; break;
    case 'get_public_product': result = product; break;
    case 'get_public_sitemap_entries': result = [{ store_slug: 'test-co', product_id: productId }]; break;
    default: return new Response(JSON.stringify({ message: `Unexpected RPC ${rpc}` }), { status: 404 });
  }
  return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const { onRequest: homepage } = await import('../web/functions/index.js');
const { onRequest: storePage } = await import('../web/functions/store/[slug].js');
const { onRequest: productPage } = await import('../web/functions/product/[id].js');
const { onRequest: sitemap } = await import('../web/functions/sitemap.xml.js');
const { onRequest: robots } = await import('../web/functions/robots.txt.js');
const { onRequest: config } = await import('../web/functions/api/config.js');
const { readCatalogFilters, writeCatalogFilters } = await import('../web/catalog-query.js');

const homeResponse = await homepage({ env, request: new Request('https://shop.example.test/?utm_source=smoke') });
const homeHtml = await homeResponse.text();
assert.equal(homeResponse.status, 200);
assert.match(homeHtml, /GOKEYA/);
assert.match(homeHtml, /Test &amp; Co/);
assert.match(homeHtml, /990/);
assert.match(homeHtml, /https:\/\/shop\.example\.test\//);
// The mobile bottom navigation ships as two variants (public and customer),
// so the class attribute carries a modifier as well as `mobile-bottom-nav`.
assert.match(homeHtml, /class="mobile-bottom-nav(?:\s[^"]*)?"/);
assert.match(homeHtml, /id="mobile-cart-open"/);

const storeResponse = await storePage({ params: { slug: 'test-co' }, env, request: new Request('https://shop.example.test/store/test-co?utm_source=ads') });
const storeHtml = await storeResponse.text();
assert.equal(storeResponse.status, 200);
assert.match(storeHtml, /APPROVED GOKEYA STORE/);
assert.match(storeHtml, /Delivery in 1–3 working days/);
assert.match(storeHtml, /href="https:\/\/shop\.example\.test\/store\/test-co"/);
assert.doesNotMatch(storeHtml, /utm_source=ads/);

const productResponse = await productPage({ params: { id: productId }, env, request: new Request(`https://shop.example.test/product/${productId}?campaign=1`) });
const productHtml = await productResponse.text();
assert.equal(productResponse.status, 200);
assert.match(productHtml, /Test &lt;Handmade&gt; Bag/);
assert.match(productHtml, /"@type":"Product"/);
assert.match(productHtml, /"price":"990\.00"/);
assert.match(productHtml, /class="product-detail"/);
assert.doesNotMatch(productHtml, /campaign=1/);

const sitemapResponse = await sitemap({ env, request: new Request('https://shop.example.test/sitemap.xml') });
const sitemapXml = await sitemapResponse.text();
assert.match(sitemapXml, /<urlset/);
assert.match(sitemapXml, new RegExp(`/store/test-co`));
assert.match(sitemapXml, new RegExp(`/product/${productId}`));

const robotsResponse = await robots({ request: new Request('https://shop.example.test/robots.txt') });
const robotsText = await robotsResponse.text();
assert.match(robotsText, /Disallow: \/checkout/);
assert.match(robotsText, /Sitemap: https:\/\/shop\.example\.test\/sitemap\.xml/);

const configResponse = await config({ env });
const publicConfig = await configResponse.json();
assert.equal(configResponse.status, 200);
assert.equal(publicConfig.turnstileSiteKey, env.TURNSTILE_SITE_KEY);
assert.equal(publicConfig.metaPixelId, env.META_PIXEL_ID);
assert.equal(Object.hasOwn(publicConfig, 'SUPABASE_SERVICE_ROLE_KEY'), false);

const invalidConfig = await config({ env: { ...env, SUPABASE_URL: 'http://not-supabase.test' } });
assert.equal(invalidConfig.status, 500);

const restoredFilters = readCatalogFilters(new URLSearchParams('q=  linen%20shirt%20&category=fashion'));
assert.deepEqual(restoredFilters, { search: 'linen shirt', category: 'fashion' });
assert.deepEqual(readCatalogFilters(new URLSearchParams('q=bag&category=unrecognized')), { search: 'bag', category: '' });
const sharedSearchParams = writeCatalogFilters(new URLSearchParams('utm_source=mail'), { search: '  linen shirt ', category: 'fashion' });
assert.equal(sharedSearchParams.get('q'), 'linen shirt');
assert.equal(sharedSearchParams.get('category'), 'fashion');
assert.equal(sharedSearchParams.get('utm_source'), 'mail');

// New first-class categories must round-trip and be reflected in SSR markup.
assert.deepEqual(readCatalogFilters(new URLSearchParams('category=foodstuffs')), { search: '', category: 'foodstuffs' });
assert.deepEqual(readCatalogFilters(new URLSearchParams('category=drinks')), { search: '', category: 'drinks' });
assert.equal(writeCatalogFilters(new URLSearchParams(), { search: '', category: 'foodstuffs' }).get('category'), 'foodstuffs');
assert.equal(writeCatalogFilters(new URLSearchParams(), { search: '', category: 'drinks' }).get('category'), 'drinks');
// Homepage now mounts the client-side Shop by Market carousel instead of a
// static category grid. Verify the mount point and the canonical category data.
assert.match(homeHtml, /id="market-carousel"/);
assert.match(homeHtml, /aria-label="Shop by Market categories"/);
assert.doesNotMatch(homeHtml, /data-category=/);

const { MARKET_CATEGORIES } = await import('../web/market-carousel.js');
assert.equal(MARKET_CATEGORIES.length, 14);
const expectedIds = [
  'fashion', 'shoes', 'bags', 'electronics', 'phones', 'beauty',
  'foodstuffs', 'drinks', 'fruits-vegetables', 'household',
  'home-kitchen', 'sports', 'baby-kids', 'other',
];
assert.deepEqual(MARKET_CATEGORIES.map((c) => c.id), expectedIds);
assert.equal(new Set(MARKET_CATEGORIES.map((c) => c.image)).size, 14, 'Each category must use a distinct photograph');
for (const category of MARKET_CATEGORIES) {
  assert.match(category.image, /^\/assets\/photos\/[\w.-]+\.webp$/, `${category.id} image must be a local licensed asset`);
  assert.equal(existsSync(new URL(`../web${category.image}`, import.meta.url)), true, `Missing image for ${category.id}: ${category.image}`);
  assert.ok(category.alt.length > 12, `${category.id} must have descriptive alt text`);
  assert.doesNotMatch(category.alt, /illustrative|not an actual merchant product/i, `${category.id} must not carry disclaimer labelling`);
}
// Carousel ids that are not merchant categories must map to real search terms.
for (const id of ['shoes', 'bags', 'phones', 'fruits-vegetables', 'household', 'home-kitchen', 'sports', 'baby-kids']) {
  const filters = readCatalogFilters(new URLSearchParams(`category=${id}`));
  assert.equal(filters.category, '', `${id} must not be treated as a merchant category`);
  assert.ok(filters.search.length > 0, `${id} must resolve to a search term`);
}
assert.deepEqual(readCatalogFilters(new URLSearchParams('category=other')), { search: '', category: '' });

assert.deepEqual(calls.map((call) => call.rpc), [
  'search_public_catalog',
  'get_public_storefront',
  'get_public_product',
  'get_public_sitemap_entries',
]);

console.log('PASS: SSR routes, SEO, sale price, escaping, sitemap/robots, public config, mobile navigation, product layout and catalog query filters.');
