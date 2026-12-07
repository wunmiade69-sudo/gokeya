// Canonical merchant categories supported by get_public_catalog (filters merchants.category).
// 'food' is retained as a legacy alias for customers whose stored value is 'food'.
const categories = new Set([
  'fashion', 'electronics', 'beauty', 'foodstuffs', 'food', 'drinks',
  'services', 'mixed_retail',
]);

// Shop by Market ids that map to a real search term rather than a merchant category.
export const tileSearchTerms = {
  shoes: 'shoe', bags: 'bag', phones: 'phone',
  'fruits-vegetables': 'fruit', household: 'household',
  'home-kitchen': 'home', sports: 'sport', 'baby-kids': 'baby', other: '',
};

// The Shop by Market tile ids that are NOT merchant categories.
const searchTiles = new Set(Object.keys(tileSearchTerms));

// Sort orders offered by search_public_catalog.
const sorts = new Set(['newest', 'price_asc', 'price_desc', 'rating', 'name']);

// Minimum-rating steps offered as a facet.
const ratingSteps = new Set([1, 2, 3, 4]);

export function readCatalogFilters(searchParams) {
  const requested = searchParams.get('category') || '';
  const explicitSearch = (searchParams.get('q') || '').trim();
  if (requested && !categories.has(requested) && requested in tileSearchTerms) {
    const mapped = tileSearchTerms[requested];
    return { search: explicitSearch || mapped, category: '' };
  }
  return {
    search: explicitSearch,
    category: categories.has(requested) ? requested : '',
  };
}

export function writeCatalogFilters(searchParams, { search, category }) {
  const normalizedSearch = String(search || '').trim();
  if (normalizedSearch) searchParams.set('q', normalizedSearch);
  else searchParams.delete('q');

  if (categories.has(category)) searchParams.set('category', category);
  else searchParams.delete('category');
  return searchParams;
}

// Price bounds are shared as whole NAIRA in the URL; the discovery module
// converts them to kobo when it calls the API.
function readPrice(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.floor(number);
}

/**
 * The complete product-discovery filter state, read from a URL.
 * Unknown or invalid values are ignored rather than trusted.
 */
export function readDiscoveryFilters(searchParams) {
  const base = readCatalogFilters(searchParams);
  const rating = Number(searchParams.get('rating'));
  const sort = searchParams.get('sort') || '';
  return {
    search: base.search,
    category: base.category,
    minPrice: readPrice(searchParams.get('min')),
    maxPrice: readPrice(searchParams.get('max')),
    onSale: searchParams.get('sale') === '1',
    minRating: ratingSteps.has(rating) ? rating : null,
    sort: sorts.has(sort) ? sort : 'newest',
  };
}

/**
 * Writes the complete discovery filter state to a URL. Parameters that are not
 * set are removed, so a shared link always describes exactly one result set.
 */
export function writeDiscoveryFilters(searchParams, filters) {
  const value = filters || {};
  const search = String(value.search || '').trim();
  if (search) searchParams.set('q', search);
  else searchParams.delete('q');

  const category = String(value.category || '');
  if (categories.has(category)) searchParams.set('category', category);
  else searchParams.delete('category');

  const minPrice = readPrice(value.minPrice);
  if (minPrice != null) searchParams.set('min', String(minPrice));
  else searchParams.delete('min');

  const maxPrice = readPrice(value.maxPrice);
  if (maxPrice != null) searchParams.set('max', String(maxPrice));
  else searchParams.delete('max');

  if (value.onSale) searchParams.set('sale', '1');
  else searchParams.delete('sale');

  const rating = Number(value.minRating);
  if (ratingSteps.has(rating)) searchParams.set('rating', String(rating));
  else searchParams.delete('rating');

  const sort = sorts.has(value.sort) ? value.sort : 'newest';
  if (sort !== 'newest') searchParams.set('sort', sort);
  else searchParams.delete('sort');

  return searchParams;
}

export function canonicalCategory(value) {
  const v = String(value || '').trim().toLowerCase();
  return v === 'food' ? 'foodstuffs' : (categories.has(v) ? v : '');
}

export function isSearchTile(value) {
  return searchTiles.has(String(value || '').trim().toLowerCase());
}

export function categoryLabel(value) {
  const labels = {
    fashion: 'Fashion', electronics: 'Electronics', beauty: 'Beauty',
    foodstuffs: 'Foodstuffs', food: 'Foodstuffs', drinks: 'Drinks',
    services: 'Services', mixed_retail: 'Mixed retail',
    shoes: 'Shoes', bags: 'Bags & accessories', phones: 'Phones',
  };
  return labels[String(value || '').toLowerCase()] || 'All categories';
}
