// GOKEYA: create-flutterwave-payment.
//
// The Flutterwave checkout. It is the same checkout engine as
// create-payment, with the provider fixed to Flutterwave, so both entry
// points share one set of money rules, one set of security checks and one
// set of idempotency rules.
//
// This function used to be a single-merchant checkout that trusted the
// browser for the customer account, skipped the security check when the
// request carried no Origin header, redeemed the coupon before the
// payment, had no idempotency, and moved the payment intent and the order
// in two separate writes. Those are fixed in the shared engine:
//   * the customer comes from the session token;
//   * the Turnstile check is always done;
//   * the coupon is redeemed only after the payment has been verified;
//   * the checkout attempt id makes a repeated request safe;
//   * the order, the split and the payment records are created in one
//     transaction.

import {
  CheckoutRequestBody,
  handleCheckoutRequest,
} from '../_shared/payment/checkout.ts'
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/payment/http.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  try {
    const body = await request.json() as CheckoutRequestBody
    return await handleCheckoutRequest(request, body, { providerName: 'flutterwave' })
  } catch (error) {
    return errorResponse(error)
  }
})
