// GOKEYA payment provider layer: money.
//
// Every amount in the payment layer is an integer in the minor unit. The
// only place a decimal may appear is the moment an amount is handed to a
// provider that documents a decimal amount, and that value is derived from
// the integer, never the other way round.
//
// The minor unit exponent comes from the database setting
// public.gokeya_financial_settings -> 'currency', so a new currency is a
// configuration change and not a code change.

import { CheckoutError } from './types.ts'

/**
 * The currencies GOKEYA can settle in, with their minor unit exponent.
 * This mirrors the 'currency' financial setting. The database remains the
 * source of truth: the checkout reads the setting and refuses anything
 * that is not listed there.
 */
export const DEFAULT_MINOR_UNIT_EXPONENTS: Record<string, number> = {
  NGN: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
}

export function minorUnitExponent(
  currency: string,
  exponents: Record<string, number> = DEFAULT_MINOR_UNIT_EXPONENTS,
): number {
  const exponent = exponents[currency.toUpperCase()]
  if (exponent === undefined) {
    throw new CheckoutError(
      'This currency is not available for checkout yet.',
      400,
      'currency_not_supported',
    )
  }
  return exponent
}

/**
 * Turns an integer minor-unit amount into the major-unit number a provider
 * expects. The result is exact: an amount that cannot be expressed in the
 * major unit is refused rather than rounded.
 */
export function toMajorUnits(
  amountMinor: number,
  currency: string,
  exponents: Record<string, number> = DEFAULT_MINOR_UNIT_EXPONENTS,
): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new CheckoutError('The amount is not valid.', 400, 'amount_not_valid')
  }
  const exponent = minorUnitExponent(currency, exponents)
  const divisor = 10 ** exponent
  if (amountMinor % divisor !== 0) {
    throw new CheckoutError(
      'This checkout supports whole-unit totals only. Adjust an item price and try again.',
      400,
      'amount_not_whole',
    )
  }
  return amountMinor / divisor
}

/**
 * Turns a provider's major-unit amount back into the integer minor unit.
 * The provider value is rounded to the nearest minor unit, and the caller
 * compares it with what GOKEYA recorded. A difference is a mismatch and is
 * never silently accepted.
 */
export function fromMajorUnits(
  amountMajor: number,
  currency: string,
  exponents: Record<string, number> = DEFAULT_MINOR_UNIT_EXPONENTS,
): number {
  if (!Number.isFinite(amountMajor)) {
    throw new CheckoutError('The provider reported an amount that is not valid.', 502)
  }
  const exponent = minorUnitExponent(currency, exponents)
  return Math.round(amountMajor * 10 ** exponent)
}

/** The sum of integer minor-unit amounts. */
export function sumMinorUnits(amounts: number[]): number {
  let total = 0
  for (const amount of amounts) {
    if (!Number.isSafeInteger(amount)) {
      throw new CheckoutError('The amount is not valid.', 400, 'amount_not_valid')
    }
    total += amount
    if (!Number.isSafeInteger(total)) {
      throw new CheckoutError('The amount is too large.', 400, 'amount_too_large')
    }
  }
  return total
}
