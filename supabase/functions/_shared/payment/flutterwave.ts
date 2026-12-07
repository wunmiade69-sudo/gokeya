// GOKEYA payment provider layer: the Flutterwave adapter.
//
// Evidence for every claim this adapter makes is recorded in
// public.provider_capabilities. The adapter itself refuses to run an
// operation whose capability has not been confirmed.
//
// What is confirmed (see the capability table and its evidence links):
//   * POST /v3/payments creates a hosted checkout and returns a link;
//   * GET  /v3/transactions/{id}/verify returns the transaction;
//   * POST /v3/transactions/{id}/refund refunds all or part of a capture;
//   * a webhook is authenticated with the verif-hash header.
//
// What is NOT confirmed, and is therefore refused:
//   * split settlement for a marketplace;
//   * merchant sub-accounts;
//   * a settlement hold of the length GOKEYA needs;
//   * the exact payout-status contract;
//   * foreign-currency settlement for a Nigerian store.
//
// The Flutterwave Merchant Service Agreement is a single-merchant agency
// model with a rolling reserve, so GOKEYA never claims that a store has
// been paid until a provider-approved marketplace arrangement exists.

import {
  fromMajorUnits,
  minorUnitExponent,
  toMajorUnits,
} from './money.ts'
import {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  RefundPaymentInput,
  RefundPaymentResult,
  VerifiedPayment,
  VerifiedPaymentStatus,
  VerifyPaymentInput,
} from './types.ts'

const FLUTTERWAVE_API_BASE = 'https://api.flutterwave.com/v3'
const FLUTTERWAVE_CURRENCIES = ['NGN', 'USD', 'EUR', 'GBP']
const PROVIDER_TIMEOUT_MS = 20_000

/** The provider statuses that mean the money has actually moved. */
const FINAL_REFUND_STATUSES = new Set([
  'completed-bank-transfer',
  'completed-momo',
  'completed-mpgs',
  'completed-offline',
  'completed-preauth',
])
// v3's bare "completed" means initiated, pending disbursement, NOT returned
// funds. Unknown/failure statuses must not be reported as an accepted refund.
const PENDING_REFUND_STATUSES = new Set([
  'completed',
  'pending-bank-transfer',
  'pending-momo',
  'pending-mpgs',
  'processing',
])

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

function secretKey(): string {
  return requiredEnv('FLUTTERWAVE_SECRET_KEY')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function currencyCode(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z]{3}$/i.test(value) ||
    !FLUTTERWAVE_CURRENCIES.includes(value.toUpperCase())) {
    throw new Error('The payment currency is not supported.')
  }
  return value.toUpperCase()
}

function reference(value: unknown): string {
  if (typeof value !== 'string' || !value || value.trim() !== value) {
    throw new Error('The payment reference is not valid.')
  }
  return value
}

function transactionId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error('The provider transaction identity is not valid.')
  }
  return value
}

// Some v3 responses encode numeric identifiers/amounts as decimal strings.
// Accept those, but never coerce null, booleans, objects, exponent/hex strings,
// unsafe integers or a missing identity into a usable financial result.
function providerId(value: unknown): number {
  return transactionId(typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value)
}

function providerAmountKobo(value: unknown, currency: string): number {
  const text = typeof value === 'number' || typeof value === 'string' ? String(value) : ''
  const exponent = minorUnitExponent(currency)
  const [major, fraction = ''] = text.split('.')
  if (!/^\d+(?:\.\d+)?$/.test(text) ||
    fraction.replace(/0+$/, '').length > exponent) {
    throw new Error('The provider reported an amount that is not valid.')
  }
  // Parse integer minor units directly. Converting a large decimal to a binary
  // major-unit number first can change even a safe minor-unit total by a kobo.
  const amountKobo = Number(major + fraction.slice(0, exponent).padEnd(exponent, '0'))
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new Error('The provider reported an amount that is not valid.')
  }
  return amountKobo
}

function providerStatus(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('The provider did not report a valid transaction status.')
  }
  return value.trim().toLowerCase()
}

function checkoutLink(value: unknown): string {
  if (typeof value !== 'string' || !value || /[\s\\\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('The payment provider returned an invalid checkout link.')
  }
  const url = new URL(value)
  const host = url.hostname.toLowerCase()
  // Match the existing browser/native trust boundary, including the exact
  // sandbox host independently observed in report 35 (not all dev hosts).
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
    !(host === 'flutterwave.com' || host.endsWith('.flutterwave.com') ||
      host === 'checkout-v2.dev-flutterwave.com')) {
    throw new Error('The payment provider returned an invalid checkout link.')
  }
  return value
}

async function providerRequest(path: string, init: RequestInit, failureMessage: string): Promise<{
  status: 'success'; data: Record<string, unknown>; [key: string]: unknown
}> {
  const signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS)
  const response = await fetch(`${FLUTTERWAVE_API_BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secretKey()}`, 'Content-Type': 'application/json' },
    redirect: 'error',
    signal,
  })
  let payload: unknown
  try {
    // The same deadline covers both response headers and consumption of JSON.
    payload = await response.json()
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error('The payment provider returned an invalid response.')
  }
  if (!response.ok || !isRecord(payload) || payload.status !== 'success' || !isRecord(payload.data)) {
    const detail = isRecord(payload) && typeof payload.message === 'string' ? ` ${payload.message}` : ''
    throw new Error(failureMessage + detail)
  }
  // No automatic retries: a timeout/malformed reply to a POST is an unknown
  // outcome, not evidence that no checkout/refund was created at the provider.
  return payload as { status: 'success'; data: Record<string, unknown>; [key: string]: unknown }
}

function mapPaymentStatus(status: unknown): VerifiedPaymentStatus {
  const value = String(status ?? '').toLowerCase()
  if (value === 'successful') return 'successful'
  if (value === 'failed') return 'failed'
  if (value === 'cancelled') return 'cancelled'
  if (value === 'expired') return 'expired'
  return 'pending'
}

/** Report only the fee fields the provider supplied, without counting aliases twice. */
export function flutterwaveFeeKobo(transaction: {
  app_fee?: unknown; merchant_fee?: unknown; fees?: unknown; commission?: unknown
}, currency: string): number {
  const applicationFee = Number(transaction.app_fee ?? transaction.fees ?? 0)
  const merchantFee = Number(transaction.merchant_fee ?? transaction.commission ?? 0)
  if (!Number.isFinite(applicationFee) || !Number.isFinite(merchantFee) || applicationFee < 0 || merchantFee < 0) {
    throw new Error('The provider reported a fee that is not valid.')
  }
  const feeKobo = fromMajorUnits(applicationFee + merchantFee, currency)
  if (!Number.isSafeInteger(feeKobo)) throw new Error('The provider fee is too large.')
  return feeKobo
}

export class FlutterwaveProvider implements PaymentProvider {
  readonly name = 'flutterwave' as const
  readonly displayName = 'Flutterwave'
  readonly requiresWholeMajorUnits = true
  readonly supportedCurrencies = [...FLUTTERWAVE_CURRENCIES]
  readonly supportedCountries = ['NG']

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    // Flutterwave v3 documents the amount as a whole number in the major
    // unit. The integer minor-unit amount is converted once, here, and a
    // total that cannot be expressed exactly is refused.
    const currency = currencyCode(input.currency)
    const transactionReference = reference(input.transaction_reference)
    const amount = toMajorUnits(input.amount_kobo, currency)
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error('This checkout supports whole-unit totals only. Adjust an item price and try again.')
    }
    if (amount > 2147483647) {
      throw new Error('This order total is too large for the payment provider.')
    }

    const payload = await providerRequest('/payments', {
      method: 'POST',
      body: JSON.stringify({
        tx_ref: transactionReference,
        amount,
        currency,
        redirect_url: input.redirect_url,
        customer: {
          name: input.customer.name,
          email: input.customer.email,
          phonenumber: input.customer.phone,
        },
        customizations: {
          title: input.title,
          description: input.description,
        },
        meta: input.metadata,
      }),
    }, 'The payment provider rejected this checkout.')
    if (payload.data.tx_ref !== undefined && reference(payload.data.tx_ref) !== transactionReference) {
      throw new Error('The provider checkout reference does not match this payment.')
    }

    return {
      provider_reference: transactionReference,
      provider_transaction_id:
        payload.data.id === undefined ? null : providerId(payload.data.id),
      payment_link: checkoutLink(payload.data.link),
      provider_payload: payload,
    }
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifiedPayment> {
    const requestedId = transactionId(input.provider_transaction_id)
    const expectedReference = reference(input.provider_reference)
    const payload = await providerRequest(`/transactions/${requestedId}/verify`, {},
      'The payment could not be verified with the provider.')
    const transaction = payload.data
    const id = providerId(transaction.id)
    const verifiedReference = reference(transaction.tx_ref)
    if (id !== requestedId || verifiedReference !== expectedReference) {
      throw new Error('The verified transaction identity does not match this payment.')
    }
    const currency = currencyCode(transaction.currency)

    return {
      provider_reference: verifiedReference,
      provider_transaction_id: id,
      status: mapPaymentStatus(providerStatus(transaction.status)),
      amount_kobo: providerAmountKobo(transaction.amount, currency),
      currency,
      // The fee the provider actually charged. It stays zero until the
      // provider reports it; it is never an estimate.
      provider_fee_kobo: flutterwaveFeeKobo(transaction, currency),
      raw: payload,
    }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const requestedId = transactionId(input.provider_transaction_id)
    const currency = currencyCode(input.currency)
    const amount = toMajorUnits(input.amount_kobo, currency)
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error('A refund must be a whole amount in the currency of the payment.')
    }
    if (amount > 2147483647) {
      throw new Error('This refund amount is too large for the payment provider.')
    }

    const payload = await providerRequest(
      `/transactions/${requestedId}/refund`,
      {
        method: 'POST',
        body: JSON.stringify({ amount, comments: input.reason }),
      },
      'The payment provider rejected this refund.',
    )
    const refund = payload.data
    const id = providerId(refund.id)
    const captureIds = ['transaction_id', 'tx_id'].filter(key => refund[key] !== undefined)
    if (!captureIds.length || captureIds.some(key => providerId(refund[key]) !== requestedId) ||
      providerAmountKobo(refund.amount_refunded, currency) !== input.amount_kobo ||
      (refund.currency !== undefined && currencyCode(refund.currency) !== currency)) {
      throw new Error('The provider refund does not match this transaction and amount. Reconcile before retrying.')
    }
    const status = providerStatus(refund.status)
    if (!FINAL_REFUND_STATUSES.has(status) && !PENDING_REFUND_STATUSES.has(status)) {
      throw new Error('The provider reported an unconfirmed or failed refund status. Reconcile before retrying.')
    }

    return {
      provider_refund_id: String(id),
      is_final: FINAL_REFUND_STATUSES.has(status),
      provider_status: status,
      provider_payload: payload,
    }
  }
}
