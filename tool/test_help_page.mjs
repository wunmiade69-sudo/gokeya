#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { helpPageMarkup } from '../web/help-page.js';
import { onRequestGet } from '../web/functions/help.js';

const html = helpPageMarkup();
const topics = ['orders', 'payments', 'account', 'passkeys', 'portals', 'merchant-fees', 'privacy'];

test('seven native, initially collapsed guides avoid a wall of text', () => {
  assert.equal((html.match(/<details /g) || []).length, topics.length);
  assert.equal((html.match(/<summary>/g) || []).length, topics.length);
  assert.doesNotMatch(html, /<details[^>]* open/);
  for (const id of topics) assert.match(html, new RegExp(`id="help-${id}"`));
});

for (const topic of topics) test(`context link opens only the ${topic} guide`, () => {
  const markup = helpPageMarkup({ topic });
  assert.equal((markup.match(/<details[^>]* open/g) || []).length, 1);
  assert.ok(markup.includes(`id="help-${topic}" open`));
});

test('unknown or hostile query values cannot enter markup', () => {
  for (const topic of ['missing', '"><script>alert(1)</script>', 'passkeys" open data-x="x', null, {}]) {
    assert.equal(helpPageMarkup({ topic }), html);
  }
  assert.doesNotMatch(html, /<script|<form|<input|<button|access_token|service_role/i);
});

test('security limits and the relocated biometric explanation remain explicit', () => {
  for (const text of [
    'Passkey sign-in is not available yet', 'New-device email-code verification is not enforced yet',
    'Biometric data stays on your device', 'Authenticator MFA still applies',
    'A browser redirect alone is not proof of payment', 'This preview does not enable live payments',
    'Online merchant application submission is not available here yet',
  ]) assert.ok(html.includes(text), text);
});

test('merchant commission is not converted into a shopper surcharge or discount', () => {
  for (const text of ['₦10,000', '₦500', '₦9,500', 'paid by the merchant', 'not an automatic shopper surcharge or discount', 'delivery fee is shown separately']) {
    assert.ok(html.includes(text), text);
  }
});

test('all guide links are local routes or the existing support email', () => {
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    assert.ok((href.startsWith('/') && !href.startsWith('//')) || href === 'mailto:paxisupport@gmail.com', href);
    assert.doesNotMatch(href, /(?:access_token|refresh_token|password)=/i);
  }
});

test('Pages renders the same guide without JavaScript and uses a clean canonical', async () => {
  const response = onRequestGet({ request: new Request('https://live-test.paxi-commerce-live-test.pages.dev/help?topic=passkeys') });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const body = await response.text();
  assert.ok(body.includes(helpPageMarkup({ topic: 'passkeys' })));
  assert.match(body, /rel="canonical" href="https:\/\/live-test\.paxi-commerce-live-test\.pages\.dev\/help"/);
  assert.match(body, /class="header-link desktop-only" href="\/help">Help/);
  assert.match(body, /href="\/help">Help &amp; guides/);
  assert.match(body, /href="\/support">Support/);
  assert.match(body, /src="\/app\.js"/);
});

test('static, SPA and account entry points point to guidance without removing support', () => {
  const index = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const dashboard = readFileSync(new URL('../web/customer-dashboard.js', import.meta.url), 'utf8');
  assert.equal((index.match(/href="\/help"/g) || []).length, 3);
  assert.match(app, /import \{ helpPageMarkup \} from '.\/help-page\.js'/);
  assert.match(app, /path === '\/help'/);
  assert.match(app, /await createSupportTicket\(\{/);
  assert.match(app, /#support-form/);
  assert.match(dashboard, /data-route="\/help"/);
  assert.match(dashboard, /data-route="\/support"/);
  // The destructive confirmation remains on the action screen, not only in Help.
  for (const text of ['Type <strong>DELETE</strong>', 'Your sign-in account is disabled', 'Your past orders stay on record']) assert.ok(dashboard.includes(text));
});
