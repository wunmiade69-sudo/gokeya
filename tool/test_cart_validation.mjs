#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const code = readFileSync(new URL('../web/cart-validation.js', import.meta.url), 'utf8');
const { cartUnitPrice } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

for (const price of [0, 100, 1000000, Number.MAX_SAFE_INTEGER]) {
  test(`explicit integer price ${price} is preserved without surcharge/discount`, () => {
    assert.equal(cartUnitPrice({ price_kobo: price }), price);
    assert.equal(cartUnitPrice({ price_kobo: price, sale_price_kobo: null }), price);
  });
}

for (const price of [undefined, null, '', '100', NaN, Infinity, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
  test(`invalid base price ${String(price)} cannot be displayed as free`, () => {
    assert.throws(() => cartUnitPrice({ price_kobo: price }), error => error.code === 'cart_price_unavailable');
  });
}
<<<<<<< HEAD

test('an explicit sale price including zero is retained; an invalid sale price never falls back', () => {
  assert.equal(cartUnitPrice({ price_kobo: 1000000, sale_price_kobo: 900000 }), 900000);
  assert.equal(cartUnitPrice({ price_kobo: 100, sale_price_kobo: 0 }), 0);
  for (const value of ['', '50', -1, 0.2]) assert.throws(() => cartUnitPrice({ price_kobo: 100, sale_price_kobo: value }));
});

const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const start = app.indexOf('async function loadCartStore()');
const end = app.indexOf('\nlet cartRenderId', start);
assert.ok(start > 0 && end > start);

function cartHarness(products) {
  const original = { merchantId: 'fixture-merchant', storeSlug: 'fixture-store', items: [{ productId: 'fixture-product', quantity: 2 }] };
  let saves = 0;
  const state = { cart: original };
  const context = vm.createContext({ state, Map, Error, cartUnitPrice, saveCart: () => saves++, fetchStore: async () => ({ merchant_id: 'fixture-merchant', products }) });
  vm.runInContext(app.slice(start, end), context);
  return { state, original, saves: () => saves, load: () => context.loadCartStore() };
}

test('actual bag loader rejects a missing price before modifying/persisting the saved bag', async () => {
  const h = cartHarness([{ product_id: 'fixture-product', stock_status: 'in_stock' }]);
  const before = JSON.stringify(h.state.cart);
  await assert.rejects(h.load(), error => error.code === 'cart_price_unavailable');
  assert.equal(h.state.cart, h.original);
  assert.equal(JSON.stringify(h.state.cart), before);
  assert.equal(h.saves(), 0);
});

test('actual bag loader preserves good prices and existing sold-out removal behavior', async () => {
  const h = cartHarness([{ product_id: 'fixture-product', stock_status: 'in_stock', price_kobo: 1000000 }]);
  assert.ok(await h.load()); assert.equal(h.saves(), 1); assert.equal(h.state.cart.items[0].quantity, 2);
  const soldOut = cartHarness([{ product_id: 'fixture-product', stock_status: 'out_of_stock' }]);
  assert.equal(await soldOut.load(), null); assert.equal(soldOut.state.cart, null); assert.equal(soldOut.saves(), 1);
});
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
