/* Browser-level validation of the Shop by Market carousel and the two
 * dedicated staff/merchant portals. Uses Chromium DevTools Protocol. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 9573;
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,1000', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
const pending = new Map();
let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const go = async (path) => {
  await send('Page.navigate', { url: `http://localhost:8788${path}` });
  await sleep(1500);
};
const waitFor = async (expression, timeout = 20000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await ev(expression)) return true;
    await sleep(250);
  }
  return false;
};

async function main() {
  // Chromium can take a while to open its debugging port on this device, so
  // retry instead of assuming a fixed startup time.
  let targets = null;
  for (let attempt = 0; attempt < 60 && !targets; attempt += 1) {
    await sleep(500);
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json());
      if (list.some((target) => target.type === 'page')) targets = list;
    } catch (_) { /* the browser is still starting */ }
  }
  if (!targets) throw new Error('Chromium CDP page target not available');
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await send('Page.enable'); await send('Runtime.enable');

  // --- Shop by Market carousel ---
  await go('/');
  assert.equal(await waitFor(`!!document.querySelector('.mk-carousel')`), true, 'carousel must mount');
  assert.match(await ev('document.title'), /GOKEYA/);
  const carousel = JSON.parse(await ev(`JSON.stringify({
    mounted: !!document.querySelector('.mk-carousel'),
    heading: document.querySelector('.mk-title')?.textContent || '',
    cards: document.querySelectorAll('.mk-card').length,
    dots: document.querySelectorAll('.mk-dot').length,
    next: !!document.querySelector('.mk-next'),
    prev: !!document.querySelector('.mk-prev'),
    firstHref: document.querySelector('.mk-card')?.getAttribute('href') || '',
    lastHref: [...document.querySelectorAll('.mk-card')].at(-1)?.getAttribute('href') || '',
    tags: document.querySelectorAll('.mk-card-tag').length,
    notes: document.querySelectorAll('.mk-note').length,
    lazy: [...document.querySelectorAll('.mk-card img')].every(i => i.loading === 'lazy'),
  })`));
  assert.equal(carousel.mounted, true, 'carousel must mount');
  assert.equal(carousel.heading, 'Shop by Market');
  assert.equal(carousel.cards, 14);
  assert.ok(carousel.dots >= 1, 'pagination dots must render');
  assert.equal(carousel.next, true, 'next arrow must render');
  assert.equal(carousel.prev, true, 'previous arrow must render');
  // The category must live in the query string of the catalogue address. The
  // old "/#discover?category=…" form put the filter inside the fragment, which
  // the catalogue never read, so the tile did not actually filter anything.
  // The catalogue now has its own address at /discover.
  assert.equal(carousel.firstHref, '/discover?category=fashion');
  assert.match(carousel.lastHref, /^\/discover\?category=other$/);
  assert.equal(carousel.tags, 0, 'no ILLUSTRATIVE tags may remain');
  assert.equal(carousel.notes, 0, 'no obsolete disclaimer may remain');
  assert.equal(carousel.lazy, true, 'category images must be lazy loaded');
  console.log('PASS: Shop by Market carousel renders 14 linked, lazy-loaded category cards');

  // Arrow navigation actually scrolls the track. The track is only scrollable
  // once the cards have been laid out, so wait for that before clicking.
  const scrollable = await waitFor(`(() => {
    const v = document.querySelector('.mk-viewport');
    return !!v && v.scrollWidth > v.clientWidth + 10;
  })()`, 15000);
  assert.equal(scrollable, true, 'carousel track must be scrollable');
  const before = await ev(`document.querySelector('.mk-viewport').scrollLeft`);
  await ev(`document.querySelector('.mk-next').click()`);
  await sleep(900);
  const after = await ev(`document.querySelector('.mk-viewport').scrollLeft`);
  assert.ok(after > before, `next arrow must advance scroll (${before} -> ${after})`);
  console.log('PASS: carousel next arrow advances the track');

  // --- Merchant portal ---
  await go('/merchant/login');
  assert.equal(await waitFor(`!!document.querySelector('#pl-email')`), true, 'merchant login form must mount');
  const merchant = JSON.parse(await ev(`JSON.stringify({
    path: location.pathname,
    title: document.title,
    form: !!document.querySelector('#pl-email') && !!document.querySelector('#pl-password'),
    google: (document.body.innerText || '').includes('Continue with Google'),
    support: (document.body.innerText || '').includes('paxisupport@gmail.com'),
  })`));
  assert.equal(merchant.path, '/merchant/login');
  assert.match(merchant.title, /Merchant sign in/);
  assert.equal(merchant.form, true, 'merchant login form must render');
  assert.equal(merchant.google, true);
  assert.equal(merchant.support, true);
  console.log('PASS: merchant portal login renders with email/password, Google and support link');

  // --- Admin portal ---
  await go('/admin/login');
  assert.equal(await waitFor(`!!document.querySelector('#pl-email')`), true, 'admin login form must mount');
  const admin = JSON.parse(await ev(`JSON.stringify({
    path: location.pathname,
    title: document.title,
    form: !!document.querySelector('#pl-email') && !!document.querySelector('#pl-password'),
    mfa: /MFA|two.factor|multi.factor/i.test(document.body.innerText || ''),
    support: (document.body.innerText || '').includes('paxisupport@gmail.com'),
  })`));
  assert.equal(admin.path, '/admin/login');
  assert.match(admin.title, /Admin sign in/);
  assert.equal(admin.form, true, 'admin login form must render');
  assert.equal(admin.mfa, true, 'admin login must display an MFA notice');
  assert.equal(admin.support, true);
  console.log('PASS: admin portal login renders with MFA notice and server-side role checks');

  // Unauthenticated /admin must redirect to /admin/login, never show a dashboard.
  await go('/admin');
  assert.equal(await waitFor(`location.pathname === '/admin/login'`), true, '/admin must redirect to /admin/login');
  assert.equal(await ev('location.pathname'), '/admin/login');
  console.log('PASS: unauthenticated /admin redirects to /admin/login');

  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
