// GOKEYA — marketplace product discovery.
//
// Owns the search-first discovery UI: the search field, the facet rail
// (category, price, on sale, minimum rating), the sort control, the result
// count and pagination.
//
// Rules that live here and NOT in the markup:
//   * every filter is written to the URL, so any result set can be shared,
//     bookmarked and restored exactly as it was;
//   * facet counts come from the server and describe the real result set —
//     nothing is counted, ranked or estimated in the browser;
//   * a rating is only ever shown when an approved review exists;
//   * a facet with nothing behind it is not rendered.

import { readDiscoveryFilters, writeDiscoveryFilters } from './catalog-query.js';

const PAGE_SIZE = 24;

const CATEGORY_LABELS = {
  fashion: 'Fashion', electronics: 'Electronics', beauty: 'Beauty',
  foodstuffs: 'Foodstuffs', food: 'Foodstuffs', drinks: 'Drinks',
  services: 'Services', mixed_retail: 'Mixed retail',
};

const SORT_OPTIONS = [
  ['newest', 'Newest'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
  ['rating', 'Top rated'],
  ['name', 'Name A–Z'],
];

const RATING_LABELS = { 4: '4★ and up', 3: '3★ and up', 2: '2★ and up', 1: '1★ and up' };

const emptyFilters = () => ({
  search: '', category: '', minPrice: null, maxPrice: null,
  onSale: false, minRating: null, sort: 'newest',
});

function labelForCategory(value) {
  return CATEGORY_LABELS[String(value || '').toLowerCase()] || String(value || '');
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.section  the #discover section
 * @param {(name: string, params: object) => Promise<any>} options.rpc
 * @param {(product: object) => string} options.renderCard
 * @param {(products: object[]) => void} [options.onProducts]
 * @param {(value: any) => string} options.escapeHtml
 * @param {(kobo: number) => string} options.money
 */
export function createDiscovery({ section, rpc, renderCard, onProducts, escapeHtml, money }) {
  if (!section) return null;

  const searchInput = section.querySelector('#product-search');
  const sortSelect = section.querySelector('#catalog-sort');
  const status = section.querySelector('#catalog-status');
  const grid = section.querySelector('#product-grid');
  const rail = section.querySelector('#discovery-facets');
  const layout = section.querySelector('.pdr-layout');
  const moreButton = section.querySelector('#catalog-more');
  const toggle = section.querySelector('#pdr-filter-toggle');
  const activeFilters = section.querySelector('#pdr-active-filters');

  let filters = readDiscoveryFilters(new URL(location.href).searchParams);
  let total = 0;
  let loaded = 0;
  let requestId = 0;
  let timer = null;
  let destroyed = false;

  function priceParams() {
    return {
      p_min_price_kobo: filters.minPrice != null ? filters.minPrice * 100 : null,
      p_max_price_kobo: filters.maxPrice != null ? filters.maxPrice * 100 : null,
    };
  }

  function writeUrl() {
    const url = new URL(location.href);
    writeDiscoveryFilters(url.searchParams, filters);
    history.replaceState(null, '', url);
  }

  function syncControls() {
    if (searchInput && searchInput.value !== filters.search) searchInput.value = filters.search;
    if (sortSelect && sortSelect.value !== filters.sort) sortSelect.value = filters.sort;
    const minInput = section.querySelector('#pdr-price-min');
    const maxInput = section.querySelector('#pdr-price-max');
    if (minInput) minInput.value = filters.minPrice != null ? String(filters.minPrice) : '';
    if (maxInput) maxInput.value = filters.maxPrice != null ? String(filters.maxPrice) : '';
    const saleInput = section.querySelector('#pdr-sale');
    if (saleInput) saleInput.checked = Boolean(filters.onSale);
  }

  function chipHtml({ value, label, count, active, group }) {
    const pressed = active ? 'true' : 'false';
    const badge = count == null ? '' : `<span class="pdr-chip__count">${count}</span>`;
    return `<button type="button" class="pdr-chip${active ? ' pdr-chip--active' : ''}" data-facet="${group}" data-value="${escapeHtml(value)}" aria-pressed="${pressed}">${escapeHtml(label)}${badge}</button>`;
  }

  function renderActiveFilters() {
    const entries = [
      ['search', filters.search ? `Search: ${filters.search}` : ''],
      ['category', filters.category ? labelForCategory(filters.category) : ''],
      ['minPrice', filters.minPrice != null ? `From ${money(filters.minPrice * 100)}` : ''],
      ['maxPrice', filters.maxPrice != null ? `Up to ${money(filters.maxPrice * 100)}` : ''],
      ['onSale', filters.onSale ? 'On sale' : ''],
      ['minRating', filters.minRating != null ? `${filters.minRating}★ and up` : ''],
    ].filter(([, label]) => label);
    const count = entries.filter(([key]) => key !== 'search').length;
    const clearButton = rail?.querySelector('#pdr-clear');
    if (clearButton) clearButton.hidden = count === 0;
    const badge = section.querySelector('#pdr-filter-count');
    if (badge) badge.textContent = count ? String(count) : '';
    if (!activeFilters) return;
    const focused = activeFilters.contains(document.activeElement)
      ? document.activeElement.dataset.removeFilter : null;
    const previousIndex = [...activeFilters.querySelectorAll('button')]
      .findIndex(button => button.dataset.removeFilter === focused);
    activeFilters.hidden = entries.length === 0;
    activeFilters.innerHTML = entries.map(([key, label]) =>
      `<button type="button" class="pdr-applied" data-remove-filter="${key}" aria-label="${escapeHtml(`Remove ${label} filter`)}"><span>${escapeHtml(label)}</span><span aria-hidden="true">×</span></button>`).join('');
    if (focused) {
      const buttons = [...activeFilters.querySelectorAll('button')];
      (buttons.find(button => button.dataset.removeFilter === focused)
        || buttons[Math.min(previousIndex, buttons.length - 1)] || searchInput)?.focus();
    }
  }

  function renderFacets(facets) {
    if (!rail) return;
    const focused = rail.contains(document.activeElement) ? document.activeElement : null;
    const focusedFacet = focused?.dataset.facet;
    const focusedValue = focused?.dataset.value;
    const categoryHost = rail.querySelector('#pdr-category');
    const ratingHost = rail.querySelector('#pdr-rating');
    const priceHint = rail.querySelector('#pdr-price-hint');
    const saleInput = rail.querySelector('#pdr-sale');

    const categories = Array.isArray(facets?.categories) ? facets.categories : [];
    if (categoryHost) {
      const chips = categories.map((entry) => chipHtml({
        value: entry.value,
        label: labelForCategory(entry.value),
        count: entry.count,
        active: filters.category === entry.value,
        group: 'category',
      }));
      categoryHost.innerHTML = [
        chipHtml({ value: '', label: 'All categories', count: null, active: !filters.category, group: 'category' }),
        ...chips,
      ].join('');
    }

    if (ratingHost) {
      const buckets = (Array.isArray(facets?.ratings) ? facets.ratings : [])
        .filter((entry) => Number(entry.count) > 0)
        .sort((a, b) => Number(b.min_rating) - Number(a.min_rating));
      ratingHost.innerHTML = buckets.map((entry) => chipHtml({
        value: String(entry.min_rating),
        label: RATING_LABELS[entry.min_rating] || `${entry.min_rating}★ and up`,
        count: entry.count,
        active: filters.minRating === Number(entry.min_rating),
        group: 'rating',
      })).join('');
      ratingHost.closest('.pdr-facet')?.toggleAttribute('hidden', buckets.length === 0);
    }

    if (priceHint) {
      const min = facets?.price?.min_kobo;
      const max = facets?.price?.max_kobo;
      priceHint.textContent = min == null || max == null
        ? ''
        : `Available between ${money(min)} and ${money(max)}`;
    }

    if (saleInput) {
      const count = Number(facets?.on_sale_count) || 0;
      saleInput.disabled = count === 0 && !filters.onSale;
      saleInput.closest('.pdr-switch')?.toggleAttribute('hidden', count === 0 && !filters.onSale);
      saleInput.closest('.pdr-facet')?.toggleAttribute('hidden', count === 0 && !filters.onSale);
    }

    renderActiveFilters();
    if (focusedFacet) {
      ([...rail.querySelectorAll('[data-facet]')].find(button =>
        button.dataset.facet === focusedFacet && button.dataset.value === focusedValue) || toggle)?.focus();
    }
  }

  function statusText() {
    if (!total) return 'No products match these filters. Try another search or clear a filter.';
    if (loaded < total) return `${plural(total, 'product')} found — showing ${loaded}`;
    return `${plural(total, 'product')} found`;
  }

  function renderItems(items, append) {
    if (!grid) return;
    const html = items.map(renderCard).join('');
    if (append) grid.insertAdjacentHTML('beforeend', html);
    else grid.innerHTML = html;
    if (!items.length && !append) {
      grid.innerHTML = '<div class="empty-state"><strong>No products match these filters.</strong><p>Try another search or remove an applied filter.</p><button type="button" class="button button-light" data-discovery-reset>See all products</button></div>';
    }
  }

  async function load({ append = false } = {}) {
    if (destroyed) return;
    const id = ++requestId;
    grid?.setAttribute('aria-busy', 'true');
    if (moreButton) { moreButton.disabled = true; moreButton.textContent = append ? 'Loading more…' : 'Show more products'; }
    if (status) status.textContent = append ? 'Loading more products…' : 'Finding products…';
    if (!append && grid) {
      grid.innerHTML = '<div class="loading-skeleton"></div><div class="loading-skeleton"></div><div class="loading-skeleton"></div><div class="loading-skeleton"></div>';
    }
    try {
      const result = await rpc('search_public_catalog', {
        p_search: filters.search || null,
        p_category: filters.category || null,
        ...priceParams(),
        p_on_sale: filters.onSale ? true : null,
        p_min_rating: filters.minRating != null ? filters.minRating : null,
        p_sort: filters.sort,
        p_limit: PAGE_SIZE,
        p_offset: append ? loaded : 0,
      });
      if (destroyed || id !== requestId) return;
      const items = Array.isArray(result?.items) ? result.items : [];
      total = Number(result?.total) || 0;
      loaded = append ? loaded + items.length : items.length;
      renderItems(items, append);
      renderFacets(result?.facets || {});
      // The facet rail only appears once the server has described the real
      // result set, so an empty rail is never shown.
      layout?.classList.add('pdr-layout--ready');
      if (status) status.textContent = statusText();
      if (moreButton) moreButton.hidden = loaded >= total || total === 0;
      if (typeof onProducts === 'function') onProducts(items, append);
    } catch (error) {
      if (destroyed || id !== requestId) return;
      if (grid && !append) {
        grid.innerHTML = '<div class="empty-state"><strong>Products could not be loaded.</strong><p>Your search and filters are saved. Try again when you are connected.</p><button type="button" class="button button-light" data-discovery-retry>Try again</button></div>';
      }
      if (moreButton) { moreButton.hidden = !append; moreButton.textContent = 'Try loading more again'; }
      if (status) status.textContent = 'We could not load products just now. Please try again.';
      console.error('Product discovery failed', error);
    } finally {
      if (!destroyed && id === requestId) {
        grid?.setAttribute('aria-busy', 'false');
        if (moreButton) moreButton.disabled = false;
      }
    }
  }

  function update(patch) {
    filters = { ...filters, ...patch };
    if (filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice) {
      const swap = filters.minPrice;
      filters.minPrice = filters.maxPrice;
      filters.maxPrice = swap;
    }
    writeUrl();
    syncControls();
    renderActiveFilters();
    loaded = 0;
    load({ append: false });
  }

  function clearAll() {
    update({ ...emptyFilters(), search: filters.search });
  }

  function bind() {
    section.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-remove-filter]');
      if (remove && activeFilters?.contains(remove)) {
        const key = remove.dataset.removeFilter;
        if (Object.hasOwn(emptyFilters(), key)) update({ [key]: emptyFilters()[key] });
      }
      if (event.target.closest('[data-discovery-retry]')) load();
      if (event.target.closest('[data-discovery-reset]')) update(emptyFilters());
    });
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => update({ search: searchInput.value }), 350);
      });
      searchInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          clearTimeout(timer);
          update({ search: searchInput.value });
        }
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', () => update({ sort: sortSelect.value }));
    }

    if (rail) {
      rail.addEventListener('click', (event) => {
        const chip = event.target.closest('[data-facet]');
        if (!chip) return;
        const group = chip.dataset.facet;
        const value = chip.dataset.value || '';
        if (group === 'category') update({ category: filters.category === value ? '' : value });
        if (group === 'rating') {
          const step = Number(value);
          update({ minRating: filters.minRating === step ? null : step });
        }
      });

      const minInput = rail.querySelector('#pdr-price-min');
      const maxInput = rail.querySelector('#pdr-price-max');
      const readPrices = () => update({
        minPrice: minInput && minInput.value !== '' ? Number(minInput.value) : null,
        maxPrice: maxInput && maxInput.value !== '' ? Number(maxInput.value) : null,
      });
      minInput?.addEventListener('change', readPrices);
      maxInput?.addEventListener('change', readPrices);

      const saleInput = rail.querySelector('#pdr-sale');
      saleInput?.addEventListener('change', () => update({ onSale: saleInput.checked }));

      rail.querySelector('#pdr-clear')?.addEventListener('click', clearAll);
    }

    if (moreButton) {
      moreButton.addEventListener('click', () => load({ append: true }));
    }

    if (toggle && rail) {
      toggle.addEventListener('click', () => {
        const open = rail.classList.toggle('pdr-facets--open');
        toggle.setAttribute('aria-expanded', String(open));
      });
    }
  }

  function renderSortOptions() {
    if (!sortSelect) return;
    sortSelect.innerHTML = SORT_OPTIONS
      .map(([value, label]) => `<option value="${value}">${label}</option>`)
      .join('');
  }

  function destroy() {
    destroyed = true;
    clearTimeout(timer);
  }

  renderSortOptions();
  syncControls();
  renderActiveFilters();
  bind();
  load({ append: false });

  return {
    apply(patch) { update(patch); },
    clear: clearAll,
    reload() { loaded = 0; load({ append: false }); },
    destroy,
    get filters() { return { ...filters }; },
  };
}
