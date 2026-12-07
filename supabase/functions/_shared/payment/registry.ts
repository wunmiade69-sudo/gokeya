// GOKEYA payment provider layer: the provider registry.
//
// The rest of GOKEYA never names a provider directly. It asks the registry
// for a provider by name and talks to the shared PaymentProvider
// interface. Adding a provider means adding one file and one registry
// entry; it never means changing the checkout.

import { FlutterwaveProvider } from './flutterwave.ts'
import { PaystackProvider } from './paystack.ts'
import { PaymentProvider, ProviderName } from './types.ts'

const PROVIDERS: Record<ProviderName, PaymentProvider> = {
  flutterwave: new FlutterwaveProvider(),
  paystack: new PaystackProvider(),
}

export function isProviderName(value: string): value is ProviderName {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, value)
}

export function getPaymentProvider(name: string): PaymentProvider | null {
  if (!isProviderName(name)) return null
  return PROVIDERS[name]
}

export function listPaymentProviders(): PaymentProvider[] {
  return Object.values(PROVIDERS)
}

export function providerNames(): ProviderName[] {
  return Object.keys(PROVIDERS) as ProviderName[]
}
