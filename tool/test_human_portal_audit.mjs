#!/usr/bin/env node
/* Read-only, human-style merchant/staff audit. No injected auth sessions and no
 * fixture writes. Run ONLY under the cross-session browser lock:
 * flock --close -x /tmp/opencode/gokeya-human-test.lock env \
 *   GOKEYA_TEST_LOG_DIR=/tmp/opencode/human-portals \
 *   tool/run_test_suite.sh test_human_portal_audit
 *
 * Uses the already-enrolled staging authenticator through the existing local
 * prepare_test_sessions.py TOTP helper; never logs credentials, codes or tokens.
 * GOKEYA_PORTAL_AUDIT_BASELINE=1 records pre-fix findings without claiming pass.
 * All records are real staging responses. No financial rows are mocked.
 */
import { spawn, spawnSync } from 'node:child_process';
import { setDefaultResultOrder } from 'node:dns';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { permitsAuditRequest, redactDiagnostic, requestDiagnostic, primaryControlGroups, inspectPortalReadiness, staffRouteReadiness, PORTAL_LOADING, PORTAL_ERRORS } from './portal-audit-safety.mjs';

setDefaultResultOrder('ipv4first');

const SITE = process.env.GOKEYA_SITE_URL || 'http://localhost:8788';
const MERCHANT = process.env.GOKEYA_MERCHANT_URL || 'http://localhost:8789';
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9732);
const OUT_ROOT = process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/human-portals';
const OUT = path.join(OUT_ROOT, `run-${new Date().toISOString().replace(/[:.]/g,'-')}-${process.pid}`);
const BASELINE = process.env.GOKEYA_PORTAL_AUDIT_BASELINE === '1';
const DESKTOP = { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const SMALL = { width: 320, height: 844, deviceScaleFactor: 1, mobile: true };
const routes = ['/dashboard', '/store', '/products', '/orders', '/finance', '/coupons', '/referrals', '/analytics', '/settings'];
const sections = ['overview', 'sales', 'customers', 'merchants', 'refunds', 'support', 'audit', 'location', 'risk', 'delivery', 'promotions', 'referrals', 'roles'];
const results = [];
const measurements = [];
const apiResponses = [];
const networkFailures = [];
const requests = new Map();
const authDiagnostics = [];
const runtimeErrors = [];
const blockedWrites = [];
const shots = [];
const safetyFailures = [];
const navigationFailures = [];
const readinessFailures = [];
const cdpFailures = [];
const terminalDiagnostics = [];
const responseByRequest = new Map();
const diagnosticTasks = new Set();
const untestedWriteWorkflows = [
  'Store details, branding uploads, fulfilment settings and account settings saves',
  'Product creation/edits, stock saves, image upload/reordering/removal and archive/restore',
  'Order tracking/status changes, delivery OTP verification/regeneration and cancellation',
  'Coupon creation/edits and activation/deactivation',
  'Referral campaign creation/edits/toggles, code generation and commission decisions',
  'Merchant KYC decisions with a valid reason and product/review moderation',
  'Risk, delivery and precise-location/audit mutations',
  'Provider enable/disable, capability changes, refunds, payouts and live/sandbox payment execution',
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let ws;
let chrome;
let profile;
let nextId = 0;
const pending = new Map();

function check(label, ok, detail = '') {
  results.push({ label, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : BASELINE ? 'FINDING' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  return Boolean(ok);
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      cdpFailures.push({ method, kind:'timeout', pendingCommands:pending.size });
      reject(new Error(`CDP timeout: ${method}`));
    }, 45000);
    pending.set(id, { resolve, reject, timer, method });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  // Do not serialize the evaluated expression: it can contain a sign-in value.
  if (response.result?.exceptionDetails || response.error) throw new Error('Browser evaluation failed');
  return response.result?.result?.value;
}
async function waitFor(expression, timeout = 40000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (safetyFailures.length) throw new Error('Request interception failed closed; see safety diagnostics');
    try { if (await ev(expression)) return true; } catch (_) { /* document navigation */ }
    await sleep(180);
  }
  return false;
}
function readinessExpression(spec) {
  return `(${inspectPortalReadiness.toString()})(${JSON.stringify(spec)})`;
}
async function waitForReady(label, spec, timeout = 40000) {
  if (await waitFor(`${readinessExpression(spec)}.ready`, timeout)) return true;
  readinessFailures.push({ label, ...(await ev(readinessExpression(spec))) });
  return false;
}
async function go(url, ready) {
  const reply = await send('Page.navigate', { url });
  const pathname=new URL(url).pathname;
  if (reply.result?.errorText) {
    navigationFailures.push({ path: pathname, error: reply.result.errorText });
    throw new Error(`Navigation failed: ${pathname} (${reply.result.errorText})`);
  }
  if (ready && !await waitFor(`location.pathname===${JSON.stringify(pathname)} && document.readyState==='complete' && (${ready})`)) {
    navigationFailures.push({ path:pathname, error:'readiness timeout' });
    if (pathname.startsWith('/admin') && pathname!=='/admin/login') readinessFailures.push({ label:`direct address ${pathname}`, ...(await ev(readinessExpression(staffRouteReadiness(pathname)))) });
    throw new Error(`Page did not become ready: ${pathname}`);
  }
  await sleep(250);
}
async function key(value, modifiers = 0) {
  const codes = { Escape:27, Tab:9, Enter:13, Backspace:8, a:65 };
  const params = { key:value, code:value==='a'?'KeyA':value, modifiers, windowsVirtualKeyCode:codes[value]||0 };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}
async function click(selector) {
  let rect;
  const deadline=Date.now()+4000;
  do {
    rect = await ev(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) return null;
    e.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'});
    const r = e.getBoundingClientRect();
    const x = Math.max(1, Math.min(innerWidth - 1, r.x + r.width / 2));
    const y = Math.max(1, Math.min(innerHeight - 1, r.y + r.height / 2));
    const hit = document.elementFromPoint(x, y);
    return { x, y, hittable: (e === hit || e.contains(hit)) && r.width>0 && r.height>0, width: r.width, height:r.height, hit:hit?.tagName };
  })()`);
    if (!rect?.hittable) await sleep(150);
  } while (!rect?.hittable && Date.now()<deadline);
  if (!rect?.hittable) {console.log(`UNREACHABLE ${selector} ${JSON.stringify(rect)}`);return false;}
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  return true;
}
async function fill(selector, value) {
  if (!await click(selector)) throw new Error('Form input is not reachable');
  if (!await waitFor(`document.activeElement===document.querySelector(${JSON.stringify(selector)})`, 1500)) throw new Error(`Form input did not receive focus: ${selector}`);
  await key('a', 2);
  await key('Backspace');
  if (String(value)) await send('Input.insertText', { text: String(value) });
  if (!await ev(`document.querySelector(${JSON.stringify(selector)})?.value===${JSON.stringify(String(value))}`)) throw new Error(`Typed input did not match expected value: ${selector}`);
}
async function viewport(value) {
  await send('Emulation.setDeviceMetricsOverride', value);
  await sleep(200);
}
async function screenshot(name) {
  await ev(`window.scrollTo({top:0,left:0,behavior:'instant'}); true`);
  await sleep(100);
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const filename = path.join(OUT, `${name}.png`);
  writeFileSync(filename, Buffer.from(image.result.data, 'base64'));
  shots.push(filename);
}
async function historyStep(delta, expected) {
  const history = (await send('Page.getNavigationHistory')).result;
  const entry = history.entries[history.currentIndex + delta];
  if (!entry) return false;
  await send('Page.navigateToHistoryEntry', { entryId: entry.id });
  return waitFor(expected);
}

async function auditPage(label, expectedWidth, root = '#app', controlContract = '') {
  const groups = typeof controlContract === 'string'
    ? (controlContract ? [{ name:'primary controls', selector:controlContract, minimum:1 }] : [])
    : controlContract;
  const touchSelectors = groups.map(group=>group.selector).join(',');
  await ev(`window.scrollTo({top:0,left:0,behavior:'instant'}); true`);
  const m = await ev(`(() => {
    const root = document.querySelector(${JSON.stringify(root)});
    const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      && getComputedStyle(e).display !== 'none' && !e.closest('[inert]');
    const box = e => { const r=e.getBoundingClientRect(); return {selector:e.id?'#'+e.id:'.'+String(e.className||e.tagName).trim().replace(/\\s+/g,'.'),x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}; };
    const furniture = [...document.querySelectorAll('.dashboard-header,.desktop-nav,.header-actions,.page-header,.stat-card,.stat-icon,.verification-card,.progress-steps,.adm-mobile-bar,.adm-card,.adm-panel')]
      .filter(visible).slice(0,24).map(box);
    const controls = ${JSON.stringify(touchSelectors)} ? [...document.querySelectorAll(${JSON.stringify(touchSelectors)})].filter(visible).map(box) : [];
    const controlGroups = ${JSON.stringify(groups)}.map(group=>({...group,count:[...document.querySelectorAll(group.selector)].filter(visible).length}));
    const outside = root ? [...root.querySelectorAll('*')].filter(e => {
      if(!visible(e)||e.closest('table,svg')) return false;
      let parent=e.parentElement;
      while(parent && parent!==root.parentElement) {
        const p=parent.getBoundingClientRect();
        if(/auto|scroll/.test(getComputedStyle(parent).overflowX) && p.left>=-1 && p.right<=${expectedWidth}+1) return false;
        parent=parent.parentElement;
      }
      const r=e.getBoundingClientRect(); return r.width>0 && (r.right>${expectedWidth}+1 || r.left < -1);
    }).slice(0,8).map(box) : [];
    return {label:${JSON.stringify(label)},viewport:${expectedWidth},innerWidth,viewportHeight:innerHeight,
      scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,
      height:document.documentElement.scrollHeight,root:!!root,furniture,controls,controlGroups,outside,
      failure:!!root && (/Something went wrong|[Cc]ould not load (this section|the payment records)|Failed to load (products|orders|store|coupons|referrals)|Staff verification failed|Analytics could not be loaded/.test(root.innerText)
         || !!root.querySelector(${JSON.stringify(PORTAL_ERRORS + ',' + PORTAL_LOADING)})),
      tables:root?.querySelectorAll('table').length||0};
  })()`);
  measurements.push(m);
  check(`${label}: rendered, no page-wide overflow`, m.root && !m.failure && m.scrollWidth <= expectedWidth + 1 && m.innerWidth <= expectedWidth + 1,
    `width ${m.scrollWidth}/${expectedWidth}${m.failure ? '; error state' : ''}`);
  check(`${label}: non-table content is not clipped`, m.outside.length === 0,
    m.outside.map(r => `${r.selector} ${r.w}px@${r.x}`).join(', '));
   if (touchSelectors) check(`${label}: primary controls retain 44px targets`, m.controls.length > 0 && m.controlGroups.every(group=>group.count>=group.minimum) && m.controls.every(r => r.w >= 43.5 && r.h >= 43.5),
     [`${m.controls.length} visible controls`, ...m.controlGroups.filter(group=>group.count<group.minimum).map(group=>`missing ${group.name}: ${group.count}/${group.minimum} (${group.selector})`),
       ...m.controls.filter(r => r.w < 43.5 || r.h < 43.5).map(r=>`${r.selector} ${r.w}×${r.h}`).slice(0,6)].join('; '));
  if (label.startsWith('merchant')) {
    const header = m.furniture.find(r => r.selector === '.dashboard-header');
    const nav = m.furniture.find(r => r.selector === '#desktop-nav');
    if (header && nav) check(`${label}: desktop navigation fits inside header`, nav.y >= header.y && nav.y + nav.h <= header.y + header.h,
      `header ${header.h}px; navigation y=${nav.y}px, h=${nav.h}px`);
    if (label.includes('/dashboard') && expectedWidth <= 390) {
      const cards = m.furniture.filter(r => r.selector === '.stat-card');
      check(`${label}: overview uses two compact KPI columns`, cards.length === 4 && cards[1].y === cards[0].y && cards.every(r => r.h <= 120),
        cards.map(r => `${r.w}×${r.h}@${r.x},${r.y}`).join('; '));
    }
  }
  if (label.startsWith('admin ') && expectedWidth <= 390) {
    const bar = m.furniture.find(r => r.selector === '.adm-mobile-bar');
    if (bar) check(`${label}: staff header stays compact`, bar.h <= 64, `${bar.h}px`);
  }
  await send('Input.dispatchMouseEvent', { type:'mouseWheel', x:expectedWidth-24, y:Math.min(400,m.viewportHeight-80), deltaX:0, deltaY:m.height+m.viewportHeight });
  const reach = await waitFor(`Math.abs(document.documentElement.scrollHeight - innerHeight - scrollY) <= 3 || document.documentElement.scrollHeight <= innerHeight`, 1800);
  check(`${label}: page bottom reachable`, reach);
  const tableScroll = await ev(`(() => {
    const issues=[]; let internal=0;
    for(const table of document.querySelectorAll(${JSON.stringify(root + ' table')})) {
      const r=table.getBoundingClientRect();
      if(r.width <= ${expectedWidth}) continue;
      let parent=table.parentElement;
      while(parent && parent!==document.body && !/auto|scroll/.test(getComputedStyle(parent).overflowX)) parent=parent.parentElement;
      if(!parent || parent===document.body || parent.clientWidth>${expectedWidth}) {issues.push('uncontained table');continue;}
      const before=parent.scrollLeft; parent.scrollLeft=parent.scrollWidth;
      if(parent.scrollLeft>0) internal++; else issues.push('table cannot scroll');
      parent.scrollLeft=before;
    }
    return {issues,internal};
  })()`);
  check(`${label}: wide tables scroll internally`, tableScroll.issues.length === 0, `${tableScroll.internal} scrollable; ${tableScroll.issues.join(', ')}`);
  await ev(`window.scrollTo({top:0,left:0,behavior:'instant'}); true`);
  return m;
}

async function merchantNavigate(route, mobile) {
  if (mobile) {
    if (!await click('#menu-toggle')) return false;
    await waitFor(`document.querySelector('#mobile-nav')?.classList.contains('open')`);
    await sleep(300);
  }
  const opened = await click(`${mobile ? '#mobile-nav' : '#desktop-nav'} a[data-path="${route}"]`);
  return opened && await waitFor(`location.pathname===${JSON.stringify(route)} && !!document.querySelector('.dashboard-page') && !document.querySelector('.skeleton,.loading')`);
}
async function drawerAudit(kind, width) {
  const merchant = kind === 'merchant';
  const drawer = merchant ? '#mobile-nav' : '.adm-side';
  const toggle = merchant ? '#menu-toggle' : '[data-adm-toggle-nav]';
  const close = merchant ? '[data-menu-close]' : '[data-adm-close-nav]';
  await click(toggle);
  await sleep(320);
  const m = await ev(`(() => {
    const d=document.querySelector(${JSON.stringify(drawer)}), r=d.getBoundingClientRect();
    const links=[...d.querySelectorAll('a,button')].filter(e=>e.getClientRects().length);
    return {label:${JSON.stringify(kind + ' drawer ' + width)},viewport:innerWidth,x:r.x,y:r.y,w:r.width,h:r.height,scrollHeight:d.scrollHeight,clientHeight:d.clientHeight,
      focus:d.contains(document.activeElement),links:links.map(e=>{const b=e.getBoundingClientRect();return {w:b.width,h:b.height};})};
  })()`);
  measurements.push(m);
  check(`${kind} drawer ${width}: fits viewport and receives focus`, m.x >= -1 && m.x + m.w <= width + 1 && m.h <= PHONE.height && m.focus,
    `${Math.round(m.w)}×${Math.round(m.h)}@${Math.round(m.x)},${Math.round(m.y)}; focus=${m.focus}`);
  check(`${kind} drawer ${width}: links retain 44px targets`, m.links.every(r => r.w >= 43.5 && r.h >= 43.5));
  await ev(`(() => {const d=document.querySelector(${JSON.stringify(drawer)}); const a=[...d.querySelectorAll('a,button')].filter(e=>!e.disabled&&e.getClientRects().length);a.at(-1)?.focus(); return true;})()`);
  await key('Tab');
  check(`${kind} drawer ${width}: Tab stays inside navigation`, await ev(`document.querySelector(${JSON.stringify(drawer)}).contains(document.activeElement)`));
  await screenshot(`${kind}-drawer-${width}`);
  await key('Escape');
  check(`${kind} drawer ${width}: Escape closes and restores toggle focus`, await ev(`document.activeElement===document.querySelector(${JSON.stringify(toggle)}) && document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-expanded')==='false'`));
  // A baseline must not let a broken Escape handler obstruct later pages.
  if (await ev(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-expanded')==='true'`)) await click(close);
}
async function modalAudit(label, openSelector, formSelector, width, invalidSubmit = false) {
  if (!await click(openSelector)) { check(`${label}: opener reachable`, false); return; }
  if (!await waitFor(`!!document.querySelector(${JSON.stringify(formSelector)})`)) { check(`${label}: dialog opens`, false); return; }
  check(`${label}: dialog opens`, true);
  await waitFor(`!document.querySelector('.adm-modal .adm-skel')`);
  if (formSelector === '#pi-list') await waitFor(`!document.querySelector('#pi-list')?.textContent.includes('Loading images')`);
  await sleep(250);
  const before = await ev(`(() => {
    const form=document.querySelector(${JSON.stringify(formSelector)});
    const modal=form.closest('.modal-overlay,.adm-modal');
    const inner=modal.querySelector('.modal,.adm-modal-inner');
    const r=inner.getBoundingClientRect();
    const footer=modal.querySelector('.modal-footer');
    const f=footer?.getBoundingClientRect();
    const body=modal.querySelector('.modal-body');
    const internalScroll=body && /auto|scroll/.test(getComputedStyle(body).overflowY) && body.scrollHeight>body.clientHeight;
    return {label:${JSON.stringify(label)},viewport:innerWidth,w:r.width,x:r.x,y:r.y,h:r.height,viewportHeight:innerHeight,
      footerBottom:f?.bottom||0,bodyHeight:body?.clientHeight||inner.clientHeight,bodyScrollHeight:body?.scrollHeight||inner.scrollHeight,
      internalScroll,dialog:inner.getAttribute('role'),focus:modal.contains(document.activeElement)};
  })()`);
  measurements.push(before);
  check(`${label}: dialog fits and receives focus`, before.w <= width && before.x >= 0 && before.focus,
    `${Math.round(before.w)}px; focus=${before.focus}`);
  check(`${label}: dialog has accessible modal semantics`, await ev(`(() => {const d=document.querySelector(${JSON.stringify(formSelector)}).closest('.modal-overlay,.adm-modal').querySelector('.modal,.adm-modal-inner');return d.getAttribute('role')==='dialog' && d.getAttribute('aria-modal')==='true' && !!document.getElementById(d.getAttribute('aria-labelledby'))?.textContent.trim();})()`));
  check(`${label}: dialog actions fit or scroll internally`, before.h<=before.viewportHeight && (before.footerBottom<=before.viewportHeight || before.internalScroll),
    `dialog ${Math.round(before.h)}px; footer bottom ${Math.round(before.footerBottom)}px; viewport ${before.viewportHeight}px`);
  await ev(`(() => {
    const modal=document.querySelector(${JSON.stringify(formSelector)}).closest('.modal-overlay,.adm-modal');
    const controls=[...modal.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')].filter(e=>!e.disabled&&e.getClientRects().length);
    controls.at(-1)?.focus(); return true;
  })()`);
  await key('Tab');
  check(`${label}: keyboard focus stays inside dialog`, await ev(`document.querySelector(${JSON.stringify(formSelector)})?.closest('.modal-overlay,.adm-modal').contains(document.activeElement)`));
  await key('Tab', 8);
  check(`${label}: reverse Tab stays inside dialog`, await ev(`document.querySelector(${JSON.stringify(formSelector)})?.closest('.modal-overlay,.adm-modal').contains(document.activeElement)`));
  if (width===390 && /product|customer/.test(label)) await screenshot(label.replace(/\s+/g,'-')+'-dialog');
  if (/admin customer/.test(label)) {
    await click('.adm-modal .adm-tabs button:last-child');
    check(`${label}: profile tab changes the selected panel`, await ev(`document.querySelector('.adm-modal .adm-tabs button:last-child')?.matches('.adm-tab-active,[aria-selected="true"]') && !!document.querySelector('.adm-modal [role="tabpanel"]:not([hidden])')`));
  }
  if (/admin merchant/.test(label) && await ev(`!!document.querySelector('.adm-modal [data-adm-decision="approved"]')`)) {
    await click('.adm-modal [data-adm-decision="approved"]');
    check(`${label}: empty decision reason shows guidance without saving`, await waitFor(`!![...document.querySelectorAll('[role="status"],.toast')].find(e=>e.textContent.includes('A reason is required'))`, 2000));
  }
  if (invalidSubmit) {
    await click(`${formSelector} button[type="submit"]`);
    const invalid = await ev(`!!document.querySelector(${JSON.stringify(formSelector)})?.querySelector(':invalid')`);
    check(`${label}: empty required form is blocked without saving`, invalid);
  }
  await ev(`(() => {
    const f=document.querySelector(${JSON.stringify(formSelector)});
    const body=f.closest('.modal-overlay,.adm-modal').querySelector('.modal-body,.adm-modal-inner');
    body.scrollTop=body.scrollHeight; return true;
  })()`);
  const cancel = await click('.modal-overlay .modal-footer .modal-close, .adm-modal #adm-close2, .adm-modal #adm-mer-close');
  if (cancel) {
    await sleep(100);
    check(`${label}: Cancel/Close dismisses`, !await ev(`!!document.querySelector(${JSON.stringify(formSelector)})`));
    if (!await ev(`!!document.querySelector(${JSON.stringify(formSelector)})`)) check(`${label}: closing restores opener focus`, await ev(`document.activeElement===document.querySelector(${JSON.stringify(openSelector)})`));
  }
  if (await ev(`!!document.querySelector(${JSON.stringify(formSelector)})`)) {
    await key('Escape');
    check(`${label}: Escape dismisses`, await waitFor(`!document.querySelector(${JSON.stringify(formSelector)})`, 800));
    // Continue the baseline audit after recording a broken close interaction.
    if (BASELINE) await ev(`document.querySelector('.modal-overlay,.adm-modal')?.remove(); true`);
  } else {
    await click(openSelector);
    await waitFor(`!!document.querySelector(${JSON.stringify(formSelector)})`);
    await key('Escape');
    check(`${label}: Escape dismisses`, await waitFor(`!document.querySelector(${JSON.stringify(formSelector)})`, 800));
    if (BASELINE) await ev(`document.querySelector('.modal-overlay,.adm-modal')?.remove(); true`);
  }
}

async function merchantAudit() {
  const account = localAuditAccount('merchant');
  await viewport(DESKTOP);
  await go(`${MERCHANT}/login`, `!!document.querySelector('#login-form')`);
  await auditPage('merchant login desktop', 1366, '#app', '#login-form button[type="submit"]');
  await viewport(PHONE);
  await auditPage('merchant login 390', 390, '#app', '#login-form button[type="submit"],#menu-toggle');
  await viewport(DESKTOP);
  await fill('#email', account[0]);
  await fill('#password', account[1]);
  await click('#login-form button[type="submit"]');
  const signedIn = await waitFor(`location.pathname==='/dashboard' && !!document.querySelector('.verification-card') && !document.querySelector('.skeleton')`);
  check('merchant real form sign-in reaches owned store', signedIn);
  if (!signedIn) {
    authDiagnostics.push(await ev(`(() => {const f=document.querySelector('#login-form');return {portal:'merchant',path:location.pathname,formPresent:!!f,valid:f?.checkValidity(),emailPresent:!!f?.querySelector('#email')?.value,passwordPresent:!!f?.querySelector('#password')?.value,submitDisabled:!!f?.querySelector('button[type="submit"]')?.disabled,errorVisible:!!document.querySelector('#toast')?.classList.contains('show')};})()`));
    throw new Error('Merchant form sign-in did not complete (sanitized diagnostics saved)');
  }
  for (const view of [DESKTOP, PHONE]) {
    await viewport(view);
    const mobile = view.width < 769;
    for (const route of routes) {
      const opened=await merchantNavigate(route, mobile);
      check(`merchant ${route} ${view.width}: navigation link works`, opened);
      // A failed menu interaction remains a failure, but opening the actual
      // address lets the rest of a baseline measure the correct page.
      if (!opened) await go(`${MERCHANT}${route}`, `!!document.querySelector('.dashboard-page') && !document.querySelector('.skeleton,.loading')`);
      await auditPage(`merchant ${route} ${view.width}`, view.width, '#app', [
        ...primaryControlGroups('merchant', route, view.width),
        {name:'other existing primary controls',selector:'.page-header .btn,.date-filter>.btn,#menu-toggle',minimum:0},
      ]);
      if (route === '/dashboard') await screenshot(`merchant-dashboard-${view.width}`);
      if (route === '/store' || route === '/settings') {
        const form = route === '/store' ? '#store-form' : '#settings-delivery-form';
        const selector = `${form} textarea`;
        const original = await ev(`document.querySelector(${JSON.stringify(selector)}).value`);
        await fill(selector, original + ' local unsaved audit');
        const changed = await ev(`document.querySelector(${JSON.stringify(selector)}).value.endsWith(' local unsaved audit')`);
        await ev(`document.querySelector(${JSON.stringify(form)}).reset(); true`);
        check(`merchant ${route} ${view.width}: fields editable and locally reset`, changed && await ev(`document.querySelector(${JSON.stringify(selector)}).value===${JSON.stringify(original)}`));
      }
      if (route === '/products') {
        await fill('#product-search', 'no-product-human-audit');
        check(`merchant products ${view.width}: search filters rows`, await ev(`![...document.querySelectorAll('#product-table-body tr[data-id]')].some(r=>!r.hidden)`));
        await fill('#product-search', '');
        await modalAudit(`merchant product ${view.width}`, '#add-product-btn', '#product-form', view.width, true);
        if (await ev(`!!document.querySelector('.btn-stock')`)) await modalAudit(`merchant stock ${view.width}`, '.btn-stock', '#stock-form', view.width);
        if (await ev(`!!document.querySelector('.btn-image')`)) await modalAudit(`merchant product images ${view.width}`, '.btn-image', '#pi-list', view.width);
      }
      if (route === '/orders') {
        await fill('#order-search', 'no-order-human-audit');
        check(`merchant orders ${view.width}: search filters rows`, await ev(`![...document.querySelectorAll('#order-table-body tr')].some(r=>!r.hidden)`));
        await fill('#order-search', '');
        if (await ev(`!!document.querySelector('.btn-view')`)) await modalAudit(`merchant order ${view.width}`, '.btn-view', '#tracking-form', view.width);
      }
      if (route === '/coupons') {
        await modalAudit(`merchant coupon ${view.width}`, '#add-coupon-btn', '#coupon-form', view.width, true);
        if (await ev(`!!document.querySelector('#coupon-table-body .btn-edit')`)) await modalAudit(`merchant edit coupon ${view.width}`, '#coupon-table-body .btn-edit', '#coupon-form', view.width);
      }
      if (route === '/referrals') {
        await modalAudit(`merchant campaign ${view.width}`, '#add-campaign-btn', '#campaign-form', view.width, true);
        if (await ev(`!!document.querySelector('[data-action="codes"]')`)) await modalAudit(`merchant referral codes ${view.width}`, '[data-action="codes"]', '#generate-code', view.width);
      }
      if (route === '/analytics') {
        await click('[data-range="custom"]');
        check(`merchant analytics ${view.width}: custom date form opens`, await waitFor(`!!document.querySelector('#analytics-apply') && !document.querySelector('.custom-range')?.hidden`));
        await click('#analytics-apply');
        check(`merchant analytics ${view.width}: missing dates show guidance`, await waitFor(`document.querySelector('#toast')?.textContent.includes('Choose both')`));
      }
    }
    await merchantNavigate('/products', mobile);
    await merchantNavigate('/orders', mobile);
    check(`merchant ${view.width}: Back restores products and session`, await historyStep(-1, `location.pathname==='/products' && !!document.querySelector('#product-search') && !!localStorage.getItem('paxi-merchant-session')`));
    check(`merchant ${view.width}: Forward restores orders and session`, await historyStep(1, `location.pathname==='/orders' && !!document.querySelector('#order-search') && !!localStorage.getItem('paxi-merchant-session')`));
    if (mobile) await drawerAudit('merchant', view.width);
  }
  await viewport(SMALL);
  for (const route of ['/dashboard','/store','/finance','/settings']) {
    check(`merchant ${route} 320: navigation link works`, await merchantNavigate(route, true));
    await auditPage(`merchant ${route} 320`, 320);
    if (route==='/dashboard') await screenshot('merchant-dashboard-320');
  }
}

async function adminSelect(section, mobile) {
  if (mobile) {
    if (!await click('[data-adm-toggle-nav]')) return false;
    await waitFor(`document.querySelector('.adm-wrap')?.classList.contains('adm-nav-open')`);
    await sleep(300);
  }
  if (!await click(`.adm-nav [data-adm-nav="${section}"]`)) return false;
  if (section==='product-review') return waitForReady('product approval navigation', staffRouteReadiness('/admin/products/review'));
  const moduleContents = {location:'.aloc-app .aloc-grid',risk:'.ark-app',delivery:'.adel-app',promotions:'#prom-content',referrals:'#ref-content',refunds:'.adm-grid'};
  return waitForReady(`admin section ${section}`, {
    root:'.adm-main', content:moduleContents[section] || ':scope',
    active:`.adm-nav [data-adm-nav="${section}"].adm-active`,
    loading:PORTAL_LOADING, errors:PORTAL_ERRORS, portalMode:true,
  });
}
async function nestedSections(prefix, width) {
   const ids = await ev(`[...document.querySelectorAll('.${prefix}-nav-item')].map(b=>b.dataset.id)`);
   check(`admin ${prefix} ${width}: subsection controls exist`, ids.length >= 4, `${ids.length} controls`);
  for (const id of ids) {
    const selector = `.${prefix}-nav-item[data-id="${id}"]`;
    const opened = await click(selector);
    const ready = opened && await waitForReady(`admin ${prefix} subsection ${id}`, {
      root:`.${prefix}-app`, content:`#${prefix}-content`, active:selector+'.is-active',
      loading:PORTAL_LOADING, errors:PORTAL_ERRORS, portalMode:true, minimumLength:11,
    });
    check(`admin ${prefix} ${id} ${width}: subsection opens`, ready);
    await auditPage(`admin ${prefix} ${id} ${width}`, width, `.${prefix}-app`);
  }
}
function localAuditAccount(role) {
  // Reuse the established local test account configuration, without copying
  // passwords into this suite or printing the helper's captured output.
  const result = spawnSync('python3', ['-c', "import json,runpy,sys; h=runpy.run_path('tool/prepare_test_sessions.py'); print(json.dumps(h['ACCOUNTS'][sys.argv[1]]))", role], { encoding:'utf8', timeout:10000 });
  if (result.status !== 0) throw new Error('Existing local test account helper unavailable');
  const account = JSON.parse(result.stdout);
  if (!Array.isArray(account) || account.length !== 2 || !account.every(Boolean)) throw new Error('Local test account configuration is incomplete');
  return account;
}
function authenticatorCode() {
  const result = spawnSync('python3', ['-c', "import runpy; h=runpy.run_path('tool/prepare_test_sessions.py'); s=h['mfa_secret'](); assert s; print(h['totp'](s))"], { encoding:'utf8', timeout:10000 });
  if (result.status !== 0 || !/^\d{6}$/.test(result.stdout.trim())) throw new Error('Existing local MFA helper unavailable');
  return result.stdout.trim();
}
async function adminAudit() {
  const account = localAuditAccount('admin');
  await viewport(DESKTOP);
  await go(`${SITE}/admin/login`, `!!document.querySelector('#pl-form')`);
  await auditPage('admin login desktop', 1366, '#app', '#pl-submit');
  await viewport(PHONE);
  await auditPage('admin login 390', 390, '#app', '#pl-submit');
  await viewport(DESKTOP);
  await fill('#pl-email', account[0]);
  await fill('#pl-password', account[1]);
  await click('#pl-submit');
  const challenge = await waitFor(`!!document.querySelector('#pl-mfa-code')`);
  check('admin real form sign-in requires enrolled MFA', challenge);
  if (!challenge) throw new Error('Admin MFA prompt did not render');
  await viewport(PHONE);
  await auditPage('admin MFA 390', 390, '#app', '#pl-mfa-submit');
  await viewport(DESKTOP);
  await fill('#pl-mfa-code', authenticatorCode());
  await click('#pl-mfa-submit');
  const signedIn = await waitFor(`!!document.querySelector('.adm-nav') && !document.querySelector('.adm-skel')`);
  check('admin real authenticator form reaches staff workspace', signedIn);
  if (!signedIn) throw new Error('Admin MFA sign-in did not complete');
  check('admin session actually has AAL2 (not a frontend role)', await ev(`(() => {try {const s=JSON.parse(localStorage.getItem('paxi-auth-session'));return JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).aal==='aal2';}catch{return false;}})()`));
  for (const view of [DESKTOP, PHONE]) {
    await viewport(view);
    const mobile = view.width < 901;
    for (const section of sections) {
      check(`admin ${section} ${view.width}: section opens`, await adminSelect(section, mobile));
      await auditPage(`admin ${section} ${view.width}`, view.width, '.adm-main', [
        ...primaryControlGroups('admin', section, view.width),
        {name:'other existing primary controls',selector:'.adm-nav-toggle,.adm-main>.adm-filters select,.adm-main .adm-btn',minimum:0},
      ]);
      if (section==='overview') await screenshot(`admin-overview-${view.width}`);
      if (section === 'refunds') {
        await screenshot(`admin-payments-${view.width}`);
        check(`admin providers ${view.width}: all remain disabled`, await ev(`(() => {
          const panel=[...document.querySelectorAll('.adm-panel')].find(p=>p.querySelector('h2')?.textContent==='Provider registry');
          const rows=[...panel?.querySelectorAll('tbody tr')||[]];
          return rows.length>0 && rows.every(r=>r.cells[2]?.textContent.trim().toLowerCase()==='disabled' && r.cells[3]?.textContent.trim().toLowerCase()==='sandbox');
        })()`));
      }
      if (section === 'customers') {
        await fill('#adm-cust-q', 'no-customer-human-audit');
        check(`admin customers ${view.width}: directory search works`, await ev(`document.querySelector('.adm-main')?.innerText.includes('No customers found')`));
        await fill('#adm-cust-q', '');
        if (await ev(`!!document.querySelector('[data-adm-cust]')`)) await modalAudit(`admin customer ${view.width}`, '[data-adm-cust]', '.adm-modal-inner', view.width);
      }
      if (section === 'merchants' && await ev(`!!document.querySelector('[data-adm-mer]')`)) await modalAudit(`admin merchant ${view.width}`, '[data-adm-mer]', '.adm-modal-inner', view.width);
      if (section === 'location') {
        await click('[data-action="tab"][data-tab="deliveries"]');
        check(`admin locations ${view.width}: delivery tab selectable`, await ev(`document.querySelector('[data-tab="deliveries"]')?.getAttribute('aria-selected')==='true'`));
      }
      if (section === 'promotions') await nestedSections('prom', view.width);
      if (section === 'referrals') await nestedSections('ref', view.width);
    }
    if (mobile) await drawerAudit('admin', view.width);
    check(`admin product approvals ${view.width}: navigation button opens staff page`, await adminSelect('product-review',mobile));
    await auditPage(`admin product approvals ${view.width}`,view.width,'#app');
    for (const route of ['/admin', '/admin/dashboard', '/admin/products/review', '/admin/reviews']) {
      await go(`${SITE}${route}`, `${readinessExpression(staffRouteReadiness(route))}.ready`);
      await auditPage(`staff address ${route} ${view.width}`, view.width, '#app');
      check(`staff address ${route} ${view.width}: staff shell hides shopping chrome`, await ev(`document.body.classList.contains('portal-mode') && [...document.querySelectorAll('.site-header,.mobile-bottom-nav,.site-footer')].every(e=>getComputedStyle(e).display==='none' || e.getClientRects().length===0)`));
    }
    check(`admin ${view.width}: Back preserves authenticated staff route`, await historyStep(-1, `${readinessExpression(staffRouteReadiness('/admin/products/review'))}.ready && !!localStorage.getItem('paxi-auth-session')`));
    check(`admin ${view.width}: Forward preserves authenticated staff route`, await historyStep(1, `${readinessExpression(staffRouteReadiness('/admin/reviews'))}.ready && !!localStorage.getItem('paxi-auth-session')`));
    await go(`${SITE}/admin`, `${readinessExpression(staffRouteReadiness('/admin'))}.ready`);
  }
  await viewport(SMALL);
  for (const section of ['overview','customers','refunds','roles']) {
    check(`admin ${section} 320: section opens`, await adminSelect(section, true));
    await auditPage(`admin ${section} 320`, 320, '.adm-main');
  }
}

async function main() {
  mkdirSync(OUT, { recursive:true });
  if (!existsSync(process.env.GOKEYA_TEST_MFA_SECRET_FILE || '/tmp/paxi_mfa_secret.json') && !process.env.GOKEYA_TEST_MFA_SECRET) throw new Error('Existing enrolled MFA helper file is missing; no enrollment will be attempted');
  for (const base of [SITE, MERCHANT]) {
    if (!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw new Error('This read-only browser suite runs only against local dev origins');
    let config;
    try { config=await fetch(`${base}/api/config`,{signal:AbortSignal.timeout(15000)}).then(r=>r.json()); }
    catch(error) {throw new Error(`Local configuration fetch failed for ${new URL(base).host} (${error.cause?.code||error.code||error.name})`);}
    if (new URL(config.supabaseUrl).hostname !== 'ychrpqszowkdaywtfmca.supabase.co') throw new Error('Local portal is not configured for the documented staging project');
  }
  profile = mkdtempSync('/tmp/opencode/gokeya-human-portals-');
  chrome = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'--window-size=1366,768','about:blank'], { stdio:'ignore' });
  let target;
  for (let i=0; i<100 && !target; i++) {
    try { target=(await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r=>r.json())).find(t=>t.type==='page'); } catch (_) { /* starting */ }
    if (!target) await sleep(300);
  }
  if (!target) throw new Error('Chromium did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  ws.onmessage = ({data}) => {
    const event=JSON.parse(data);
    if (event.id && pending.has(event.id)) {
      const p=pending.get(event.id);clearTimeout(p.timer);pending.delete(event.id);
      if(event.error) {
        cdpFailures.push({method:p.method,kind:'protocol error',code:event.error.code});
        p.reject(new Error(`CDP command failed: ${p.method} (${event.error.code})`));
      } else p.resolve(event);
      return;
    }
    if (event.method==='Runtime.exceptionThrown') runtimeErrors.push({ text:event.params.exceptionDetails.text, line:event.params.exceptionDetails.lineNumber });
    if (event.method==='Network.responseReceived') {
      const r=event.params.response;
      if (new URL(r.url).hostname === 'ychrpqszowkdaywtfmca.supabase.co') {
        const record={...requestDiagnostic(r.url,requests.get(event.params.requestId)?.method),status:r.status};
        apiResponses.push(record);
        if (r.status>=400) responseByRequest.set(event.params.requestId,record);
      }
    }
    if (event.method==='Network.requestWillBeSent') {
      const u=new URL(event.params.request.url);
      if (['localhost','127.0.0.1','ychrpqszowkdaywtfmca.supabase.co'].includes(u.hostname)) requests.set(event.params.requestId,requestDiagnostic(u.href,event.params.request.method));
    }
    if (event.method==='Network.loadingFinished' && responseByRequest.has(event.params.requestId)) {
      const record=responseByRequest.get(event.params.requestId);
      responseByRequest.delete(event.params.requestId);
      // Only failed Data API bodies, never Auth/session or successful user rows.
      if (record.path.startsWith('/rest/v1/')) {
        const task=send('Network.getResponseBody',{requestId:event.params.requestId}).then(reply=>{
          let payload;
          const body=reply.result.base64Encoded ? Buffer.from(reply.result.body,'base64').toString('utf8') : reply.result.body;
          try {payload=JSON.parse(body);} catch {record.diagnostic='Non-JSON error body';return;}
          record.error=Object.fromEntries(['code','message','details','hint'].filter(key=>payload?.[key]!=null).map(key=>[key,redactDiagnostic(payload[key])]));
        }).catch(()=>{record.diagnostic='Error body unavailable';});
        diagnosticTasks.add(task);task.finally(()=>diagnosticTasks.delete(task));
      }
    }
    if (event.method==='Network.loadingFailed' && requests.has(event.params.requestId)) networkFailures.push({...requests.get(event.params.requestId),error:event.params.errorText,canceled:!!event.params.canceled});
    if (event.method==='Fetch.requestPaused') {
      const p=event.params; const u=new URL(p.request.url);
      const mutating = !permitsAuditRequest(u.href,p.request.method);
      if (mutating) blockedWrites.push(requestDiagnostic(u.href,p.request.method));
      const task=send(mutating?'Fetch.failRequest':'Fetch.continueRequest',mutating?{requestId:p.requestId,errorReason:'BlockedByClient'}:{requestId:p.requestId}).catch(()=>{
        safetyFailures.push({...requestDiagnostic(u.href,p.request.method),error:'Interception command failed; Chromium terminated'});
        chrome?.kill('SIGKILL');
      });
      diagnosticTasks.add(task);task.finally(()=>diagnosticTasks.delete(task));
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Fetch.enable', { patterns:[{urlPattern:'*',requestStage:'Request'}] });
  await merchantAudit();
  await adminAudit();
  check('read-only audit never attempted a database mutation', blockedWrites.length===0, `${blockedWrites.length} blocked writes`);
  check('no uncaught browser runtime exceptions', runtimeErrors.length===0, `${runtimeErrors.length} exceptions`);
  check('request interception completed without safety failures', safetyFailures.length===0);
  const apiErrors=apiResponses.filter(response=>response.status>=400 && response.path.startsWith('/rest/v1/'));
  check('portal data reads complete without HTTP errors', apiErrors.length===0, `${apiErrors.length} errors; sanitized queries and bodies retained`);
}

let fatal = '';
try { await main(); } catch(error) {
  fatal=redactDiagnostic(error.message);check('audit completes without harness/auth blocker',false,fatal);
  if (ws?.readyState===WebSocket.OPEN && !safetyFailures.length) {
    try {
      terminalDiagnostics.push(await ev(`(() => ({path:location.pathname,readyState:document.readyState,portalMode:document.body.classList.contains('portal-mode'),customerMode:document.body.classList.contains('customer-app'),hasSession:!!localStorage.getItem('paxi-auth-session'),roots:[...document.querySelectorAll('.adm-wrap,.pr-app,.prv-app,#pl-form,.pl-card')].map(e=>({tag:e.tagName,classes:e.className})),headings:[...document.querySelectorAll('h1,h2,h3')].map(e=>e.textContent.trim()).slice(0,12),loading:!!document.querySelector('.adm-skel,.aloc-skeleton,.adel-skeleton,.ark-skeleton,.ref-skeleton,.prom-skeleton'),chrome:[...document.querySelectorAll('.site-header,.mobile-bottom-nav')].map(e=>({classes:e.className,display:getComputedStyle(e).display}))}))()`));
      await screenshot('terminal-failure');
    } catch (_) {terminalDiagnostics.push({error:'Terminal DOM/screenshot unavailable'});}
  }
}
finally {
  await Promise.allSettled([...diagnosticTasks]);
  try {ws?.close();} catch (_) { /* cleanup */ }
  chrome?.kill('SIGKILL');
  await sleep(300);
  if (profile) try {rmSync(profile,{recursive:true,force:true});} catch (_) { /* only our own temp profile */ }
  const failed=results.filter(r=>!r.ok);
  const coverage = {
    boundary: 'Read-only navigation, layout, focus/dismissal, searches and local invalid-form validation; NOT every-button or persisted-save coverage',
    merchantRouteViewportPasses: results.filter(r=>r.ok && /^merchant \/[^ ]+ \d+: navigation link works$/.test(r.label)).length,
    adminSectionViewportPasses: results.filter(r=>r.ok && /^admin [^ ]+ \d+: section opens$/.test(r.label)).length,
    adminProductNavigationPasses: results.filter(r=>r.ok && /^admin product approvals \d+: navigation button/.test(r.label)).length,
    nestedSectionViewportPasses: results.filter(r=>r.ok && /^admin (prom|ref) [^ ]+ \d+: subsection opens$/.test(r.label)).length,
    staffAddressViewportPasses: results.filter(r=>r.ok && /^staff address .*rendered, no page-wide overflow$/.test(r.label)).length,
    dialogOpenPasses:results.filter(r=>r.ok && /: dialog opens$/.test(r.label)).length,
    dialogDismissalPasses:results.filter(r=>r.ok && /: (Cancel\/Close|Escape) dismisses$/.test(r.label)).length,
    searchPasses:results.filter(r=>r.ok && /: (search filters rows|directory search works)$/.test(r.label)).length,
    unsavedEditResetPasses:results.filter(r=>r.ok && /: fields editable and locally reset$/.test(r.label)).length,
    historyPasses:results.filter(r=>r.ok && /: (Back|Forward) (restores|preserves)/.test(r.label)).length,
    invalidFormPasses:results.filter(r=>r.ok && /: empty (required form|decision reason)/.test(r.label)).length,
    checksPassed:results.length-failed.length,checksFailed:failed.length,untestedWriteWorkflows,
  };
   const report=JSON.stringify({mode:BASELINE?'baseline-not-a-pass':'regression',timestamp:new Date().toISOString(),evidenceDirectory:OUT,data:'real staging responses; no mocks; no fixture/database writes; real Auth changes session state',viewports:[DESKTOP,PHONE,SMALL],coverage,results,measurements,apiResponses,networkFailures,navigationFailures,readinessFailures,cdpFailures,terminalDiagnostics,authDiagnostics,runtimeErrors,blockedWrites,safetyFailures,screenshots:shots,fatal},null,2);
  mkdirSync(OUT,{recursive:true});
  writeFileSync(path.join(OUT,'portal-audit.json'),report);
  writeFileSync(path.join(OUT_ROOT,'portal-audit.json'),report);
  console.log(`Evidence: ${OUT}`);
  console.log(BASELINE ? `BASELINE ONLY: ${failed.length} findings in ${results.length} checks; not a regression pass.` : `${results.length-failed.length}/${results.length} checks passed; ${failed.length} failed.`);
  if (fatal || (!BASELINE && failed.length)) process.exitCode=1;
}
