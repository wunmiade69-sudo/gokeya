// GOKEYA payment provider layer: the Paystack adapter.
//
// THIS ADAPTER DOES NOT WORK, ON PURPOSE.
//
// The Paystack documentation could not be read from the build environment:
// paystack.com returned HTTP 403 and the developer documentation was not
// reachable. Every Paystack capability in public.provider_capabilities is
// therefore 'awaiting_verification'.
//
// This file exists so that adding Paystack later is a matter of filling in
// the contract, and so that nothing in GOKEYA can accidentally treat
// Paystack as a working provider. Every method refuses.
//
// The moment the owner supplies the documentation and the capabilities are
// confirmed in the database, the bodies below are filled in and the
// capability guard in the checkout lets the provider through.

import {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentProvider,
  RefundPaymentInput,
  RefundPaymentResult,
  VerifiedPayment,
  VerifyPaymentInput,
} from './types.ts'

const REFUSAL =
  'Paystack is not available: none of its capabilities have been verified yet, so GOKEYA refuses to use it.'

export class PaystackProvider implements PaymentProvider {
  readonly name = 'paystack' as const
  readonly displayName = 'Paystack'
  readonly requiresWholeMajorUnits = true
  // Nothing is claimed. An empty list means the provider is offered to
  // nobody, which is the honest answer.
  readonly supportedCurrencies: string[] = []
  readonly supportedCountries: string[] = []

  async initiatePayment(_input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    throw new Error(REFUSAL)
  }

  async verifyPayment(_input: VerifyPaymentInput): Promise<VerifiedPayment> {
    throw new Error(REFUSAL)
  }

  async refundPayment(_input: RefundPaymentInput): Promise<RefundPaymentResult> {
    throw new Error(REFUSAL)
  }
}
