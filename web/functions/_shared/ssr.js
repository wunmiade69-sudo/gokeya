import { ratingMarkup } from '../../product-rating.js';

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

export function money(kobo) {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 2 }).format((Number(kobo) || 0) / 100);
}

export async function callRpc(env, name, params) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) throw new Error('Store not configured');
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  if (!response.ok) throw new Error(`Public catalogue request failed (${response.status})`);
  return response.json();
}

const ICONS = {
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
  search: '<svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9 12 3l9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21V12h6v9"/></svg>',
  cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M2 2h3l2.4 12.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 6H6"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M3 12h18M3 18h12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
};

export function productCard(product) {
  const image = product.image_url && /^https:\/\//i.test(product.image_url) ? `<img loading="lazy" src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}">` : '<span class="product-placeholder">P</span>';
  const price = product.sale_price_kobo ?? product.price_kobo;
  const oldPrice = product.sale_price_kobo != null && Number(product.sale_price_kobo) < Number(product.price_kobo) ? `<span class="old-price">${money(product.price_kobo)}</span>` : '';
  // A rating is rendered only when an approved review exists.
  const rating = ratingMarkup(product);
  const heart = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>';
  return `<article class="product-card"><a href="/product/${encodeURIComponent(product.product_id)}" class="product-image" aria-label="View ${escapeHtml(product.name)}">${image}</a><button class="wishlist-btn" type="button" data-wishlist-id="${escapeHtml(product.product_id)}" aria-pressed="false" aria-label="Save to wishlist">${heart}</button><div class="product-info"><span class="product-store">${escapeHtml(product.store_name || '')}</span><h3><a href="/product/${encodeURIComponent(product.product_id)}">${escapeHtml(product.name)}</a></h3>${rating}<p class="product-description">${escapeHtml((product.description || '').slice(0, 76))}</p><div class="product-bottom"><span class="product-price">${money(price)}${oldPrice}</span><a class="add-button" href="/product/${encodeURIComponent(product.product_id)}">View product</a></div></div></article>`;
}

const HEADER = `<header class="site-header"><a class="brand" href="/" aria-label="GOKEYA — Marketplace by GOKE, home"><img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA — Marketplace by GOKE" class="brand-img brand-full"><img src="/assets/brand/gokeya-compact.svg" alt="GOKEYA — Marketplace by GOKE" class="brand-img brand-compact"></a><nav class="desktop-nav desktop-nav--public" aria-label="Main navigation"><a href="/discover">Discover</a><a href="/categories">Categories</a><a href="/order-track">Track order</a><a href="/#how-it-works">How it works</a></nav><nav class="desktop-nav desktop-nav--customer" aria-label="Shopping navigation"><a href="/discover">Discover</a><a href="/categories">Categories</a><a href="/wishlist">Wishlist</a><a href="/account?section=orders">My orders</a></nav><form class="header-search" id="header-search" role="search" action="/discover" method="get">${ICONS.search}<label class="sr-only" for="header-search-input">Search products</label><input id="header-search-input" type="search" name="q" placeholder="Search products" autocomplete="off"><button type="submit">Search</button></form><a class="header-search-open" href="/discover" aria-label="Search products"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></a><div class="header-actions"><button class="mobile-menu-btn" id="mobile-menu-open" type="button" aria-label="Open menu" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><a class="header-link desktop-only" href="/help">Help</a><a class="header-link desktop-only" href="/login">Sign in</a><a class="button button-primary header-cta desktop-only" href="/register">Create account</a><a class="mobile-account-btn" href="/login" aria-label="Sign in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg></a><button class="cart-button" id="open-cart" type="button" aria-label="Open shopping cart">${ICONS.bag} <span class="cart-label">Bag</span> <span id="cart-count">0</span></button></div></header>`;

const MOBILE_NAV = `<nav class="mobile-bottom-nav bottom-nav--public" aria-label="Quick navigation"><a href="/discover">${ICONS.search}Discover</a><a href="/categories">${ICONS.list}Categories</a><a href="/order-track">${ICONS.list}Track</a><button type="button" id="mobile-cart-open" aria-label="Open bag">${ICONS.bag}Bag <span id="mobile-cart-count" class="mobile-cart-count">0</span></button></nav><nav class="mobile-bottom-nav bottom-nav--customer" aria-label="Shopping navigation"><a href="/discover">${ICONS.search}Discover</a><a href="/categories">${ICONS.list}Categories</a><a href="/wishlist"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>Wishlist</a><button type="button" id="mobile-cart-open-customer" aria-label="Open bag">${ICONS.bag}Bag <span id="mobile-cart-count-customer" class="mobile-cart-count">0</span></button><a href="/account"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>Account</a></nav>`;

const FOOTER = `<footer class="site-footer"><a class="brand" href="/" aria-label="GOKEYA — Marketplace by GOKE, home"><img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA — Marketplace by GOKE"></a><nav class="footer-links" aria-label="Footer"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/shipping-returns">Shipping & returns</a><a href="/help">Help &amp; guides</a><a href="/support">Support</a><a href="/share">Share GOKEYA</a></nav><span class="copyright">© <span id="year"></span> GOKEYA · A marketplace by GOKE · Technology That Moves You Forward.</span></footer>`;

const CART_DIALOG = `<dialog id="cart-dialog" class="cart-dialog" aria-labelledby="cart-dialog-title">
  <div class="dialog-head"><h2 id="cart-dialog-title">Your bag</h2><button class="icon-button" type="button" id="close-cart" aria-label="Close bag" autofocus>×</button></div>
  <p id="cart-summary" class="cart-summary" role="status" aria-live="polite" aria-atomic="true"></p>
  <div id="cart-lines" aria-busy="false"></div>
  <div class="cart-footer"><div class="cart-subtotal"><span>Product subtotal</span><strong id="cart-subtotal">₦0.00</strong></div><p class="cart-delivery-note">Delivery options and any delivery fee are shown at checkout.</p><a class="button button-primary btn-full" id="cart-checkout" href="/checkout" aria-disabled="true">Continue to checkout ${ICONS.arrow}</a></div>
</dialog>`;

export function page({ title, description, canonical, body, schema, status = 200 }) {
  const structured = schema ? `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#1D0A36"><meta name="description" content="${escapeHtml(description)}"><meta property="og:type" content="website"><meta property="og:site_name" content="GOKEYA"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:image" content="/assets/brand/png/og-image-gokeya.png"><meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${escapeHtml(canonical)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" type="image/png" sizes="192x192" href="/assets/brand/png/gokeya-192.png"><link rel="icon" type="image/png" sizes="512x512" href="/assets/brand/png/gokeya-512.png"><link rel="apple-touch-icon" href="/assets/brand/png/apple-touch-icon-gokeya.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;family=Manrope:wght@400;500;600;700;800&amp;family=Inter:wght@400;500;600;700;800&amp;family=Sora:wght@500;600;700;800&amp;display=swap" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;family=Manrope:wght@400;500;600;700;800&amp;family=Inter:wght@400;500;600;700;800&amp;family=Sora:wght@500;600;700;800&amp;display=swap"></noscript><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/market-carousel.css"><link rel="stylesheet" href="/product-review.css"><link rel="stylesheet" href="/product-reviews.css"><link rel="stylesheet" href="/product-discovery.css"><link rel="stylesheet" href="/trust-section.css"><link rel="stylesheet" href="/portal-login.css"><link rel="stylesheet" href="/customer-dashboard.css"><link rel="stylesheet" href="/payment.css"><link rel="stylesheet" href="/admin-dashboard.css"><link rel="stylesheet" href="/admin-location.css"><link rel="stylesheet" href="/admin-risk.css"><link rel="stylesheet" href="/admin-delivery.css"><link rel="stylesheet" href="/promotions.css"><link rel="stylesheet" href="/referrals.css"><title>${escapeHtml(title)}</title>${structured}<script type="module" src="/app.js"></script></head><body><a class="skip-link" href="#app">Skip to content</a>${HEADER}<main id="app" class="app-shell">${body}</main><div class="mobile-menu" id="mobile-menu" hidden><nav aria-label="Mobile menu"><a href="/discover">Discover</a><a href="/categories">Categories</a><a href="/order-track">Track order</a><a href="/support">Customer support</a><a href="/login">Sign in</a><a href="/register">Create account</a></nav><p>Need help? <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a></p></div>${MOBILE_NAV}${FOOTER}<div id="toast" class="toast" role="status" aria-live="polite"></div>${CART_DIALOG}</body></html>`;
  const shellHtml = html.replace('<head>', '<head><script src="/portal-shell-bootstrap.js"></script><link rel="stylesheet" href="/portal-experience.css">');
  return new Response(shellHtml, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': status === 200 ? 'public, max-age=120, s-maxage=600' : 'no-store',
    'Retry-After': status === 503 ? '30' : '0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://connect.facebook.net https://www.googletagmanager.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co https://www.google-analytics.com https://region1.google-analytics.com https://www.facebook.com https://connect.facebook.net https://challenges.cloudflare.com; font-src 'self' data: https://fonts.gstatic.com; frame-src 'self' https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://checkout.flutterwave.com https://*.flutterwave.com",
  } });
}
