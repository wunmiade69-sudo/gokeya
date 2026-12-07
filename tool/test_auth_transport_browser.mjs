#!/usr/bin/env node
/* Actual-source browser Auth contract, NOT a staging/network recovery test.
 * All remote requests are intercepted before transport; /api/config is fake.
 * No real credentials, real sessions, provider APIs, DB writes or fixtures.
 * Run only through tool/run_test_suite.sh inside the shared browser flock.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

assert.equal(process.env.GOKEYA_HUMAN_TEST_LOCKED, '1', 'Run through the shared runner inside its acquired browser flock');
const SITE = 'http://127.0.0.1:8788';
const BACKEND = 'https://auth-contract.invalid';
const PORT = 9758;
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode/gokeya-auth-contract',
  `auth-contract-attempt${process.env.GOKEYA_TEST_ATTEMPT || '1'}`);
const ID = 'eeeeeeee-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SHELL = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const config = { supabaseUrl: BACKEND, supabaseAnonKey: 'synthetic-not-a-key', siteUrl: SITE };
// app.js optionally requests these exact pinned animation assets. Keep them
// blocked (not fulfilled or allowed onto the network), without confusing an
// expected decoration failure with an unexpected API/script origin.
const OPTIONAL_SCRIPTS = new Set([
  'https://cdn.jsdelivr.net/npm/@studio-freight/lenis@1.0.42/bundled/lenis.min.js',
  'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js',
  'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/ScrollTrigger.min.js',
]);
const session = { access_token: 'synthetic-not-an-access-token', refresh_token: 'synthetic-not-a-refresh-token',
  token_type: 'bearer', expires_at: Date.now() - 60000,
  user: { id: ID, email: 'synthetic@example.invalid', user_metadata: {} } };
const results = [], requests = [], safetyErrors = [], exceptions = [], screenshots = [], blockedOptionalScripts = [];
let ws, chrome, profile, sequence = 0, mode = 'abort', heldRequest;
const pending = new Map();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP deadline: ${method}`)); }, 45000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(`Browser evaluation failed: ${result.exceptionDetails.text}`);
  return result.result?.value;
}
async function wait(expression, timeout = 35000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await ev(expression)) return;
    await pause(100);
  }
  throw new Error(`Browser state deadline: ${expression}`);
}
function check(label, actual, expected = true) {
  const ok = actual === expected;
  results.push({ label, ok, actual, expected });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  assert.equal(actual, expected, label);
}
async function reply(requestId, body, responseCode = 200, contentType = 'application/json') {
  return send('Fetch.fulfillRequest', { requestId, responseCode,
    responseHeaders: [{ name: 'Content-Type', value: contentType }, { name: 'Cache-Control', value: 'no-store' },
      { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' },
      { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' }],
    body: Buffer.from(contentType === 'application/json' ? JSON.stringify(body) : body).toString('base64') });
}
async function intercept({ requestId, request, resourceType }) {
  const url = new URL(request.url), method = request.method;
  if (url.origin === SITE) {
    if (method !== 'GET' && method !== 'HEAD') throw new Error('Unexpected local write blocked');
    if (url.pathname === '/api/config') return reply(requestId, config);
    if (url.pathname.startsWith('/api/')) throw new Error(`Unexpected local API blocked: ${url.pathname}`);
    if (resourceType === 'Document') return reply(requestId, SHELL, 200, 'text/html');
    return send('Fetch.continueRequest', { requestId });
  }
  if (url.origin !== BACKEND) {
    // Optional fonts/images are blocked too. Unexpected API calls fail the suite.
    if (method === 'GET' && resourceType === 'Script' && OPTIONAL_SCRIPTS.has(request.url)) {
      blockedOptionalScripts.push({ mode, origin: url.origin, path: url.pathname });
    } else if (!['Image', 'Font', 'Stylesheet'].includes(resourceType)) {
      safetyErrors.push(`Unexpected remote origin blocked (${method}, ${resourceType}, ${url.origin}${url.pathname})`);
    }
    return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
  }
  if (method === 'OPTIONS') return reply(requestId, {});
  requests.push({ mode, method, path: url.pathname, grantType: url.searchParams.get('grant_type') });
  if (method === 'GET' && url.pathname === '/rest/v1/user_profiles') {
    return reply(requestId, [{ user_id: ID, username: 'synthetic_user', full_name: 'Synthetic User', account_status: 'active' }]);
  }
  if (method === 'POST' && url.pathname === '/auth/v1/logout') return reply(requestId, {});
  if (method !== 'POST' || url.pathname !== '/auth/v1/token') {
    throw new Error(`Unexpected synthetic API blocked: ${method} ${url.pathname}`);
  }
  if (mode === 'abort' || mode === 'refresh-abort') return send('Fetch.failRequest', { requestId, errorReason: 'ConnectionAborted' });
  if (mode === 'rate-limit') return reply(requestId, { msg: 'rate limit exceeded' }, 429);
  if (mode === 'expired') return reply(requestId, { msg: 'refresh token expired' }, 401);
  if (mode === 'server-unavailable') return reply(requestId, { msg: 'temporarily unavailable' }, 503);
  if (mode === 'headers-stall' || mode === 'late-refresh') {
    assert.equal(heldRequest, undefined, 'Only one synthetic token request may be pending');
    heldRequest = requestId;
    return;
  }
  throw new Error('Unexpected synthetic token scenario blocked');
}
async function fresh() {
  if (heldRequest) {
    await send('Fetch.failRequest', { requestId: heldRequest, errorReason: 'Aborted' }).catch(() => {});
    heldRequest = undefined;
  }
  await send('Page.navigate', { url: SITE + '/login' });
  await wait(`!!document.querySelector('#login-form') && !!document.querySelector('#login-submit')`);
}
async function submit() {
  await ev(`document.querySelector('#login-email').value = 'synthetic@example.invalid';
    document.querySelector('#login-password').value = 'synthetic-not-a-real-password';
    document.querySelector('#login-form').requestSubmit(); true`);
}
async function alertState() {
  await wait(`!!document.querySelector('#login-form [role="alert"]') && !document.querySelector('#login-submit')?.disabled`);
  return ev(`({ text: document.querySelector('#login-form [role="alert"]').textContent.trim(),
    signedOut: !localStorage.getItem('paxi-auth-session'), onLogin: location.pathname === '/login' })`);
}
async function saveScreenshot(name) {
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(OUT, `${name}.png`);
  writeFileSync(file, Buffer.from(shot.data, 'base64')); screenshots.push(file);
}
async function injectExpired() {
  await ev(`(async () => { const a = await import('/auth.js');
    localStorage.setItem('paxi-auth-session', ${JSON.stringify(JSON.stringify(session))});
    a.configureAuth({url:${JSON.stringify(BACKEND)},anonKey:'synthetic-not-a-key'}); return true; })()`);
}
async function refreshResult() {
  return ev(`(async () => { const a = await import('/auth.js'); let rejected = false;
    try { await a.refreshSession(); } catch { rejected = true; }
    return { rejected, retained: !!a.getSession(), stored: !!localStorage.getItem('paxi-auth-session') };
  })()`);
}

mkdirSync(OUT, { recursive: true });
const startedAt = new Date().toISOString();
const overallDeadline = setTimeout(() => { console.error('FAIL: overall browser contract deadline'); chrome?.kill('SIGKILL'); }, 210000);
try {
  profile = mkdtempSync('/tmp/opencode/gokeya-auth-contract-chromium-');
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--disable-background-networking', '--disable-sync', '--no-first-run', '--no-default-browser-check',
    '--disk-cache-size=1048576', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  for (let attempt = 0; attempt < 100; attempt++) {
    const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => []);
    const target = targets.find((entry) => entry.type === 'page');
    if (target) { ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; }); break; }
    if (chrome.exitCode !== null) throw new Error(`Chromium exited (${chrome.exitCode})`);
    await pause(250);
  }
  assert.ok(ws, 'Chromium did not start');
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (pending.has(message.id)) {
      const entry = pending.get(message.id); pending.delete(message.id); clearTimeout(entry.timer);
      if (message.error) entry.reject(new Error(`CDP ${message.error.code}: ${message.error.message}`));
      else entry.resolve(message.result);
    } else if (message.method === 'Fetch.requestPaused') {
      intercept(message.params).catch((error) => {
        safetyErrors.push(error.message);
        send('Fetch.failRequest', { requestId: message.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      });
    } else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBypassServiceWorker', { bypass: true });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); sessionStorage.clear(); localStorage.setItem('paxi-marketing-consent','no');` });

  for (const scenario of ['abort', 'rate-limit', 'headers-stall', 'body-stall']) {
    mode = scenario;
    await fresh();
    const before = requests.filter((r) => r.path === '/auth/v1/token').length;
    if (scenario === 'body-stall') {
      // Explicit synthetic browser Response-body stall, NOT a real socket.
      // The actual auth.js deadline must also cover a never-ending json() read.
      await ev(`window.__realFetch = window.fetch; window.__bodyStallCount = 0;
        window.fetch = (...args) => { const u = String(args[0]);
          if (u.startsWith(${JSON.stringify(BACKEND + '/auth/v1/token')})) {
            window.__bodyStallCount++;
            return Promise.resolve(new Response(new ReadableStream({start(controller) {
              controller.enqueue(new TextEncoder().encode('{"incomplete":'));
            }}), {status:200,headers:{'Content-Type':'application/json'}}));
          }
          return window.__realFetch(...args);
        }; true`);
    }
    const start = Date.now();
    await submit();
    const state = await alertState();
    const durationMs = Date.now() - start;
    const stalled = scenario.endsWith('stall');
    check(`${scenario}: truthful error with retryable form and no session`, state.signedOut && state.onLogin
      && (scenario === 'rate-limit' ? /Too many attempts/.test(state.text) : /could not reach GOKEYA/.test(state.text)));
    const tree = await send('Accessibility.getFullAXTree');
    check(`${scenario}: alert exists in browser accessibility tree`, tree.nodes.some((node) => node.role?.value === 'alert' && !node.ignored));
    if (stalled) check(`${scenario}: real 20-second source deadline (not accelerated)`, durationMs >= 19500 && durationMs < 30000);
    const count = scenario === 'body-stall' ? await ev('window.__bodyStallCount') : requests.filter((r) => r.path === '/auth/v1/token').length - before;
    check(`${scenario}: exactly one Auth submission, no automatic replay`, count, 1);
    if (scenario === 'abort') await saveScreenshot('login-network-alert-mobile');
    console.log(`TIMING ${scenario}: ${durationMs}ms`);
    // A delayed hidden retry must not turn an apparent first-attempt result green.
    await pause(250);
  }

  mode = 'expiry-normalization';
  await fresh();
  const normalizedExpiry = await ev(`(async () => { const a = await import('/auth.js');
    const seconds = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('paxi-auth-session', JSON.stringify({...${JSON.stringify(session)}, expires_at: seconds}));
    a.configureAuth({url:${JSON.stringify(BACKEND)},anonKey:'synthetic-not-a-key'});
    return {expected:seconds*1000, actual:a.getSession()?.expires_at}; })()`);
  check('provider UNIX-second expiry becomes milliseconds in the actual browser module',
    normalizedExpiry.actual, normalizedExpiry.expected);

  for (const scenario of ['expired', 'server-unavailable', 'refresh-abort']) {
    mode = scenario;
    await fresh(); await injectExpired();
    const before = requests.filter((r) => r.path === '/auth/v1/token').length;
    const state = await refreshResult();
    const shouldRetain = scenario !== 'expired';
    check(`${scenario}: refresh rejects with correct in-memory and stored-session policy`, state.rejected && state.retained === shouldRetain && state.stored === shouldRetain);
    check(`${scenario}: one refresh request, no immediate replay`, requests.filter((r) => r.path === '/auth/v1/token').length - before, 1);
  }

  mode = 'late-refresh';
  await fresh(); await injectExpired();
  const before = requests.filter((r) => r.path === '/auth/v1/token').length;
  await ev(`(async () => { const a = await import('/auth.js');
    window.__refreshDone = false;
    const first = a.refreshSession(), second = a.refreshSession();
    window.__sameRefreshPromise = first === second;
    Promise.all([first,second]).then(() => { window.__refreshDone = true; }); return true; })()`);
  await wait(`window.__sameRefreshPromise === true`);
  // A JavaScript promise being created does not prove its Fetch event has
  // reached the CDP interceptor yet. Wait for that measured request boundary.
  for (let i = 0; i < 50 && !heldRequest; i++) await pause(100);
  assert.ok(heldRequest, 'Synthetic refresh request must reach interception');
  check('concurrent refresh is singleflight in the browser', requests.filter((r) => r.path === '/auth/v1/token').length - before, 1);
  await ev(`(async () => { await (await import('/auth.js')).signOut(); return true; })()`);
  assert.ok(heldRequest, 'Synthetic refresh request must be held before sign-out');
  await reply(heldRequest, { ...session, access_token: 'synthetic-new-access', refresh_token: 'synthetic-new-refresh', expires_in: 3600, expires_at: Date.now() + 3600000 });
  heldRequest = undefined;
  await wait(`window.__refreshDone === true`);
  check('late refresh response cannot undo explicit sign-out', await ev(`(async () => { const a = await import('/auth.js'); return !a.getSession() && !localStorage.getItem('paxi-auth-session'); })()`));
  check('all API transport stayed synthetic; unknown requests failed closed', safetyErrors.length, 0);
  check('no uncaught browser exception', exceptions.length, 0);
} catch (error) {
  results.push({ label: 'Browser contract completed', ok: false, error: error.message });
  console.error('FAIL:', error.message); process.exitCode = 1;
} finally {
  clearTimeout(overallDeadline);
  const exited = chrome && chrome.exitCode === null ? new Promise((resolve) => chrome.once('exit', resolve)) : Promise.resolve();
  if (ws) ws.close();
  // Reap the owned process group, including children that would otherwise
  // recreate profile files while the parent's profile is being removed.
  if (chrome?.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
  await exited;
  for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('Browser closed')); }
  pending.clear();
  if (profile) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
    catch (error) { results.push({ label: 'Owned profile cleanup', ok: false, error: error.message }); process.exitCode = 1; }
  }
  writeFileSync(path.join(OUT, 'auth-browser-report.json'), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(),
    scope: 'Actual-source synthetic browser contract only; all remote requests intercepted; body-stall uses explicit in-page synthetic Response; not real staging/network repair',
    results, requests, safetyErrors, exceptions, screenshots, blockedOptionalScripts }, null, 2) + '\n');
  console.log(`Auth synthetic browser: ${results.filter((r) => r.ok).length}/${results.length} checks passed; no real Auth or provider requests.`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}
