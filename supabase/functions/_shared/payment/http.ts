// GOKEYA payment provider layer: the HTTP, authentication and security
// helpers every payment Edge Function uses.
//
// The rules this file enforces:
//   * a checkout ALWAYS needs a signed-in customer. The account comes from
//     the session token, never from the request body;
//   * a checkout ALWAYS needs the Cloudflare Turnstile verification. A
//     request with no Origin header does not skip it;
//   * when an Origin header IS present it must match the public origin, so
//     a page on another site cannot drive a checkout;
//   * secrets stay on the server. Nothing here ever returns a secret to
//     the browser.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { AuthenticationError, CheckoutError, SecurityError } from './types.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
}

export function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

export function optionalEnv(name: string): string {
  return Deno.env.get(name)?.trim() ?? ''
}

export interface CustomerSession {
  user_id: string
  email: string | null
}

/**
 * The customer must be signed in. The account is taken from the verified
 * session token, so a caller cannot pay for somebody else's account or
 * claim somebody else's order by putting an id in the body.
 */
export async function requireCustomerSession(request: Request): Promise<CustomerSession> {
  const authorization = request.headers.get('authorization')
  if (!authorization) {
    throw new AuthenticationError('Sign in to complete this payment.')
  }

  const client = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data, error } = await client.auth.getUser()
  if (error || !data?.user) {
    throw new AuthenticationError('Your session has expired. Please sign in again.')
  }

  return { user_id: data.user.id, email: data.user.email ?? null }
}

/**
 * The Turnstile check is mandatory. There is no path through the checkout
 * that skips it, including a request that carries no Origin header.
 *
 * The Origin header, when it is present, must match the public origin.
 * A native client does not send one; it still has to pass the Turnstile
 * check, because the token is bound to GOKEYA's hostname and to the
 * 'checkout' action.
 */
export async function verifyCheckoutSecurity(
  request: Request,
  turnstileToken: string | null | undefined,
): Promise<void> {
  const token = turnstileToken?.trim()
  if (!token || token.length < 20 || token.length > 4096) {
    throw new SecurityError('Complete the secure checkout verification and try again.')
  }

  const publicOrigin = requiredEnv('PUBLIC_WEB_ORIGIN')
  let expectedUrl: URL
  try {
    expectedUrl = new URL(publicOrigin)
  } catch {
    throw new Error('Server configuration is incomplete (PUBLIC_WEB_ORIGIN).')
  }
  if (expectedUrl.protocol !== 'https:') {
    throw new Error('Server configuration is incomplete (PUBLIC_WEB_ORIGIN).')
  }

  const origin = request.headers.get('origin')
  if (origin) {
    let actualOrigin: string
    try {
      actualOrigin = new URL(origin).origin
    } catch {
      throw new SecurityError('This checkout origin is not authorized.')
    }
    if (actualOrigin !== expectedUrl.origin) {
      throw new SecurityError('This checkout origin is not authorized.')
    }
  }

  const secret = requiredEnv('TURNSTILE_SECRET_KEY')
  const form = new URLSearchParams({ secret, response: token })
  const remoteIp = request.headers.get('cf-connecting-ip')
  if (remoteIp) form.set('remoteip', remoteIp)

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  })

  const result = await response.json().catch(() => ({})) as {
    success?: boolean
    action?: string
    hostname?: string
    'error-codes'?: string[]
  }

  const expectedHostname =
    optionalEnv('TURNSTILE_EXPECTED_HOSTNAME') || expectedUrl.hostname

  if (
    !response.ok ||
    result.success !== true ||
    result.action !== 'checkout' ||
    result.hostname !== expectedHostname
  ) {
    throw new SecurityError('Secure checkout verification failed. Refresh the page and try again.')
  }
}

/**
 * Turns anything thrown inside an Edge Function into a safe response. The
 * message is written for the customer and never leaks a stack trace, a
 * secret or a database detail.
 */
export function errorResponse(error: unknown): Response {
  if (error instanceof AuthenticationError) {
    return jsonResponse({ error: error.message, code: 'not_signed_in' }, error.status)
  }
  if (error instanceof SecurityError) {
    return jsonResponse({ error: error.message, code: 'security_check_failed' }, error.status)
  }
  if (error instanceof CheckoutError) {
    return jsonResponse({ error: error.message, code: error.code }, error.status)
  }
  if (error instanceof Error && error.name === 'CapabilityError') {
    return jsonResponse(
      { error: 'This payment method is not available yet. Please choose another one.', code: 'provider_unavailable' },
      503,
    )
  }
  console.error('Payment request failed', error instanceof Error ? error.message : 'unknown error')
  return jsonResponse(
    { error: 'We could not complete this payment right now. Please try again.', code: 'payment_failed' },
    500,
  )
}
