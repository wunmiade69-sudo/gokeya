/* Browser-level validation of homepage UX corrections:
 * - real swipe / mouse drag / trackpad-style scroll on Shop by Market
 * - no ILLUSTRATIVE labels or obsolete disclaimers
 * - animated Shop with Confidence section + reduced motion
 * - realistic mobile viewport, no horizontal overflow
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 9574;
const MOBILE = '--window-size=390,844';
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`, MOBILE, 'about:blank',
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
const waitFor = async (expression, timeout = 25000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await ev(expression)) return true;
    await sleep(200);
  }
  return false;
};

async function main() {
  await sleep(5000);
  const targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json());
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
  });

  await send('Page.navigate', { url: 'http://localhost:8788/' });
  assert.equal(await waitFor(`!!document.querySelector('.mk-carousel')`), true, 'carousel must mount');
  assert.equal(await waitFor(`!!document.querySelector('.ts-section')`), true, 'trust section must mount');

  // --- No illustrative labels anywhere in rendered markup ---
  const labels = await ev(`JSON.stringify({
    body: /illustrative/i.test(document.body.innerText || ''),
    tags: document.querySelectorAll('.mk-card-tag').length,
    notes: document.querySelectorAll('.mk-note').length,
  })`);
  const parsed = JSON.parse(labels);
  assert.equal(parsed.body, false, 'no ILLUSTRATIVE text may be visible');
  assert.equal(parsed.tags, 0);
  assert.equal(parsed.notes, 0);
  console.log('PASS: no ILLUSTRATIVE labels or obsolete disclaimers remain');

  // --- Touch swipe: pointer events on the viewport move the track ---
  const swipe = await ev(`(() => {
    const vp = document.querySelector('.mk-viewport');
    const rect = vp.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    const mk = (type, x) => vp.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch',
      clientX: x, clientY: y, button: 0,
    }));
    const before = vp.scrollLeft;
    mk('pointerdown', 300);
    mk('pointermove', 240); mk('pointermove', 180); mk('pointermove', 120);
    mk('pointerup', 120);
    return JSON.stringify({ before, after: vp.scrollLeft });
  })()`);
  const swipeState = JSON.parse(swipe);
  assert.ok(swipeState.after > swipeState.before, `touch swipe must advance track (${swipeState.before} -> ${swipeState.after})`);
  console.log('PASS: natural touch swipe moves the carousel track');

  // --- Mouse drag ---
  const drag = await ev(`(() => {
    const vp = document.querySelector('.mk-viewport');
    vp.scrollLeft = 0;
    const rect = vp.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    const mk = (type, x) => vp.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 8, pointerType: 'mouse',
      clientX: x, clientY: y, button: 0,
    }));
    mk('pointerdown', 320);
    mk('pointermove', 250); mk('pointermove', 180); mk('pointermove', 110);
    mk('pointerup', 110);
    return JSON.stringify({ left: vp.scrollLeft });
  })()`);
  assert.ok(JSON.parse(drag).left > 0, 'mouse drag must move the track');
  console.log('PASS: mouse drag moves the carousel track');

  // --- Trackpad-style horizontal scroll ---
  const trackpad = await ev(`(() => {
    const vp = document.querySelector('.mk-viewport');
    vp.scrollLeft = 0;
    vp.scrollBy({ left: 180, behavior: 'auto' });
    return vp.scrollLeft;
  })()`);
  assert.ok(trackpad > 0, 'horizontal wheel/trackpad scroll must move the track');
  console.log('PASS: trackpad horizontal scrolling works');

  // --- Snap-to-card after interaction ---
  await sleep(700);
  const snapped = await ev(`(() => {
    const vp = document.querySelector('.mk-viewport');
    const cards = [...document.querySelectorAll('.mk-card')];
    return cards.some(card => Math.abs(card.offsetLeft - vp.scrollLeft - parseFloat(getComputedStyle(document.querySelector('.mk-track')).paddingLeft)) < 4);
  })()`);
  assert.equal(snapped, true, 'track must snap to a card boundary');
  console.log('PASS: snap-to-card behaviour active');

  // --- Pagination reflects position and arrows wrap continuously ---
  const dotsBefore = await ev(`document.querySelectorAll('.mk-dot[aria-current="true"]').length`);
  assert.equal(dotsBefore, 1, 'exactly one pagination indicator must be active');
  const wrap = await ev(`(() => {
    const vp = document.querySelector('.mk-viewport');
    vp.scrollLeft = vp.scrollWidth;
    document.querySelector('.mk-next').click();
    return true;
  })()`);
  assert.equal(wrap, true);
  await sleep(900);
  assert.ok((await ev(`document.querySelector('.mk-viewport').scrollLeft`)) < 60, 'next arrow must wrap from last to first');
  console.log('PASS: pagination indicators and continuous wrap navigation work');

  // --- Vertical scrolling is not blocked by the carousel ---
  const touchAction = await ev(`getComputedStyle(document.querySelector('.mk-viewport')).touchAction`);
  assert.match(touchAction, /pan-y/, 'viewport must allow natural vertical page scrolling');
  const overflow = await ev(`JSON.stringify({
    doc: document.documentElement.scrollWidth,
    win: window.innerWidth,
  })`);
  const size = JSON.parse(overflow);
  assert.ok(size.doc <= size.win + 1, `no horizontal page overflow (${size.doc} > ${size.win})`);
  console.log('PASS: vertical scrolling preserved and no horizontal overflow on 390px viewport');

  // --- Trust section animations ---
  const trust = JSON.parse(await ev(`JSON.stringify({
    visible: document.querySelector('.ts-section').classList.contains('is-visible'),
    cards: document.querySelectorAll('.ts-card').length,
    stages: document.querySelectorAll('.ts-stages i').length,
    shield: !!document.querySelector('.ts-shield-check'),
    glow: !!document.querySelector('.ts-glow'),
    heading: document.querySelector('#ts-title')?.textContent || '',
  })`));
  assert.equal(trust.cards, 2, 'merchant + listing verification cards must render');
  assert.equal(trust.stages, 6, 'review-stage indicators must render');
  assert.equal(trust.shield, true);
  assert.equal(trust.glow, true);
  assert.match(trust.heading, /Shop with Confidence/);
  await ev(`document.querySelector('.ts-section').scrollIntoView({block:'center'})`);
  await sleep(1200);
  assert.equal(await ev(`document.querySelector('.ts-section').classList.contains('is-visible')`), true, 'trust section must animate in when scrolled into view');
  console.log('PASS: animated shield, staged verification cards and review indicators render and reveal');

  // --- Reduced motion ---
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url: 'http://localhost:8788/' });
  assert.equal(await waitFor(`!!document.querySelector('.ts-section')`), true);
  const reduced = JSON.parse(await ev(`JSON.stringify({
    flag: document.querySelector('.ts-section').dataset.reduced,
    anim: getComputedStyle(document.querySelector('.ts-card')).animationName,
    opacity: getComputedStyle(document.querySelector('.ts-card')).opacity,
  })`));
  assert.equal(reduced.flag, 'true');
  assert.equal(reduced.anim, 'none');
  assert.equal(reduced.opacity, '1');
  console.log('PASS: reduced-motion users see the final state with no animation');

  ws.close(); chrome.kill(); process.exit(0);
}
main().catch((e) => { console.error(e); try { ws?.close(); } catch (_) {} chrome.kill(); process.exit(1); });
