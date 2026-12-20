// Independently authored price-presence validation inspired by Medusa's
// validate-line-item-prices step (pinned source/attribution in report 39).
// This is display safety, not pricing/stock/commission authority: checkout
// still reads and validates the current products and amounts on the server.
export function cartUnitPrice(product) {
  const price = product?.sale_price_kobo ?? product?.price_kobo;
  // Do not turn a missing/null/empty price into a fictitious free item.
  // An explicit numeric zero remains valid; all amounts are integer kobo.
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price < 0) {
    const error = new Error('A product price could not be checked. Refresh your bag and try again.');
    error.code = 'cart_price_unavailable';
    throw error;
  }
  return price;
}
