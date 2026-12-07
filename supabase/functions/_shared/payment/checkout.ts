// GOKEYA payment provider layer: the checkout engine.
//
// This is the single place where a checkout happens. Both
// create-payment (provider chosen by the customer) and
// create-flutterwave-payment (the provider is fixed) call it, so there is
// one set of money rules, one set of security checks and one set of
// idempotency rules.
//
// The order of operations is deliberate:
//
//   1. the request is checked;
//   2. the customer is identified from the session, never from the body;
//   3. the Turnstile verification is done;
//   4. the provider is checked against the database: it must be enabled,
//      it must be in sandbox mode, and the capability that is about to be
//      used must be confirmed;
//   5. the checkout attempt is claimed, so a repeated request can never
//      create a second order;
//   6. the stock is reserved;
//   7. the order, its lines, the per-store split, the commission, the
//      payables, the ledger, the payment intent and the payment attempt
//      are created in ONE database transaction;
//   8. the provider is asked for a payment link;
//   9. the link is recorded and the attempt is completed.
//
// If step 8 fails, the order that never reached a payment is removed and
// the stock is released, so nothing is left half-paid.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireConfirmedCapability } from './capabilities.ts'
import {
  CustomerSession,
  jsonResponse,
  optionalEnv,
  requireCustomerSession,
  requiredEnv,
  verifyCheckoutSecurity,
} from './http.ts'
import { getPaymentProvider } from './registry.ts'
import {
  CapabilityRow,
  CheckoutError,
  InitiatePaymentInput,
  PaymentProvider,
  ProviderName,
} from './types.ts'

export interface CheckoutItemInput {
  product_id: string
  quantity: number
}

export interface CheckoutRequestBody {
  provider?: string
  checkout_attempt_id?: string
  items?: CheckoutItemInput[]
  customer_full_name?: string
  customer_phone?: string
  customer_email?: string
  fulfilment_method?: string
  house_address?: string
  state?: string
  lga?: string
  landmark?: string
  delivery_note?: string
  coupon_code?: string
  referral_code?: string
  country_code?: string
  currency?: string
  turnstile_token?: string
  /**
   * Accepted for backward compatibility with the older client. It is NOT
   * used: the stores in a checkout are decided by the products themselves,
   * and the price always comes from the product record. A caller cannot
   * name a store and have it believed.
   */
  merchant_id?: string
  /**
   * Accepted for backward compatibility. It is NOT used. The customer
   * account always comes from the session token.
   */
  customer_user_id?: string
}

interface ProviderRegistryRow {
  provider: string
  display_name: string
  is_enabled: boolean
  environment: string
  supported_countries: string[]
  supported_currencies: string[]
  notes: string | null
}

interface FinancialSettings {
  settlementCurrency: string
  supportedSettlementCurrencies: string[]
  minorUnitExponents: Record<string, number>
}

const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

/** Reads the financial settings the checkout depends on. */
async function readFinancialSettings(
  admin: ReturnType<typeof createClient>,
): Promise<FinancialSettings> {
  const { data, error } = await admin
    .from('gokeya_financial_settings')
    .select('setting_key,setting_value')
    .in('setting_key', ['currency'])

  if (error) throw new Error('We could not read the payment settings.')

  const currencySetting = (data ?? []).find((row) => row.setting_key === 'currency')
  const value = (currencySetting?.setting_value ?? {}) as {
    default?: string
    supported?: string[]
    minor_unit_exponent?: number
  }

  const settlementCurrency = String(value.default ?? 'NGN').toUpperCase()
  const supportedSettlementCurrencies = (
    Array.isArray(value.supported) && value.supported.length > 0
      ? value.supported
      : [settlementCurrency]
  ).map((code) => String(code).toUpperCase())

  const exponent = Number.isInteger(value.minor_unit_exponent)
    ? Number(value.minor_unit_exponent)
    : 2

  const minorUnitExponents: Record<string, number> = { NGN: exponent }
  for (const code of supportedSettlementCurrencies) {
    if (!minorUnitExponents[code]) minorUnitExponents[code] = exponent
  }

  return {
    settlementCurrency,
    supportedSettlementCurrencies,
    minorUnitExponents,
  }
}

function validateBody(body: CheckoutRequestBody): {
  items: CheckoutItemInput[]
  customerName: string
  customerPhone: string
  customerEmail: string
  fulfilmentMethod: 'delivery' | 'pickup'
  checkoutAttemptId: string
} {
  const customerName = body.customer_full_name?.trim() ?? ''
  const customerPhone = body.customer_phone?.trim() ?? ''
  const customerEmail = body.customer_email?.trim() ?? ''
  const fulfilmentMethod = (body.fulfilment_method ?? '').toLowerCase()
  const checkoutAttemptId = body.checkout_attempt_id?.trim() ?? ''

  if (
    !Array.isArray(body.items) ||
    body.items.length < 1 ||
    body.items.length > 50
  ) {
    throw new CheckoutError('Your basket is empty.', 400, 'basket_empty')
  }
  if (customerName.length < 2 || customerName.length > 120) {
    throw new CheckoutError('Enter your full name to continue.', 400, 'name_not_valid')
  }
  if (customerPhone.length < 5 || customerPhone.length > 30) {
    throw new CheckoutError('Enter a valid phone number to continue.', 400, 'phone_not_valid')
  }
  if (
    customerEmail.length > 160 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
  ) {
    throw new CheckoutError(
      'Enter a valid email address to receive your payment receipt.',
      400,
      'email_not_valid',
    )
  }
  if (fulfilmentMethod !== 'delivery' && fulfilmentMethod !== 'pickup') {
    throw new CheckoutError(
      'Choose a valid delivery or pickup option.',
      400,
      'fulfilment_not_valid',
    )
  }
  if (checkoutAttemptId.length < 8 || checkoutAttemptId.length > 200) {
    throw new CheckoutError(
      'This checkout attempt is not valid. Refresh the page and try again.',
      400,
      'attempt_not_valid',
    )
  }
  if (fulfilmentMethod === 'delivery') {
    if (
      !body.house_address?.trim() ||
      !body.state?.trim() ||
      !body.lga?.trim()
    ) {
      throw new CheckoutError(
        'Enter your delivery address, State and LGA.',
        400,
        'address_not_valid',
      )
    }
  }

  const seen = new Set<string>()
  const items: CheckoutItemInput[] = []
  for (const item of body.items) {
    const productId = String(item?.product_id ?? '').trim()
    const quantity = Number(item?.quantity)
    if (!isUuid(productId)) {
      throw new CheckoutError('Your basket contains an invalid item.', 400, 'item_not_valid')
    }
    if (seen.has(productId)) {
      throw new CheckoutError(
        'Your basket contains the same item more than once.',
        400,
        'item_duplicated',
      )
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new CheckoutError(
        'Your basket contains an invalid quantity.',
        400,
        'quantity_not_valid',
      )
    }
    seen.add(productId)
    items.push({ product_id: productId, quantity })
  }

  return { items, customerName, customerPhone, customerEmail, fulfilmentMethod, checkoutAttemptId }
}

interface ProviderGate {
  provider: PaymentProvider
  registry: ProviderRegistryRow
  currency: string
  countryCode: string
}

/**
 * The provider must be registered, enabled, in sandbox mode, able to take
 * the currency and the country, and the capability that is about to be used
 * must be confirmed in the database.
 */
async function gateProvider(
  admin: ReturnType<typeof createClient>,
  providerName: string,
  requestedCurrency: string | undefined,
  requestedCountry: string | undefined,
  settings: FinancialSettings,
): Promise<ProviderGate> {
  const provider = getPaymentProvider(providerName)
  if (!provider) {
    throw new CheckoutError(
      'That payment method is not available.',
      400,
      'provider_unknown',
    )
  }

  const { data: registry, error: registryError } = await admin
    .from('payment_providers')
    .select(
      'provider,display_name,is_enabled,environment,supported_countries,supported_currencies,notes',
    )
    .eq('provider', providerName)
    .maybeSingle()

  if (registryError) throw new Error('We could not read the payment providers right now.')
  if (!registry) {
    throw new CheckoutError(
      'That payment method is not available.',
      400,
      'provider_unknown',
    )
  }

  if (!registry.is_enabled) {
    throw new CheckoutError(
      'That payment method is not available right now.',
      503,
      'provider_disabled',
    )
  }

  if (registry.environment !== 'sandbox') {
    // GOKEYA does not take live payments until the owner approves them and
    // the provider is switched to live on purpose.
    throw new CheckoutError(
      'That payment method is not available right now.',
      503,
      'provider_not_sandbox',
    )
  }

  const { data: capabilityRows, error: capabilityError } = await admin
    .from('provider_capabilities')
    .select('provider,capability,status,detail,evidence,evidence_url,checked_at')
    .eq('provider', providerName)

  if (capabilityError) throw new Error('We could not read the payment provider settings.')
  requireConfirmedCapability(
    (capabilityRows ?? []) as CapabilityRow[],
    providerName,
    'initiate_payment',
  )

  const currency = String(requestedCurrency ?? settings.settlementCurrency).toUpperCase()
  if (!settings.supportedSettlementCurrencies.includes(currency)) {
    // No silent conversion: a currency GOKEYA cannot settle in is refused.
    throw new CheckoutError(
      'This currency is not available for checkout yet.',
      400,
      'currency_not_supported',
    )
  }
  if (!registry.supported_currencies.map((code) => String(code).toUpperCase()).includes(currency)) {
    throw new CheckoutError(
      'This currency is not available for checkout yet.',
      400,
      'currency_not_supported',
    )
  }

  const countryCode = String(requestedCountry ?? 'NG').toUpperCase()
  if (!registry.supported_countries.map((code) => String(code).toUpperCase()).includes(countryCode)) {
    throw new CheckoutError(
      'This payment method is not available in your country yet.',
      400,
      'country_not_supported',
    )
  }

  return {
    provider,
    registry: registry as ProviderRegistryRow,
    currency,
    countryCode,
  }
}

export interface CheckoutResult {
  order_id: string
  public_reference: string
  provider: ProviderName
  payment_link: string
  currency: string
  country_code: string
  totals: Record<string, number>
  merchants: Array<Record<string, unknown>>
  coupon_code: string | null
  coupon_discount_kobo: number
  referral_discount_kobo: number
  warnings: string[]
  idempotent_replay: boolean
}

/**
 * Runs the checkout. The caller has already decided which provider to use.
 */
export async function runCheckout(
  body: CheckoutRequestBody,
  options: { providerName: string; session: CustomerSession },
): Promise<CheckoutResult> {
  const { providerName, session } = options

  const validated = validateBody(body)

  const admin = createClient(
    requiredEnv('SUPABASE_URL'),
    requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  )

  // A suspended, closed or banned account cannot start a payment.
  const { data: canPay, error: canPayError } = await admin.rpc('customer_can_pay', {
    p_user_id: session.user_id,
  })
  if (canPayError) {
    throw new CheckoutError(
      'We could not check your account right now. Please try again.',
      500,
      'account_check_failed',
    )
  }
  if (canPay !== true) {
    throw new CheckoutError(
      'This account cannot complete a payment right now. Please contact support.',
      403,
      'account_not_allowed',
    )
  }

  const settings = await readFinancialSettings(admin)
  const gate = await gateProvider(
    admin,
    providerName,
    body.currency,
    body.country_code,
    settings,
  )

  // --- 5. Claim the attempt ------------------------------------------------
  const { data: claim, error: claimError } = await admin.rpc('claim_checkout_attempt', {
    p_checkout_attempt_id: validated.checkoutAttemptId,
    p_customer_user_id: session.user_id,
    p_provider: providerName,
  })
  if (claimError) {
    throw new CheckoutError(
      'We could not start this checkout. Please try again.',
      400,
      'attempt_not_claimed',
    )
  }

  const claimState = String((claim as { state?: string } | null)?.state ?? '')
  if (claimState === 'replay') {
    const replay = claim as {
      order_id: string
      public_reference: string
      payment_link: string
    }
    return {
      order_id: replay.order_id,
      public_reference: replay.public_reference,
      provider: gate.provider.name,
      payment_link: replay.payment_link,
      currency: gate.currency,
      country_code: gate.countryCode,
      totals: {},
      merchants: [],
      coupon_code: null,
      coupon_discount_kobo: 0,
      referral_discount_kobo: 0,
      warnings: [],
      idempotent_replay: true,
    }
  }
  if (claimState === 'in_progress') {
    throw new CheckoutError(
      'This payment is already being prepared. Wait a moment and try again.',
      409,
      'attempt_in_progress',
    )
  }

  let reservationIds: string[] = []
  let createdOrderId: string | null = null
  let createdReference: string | null = null
  let createdIntentId: string | null = null
  let providerPaymentLink: string | null = null

  try {
    // --- 6. Reserve the stock ---------------------------------------------
    const { data: reservation, error: reservationError } = await admin.rpc('reserve_stock', {
      p_items: validated.items,
      p_order_id: null,
      p_ttl_minutes: 15,
    })
    if (reservationError || !(reservation as { success?: boolean })?.success) {
      throw new CheckoutError(
        (reservation as { error?: string })?.error ??
          'Some items in your basket are no longer available. Please review your basket.',
        400,
        'stock_unavailable',
      )
    }
    reservationIds = ((reservation as { reservation_ids?: string[] }).reservation_ids ?? []) as string[]

    // --- 7. Create the order and the whole financial split ----------------
    const { data: created, error: createError } = await admin.rpc('create_marketplace_checkout', {
      p_checkout_attempt_id: validated.checkoutAttemptId,
      p_customer_user_id: session.user_id,
      p_provider: providerName,
      p_fulfilment_method: validated.fulfilmentMethod,
      p_customer_full_name: validated.customerName,
      p_customer_phone: validated.customerPhone,
      p_customer_email: validated.customerEmail,
      p_items: validated.items,
      p_coupon_code: body.coupon_code?.trim() || null,
      p_referral_code: body.referral_code?.trim() || null,
      p_house_address: body.house_address?.trim() || null,
      p_state: body.state?.trim() || null,
      p_lga: body.lga?.trim() || null,
      p_landmark: body.landmark?.trim() || null,
      p_delivery_note: body.delivery_note?.trim() || null,
      p_country_code: gate.countryCode,
      p_currency: gate.currency,
    })

    if (createError || !created) {
      const message = createError?.message ?? 'We could not create your order.'
      throw new CheckoutError(
        /voucher|coupon/i.test(message)
          ? message.replace(/^.*?:\s*/, '')
          : 'We could not create your order. Please try again.',
        400,
        'order_not_created',
      )
    }

    const checkout = created as {
      order_id: string
      public_reference: string
      payment_intent_id: string
      payment_attempt_id: string
      split: { totals?: Record<string, number>; merchants?: Array<Record<string, unknown>> }
      coupon_code: string | null
      coupon_discount_kobo: number
      referral_discount_kobo: number
      warnings: string[]
    }
    createdOrderId = checkout.order_id
    createdReference = checkout.public_reference
    createdIntentId = checkout.payment_intent_id

    if (reservationIds.length > 0) {
      await admin
        .from('stock_reservations')
        .update({ order_id: checkout.order_id })
        .in('reservation_id', reservationIds)
    }

    // --- 8. Ask the provider for a payment link ---------------------------
    const transactionReference = `PAXI-${checkout.public_reference}`
    const totals = checkout.split?.totals ?? {}
    const totalKobo = Number(totals.total_kobo ?? 0)
    if (!Number.isSafeInteger(totalKobo) || totalKobo <= 0) {
      throw new CheckoutError('Your order total is invalid.', 400, 'total_not_valid')
    }

    const redirectUrl = optionalEnv('FLUTTERWAVE_REDIRECT_URL') ||
      optionalEnv('PAYMENT_REDIRECT_URL') ||
      `${requiredEnv('PUBLIC_WEB_ORIGIN')}/payment-result`

    const initiateInput: InitiatePaymentInput = {
      transaction_reference: transactionReference,
      amount_kobo: totalKobo,
      currency: gate.currency,
      customer: {
        name: validated.customerName,
        email: validated.customerEmail,
        phone: validated.customerPhone,
      },
      description: `GOKEYA order ${checkout.public_reference}`,
      title: 'GOKEYA',
      redirect_url: redirectUrl,
      metadata: {
        order_id: checkout.order_id,
        public_reference: checkout.public_reference,
        customer_user_id: session.user_id,
      },
    }

    const payment = await gate.provider.initiatePayment(initiateInput)
    providerPaymentLink = payment.payment_link

    const now = new Date().toISOString()
    const { error: intentError } = await admin
      .from('payment_intents')
      .update({
        status: 'pending',
        provider_reference: payment.provider_reference,
        provider_transaction_id: payment.provider_transaction_id,
        payment_link: payment.payment_link,
        provider_payload: payment.provider_payload,
        updated_at: now,
      })
      .eq('payment_intent_id', checkout.payment_intent_id)
    if (intentError) throw intentError

    const { error: attemptError } = await admin
      .from('payment_attempts')
      .update({
        status: 'initiated',
        provider_reference: payment.provider_reference,
        provider_transaction_id: payment.provider_transaction_id,
        provider_payload: payment.provider_payload,
        updated_at: now,
      })
      .eq('attempt_id', checkout.payment_attempt_id)
    if (attemptError) throw attemptError

    // --- 9. Close the attempt ---------------------------------------------
    const { error: completeError } = await admin.rpc('complete_checkout_attempt', {
      p_checkout_attempt_id: validated.checkoutAttemptId,
      p_order_id: checkout.order_id,
      p_public_reference: checkout.public_reference,
      p_payment_link: payment.payment_link,
    })
    if (completeError) throw completeError

    const { error: notificationError } = await admin.rpc('enqueue_order_event_notifications', {
      p_order_id: checkout.order_id,
      p_event_type: 'order_created',
    })
    if (notificationError) {
      console.error('Could not enqueue the order-created notification', notificationError.message)
    }

    return {
      order_id: checkout.order_id,
      public_reference: checkout.public_reference,
      provider: gate.provider.name,
      payment_link: payment.payment_link,
      currency: gate.currency,
      country_code: gate.countryCode,
      totals: (totals ?? {}) as Record<string, number>,
      merchants: (checkout.split?.merchants ?? []) as Array<Record<string, unknown>>,
      coupon_code: checkout.coupon_code ?? null,
      coupon_discount_kobo: Number(checkout.coupon_discount_kobo ?? 0),
      referral_discount_kobo: Number(checkout.referral_discount_kobo ?? 0),
      warnings: (checkout.warnings ?? []) as string[],
      idempotent_replay: false,
    }
  } catch (error) {
    // Nothing is left half-paid.
    if (providerPaymentLink) {
      // The provider already gave the customer a payment link. The order is
      // KEPT, because a customer may still pay it, and the link is kept on
      // the attempt so a repeated request replays the same link instead of
      // creating a second one. The webhook reconciles the payment whichever
      // way it arrives.
      if (createdIntentId) {
        await admin
          .from('payment_intents')
          .update({
            status: 'pending',
            payment_link: providerPaymentLink,
            updated_at: new Date().toISOString(),
          })
          .eq('payment_intent_id', createdIntentId)
      }
      const { error: completeError } = await admin.rpc('complete_checkout_attempt', {
        p_checkout_attempt_id: validated.checkoutAttemptId,
        p_order_id: createdOrderId,
        p_public_reference: createdReference,
        p_payment_link: providerPaymentLink,
      })
      if (completeError) {
        console.error('Could not close the checkout attempt', completeError.message)
      }
      throw new CheckoutError(
        'We could not finish preparing your payment. Use the payment link you were given, or try again.',
        500,
        'payment_link_ready',
      )
    }

    // The provider never started a payment, so the order and the reserved
    // stock are released and the attempt may be tried again.
    if (createdOrderId) {
      const { error: discardError } = await admin.rpc('discard_unpaid_checkout', {
        p_order_id: createdOrderId,
      })
      if (discardError) {
        console.error('Could not remove the unpaid order', createdOrderId, discardError.message)
      }
    }
    if (reservationIds.length > 0) {
      const { error: releaseError } = await admin.rpc('release_stock_reservation', {
        p_order_id: createdOrderId,
        p_reservation_ids: reservationIds,
      })
      if (releaseError) {
        console.error('Could not release the stock reservation', releaseError.message)
      }
    }
    const { error: failError } = await admin.rpc('fail_checkout_attempt', {
      p_checkout_attempt_id: validated.checkoutAttemptId,
      p_reason: error instanceof Error ? error.message : 'The payment could not be started.',
    })
    if (failError) {
      console.error('Could not close the checkout attempt', failError.message)
    }
    throw error
  }
}

/**
 * The entry point every payment Edge Function uses. It performs the
 * security checks and then runs the checkout.
 */
export async function handleCheckoutRequest(
  request: Request,
  body: CheckoutRequestBody,
  options: { providerName?: string },
): Promise<Response> {
  const providerName = options.providerName ?? String(body.provider ?? '').trim().toLowerCase()
  if (!providerName) {
    return jsonResponse(
      { error: 'Choose a payment method to continue.', code: 'provider_missing' },
      400,
    )
  }

  const session = await requireCustomerSession(request)
  await verifyCheckoutSecurity(request, body.turnstile_token)

  const result = await runCheckout(body, { providerName, session })
  return jsonResponse(result as unknown as Record<string, unknown>, 200)
}
