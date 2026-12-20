// Local server UI + synthetic Auth only. Never uses .dev.vars or real accounts.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export function localAuthBrowserFixture({ origin, send, ev, check, out, baseline = false }) {
  assert.equal(origin, 'http://localhost:8788');
  const backend = 'https://auth-fixture.example.invalid';
  const user = { id: 'local-browser-fixture', email: 'local@example.invalid', user_metadata: {} };
  const session = { access_token: 'synthetic-browser-access', refresh_token: 'synthetic-browser-refresh', expires_in: 3600, user };
  const state = { passwordCalls: 0, googleUrl: '', passkeyCalls: 0, settingsCalls: 0 };
  async function fulfill(requestId, body, type = 'application/json', status = 200) {
    await send('Fetch.fulfillRequest', { requestId, responseCode: status,
      responseHeaders: [
        { name: 'Content-Type', value: type }, { name: 'Cache-Control', value: 'no-store' },
        { name: 'Access-Control-Allow-Origin', value: origin },
        { name: 'Access-Control-Allow-Headers', value: 'apikey, authorization, content-type' },
        { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
      ], body: (Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))).toString('base64') });
  }
  async function intercept({ requestId, request }) {
    const url = new URL(request.url);
    if (url.origin === origin && request.method === 'GET') {
      if (url.pathname === '/api/config') {
        await fulfill(requestId, { supabaseUrl: backend, supabaseAnonKey: 'synthetic-public-key', turnstileSiteKey: '' });
      } else if (['/login', '/help', '/account'].includes(url.pathname) || /\.(js|mjs|css|svg|png|webp|webmanifest)$/.test(url.pathname)) {
        // Read through the existing development server, not a substitute SPA.
        const response = await fetch(request.url, { redirect: 'error' });
        await fulfill(requestId, Buffer.from(await response.arrayBuffer()), response.headers.get('content-type') || 'application/octet-stream', response.status);
      } else return false;
      return true;
    }
    if (url.origin === backend) {
      if (request.method === 'OPTIONS') { await fulfill(requestId, '', 'text/plain', 204); return true; }
      if (url.pathname.includes('/passkeys')) { state.passkeyCalls++; throw new Error('Application must not request passkeys'); }
      if (url.pathname === '/auth/v1/settings') {
        state.settingsCalls++; await fulfill(requestId, { message: 'Synthetic settings unavailable' }, 'application/json', 503);
      } else if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        state.passwordCalls++;
        const body = JSON.parse(request.postData);
        assert.equal(body.email, user.email);
        const okay = body.password === 'synthetic-valid-password';
        await fulfill(requestId, okay ? session : { message: 'Invalid login credentials' }, 'application/json', okay ? 200 : 400);
      } else if (url.pathname === '/auth/v1/authorize') {
        state.googleUrl = request.url;
        await fulfill(requestId, '<title>Synthetic Google initiation boundary</title>', 'text/html');
      } else if (url.pathname === '/auth/v1/user') {
        await fulfill(requestId, user);
      } else if (url.pathname === '/favicon.ico' && request.method === 'GET') {
        await fulfill(requestId, '', 'image/x-icon');
      } else if (url.pathname === '/rest/v1/rpc/ensure_customer_profile' && request.method === 'POST') {
        await fulfill(requestId, { user_id: user.id, username: 'local_fixture' });
      } else if (url.pathname === '/rest/v1/user_profiles' && request.method === 'GET') {
        await fulfill(requestId, [{ user_id: user.id, username: 'local_fixture', full_name: 'Local fixture' }]);
      } else return false;
      return true;
    }
    // Optional typography/motion only; replaced locally, never fetched.
    if (request.method === 'GET' && ['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'].includes(url.origin)) {
      await fulfill(requestId, '', url.hostname === 'cdn.jsdelivr.net' ? 'text/javascript' : 'text/css');
      return true;
    }
    return false;
  }
  async function wait(expression) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await ev(expression).catch(() => false)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Local UI did not become ready: ${expression}`);
  }
  async function run() {
    await send('Page.navigate', { url: `${origin}/login?next=/help` });
    await wait("!!document.querySelector('#login-form')");
    const notice = await ev("document.querySelector('[data-auth-security-notice]').innerText");
    writeFileSync(path.join(out, 'local-login-notice.json'), JSON.stringify({ origin, notice, baseline }, null, 2));
    await ev("[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Decline')?.click()");
    const { cssContentSize } = await send('Page.getLayoutMetrics');
    const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height, scale: 1 } });
    writeFileSync(path.join(out, 'local-login.png'), Buffer.from(screenshot.data, 'base64'));
    check('actual localhost login renders password and Google controls without a passkey control', await ev("!!document.querySelector('#login-email') && !!document.querySelector('#login-password') && !!document.querySelector('#google-login') && !document.querySelector('[data-auth-security-notice] button')"));
    check('localhost browser reports secure context and WebAuthn support', await ev("isSecureContext && typeof PublicKeyCredential === 'function'"));
    if (!baseline) check('local notice explains unavailability without demanding deployment', /Passkeys are unavailable in local development/.test(notice) && /Email\/password and Google sign-in remain available/.test(notice));
    check('failed settings read and guarded registration leave login usable', await ev(`(async()=>{const auth=await import('/auth.js');await auth.refreshAuthSecurityCapabilities();try{await auth.registerPasskey();return false}catch(e){return e.code==='auth_security_unavailable'&&!auth.getSession()&&!document.querySelector('#login-submit').disabled}})()`));
    await ev("document.querySelector('#login-email').value='local@example.invalid';document.querySelector('#login-password').value='synthetic-invalid-password';document.querySelector('#login-form').requestSubmit()");
    await wait("!!document.querySelector('.form-error')");
    check('invalid password shows friendly error with both login options still enabled', await ev("document.querySelector('.form-error').innerText.includes('Incorrect email or password')&&!document.querySelector('#login-submit').disabled&&!document.querySelector('#google-login').disabled&&!localStorage.getItem('paxi-auth-session')"));
    await ev("document.querySelector('#login-email').value='local@example.invalid';document.querySelector('#login-password').value='synthetic-valid-password';document.querySelector('#login-form').requestSubmit()");
    await wait("location.pathname==='/help'");
    check('valid synthetic password login adopts session and honours local return path', await ev("JSON.parse(localStorage.getItem('paxi-auth-session')).user.id==='local-browser-fixture'"));
    await ev("localStorage.clear();sessionStorage.clear()");
    await send('Page.navigate', { url: `${origin}/login` });
    await wait("!!document.querySelector('#google-login')");
    await ev("document.querySelector('#google-login').click()");
    await wait("location.hostname==='auth-fixture.example.invalid'");
    const target = new URL(state.googleUrl);
    check('actual Google button uses existing authorize endpoint and localhost callback', target.searchParams.get('provider') === 'google' && target.searchParams.get('redirect_to') === `${origin}/account`);
    await send('Page.navigate', { url: `${origin}/login#access_token=synthetic-oauth-access&refresh_token=synthetic-oauth-refresh&expires_in=3600` });
    await wait("location.hash===''&&JSON.parse(localStorage.getItem('paxi-auth-session')||'{}').user?.id==='local-browser-fixture'");
    check('existing implicit OAuth callback consumes synthetic tokens and canonical user', await ev("JSON.parse(localStorage.getItem('paxi-auth-session')).access_token==='synthetic-oauth-access' && location.hash===''"));
    check('application never attempts live passkey enrollment or blocks ordinary login', state.passkeyCalls === 0 && state.passwordCalls === 2 && state.settingsCalls === 1);
    await ev("localStorage.clear();sessionStorage.clear()");
    writeFileSync(path.join(out, 'local-login-summary.json'), JSON.stringify({ scope: 'Existing localhost SPA with synthetic Auth boundaries; not real Supabase/Google acceptance', ...state }, null, 2));
  }
  return { intercept, run };
}
