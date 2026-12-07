import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { flutterwaveFeeKobo } from '../_shared/payment/flutterwave.ts'

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const expectedToken = Deno.env.get('RECONCILIATION_JOB_TOKEN')?.trim()
  if (!expectedToken || request.headers.get('x-reconciliation-token') !== expectedToken) {
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    const admin = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'))
    const flutterwaveSecret = requiredEnv('FLUTTERWAVE_SECRET_KEY')
    const { data: intents, error } = await admin
      .from('payment_intents')
      .select('payment_intent_id,order_id,provider_reference,provider_transaction_id,amount_kobo,currency,status')
      .eq('provider', 'flutterwave')
      .in('status', ['created', 'pending'])
      .order('created_at', { ascending: true })
      .limit(100)
    if (error) return json({ error: 'Could not load pending payment intents.' }, 500)

    const summary = { checked: 0, verified: 0, failed: 0, mismatched: 0, skipped: 0, errors: 0 }
    for (const intent of intents ?? []) {
      summary.checked += 1
      try {
        const { data: order, error: orderError } = await admin
          .from('orders')
          .select('order_id,public_reference,status,currency,total_kobo')
          .eq('order_id', intent.order_id)
          .single()
        if (orderError || !order) throw new Error('Order not found')

        const expectedTxRef = `PAXI-${order.public_reference}`
        const providerReference = String(intent.provider_reference ?? '')
        const numericReference = intent.provider_transaction_id ?? (/^\d+$/.test(providerReference) ? Number(providerReference) : null)
        if (numericReference != null && (!Number.isSafeInteger(Number(numericReference)) || Number(numericReference) <= 0)) {
          throw new Error('Provider transaction identifier is invalid')
        }
        const endpoint = numericReference
          ? `https://api.flutterwave.com/v3/transactions/${numericReference}/verify`
          : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(expectedTxRef)}`
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${flutterwaveSecret}` },
          redirect: 'error', signal: AbortSignal.timeout(20000),
        })
        const payload = await response.json()
        const transaction = payload?.data
        const amountKobo = transaction ? Math.round(Number(transaction.amount) * 100) : NaN
        const matches = response.ok && payload.status === 'success' && transaction &&
          Number.isSafeInteger(Number(transaction.id)) && Number(transaction.id) > 0 &&
          (numericReference == null || Number(transaction.id) === Number(numericReference)) &&
          transaction.tx_ref === expectedTxRef &&
          transaction.currency === intent.currency &&
          intent.currency === order.currency &&
          Number(intent.amount_kobo) === Number(order.total_kobo) &&
          Number.isSafeInteger(amountKobo) && amountKobo === Number(intent.amount_kobo)
        const now = new Date().toISOString()

        if (!matches) {
          const { error: mismatchError } = await admin.from('payment_intents').update({
            reconciliation_status: transaction ? 'mismatch' : 'error',
            last_reconciled_at: now,
            provider_payload: payload,
            updated_at: now,
          }).eq('payment_intent_id', intent.payment_intent_id).in('status', ['created', 'pending'])
          if (mismatchError) throw mismatchError
          if (transaction) summary.mismatched += 1
          else summary.errors += 1
          continue
        }

        const nextPaymentStatus = transaction.status === 'successful'
          ? 'successful'
          : transaction.status === 'failed' ? 'failed' : 'pending'
        // The same database transaction used by the webhook applies the intent,
        // order, status event and coupon. Separate writes can strand a paid
        // intent on an unpaid order and prevent a later reconciliation retry.
        const { data: applied, error: applyError } = await admin.rpc('apply_verified_payment', {
          p_payment_intent_id: intent.payment_intent_id,
          p_status: nextPaymentStatus,
          p_provider_reference: String(transaction.id),
          p_provider_transaction_id: Number(transaction.id),
          p_amount_kobo: amountKobo,
          p_currency: String(transaction.currency),
          p_provider_fee_kobo: flutterwaveFeeKobo(transaction, String(transaction.currency)),
          p_reconciliation_status: 'verified',
          p_provider_payload: payload,
        })
        if (applyError) throw applyError
        const appliedResult = applied as { applied?: boolean; order_status?: string }
        if (appliedResult?.applied !== true) {
          summary.skipped += 1
          continue
        }

        if (appliedResult.order_status && order.status !== appliedResult.order_status) {
          const { error: notificationError } = await admin.rpc('enqueue_order_event_notifications', {
            p_order_id: order.order_id,
            p_event_type: nextPaymentStatus === 'successful' ? 'payment_confirmed' : 'payment_update',
          })
          if (notificationError) console.error('Payment notification enqueue failed', notificationError.message)
        }

        // On successful reconciliation: confirm stock and qualify referral
        if (nextPaymentStatus === 'successful') {
          // Confirm stock reservation
          const { error: confirmStockError } = await admin.rpc('confirm_stock_reservation', {
            p_order_id: order.order_id
          })
          if (confirmStockError) console.error('Stock confirmation failed', confirmStockError.message)

          // Qualify referral attributions for this order
          const { data: attributions } = await admin
            .from('referral_attributions')
            .select('attribution_id')
            .eq('order_id', order.order_id)
            .eq('status', 'PENDING')
          if (attributions && attributions.length > 0) {
            for (const attr of attributions) {
              await admin.rpc('qualify_referral_attribution', { p_attribution_id: attr.attribution_id })
            }
          }
        }

        // On failed reconciliation: release stock
        if (nextPaymentStatus === 'failed') {
          const { error: releaseError } = await admin.rpc('release_stock_reservation', {
            p_order_id: order.order_id
          })
          if (releaseError) console.error('Stock release failed', releaseError.message)
        }

        if (nextPaymentStatus === 'successful') summary.verified += 1
        else if (nextPaymentStatus === 'failed') summary.failed += 1
      } catch (error) {
        summary.errors += 1
        console.error('Payment reconciliation item failed', intent.payment_intent_id, error instanceof Error ? error.message : 'unknown error')
      }
    }
    return json(summary, 200)
  } catch (error) {
    console.error('Payment reconciliation could not start', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'Payment reconciliation is not configured correctly.' }, 500)
  }
})
