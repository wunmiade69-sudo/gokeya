# Customer commerce validation checklist

1. An approved merchant has a non-empty unique `store_slug`.
2. `/store/<slug>` loads without authentication and shows only active products from that approved merchant.
3. A product from another merchant cannot be added to the current cart.
4. Cart totals use integer kobo and match server-side product prices.
5. Customer email is required for Flutterwave receipts. Delivery requires address, State, and LGA; pickup does not require a delivery address.
6. Checkout creates a `pending_payment` order and a pending Flutterwave payment intent through the Edge Function.
7. The Flutterwave secret is absent from the Flutter bundle and app logs.
8. A valid webhook changes the payment intent to `successful` and the order to `paid` exactly once.
9. Invalid webhook hashes are rejected.
10. Failed or cancelled payment does not mark the order paid.
