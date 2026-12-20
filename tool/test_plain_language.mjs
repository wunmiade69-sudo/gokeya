#!/usr/bin/env node
// Source checks only. Internal function/RPC/CSS identifiers deliberately stay
// unchanged; this guards labels, page titles, accessibility names and errors.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function assertPlainLabels(source) {
  // Remove only standalone developer comments. The former raw-source matcher
  // crossed from a template's closing tag into JSDoc and its Promise<T> type.
  // Do not remove quoted/template text, inline markup or technical identifiers.
  const text = source
    .replace(/^[\t ]*\/\*[\s\S]*?\*\/[\t ]*(?:\r?\n|$)/gm, '')
    .replace(/^[\t ]*\/\/[^\r\n]*(?:\r?\n|$)/gm, '');
  // Require a real HTML text node: an opening >, plain text and a closing <.
  // Without the closing-tag and JS-punctuation guards, an arrow/operator > in
  // code can span hundreds of unrelated lines and report a false positive.
  assert.doesNotMatch(text, />([^<>{}\`"=;()]*\bworkspace\b[^<>{}\`"=;()]*)</i);
  assert.doesNotMatch(text, /(?:aria-label|title)="[^"]*\bworkspace\b[^"]*"/i);
  assert.doesNotMatch(text, /(?:title:|document\.title\s*=|new Error\()\s*'[^']*\bworkspace\b[^']*'/i);
}

test('plain-language guard ignores standalone developer comments, not visible labels', () => {
  assertPlainLabels("root.innerHTML = '<div></div>';\n/**\n * the workspace name\n * @returns {Promise<boolean>}\n */\nconst next = '<div></div>';\n");
  assertPlainLabels("// Merchant workspace handoff\nconst layout = '<div class=\"courier-workspace-grid\">Deliveries</div>';\n");
  for (const source of [
    "root.innerHTML = '<h1>MERCHANT WORKSPACE</h1>';",
    'root.innerHTML = `<p>Your workspace.\nManage your deliveries.</p>`;',
    'root.innerHTML = `<p>Your account\'s workspace</p>`;',
    'root.innerHTML = `<nav aria-label="Courier workspace">Deliveries</nav>`;',
    "document.title = 'Courier workspace | GOKEYA';",
    "setPage(html, { title: 'Courier workspace | GOKEYA' });",
    "throw new Error('This workspace is closed.');",
  ]) assert.throws(() => assertPlainLabels(source), assert.AssertionError);
});

for (const name of ['app.js', 'courier-portal.js', 'courier-api.js', 'admin-dashboard.js',
  'admin-delivery.js', 'admin-risk.js', 'admin-location.js', 'product-review.js', 'promotions.js', 'referrals.js']) {
  test(`${name}: visible labels use plain page/dashboard wording`, () => {
    const text = readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');
    assertPlainLabels(text);
  });
}
test('native merchant headings use dashboard/store wording', () => {
  const text = readFileSync(new URL('../lib/features/merchant/presentation/merchant_dashboard_page.dart', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /'[^'\n]*\bworkspace\b[^'\n]*'/i);
});
test('existing technical courier API and layout identifiers are preserved', () => {
  const portal = readFileSync(new URL('../web/courier-portal.js', import.meta.url), 'utf8');
  const api = readFileSync(new URL('../web/courier-api.js', import.meta.url), 'utf8');
  assert.match(portal, /api\.rpc\('courier_get_workspace'\)/);
  assert.match(portal, /class="courier-workspace-grid"/);
  assert.match(api, /export function courierWorkspaceResult\(value\)/);
});
