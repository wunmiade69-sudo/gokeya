/*
 * GOKEYA — "Shop by Market" categories screen.
 *
 * This is the one place where a shopper chooses a category. The homepage no
 * longer carries a second copy of the catalogue and the Discover page is the
 * one place with the full filterable result set; this page is the door into
 * it.
 *
 * Every number on this page comes from the server. The counts are the real
 * number of publicly listed products in each market, taken from the same
 * faceted catalogue search the Discover page uses. Nothing is counted,
 * estimated or ranked in the browser.
 *
 * A count that cannot be read is simply not shown. A count of zero is shown,
 * because zero is a real answer.
 */

import { MARKET_CATEGORIES } from './market-carousel.js';
import { tileSearchTerms } from './catalog-query.js';

// The entity strings are assembled from their parts on purpose: writing the
// literal "&" style entities here would be easy to mangle in transit.
const HTML_ESCAPES = {
  '&': '&' + 'amp;',
  '<': '&' + 'lt;',
  '>': '&' + 'gt;',
  '"': '&' + 'quot;',
  "'": '&' + '#39;',
};
const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** The address of the catalogue filtered down to one market. */
export function marketHref(marketId) {
  if (!marketId || marketId === 'other') return '/discover';
  return `/discover?category=${encodeURIComponent(marketId)}`;
}

/**
 * Reads the live product count of every market.
 *
 * A market that is a real store category (fashion, electronics, beauty,
 * foodstuffs, drinks) is counted by the category facet of the catalogue
 * search. A market that is a search term (shoes, bags, phones …) is counted
 * by running that search. The "other" market has no honest count — it is
 * everything that is not one of the named markets, and the catalogue cannot
 * say that without double counting — so it is never given a number.
 *
 * @param {(name: string, params: object) => Promise<any>} rpc
 * @returns {Promise<{ counts: Map<string, number>, total: number | null }>}
 */
export async function loadMarketCounts(rpc) {
  const counts = new Map();
  let total = null;

  const searchTerms = [];
  for (const market of MARKET_CATEGORIES) {
    const term = tileSearchTerms[market.id];
    if (term && !searchTerms.includes(term)) searchTerms.push(term);
  }

  const jobs = [rpc('search_public_catalog', {
    p_search: null, p_limit: 1, p_offset: 0,
  })];
  for (const term of searchTerms) {
    jobs.push(rpc('search_public_catalog', {
      p_search: term, p_limit: 1, p_offset: 0,
    }));
  }

  const results = await Promise.allSettled(jobs);
  const [overview, ...termResults] = results;

  if (overview.status === 'fulfilled') {
    const payload = overview.value;
    total = Number.isFinite(Number(payload?.total)) ? Number(payload.total) : null;
    const facets = Array.isArray(payload?.facets?.categories) ? payload.facets.categories : [];
    for (const entry of facets) {
      if (!entry || entry.value == null) continue;
      const count = Number(entry.count);
      if (Number.isFinite(count)) counts.set(String(entry.value), count);
    }
  }

  termResults.forEach((result, index) => {
    if (result.status !== 'fulfilled') return;
    const count = Number(result.value?.total);
    if (!Number.isFinite(count)) return;
    const term = searchTerms[index];
    for (const market of MARKET_CATEGORIES) {
      if (tileSearchTerms[market.id] === term && !counts.has(market.id)) {
        counts.set(market.id, count);
      }
    }
  });

  return { counts, total };
}

/**
 * Mount the categories screen into `container`.
 *
 * @param {HTMLElement} container
 * @param {{ rpc: Function, navigate?: Function }} ctx
 * @returns {{ destroy: () => void }}
 */
export function mountCategoriesPage(container, ctx = {}) {
  if (!container) throw new TypeError('mountCategoriesPage requires a container element.');
  const rpc = typeof ctx.rpc === 'function' ? ctx.rpc : async () => null;

  container.innerHTML = `
    <div class="page-wrap categories-page">
      <div class="page-head">
        <span class="eyebrow">THE MARKETPLACE</span>
        <h1>Shop by category</h1>
        <p>Pick a market and see everything GOKEYA has in it. Every count below is the number of products available right now.</p>
      </div>
      <div class="cat-grid" id="cat-grid">
        ${MARKET_CATEGORIES.map((market) => `
          <a class="cat-card" href="${marketHref(market.id)}" data-cat-id="${escapeHtml(market.id)}">
            <span class="cat-card-media">
              <img src="${escapeHtml(market.image)}" alt="${escapeHtml(market.alt)}" loading="lazy" decoding="async" width="800" height="1000">
            </span>
            <span class="cat-card-body">
              <span class="cat-card-label">${escapeHtml(market.label)}</span>
              <span class="cat-card-count" data-cat-count="${escapeHtml(market.id)}">Checking availability…</span>
              <span class="cat-card-cta">Explore ${'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'}</span>
            </span>
          </a>`).join('')}
      </div>
      <section class="cat-total" id="cat-total" hidden>
        <strong id="cat-total-value"></strong>
        <span>products are available across the GOKEYA marketplace right now.</span>
        <a class="text-link" href="/discover">Browse all products →</a>
      </section>
    </div>`;

  let destroyed = false;

  loadMarketCounts(rpc).then(({ counts, total }) => {
    if (destroyed) return;
    container.querySelectorAll('[data-cat-count]').forEach((node) => {
      const id = node.dataset.catCount;
      // A market with no honest count keeps no number at all.
      if (!counts.has(id)) { node.textContent = 'View the products'; node.classList.add('cat-card-count--none'); return; }
      const count = counts.get(id);
      node.textContent = plural(count, 'product');
    });
    const totalNode = container.querySelector('#cat-total');
    const totalValue = container.querySelector('#cat-total-value');
    if (totalNode && totalValue && total != null) {
      totalValue.textContent = String(total);
      totalNode.hidden = false;
    }
  }).catch(() => {
    if (destroyed) return;
    container.querySelectorAll('[data-cat-count]').forEach((node) => {
      node.textContent = 'View the products';
      node.classList.add('cat-card-count--none');
    });
  });

  return {
    destroy() { destroyed = true; },
  };
}
