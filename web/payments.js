/*
 * GOKEYA — payment client helpers.
 *
 * Every browser-side payment action goes through this module:
 *
 *   fetchPaymentOptions()  reads the providers the backend is willing to use
 *                          for a country and a currency;
 *   fetchFinancialRules()  reads the commission rate and the settlement
 *                          waiting period the backend applies;
 *   createPayment()        asks the create-payment Edge Function to start a
 *                          payment, carrying the customer's own session token;
 *   loadTurnstile()        runs the Cloudflare Turnstile check that the
 *                          backend requires on every checkout;
 *   errorCodeToUiState()   turns the backend's machine codes into a state a
 *                          shopper can act on.
 *
 * The browser never decides an amount, a commission or a payment state. It
 * shows what the backend verified.
 *
 * Money is always an integer number of minor units (kobo). It is divided by
 * 100 exactly once, at the formatting boundary.
 */

const AMP = String.fromCharCode(38);

/**
 * The hosts a hosted payment link may point at. A link that points anywhere
 * else is refused, so a compromised or misconfigured provider response cannot
 * send a shopper to an unknown page.
 */
const PAYMENT_HOSTS = {
  flutterwave: ['flutterwave.com'],
  paystack: ['paystack.com'],
};

/**
 * The payment states the backend can report, with the words a shopper needs.
 * `tone` maps to the status-chip colours used across the site.
 */
export const PAYMENT_STATES = {
  awaiting: {
    label: 'Awaiting payment',
    tone: 'pending',
    headline: 'Your order is waiting for payment.',
    detail: 'Complete the payment on the payment provider page. This screen asks the backend, so you can close the tab and come back to it.',
  },
  processing: {
    label: 'Payment processing',
    tone: 'pending',
    headline: 'Your payment is being confirmed.',
    detail: 'GOKEYA is checking the payment status. A payment attempt does not confirm that money was taken. If you have already paid, do not pay again while we check. Otherwise, continue with your existing payment link.',
  },
  successful: {
    label: 'Paid',
    tone: 'success',
    headline: 'Payment confirmed.',
    detail: 'GOKEYA has verified this payment with the payment provider. Your receipt is ready.',
  },
  failed: {
    label: 'Payment failed',
    tone: 'danger',
    headline: 'The payment did not go through.',
    detail: 'GOKEYA has not recorded a verified payment for this attempt. If you were debited, contact support before paying again.',
  },
  cancelled: {
    label: 'Payment cancelled',
    tone: 'muted',
    headline: 'This payment was cancelled.',
    detail: 'This attempt is cancelled. If you were debited, contact support before paying again.',
  },
  duplicate_prevention: {
    label: 'Duplicate payment prevented',
    tone: 'pending',
    headline: 'We stopped a second payment.',
    detail: 'This order already has a payment attempt. Check the existing attempt or contact support before trying again.',
  },
  refund_pending: {
    label: 'Refund in progress',
    tone: 'pending',
    headline: 'A refund is on its way.',
    detail: 'The store has asked the payment provider to return the money. It usually takes a few working days.',
  },
  refund_completed: {
    label: 'Refunded',
    tone: 'muted',
    headline: 'This order was refunded.',
    detail: 'The money has been returned to the payment method you used.',
  },
  refund_partial: {
    label: 'Partly refunded',
    tone: 'pending',
    headline: 'Part of this order was refunded.',
    detail: 'The refunded amount is shown below. The rest of the order stands as it is.',
  },
  expired: {
    label: 'Payment link expired',
    tone: 'danger',
    headline: 'The payment link has expired.',
    detail: 'This payment link is no longer active. Contact support for help with this order before starting another payment.',
  },
};

/**
 * The machine codes the payment Edge Function returns, and what the shopper
 * is told. `retryable` says whether trying again with the same details can
 * work.
 */
export const CHECKOUT_ERROR_CODES = {
  not_signed_in: {
    state: 'not_signed_in',
    message: 'Your session has expired. Sign in again and we will carry on from this basket.',
    retryable: false,
  },
  security_check_failed: {
    state: 'security_failed',
    message: 'Secure checkout verification failed. Complete the check again and continue.',
    retryable: true,
  },
  provider_missing: {
    state: 'provider_missing',
    message: 'Choose a payment method to continue.',
    retryable: false,
  },
  provider_unknown: {
    state: 'provider_unavailable',
    message: 'That payment method is not available. Choose another one.',
    retryable: false,
  },
  provider_disabled: {
    state: 'provider_unavailable',
    message: 'That payment method is switched off right now. Choose another one.',
    retryable: false,
  },
  provider_not_sandbox: {
    state: 'provider_unavailable',
    message: 'That payment method is not taking test payments yet. Choose another one.',
    retryable: false,
  },
  provider_unavailable: {
    state: 'provider_unavailable',
    message: 'That payment method is not ready yet. Choose another one.',
    retryable: false,
  },
  attempt_in_progress: {
    state: 'duplicate_prevention',
    message: 'This payment is already being prepared. Wait a moment before trying again.',
    retryable: true,
  },
  attempt_not_claimed: {
    state: 'attempt_failed',
    message: 'We could not start this checkout. Please try again.',
    retryable: true,
  },
  attempt_not_valid: {
    state: 'attempt_invalid',
    message: 'This checkout attempt is no longer valid. Refresh the page and try again.',
    retryable: true,
  },
  account_check_failed: {
    state: 'account_check_failed',
    message: 'We could not check your account right now. Please try again.',
    retryable: true,
  },
  account_not_allowed: {
    state: 'account_not_allowed',
    message: 'This account cannot start a payment right now. Please contact support.',
    retryable: false,
  },
  basket_empty: {
    state: 'basket_empty',
    message: 'Your bag is empty. Add something before checking out.',
    retryable: false,
  },
  name_not_valid: {
    state: 'details_invalid',
    message: 'Enter your full name to continue.',
    retryable: false,
  },
  phone_not_valid: {
    state: 'details_invalid',
    message: 'Enter a valid phone number to continue.',
    retryable: false,
  },
  email_not_valid: {
    state: 'details_invalid',
    message: 'Enter a valid email address to receive your payment receipt.',
    retryable: false,
  },
  fulfilment_not_valid: {
    state: 'details_invalid',
    message: 'Choose a valid delivery or pickup option.',
    retryable: false,
  },
  address_not_valid: {
    state: 'details_invalid',
    message: 'Enter your delivery address, State and LGA.',
    retryable: false,
  },
  item_not_valid: {
    state: 'basket_changed',
    message: 'One of the items in your bag is no longer available. Review your bag to continue.',
    retryable: false,
  },
  item_duplicated: {
    state: 'basket_changed',
    message: 'Your bag lists the same item twice. Review your bag to continue.',
    retryable: false,
  },
  quantity_not_valid: {
    state: 'basket_changed',
    message: 'One of the items in your bag has an invalid quantity. Review your bag to continue.',
    retryable: false,
  },
  stock_unavailable: {
    state: 'stock_unavailable',
    message: 'Some items in your bag just sold out. Review your bag to continue.',
    retryable: false,
  },
  order_not_created: {
    state: 'order_failed',
    message: 'We could not create your order. Nothing was charged. Please try again.',
    retryable: true,
  },
  total_not_valid: {
    state: 'order_failed',
    message: 'The order total could not be calculated. Please contact the store.',
    retryable: false,
  },
  currency_not_supported: {
    state: 'provider_unavailable',
    message: 'This currency is not available for checkout yet.',
    retryable: false,
  },
  country_not_supported: {
    state: 'provider_unavailable',
    message: 'This payment method is not available in your country yet.',
    retryable: false,
  },
  payment_link_ready: {
    state: 'payment_link_ready',
    message: 'Your payment link is ready. Continue with the payment you were given.',
    retryable: false,
  },
  payment_link_invalid: {
    state: 'payment_link_invalid',
    message: 'We received an invalid payment link. Please contact support before trying again.',
    retryable: false,
  },
  payment_link_missing: {
    state: 'payment_link_missing',
    message: 'The payment link is missing. Check your order or contact support before trying again.',
    retryable: false,
  },
  payment_failed: {
    state: 'payment_failed',
    message: 'We could not confirm the checkout result. Check your order or contact support before trying again.',
    retryable: true,
  },
};

/**
 * Turns a backend machine code into the state the interface shows.
 * An unknown code is still handled honestly: it is never treated as success.
 */
export function errorCodeToUiState(code) {
  const key = String(code || '').trim().toLowerCase();
  const known = CHECKOUT_ERROR_CODES[key];
  if (known) return { code: key, ...known };
  return {
    code: key || 'payment_failed',
    state: 'payment_failed',
    message: 'We could not confirm the checkout result. Check your order or contact support before trying again.',
    retryable: true,
  };
}

/**
 * The payment state the backend reported, with its wording.
 * An unknown state is shown as a neutral "being checked" state, never as paid.
 */
export function paymentStateMeta(state) {
  const key = String(state || '').trim().toLowerCase();
  if (PAYMENT_STATES[key]) return { key, ...PAYMENT_STATES[key] };
  return {
    key: key || 'unknown',
    label: 'Payment being checked',
    tone: 'pending',
    headline: 'We are checking this payment.',
    detail: 'No verified payment can be shown yet. Refresh this page to check again, or contact support before paying again.',
  };
}

/** A browser return or a successful-looking state alone is not payment proof. */
export function hasVerifiedPayment(payment) {
  return Boolean(payment
    && ['successful', 'refunded'].includes(String(payment.status || '').toLowerCase())
    && payment.reconciliation_status === 'verified');
}

/**
 * A UUID version 4 for one checkout attempt.
 *
 * The same id is reused when a shopper retries, so the backend replays the
 * first result instead of charging twice.
 */
export function createCheckoutAttemptId() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * The order reference a customer types, without the provider prefix.
 * The database stores the bare reference; the provider transaction reference
 * adds "PAXI-", so the prefix is removed before a lookup.
 */
export function normaliseReference(value) {
  const raw = String(value || '').trim().toUpperCase();
  return raw.startsWith('PAXI-') ? raw.slice(5) : raw;
}

/** Only an https link on a known payment host is followed. */
export function isAllowedPaymentLink(value, provider) {
  let url;
  try {
    url = new URL(String(value || ''));
  } catch (_) {
    return false;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  const hosts = PAYMENT_HOSTS[String(provider || '').toLowerCase()];
  if (!hosts) return false;
  const host = url.hostname.toLowerCase();
  // Exact sandbox host returned by the authenticated Flutterwave v3 API.
  // Do not trust the rest of dev-flutterwave.com or this host's subdomains.
  if (String(provider || '').toLowerCase() === 'flutterwave' &&
      host === 'checkout-v2.dev-flutterwave.com') return true;
  return hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

async function readJson(response) {
  return response.json().catch(() => ({}));
}

async function postRpc({ supabaseUrl, anonKey, accessToken, name, params }) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken || anonKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(params || {}),
  });
  const payload = await readJson(response);
  if (!response.ok) {
    const error = new Error(payload?.message || payload?.hint || 'We could not load that information.');
    error.status = response.status;
    error.code = payload?.code || '';
    throw error;
  }
  return payload;
}

/**
 * The payment methods the backend will accept for a country and a currency.
 *
 * The registry decides: a provider that is switched off, that is not in
 * sandbox mode, or whose "initiate payment" capability has not been
 * confirmed in the database is not offered to a shopper.
 */
export async function fetchPaymentOptions({ supabaseUrl, anonKey, countryCode = 'NG', currency = 'NGN' }) {
  const payload = await postRpc({
    supabaseUrl,
    anonKey,
    name: 'get_available_payment_methods',
    params: {
      p_country_code: String(countryCode || 'NG').toUpperCase(),
      p_currency: String(currency || 'NGN').toUpperCase(),
    },
  });
  const providers = Array.isArray(payload?.providers) ? payload.providers : [];
  return {
    countryCode: String(payload?.country_code || countryCode || 'NG').toUpperCase(),
    currency: String(payload?.currency || currency || 'NGN').toUpperCase(),
    providers: providers
      .filter((provider) => provider && provider.capabilities && provider.capabilities.initiate_payment === 'confirmed')
      .filter((provider) => String(provider.environment || '').toLowerCase() === 'sandbox')
      .map((provider) => ({
        provider: String(provider.provider || ''),
        displayName: String(provider.display_name || provider.provider || ''),
        environment: String(provider.environment || ''),
        methods: Array.isArray(provider.payment_methods) ? provider.payment_methods.map(String) : [],
        supportedCountries: Array.isArray(provider.supported_countries) ? provider.supported_countries.map(String) : [],
        supportedCurrencies: Array.isArray(provider.supported_currencies) ? provider.supported_currencies.map(String) : [],
        capabilities: provider.capabilities || {},
      })),
  };
}

/**
 * The money rules the backend applies: the commission rate, the settlement
 * waiting period and the currency GOKEYA settles in.
 */
export async function fetchFinancialRules({ supabaseUrl, anonKey, accessToken }) {
  const settings = await postRpc({
    supabaseUrl,
    anonKey,
    accessToken,
    name: 'get_financial_rules',
    params: {},
  });
  const currency = settings?.currency || {};
  const commission = settings?.commission || {};
  const settlement = settings?.settlement || {};
  const commissionBps = Number.isFinite(Number(commission.commission_bps))
    ? Number(commission.commission_bps)
    : 500;
  return {
    currency: String(currency.default || 'NGN').toUpperCase(),
    supportedCurrencies: Array.isArray(currency.supported) && currency.supported.length
      ? currency.supported.map((code) => String(code).toUpperCase())
      : [String(currency.default || 'NGN').toUpperCase()],
    commissionBps,
    commissionPercent: commissionBps / 100,
    waitingPeriodHours: Number.isFinite(Number(settlement.waiting_period_hours))
      ? Number(settlement.waiting_period_hours)
      : 48,
  };
}

/**
 * Starts a payment through the provider-independent checkout.
 *
 * The request carries the customer's own session token. The backend reads the
 * customer from that token, never from the body, and refuses a request with
 * no verified Turnstile token.
 */
export async function createPayment({ supabaseUrl, anonKey, accessToken, payload }) {
  if (!accessToken) {
    const error = new Error('Sign in to complete this payment.');
    error.code = 'not_signed_in';
    throw error;
  }
  const response = await fetch(`${supabaseUrl}/functions/v1/create-payment`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload || {}),
  });
  const data = await readJson(response);
  if (!response.ok) {
    const error = new Error(data?.error || 'We could not start the payment. Please try again.');
    error.code = data?.code || 'payment_failed';
    error.status = response.status;
    throw error;
  }
  return data;
}

const TURNSTILE_SCRIPT_ID = 'turnstile-script';
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * Renders the Turnstile widget the backend requires on every checkout.
 *
 * The server checks the token's action ("checkout") and the hostname it was
 * issued for, so a token from another site is refused. When no site key is
 * configured the widget cannot run and the checkout says so honestly.
 */
export function loadTurnstile({ siteKey, container, action = 'checkout', onToken, onExpired, onError }) {
  if (!siteKey) return { status: 'not_configured', reset() {}, remove() {} };

  const target = typeof container === 'string' ? document.querySelector(container) : container;
  if (!target) return { status: 'missing_container', reset() {}, remove() {} };

  let widgetId = null;
  let removed = false;

  const render = () => {
    if (removed || !window.turnstile || widgetId !== null) return;
    widgetId = window.turnstile.render(target, {
      sitekey: siteKey,
      action,
      callback: (token) => { if (typeof onToken === 'function') onToken(token); },
      'expired-callback': () => { if (typeof onExpired === 'function') onExpired(); },
      'error-callback': () => { if (typeof onError === 'function') onError(); },
    });
  };

  const start = () => {
    if (window.turnstile) {
      render();
      return;
    }
    let script = document.getElementById(TURNSTILE_SCRIPT_ID);
    if (!script) {
      script = document.createElement('script');
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SRC;
      script.async = true;
      script.defer = true;
      document.head.append(script);
    }
    script.addEventListener('load', render, { once: true });
    script.addEventListener('error', () => {
      if (typeof onError === 'function') onError();
    }, { once: true });
  };

  start();

  return {
    status: 'loading',
    reset() {
      if (widgetId !== null && window.turnstile) {
        try { window.turnstile.reset(widgetId); } catch (_) { /* the widget may be gone */ }
      }
    },
    remove() {
      removed = true;
      if (widgetId !== null && window.turnstile) {
        try { window.turnstile.remove(widgetId); } catch (_) { /* the widget may be gone */ }
        widgetId = null;
      }
    },
  };
}

/**
 * The refund states the backend reports for an order, with their wording.
 */
export const REFUND_STATES = {
  requested: { label: 'Refund requested', tone: 'pending' },
  processing: { label: 'Refund processing', tone: 'pending' },
  successful: { label: 'Refunded', tone: 'muted' },
  failed: { label: 'Refund failed', tone: 'danger' },
  rejected: { label: 'Refund rejected', tone: 'danger' },
  reversed: { label: 'Refund reversed', tone: 'muted' },
};

export function refundStateMeta(status) {
  const key = String(status || '').trim().toLowerCase();
  if (REFUND_STATES[key]) return { key, ...REFUND_STATES[key] };
  return { key: key || 'unknown', label: key ? key.replace(/_/g, ' ') : 'Refund', tone: 'muted' };
}

/** The escaped ampersand, for query strings inside HTML attributes. */
export const HTML_AMP = AMP;

/* ---------------------------------------------------------------------------
   The hosted payment link.

   The backend deliberately does not let a customer read the payment link
   from the database: it is a customer secret. The only place the customer
   receives it is the response of create-payment, so the browser keeps it in
   this session for as long as the checkout needs it.
   --------------------------------------------------------------------------- */

const PAYMENT_LINK_KEY = 'paxi-payment-link';

export function rememberPaymentLink(reference, link, provider = '') {
  if (!reference || !link) return;
  try {
    sessionStorage.setItem(PAYMENT_LINK_KEY, JSON.stringify({ reference, link, provider }));
  } catch (_) { /* private browsing */ }
}

/** The hosted payment link for an order, when this browser still holds it. */
export function storedPaymentLink(reference, provider = '') {
  try {
    const stored = JSON.parse(sessionStorage.getItem(PAYMENT_LINK_KEY) || 'null');
    if (!stored || !stored.link) return '';
    if (stored.reference && normaliseReference(stored.reference) !== normaliseReference(reference)) return '';
    const storedProvider = String(provider || stored.provider || '').trim().toLowerCase();
    return isAllowedPaymentLink(stored.link, storedProvider) ? String(stored.link) : '';
  } catch (_) {
    return '';
  }
}

export function forgetPaymentLink(reference) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(PAYMENT_LINK_KEY) || 'null');
    if (!stored) return;
    if (stored.reference && normaliseReference(stored.reference) !== normaliseReference(reference)) return;
    sessionStorage.removeItem(PAYMENT_LINK_KEY);
  } catch (_) { /* private browsing */ }
}
