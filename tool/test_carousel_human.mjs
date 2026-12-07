/* Human-gesture validation for the "Shop by Market" carousel.
 *
 * Unlike the synthetic-PointerEvent tests, this drives Chromium through the
 * DevTools Protocol Input domain: real finger swipes (Input.dispatchTouchEvent),
 * real mouse drags and trackpad-style horizontal wheel gestures
 * (Input.dispatchMouseEvent). Touch runs at a 390x844 phone viewport, mouse
 * input at a desktop viewport.
 *
 * The page is served from the dev server at http://localhost:8788 (so the real
 * styles.css / market-carousel.css are used), but the carousel instances under
 * test are mounted through the production module's exported mount function.
 * This keeps the test independent of the home page's slow Supabase catalog
 * fetch while exercising exactly the same shipped code and CSS.
 *
 * Run with: node tool/test_carousel_human.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 9591;
const BASE = 'http://localhost:8788';
const HOST = '#human-test-host';
const VP = `${HOST} .mk-viewport`;

const chrome = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=/tmp/opencode/paxi-carousel-human-${process.pid}`,
  `--remote-debugging-port=${PORT}`, '--window-size=1440,1000', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
const pending = new Map();
let id = 0;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression) => {
  const msg = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (msg.result?.exceptionDetails) throw new Error(msg.result.exceptionDetails.text);
  return msg.result?.result?.value;
};
const waitFor = async (expression, timeout = 20000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await ev(expression)) return true;
    await sleep(200);
  }
  return false;
};

const setMobile = () => Promise.all([
  send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
    screenWidth: 390, screenHeight: 844,
  }),
  send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 }),
]);
const setDesktop = () => Promise.all([
  send('Emulation.setDeviceMetricsOverride', {
    width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
  }),
  send('Emulation.setTouchEmulationEnabled', { enabled: false }),
]);

// Mount a self-contained carousel with a stub navigate() so click/navigation
// assertions never disturb the app router or unmount the carousel.
const mountIsolated = async () => {
  await ev(`(async () => {
    const { mountMarketCarousel } = await import('/market-carousel.js');
    window.__humanCarousel?.destroy();
    document.querySelector('${HOST}')?.remove();
    const host = document.createElement('div');
    host.id = 'human-test-host';
    // Keep the test instance pinned in view: the page's smooth-scroll library
    // can otherwise pull a bottom-appended host back off screen.
    host.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#fff;';
    document.body.prepend(host);
    window.__humanNav = [];
    window.__humanCarousel = mountMarketCarousel(host, {
      navigate: (href) => { window.__humanNav.push(href); },
      toast: () => {},
    });
    return 'ok';
  })()`);
  await sleep(350);
};
const navCalls = async () => JSON.parse(await ev('JSON.stringify(window.__humanNav || [])'));

const metrics = async () => JSON.parse(await ev(`JSON.stringify((() => {
  const vp = document.querySelector('${VP}');
  const r = vp.getBoundingClientRect();
  const cards = [...vp.querySelectorAll('.mk-card')];
  const step = cards.length > 1 ? Math.max(1, cards[1].offsetLeft - cards[0].offsetLeft) : 1;
  return {
    sl: vp.scrollLeft, max: vp.scrollWidth - vp.clientWidth, step,
    x: r.x, y: r.y, w: r.width, h: r.height,
    cards: cards.length, scrollY: window.scrollY,
    touchAction: getComputedStyle(vp).touchAction,
    secondCardLeft: cards[1] ? cards[1].getBoundingClientRect().left : 0,
  };
})())`));

const touchPoint = (x, y) => [{ x: Math.round(x), y: Math.round(y), radiusX: 6, radiusY: 6, force: 1, id: 1 }];
async function touchSwipe(x1, y1, x2, y2, steps = 12) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoint(x1, y1) });
  await sleep(45);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: touchPoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t),
    });
    await sleep(28);
  }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function mouseDrag(x1, y1, x2, y2, steps = 12) {
  await send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: Math.round(x1), y: Math.round(y1),
    button: 'left', buttons: 1, clickCount: 1,
  });
  await sleep(45);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved', x: Math.round(x1 + (x2 - x1) * t), y: Math.round(y1 + (y2 - y1) * t),
      button: 'none', buttons: 1,
    });
    await sleep(22);
  }
  await send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: Math.round(x2), y: Math.round(y2),
    button: 'left', buttons: 0, clickCount: 1,
  });
}

const results = [];
const ok = (name) => { results.push([name, true]); console.log(`PASS: ${name}`); };
const fail = (name, err) => { results.push([name, false]); console.error(`FAIL: ${name} — ${err.message || err}`); };

async function main() {
  let targets;
  for (let i = 0; i < 60; i += 1) {
    try {
      targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json());
      if (targets.some((t) => t.type === 'page')) break;
    } catch (_) { /* browser still starting */ }
    await sleep(300);
  }
  assert.ok(targets?.some((t) => t.type === 'page'), 'Chromium DevTools endpoint must become available');
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m);
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');

  await send('Page.navigate', { url: `${BASE}/` });
  assert.equal(await waitFor("!!document.body && !!document.querySelector('link[href=\"/market-carousel.css\"]')"), true,
    'dev server page and carousel stylesheet link must load');
  await sleep(800);
  console.log('INFO: loaded dev-server page', BASE, '(readyState:', await ev('document.readyState') + ')');

  // ---------------------------------------------------------------- phone ---
  await setMobile();
  await mountIsolated();

  let name = 'phone: 14 lazy cards, next card peeks, no autoplay, touch-action pan-y';
  try {
    const m = await metrics();
    assert.equal(m.cards, 14);
    assert.equal(m.touchAction, 'pan-y');
    assert.ok(m.max > 1000, `track must be horizontally scrollable (max=${m.max})`);
    assert.ok(m.secondCardLeft < m.x + m.w + 1, 'next card must peek into view');
    assert.equal(await ev(`[...document.querySelectorAll('${VP} img')].every(i => i.loading === 'lazy')`), true);
    await sleep(900);
    assert.equal((await metrics()).sl, 0, 'no autoplay: track must stay put');
    ok(name);
  } catch (e) { fail(name, e); }

  name = 'phone: real horizontal finger swipe moves track and snaps to a card';
  try {
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(250);
    const m = await metrics();
    const y = Math.round(m.y + m.h / 2);
    await touchSwipe(m.x + m.w * 0.82, y, m.x + m.w * 0.18, y, 12);
    await sleep(650);
    const after = await metrics();
    assert.ok(after.sl > m.step * 0.6, `swipe must advance the track (sl=${after.sl}, step=${m.step})`);
    assert.ok(Math.abs(after.sl - Math.round(after.sl / m.step) * m.step) < 4,
      `track must snap to a card (sl=${after.sl}, step=${m.step})`);
    ok(name);
  } catch (e) { fail(name, e); }

  name = 'phone: vertical finger swipe scrolls page, never moves the track';
  try {
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(200);
    const before = await metrics();
    const x = Math.round(before.x + before.w / 2);
    await touchSwipe(x, Math.round(before.y + before.h * 0.75), x, Math.round(before.y + before.h * 0.2), 12);
    await sleep(700);
    const after = await metrics();
    assert.ok(after.scrollY > before.scrollY, `page must scroll vertically (${before.scrollY} -> ${after.scrollY})`);
    assert.ok(Math.abs(after.sl - before.sl) < 2, `track must not move on a vertical swipe (${before.sl} -> ${after.sl})`);
    ok(name);
  } catch (e) { fail(name, e); }

  name = 'phone: real touch drag never navigates; plain tap navigates';
  try {
    await mountIsolated();
    const m = await metrics();
    const y = Math.round(m.y + m.h / 2);
    await touchSwipe(m.x + m.w * 0.8, y, m.x + m.w * 0.2, y, 12);
    await sleep(500);
    assert.deepEqual(await navCalls(), [], 'a touch drag must not open a category');
    // Return to the first card before tapping so the expected href is stable.
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(200);
    const tapX = Math.round(m.x + m.w * 0.3);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoint(tapX, y) });
    await sleep(60);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(350);
    const tapped = await navCalls();
    assert.equal(tapped.length, 1, 'a plain tap must navigate exactly once');
    assert.match(tapped[0], /^\/discover\?category=[a-z-]+$/, 'tap must open a category');
    ok(name);
  } catch (e) { fail(name, e); }

  // ------------------------------------------------ reduced motion / reach ---
  name = 'reduced motion: navigation is instant and dots/pagination track position';
  try {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await mountIsolated();
    assert.equal(await ev("matchMedia('(prefers-reduced-motion: reduce)').matches"), true);
    const before = (await metrics()).sl;
    const instant = await ev(`(() => {
      const vp = document.querySelector('${VP}');
      document.querySelector('${HOST} .mk-next').click();
      return vp.scrollLeft;
    })()`);
    assert.ok(instant > before, `reduced-motion next must scroll synchronously (${before} -> ${instant})`);
    // One arrow step is a single card; on a phone two cards make one page, so
    // advance again to land exactly on the second page target.
    await ev(`document.querySelector('${HOST} .mk-next').click()`);
    await sleep(150); // dot state is refreshed in a rAF scroll listener
    const dots = JSON.parse(await ev(`JSON.stringify({
      dots: document.querySelectorAll('${HOST} .mk-dot').length,
      current: [...document.querySelectorAll('${HOST} .mk-dot')].findIndex(d => d.getAttribute('aria-current') === 'true'),
      count: document.querySelector('${HOST} .mk-count').textContent.trim(),
    })`));
    assert.ok(dots.dots >= 1, 'pagination dots must exist');
    assert.equal(dots.current, 1, 'active dot must follow the track');
    assert.match(dots.count, /^2 \/ \d+$/);
    ok(name);
  } catch (e) { fail(name, e); }

  name = 'all 14 cards reachable via next; arrows wrap at the ends';
  try {
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(150);
    let clicks = 0;
    let m = await metrics();
    while (m.sl < m.max - 2 && clicks < 20) {
      await ev(`document.querySelector('${HOST} .mk-next').click()`);
      await sleep(90);
      clicks += 1;
      m = await metrics();
    }
    assert.ok(m.sl >= m.max - 2, `must reach the last card (sl=${m.sl}, max=${m.max}, clicks=${clicks})`);
    const last = JSON.parse(await ev(`JSON.stringify((() => {
      const vp = document.querySelector('${VP}');
      const cards = [...vp.querySelectorAll('.mk-card')];
      const r = cards.at(-1).getBoundingClientRect();
      const v = vp.getBoundingClientRect();
      return { href: cards.at(-1).getAttribute('href'), visible: r.left < v.right && r.right > v.left };
    })())`));
    assert.equal(last.href, '/discover?category=other', 'last card must be the 14th category');
    assert.equal(last.visible, true, 'last card must be reachable in the viewport');
    await ev(`document.querySelector('${HOST} .mk-next').click()`);
    await sleep(150);
    assert.ok((await metrics()).sl < 2, 'next at the end must wrap to the start');
    await ev(`document.querySelector('${HOST} .mk-prev').click()`);
    await sleep(250);
    assert.ok((await metrics()).sl >= (await metrics()).max - 2, 'prev at the start must wrap to the end');
    ok(name);
  } catch (e) { fail(name, e); }

  // -------------------------------------------------------------- desktop ---
  name = 'desktop: real mouse drag moves track and snaps';
  try {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await setDesktop();
    await mountIsolated();
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(250);
    const m = await metrics();
    const y = Math.round(m.y + m.h / 2);
    await mouseDrag(m.x + m.w * 0.8, y, m.x + m.w * 0.2, y);
    await sleep(650);
    const after = await metrics();
    assert.ok(after.sl > m.step * 0.6, `mouse drag must advance track (sl=${after.sl}, step=${m.step})`);
    assert.ok(Math.abs(after.sl - Math.round(after.sl / m.step) * m.step) < 4, 'mouse drag must snap to a card');
    ok(name);
  } catch (e) { fail(name, e); }

  name = 'desktop: trackpad horizontal wheel (deltaX) scrolls track';
  try {
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(250);
    const m = await metrics();
    const x = Math.round(m.x + m.w / 2);
    const y = Math.round(m.y + m.h / 2);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 220, deltaY: 0, modifiers: 0 });
    await sleep(700);
    assert.ok((await metrics()).sl > 40, 'horizontal wheel must scroll the track');
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: -220, deltaY: 0, modifiers: 0 });
    await sleep(700);
    ok(name);
  } catch (e) { fail(name, e); }

  name = 'desktop: mouse drag never navigates; plain click navigates';
  try {
    await mountIsolated();
    const m = await metrics();
    const y = Math.round(m.y + m.h / 2);
    await mouseDrag(m.x + m.w * 0.8, y, m.x + m.w * 0.2, y);
    await sleep(500);
    assert.deepEqual(await navCalls(), [], 'a mouse drag must not open a category');
    // Reset to the first card so the expected navigation target is stable.
    await ev(`document.querySelector('${VP}').scrollLeft = 0; 'ok'`);
    await sleep(250);
    const clickX = Math.round(m.x + m.w * 0.3);
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: clickX, y: Math.round(y), button: 'left', buttons: 1, clickCount: 1,
    });
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: clickX, y: Math.round(y), button: 'left', buttons: 0, clickCount: 1,
    });
    await sleep(350);
    const clicked = await navCalls();
    assert.equal(clicked.length, 1, 'a plain click must navigate exactly once');
    assert.match(clicked[0], /^\/discover\?category=[a-z-]+$/, 'click must open a category');
    ok(name);
  } catch (e) { fail(name, e); }

  const failed = results.filter(([, pass]) => !pass).length;
  console.log(`\n${results.length - failed}/${results.length} gesture checks passed.`);
  ws.close(); chrome.kill(); process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error('Harness error:', e);
  try { ws?.close(); } catch (_) { /* ignore */ }
  chrome.kill(); process.exit(1);
});
