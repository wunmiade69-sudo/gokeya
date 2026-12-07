// GOKEYA payment provider layer: shared types.
//
// The rules this file encodes:
//   * every amount is an integer in the minor unit (kobo for NGN). There is
//     no floating point money anywhere in the payment layer;
//   * the transaction currency and the settlement currency are always both
//     present. A conversion is never silent: the rate is recorded;
//   * a provider capability is only ever one of confirmed, unsupported or
//     awaiting_verification. Nothing is assumed.

export type ProviderName = 'flutterwave' | 'paystack'

export type CapabilityStatus = 'confirmed' | 'unsupported' | 'awaiting_verification'

export type CapabilityName =
  | 'initiate_payment'
  | 'verify_payment'
  | 'webhook'
  | 'refund_full'
  | 'refund_partial'
  | 'chargeback_dispute'
  | 'multi_currency'
  | 'merchant_payout'
  | 'settlement_hold'
  | 'split_settlement'
  | 'merchant_subaccount'
  | 'delayed_payout'
  | 'payout_status'
  | 'fx_conversion'

export const CAPABILITY_NAMES: CapabilityName[] = [
  'initiate_payment',
  'verify_payment',
  'webhook',
  'refund_full',
  'refund_partial',
  'chargeback_dispute',
  'multi_currency',
  'merchant_payout',
  'settlement_hold',
  'split_settlement',
  'merchant_subaccount',
  'delayed_payout',
  'payout_status',
  'fx_conversion',
]

export interface CapabilityRow {
  provider: string
  capability: string
  status: CapabilityStatus
  detail?: string | null
  evidence?: string | null
  evidence_url?: string | null
  checked_at?: string | null
}

export interface Money {
  /** Integer amount in the minor unit of the currency. */
  amount_kobo: number
  /** ISO 4217 currency code. */
  currency: string
}

export interface PaymentCustomer {
  name: string
  email: string
  phone: string
}

export interface InitiatePaymentInput {
  /** The provider's own reference for this attempt. It must be unique. */
  transaction_reference: string
  /** The amount charged, in the minor unit of the transaction currency. */
  amount_kobo: number
  /** The currency the customer is charged in. */
  currency: string
  customer: PaymentCustomer
  description: string
  title: string
  redirect_url: string
  metadata: Record<string, string>
}

export interface InitiatePaymentResult {
  provider_reference: string
  provider_transaction_id: number | null
  payment_link: string
  provider_payload: unknown
}

export type VerifiedPaymentStatus =
  | 'successful'
  | 'failed'
  | 'pending'
  | 'cancelled'
  | 'expired'

export interface VerifyPaymentInput {
  provider_reference: string
  provider_transaction_id: number | null
}

export interface VerifiedPayment {
  provider_reference: string
  provider_transaction_id: number | null
  status: VerifiedPaymentStatus
  /** The amount the provider says was charged, in the minor unit. */
  amount_kobo: number
  currency: string
  /** The fee the provider actually charged, in the minor unit. Zero until
   *  the provider reports it. Never an estimate. */
  provider_fee_kobo: number
  raw: unknown
}

export interface RefundPaymentInput {
  provider_transaction_id: number
  amount_kobo: number
  currency: string
  reason: string
}

export interface RefundPaymentResult {
  provider_refund_id: string
  /** True only when the provider says the refund is final. */
  is_final: boolean
  provider_status: string
  provider_payload: unknown
}

/**
 * The contract every payment provider adapter implements. The rest of
 * GOKEYA never talks to a provider directly: it talks to this interface.
 */
export interface PaymentProvider {
  readonly name: ProviderName
  readonly displayName: string
  /** True when the provider needs the amount in whole major units. */
  readonly requiresWholeMajorUnits: boolean
  /** The currencies the provider can charge in, as ISO codes. */
  readonly supportedCurrencies: string[]
  /** The countries the provider can charge customers in, as ISO codes. */
  readonly supportedCountries: string[]

  initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentResult>
  verifyPayment(input: VerifyPaymentInput): Promise<VerifiedPayment>
  refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult>
}

/** A checkout problem that is the customer's to fix. */
export class CheckoutError extends Error {
  readonly status: number
  readonly code: string

  constructor(message: string, status = 400, code = 'checkout_error') {
    super(message)
    this.name = 'CheckoutError'
    this.status = status
    this.code = code
  }
}

/** The caller is not signed in, or the session is not usable. */
export class AuthenticationError extends Error {
  readonly status = 401

  constructor(message = 'Sign in to complete this payment.') {
    super(message)
    this.name = 'AuthenticationError'
  }
}

/** The browser or the native client did not pass the security check. */
export class SecurityError extends Error {
  readonly status = 400

  constructor(message = 'Complete the secure checkout verification and try again.') {
    super(message)
    this.name = 'SecurityError'
  }
}

/**
 * A provider capability that has not been confirmed. The operation is
 * refused rather than attempted, because guessing what a provider supports
 * is how a marketplace loses money.
 */
export class CapabilityError extends Error {
  readonly status = 503
  readonly provider: string
  readonly capability: string

  constructor(provider: string, capability: string, detail?: string | null) {
    super(
      `${provider} cannot be used for this operation yet: the "${capability}" capability is not confirmed.` +
        (detail ? ` ${detail}` : ''),
    )
    this.name = 'CapabilityError'
    this.provider = provider
    this.capability = capability
  }
}
