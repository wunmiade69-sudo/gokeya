// GOKEYA: refund-flutterwave.
//
// A refund is requested by an authorised staff member, checked against the
// captured payment, sent to the provider, and only completed when the
// provider confirms it.
//
// The rules this function follows:
//   * the amount is never taken from the browser for an item refund: the
//     item amounts come from the order;
//   * the amount can never take the total refunded above the amount that
//     was captured;
//   * "is this a full refund?" is answered by the CUMULATIVE settled
//     refunds, not by the amount of the refund that happens to settle
//     last. Two partial refunds that add up to the full amount are a full
//     refund, and the coupon is released and the stock is restored;
//   * the stock goes back to the catalogue through the database, so the
//     arithmetic is exact;
//   * a refund that the provider did not confirm stays "processing". It is
//     never marked successful on the strength of the request alone.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

type RefundItem = { order_item_id: string; quantity: number }
type RefundBody = {
  order_id: string
  amount_kobo: number
  reason: string
  items?: RefundItem[]
}

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

function env(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

const finalRefundStatuses = new Set([
  'completed-bank-transfer', 'completed-momo', 'completed-mpgs',
  'completed-offline', 'completed-preauth', 'succeeded', 'successful',
])

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  let requestedRefundId: string | null = null
  let providerCallStarted = false
  let admin: ReturnType<typeof createClient> | null = null

  try {
    const auth = request.headers.get('Authorization')
    if (!auth) return json({ error: 'Sign in with an authorized staff account.' }, 401)
    const body = await request.json() as RefundBody
    if (
      !body.order_id ||
      !Number.isSafeInteger(body.amount_kobo) ||
      body.amount_kobo < 10000 ||
      body.amount_kobo % 100 !== 0 ||
      body.amount_kobo / 100 > 2147483647 ||
      !body.reason?.trim()
    ) {
      return json({ error: 'Refunds must be at least \u20A6100, in whole-naira amounts, with a valid order and reason.' }, 400)
    }

    const isItemRefund = Array.isArray(body.items) && body.items.length > 0
    if (isItemRefund) {
      const seen = new Set<string>()
      for (const item of body.items) {
        if (
          !item?.order_item_id ||
          seen.has(item.order_item_id) ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1
        ) {
          return json({ error: 'The refund items are not valid.' }, 400)
        }
        seen.add(item.order_item_id)
      }
    }

    const supabaseUrl = env('SUPABASE_URL')
    const anonKey = env('SUPABASE_ANON_KEY')
    const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
    const flutterwaveSecret = env('FLUTTERWAVE_SECRET_KEY')
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } })
    admin = createClient(supabaseUrl, serviceKey)

    // The RPC enforces the admin role + AAL2 MFA, locks the payment row and
    // checks the cumulative requested/processing/successful refund amounts.
    const { data: refundId, error: requestError } = isItemRefund
      ? await userClient.rpc('admin_request_item_refund', {
          p_order_id: body.order_id,
          p_amount_kobo: body.amount_kobo,
          p_reason: body.reason.trim(),
          p_items: body.items,
        })
      : await userClient.rpc('admin_request_refund', {
          p_order_id: body.order_id,
          p_amount_kobo: body.amount_kobo,
          p_reason: body.reason.trim(),
        })
    if (requestError || !refundId) {
      return json(
        { error: requestError?.message ?? 'Your refund request was not authorized.' },
        403,
      )
    }
    requestedRefundId = refundId as string

    const { data: refund, error: refundError } = await admin
      .from('refunds')
      .select('refund_id,order_id,payment_intent_id,amount_kobo,status,refund_type')
      .eq('refund_id', refundId).single()
    const { data: payment, error: paymentError } = await admin
      .from('payment_intents')
      .select('payment_intent_id,provider_transaction_id,amount_kobo,currency,status,refunded_kobo')
      .eq('payment_intent_id', refund?.payment_intent_id).single()
    const { data: order, error: orderError } = await admin
      .from('orders')
      .select('order_id,public_reference,total_kobo,currency,status')
      .eq('order_id', body.order_id).single()
    if (refundError || paymentError || orderError || !refund || !payment || !order || !payment.provider_transaction_id) {
      throw new Error('This order has no verified refundable payment.')
    }

    const verification = await fetch(`https://api.flutterwave.com/v3/transactions/${payment.provider_transaction_id}/verify`, {
      headers: { Authorization: `Bearer ${flutterwaveSecret}` },
    })
    const verificationBody = await verification.json()
    const transaction = verificationBody?.data
    const amountMatches = transaction && Math.round(Number(transaction.amount) * 100) === Number(payment.amount_kobo)
    if (!verification.ok || verificationBody.status !== 'success' || !transaction ||
      transaction.status !== 'successful' || transaction.tx_ref !== `PAXI-${order.public_reference}` ||
      transaction.currency !== payment.currency || !amountMatches) {
      throw new Error('The captured payment could not be independently verified.')
    }

    const providerBody: Record<string, unknown> = {
      amount: Number(body.amount_kobo) / 100,
      comments: body.reason.trim(),
    }

    providerCallStarted = true
    const providerResponse = await fetch(`https://api.flutterwave.com/v3/transactions/${payment.provider_transaction_id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${flutterwaveSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(providerBody),
    })
    const providerPayload = await providerResponse.json()
    if (!providerResponse.ok || providerPayload.status !== 'success' || !providerPayload.data?.id) {
      await admin.from('refunds').update({
        status: 'failed', provider_payload: providerPayload,
        last_error: providerPayload.message ?? 'Flutterwave rejected the refund.',
        updated_at: new Date().toISOString(),
      }).eq('refund_id', refundId)
      return json({ error: 'Flutterwave could not initiate this refund.' }, 502)
    }

    const providerStatus = String(providerPayload.data.status ?? '').toLowerCase()
    const providerRefundId = String(providerPayload.data.id)
    const refundIsFinal = finalRefundStatuses.has(providerStatus)
    const { error: updateError } = await admin.from('refunds').update({
      status: 'processing',
      provider_refund_id: providerRefundId,
      provider_payload: providerPayload,
      last_error: null,
      updated_at: new Date().toISOString(),
    }).eq('refund_id', refundId)
    if (updateError) throw updateError

    if (refundIsFinal) {
      const { error: settleError } = await admin.rpc('settle_confirmed_refund', { p_refund_id: refundId })
      if (settleError) throw settleError

      // The CUMULATIVE state of the refunds decides what happens next. Two
      // partial refunds that add up to the full amount are a full refund.
      const { data: refundState, error: stateError } = await admin.rpc('order_refund_state', {
        p_order_id: order.order_id,
      })
      if (stateError) throw stateError

      const state = refundState as {
        fully_refunded?: boolean
        partially_refunded?: boolean
        settled_refunded_kobo?: number
        captured_kobo?: number
      }

      if (state?.fully_refunded) {
        // The coupon goes back, the referral commission is reversed and the
        // stock of every line goes back to the catalogue.
        const { error: couponReleaseError } = await admin.rpc('release_coupon_redemption', {
          p_order_id: order.order_id,
        })
        if (couponReleaseError) console.error('Coupon release failed', couponReleaseError.message)

        const { data: attributions } = await admin
          .from('referral_attributions')
          .select('attribution_id')
          .eq('order_id', order.order_id)
          .in('status', ['PENDING', 'ELIGIBLE', 'APPROVED'])
        if (attributions && attributions.length > 0) {
          for (const attr of attributions) {
            await admin.rpc('reverse_referral_commission', {
              p_attribution_id: attr.attribution_id,
              p_reason: `Full refund processed: ${body.reason}`,
            })
          }
        }

        const { error: stockReleaseError } = await admin.rpc('release_stock_reservation', {
          p_order_id: order.order_id,
        })
        if (stockReleaseError) console.error('Stock release failed', stockReleaseError.message)

        const { error: restoreError } = await admin.rpc('restore_stock_for_refund', {
          p_order_id: order.order_id,
          p_refund_id: refundId,
        })
        if (restoreError) console.error('Stock restore failed', restoreError.message)
      } else if (state?.partially_refunded) {
        // A partial refund only puts the named items back, if it named any.
        const { error: restoreError } = await admin.rpc('restore_stock_for_refund', {
          p_order_id: order.order_id,
          p_refund_id: refundId,
        })
        if (restoreError) console.error('Stock restore failed', restoreError.message)
      }
    }

    return json({
      refund_id: refundId,
      provider_refund_id: providerRefundId,
      status: refundIsFinal ? 'successful' : 'processing',
      refund_type: refund.refund_type ?? 'partial',
      message: refundIsFinal
        ? 'Flutterwave has confirmed the refund.'
        : 'Refund initiated. Its final status will be checked automatically before the order is marked refunded.',
    }, 200)
  } catch (error) {
    if (requestedRefundId && admin) {
      const uncertain = providerCallStarted
      await admin.from('refunds').update({
        status: uncertain ? 'processing' : 'failed',
        last_error: uncertain
          ? 'Refund request outcome is uncertain. Reconcile with Flutterwave before attempting another refund.'
          : (error instanceof Error ? error.message : 'Refund failed.'),
        updated_at: new Date().toISOString(),
      }).eq('refund_id', requestedRefundId)
    }
    console.error('Refund processing failed', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'Refund could not be completed. Check the refund record before retrying.' }, 400)
  }
})
