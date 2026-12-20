#!/usr/bin/env node
// Real Chromium WebAuthn + virtual authenticator; local fixture verification.
// The preview document/module are intercepted locally. NO hosted requests,
// production/user passkeys, real sessions, email, database writes or deployment.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, verify } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { localAuthBrowserFixture } from './fixtures/local-auth-browser.mjs';

assert.equal(process.env.GOKEYA_HUMAN_TEST_LOCKED, '1', 'Acquire the shared browser lock first');
const localLogin = process.argv.includes('--local-login');
const ORIGIN = localLogin ? 'http://localhost:8788' : 'https://997ee135.paxi-commerce-live-test.pages.dev';
const RP = new URL(ORIGIN).hostname;
const PORT = Number(process.env.GOKEYA_CDP_PORT || 9785);
const OUT = path.join(process.env.GOKEYA_TEST_LOG_DIR || '/tmp/opencode', `passkey-browser-attempt${process.env.GOKEYA_TEST_ATTEMPT || '1'}`);
const files = ['web/passkey-client.js', 'web/auth.js', 'web/auth-security.js', 'tool/test_passkey_browser.mjs', 'tool/fixtures/local-auth-browser.mjs'];
const hashes = () => Object.fromEntries(files.map(name => [name, createHash('sha256').update(readFileSync(name)).digest('hex')]));
const before = hashes(), checks = [], exceptions = [], safetyErrors = [];
let chrome, ws, directory, authenticatorId, sequence = 0;
const pending = new Map();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function check(label, okay) {
  checks.push({ label, okay: Boolean(okay) });
  console.log(`${okay ? 'PASS' : 'FAIL'} ${label}`);
  assert.ok(okay, label);
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP ${method} timed out`)); }, 45000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function intercept({ requestId, request }) {
  let body, type;
  if (request.method === 'GET' && request.url === `${ORIGIN}/__local_passkey_fixture`) {
    body = '<!doctype html><meta charset="utf-8"><title>Local virtual passkey fixture — not hosted acceptance</title><p>Local-only WebAuthn test fixture.</p>';
    type = 'text/html';
  } else if (request.method === 'GET' && request.url === `${ORIGIN}/passkey-client.js`) {
    body = readFileSync('web/passkey-client.js', 'utf8'); type = 'text/javascript';
  } else if (request.url === `${ORIGIN}/favicon.ico`) {
    body = ''; type = 'image/x-icon';
  } else {
    if (localLogin && await localFixture.intercept({ requestId, request })) return;
    safetyErrors.push({ method: request.method, url: request.url.split('?')[0] });
    await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); return;
  }
  await send('Fetch.fulfillRequest', { requestId, responseCode: 200,
    responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Cache-Control', value: 'no-store' }],
    body: Buffer.from(body).toString('base64') });
}

const localFixture = localAuthBrowserFixtureIfRequested();
function localAuthBrowserFixtureIfRequested() {
  return localLogin ? localAuthBrowserFixture({ origin: ORIGIN, send, ev, check, out: OUT, baseline: process.argv.includes('--baseline') }) : null;
}

mkdirSync(OUT, { recursive: false });
try {
  directory = mkdtempSync('/tmp/opencode/gokeya-passkey-browser-');
  chrome = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', `--remote-debugging-port=${PORT}`, `--user-data-dir=${directory}`, 'about:blank'], { stdio: 'ignore', detached: true });
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    try { target = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then(response => response.json())).find(item => item.type === 'page'); } catch {}
    if (!target) await pause(200);
  }
  assert.ok(target, 'Chromium started');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const entry = pending.get(message.id);
      if (entry) { clearTimeout(entry.timer); pending.delete(message.id); message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result || {}); }
    } else if (message.method === 'Fetch.requestPaused') void intercept(message.params).catch(error => safetyErrors.push({ interceptor: error.message }));
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails?.text || 'Browser exception');
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('WebAuthn.enable', { enableUI: false });
  ({ authenticatorId } = await send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } }));
  await send('Page.navigate', { url: `${ORIGIN}/__local_passkey_fixture` });
  for (let i = 0; i < 100; i++) { if (await ev(`location.origin===${JSON.stringify(ORIGIN)}&&document.readyState==='complete'`).catch(() => false)) break; await pause(100); }
  check('selected origin is a secure WebAuthn context (localhost requires no HTTPS)', await ev('isSecureContext&&typeof PublicKeyCredential===\'function\''));

  const result = await ev(`(async()=>{
    const {createPasskeyClient}=await import('/passkey-client.js');
    const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
    const uuid='11111111-2222-4333-8444-555555555555';
    const state={requests:[],accepted:0,lastRegistration:null,lastAssertion:null,registrationChallenge:'',authenticationChallenge:''};
    const client=createPasskeyClient({expectedOrigin:location.origin,expectedRpId:location.hostname,assertCurrent(){},acceptSession(){state.accepted++},request:async(path,options)=>{
      state.requests.push({path,authenticated:options.authenticated});
      const registration=path.includes('registration');
      if(path.endsWith('/options')){
        const challenge=b64(crypto.getRandomValues(new Uint8Array(32)));
        state[registration?'registrationChallenge':'authenticationChallenge']=challenge;
        return {challenge_id:uuid,expires_at:Math.floor(Date.now()/1000)+120,options:registration?{
          challenge,rp:{id:location.hostname,name:'GOKEYA local virtual fixture'},
          user:{id:b64(new Uint8Array([1,2,3,4])),name:'virtual-fixture@example.invalid',displayName:'Local virtual fixture'},
          pubKeyCredParams:[{type:'public-key',alg:-7}],attestation:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}
        }:{challenge,rpId:location.hostname,userVerification:'required'}};
      }
      if(registration){state.lastRegistration=options.body.credential;return {id:uuid,created_at:new Date().toISOString()}}
      state.lastAssertion=options.body.credential;
      return {access_token:'synthetic-not-a-real-access-token',refresh_token:'synthetic-not-a-real-refresh-token',user:{id:'virtual-fixture'}};
    }});
    await client.register();await client.signIn();
    globalThis.localPasskeyFixture={client,state};
    return state;
  })()`);
  check('actual browser enrollment and sign-in each request fresh options then verify once', result.requests.length === 4
    && result.requests[0].path === 'passkeys/registration/options' && result.requests[1].path === 'passkeys/registration/verify'
    && result.requests[2].path === 'passkeys/authentication/options' && result.requests[3].path === 'passkeys/authentication/verify');
  check('only enrollment calls are marked authenticated; fixture session adoption occurs once', result.requests[0].authenticated && result.requests[1].authenticated && !result.requests[2].authenticated && !result.requests[3].authenticated && result.accepted === 1);
  const registration = JSON.parse(Buffer.from(result.lastRegistration.response.clientDataJSON, 'base64url'));
  const authentication = JSON.parse(Buffer.from(result.lastAssertion.response.clientDataJSON, 'base64url'));
  check('browser registration binds the intended origin and fresh challenge', registration.type === 'webauthn.create' && registration.origin === ORIGIN && registration.challenge === result.registrationChallenge);
  check('browser authentication binds the intended origin and a different fresh challenge', authentication.type === 'webauthn.get' && authentication.origin === ORIGIN && authentication.challenge === result.authenticationChallenge && authentication.challenge !== registration.challenge);
  const authenticatorData = Buffer.from(result.lastAssertion.response.authenticatorData, 'base64url');
  check('assertion RP-ID hash matches exactly the selected hostname', authenticatorData.subarray(0, 32).equals(createHash('sha256').update(RP).digest()));
  check('virtual authenticator sets user-presence and user-verification flags', (authenticatorData[32] & 5) === 5);
  const { credentials } = await send('WebAuthn.getCredentials', { authenticatorId });
  check('virtual authenticator stores exactly the enrolled discoverable credential', credentials.length === 1 && Buffer.from(credentials[0].credentialId, 'base64').equals(Buffer.from(result.lastRegistration.rawId, 'base64url')) && credentials[0].isResidentCredential);
  // Ephemeral virtual private key is used in memory only; never logged/saved.
  const publicKey = createPublicKey(createPrivateKey({ key: Buffer.from(credentials[0].privateKey, 'base64'), format: 'der', type: 'pkcs8' }));
  const clientDataHash = createHash('sha256').update(Buffer.from(result.lastAssertion.response.clientDataJSON, 'base64url')).digest();
  const signedData = Buffer.concat([authenticatorData, clientDataHash]);
  const signature = Buffer.from(result.lastAssertion.response.signature, 'base64url');
  check('local cryptographic check verifies the actual virtual-authenticator signature', verify('SHA256', signedData, publicKey, signature));
  const alteredData = Buffer.from(signedData); alteredData[alteredData.length - 1] ^= 1;
  check('local cryptographic check rejects an altered signed challenge', !verify('SHA256', alteredData, publicKey, signature));
  const wrongRp = Buffer.from(signedData); wrongRp[0] ^= 1;
  check('local cryptographic check rejects altered RP data', !verify('SHA256', wrongRp, publicKey, signature));
  // A one-second request raced Chromium's related-origin validation: retained
  // diagnostics show NotAllowedError at 1010 ms, then SecurityError at 253 ms
  // with a 15-second deadline. Keep the strict SecurityError assertion and give
  // the browser time to finish validation; do not relabel a timeout as proof.
  const foreignRpResults = await ev(`(async()=>{const results=[];for(const timeout of [15000]){const started=performance.now();try{const credential=await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rpId:'unrelated.example.invalid',timeout}});results.push({timeout,returnedCredential:!!credential,errorName:null,elapsedMs:performance.now()-started})}catch(error){results.push({timeout,returnedCredential:false,errorName:error.name,message:error.message,elapsedMs:performance.now()-started})}}return results})()`);
  writeFileSync(path.join(OUT, 'foreign-rp-diagnostic.json'), JSON.stringify(foreignRpResults, null, 2), { flag: 'wx' });
  check('the browser rejects a foreign RP before a credential is returned', foreignRpResults.every(result => !result.returnedCredential && result.errorName === 'SecurityError'));
  check('an explicitly cancelled client operation makes no extra request or adoption', await ev(`(async()=>{const{client,state}=localPasskeyFixture;const count=state.requests.length;const c=new AbortController();c.abort();try{await client.signIn({signal:c.signal});return false}catch(error){return error.code==='passkey_cancelled'&&state.requests.length===count&&state.accepted===1}})()`));
  check('fixture creates no persistent application Auth/session state', await ev('localStorage.length===0&&sessionStorage.length===0'));
  if (localFixture) await localFixture.run();
  check('no browser exceptions or unrecognised outbound requests', exceptions.length === 0 && safetyErrors.length === 0);
  check('tested source files remain unchanged', JSON.stringify(before) === JSON.stringify(hashes()));
} catch (error) {
  checks.push({ label: 'browser suite completed', okay: false, error: error.message });
  console.error(error.stack); process.exitCode = 1;
} finally {
  if (authenticatorId && ws?.readyState === 1) await send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
  if (ws) ws.close();
  if (chrome?.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} }
  if (directory) rmSync(directory, { recursive: true, force: true });
  const report = { finishedAt: new Date().toISOString(),
    origin: ORIGIN,
    scope: 'Local intercepted document and optional existing localhost SPA; actual Chromium WebAuthn, ephemeral virtual authenticator, local signature checks and synthetic Auth callbacks. NO hosted Auth verification, physical/synced-device proof, email, deployment or server device-policy acceptance.',
    checks, exceptions, safetyErrors, sourceHashes: before, okay: checks.length > 0 && checks.every(item => item.okay) };
  writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(`${checks.filter(item => item.okay).length}/${checks.length} browser checks passed; hosted acceptance NOT performed`);
  if (!report.okay) process.exitCode = 1;
}
