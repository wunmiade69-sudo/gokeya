// GOKEYA: create-payment.
//
// The provider-independent checkout. The customer chooses the payment
// method; this function decides which provider can serve it, checks that
// the provider is allowed to be used, and runs the checkout.
//
// What this function refuses:
//   * a request with no signed-in customer;
//   * a request with no Turnstile verification;
//   * a request from an origin that is not the public origin;
//   * a provider that is disabled, that is not in sandbox mode, or whose
//     "initiate payment" capability has not been confirmed;
//   * a currency GOKEYA cannot settle in (there is no silent conversion);
//   * a repeated request with the same checkout attempt id (it returns the
//     first result instead of charging again).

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
    return await handleCheckoutRequest(request, body, {})
  } catch (error) {
    return errorResponse(error)
  }
})
