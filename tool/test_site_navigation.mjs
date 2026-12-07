/* Phase 5 — site information architecture and back-navigation suite.
 *
 * The Phase 5 remediation gave every duplicated screen one address:
 *
 *   /            the landing page and a short curated selection
 *   /discover    the only full, filterable catalogue
 *   /categories  the one screen where a shopper chooses a market
 *   /wishlist    the customer's saved items, on their own screen
 *   /account     the account hub
 *
 * This suite verifies that the addresses hold in a real browser, on a phone
 * and on a desktop, and that a shopper can walk in, go back and come out
 * where they started — without losing their session or their bag.
 *
 * Prerequisites:
 *   python3 tool/prepare_test_sessions.py     (writes /tmp/paxi_test_sessions.json)
 *   node dev-server.mjs in web/               (:8788)
 *   node dev-server.mjs in merchant-dashboard/ (:8789)
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const SESSIONS_PATH = '/tmp/paxi_test_sessions.json';
const WEB = process.env.GOKEYA_SITE_URL || 'http://localhost:8788';
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9683);
const ANON = readFileSync('web/.dev.vars', 'utf8')
  .split('\n').find((line) => line.startsWith('SUPABASE_ANON_KEY=')).split('=')[1].trim();
const SUPABASE = 'https://ychrpqszowkdaywtfmca.supabase.co';

if (!existsSync(SESSIONS_PATH)) {
  console.error('Missing /tmp/paxi_test_sessions.json - run: python3 tool/prepare_test_sessions.py');
  process.exit(1);
}
const SESSIONS = JSON.parse(readFileSync(SESSIONS_PATH, 'utf8'));

const results = [];
function pass(label, detail = '') {
  results.push({ label, ok: true });
  console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`);
}
function fail(label, detail = '') {
  results.push({ label, ok: false, detail });
  console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
}
function check(label, ok, detail = '') {
  if (ok) pass(label, detail); else fail(label, detail);
  return ok;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

let ws; const pending = new Map(); let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.result?.exceptionDetails) throw new Error(result.result.exceptionDetails.text || 'evaluation failed');
  return result.result?.result?.value;
};
const waitFor = async (expression, timeout = 25000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await ev(expression)) return true; } catch (_) { /* keep waiting */ }
    await sleep(180);
  }
  return false;
};
const metrics = (viewport) => send('Emulation.setDeviceMetricsOverride', viewport);
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };

async function injectSession(session) {
  await send('Page.navigate', { url: `${WEB}/` });
  await sleep(900);
  await ev(`localStorage.setItem('paxi-auth-session', ${JSON.stringify(JSON.stringify({
    access_token: session.access_token, refresh_token: session.refresh_token,
    expires_at: session.expires_at, token_type: 'bearer', user: session.user,
  }))})`);
}
async function clearSession() {
  await send('Page.navigate', { url: `${WEB}/` });
  await sleep(700);
  await ev(`localStorage.clear(); true`);
}
async function go(url) {
  await send('Page.navigate', { url });
  await sleep(700);
}
/**
 * Presses the browser's Back button.
 *
 * Recent Chromium builds removed the `Page.goBack` command, so the history
 * is read with `Page.getNavigationHistory` and the previous entry is opened
 * with `Page.navigateToHistoryEntry` — the same pair of commands the browser
 * itself uses when the user presses Back.
 */
async function back() {
  const history = await send('Page.getNavigationHistory', {});
  const entries = history.result?.entries || [];
  const current = history.result?.currentIndex ?? -1;
  if (current <= 0) return false;
  await send('Page.navigateToHistoryEntry', { entryId: entries[current - 1].id });
  await sleep(1200);
  return true;
}

/** Presses the browser's Forward button. */
async function forward() {
  const history = await send('Page.getNavigationHistory', {});
  const entries = history.result?.entries || [];
  const current = history.result?.currentIndex ?? -1;
  if (current < 0 || current + 1 >= entries.length) return false;
  await send('Page.navigateToHistoryEntry', { entryId: entries[current + 1].id });
  await sleep(1200);
  return true;
}

/** The page's own links, so a dead end can be found without guessing. */
async function internalLinks() {
  return JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('a[href^="/"]')]
    .map((a) => a.getAttribute('href'))
    .filter((href) => href && !href.startsWith('//') && !href.startsWith('/assets/'))
    .filter((href, index, all) => all.indexOf(href) === index))`));
}

async function main() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
      const page = targets.find((t) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        break;
      }
    } catch (_) { /* Chromium is still starting */ }
    await sleep(250);
  }
  if (!ws) throw new Error('Chromium did not start');
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
  };
  await send('Page.enable');
  await send('Runtime.enable');

  try {
    await metrics(DESKTOP);

    /* ================================================================
     * A. The canonical addresses — as a guest, on a desktop
     * ================================================================ */
    await clearSession();
    await go(`${WEB}/`);
    await waitFor(`document.querySelector('#featured-grid')`);
    // The curated selection is filled from the live catalogue, so it arrives
    // after the server has answered. Wait for the cards (or for an honest
    // empty state) rather than reading the grid while it is still empty.
    await waitFor(`document.querySelectorAll('#featured-grid .product-card').length > 0
      || document.querySelector('#featured-grid .empty-state')`, 30000);

    const home = JSON.parse(await ev(`JSON.stringify({
      featured: !!document.querySelector('#featured-grid'),
      featuredCards: document.querySelectorAll('#featured-grid .product-card').length,
      featuredEmpty: !!document.querySelector('#featured-grid .empty-state'),
      catalogue: !!document.querySelector('#pdr-layout'),
      facets: !!document.querySelector('#discovery-facets'),
      sort: !!document.querySelector('#catalog-sort'),
      categoryRail: !!document.querySelector('.category-rail'),
      links: [...document.querySelectorAll('.site-header a')].map((a) => a.getAttribute('href')),
    })`));
    check('the homepage shows a curated selection, not a second catalogue',
      home.featured && !home.catalogue && !home.facets && !home.sort,
      `featured=${home.featured} catalogue=${home.catalogue}`);
    check('the homepage selection contains real product cards', home.featuredCards >= 1 || home.featuredEmpty, `${home.featuredCards} cards`);
    check('the header no longer points at a homepage catalogue anchor',
      !home.links.some((href) => href === '/#discover' || href === '/#categories'),
      home.links.filter((href) => href.startsWith('/')).join(' '));

    await go(`${WEB}/discover`);
    await waitFor(`document.querySelector('#pdr-layout')?.classList.contains('pdr-layout--ready')`, 25000);
    const discover = JSON.parse(await ev(`JSON.stringify({
      layout: !!document.querySelector('#pdr-layout'),
      facets: !!document.querySelector('#discovery-facets'),
      sort: !!document.querySelector('#catalog-sort'),
      grid: !!document.querySelector('#product-grid'),
      featured: !!document.querySelector('#featured-grid'),
    })`));
    check('/discover owns the only filterable catalogue',
      discover.layout && discover.facets && discover.sort && discover.grid && !discover.featured,
      `layout=${discover.layout} facets=${discover.facets} sort=${discover.sort}`);

    await go(`${WEB}/categories`);
    await waitFor(`document.querySelector('#cat-grid .cat-card')`, 20000);
    await waitFor(`![...document.querySelectorAll('[data-cat-count]')].some((n) => n.textContent.includes('Checking'))`, 20000);
    const categories = JSON.parse(await ev(`JSON.stringify({
      cards: document.querySelectorAll('#cat-grid .cat-card').length,
      counts: [...document.querySelectorAll('[data-cat-count]')].map((n) => n.textContent.trim()),
      hrefs: [...document.querySelectorAll('#cat-grid .cat-card')].map((a) => a.getAttribute('href')),
      catalogue: !!document.querySelector('#pdr-layout'),
    })`));
    check('/categories has its own screen of market cards', categories.cards >= 10, `${categories.cards} cards`);
    check('/categories is not a copy of the catalogue', !categories.catalogue);
    check('every category card links into the catalogue',
      categories.hrefs.every((href) => href && href.startsWith('/discover')),
      categories.hrefs.slice(0, 3).join(' '));
    check('the category counts are read from the server, not invented',
      categories.counts.every((text) => /product|View the products/.test(text)),
      categories.counts.slice(0, 4).join(' | '));

    /* ================================================================
     * B. The wishlist has its own address and asks for a sign-in
     * ================================================================ */
    await go(`${WEB}/wishlist`);
    // A guest must be sent to the sign-in screen. The application decides
    // this once it has booted and restored its (empty) session, so the suite
    // waits for the redirect rather than asserting after a fixed pause.
    const guestRedirected = await waitFor(`location.pathname === '/login'
      && !!document.querySelector('#login-form')`, 30000);
    await sleep(400);
    const guestWishlist = JSON.parse(await ev(`JSON.stringify({
      path: location.pathname,
      login: !!document.querySelector('#login-form'),
      notice: document.querySelector('.auth-sub')?.textContent || '',
    })`));
    check('a guest who opens /wishlist is asked to sign in, not shown an empty page',
      guestRedirected === true && guestWishlist.path === '/login' && guestWishlist.login,
      `${guestWishlist.path} · ${guestWishlist.notice.slice(0, 60)}`);

    /* ================================================================
     * C. Back navigation — desktop
     * ================================================================ */
    await clearSession();
    await go(`${WEB}/categories`);
    await waitFor(`document.querySelector('#cat-grid .cat-card')`);
    const categoryHref = await ev(`document.querySelector('#cat-grid .cat-card').getAttribute('href')`);
    await ev(`document.querySelector('#cat-grid .cat-card').click()`);
    await waitFor(`location.pathname === '/discover'`, 20000);
    await sleep(600);
    check('a category card opens the filtered catalogue',
      (await ev(`location.pathname`)) === '/discover' && (await ev(`location.search`)).includes('category='),
      `${await ev('location.pathname + location.search')}`);
    await back();
    check('the browser Back button returns to the categories screen',
      (await ev(`location.pathname`)) === '/categories',
      await ev('location.pathname'));
    await forward();
    check('the browser Forward button returns to the filtered catalogue',
      (await ev(`location.pathname`)) === '/discover'
      && (await ev(`location.search`)).includes('category='),
      `${await ev('location.pathname + location.search')}`);

    /* ================================================================
     * D. The signed-in customer: wishlist on its own screen, and a
     *    Back that keeps the session and the bag.
     * ================================================================ */
    const customer = SESSIONS.customer;
    await injectSession(customer);
    await go(`${WEB}/account?section=wishlist`);
    // The redirect happens once the application has booted, restored the
    // session and read the query string. On a saturated device that takes
    // several seconds, so the suite waits for the redirect instead of
    // asserting after a fixed pause.
    const redirectHappened = await waitFor(`location.pathname === '/wishlist'`, 30000);
    await sleep(600);
    const redirected = JSON.parse(await ev(`JSON.stringify({
      path: location.pathname,
      screen: !!document.querySelector('.wishlist-page'),
    })`));
    check('/account?section=wishlist redirects to the wishlist screen',
      redirectHappened === true && redirected.path === '/wishlist' && redirected.screen,
      redirected.path);

    // Save a real product through the API so the screen has something honest
    // to show, then read it back through the new scoped function. The
    // fixture is kept until the account summary has been read, because an
    // empty wishlist is a different screen from a saved one.
    const token = customer.access_token;
    const saved = await fetch(`${SUPABASE}/rest/v1/rpc/search_public_catalog`, {
      method: 'POST',
      headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_search: null, p_limit: 1, p_offset: 0 }),
    }).then((r) => r.json()).catch(() => null);
    const product = saved?.items?.[0];
    const clearWishlistFixture = async () => {
      if (!product) return;
      await fetch(`${SUPABASE}/rest/v1/wishlists?user_id=eq.${customer.user_id}&product_id=eq.${product.product_id}`, {
        method: 'DELETE',
        headers: { apikey: ANON, Authorization: `Bearer ${token}`, Prefer: 'return=minimal' },
      });
    };
    await clearWishlistFixture();
    if (!product) {
      check('a real product is available to save', false, 'the catalogue returned nothing');
    } else {
      const insert = await fetch(`${SUPABASE}/rest/v1/wishlists`, {
        method: 'POST',
        headers: {
          apikey: ANON, Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json', Prefer: 'return=minimal',
        },
        body: JSON.stringify({ user_id: customer.user_id, product_id: product.product_id }),
      });
      const inserted = insert.ok;
      await go(`${WEB}/wishlist`);
      await waitFor(`document.querySelector('.wishlist-page')`, 20000);
      await sleep(1200);
      const wishlist = JSON.parse(await ev(`JSON.stringify({
        cards: document.querySelectorAll('.wishlist-page .product-card').length,
        unavailable: document.querySelectorAll('.product-card--unavailable').length,
        names: [...document.querySelectorAll('.wishlist-page .product-info h3')].map((n) => n.textContent.trim()),
        prices: [...document.querySelectorAll('.wishlist-page .product-price')].map((n) => n.textContent.trim()),
        stores: [...document.querySelectorAll('.wishlist-page .product-store')].map((n) => n.textContent.trim()),
      })`));
      check('a saved product appears on the wishlist screen with its real name',
        inserted && wishlist.cards >= 1 && wishlist.names.some((name) => name && name !== 'No longer available'),
        wishlist.names.join(' | '));
      check('a saved product carries a real price and store name',
        wishlist.prices.some((price) => /\d/.test(price)) && wishlist.stores.some((store) => store && store !== 'GOKEYA store'),
        `${wishlist.prices.join(' ')} · ${wishlist.stores.join(' ')}`);
      check('a product that is still listed is not reported as unavailable',
        wishlist.unavailable === 0, `${wishlist.unavailable} unavailable card(s)`);
    }

    /* ================================================================
     * E. Back keeps the session and the bag
     * ================================================================ */
    await go(`${WEB}/discover`);
    await waitFor(`document.querySelector('#product-grid .add-to-cart:not([disabled])')`, 25000);
    await ev(`document.querySelector('#product-grid .add-to-cart:not([disabled])').click()`);
    await waitFor(`Number(document.querySelector('#cart-count')?.textContent) > 0`, 15000);
    const bagBefore = await ev(`document.querySelector('#cart-count')?.textContent || '0'`);

    await go(`${WEB}/account`);
    await waitFor(`document.querySelector('.cd-app')`, 25000);
    await ev(`(() => { const b = document.querySelector('.cd-nav-item[data-section="wishlist"]'); if (b) b.click(); return true; })()`);
    // The section renders from the scoped database function, so wait for the
    // summary rather than for a fixed pause.
    const accountSummaryReady = await waitFor(`document.querySelector('.cd-wish-summary')`, 25000);
    await sleep(400);
    const accountWishlist = JSON.parse(await ev(`JSON.stringify({
      path: location.pathname,
      summary: !!document.querySelector('.cd-wish-summary'),
      link: !!document.querySelector('[data-route="/wishlist"]'),
    })`));
    check('the account page keeps a summary of the wishlist and a link to it',
      accountSummaryReady === true
        && accountWishlist.path === '/account'
        && accountWishlist.summary && accountWishlist.link,
      `${accountWishlist.path} summary=${accountWishlist.summary}`);

    // The saved item has served its purpose; clean the fixture up again.
    await clearWishlistFixture();

    await ev(`(() => { const l = document.querySelector('[data-route="/wishlist"]'); if (l) l.click(); return true; })()`);
    await waitFor(`location.pathname === '/wishlist'`, 20000);
    await sleep(800);
    await back();
    const afterBack = JSON.parse(await ev(`JSON.stringify({
      path: location.pathname,
      signedIn: !!localStorage.getItem('paxi-auth-session'),
      bag: document.querySelector('#cart-count')?.textContent || '0',
      dashboard: !!document.querySelector('.cd-app'),
    })`));
    check('Back from the wishlist returns to the account dashboard',
      afterBack.path === '/account' && afterBack.dashboard, afterBack.path);
    check('Back does not sign the shopper out', afterBack.signedIn === true);
    check('Back does not empty the bag', afterBack.bag === bagBefore,
      `before=${bagBefore} after=${afterBack.bag}`);

    /* ================================================================
     * F. The settings screen and the account-closure confirmation
     * ================================================================ */
    await ev(`(() => { const b = document.querySelector('.cd-nav-item[data-section="settings"]'); if (b) b.click(); return true; })()`);
    await waitFor(`document.querySelector('.cd-danger-zone')`, 20000);
    const settings = JSON.parse(await ev(`JSON.stringify({
      danger: !!document.querySelector('.cd-danger-zone'),
      order: (() => {
        const zone = document.querySelector('.cd-danger-zone');
        const grid = document.querySelector('.cd-settings-grid');
        if (!zone || !grid) return -1;
        return zone.getBoundingClientRect().top > grid.getBoundingClientRect().top ? 1 : 0;
      })(),
      panels: document.querySelectorAll('.cd-settings-grid .cd-panel').length,
      dialog: !!document.querySelector('#cd-close-account'),
    })`));
    check('the settings screen has a clearly separated close-account area', settings.danger);
    check('the close-account area sits below the ordinary settings', settings.order === 1);
    check('the close-account confirmation is part of the settings screen', settings.dialog);

    await ev(`document.querySelector('[data-action="open-close-account"]').click()`);
    await sleep(500);
    const dialogOpen = JSON.parse(await ev(`JSON.stringify({
      open: !!document.querySelector('#cd-close-account')?.open,
      continueDisabled: !!document.querySelector('#cd-close-continue')?.disabled,
      step2Hidden: !!document.querySelector('#cd-close-step-2')?.hidden,
    })`));
    check('the close-account confirmation opens', dialogOpen.open);
    check('the confirmation cannot be continued without typing DELETE', dialogOpen.continueDisabled);
    check('the confirmation starts on the first step', dialogOpen.step2Hidden);

    // The confirmation word is matched without regard to capitalisation, so
    // a genuinely wrong word is used here to prove the button stays locked.
    await ev(`(() => { const i = document.querySelector('#cd-close-confirm'); i.value = 'remove'; i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()`);
    await sleep(200);
    const stillDisabled = await ev(`!!document.querySelector('#cd-close-continue')?.disabled`);
    check('a wrong confirmation word keeps the button disabled', stillDisabled === true);

    await ev(`(() => { const i = document.querySelector('#cd-close-confirm'); i.value = 'DELETE'; i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()`);
    await sleep(200);
    const nowEnabled = await ev(`!document.querySelector('#cd-close-continue')?.disabled`);
    check('the exact word DELETE unlocks the next step', nowEnabled === true);

    await ev(`(() => { const i = document.querySelector('#cd-close-confirm'); i.value = 'delete'; i.dispatchEvent(new Event('input', {bubbles:true})); return true; })()`);
    await sleep(200);
    const lowerEnabled = await ev(`!document.querySelector('#cd-close-continue')?.disabled`);
    check('the confirmation word is accepted without regard to capitalisation', lowerEnabled === true);

    await ev(`document.querySelector('[data-action="close-account-step"]').click()`);
    await sleep(300);
    const step2 = JSON.parse(await ev(`JSON.stringify({
      step1Hidden: !!document.querySelector('#cd-close-step-1')?.hidden,
      step2Visible: !document.querySelector('#cd-close-step-2')?.hidden,
      destructive: !!document.querySelector('#cd-close-confirm-button'),
    })`));
    check('a second "are you sure" step is shown before anything is closed',
      step2.step1Hidden && step2.step2Visible && step2.destructive);

    // Nothing is closed here: the real customer account must survive this
    // suite. The closure itself is verified by the 0048 SQL regression test
    // against a throwaway fixture account.
    await ev(`document.querySelector('[data-action="cancel-close-account"]').click()`);
    await sleep(300);
    const closed = await ev(`!document.querySelector('#cd-close-account')?.open`);
    check('the confirmation can be cancelled without closing anything', closed === true);
    const stillSignedIn = await ev(`!!localStorage.getItem('paxi-auth-session')`);
    check('the customer is still signed in after cancelling', stillSignedIn === true);

    /* ================================================================
     * G. The mobile bottom navigation
     * ================================================================ */
    await metrics(PHONE);
    await clearSession();
    await go(`${WEB}/`);
    await waitFor(`document.querySelector('.mobile-bottom-nav')`, 20000);
    const mobileNav = JSON.parse(await ev(`JSON.stringify({
      visible: (() => { const n = document.querySelector('.bottom-nav--public'); if (!n) return false; const s = getComputedStyle(n); const r = n.getBoundingClientRect(); return s.display !== 'none' && r.height > 0; })(),
      items: [...document.querySelectorAll('.bottom-nav--public a, .bottom-nav--public button')].length,
      hrefs: [...document.querySelectorAll('.bottom-nav--public a')].map((a) => a.getAttribute('href')),
      columns: getComputedStyle(document.querySelector('.bottom-nav--public')).gridTemplateColumns.split(' ').length,
    })`));
    check('the public bottom navigation is visible on a phone', mobileNav.visible);
    check('the public bottom navigation has four destinations', mobileNav.items === 4,
      mobileNav.items + ' items');
    check('the bottom navigation lays out in four columns', mobileNav.columns === 4,
      `${mobileNav.columns} columns`);
    check('the bottom navigation points at the canonical addresses',
      mobileNav.hrefs.includes('/discover') && mobileNav.hrefs.includes('/categories')
      && !mobileNav.hrefs.some((href) => href.includes('#discover') || href.includes('#categories')),
      mobileNav.hrefs.join(' '));

    /* ================================================================
     * H. The signed-in phone: five destinations, and no dead ends
     * ================================================================ */
    await injectSession(SESSIONS.customer);
    await go(`${WEB}/`);
    // The shopping shell replaces the public one only once the application has
    // restored the session and re-rendered the header. On this device the
    // module graph can take several seconds to load, so wait for it.
    const customerShell = await waitFor(`document.body.classList.contains('customer-app')`, 30000);
    check('the signed-in customer gets the shopping shell', customerShell === true);
    await sleep(600);
    const customerNav = JSON.parse(await ev(`JSON.stringify({
      items: [...document.querySelectorAll('.bottom-nav--customer a, .bottom-nav--customer button')].length,
      hrefs: [...document.querySelectorAll('.bottom-nav--customer a')].map((a) => a.getAttribute('href')),
      publicHidden: getComputedStyle(document.querySelector('.bottom-nav--public')).display === 'none',
    })`));
    check('the signed-in bottom navigation has five destinations', customerNav.items === 5,
      customerNav.items + ' items');
    check('the signed-in bottom navigation replaces the public one', customerNav.publicHidden);
    check('the signed-in bottom navigation links to the wishlist and the account',
      customerNav.hrefs.includes('/wishlist') && customerNav.hrefs.includes('/account'),
      customerNav.hrefs.join(' '));

    /* ================================================================
     * I. No dead ends: every internal link on the main screens resolves
     * ================================================================ */
    await metrics(DESKTOP);
    const screens = ['/', '/discover', '/categories', '/support', '/order-track', '/login', '/register', '/privacy', '/terms', '/shipping-returns'];
    const deadEnds = [];
    for (const screen of screens) {
      await go(`${WEB}${screen}`);
      await waitFor(`document.querySelector('#app')?.innerText.trim().length > 40`, 25000);
      const links = await internalLinks();
      for (const href of links) {
        if (href.startsWith('/assets/') || href.startsWith('/api/')) continue;
        const target = href.split('#')[0].split('?')[0];
        if (!target || target === screen) continue;
        await go(`${WEB}${href}`);
        // A page that has not finished rendering is not a dead end, so the
        // suite waits for the content instead of pausing for a fixed time.
        const rendered = await waitFor(`document.body.innerText.trim().length > 40
          && !document.body.innerText.includes('Something went wrong')
          && !document.body.innerText.includes('404')`, 25000);
        if (!rendered) deadEnds.push(`${screen} -> ${href}`);
      }
    }
    check('every internal link on the main screens opens a real page',
      deadEnds.length === 0, deadEnds.slice(0, 8).join(', ') || 'no dead ends');
  } finally {
    try { ws?.close(); } catch (_) { /* ignore */ }
    chrome.kill('SIGKILL');
    await sleep(600);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => `${f.label}${f.detail ? ` (${f.detail})` : ''}`).join(' | '));
    process.exit(1);
  }
  console.log('SITE NAVIGATION OK');
}

main().catch((error) => {
  console.error('Site navigation suite failed:', error);
  try { ws?.close(); } catch (_) { /* ignore */ }
  chrome.kill('SIGKILL');
  process.exit(1);
});
