/*
 * GOKEYA — the customer's wishlist, on its own screen.
 *
 * This used to live inside the account dashboard, which meant it had no
 * address of its own: the only way in was /account?section=wishlist, the
 * header link and the dashboard tab all pointed at the same place, and the
 * saved items could not be shared, bookmarked or opened directly.
 *
 * The saved list now has its own address at /wishlist and its own screen.
 * The account page keeps a summary of it and a link, and the old address
 * redirects here, so nothing that used to work is broken.
 *
 * The list itself is read with one call to public.get_customer_wishlist(),
 * a server-side function that is scoped to the signed-in customer. It
 * returns the real product details, the store name and the real availability
 * of every saved item. Nothing is counted, estimated or guessed here.
 */

// The entity strings are assembled from their parts on purpose: writing the
// literal "&" style entities here would be easy to mangle in transit.
const HTML_ESCAPES = {
  '&': '&' + 'amp;',
  '<': '&' + 'lt;',
  '>': '&' + 'gt;',
  '"': '&' + 'quot;',
  "'": '&' + '#39;',
};
const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads a product id out of a pasted link or a raw id. */
export function parseProductId(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (UUID_RE.test(raw)) return raw.toLowerCase();
  const match = raw.match(/\/product\/([0-9a-f-]{36})/i);
  return match ? match[1].toLowerCase() : '';
}

/**
 * Mount the wishlist screen into `container`.
 *
 * @param {HTMLElement} container
 * @param {object} ctx
 * @param {(name: string, params: object) => Promise<any>} ctx.rpc  signed-in RPC
 * @param {(path: string, options?: object) => Promise<any>} ctx.rest signed-in REST
 * @param {(product: object) => string} ctx.renderCard
 * @param {(message: string, type?: string) => void} [ctx.toast]
 * @param {(path: string) => void} [ctx.navigate]
 * @param {() => void} [ctx.onChanged] called after the saved list changes
 * @returns {{ destroy: () => void, refresh: () => Promise<void> }}
 */
export function createWishlistPage(container, ctx = {}) {
  if (!container) throw new TypeError('createWishlistPage requires a container element.');
  const rpc = typeof ctx.rpc === 'function' ? ctx.rpc : async () => null;
  const rest = typeof ctx.rest === 'function' ? ctx.rest : async () => null;
  const renderCard = typeof ctx.renderCard === 'function' ? ctx.renderCard : () => '';
  const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};

  let destroyed = false;
  let items = [];
  let loading = true;

  function unavailableCard(item) {
    return `<article class="product-card product-card--unavailable">
      <div class="product-image"><span class="product-placeholder">P</span></div>
      <div class="product-info">
        <span class="product-store">Saved item</span>
        <h3>No longer available</h3>
        <p class="product-description">This product is no longer listed on GOKEYA. You can remove it from your wishlist.</p>
        <div class="product-bottom">
          <span class="product-price">—</span>
          <button class="add-button wl-remove" type="button" data-wl-remove="${escapeHtml(item.product_id)}">Remove</button>
        </div>
      </div>
    </article>`;
  }

  function render() {
    if (destroyed) return;
    if (loading) {
      container.innerHTML = `
        <div class="page-wrap wishlist-page">
          <div class="page-head">
            <span class="eyebrow">YOUR SAVED ITEMS</span>
            <h1>Wishlist</h1>
            <p>Everything you saved for later, in one place.</p>
          </div>
          <div class="product-grid"><div class="loading-skeleton"></div><div class="loading-skeleton"></div><div class="loading-skeleton"></div></div>
        </div>`;
      return;
    }

    const saved = items.filter((item) => item.available);
    const gone = items.filter((item) => !item.available);

    const body = items.length
      ? `<div class="product-grid">
          ${saved.map((item) => renderCard(item)).join('')}
          ${gone.map((item) => unavailableCard(item)).join('')}
        </div>`
      : `<div class="empty-state">
          <strong>Nothing saved yet</strong>
          <p>Open any product on GOKEYA and tap the heart to keep it here for later.</p>
          <a class="button button-dark" href="/discover">Browse products</a>
        </div>`;

    container.innerHTML = `
      <div class="page-wrap wishlist-page">
        <div class="page-head">
          <span class="eyebrow">YOUR SAVED ITEMS</span>
          <h1>Wishlist</h1>
          <p>${items.length
            ? `${items.length} saved ${items.length === 1 ? 'item' : 'items'}. Saved products stay here until you remove them.`
            : 'Everything you saved for later, in one place.'}</p>
        </div>
        ${body}
        <section class="wl-add">
          <h2>Add an item by link</h2>
          <p>Paste a GOKEYA product link and it will appear in your wishlist.</p>
          <form class="wl-add-form" data-form="wl-add" novalidate>
            <label class="sr-only" for="wl-product-input">Product link or product ID</label>
            <input id="wl-product-input" name="product" type="text" inputmode="url" placeholder="Paste a /product/ link or a product ID" autocomplete="off">
            <button class="button button-dark" type="submit">Save item</button>
          </form>
          <p class="wl-add-message" data-wl-message role="status" aria-live="polite"></p>
        </section>
      </div>`;
  }

  async function load() {
    loading = true;
    render();
    try {
      const result = await rpc('get_customer_wishlist');
      items = Array.isArray(result) ? result : [];
    } catch (error) {
      items = [];
      if (!destroyed) {
        container.innerHTML = `
          <div class="page-wrap wishlist-page">
            <div class="page-head"><span class="eyebrow">YOUR SAVED ITEMS</span><h1>Wishlist</h1></div>
            <div class="empty-state">
              <strong>We could not load your saved items</strong>
              <p>Please check your connection and try again.</p>
              <button class="button button-dark" type="button" data-wl-retry>Try again</button>
            </div>
          </div>`;
      }
      return;
    }
    loading = false;
    render();
  }

  async function remove(productId) {
    const user = ctx.getUser?.();
    if (!user) { toast('Sign in to manage your wishlist.', 'error'); return; }
    try {
      await rest(`wishlists?user_id=eq.${encodeURIComponent(user.id)}&product_id=eq.${encodeURIComponent(productId)}`, {
        method: 'DELETE', headers: { Prefer: 'return=minimal' },
      });
      items = items.filter((item) => item.product_id !== productId);
      render();
      ctx.onChanged?.();
      toast('Removed from your wishlist.', 'success');
    } catch (error) {
      toast(error?.message || 'We could not update your wishlist.', 'error');
    }
  }

  async function addByLink(form) {
    const input = form.querySelector('#wl-product-input');
    const message = container.querySelector('[data-wl-message]');
    const productId = parseProductId(input?.value);
    const user = ctx.getUser?.();
    const say = (text, tone) => {
      if (!message) return;
      message.textContent = text;
      message.className = `wl-add-message${tone ? ` wl-add-message--${tone}` : ''}`;
    };
    if (!user) { say('Sign in to save items to your wishlist.', 'error'); return; }
    if (!productId) { say('That does not look like a GOKEYA product link.', 'error'); return; }
    try {
      await rest('wishlists', {
        method: 'POST',
        body: { user_id: user.id, product_id: productId },
        headers: { Prefer: 'return=minimal' },
      });
      if (input) input.value = '';
      say('Saved to your wishlist.', 'success');
      await load();
      ctx.onChanged?.();
    } catch (error) {
      const duplicate = error?.status === 409 || /duplicate|unique/i.test(String(error?.message || ''));
      say(duplicate ? 'That item is already on your wishlist.' : 'We could not save that item. Please try again.', duplicate ? '' : 'error');
    }
  }

  container.addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-wl-remove]');
    if (removeButton) { event.preventDefault(); remove(removeButton.dataset.wlRemove); return; }
    const retry = event.target.closest('[data-wl-retry]');
    if (retry) { event.preventDefault(); load(); }
  });

  container.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-form="wl-add"]');
    if (!form) return;
    event.preventDefault();
    addByLink(form);
  });

  const ready = load();

  return {
    ready,
    async refresh() { await load(); },
    destroy() { destroyed = true; },
  };
}
