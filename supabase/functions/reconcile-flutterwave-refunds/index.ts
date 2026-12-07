// GOKEYA: reconcile-flutterwave-refunds.
//
// This job checks the refunds that Flutterwave has not confirmed yet. A
// refund is only marked successful when the provider says so.
//
// It uses the SAME rules as the refund function:
//   * "is this a full refund?" is answered by the CUMULATIVE settled
//     refunds, not by the amount of the refund that happens to settle
//     last;
//   * the stock goes back to the catalogue through the database, so the
//     arithmetic is exact and no update writes "undefined".

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { fromMajorUnits } from '../_shared/payment/money.ts'

const finalRefundStatuses = new Set([
  'completed-bank-transfer', 'completed-momo', 'completed-mpgs',
  'completed-offline', 'completed-preauth', 'succeeded', 'successful',
])
const failedRefundStatuses = new Set(['failed', 'cancelled', 'rejected'])

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const token = Deno.env.get('RECONCILIATION_JOB_TOKEN')
  if (!token || request.headers.get('x-reconciliation-token') !== token) return new Response('Unauthorized', { status: 401 })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const secretKey = Deno.env.get('FLUTTERWAVE_SECRET_KEY')
  if (!supabaseUrl || !serviceKey || !secretKey) return json({ error: 'Server configuration is incomplete.' }, 500)
  const admin = createClient(supabaseUrl, serviceKey)
  const summary = { checked: 0, successful: 0, failed: 0, processing: 0, errors: 0 }

  const { data: refunds, error } = await admin.from('refunds')
    .select('refund_id,order_id,payment_intent_id,amount_kobo,currency,provider_refund_id,status,payment_intents!inner(provider,provider_transaction_id,currency)')
    .eq('payment_intents.provider', 'flutterwave')
    .eq('status', 'processing').not('provider_refund_id', 'is', null)
    .order('updated_at', { ascending: true }).limit(100)
  if (error) return json({ error: 'Could not load pending refunds.' }, 500)

  for (const refund of refunds ?? []) {
    summary.checked++
    try {
      const response = await fetch(`https://api.flutterwave.com/v3/refunds/${encodeURIComponent(refund.provider_refund_id)}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
        redirect: 'error', signal: AbortSignal.timeout(20000),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error('Flutterwave refund status check failed.')
      const providerRefund = payload?.data ?? payload
      const intent = Array.isArray(refund.payment_intents) ? refund.payment_intents[0] : refund.payment_intents
      // A successful-looking status is not enough: bind it to the exact
      // refund, original capture and amount before accounting is settled.
      if (String(providerRefund?.id) !== String(refund.provider_refund_id) ||
          !intent || intent.provider !== 'flutterwave' || refund.currency !== intent.currency ||
          !Number.isSafeInteger(Number(intent.provider_transaction_id)) || Number(intent.provider_transaction_id) <= 0 ||
          Number(providerRefund?.transaction_id) !== Number(intent.provider_transaction_id) ||
          providerRefund?.amount_refunded == null ||
          fromMajorUnits(Number(providerRefund.amount_refunded), refund.currency) !== Number(refund.amount_kobo)) {
        throw new Error('Flutterwave refund identity or amount does not match the recorded refund.')
      }
      const status = String(providerRefund?.status ?? '').toLowerCase()
      const now = new Date().toISOString()

      if (finalRefundStatuses.has(status)) {
        const { error: payloadUpdateError } = await admin.from('refunds').update({
          provider_payload: payload, last_error: null, updated_at: now,
        }).eq('refund_id', refund.refund_id)
        if (payloadUpdateError) throw payloadUpdateError
        const { error: settleError } = await admin.rpc('settle_confirmed_refund', {
          p_refund_id: refund.refund_id,
        })
        if (settleError) throw settleError

        // The CUMULATIVE state of the refunds decides what happens next.
        const { data: refundState, error: stateError } = await admin.rpc('order_refund_state', {
          p_order_id: refund.order_id,
        })
        if (stateError) throw stateError

        const state = refundState as { fully_refunded?: boolean; partially_refunded?: boolean }

        if (state?.fully_refunded) {
          const { error: couponReleaseError } = await admin.rpc('release_coupon_redemption', {
            p_order_id: refund.order_id
          })
          if (couponReleaseError) console.error('Coupon release failed', couponReleaseError.message)

          const { data: attributions } = await admin
            .from('referral_attributions')
            .select('attribution_id')
            .eq('order_id', refund.order_id)
            .in('status', ['PENDING', 'ELIGIBLE', 'APPROVED', 'PAID'])
          if (attributions && attributions.length > 0) {
            for (const attr of attributions) {
              await admin.rpc('reverse_referral_commission', {
                p_attribution_id: attr.attribution_id,
                p_reason: 'Full refund confirmed by Flutterwave'
              })
            }
          }

          const { error: stockReleaseError } = await admin.rpc('release_stock_reservation', {
            p_order_id: refund.order_id
          })
          if (stockReleaseError) console.error('Stock release failed', stockReleaseError.message)
        }

        if (state?.fully_refunded || state?.partially_refunded) {
          const { error: restoreError } = await admin.rpc('restore_stock_for_refund', {
            p_order_id: refund.order_id,
            p_refund_id: refund.refund_id,
          })
          if (restoreError) console.error('Stock restore failed', restoreError.message)
        }

        summary.successful++
      } else if (failedRefundStatuses.has(status)) {
        const { error: updateError } = await admin.from('refunds').update({
          status: 'failed', provider_payload: payload,
          last_error: `Flutterwave refund status: ${status}`,
          updated_at: now,
        }).eq('refund_id', refund.refund_id)
        if (updateError) throw updateError
        summary.failed++
      } else {
        // Flutterwave's v3 "completed" means refund initiated/pending
        // disbursement; do not mark it successful yet.
        const { error: updateError } = await admin.from('refunds').update({
          provider_payload: payload, last_error: null, updated_at: now,
        }).eq('refund_id', refund.refund_id)
        if (updateError) throw updateError
        summary.processing++
      }
    } catch (error) {
      summary.errors++
      await admin.from('refunds').update({
        last_error: error instanceof Error ? error.message : 'Refund reconciliation failed.',
        updated_at: new Date().toISOString(),
      }).eq('refund_id', refund.refund_id)
    }
  }
  return json(summary, 200)
})

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
