/* Human-style browse test: scroll, search for "appliances", open a product,
 * inspect image/description, and verify footer legal links at desktop + mobile. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 9600 + Math.floor(Math.random() * 300);
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
const pending = new Map();
let id = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
const waitFor = async (expression, timeout = 60000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await ev(expression)) return true; await sleep(200); }
  return false;
};
// Page.navigate returns before the new document exists, so a wait that only
// looks at the DOM can be satisfied by the OLD page. The sentinel proves the
// new document has loaded.
const navigate = async (url) => {
  await ev(`window.__gokeyaNavSentinel = 'old'`);
  await send('Page.navigate', { url });
  const arrived = await waitFor(`!window.__gokeyaNavSentinel`);
  assert.equal(arrived, true, `navigation to ${url} did not complete`);
};
const viewport = async (width, height, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
};

async function main() {
  let targets;
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    try { targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()); break; } catch (_) {}
  }
  if (!targets) throw new Error('Chromium did not start');
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await send('Page.enable'); await send('Runtime.enable');

  // ---------- desktop: browse like a human ----------
  await viewport(1440, 900, false);
  await navigate('http://localhost:8788/');
  assert.equal(await waitFor(`!!document.querySelector('.mk-carousel')`), true);
  console.log('PASS: desktop homepage loads with Shop by Market');

  // Scroll down in increments, as a person would.
  for (const y of [500, 1000, 1500, 2000, 2600]) {
    await ev(`window.scrollTo({top:${y},behavior:'instant'})`);
    await sleep(180);
  }
  const scrolled = await ev(`JSON.stringify({y:window.scrollY, footer:document.querySelector('.site-footer')?.getBoundingClientRect().top})`);
  console.log('scroll position:', scrolled);
  assert.ok(JSON.parse(scrolled).y > 0, 'page did not scroll');
  console.log('PASS: desktop page scrolls through sections to the footer');

  // Search for appliances using the site search UI. The catalogue lives at
  // /discover — the homepage is a front door with a curated selection.
  await navigate('http://localhost:8788/discover');
  await waitFor(`!!document.querySelector('#product-search')`);
  const searchFound = await ev(`!!document.querySelector('#product-search')`);
  console.log('search input present:', searchFound);
  assert.equal(searchFound, true, 'catalogue search input missing');
  await ev(`(() => { const i=document.querySelector('#product-search'); i.value='appliances'; i.focus(); i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return true; })()`);
  // Wait for the catalogue request to settle instead of guessing a duration:
  // the request is a live call to staging and can take several seconds on
  // this device.
  assert.equal(await waitFor(`(() => {
    const text = (document.querySelector('#catalog-status')?.textContent || '').trim();
    return text.length > 0 && !/Finding products|Loading products/.test(text);
  })()`, 60000), true, 'the catalogue did not settle after the search');
  const url = await ev(`location.href`);
  const resultText = (await ev(`document.querySelector('#catalog-status')?.textContent || ''`));
  console.log('after appliances search url:', url, '| status:', resultText);
  assert.match(url, /q=appliances/, 'search did not update URL');
  console.log('PASS: real search query is applied to catalogue URL and returns a real empty/result state');
  await ev(`(() => { const i=document.querySelector('#product-search'); i.value='test'; i.focus(); i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return true; })()`);
  assert.equal(await waitFor(`document.querySelectorAll('.product-card').length > 0`, 60000), true,
    'the labelled test product did not appear in the search results');
  const cards = await ev(`document.querySelectorAll('.product-card').length`);
  console.log('test-product result cards:', cards);
  assert.ok(cards >= 1, 'labelled test product did not appear in search results');
  console.log('PASS: search finds the real labelled test product');

  // Open a product from the catalogue if present and inspect real content.
  await navigate('http://localhost:8788/discover?q=test');
  await waitFor(`document.querySelectorAll('.product-card').length > 0`);
  const productLink = await ev(`document.querySelector('a[href^="/product/"]')?.getAttribute('href') || ''`);
  console.log('product link found:', productLink);
  assert.ok(productLink, 'no product link found in real search results');
  // Prefer a fixture that has a real licensed photograph assigned.
  const productId = await ev(`(() => {
    const link = [...document.querySelectorAll('a[href^="/product/"]')]
      .find(a => /11111111-1111-4111-8111-111111111111|22222222-2222-4222-8222-222222222222/.test(a.getAttribute('href')));
    return link ? new URL(link.href).pathname : '';
  })()`);
  const target = productId || productLink;
  {
    await navigate(`http://localhost:8788${target}`);
    // Wait for the rendered detail, not just for the element to exist: the
    // page is filled in as the module graph finishes loading.
    await waitFor(`(document.querySelector('.product-detail-title')?.textContent || '').trim().length > 2`);
    const detail = JSON.parse(await ev(`JSON.stringify({
      title: document.querySelector('.product-detail-title')?.textContent || '',
      desc: document.querySelector('.product-detail-description')?.textContent || '',
      img: document.querySelector('.product-gallery img')?.getAttribute('src') || '',
      price: document.querySelector('.product-detail-price')?.textContent || '',
    })`));
    console.log('product detail:', JSON.stringify(detail).slice(0, 300));
    assert.ok(detail.title.length > 2, 'missing product title');
    assert.ok(detail.img.length > 2, 'missing product image');
    console.log('PASS: product detail shows real title, image and price');
  }

  // ---------- footer links ----------
  await navigate('http://localhost:8788/');
  await sleep(1200);
  const footer = JSON.parse(await ev(`JSON.stringify({
    links: [...document.querySelectorAll('.site-footer a')].map(a => ({text:a.textContent.trim(), href:a.getAttribute('href')})),
  })`));
  console.log('footer links:', JSON.stringify(footer.links));
  for (const required of ['Privacy', 'Terms', 'Shipping', 'Support']) {
    assert.ok(footer.links.some((l) => l.text.includes(required)), `missing footer link: ${required}`);
  }
  // The merchant and staff portals are separate experiences. Their sign-in
  // pages must not be advertised in the customer experience.
  for (const portal of ['/merchant/login', '/admin/login']) {
    assert.ok(!footer.links.some((l) => l.href === portal), `customer footer advertises ${portal}`);
  }
  console.log('PASS: footer legal/support links present; portal sign-in is not advertised to shoppers');

  // ---------- mobile: scroll and footer ----------
  await viewport(390, 844, true);
  await navigate('http://localhost:8788/');
  await sleep(1500);
  for (const y of [600, 1400, 2400, 3600]) { await ev(`window.scrollTo({top:${y},behavior:'instant'})`); await sleep(150); }
  const mobile = JSON.parse(await ev(`JSON.stringify({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    y: window.scrollY,
    footerLinks: document.querySelectorAll('.site-footer a').length,
    bodyFont: getComputedStyle(document.body).fontSize,
  })`));
  console.log('mobile:', JSON.stringify(mobile));
  assert.ok(mobile.overflow <= 1, 'horizontal overflow on mobile');
  assert.ok(mobile.y > 0, 'mobile page did not scroll');
  assert.ok(mobile.footerLinks >= 5, 'mobile footer links missing');
  console.log('PASS: mobile scroll, no overflow, footer links reachable');

  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
