/*
 * GOKEYA — Customer product reviews & ratings (self-contained ES module).
 *
 * PUBLIC API
 *   renderProductReviews(container, ctx) -> Promise<{ destroy(), refresh() }>
 *   mountProductRatings(container, productId, ctx) -> Promise<{ destroy() }>
 *
 * ctx = {
 *   supabaseUrl, anonKey,
 *   getUser(), getSession(), toast(message, type), money(kobo),
 *   escapeHtml(value), navigate(path),
 *   // Optional / integration hints:
 *   productId,            // scope the workspace to one product
 *   merchantId, isMerchant, mode: 'merchant',  // merchant workspace context
 *   isAdmin, isStaff(role)                     // advisory only; server decides
 * }
 *
 * DATA INTEGRITY
 *   - Aggregates come ONLY from public.submit/... RPCs backed by APPROVED
 *     reviews. With zero approved reviews the UI says "No reviews yet" and
 *     shows no numeric rating. No sample or invented ratings are ever shown.
 *   - "Verified purchase" is rendered ONLY when product_reviews.verified_purchase
 *     is true in the database.
 *   - Eligibility (delivered purchase) and one-review-per-user are enforced by
 *     public.submit_product_review (SECURITY DEFINER). The client checks below
 *     are display-only and are never trusted by the server.
 *   - Moderation is enforced by public.admin_moderate_review (staff + aal2).
 *   - Every displayed string is escaped; links are never built from raw input.
 *
 * CSS: product-reviews.css (all selectors are prv- prefixed).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITLE_MIN = 3;
const TITLE_MAX = 120;
const BODY_MIN = 10;
const BODY_MAX = 4000;
const REVIEW_SELECT = 'review_id,product_id,user_id,rating,title,body,is_approved,verified_purchase,merchant_id,created_at';

const ICONS = {
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pen: '<path d="M12 19h7"/><path d="M15 4l5 5L8 21H3v-5Z"/>',
};

function fallbackEscape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function fallbackMoney(kobo) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency', currency: 'NGN', minimumFractionDigits: 2,
  }).format((Number(kobo) || 0) / 100);
}

function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-NG', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

function isMissingSchema(err) {
  return err?.status === 404 || err?.code === '42P01' || err?.code === '42703'
    || /42P01|42703|does not exist|schema cache|undefined column/i.test(String(err?.message || ''));
}

function normalizeError(err) {
  if (err?.code === 'AUTH') return err.message;
  if (isMissingSchema(err)) {
    return 'The reviews feature is not deployed yet. Apply migration 0039 before using it.';
  }
  return err?.message || 'Something went wrong. Please try again.';
}

function createClient(ctx, isDead) {
  const base = String(ctx.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(ctx.anonKey || '');
  const aborter = new AbortController();
  const signal = aborter.signal;

  const esc = (value) => {
    if (typeof ctx.escapeHtml === 'function') {
      try { return String(ctx.escapeHtml(value)); } catch (_) { /* fall through */ }
    }
    return fallbackEscape(value);
  };
  const money = (value) => {
    if (typeof ctx.money === 'function') {
      try { return String(ctx.money(value)); } catch (_) { /* fall through */ }
    }
    return fallbackMoney(value);
  };
  const toast = (message, type = 'info') => {
    if (typeof ctx.toast === 'function') {
      try { ctx.toast(message, type); return; } catch (_) { /* fall through */ }
    }
    if (typeof console !== 'undefined' && console.info) console.info('[GOKEYA reviews]', message);
  };
  const session = () => {
    try { return (typeof ctx.getSession === 'function' && ctx.getSession()) || null; }
    catch (_) { return null; }
  };
  const user = () => {
    try { return (typeof ctx.getUser === 'function' && ctx.getUser()) || session()?.user || null; }
    catch (_) { return null; }
  };
  const token = () => session()?.access_token || '';
  const uid = () => {
    const id = user()?.id || session()?.user?.id;
    return id ? String(id) : '';
  };

  function headers(auth) {
    const result = {
      apikey: anonKey,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (auth && token()) result.Authorization = `Bearer ${token()}`;
    return result;
  }

  async function parse(response) {
    const text = await response.text().catch(() => '');
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const err = new Error(payload?.message || payload?.hint || payload?.detail || `Request failed (${response.status})`);
      err.status = response.status;
      err.code = payload?.code || '';
      throw err;
    }
    return payload;
  }

  async function api(path, { method = 'GET', body, prefer, auth = false } = {}) {
    if (!base || !anonKey) throw Object.assign(new Error('Supabase configuration is missing.'), { code: 'CONFIG' });
    let response;
    try {
      response = await fetch(`${base}/rest/v1/${path}`, {
        method,
        headers: headers(auth),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch (networkError) {
      if (isDead()) throw new Error('Cancelled');
      const err = new Error('Could not reach GOKEYA. Check your connection and try again.');
      err.cause = networkError;
      throw err;
    }
    return parse(response);
  }

  async function rpc(name, params = {}, { auth = false } = {}) {
    if (!base || !anonKey) throw Object.assign(new Error('Supabase configuration is missing.'), { code: 'CONFIG' });
    let response;
    try {
      response = await fetch(`${base}/rest/v1/rpc/${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: headers(auth),
        body: JSON.stringify(params),
        signal,
      });
    } catch (networkError) {
      if (isDead()) throw new Error('Cancelled');
      const err = new Error('Could not reach GOKEYA. Check your connection and try again.');
      err.cause = networkError;
      throw err;
    }
    return parse(response);
  }

  return {
    base, anonKey, aborter, signal, esc, money, toast, session, user, token, uid, api, rpc,
    icon(name, extra = '') {
      return `<svg class="prv-ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.star}</svg>`;
    },
    stars(rating, extra = '') {
      const value = Number(rating) || 0;
      const rounded = Math.round(value);
      return `<span class="prv-stars ${extra}" role="img" aria-label="${value ? `${value} out of 5 stars` : 'Not rated'}">${
        Array.from({ length: 5 }, (_, i) => `<svg class="prv-star${i < rounded ? ' is-filled' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS.star}</svg>`).join('')
      }</span>`;
    },
    average(value) {
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? number.toFixed(2) : null;
    },
    async isStaff() {
      if (ctx.isAdmin === true) return true;
      if (typeof ctx.isStaff === 'function') {
        try { if (ctx.isStaff(null) || ctx.isStaff('admin')) return true; } catch (_) { /* fall through */ }
      }
      if (!token()) return false;
      try { return (await rpc('is_staff', {}, { auth: true })) === true; }
      catch (_) { return false; }
    },
    async loadAggregate(productId) {
      const result = await rpc('public_product_rating', { p_product_id: String(productId) });
      const row = Array.isArray(result) ? result[0] : result;
      return {
        average_rating: Number(row?.average_rating) || 0,
        review_count: Number(row?.review_count) || 0,
      };
    },
    async loadApprovedReviews(productId, limit = 30) {
      const path = `product_reviews?product_id=eq.${encodeURIComponent(String(productId))}&is_approved=eq.true&select=${encodeURIComponent(REVIEW_SELECT)}&order=created_at.desc&limit=${limit}`;
      const rows = await api(path);
      return Array.isArray(rows) ? rows : [];
    },
    async loadPurchasedFlag(productId) {
      // Display-only hint. The server RPC re-checks this independently.
      const current = uid();
      if (!current || !UUID_RE.test(String(productId))) return { purchased: false, ownReview: null };
      const itemPath = `order_items?product_id=eq.${encodeURIComponent(String(productId))}&select=order_id,orders!inner(status,customer_user_id)&limit=200`;
      let purchased = false;
      try {
        const items = await api(itemPath, { auth: true });
        purchased = (Array.isArray(items) ? items : []).some((item) => {
          const order = Array.isArray(item.orders) ? item.orders[0] : item.orders;
          return order?.status === 'delivered' && String(order?.customer_user_id) === current;
        });
      } catch (_) { purchased = false; }
      let ownReview = null;
      try {
        const rows = await api(`product_reviews?product_id=eq.${encodeURIComponent(String(productId))}&user_id=eq.${encodeURIComponent(current)}&select=review_id,rating,title,body,is_approved&limit=1`, { auth: true });
        ownReview = Array.isArray(rows) ? (rows[0] || null) : null;
      } catch (_) { ownReview = null; }
      return { purchased, ownReview };
    },
    destroy() { aborter.abort(); },
  };
}

/* ------------------------------------------------------------------ */
/* Full reviews workspace                                              */
/* ------------------------------------------------------------------ */

function createReviewsWorkspace(container, ctx = {}) {
  const state = {
    destroyed: false,
    busy: false,
    productId: UUID_RE.test(String(ctx.productId || '')) ? String(ctx.productId) : '',
    merchantMode: Boolean(ctx.isMerchant || ctx.mode === 'merchant' || ctx.merchantId),
    staff: false,
    aggregate: null,
    reviews: [],
    productNames: new Map(),
    purchased: false,
    ownReview: null,
    error: '',
    notice: null,
    modal: null,
  };
  const client = createClient(ctx, () => state.destroyed);
  const { esc, icon, stars } = client;

  function loadingShell() {
    container.innerHTML = `<div class="prv-app">
      <div class="prv-head prv-head--skeleton"><div class="prv-skel prv-skel--title"></div><div class="prv-skel prv-skel--line"></div></div>
      <div class="prv-loading" role="status" aria-label="Loading reviews">
        ${[1, 2, 3].map(() => `<div class="prv-skel-card"><div class="prv-skel prv-skel--star"></div><div class="prv-skel-lines"><div class="prv-skel" style="width:60%"></div><div class="prv-skel" style="width:88%"></div><div class="prv-skel" style="width:42%"></div></div></div>`).join('')}
      </div>
    </div>`;
  }

  function bootstrapError(message) {
    container.innerHTML = `<div class="prv-bootstrap-error" role="alert"><strong>Reviews are unavailable</strong><p>${esc(normalizeError(message))}</p></div>`;
  }

  async function loadProductNames() {
    state.productNames = new Map();
    const ids = [...new Set(state.reviews.map((r) => r.product_id).filter((id) => UUID_RE.test(String(id))))];
    if (!ids.length) return;
    try {
      const rows = await client.api(`products?product_id=in.(${ids.join(',')})&select=product_id,name&limit=200`);
      (Array.isArray(rows) ? rows : []).forEach((row) => state.productNames.set(String(row.product_id), String(row.name || '')));
    } catch (_) {
      // Product names are a nicety; the raw id is never shown as a name.
    }
  }

  async function reload() {
    state.error = '';
    state.aggregate = state.productId ? await client.loadAggregate(state.productId) : null;
    let path = `product_reviews?select=${encodeURIComponent(REVIEW_SELECT)}&order=created_at.desc&limit=100`;
    if (state.productId) path += `&product_id=eq.${encodeURIComponent(state.productId)}`;
    const rows = await client.api(path);
    state.reviews = Array.isArray(rows) ? rows : [];
    await loadProductNames();
    if (state.productId) {
      const hint = await client.loadPurchasedFlag(state.productId);
      state.purchased = hint.purchased;
      state.ownReview = hint.ownReview;
    }
    state.staff = await client.isStaff();
  }

  function summaryMarkup() {
    if (!state.aggregate) {
      return `<div class="prv-summary"><p class="prv-muted">Open a product to see its rating from approved reviews.</p></div>`;
    }
    const count = state.aggregate.review_count;
    const average = client.average(state.aggregate.average_rating);
    return `<section class="prv-summary" aria-label="Rating summary">
      <div class="prv-score">
        <strong class="prv-score-num">${average ? esc(average) : '—'}</strong>
        <div class="prv-score-side">${average ? stars(average) : stars(0, 'prv-stars--empty')}
          <span>${average ? `Average of ${count} approved review${count === 1 ? '' : 's'}` : 'No reviews yet'}</span></div>
      </div>
      <div class="prv-score-count"><strong>${count}</strong><span>approved review${count === 1 ? '' : 's'}</span></div>
    </section>`;
  }

  function merchantNote() {
    if (!state.merchantMode) return '';
    return `<div class="prv-merchant-note" role="note">${icon('shield')}<div><strong>Why reviews matter</strong>
      <p>Good approved reviews from verified purchases can improve store trust and sales. Ratings shown on product pages come only from approved reviews — nothing is estimated or invented.</p>
    </div></div>`;
  }

  function writeMarkup() {
    if (!state.productId) return '';
    const current = client.uid();
    if (!current) {
      return ctx.navigate
        ? `<div class="prv-write-note">Bought this product? <button type="button" class="prv-text-link" data-action="signin">Sign in</button> to write a review.</div>`
        : `<div class="prv-write-note">Sign in to review a product you have purchased.</div>`;
    }
    if (state.ownReview) {
      return `<div class="prv-write-note">${icon('check')} You have already reviewed this product${state.ownReview.is_approved ? '' : ' — it is awaiting moderation'}.</div>`;
    }
    if (!state.purchased) return '';
    return `<button type="button" class="prv-btn prv-btn--primary" data-action="write-review">${icon('pen')} Write a review</button>`;
  }

  function reviewCard(review) {
    const own = String(review.user_id) === client.uid();
    const approved = review.is_approved === true;
    return `<article class="prv-review" data-review="${esc(review.review_id)}">
      <div class="prv-review-head">
        <div>${stars(review.rating)}<h3>${esc(review.title || 'Product review')}</h3></div>
        <span class="prv-chip prv-chip--${approved ? 'success' : 'warn'}">${approved ? 'Approved' : 'Pending approval'}</span>
      </div>
      <p class="prv-review-body">${esc(review.body || '')}</p>
      <div class="prv-review-foot">
        <span>${esc(state.productNames.get(String(review.product_id)) || 'Product')}</span>
        <span>${esc(formatDate(review.created_at))}</span>
        ${review.verified_purchase === true ? `<span class="prv-verified">${icon('check')} Verified purchase</span>` : ''}
        ${own && !approved ? `<span class="prv-own">Your review</span>` : ''}
        ${state.staff ? `<button type="button" class="prv-btn prv-btn--tiny prv-btn--soft" data-action="moderate" data-id="${esc(review.review_id)}" data-approved="${approved ? 'false' : 'true'}">${approved ? 'Unapprove' : 'Approve'}</button>` : ''}
      </div>
    </article>`;
  }

  function renderBanners() {
    const root = container.querySelector('#prv-banners');
    if (!root) return;
    const parts = [];
    if (state.error) parts.push(`<div class="prv-banner prv-banner--error" role="alert">${icon('alert')}<div><strong>Could not complete the request</strong><p>${esc(state.error)}</p></div></div>`);
    if (state.notice) parts.push(`<div class="prv-banner prv-banner--success" role="status">${icon('check')}<div><strong>${esc(state.notice.title)}</strong><p>${esc(state.notice.text)}</p></div></div>`);
    root.innerHTML = parts.join('');
  }

  function renderList() {
    const root = container.querySelector('#prv-list');
    if (!root) return;
    if (!state.reviews.length) {
      root.innerHTML = `<div class="prv-empty">${icon('star')}<strong>No reviews yet</strong>
        <p>Approved reviews from verified purchases will appear here. With no approved reviews, no rating is shown.</p></div>`;
      return;
    }
    root.innerHTML = `<div class="prv-review-grid">${state.reviews.map(reviewCard).join('')}</div>`;
  }

  function shell() {
    container.innerHTML = `<div class="prv-app">
      <header class="prv-head">
        <div><span class="prv-eyebrow">CUSTOMER FEEDBACK</span><h1>Product reviews</h1>
          <p>Only reviews of real, delivered purchases can be submitted. Ratings here come from approved reviews.</p></div>
        <div class="prv-head-actions"><div class="prv-write-slot">${writeMarkup()}</div>
          <button type="button" class="prv-btn prv-btn--soft" data-action="refresh">${icon('refresh')} Refresh</button></div>
      </header>
      <div id="prv-banners"></div>
      ${merchantNote()}
      ${summaryMarkup()}
      <section class="prv-list-wrap" aria-label="Reviews"><div id="prv-list"></div></section>
      <div id="prv-modal-root"></div>
    </div>`;
    renderBanners();
    renderList();
  }

  function closeModal() {
    state.modal = null;
    const root = container.querySelector('#prv-modal-root');
    if (root) root.innerHTML = '';
  }

  function setBusy(button, busy, text) {
    if (!button) return;
    button.disabled = busy;
    if (busy) { button.dataset.prvOriginal = button.innerHTML; button.innerHTML = `${icon('clock')} ${esc(text || 'Working…')}`; }
    else if (button.dataset.prvOriginal) { button.innerHTML = button.dataset.prvOriginal; delete button.dataset.prvOriginal; }
  }

  function openWriteModal() {
    if (!state.productId || state.busy) return;
    state.modal = { kind: 'write' };
    const root = container.querySelector('#prv-modal-root');
    if (!root) return;
    root.innerHTML = `<div class="prv-overlay" data-action="overlay">
      <div class="prv-modal" role="dialog" aria-modal="true" aria-labelledby="prv-modal-title">
        <button type="button" class="prv-modal-close" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button>
        <span class="prv-eyebrow">YOUR REVIEW</span>
        <h2 id="prv-modal-title">Write a review</h2>
        <p class="prv-muted">Your review is checked by GOKEYA before it is shown publicly. It will be marked as a verified purchase.</p>
        <form id="prv-write-form" novalidate>
          <fieldset class="prv-rating-input"><legend>Your rating *</legend>
            <div class="prv-rating-options">${[1, 2, 3, 4, 5].map((n) => `<label class="prv-rating-option"><input type="radio" name="rating" value="${n}" required><span>${n} ${n === 1 ? 'star' : 'stars'}</span></label>`).join('')}</div>
          </fieldset>
          <label class="prv-field"><span>Title * (${TITLE_MIN}–${TITLE_MAX} characters)</span>
            <input name="title" required minlength="${TITLE_MIN}" maxlength="${TITLE_MAX}" placeholder="Sum up your experience"></label>
          <label class="prv-field"><span>Your review * (${BODY_MIN}–${BODY_MAX} characters)</span>
            <textarea name="body" rows="5" required minlength="${BODY_MIN}" maxlength="${BODY_MAX}" placeholder="What did you like or dislike?"></textarea></label>
          <p class="prv-form-error" id="prv-write-error" role="alert"></p>
          <div class="prv-modal-actions"><button type="button" class="prv-btn prv-btn--soft" data-action="close-modal">Cancel</button>
            <button type="submit" class="prv-btn prv-btn--primary">${icon('check')} Submit review</button></div>
        </form>
      </div>
    </div>`;
    root.querySelector('input[name="title"]')?.focus();
  }

  function openModerateModal(reviewId, approved) {
    if (state.busy || !UUID_RE.test(String(reviewId))) return;
    state.modal = { kind: 'moderate', reviewId, approved: approved === 'true' };
    const root = container.querySelector('#prv-modal-root');
    if (!root) return;
    root.innerHTML = `<div class="prv-overlay" data-action="overlay">
      <div class="prv-modal" role="dialog" aria-modal="true" aria-labelledby="prv-modal-title">
        <button type="button" class="prv-modal-close" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button>
        <span class="prv-eyebrow">MODERATION</span>
        <h2 id="prv-modal-title">${state.modal.approved ? 'Unapprove' : 'Approve'} this review?</h2>
        <p class="prv-muted">Your decision and reason are written to the GOKEYA audit trail. Only approved reviews appear publicly.</p>
        <form id="prv-moderate-form" novalidate>
          <label class="prv-field"><span>Reason * (at least 5 characters)</span>
            <textarea name="reason" rows="3" required minlength="5" maxlength="1000" placeholder="Explain the moderation decision"></textarea></label>
          <p class="prv-form-error" id="prv-moderate-error" role="alert"></p>
          <div class="prv-modal-actions"><button type="button" class="prv-btn prv-btn--soft" data-action="close-modal">Cancel</button>
            <button type="submit" class="prv-btn prv-btn--primary">${icon('check')} Confirm decision</button></div>
        </form>
      </div>
    </div>`;
    root.querySelector('textarea[name="reason"]')?.focus();
  }

  async function submitWrite(form) {
    if (state.busy || state.modal?.kind !== 'write') return;
    const values = new FormData(form);
    const rating = Number(values.get('rating'));
    const title = String(values.get('title') || '').trim();
    const body = String(values.get('body') || '').trim();
    const errorBox = form.querySelector('#prv-write-error');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      if (errorBox) errorBox.textContent = 'Choose a rating from 1 to 5 stars.'; return;
    }
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
      if (errorBox) errorBox.textContent = `Title must be ${TITLE_MIN}–${TITLE_MAX} characters.`; return;
    }
    if (body.length < BODY_MIN || body.length > BODY_MAX) {
      if (errorBox) errorBox.textContent = `Review must be ${BODY_MIN}–${BODY_MAX} characters.`; return;
    }
    state.busy = true;
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, 'Submitting…');
    try {
      await client.rpc('submit_product_review', {
        p_product_id: state.productId, p_rating: rating, p_title: title, p_body: body,
      }, { auth: true });
      closeModal();
      state.notice = { title: 'Review submitted', text: 'Thank you. Your review is pending moderation; it will appear publicly once approved.' };
      client.toast('Review submitted for moderation.', 'success');
      await refresh();
    } catch (err) {
      const message = normalizeError(err);
      if (errorBox) errorBox.textContent = message;
      client.toast(message, 'error');
    } finally {
      state.busy = false;
      if (button && button.isConnected) setBusy(button, false, '');
    }
  }

  async function submitModeration(form) {
    if (state.busy || state.modal?.kind !== 'moderate') return;
    const { reviewId, approved } = state.modal;
    const reason = String(new FormData(form).get('reason') || '').trim();
    const errorBox = form.querySelector('#prv-moderate-error');
    if (reason.length < 5) { if (errorBox) errorBox.textContent = 'A reason of at least 5 characters is required.'; return; }
    state.busy = true;
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, 'Saving…');
    try {
      await client.rpc('admin_moderate_review', {
        p_review_id: reviewId, p_approved: approved, p_reason: reason,
      }, { auth: true });
      closeModal();
      state.notice = { title: 'Decision recorded', text: 'The moderation decision and your reason were saved to the audit trail.' };
      client.toast('Review decision recorded.', 'success');
      await refresh();
    } catch (err) {
      const message = normalizeError(err);
      if (errorBox) errorBox.textContent = message;
      client.toast(message, 'error');
    } finally {
      state.busy = false;
      if (button && button.isConnected) setBusy(button, false, '');
    }
  }

  function onClick(event) {
    const target = event.target?.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    if (target.dataset.action === 'overlay' && event.target !== target) return;
    switch (target.dataset.action) {
      case 'refresh': if (!state.busy) refresh(); break;
      case 'close-modal': closeModal(); break;
      case 'write-review': openWriteModal(); break;
      case 'moderate': openModerateModal(target.dataset.id, target.dataset.approved); break;
      case 'signin':
        if (typeof ctx.navigate === 'function') ctx.navigate(`/login?next=${encodeURIComponent(location.pathname || '/')}`);
        break;
      default: break;
    }
  }

  function onSubmit(event) {
    const form = event.target;
    if (!form || !container.contains(form)) return;
    if (form.id === 'prv-write-form') { event.preventDefault(); submitWrite(form); }
    if (form.id === 'prv-moderate-form') { event.preventDefault(); submitModeration(form); }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.modal) closeModal();
  }

  container.addEventListener('click', onClick, { signal: client.signal });
  container.addEventListener('submit', onSubmit, { signal: client.signal });
  container.addEventListener('keydown', onKeydown, { signal: client.signal });

  async function bootstrap() {
    loadingShell();
    state.error = '';
    if (!client.base || !client.anonKey) { bootstrapError('Supabase configuration is missing.'); return; }
    try {
      await reload();
      if (state.destroyed) return;
      shell();
    } catch (err) {
      if (state.destroyed) return;
      bootstrapError(normalizeError(err));
    }
  }

  function destroy() {
    if (state.destroyed) return;
    state.destroyed = true;
    client.destroy();
    closeModal();
    container.innerHTML = '';
  }

  async function refresh() {
    if (state.destroyed) return;
    await bootstrap();
  }

  refresh();
  return { destroy, refresh };
}

export async function renderProductReviews(container, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('renderProductReviews requires a DOM container element.');
  }
  return createReviewsWorkspace(container, ctx || {});
}

/* ------------------------------------------------------------------ */
/* Product detail page embed                                           */
/* ------------------------------------------------------------------ */

function createProductRatings(container, productId, ctx = {}) {
  const state = { destroyed: false, busy: false, purchased: false, ownReview: null, eligibleChecked: false };
  const client = createClient(ctx, () => state.destroyed);
  const { esc, icon, stars } = client;
  const product = String(productId || '');
  const merchantMode = Boolean(ctx.isMerchant || ctx.mode === 'merchant' || ctx.merchantId);

  function loadingShell() {
    container.innerHTML = `<div class="prv-ratings" role="status" aria-label="Loading product ratings">
      <div class="prv-skel prv-skel--title"></div><div class="prv-skel prv-skel--line"></div>
      <div class="prv-skel prv-skel--card"></div><div class="prv-skel prv-skel--card"></div>
    </div>`;
  }

  function emptyMarkup(message) {
    container.innerHTML = `<div class="prv-ratings"><div class="prv-empty prv-empty--inline">${icon('star')}<strong>No reviews yet</strong><p>${esc(message)}</p></div></div>`;
  }

  function reviewCard(review) {
    return `<article class="prv-review prv-review--compact">
      <div class="prv-review-head"><div>${stars(review.rating)}<h3>${esc(review.title || 'Product review')}</h3></div></div>
      <p class="prv-review-body">${esc(review.body || '')}</p>
      <div class="prv-review-foot"><span>${esc(formatDate(review.created_at))}</span>
        ${review.verified_purchase === true ? `<span class="prv-verified">${icon('check')} Verified purchase</span>` : ''}
      </div>
    </article>`;
  }

  function render(aggregate, reviews) {
    const count = Number(aggregate.review_count) || 0;
    const average = client.average(aggregate.average_rating);
    const writeNote = (() => {
      if (!client.uid()) {
        return typeof ctx.navigate === 'function'
          ? `<div class="prv-write-note">Bought this product? <button type="button" class="prv-text-link" data-action="signin">Sign in</button> to write a review.</div>`
          : '';
      }
      if (state.ownReview) return `<div class="prv-write-note">${icon('check')} You have already reviewed this product${state.ownReview.is_approved ? '' : ' — it is awaiting moderation'}.</div>`;
      if (!state.purchased) return '';
      return `<button type="button" class="prv-btn prv-btn--primary" data-action="write-review">${icon('pen')} Write a review</button>`;
    })();

    container.innerHTML = `<div class="prv-ratings">
      <div class="prv-rating-head"><span class="prv-eyebrow">REVIEWS &amp; RATINGS</span>
        <div class="prv-rating-head-row">
          ${average ? `<strong class="prv-score-num">${esc(average)}</strong>${stars(average)}` : stars(0, 'prv-stars--empty')}
          <span class="prv-rating-count">${count ? `${count} approved review${count === 1 ? '' : 's'}` : 'No reviews yet'}</span>
        </div>
        ${writeNote}
      </div>
      ${merchantMode ? `<div class="prv-merchant-note" role="note">${icon('shield')}<div><strong>For store owners</strong>
        <p>Approved reviews from verified purchases can improve store trust and sales. The figures above are real approved reviews only — no estimates.</p></div></div>` : ''}
      <div class="prv-reviews-list">
        ${count && reviews.length
          ? reviews.map(reviewCard).join('')
          : `<div class="prv-empty prv-empty--inline">${icon('star')}<strong>No reviews yet</strong><p>Once customers' purchases are reviewed and approved, their feedback will appear here.</p></div>`}
      </div>
      <div id="prv-embed-modal"></div>
    </div>`;
  }

  function closeModal() {
    const root = container.querySelector('#prv-embed-modal');
    if (root) root.innerHTML = '';
  }

  function openWriteModal() {
    if (!client.uid() || !state.purchased || state.ownReview || state.busy) return;
    const root = container.querySelector('#prv-embed-modal');
    if (!root) return;
    root.innerHTML = `<div class="prv-overlay" data-action="overlay">
      <div class="prv-modal" role="dialog" aria-modal="true" aria-labelledby="prv-modal-title">
        <button type="button" class="prv-modal-close" data-action="close-modal" aria-label="Close dialog">${icon('close')}</button>
        <span class="prv-eyebrow">YOUR REVIEW</span><h2 id="prv-modal-title">Write a review</h2>
        <p class="prv-muted">Only purchases shown as delivered can be reviewed. GOKEYA moderates every review before it appears publicly.</p>
        <form id="prv-embed-form" novalidate>
          <fieldset class="prv-rating-input"><legend>Your rating *</legend>
            <div class="prv-rating-options">${[1, 2, 3, 4, 5].map((n) => `<label class="prv-rating-option"><input type="radio" name="rating" value="${n}" required><span>${n} ${n === 1 ? 'star' : 'stars'}</span></label>`).join('')}</div>
          </fieldset>
          <label class="prv-field"><span>Title * (${TITLE_MIN}–${TITLE_MAX} characters)</span>
            <input name="title" required minlength="${TITLE_MIN}" maxlength="${TITLE_MAX}"></label>
          <label class="prv-field"><span>Your review * (${BODY_MIN}–${BODY_MAX} characters)</span>
            <textarea name="body" rows="5" required minlength="${BODY_MIN}" maxlength="${BODY_MAX}"></textarea></label>
          <p class="prv-form-error" id="prv-embed-error" role="alert"></p>
          <div class="prv-modal-actions"><button type="button" class="prv-btn prv-btn--soft" data-action="close-modal">Cancel</button>
            <button type="submit" class="prv-btn prv-btn--primary">${icon('check')} Submit review</button></div>
        </form>
      </div>
    </div>`;
    root.querySelector('input[name="title"]')?.focus();
  }

  async function submit(form) {
    if (state.busy) return;
    const values = new FormData(form);
    const rating = Number(values.get('rating'));
    const title = String(values.get('title') || '').trim();
    const body = String(values.get('body') || '').trim();
    const errorBox = form.querySelector('#prv-embed-error');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) { if (errorBox) errorBox.textContent = 'Choose a rating from 1 to 5 stars.'; return; }
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) { if (errorBox) errorBox.textContent = `Title must be ${TITLE_MIN}–${TITLE_MAX} characters.`; return; }
    if (body.length < BODY_MIN || body.length > BODY_MAX) { if (errorBox) errorBox.textContent = `Review must be ${BODY_MIN}–${BODY_MAX} characters.`; return; }
    state.busy = true;
    const button = form.querySelector('button[type="submit"]');
    if (button) { button.disabled = true; button.textContent = 'Submitting…'; }
    try {
      await client.rpc('submit_product_review', {
        p_product_id: product, p_rating: rating, p_title: title, p_body: body,
      }, { auth: true });
      closeModal();
      state.ownReview = { is_approved: false };
      client.toast('Review submitted for moderation.', 'success');
      await reload();
    } catch (err) {
      const message = normalizeError(err);
      if (errorBox) errorBox.textContent = message;
      client.toast(message, 'error');
    } finally {
      state.busy = false;
    }
  }

  function onClick(event) {
    const target = event.target?.closest?.('[data-action]');
    if (!target || !container.contains(target)) return;
    if (target.dataset.action === 'overlay' && event.target !== target) return;
    if (target.dataset.action === 'close-modal') closeModal();
    if (target.dataset.action === 'write-review') openWriteModal();
    if (target.dataset.action === 'signin' && typeof ctx.navigate === 'function') {
      ctx.navigate(`/login?next=${encodeURIComponent(location.pathname || '/')}`);
    }
  }

  function onSubmit(event) {
    const form = event.target;
    if (form?.id === 'prv-embed-form' && container.contains(form)) { event.preventDefault(); submit(form); }
  }

  function onKeydown(event) {
    if (event.key === 'Escape') closeModal();
  }

  container.addEventListener('click', onClick, { signal: client.signal });
  container.addEventListener('submit', onSubmit, { signal: client.signal });
  container.addEventListener('keydown', onKeydown, { signal: client.signal });

  async function reload() {
    loadingShell();
    if (!client.base || !client.anonKey || !UUID_RE.test(product)) {
      emptyMarkup('Ratings cannot be shown for this product right now.');
      return;
    }
    let aggregate = { average_rating: 0, review_count: 0 };
    let reviews = [];
    try {
      aggregate = await client.loadAggregate(product);
    } catch (err) {
      if (state.destroyed) return;
      emptyMarkup('Ratings are temporarily unavailable. No rating is shown until real review data can be loaded.');
      return;
    }
    try {
      reviews = await client.loadApprovedReviews(product);
    } catch (err) {
      if (state.destroyed) return;
      reviews = [];
    }
    if (client.uid()) {
      const hint = await client.loadPurchasedFlag(product);
      state.purchased = hint.purchased;
      state.ownReview = hint.ownReview;
      state.eligibleChecked = true;
    }
    if (state.destroyed) return;
    render(aggregate, reviews);
  }

  function destroy() {
    if (state.destroyed) return;
    state.destroyed = true;
    client.destroy();
    closeModal();
    container.innerHTML = '';
  }

  reload();
  return { destroy };
}

export async function mountProductRatings(container, productId, ctx = {}) {
  if (!container || typeof container.querySelector !== 'function') {
    throw new Error('mountProductRatings requires a DOM container element.');
  }
  return createProductRatings(container, productId, ctx || {});
}
