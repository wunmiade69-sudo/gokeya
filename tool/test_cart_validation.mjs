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
