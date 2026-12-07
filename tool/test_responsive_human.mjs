#!/usr/bin/env node
/* Responsive / human-scale browser test for GOKEYA.
 *
 * Loads the real site in headless Chromium over CDP at seven viewports and
 * verifies: no horizontal overflow, a usable header/nav, readable type,
 * non-overlapping cards, readable category names, and reachable footer links.
 * Also checks the footer/logo in the static index.html, the SSR shell and the
 * hydrated SPA homepage, then opens every footer link in the browser.
 *
 * Run:  node tool/test_responsive_human.mjs
 * Requires the dev server at http://localhost:8788 (web/dev-server.mjs).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web');
const BASE = process.env.PAXI_BASE || 'http://localhost:8788';
const PORT = 9600 + Math.floor(Math.random() * 300);
let devServer;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Full viewport matrix from the GOKEYA specification (Part 16).
const ALL_VIEWPORTS = [
  { name: 'small-mobile-320x568', width: 320, height: 568, mobile: true },
  { name: 'mobile-360x800', width: 360, height: 800, mobile: true },
  { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
  { name: 'large-mobile-430x932', width: 430, height: 932, mobile: true },
  { name: 'small-tablet-600x960', width: 600, height: 960, mobile: true },
  { name: 'tablet-768x1024', width: 768, height: 1024, mobile: true },
  { name: 'laptop-1024x768', width: 1024, height: 768, mobile: false },
  { name: 'desktop-1366x768', width: 1366, height: 768, mobile: false },
  { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
  { name: 'large-desktop-1920x1080', width: 1920, height: 1080, mobile: false },
];
const MODE = process.env.PAXI_MODE || 'all';
const VP_FILTER = process.env.PAXI_VP ? process.env.PAXI_VP.split(',') : null;
const VIEWPORTS = ALL_VIEWPORTS.filter((v) => !VP_FILTER || VP_FILTER.some((s) => v.name.includes(s)));

// The customer footer carries the legal and support documents. The merchant
// and staff portals are separate experiences, so their sign-in pages are not
// advertised here; they are still checked separately below.
const REQUIRED_FOOTER = [
  { text: 'Privacy', href: '/privacy' },
  { text: 'Terms', href: '/terms' },
  { text: 'Shipping', href: '/shipping-returns' },
  { text: 'Support', href: '/support' },
];

// Portal front doors: they must resolve when opened directly, and they must
// not be advertised in the customer experience.
const PORTAL_PAGES = [
  { text: 'Merchant', href: '/merchant/login', keyword: 'MERCHANT PORTAL' },
  { text: 'Staff login', href: '/admin/login', keyword: 'ADMIN CONTROL' },
];

/* ---------- CDP plumbing ---------- */
const chrome = spawn('chromium', [
  '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/opencode/cdp-responsive-${process.pid}`,
  '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

let ws;
let nextId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const ev = async (expression) => {
  const reply = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true,
  });
  if (reply.error || reply.result?.exceptionDetails) {
    throw new Error(reply.error?.message || reply.result.exceptionDetails.text);
  }
  return reply.result?.result?.value;
};
const waitFor = async (expression, timeout = 20000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await ev(expression)) return true; } catch { /* not ready */ }
    await sleep(150);
  }
  return false;
};
const viewport = (width, height, mobile) => send('Emulation.setDeviceMetricsOverride', {
  width, height, deviceScaleFactor: 1, mobile,
});
const goto = async (url, { carousel = false } = {}) => {
  await send('Page.navigate', { url });
  await waitFor('!!document.querySelector(".site-header")', 6000);
  // Let app.js hydrate the SPA homepage (carousel + trust section).
  if (carousel) {
    await waitFor('!!document.querySelector(".mk-carousel")', 6000);
    // Wait until app.js has actually populated both carousels/cards. Some
    // viewports trigger a late resize-driven carousel remount, so re-check.
    for (let attempt = 0; attempt < 4; attempt++) {
      await waitFor('document.querySelectorAll(".product-card, .mk-card").length > 0', 6000);
      await sleep(200);
      if (await ev('document.querySelectorAll(".product-card, .mk-card").length > 0')) break;
    }
  }
  // Dismiss the temporary cookie banner so it cannot cover footer links.
  await ev(`(() => { document.querySelector('[data-consent="no"]')?.click(); return true; })()`);
  await sleep(80);
};

/* ---------- Small local server that serves the SSR shell ---------- */
const ssrHtml = await (async () => {
  const { page } = await import(path.join(WEB, 'functions/_shared/ssr.js'));
  return page({
    title: 'GOKEYA — Discover stores. Shop with confidence.',
    description: 'Responsive SSR shell test.',
    canonical: `${BASE}/`,
    body: '<section class="page-wrap"><h1>SSR shell test</h1></section>',
  }).text();
})();
const mime = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png',
};
const ssrServer = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__ssr-shell') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(ssrHtml);
    return;
  }
  const safe = path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(WEB, safe);
  if (!file.startsWith(WEB)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => ssrServer.listen(0, '127.0.0.1', resolve));
const SSR_BASE = `http://127.0.0.1:${ssrServer.address().port}`;

/* ---------- Browser-side probe ---------- */
const PROBE = `(() => {
  const R = (el) => { const r = el?.getBoundingClientRect(); return r ? { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) } : null; };
  const vis = (el) => { if (!el) return false; const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0; };
  const fs = (sel) => { const el = document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).fontSize) : null; };
  const header = document.querySelector('.site-header');
  const brand = document.querySelector('.site-header .brand');
  const actions = document.querySelector('.header-actions');
  const logo = document.querySelector('.site-header .brand img');
  const links = [...document.querySelectorAll('.site-footer a')].map((a) => ({
    text: a.textContent.trim(), href: a.getAttribute('href'),
    size: parseFloat(getComputedStyle(a).fontSize), box: R(a), visible: vis(a),
  }));
  const labels = {
    body: parseFloat(getComputedStyle(document.body).fontSize),
    nav: fs('.desktop-nav a'), support: fs('.header-link'), cart: fs('.cart-button'),
    bottomNav: fs('.mobile-bottom-nav a'), footer: fs('.footer-links a'),
    copyright: fs('.copyright'), category: fs('.mk-card-label'),
    categoryEyebrow: fs('.mk-eyebrow'), categoryCta: fs('.mk-card-cta'),
    store: fs('.product-store'), sale: fs('.sale-pill'), searchKbd: fs('.search-box kbd'),
    trust: fs('.ts-card-copy strong'),
  };
  const allCards = [...document.querySelectorAll('.product-card, .mk-card')];
  const cards = allCards.filter(vis).map(R);
  let overlaps = 0;
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    if (a.l < b.r - 2 && b.l < a.r - 2 && a.t < b.b - 2 && b.t < a.b - 2) overlaps++;
  }
  const brandBox = R(brand), actionsBox = R(actions);
  return JSON.stringify({
    width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    vv: window.visualViewport ? Math.round(visualViewport.width) : null,
    widths: { rail: Math.round(document.querySelector('.category-rail')?.getBoundingClientRect().width || 0),
      carousel: Math.round(document.querySelector('.mk-carousel')?.getBoundingClientRect().width || 0),
      viewport: Math.round(document.querySelector('.mk-viewport')?.getBoundingClientRect().width || 0),
      viewportScroll: document.querySelector('.mk-viewport')?.scrollWidth || 0 },
    offenders: [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('.mk-viewport');
    }).slice(0, 8).map((el) => (el.className || el.tagName).toString().slice(0, 40)),
    header: { visible: vis(header), h: R(header)?.h, brand: brandBox, actions: actionsBox,
      overlap: !!(brandBox && actionsBox && brandBox.r > actionsBox.l + 1),
      logoLoaded: !!(logo && logo.complete && logo.naturalWidth > 0), logo: logo?.getAttribute('src'),
      visibleLogo: [...document.querySelectorAll('.site-header .brand img')].find(vis)?.getAttribute('src') || null,
      desktopNav: vis(document.querySelector('.desktop-nav')), menuBtn: vis(document.querySelector('.mobile-menu-btn')) },
    labels, cards: cards.length, rawCards: allCards.length, overlaps, links,
    diag: { carousel: !!document.querySelector('.mk-carousel'), mount: !!document.getElementById('market-carousel'),
      grid: document.getElementById('product-grid')?.children.length ?? -1,
      appChildren: document.getElementById('app')?.children.length ?? -1 },
    bottomNavVisible: vis(document.querySelector('.mobile-bottom-nav')),
    fonts: { body: getComputedStyle(document.body).fontFamily, status: document.fonts.status },
    title: document.title,
  });
})()`;

async function ensureDevServer() {
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(1500) });
    if (r.ok) return;
  } catch { /* start it below */ }
  devServer = spawn(process.execPath, ['dev-server.mjs'], {
    cwd: WEB, stdio: 'ignore', env: process.env,
  });
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const r = await fetch(BASE, { signal: AbortSignal.timeout(1000) });
      if (r.ok) return;
    } catch { /* still starting */ }
    await sleep(150);
  }
  throw new Error(`Dev server did not start at ${BASE}`);
}

async function main() {
  await ensureDevServer();
  let targets;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json());
      if (targets.some((t) => t.type === 'page')) break;
    } catch { /* Chromium still starting */ }
    if (chrome.exitCode !== null) throw new Error(`Chromium exited early (${chrome.exitCode})`);
    await sleep(250);
  }
  if (!targets) throw new Error('Chromium remote debugging endpoint never became ready');
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('No Chromium page target');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id).resolve(m); pending.delete(m.id); }
  };
  await send('Page.enable');
  await send('Runtime.enable');

  let failures = 0;
  const check = (ok, msg) => { if (!ok) { failures++; console.log('   FAIL: ' + msg); } return ok; };

  console.log(`Base URL: ${BASE} | SSR shell: ${SSR_BASE}/__ssr-shell\n`);

  if (MODE === 'all' || MODE === 'vp') for (const vp of VIEWPORTS) {
    const before = failures;
    console.log(`\n== ${vp.name} (${vp.width}x${vp.height}) ==`);
    await viewport(vp.width, vp.height, vp.mobile);
    await goto(`${BASE}/`, { carousel: true });
    await waitFor('document.querySelectorAll(".product-card, .mk-card").length > 0', 4000);
    const d = JSON.parse(await ev(PROBE));
    console.log('  scrollWidth/innerWidth:', d.scrollWidth, '/', d.width,
      '| header h:', d.header.h, '| cards:', d.cards, '/', d.rawCards, '| body font:', d.labels.body,
      '| visible logo:', d.header.visibleLogo, '| client width:', d.clientWidth);
    check(d.clientWidth <= vp.width, `layout viewport wider than device: ${d.clientWidth} > ${vp.width}`);
    check(d.header.visibleLogo === (vp.width <= 760
      ? '/assets/brand/gokeya-compact.svg' : '/assets/brand/gokeya-horizontal.svg'),
    `wrong visible header logo: ${d.header.visibleLogo}`);
    check(d.scrollWidth <= d.width, `horizontal overflow: ${d.scrollWidth} > ${d.width}`);
    check(d.bodyScrollWidth <= d.width, `body overflow: ${d.bodyScrollWidth} > ${d.width}`);
    check(d.header.visible && d.header.h >= 60, 'header missing or too short');
    check(d.header.logoLoaded, `header logo not loaded: ${d.header.logo}`);
    check(!d.header.overlap, 'header brand overlaps actions');
    check(d.header.brand.l >= 0 && d.header.actions.r <= d.width + 1, 'header content outside viewport');
    check(vp.width <= 1024 ? d.header.menuBtn : d.header.desktopNav,
      vp.width <= 1024 ? 'mobile menu button not visible' : 'desktop nav not visible');
    check(d.labels.body >= 14, `body font too small: ${d.labels.body}`);
    const labelEntries = Object.entries(d.labels).filter(([k]) => k !== 'body');
    for (const [k, v] of labelEntries) {
      if (v != null) check(v >= 11, `${k} font too small: ${v}px`);
    }
    check(d.cards > 0, 'no product/category cards rendered');
    check(d.overlaps === 0, `${d.overlaps} overlapping cards`);
    for (const req of REQUIRED_FOOTER) {
      check(d.links.some((l) => l.text.includes(req.text) && l.href === req.href),
        `footer link missing: ${req.text} (${req.href})`);
    }
    for (const portal of PORTAL_PAGES) {
      check(!d.links.some((l) => l.href === portal.href),
        `customer footer advertises ${portal.text} (${portal.href})`);
    }
    if (d.bottomNavVisible) {
      check(d.labels.bottomNav != null && d.labels.bottomNav >= 11, 'bottom nav labels too small');
    }
    // Footer links must be inside the viewport and tappable.
    await ev(`document.querySelector('.site-footer').scrollIntoView({block:'end',behavior:'instant'})`);
    await sleep(120);
    const reach = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.site-footer a')].map(a=>{
      const r=a.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2;
      const hit=document.elementFromPoint(x,y); return {text:a.textContent.trim(), left:r.left, right:r.right,
        hit: !!(hit && (hit===a || a.contains(hit)))};
    }))`));
    for (const l of reach) {
      check(l.hit && l.left >= -1 && l.right <= vp.width + 1,
        `footer link not reachable/visible at ${vp.name}: ${l.text} [${Math.round(l.left)}..${Math.round(l.right)}]`);
    }
    console.log(failures === before ? '  RESULT: PASS' : '  RESULT: FAIL (see above)');
  }

  /* ---------- Footer/link checks in all three shells ---------- */
  if (MODE === 'all' || MODE === 'shells') {
  console.log('\n== Shells: static / SSR / SPA ==');
  const shells = [
    { name: 'static index.html', url: `${BASE}/index.html` },
    { name: 'SSR shell', url: `${SSR_BASE}/__ssr-shell` },
    { name: 'SPA homepage', url: `${BASE}/` },
  ];
  await viewport(390, 844, true);
  for (const shell of shells) {
    await goto(shell.url);
    await waitFor('document.querySelector(".site-footer .brand img")?.naturalWidth > 0', 5000);
    const info = JSON.parse(await ev(`JSON.stringify({
      title: document.title,
      links: [...document.querySelectorAll('.site-footer a')].map(a=>({t:a.textContent.trim(),h:a.getAttribute('href')})),
      logo: document.querySelector('.site-footer .brand img')?.getAttribute('src') || null,
      headerLogo: document.querySelector('.site-header .brand img')?.getAttribute('src') || null,
      logoLoaded: !!(document.querySelector('.site-footer .brand img')?.naturalWidth > 0),
      reviewsCss: !!document.querySelector('link[rel="stylesheet"][href="/product-reviews.css"]'),
      overflow: document.documentElement.scrollWidth - innerWidth,
    })`));
    console.log(`  ${shell.name}: title="${info.title}" footerLinks=${info.links.length} footerLogo=${info.logo} headerLogo=${info.headerLogo} reviewsCss=${info.reviewsCss} overflow=${info.overflow}`);
    check(info.logoLoaded, `${shell.name}: footer logo did not load`);
    check(info.reviewsCss, `${shell.name}: /product-reviews.css stylesheet link missing`);
    check(info.overflow <= 0, `${shell.name}: horizontal overflow ${info.overflow}`);
    for (const req of REQUIRED_FOOTER) {
      check(info.links.some((l) => l.t.includes(req.text) && l.h === req.href),
        `${shell.name}: missing footer link ${req.text} (${req.href})`);
    }
    for (const portal of PORTAL_PAGES) {
      check(!info.links.some((l) => l.h === portal.href),
        `${shell.name}: customer footer advertises ${portal.text} (${portal.href})`);
    }
  }
  }

  /* ---------- Open every footer link in the browser ---------- */
  if (MODE === 'all' || MODE === 'links') {
  console.log('\n== Footer link resolution (real browser navigation) ==');
  await goto(`${BASE}/`);
  const expect = {
    '/privacy': 'Privacy policy', '/terms': 'Terms of service',
    '/shipping-returns': 'Shipping and returns', '/support': 'GOKEYA customer care',
  };
  for (const req of [...REQUIRED_FOOTER, ...PORTAL_PAGES]) {
    await goto(`${BASE}${req.href}`);
    const keyword = expect[req.href] || req.keyword;
    await waitFor(`(document.title + ' ' + (document.body.innerText || '')).includes(${JSON.stringify(keyword)})`, 10000);
    const resolved = JSON.parse(await ev(`JSON.stringify({
      url: location.pathname, title: document.title,
      text: (document.body.innerText || '').trim().slice(0, 180),
      chars: (document.body.innerText || '').trim().length,
    })`));
    const routed = resolved.title.includes(keyword) || resolved.text.includes(keyword);
    const ok = resolved.chars > 20 && routed && resolved.url === req.href;
    console.log(`  ${req.href}: ${ok ? 'PASS' : 'FAIL'} | title="${resolved.title}" | ${resolved.chars} chars`);
    console.log(`    preview: ${resolved.text.replace(/\s+/g, ' ').slice(0, 110)}`);
    check(ok, `${req.href}: blank or unresolved page`);
  }
  }

  console.log(`\n================ ${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'} ================`);
  ws.close();
  ssrServer.close();
  devServer?.kill('SIGTERM');
  chrome.kill('SIGTERM');
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  try { ws?.close(); } catch {}
  try { ssrServer.close(); } catch {}
  devServer?.kill('SIGTERM');
  chrome.kill('SIGTERM');
  process.exit(1);
});
