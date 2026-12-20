#!/usr/bin/env node
// Executes the existing merchant header renderer with local DOM/state doubles.
// No backend, credentials, browser or network is used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../merchant-dashboard/app.js', import.meta.url), 'utf8');
const start = source.indexOf('function renderUserMenu()');
const end = source.indexOf('\nfunction navigate(', start);
assert.ok(start > 0 && end > start, 'actual header renderer found');

function harness({ user = null, merchant = null, route = '/login', session = null } = {}) {
  const nodes = new Map(['#user-menu', '#sign-out', '#desktop-nav', '#menu-toggle'].map(id => [id, {
    hidden: false, innerHTML: 'Previous merchant',
  }]));
  const state = { user, merchant, currentRoute: route, session };
  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
  const context = vm.createContext({ state, $: selector => nodes.get(selector), escapeHtml,
    VERIFICATION_LABELS: { approved: 'Approved', suspended: 'Suspended' } });
  vm.runInContext(source.slice(start, end), context);
  return { nodes, state, render: () => context.renderUserMenu() };
}

const user = { id: 'synthetic-user' };
const merchant = { display_name: 'Synthetic shop', verification_status: 'approved' };

test('guest header hides merchant controls and removes stale merchant identity', () => {
  const h = harness(); h.render();
  for (const id of ['#user-menu', '#sign-out', '#desktop-nav', '#menu-toggle']) {
    assert.equal(h.nodes.get(id).hidden, true, id);
  }
  assert.equal(h.nodes.get('#user-menu').innerHTML, '');
});

test('a stored token alone does not display signed-in header controls', () => {
  const h = harness({ session: { access_token: 'synthetic-unverified-token' } }); h.render();
  assert.equal(h.nodes.get('#sign-out').hidden, true);
  assert.equal(h.nodes.get('#menu-toggle').hidden, true);
});

test('signed-in merchant keeps identity, sign-out and dashboard navigation', () => {
  const h = harness({ user, merchant, route: '/settings' }); h.render();
  for (const id of ['#user-menu', '#sign-out', '#desktop-nav', '#menu-toggle']) {
    assert.equal(h.nodes.get(id).hidden, false, id);
  }
  assert.match(h.nodes.get('#user-menu').innerHTML, /Synthetic shop/);
});

test('signed-in account without merchant profile can sign out but has no merchant navigation', () => {
  const h = harness({ user }); h.render();
  assert.equal(h.nodes.get('#sign-out').hidden, false);
  assert.equal(h.nodes.get('#menu-toggle').hidden, true);
  assert.equal(h.nodes.get('#desktop-nav').hidden, true);
  assert.equal(h.nodes.get('#user-menu').innerHTML, '');
});

test('login route hides merchant navigation without trapping a signed-in account', () => {
  const h = harness({ user, merchant }); h.render();
  assert.equal(h.nodes.get('#sign-out').hidden, false);
  assert.equal(h.nodes.get('#menu-toggle').hidden, true);
  assert.equal(h.nodes.get('#desktop-nav').hidden, true);
});

test('sign-out transition clears the previous identity and hides controls', () => {
  const h = harness({ user, merchant, route: '/settings' }); h.render();
  h.state.user = null; h.state.merchant = null; h.state.currentRoute = '/login'; h.render();
  assert.equal(h.nodes.get('#user-menu').innerHTML, '');
  assert.equal(h.nodes.get('#user-menu').hidden, true);
  assert.equal(h.nodes.get('#sign-out').hidden, true);
  assert.equal(h.nodes.get('#desktop-nav').hidden, true);
  assert.equal(h.nodes.get('#menu-toggle').hidden, true);
});

test('initial HTML hides account controls before configuration/auth checks complete', () => {
  const html = readFileSync(new URL('../merchant-dashboard/index.html', import.meta.url), 'utf8');
  for (const id of ['user-menu', 'sign-out', 'desktop-nav', 'menu-toggle']) {
    assert.match(html, new RegExp(`<[^>]+id="${id}"[^>]*\\bhidden(?:[\\s>])`), id);
  }
});
