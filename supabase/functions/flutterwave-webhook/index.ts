// GOKEYA: the Flutterwave webhook.
//
// The webhook and scheduled reconciliation share the atomic database payment
// application. The webhook is written defensively:
//
//   * the verif-hash header is compared in constant time;
//   * the event is CLAIMED before it is processed and only marked as
//     processed once the processing succeeded. A replay is ignored, and a
//     crash in the middle leaves the event free to be delivered again;
//   * the transaction is verified with the provider independently. The
//     webhook payload is never believed on its own;
//   * the amount and the currency must match what GOKEYA recorded. A
//     difference is recorded as a mismatch and never silently accepted;
//   * the payment intent and the order move together, in one transaction;
//   * the coupon is redeemed in that same transaction, so a customer who
//     never pays never loses the voucher.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { flutterwaveFeeKobo } from '../_shared/payment/flutterwave.ts'

function safeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a)
  const right = new TextEncoder().encode(b)
  if (left.length !== right.length) return false
  let difference = 0
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i]
  return difference === 0
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

async function hashPayload(payload: unknown): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(JSON.stringify(payload))
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const admin = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'))
  let compositeKey = ''

  try {
    const secretHash = requiredEnv('FLUTTERWAVE_WEBHOOK_HASH')
    const suppliedHash = request.headers.get('verif-hash') ?? ''
    if (!safeEqual(secretHash, suppliedHash)) return new Response('Unauthorized', { status: 401 })

    const rawPayload = await request.text()
    const payload = JSON.parse(rawPayload)
    const transaction = payload?.data ?? payload?.event?.data ?? {}
    const eventType = payload?.event ?? payload?.type ?? 'unknown'

    const transactionId = Number(transaction?.id)
    const txRef = String(transaction?.tx_ref ?? '').trim().toUpperCase()
    const referenceMatch = /^PAXI-([A-F0-9]{18})$/.exec(txRef)

    if (!Number.isSafeInteger(transactionId) || transactionId <= 0 || !referenceMatch) {
      return new Response('ok', { status: 200 })
    }

    compositeKey = `${transactionId}:${eventType}:${transaction?.status ?? 'unknown'}`
    const payloadHash = await hashPayload(payload)

    // --- Claim the event ---------------------------------------------------
    const { data: claim, error: claimError } = await admin.rpc('claim_webhook_event', {
      p_provider: 'flutterwave',
      p_provider_event_id: compositeKey,
      p_provider_transaction_id: transactionId,
      p_event_type: String(eventType),
      p_payload_hash: payloadHash,
      p_payload: payload,
    })
    if (claimError) throw claimError

    const claimState = String(claim ?? '')
    if (claimState === 'processed') {
      console.log('Duplicate webhook event ignored', compositeKey)
      return new Response('ok', { status: 200 })
    }
    if (claimState === 'in_progress') {
      console.log('Webhook event is already being processed', compositeKey)
      return new Response('ok', { status: 200 })
    }
    if (claimState !== 'claimed') {
      return new Response('ok', { status: 200 })
    }

    const releaseClaim = async () => {
      const { error } = await admin.rpc('release_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      if (error) console.error('Could not release the webhook claim', compositeKey, error.message)
    }

    const { data: order, error: orderError } = await admin
      .from('orders')
      .select('order_id,status,public_reference,total_kobo,currency,customer_user_id')
      .eq('public_reference', referenceMatch[1])
      .maybeSingle()
    if (orderError) throw orderError
    if (!order) {
      // The order does not exist. The event is finished: there is nothing
      // to apply and nothing that can arrive later.
      await admin.rpc('complete_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      return new Response('ok', { status: 200 })
    }
    if (transaction?.meta?.order_id && transaction.meta.order_id !== order.order_id) {
      console.error('Flutterwave webhook order metadata mismatch', order.public_reference)
      await admin.rpc('complete_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      return new Response('ok', { status: 200 })
    }

    // The intent for this order. An order can have more than one attempt,
    // so the newest intent that matches the transaction is used.
    const { data: intent, error: intentError } = await admin
      .from('payment_intents')
      .select('payment_intent_id,order_id,status,amount_kobo,currency,provider_transaction_id')
      .eq('order_id', order.order_id)
      .eq('provider', 'flutterwave')
      .order('created_at', { ascending: false })
      .limit(5)
    if (intentError) throw intentError

    const candidates = (intent ?? []) as Array<{
      payment_intent_id: string
      order_id: string
      status: string
      amount_kobo: number
      currency: string
      provider_transaction_id: number | null
    }>

    const matched =
      candidates.find((row) => Number(row.provider_transaction_id) === transactionId) ??
      candidates.find((row) => row.provider_transaction_id == null &&
        (row.status === 'created' || row.status === 'pending'))

    if (!matched) {
      await admin.rpc('complete_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      return new Response('ok', { status: 200 })
    }
    if (matched.status === 'successful' || matched.status === 'refunded') {
      await admin.rpc('complete_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      return new Response('ok', { status: 200 })
    }

    // --- Verify the transaction with the provider ---------------------------
    const verificationResponse = await fetch(
      `https://api.flutterwave.com/v3/transactions/${transactionId}/verify`,
      {
        headers: { Authorization: `Bearer ${requiredEnv('FLUTTERWAVE_SECRET_KEY')}` },
        redirect: 'error', signal: AbortSignal.timeout(20000),
      },
    )
    const verificationPayload = await verificationResponse.json()
    const verified = verificationPayload?.data
    const expectedTxRef = `PAXI-${order.public_reference}`
    const verifiedAmountKobo = verified
      ? Math.round(Number(verified.amount) * 100)
      : Number.NaN
    const matches =
      verificationResponse.ok &&
      verificationPayload.status === 'success' &&
      verified &&
      Number(verified.id) === transactionId &&
      verified.tx_ref === expectedTxRef &&
      verified.currency === matched.currency &&
      matched.currency === order.currency &&
      Number(matched.amount_kobo) === Number(order.total_kobo) &&
      Number.isSafeInteger(verifiedAmountKobo) &&
      verifiedAmountKobo === Number(matched.amount_kobo)

    if (!matches) {
      // The provider does not agree with what GOKEYA recorded. The
      // disagreement is recorded for review; nothing is guessed.
      await admin.rpc('apply_verified_payment', {
        p_payment_intent_id: matched.payment_intent_id,
        p_status: matched.status === 'successful' ? 'successful' : 'pending',
        p_provider_reference: String(transactionId),
        p_provider_transaction_id: transactionId,
        p_reconciliation_status: 'mismatch',
        p_provider_payload: verificationPayload,
      })
      await admin.rpc('complete_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      return new Response('ok', { status: 200 })
    }

    const verifiedStatus =
      verified.status === 'successful'
        ? 'successful'
        : verified.status === 'failed'
          ? 'failed'
          : 'pending'

    // --- Apply the payment and move the order, in one transaction ----------
    const { data: applied, error: applyError } = await admin.rpc('apply_verified_payment', {
      p_payment_intent_id: matched.payment_intent_id,
      p_status: verifiedStatus,
      p_provider_reference: String(verified.id ?? transactionId),
      p_provider_transaction_id: verified.id ?? transactionId,
      p_amount_kobo: verifiedAmountKobo,
      p_currency: String(verified.currency),
      p_provider_fee_kobo: flutterwaveFeeKobo(verified, String(verified.currency)),
      p_reconciliation_status: 'verified',
      p_provider_payload: verificationPayload,
    })
    if (applyError) throw applyError

    const appliedResult = applied as { applied?: boolean; order_status?: string; reason?: string }
    if (appliedResult?.applied === false) {
      console.warn('Flutterwave webhook was not applied', compositeKey, appliedResult.reason)
    }

    if (appliedResult?.applied !== true) {
      await admin.rpc('complete_webhook_event', {
        p_provider: 'flutterwave', p_provider_event_id: compositeKey,
      })
      return new Response('ok', { status: 200 })
    }

    // --- The side effects of a successful payment --------------------------
    if (verifiedStatus === 'successful') {
      const { error: confirmStockError } = await admin.rpc('confirm_stock_reservation', {
        p_order_id: order.order_id,
      })
      if (confirmStockError) console.error('Stock confirmation failed', confirmStockError.message)

      const { data: attributions } = await admin
        .from('referral_attributions')
        .select('attribution_id')
        .eq('order_id', order.order_id)
        .eq('status', 'PENDING')
      if (attributions && attributions.length > 0) {
        for (const attr of attributions) {
          const { error: qualifyError } = await admin.rpc('qualify_referral_attribution', {
            p_attribution_id: attr.attribution_id,
          })
          if (qualifyError) {
            console.error('Referral qualification failed', qualifyError.message)
          }
        }
      }

      const { error: notificationError } = await admin.rpc('enqueue_order_event_notifications', {
        p_order_id: order.order_id,
        p_event_type: 'payment_confirmed',
      })
      if (notificationError) {
        console.error('Payment notification enqueue failed', notificationError.message)
      }
    }

    if (verifiedStatus === 'failed') {
      const { error: releaseError } = await admin.rpc('release_stock_reservation', {
        p_order_id: order.order_id,
      })
      if (releaseError) console.error('Stock release failed', releaseError.message)
    }

    // --- The event is finished ---------------------------------------------
    await admin.rpc('complete_webhook_event', {
      p_provider: 'flutterwave',
      p_provider_event_id: compositeKey,
    })

    return new Response('ok', { status: 200 })
  } catch (error) {
    // The event is NOT marked as processed, so the provider can deliver it
    // again and the payment is never lost because of a temporary failure.
    if (compositeKey) {
      const { error: releaseError } = await admin.rpc('release_webhook_event', {
        p_provider: 'flutterwave',
        p_provider_event_id: compositeKey,
      })
      if (releaseError) console.error('Could not release the webhook claim', releaseError.message)
    }
    console.error('Flutterwave webhook processing failed', error instanceof Error ? error.message : 'unknown error')
    return new Response('Webhook processing failed', { status: 500 })
  }
})
