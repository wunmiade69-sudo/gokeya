/* Public, read-only guidance shared by the SPA and Pages Functions.
 * No account data, provider calls or capability switches belong here. */
const GUIDES = [
  {
    id: 'orders', title: 'Orders & delivery', summary: 'Find your order and understand delivery updates.',
    body: `<ol><li>Open <a href="/order-track">Track order</a>.</li><li>Enter your order reference and the phone number used at checkout.</li><li>For signed-in purchases, you can also check <a href="/account?section=orders">My orders</a>.</li></ol>
      <p>Delivery options and any delivery fee are shown at checkout. Courier movement, when available, is private: sign in to the account that placed the order.</p>
      <p>For an urgent issue, <a href="/support">contact support</a> with your order reference. Share a delivery confirmation code only when you have received your order.</p>`,
  },
  {
    id: 'payments', title: 'Payments & refunds', summary: 'Check confirmation before trying a payment again.',
    body: `<p>Your order is confirmed only after GOKEYA independently verifies the payment with the payment provider. A browser redirect alone is not proof of payment.</p>
      <p>If a payment is pending or you were charged without confirmation, check the order status and <a href="/support">contact support</a> before paying again. Include your order reference, but never send a card PIN, password or one-time sign-in code.</p>
      <p>Payment methods are available only when configured for this site. This preview does not enable live payments. Refund status comes from the payment record; contacting support does not itself approve or complete a refund.</p>`,
  },
  {
    id: 'account', title: 'Sign-in & account recovery', summary: 'Use your existing account or reset your password.',
    body: `<p>Use <a href="/login">Sign in</a> for your existing GOKEYA account. If you have forgotten your password, request a secure link from <a href="/forgot-password">Forgot password</a>. Check your inbox and spam folder, or email support if you still cannot get access.</p>
      <p>Changing your email requires confirmation at the new address. Keep access to your current email until the change is confirmed. Authenticator MFA still applies wherever required.</p>
      <p>Customer, merchant, courier and staff pages use the existing account system. Joining links do not grant permissions or remove approval or MFA checks.</p>`,
  },
  {
    id: 'passkeys', title: 'Passkeys & device security', summary: 'What is available now, and what is still being prepared.',
    body: `<p><strong>Passkey sign-in is not available yet.</strong> The browser integration is prepared, but hosted setup and the required server-side security checks have not been completed and verified. Continue using the existing sign-in options.</p>
      <p><strong>New-device email-code verification is not enforced yet.</strong> An ordinary email sign-in code or a browser’s saved-device flag is not the required new-device security check. Authenticator MFA still applies wherever required.</p>
      <p>On supported devices, a fingerprint, face or device PIN can unlock a passkey. Biometric data stays on your device; GOKEYA does not capture it. A compatible device alone does not enable passkeys on this site.</p>
      <p>Never share passwords, authenticator codes or recovery links. <a href="/forgot-password">Reset your password</a> or <a href="/support">contact support</a> if you suspect someone else has access.</p>`,
  },
  {
    id: 'portals', title: 'Merchants, couriers & joining links', summary: 'Get to the right workspace without creating another account.',
    body: `<p><a href="/join/merchant">Merchant joining</a> explains business onboarding and links to merchant sign-in. Creating an account does not open a store. Online merchant application submission is not available here yet; contact the team to arrange onboarding.</p>
      <p>Use the <a href="/courier">Courier dashboard</a> for courier applications and delivery work. Ownership, identity, approval and role checks still apply. A public joining link or QR code is not a private invitation, an approval or an access grant.</p>
      <p><a href="/share">Share GOKEYA</a> sends a public customer joining link without personal information. Staff access remains restricted; there is no public staff registration link.</p>`,
  },
  {
    id: 'merchant-fees', title: 'Prices & merchant commission', summary: 'Understand the listed price and the merchant deduction.',
    body: `<p>Commission is paid by the merchant. It is not an automatic shopper surcharge or discount.</p>
      <p>For a ₦10,000 product with a ₦500 merchant commission, the shopper product price stays <strong>₦10,000</strong> and the merchant product proceeds are <strong>₦9,500</strong>, before any other separately disclosed adjustments. Any delivery fee is shown separately at checkout.</p>
      <p>A separate, authorised discount applies only when its own conditions are met. Merchants can review actual deductions in their Finance workspace.</p>`,
  },
  {
    id: 'privacy', title: 'Privacy & account choices', summary: 'Find consent controls, policies and account-closure details.',
    body: `<p>Manage optional analytics and advertising consent from <a href="/privacy">Privacy</a> or your account’s Legal & privacy section. Your marketing choice is remembered on this device only. Essential cart storage remains available.</p>
      <p>Account-closure consequences are shown in Profile & settings and again before confirmation. Read them before continuing: closing an account removes personal details and prevents further sign-in, while retained order records support accounting and refunds.</p>
      <p>Approved <a href="/terms">terms</a>, <a href="/privacy">privacy</a> and <a href="/shipping-returns">shipping & returns</a> policies are still pending owner review. This guide is not a replacement for those policies.</p>`,
  },
];

export function helpPageMarkup({ topic = '' } = {}) {
  // Only a known topic can affect markup. Never interpolate a query value.
  const selected = GUIDES.some(guide => guide.id === topic) ? topic : '';
  return `<div class="support-wrap help-page">
    <header class="support-hero"><span class="eyebrow">HELP &amp; GUIDES</span>
      <h1>A little guidance. A clearer next step.</h1>
      <p>Choose a topic for practical steps and answers.</p>
      <div class="help-actions"><a class="button button-primary" href="/order-track">Track an order</a><a class="button button-light" href="/support">Contact support</a></div>
    </header>
    <section class="help-topics" aria-label="Help topics">${GUIDES.map(guide => `
      <details class="help-topic" id="help-${guide.id}"${guide.id === selected ? ' open' : ''}>
        <summary><span><strong>${guide.title}</strong><span class="help-topic-description">${guide.summary}</span></span></summary>
        <div class="help-topic-body">${guide.body}</div>
      </details>`).join('')}
    </section>
    <aside class="help-contact"><h2>Still need a hand?</h2><p><a href="/support">Send a support request</a> or email <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a>. Include your order reference if you have one. Never send passwords or sign-in codes.</p></aside>
  </div>`;
}
