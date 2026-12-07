#!/usr/bin/env node
// Network-free actual-module/source checks. No browser, Auth, backend writes,
// provider call, hosting change or independent QR decode is implied.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { publicJoinUrl, createJoinQr, PUBLIC_JOIN_PATHS } from '../web/join-qr.js';
import { shareJoinLink, joinShareMarkup } from '../web/portal-share.js';
import { merchantJoinMarkup, customerJoinMarkup, joinLinksMarkup } from '../web/portal-pages.js';
import { COURIER_PATHS, portalSurfaceForLocation, isMerchantWorkspacePath } from '../web/portal-paths.js';
import { WORKSPACE_MOUNT, MERCHANT_ROUTES, merchantMountPath, merchantRoutePath, merchantHref, normalizeMerchantLinks } from '../merchant-dashboard/paths.js';
import { mountedMerchantResponse, mountedMerchantHtml } from '../web/merchant-mount.mjs';
import { page } from '../web/functions/_shared/ssr.js';
import { onRequest as renderHomeResponse } from '../web/functions/index.js';
import { renderCourierPortal } from '../web/courier-portal.js';

const ORIGIN = 'https://997ee135.paxi-commerce-live-test.pages.dev';
const merchantRoot = fileURLToPath(new URL('../merchant-dashboard/', import.meta.url));
const source = async (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

for (const [kind, path] of Object.entries(PUBLIC_JOIN_PATHS)) {
  test(`public ${kind} joining URL has the exact current origin and fixed landing path`, () => {
    const value = publicJoinUrl(kind, ORIGIN);
    assert.equal(value, `${ORIGIN}${path}`);
    const parsed = new URL(value);
    assert.equal(parsed.origin, ORIGIN);
    assert.equal(parsed.search, ''); assert.equal(parsed.hash, '');
    assert.equal(parsed.username, ''); assert.equal(parsed.password, '');
  });
  test(`${kind} code is encoded by the pinned local QR library with an intact quiet zone`, async () => {
    const qr = await createJoinQr(kind, ORIGIN);
    assert.equal(qr.url, `${ORIGIN}${path}`);
    const size = qr.matrix.length;
    assert.equal((size - 17) % 4, 0); assert.ok(size >= 21 && size <= 177);
    assert.equal(qr.quiet, 4);
    assert.ok(qr.matrix.every((row) => row.length === size && row.every((value) => typeof value === 'boolean')));
    for (const [y, x] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
      for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
        assert.equal(qr.matrix[y + row][x + col], row === 0 || row === 6 || col === 0 || col === 6 || (row >= 2 && row <= 4 && col >= 2 && col <= 4));
      }
    }
    assert.match(qr.svg, new RegExp(`viewBox="0 0 ${size + 8} ${size + 8}"`));
    assert.match(qr.svg, /fill="#fff"/); assert.match(qr.svg, /fill="#000"/);
    assert.doesNotMatch(qr.svg.replace('http://www.w3.org/2000/svg', ''), /<image|https?:|token|session|email/i);
  });
}

test('only the local development loopback origin may use HTTP', () => {
  assert.equal(publicJoinUrl('customer', 'http://localhost:8788'), 'http://localhost:8788/join/customer');
  assert.equal(publicJoinUrl('courier', 'http://127.0.0.1:8788'), 'http://127.0.0.1:8788/join/courier');
  assert.throws(() => publicJoinUrl('customer', 'http://shop.example.invalid'));
});
test('QR entry refuses staff roles, arbitrary paths, injected data and non-origin bases', () => {
  for (const kind of ['admin', 'staff', '__proto__', '/admin', 'customer?token=private', '']) assert.throws(() => publicJoinUrl(kind, ORIGIN));
  for (const origin of [`${ORIGIN}/account`, `${ORIGIN}/?token=private`, `${ORIGIN}/#private`, 'https://user:password@example.invalid', 'javascript:alert(1)', '//evil.invalid']) assert.throws(() => publicJoinUrl('customer', origin));
});
test('pinned encoder and MIT license bytes match the retained upstream copy', async () => {
  for (const [file, expected] of [['web/vendor/qrcode-generator-2.0.4.mjs', 'ea91d7118a5395289170da848b7c6758b996163bfbccf312591ab65a4911b7c0'], ['web/vendor/qrcode-generator-LICENSE.txt', '3a850fa5f08101db6f40676c2786e10bd2cd5fff7b12ffdf1e0c434d4e49d90c']]) {
    const bytes = await readFile(new URL(`../${file}`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  }
});
test('native sharing receives only the expected public title and URL', async () => {
  let payload;
  const message = await shareJoinLink({ kind: 'courier', origin: ORIGIN, navigator: { share: async (value) => { payload = value; } } });
  assert.deepEqual(payload, { title: 'Join GOKEYA to deliver', url: `${ORIGIN}/join/courier` });
  assert.equal(message, 'The joining link was shared.');
});
test('native share cancellation is not silently converted to a clipboard write', async () => {
  let copied = false;
  const message = await shareJoinLink({ kind: 'customer', origin: ORIGIN, navigator: { share: async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); }, clipboard: { writeText: async () => { copied = true; } } } });
  assert.match(message, /cancelled/); assert.equal(copied, false);
});
test('unavailable native sharing falls back to copying the exact same URL', async () => {
  let copied;
  const message = await shareJoinLink({ kind: 'merchant', origin: ORIGIN, navigator: { share: async () => { throw new Error('not allowed'); }, clipboard: { writeText: async (url) => { copied = url; } } } });
  assert.equal(copied, `${ORIGIN}/join/merchant`); assert.match(message, /copied/);
});
test('Copy does not trigger a share dialog', async () => {
  let shareCalls = 0;
  await shareJoinLink({ kind: 'customer', origin: ORIGIN, action: 'copy', navigator: { share: async () => { shareCalls++; }, clipboard: { writeText: async () => {} } } });
  assert.equal(shareCalls, 0);
});
test('denied or missing clipboard access offers keyboard/manual copying', async () => {
  for (const platform of [{}, { clipboard: { writeText: async () => { throw new Error('denied'); } } }]) {
    let focused = false, selected = false;
    const message = await shareJoinLink({ kind: 'customer', origin: ORIGIN, navigator: platform, input: { focus() { focused = true; }, select() { selected = true; } } });
    assert.equal(focused && selected, true); assert.match(message, /Copy command/);
  }
});
test('QR UI has a labelled readonly URL, live result, native controls and explicit image loading state', () => {
  const html = joinShareMarkup('customer');
  assert.match(html, /<label>Public joining link<input[^>]+readonly/);
  assert.match(html, /role="status" aria-live="polite"/);
  for (const action of ['copy', 'share', 'download']) assert.match(html, new RegExp(`<button[^>]+type="button"[^>]+data-join-action="${action}"`));
  assert.match(html, /Preparing QR code/); assert.throws(() => joinShareMarkup('admin'));
});
test('ordinary customer share/join output contains no business recruitment or staff links', () => {
  for (const html of [joinLinksMarkup(), customerJoinMarkup()]) {
    assert.match(html, /customer/);
    assert.doesNotMatch(html, /(?:href="[^\"]*(?:merchant|courier|admin)|data-join-share="(?:merchant|courier|admin)")/);
  }
});
test('staff sharing contains three PUBLIC join pages, not a staff-registration capability', () => {
  const html = joinLinksMarkup({ staff: true });
  assert.equal((html.match(/data-join-share=/g) || []).length, 3);
  assert.match(html, /not secret invitations/); assert.match(html, /no admin registration QR/);
  assert.doesNotMatch(html, /data-join-share="admin"|grant_role|access_token|refresh_token/);
});
test('merchant joining is honest about existing identity and unavailable online application submission', () => {
  const html = merchantJoinMarkup();
  assert.match(html, /href="\/merchant\/login"/);
  assert.match(html, /does not open a store or grant merchant access/);
  assert.match(html, /Online merchant application submission is not available here yet/);
  assert.doesNotMatch(html, /data-role|role=merchant|auto.?approv/i);
});
test('legacy courier routes and new delivery aliases resolve to the courier shell', () => {
  for (const path of COURIER_PATHS) assert.equal(portalSurfaceForLocation(`${ORIGIN}${path}`), 'courier');
  for (const path of ['/merchant', '/merchant/dashboard', '/merchant/products/review', '/join/merchant', '/merchant/workspace/orders']) assert.equal(portalSurfaceForLocation(`${ORIGIN}${path}`), 'merchant');
  for (const path of ['/admin', '/admin/couriers', '/admin/join-links']) assert.equal(portalSurfaceForLocation(`${ORIGIN}${path}`), 'admin');
});
test('customer tracking, storefronts, products, accounts and normal auth remain customer surfaces', () => {
  for (const path of ['/', '/discover', '/categories', '/order-track', '/delivery-track?ref=PAXI-test', '/store/real-store', '/product/id', '/account', '/register', '/login', '/share', '/join/customer']) assert.equal(portalSurfaceForLocation(`${ORIGIN}${path}`), '');
});
test('shared auth screens retain portal navigation context only for a same-site portal destination', () => {
  for (const auth of ['/login', '/register', '/forgot-password', '/reset-password', '/username-setup']) {
    assert.equal(portalSurfaceForLocation(`${ORIGIN}${auth}?next=%2Fcourier`), 'courier');
    assert.equal(portalSurfaceForLocation(`${ORIGIN}${auth}?next=%2Fmerchant%2Fdashboard`), 'merchant');
    for (const next of ['//evil.invalid/courier', '/\\evil.invalid/courier', 'https://evil.invalid/courier', '/account']) assert.equal(portalSurfaceForLocation(`${ORIGIN}${auth}?next=${encodeURIComponent(next)}`), '');
  }
});
test('pre-paint bootstrap agrees with runtime path context; it performs no Auth or storage operation', async () => {
  const script = await source('web/portal-shell-bootstrap.js');
  for (const path of ['/courier', '/courier/dashboard', '/delivery', '/join/courier', '/join/merchant', '/admin/join-links', '/merchant/dashboard', '/login?next=%2Fcourier', '/register?next=%2Fcourier', '/login?next=%2F%2Fevil.invalid', '/delivery-track', '/join/customer', '/account']) {
    const href = `${ORIGIN}${path}`, dataset = {};
    vm.runInNewContext(script, { URL, location: { href }, document: { documentElement: { dataset } } });
    assert.equal(dataset.portalSurface || '', portalSurfaceForLocation(href));
  }
  assert.doesNotMatch(script, /localStorage|sessionStorage|fetch\(|cookie|access_token/);
});
test('customer static/client/SSR home and shared SSR footer no longer recruit business users', async () => {
  const app = await source('web/app.js');
  const home = app.slice(app.indexOf('async function renderHome()'), app.indexOf('async function renderDiscover()'));
  for (const html of [await source('web/index.html'), home, await source('web/functions/index.js'), await (page({ title: 'Fixture', description: 'Fixture', canonical: `${ORIGIN}/`, body: '<p>Fixture</p>' })).text()]) {
    assert.doesNotMatch(html, /Start selling|Sell on GOKEYA|Deliver with GOKEYA|href="\/(?:merchant|courier|admin)(?:[/?"])/);
    assert.match(html, /\/order-track/); assert.match(html, /\/discover/);
  }
});
test('staff join-link utility invokes the EXISTING backend/MFA workspace guard before rendering', async () => {
  const app = await source('web/app.js');
  assert.match(app, /path === '\/admin\/join-links'[\s\S]{0,150}if \(!await openStaffWorkspace\('Share joining links'\)\) return/);
  assert.match(app, /async function openStaffWorkspace[\s\S]+?verifyAdminAccess\(session\)/);
  assert.match(app, /isMerchantWorkspacePath\(target.pathname\)\) return/);
});
test('courier shell has no shopping destination and preserves consent/KYC/action contracts', async () => {
  const src = await source('web/courier-portal.js');
  assert.doesNotMatch(src, /href="\/(?:discover|categories|wishlist|account|checkout)(?:[/?"])/);
  assert.doesNotMatch(src, /href="\/"|>Marketplace<|>Discover</);
  for (const contract of ['courier_save_profile', 'courier_submit_kyc', 'courier_set_availability', 'courier_update_milestone', 'data-gps-consent', 'location.stop', 'data-courier-form="profile"']) assert.ok(src.includes(contract));
  assert.match(src, /courier-workspace-grid--delivery/); assert.match(src, /jobsMarkup\(\)[\s\S]{0,80}availabilityMarkup\(\)/);
});
test('new scoped CSS retains brand, responsive controls, visible focus and reduced motion', async () => {
  const css = await source('web/portal-experience.css');
  for (const value of ['#32105f', '#d6ad55', '#f4effb', 'Plus Jakarta Sans', 'Inter', 'min-height:44px', 'focus-visible', 'outline:3px', 'prefers-reduced-motion', 'max-width:760px', 'minmax(0,1fr)']) assert.ok(css.includes(value), value);
  assert.match(css, /portal-mode \.skip-link:focus/);
});
test('merchant route adapter preserves standalone URLs and mounts EVERY existing route without a clone', () => {
  for (const path of MERCHANT_ROUTES) {
    assert.equal(merchantHref(path, ''), path);
    assert.equal(merchantHref(path, WORKSPACE_MOUNT), `${WORKSPACE_MOUNT}${path}`);
    assert.equal(merchantRoutePath(`${WORKSPACE_MOUNT}${path}`, WORKSPACE_MOUNT), path);
  }
  assert.equal(merchantMountPath('/dashboard'), '');
  assert.equal(merchantMountPath('/merchant/workspace/orders'), WORKSPACE_MOUNT);
  assert.equal(merchantMountPath('/merchant/workspaces/orders'), '');
  assert.equal(isMerchantWorkspacePath('/merchant/workspace/orders'), true);
  assert.equal(isMerchantWorkspacePath('/merchant/workspaces/orders'), false);
  assert.equal(merchantHref('/order-track', WORKSPACE_MOUNT), '/order-track');
});
test('merchant link normalization mounts internal routes but never rewrites storefront/customer/external links', () => {
  const link = (href, external = false) => ({ href, dataset: {}, target: external ? '_blank' : '', hasAttribute: () => false, getAttribute() { return this.href; }, setAttribute(_, value) { this.href = value; } });
  const links = [link('/orders'), link('/store/real-store'), link('/order-track'), link('/merchant/products/review', true)];
  normalizeMerchantLinks({ querySelectorAll: () => links }, WORKSPACE_MOUNT);
  assert.equal(links[0].href, '/merchant/workspace/orders'); assert.equal(links[0].dataset.path, '/orders');
  assert.equal(links[1].href, '/store/real-store'); assert.equal(links[2].href, '/order-track'); assert.equal(links[3].href, '/merchant/products/review');
});
test('local same-origin mount serves the ACTUAL current merchant HTML/modules with module MIME types', async () => {
  const html = await mountedMerchantResponse('/merchant/workspace/orders', { root: merchantRoot });
  assert.equal(html.status, 200); assert.match(html.type, /text\/html/);
  const current = await readFile(new URL('../merchant-dashboard/index.html', import.meta.url), 'utf8');
  assert.equal(html.body, mountedMerchantHtml(current));
  assert.match(html.body, /src="\/merchant\/workspace\/app.js"/); assert.match(html.body, /href="\/merchant\/workspace\/styles.css"/);
  for (const file of ['app.js', 'paths.js', 'styles.css', 'analytics.js', 'courier-selector.js']) {
    const mounted = await mountedMerchantResponse(`/merchant/workspace/${file}`, { root: merchantRoot });
    const actual = await readFile(new URL(`../merchant-dashboard/${file}`, import.meta.url));
    assert.equal(mounted.status, 200); assert.deepEqual(mounted.body, actual);
    assert.match(mounted.type, /(?:javascript|text\/css)/);
  }
});
test('mounted config stays public and same-origin without migrating/copying a session', async () => {
  const config = { supabaseUrl: 'https://backend.example.invalid', supabaseAnonKey: 'public-fixture', customerSiteUrl: ORIGIN };
  const result = await mountedMerchantResponse('/merchant/workspace/api/config', { root: merchantRoot, config });
  assert.deepEqual(JSON.parse(result.body), config);
  const src = await source('merchant-dashboard/app.js');
  assert.match(src, /const SESSION_KEY = 'paxi-merchant-session'/);
  assert.match(src, /fetch\(`\$\{workspaceMount\}\/api\/config`/);
  assert.doesNotMatch(await source('web/merchant-mount.mjs'), /localStorage|paxi-auth-session|service.role|access_token/);
});
test('merchant local mount refuses hidden/private/traversal paths, missing modules and unsupported routes', async () => {
  for (const path of ['/merchant/workspace/.dev.vars', '/merchant/workspace/%2e%2e/web/.dev.vars', '/merchant/workspace/assets/../.dev.vars', '/merchant/workspace/node_modules/pkg/index.js', '/merchant/workspace/missing.js', '/merchant/workspace/package.json', '/merchant/workspace/not-a-route', '/merchant/workspace/assets/config.json']) {
    const response = await mountedMerchantResponse(path, { root: merchantRoot });
    assert.equal(response.status, 404, path); assert.doesNotMatch(response.type, /html/, path);
  }
  assert.equal(await mountedMerchantResponse('/discover', { root: merchantRoot }), null);
});

test('mocked SSR homepage output preserves products/search/tracking and removes business recruitment', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(url, 'https://backend.example.invalid/rest/v1/rpc/search_public_catalog');
    assert.equal(options.method, 'POST');
    return { ok: true, json: async () => ({ items: [{ product_id: 'local-fixture', name: 'Local product fixture', price_kobo: 1000000, store_name: 'Fixture store' }] }) };
  };
  const result = await renderHomeResponse({ request: new Request(`${ORIGIN}/`), env: { SUPABASE_URL: 'https://backend.example.invalid', SUPABASE_ANON_KEY: 'local-public-fixture' } });
  assert.equal(result.status, 200); assert.equal(calls, 1);
  const html = await result.text();
  assert.match(html, /Local product fixture/); assert.match(html, /href="\/product\/local-fixture"/);
  assert.match(html, /id="header-search"/); assert.match(html, /href="\/order-track"/); assert.match(html, /href="\/share"/);
  assert.doesNotMatch(html, /Start selling|Sell on GOKEYA|Deliver with GOKEYA|href="\/(?:merchant|courier|admin)(?:[/?"])/);
});

test('all three touched homepage templates close the actual store image element', async () => {
  for (const file of ['web/index.html', 'web/app.js', 'web/functions/index.js']) {
    const text = await source(file);
    assert.doesNotMatch(text, /loading="lazy"<\/div>/);
    assert.match(text, /alt="A curated independent store" loading="lazy"><\/div>/);
  }
});

function courierDom(t) {
  const originalWindow = globalThis.window, originalDocument = globalThis.document;
  const events = new Map();
  globalThis.window = { location: { origin: ORIGIN }, isSecureContext: true, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { hidden: false, activeElement: null, addEventListener() {}, removeEventListener() {}, getElementById() { return null; } };
  const container = { html: '', controller: null, get innerHTML() { return this.html; }, set innerHTML(value) { this.html = value; }, contains() { return false; }, querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener(name, fn) { events.set(name, fn); }, removeEventListener(name) { events.delete(name); } };
  // Node runs these hooks in registration order, so destroy the real controller
  // while its DOM globals still exist, then restore them even if cleanup fails.
  t.after(() => {
    try { container.controller?.destroy(); }
    finally { globalThis.window = originalWindow; globalThis.document = originalDocument; }
  });
  return container;
}

test('actual guest courier renderer emits delivery-only navigation and the existing login return path', async (t) => {
  const container = courierDom(t);
  const controller = container.controller = renderCourierPortal(container, { getSession: () => null });
  await controller.ready;
  assert.match(container.html, /<h1>Manage your deliveries\.<\/h1>/);
  assert.match(container.html, /href="\/login\?next=%2Fcourier"/);
  assert.match(container.html, /href="\/register\?next=%2Fcourier"/);
  assert.match(container.html, /data-join-share="courier"/);
  assert.doesNotMatch(container.html, /href="\/"|href="\/discover"|Marketplace|workspace|Bag/);
});

test('actual approved courier renderer puts jobs before availability/profile without requesting GPS', async (t) => {
  const container = courierDom(t);
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    assert.equal(url, 'https://backend.example.invalid/rest/v1/rpc/courier_get_workspace');
    return { ok: true, json: async () => ({ profile: { user_id: 'eeeeeeee-1111-4111-8111-111111111111', verification_status: 'approved' }, jobs: [], documents: [] }) };
  };
  const controller = container.controller = renderCourierPortal(container, { supabaseUrl: 'https://backend.example.invalid', anonKey: 'local-fixture', getSession: () => ({ access_token: 'local-fixture', user: { id: 'eeeeeeee-1111-4111-8111-111111111111' } }) });
  await controller.ready;
  assert.equal(calls, 1);
  assert.ok(container.html.indexOf('id="courier-deliveries"') < container.html.indexOf('data-courier-form="availability"'));
  assert.ok(container.html.indexOf('data-courier-form="availability"') < container.html.indexOf('class="courier-profile-details"'));
  assert.match(container.html, /No assignments yet/); assert.match(container.html, /View your approved courier profile/);
  assert.doesNotMatch(container.html, /href="\/"|href="\/discover"|>Marketplace</);
  container.querySelector = (selector) => selector === '.courier-profile-details' ? { open: true } : null;
  await controller.refresh();
  assert.equal(calls, 2);
  assert.match(container.html, /<details class="courier-profile-details" open>/);
});
