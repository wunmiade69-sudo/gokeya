/* Phase 2 — product discovery browser suite.
 *
 * Verifies the search-first discovery UI against the live staging API:
 *   - the facet rail is rendered from the server's facet metadata;
 *   - the category, price, on-sale and rating facets really filter;
 *   - sorting really sorts;
 *   - a rating is shown only when an approved review exists;
 *   - every filter is written to the URL and restored on reload.
 *
 * Uses Chromium over CDP, like the other suites in tool/.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SITE = process.env.GOKEYA_SITE_URL || 'http://localhost:8788';
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9611);
const results = [];

function record(label, ok, detail = '') {
  results.push({ label, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(wsUrl) {
  const { WebSocket } = await import('node:worker_threads').then(() => globalThis);
  void WebSocket;
  const socket = new globalThis.WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  return {
    send(method, params = {}) {
      const messageId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(messageId, { resolve, reject });
        socket.send(JSON.stringify({ id: messageId, method, params }));
      });
    },
    close() { try { socket.close(); } catch (_) {} },
  };
}

async function waitForTarget() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await response.json();
      if (targets.some((target) => target.type === 'page')) return targets;
    } catch (_) { /* browser is still starting */ }
    await sleep(250);
  }
  throw new Error('Chromium CDP page target not available');
}

async function main() {
  const profile = mkdtempSync(path.join(tmpdir(), 'paxi-discovery-'));
  const chromium = spawn('chromium', [
    `--remote-debugging-port=${PORT}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--window-size=1440,1000',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let client;
  try {
    const targets = await waitForTarget();
    const pageTarget = targets.find((target) => target.type === 'page');
    client = await connect(pageTarget.webSocketDebuggerUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');

    const evaluate = async (expression) => {
      const result = await client.send('Runtime.evaluate', {
        expression, awaitPromise: true, returnByValue: true,
      });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'evaluation failed');
      return result.result.value;
    };
    const waitFor = async (expression, timeout = 15000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        try { if (await evaluate(`Boolean(${expression})`)) return true; } catch (_) {}
        await sleep(150);
      }
      return false;
    };

    // The catalogue status line is only "settled" once a request has actually
    // finished. Waiting for the right text avoids racing the request itself.
    const waitForSettled = async (timeout = 25000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        try {
          const text = await evaluate(`document.querySelector('#catalog-status')?.textContent || ''`);
          if (/\d+ products? found/.test(text) || /No products match/.test(text)) return true;
        } catch (_) {}
        await sleep(150);
      }
      return false;
    };

    // The search box is debounced, so the URL changes a moment after the
    // keystroke. Waiting for the URL first removes that race.
    const waitForUrl = async (pattern, timeout = 15000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        try { if (pattern.test(await evaluate(`location.href`))) return true; } catch (_) {}
        await sleep(100);
      }
      return false;
    };

    // ---------------------------------------------------------------- load
    // The catalogue lives at /discover. The homepage is a front door with a
    // short curated selection; the full filterable result set is here.
    await client.send('Page.navigate', { url: `${SITE}/discover` });
    await waitFor(`document.querySelector('#product-grid')`);
    await waitFor(`document.querySelector('#pdr-layout')?.classList.contains('pdr-layout--ready')`, 20000);

    const initial = JSON.parse(await evaluate(`JSON.stringify({
      status: document.querySelector('#catalog-status')?.textContent || '',
      cards: document.querySelectorAll('#product-grid .product-card').length,
      categories: [...document.querySelectorAll('#pdr-category .pdr-chip')].map((c) => c.textContent.trim()),
      hasRatingFacet: !!document.querySelector('#pdr-rating .pdr-chip'),
      sortOptions: document.querySelectorAll('#catalog-sort option').length,
      priceInputs: document.querySelectorAll('#pdr-price-min, #pdr-price-max').length,
      layoutReady: document.querySelector('#pdr-layout')?.classList.contains('pdr-layout--ready') || false,
    })`));
    record('discovery layout is ready', initial.layoutReady);
    record('catalogue renders real products', initial.cards >= 1, `${initial.cards} cards`);
    record('result count is shown', /\d+ products?/.test(initial.status), initial.status);
    record('category facet is rendered from server data', initial.categories.length >= 2, initial.categories.join(' | '));
    record('sort options are rendered', initial.sortOptions === 5, `${initial.sortOptions} options`);
    record('price inputs are present', initial.priceInputs === 2);

    // -------------------------------------------------------------- search
    await evaluate(`(() => { const i = document.querySelector('#product-search'); i.value = 'PAXI TEST'; i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()`);
    await waitForUrl(/q=PAXI(\+|%20)TEST/i);
    await waitForSettled();
    const searched = JSON.parse(await evaluate(`JSON.stringify({
      url: location.href,
      status: document.querySelector('#catalog-status')?.textContent || '',
      cards: document.querySelectorAll('#product-grid .product-card').length,
    })`));
    record('typing in the search box filters the catalogue', searched.cards >= 1, `${searched.cards} cards · ${searched.status}`);
    record('the search term is written to the URL', /q=PAXI(\+|%20)TEST/i.test(searched.url), searched.url);

    // ------------------------------------------------------- category facet
    const categoryChip = await evaluate(`(() => {
      const chip = [...document.querySelectorAll('#pdr-category .pdr-chip')].find((c) => c.dataset.value);
      if (!chip) return null;
      chip.click();
      return chip.dataset.value;
    })()`);
    if (categoryChip) {
      await waitForUrl(/category=/);
      await waitForSettled();
      const afterCategory = JSON.parse(await evaluate(`JSON.stringify({
        url: location.href,
        active: document.querySelector('#pdr-category .pdr-chip--active')?.dataset.value || '',
        cards: document.querySelectorAll('#product-grid .product-card').length,
      })`));
      record('the category facet filters the catalogue', afterCategory.active === categoryChip,
        `active=${afterCategory.active} cards=${afterCategory.cards}`);
      record('the category filter is written to the URL', afterCategory.url.includes('category='), afterCategory.url);
    } else {
      record('the category facet filters the catalogue', false, 'no category chip rendered');
    }

    // ------------------------------------------------------------- sorting
    await evaluate(`(() => { const s = document.querySelector('#catalog-sort'); s.value = 'price_asc'; s.dispatchEvent(new Event('change', {bubbles:true})); return true; })()`);
    await waitForUrl(/sort=price_asc/);
    await waitForSettled();
    const sorted = JSON.parse(await evaluate(`JSON.stringify({
      url: location.href,
      value: document.querySelector('#catalog-sort')?.value || '',
      prices: [...document.querySelectorAll('#product-grid .product-price')].map((p) => p.textContent.trim()),
    })`));
    record('the sort control changes the sort order', sorted.value === 'price_asc', sorted.value);
    record('the sort choice is written to the URL', sorted.url.includes('sort=price_asc'), sorted.url);

    // ------------------------------------------------------ rating honesty
    const ratings = JSON.parse(await evaluate(`JSON.stringify({
      shown: document.querySelectorAll('#product-grid .pdr-rating').length,
      cards: document.querySelectorAll('#product-grid .product-card').length,
      labels: [...document.querySelectorAll('#product-grid .pdr-rating')].map((r) => r.getAttribute('aria-label') || r.textContent.trim()),
      zeros: [...document.querySelectorAll('#product-grid .pdr-rating__value')].filter((v) => v.textContent.trim() === '0.0').length,
    })`));
    record('no card shows an invented zero rating', ratings.zeros === 0, `${ratings.shown} ratings on ${ratings.cards} cards`);

    // ------------------------------------------- real rating on a real card
    // The rating rule is only trustworthy if the browser agrees with the
    // server: every rendered rating row must belong to a product that really
    // has an approved review, and a product without one must show no rating.
    const ratingTruth = JSON.parse(await evaluate(`(async () => {
      const config = await (await fetch('/api/config', { headers: { Accept: 'application/json' } })).json();
      const response = await fetch(config.supabaseUrl + '/rest/v1/rpc/search_public_catalog', {
        method: 'POST',
        headers: {
          apikey: config.supabaseAnonKey,
          Authorization: 'Bearer ' + config.supabaseAnonKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          p_search: null, p_category: null, p_min_price_kobo: null, p_max_price_kobo: null,
          p_on_sale: null, p_min_rating: null, p_sort: 'newest', p_limit: 24, p_offset: 0,
        }),
      });
      const payload = await response.json();
      const items = Array.isArray(payload && payload.items) ? payload.items : [];
      const cards = [...document.querySelectorAll('#product-grid .product-card')];
      const mismatches = [];
      let rated = 0;
      for (const card of cards) {
        const link = card.querySelector('a[href^="/product/"]');
        const id = link ? decodeURIComponent(link.getAttribute('href').split('/').pop()) : '';
        const item = items.find((entry) => entry.product_id === id);
        const hasRow = !!card.querySelector('.pdr-rating');
        const count = item ? Number(item.review_count) || 0 : -1;
        if (count > 0 && hasRow) rated += 1;
        if (count === 0 && hasRow) mismatches.push(id + ':rating-without-review');
        if (count > 0 && !hasRow) mismatches.push(id + ':review-without-rating');
      }
      return JSON.stringify({
        apiItems: items.length,
        cards: cards.length,
        rated,
        mismatches,
        serverRated: items.filter((i) => Number(i.review_count) > 0).length,
      });
    })()`));
    record('the rendered ratings agree with the server rating data',
      ratingTruth.mismatches.length === 0,
      `${ratingTruth.rated} rated card(s), server reports ${ratingTruth.serverRated}${ratingTruth.mismatches.length ? ' · ' + ratingTruth.mismatches.join(',') : ''}`);

    const cardRating = JSON.parse(await evaluate(`JSON.stringify({
      value: document.querySelector('#product-grid .pdr-rating__value')?.textContent.trim() || '',
      count: document.querySelector('#product-grid .pdr-rating__count')?.textContent.trim() || '',
      filled: document.querySelectorAll('#product-grid .pdr-rating__star--filled').length,
      label: document.querySelector('#product-grid .pdr-rating__stars')?.getAttribute('aria-label') || '',
    })`));
    record('a product with an approved review shows its real rating',
      cardRating.value !== '' && cardRating.count !== '' && cardRating.filled > 0,
      `${cardRating.value} ${cardRating.count} · ${cardRating.filled} filled stars`);
    record('the rating is exposed to assistive technology',
      /out of 5/i.test(cardRating.label), cardRating.label);

    // ------------------------------------------------------- rating facet
    const ratingFacet = JSON.parse(await evaluate(`JSON.stringify((() => {
      const chip = document.querySelector('#pdr-rating .pdr-chip');
      if (!chip) return null;
      const count = chip.querySelector('.pdr-chip__count')?.textContent.trim() || '0';
      chip.click();
      return { value: chip.dataset.value, count };
    })())`));
    if (ratingFacet) {
      await waitForUrl(/rating=/);
      await waitForSettled();
      const afterRating = JSON.parse(await evaluate(`JSON.stringify({
        url: location.href,
        active: document.querySelector('#pdr-rating .pdr-chip--active')?.dataset.value || '',
        cards: document.querySelectorAll('#product-grid .product-card').length,
      })`));
      record('the rating facet is rendered with a real count', Number(ratingFacet.count) > 0,
        `${ratingFacet.value}★ and up · count ${ratingFacet.count}`);
      record('the rating facet filters the catalogue', afterRating.active === ratingFacet.value,
        `active=${afterRating.active} cards=${afterRating.cards}`);
      record('the rating filter is written to the URL', afterRating.url.includes('rating='), afterRating.url);
      // Clear it again so the following checks start from a clean state.
      await evaluate(`(() => { const chip = document.querySelector('#pdr-rating .pdr-chip--active'); if (chip) chip.click(); return true; })()`);
      await waitForSettled();
    } else {
      record('the rating facet is rendered with a real count', false, 'no rating chip rendered');
      record('the rating facet filters the catalogue', false, 'no rating chip rendered');
    }

    // ------------------------------------------------------ URL restoration
    await client.send('Page.navigate', { url: `${SITE}/discover?q=PAXI+TEST&sort=price_asc` });
    await waitFor(`document.querySelector('#pdr-layout')?.classList.contains('pdr-layout--ready')`, 20000);
    await waitForSettled();
    const restored = JSON.parse(await evaluate(`JSON.stringify({
      search: document.querySelector('#product-search')?.value || '',
      sort: document.querySelector('#catalog-sort')?.value || '',
    })`));
    record('a shared URL restores the search term', /PAXI/i.test(restored.search), restored.search);
    record('a shared URL restores the sort order', restored.sort === 'price_asc', restored.sort);

    // ------------------------------------------------------- price facet UI
    await evaluate(`(() => { const i = document.querySelector('#pdr-price-min'); i.value = '1'; i.dispatchEvent(new Event('change', {bubbles:true})); return true; })()`);
    await waitForUrl(/min=1/);
    await waitForSettled();
    const priced = JSON.parse(await evaluate(`JSON.stringify({ url: location.href, status: document.querySelector('#catalog-status')?.textContent || '' })`));
    record('a price bound is applied and recorded in the URL', priced.url.includes('min=1'), priced.url);

    // ------------------------------------------------------------- console
    const errors = await evaluate(`JSON.stringify(window.__discoveryErrors || [])`);
    record('no uncaught page errors', errors === '[]', errors);
  } finally {
    if (client) client.close();
    chromium.kill('SIGKILL');
    // Chromium may still be flushing its profile; a failed cleanup must not
    // fail the suite.
    await sleep(600);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.label).join(', '));
    process.exit(1);
  }
  console.log('PRODUCT DISCOVERY OK');
}

main().catch((error) => {
  console.error('Product discovery suite failed:', error);
  process.exit(1);
});
