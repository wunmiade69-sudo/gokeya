// GOKEYA payment provider layer: the capability registry.
//
// The database table public.provider_capabilities is the source of truth.
// This module is the guard that reads it and refuses an operation whose
// capability has not been confirmed.
//
// A capability is only ever:
//   'confirmed'             the provider documents it and GOKEYA has checked;
//   'unsupported'           the provider documents that it does not do it;
//   'awaiting_verification' nobody has confirmed it either way.
//
// There is no fourth value and no default of "probably works".

import {
  CapabilityError,
  CapabilityName,
  CapabilityRow,
  CapabilityStatus,
} from './types.ts'

/**
 * The capabilities that must be confirmed before each operation is
 * allowed to run.
 */
export const OPERATION_CAPABILITIES: Record<string, CapabilityName> = {
  initiate: 'initiate_payment',
  verify: 'verify_payment',
  refund_full: 'refund_full',
  refund_partial: 'refund_partial',
}

export function capabilityStatus(
  rows: CapabilityRow[],
  provider: string,
  capability: CapabilityName,
): CapabilityStatus {
  const row = rows.find(
    (candidate) =>
      candidate.provider === provider && candidate.capability === capability,
  )
  // An unknown capability is treated as unverified. It is never assumed.
  return row?.status ?? 'awaiting_verification'
}

export function capabilityDetail(
  rows: CapabilityRow[],
  provider: string,
  capability: CapabilityName,
): string | null {
  const row = rows.find(
    (candidate) =>
      candidate.provider === provider && candidate.capability === capability,
  )
  return row?.detail ?? null
}

/**
 * Throws when the capability is not confirmed. This is the only way a
 * provider operation is allowed to start.
 */
export function requireConfirmedCapability(
  rows: CapabilityRow[],
  provider: string,
  capability: CapabilityName,
): void {
  const status = capabilityStatus(rows, provider, capability)
  if (status === 'confirmed') return

  throw new CapabilityError(
    provider,
    capability,
    status === 'unsupported'
      ? 'The provider documents that this is not available.'
      : 'The capability has not been confirmed yet, so GOKEYA refuses to use it.',
  )
}

/**
 * The capabilities that are only confirmed for some operations. The
 * checkout uses this to refuse a provider whose marketplace features are
 * still unverified, instead of quietly settling a single-merchant order
 * and pretending it was split.
 */
export function requireConfirmedCapabilities(
  rows: CapabilityRow[],
  provider: string,
  capabilities: CapabilityName[],
): void {
  for (const capability of capabilities) {
    requireConfirmedCapability(rows, provider, capability)
  }
}
