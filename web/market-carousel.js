/**
 * GOKEYA — "Shop by Market" category carousel.
 *
 * Dependency-free ES module. Mount with:
 *   import { mountMarketCarousel } from './market-carousel.js';
 *   const carousel = mountMarketCarousel(container, { navigate, toast });
 *   carousel.destroy();
 *
 * The site stylesheet (styles.css) already loads Sora and Inter; this module
 * only references those families with system fallbacks. No external URLs,
 * generated art or third-party scripts are used.
 */

const ASSET_ROOT = '/assets/photos/';

/** Canonical category data. Images are licensed local category-cover photography. */
export const MARKET_CATEGORIES = [
  {
    id: 'fashion',
    label: 'Fashion',
    image: `${ASSET_ROOT}fashion-edit-1.webp`,
    alt: 'Fashion category cover showing clothing and apparel.',
  },
  {
    id: 'shoes',
    label: 'Shoes and Sneakers',
    image: `${ASSET_ROOT}sneaker-red.webp`,
    alt: 'Footwear category cover showing sneakers.',
  },
  {
    id: 'bags',
    label: 'Bags and Accessories',
    image: `${ASSET_ROOT}handbag.webp`,
    alt: 'Bags category cover showing a handbag.',
  },
  {
    id: 'electronics',
    label: 'Electronics',
    image: `${ASSET_ROOT}headphones-black.webp`,
    alt: 'Electronics category cover showing headphones and gadgets.',
  },
  {
    id: 'phones',
    label: 'Phones and Gadgets',
    image: `${ASSET_ROOT}phone.webp`,
    alt: 'Phones category cover showing a smartphone.',
  },
  {
    id: 'beauty',
    label: 'Beauty and Personal Care',
    image: `${ASSET_ROOT}skincare.webp`,
    alt: 'Beauty category cover showing skincare products.',
  },
  {
    id: 'foodstuffs',
    label: 'Foodstuffs and Groceries',
    image: `${ASSET_ROOT}foodstuffs-rice-grains.webp`,
    alt: 'Foodstuffs category cover showing rice and grains.',
  },
  {
    id: 'drinks',
    label: 'Drinks and Beverages',
    image: `${ASSET_ROOT}drinks-fruit-juice.webp`,
    alt: 'Drinks category cover showing bottled juice and beverages.',
  },
  {
    id: 'fruits-vegetables',
    label: 'Fruits and Vegetables',
    image: `${ASSET_ROOT}foodstuffs-fruits-vegetables.webp`,
    alt: 'Fruits and vegetables category cover showing fresh produce.',
  },
  {
    id: 'household',
    label: 'Household Essentials',
    image: `${ASSET_ROOT}foodstuffs-household-essentials.webp`,
    alt: 'Household category cover showing everyday essentials.',
  },
  {
    id: 'home-kitchen',
    label: 'Home and Kitchen',
    image: `${ASSET_ROOT}store-interior.webp`,
    alt: 'Category cover photograph.',
  },
  {
    id: 'sports',
    label: 'Sports and Fitness',
    image: `${ASSET_ROOT}sneaker-run.webp`,
    alt: 'Category cover photograph.',
  },
  {
    id: 'baby-kids',
    label: 'Baby and Kids',
    // No dedicated baby/kids photograph exists in the licensed asset library;
    // this distinct apparel editorial is used as the general category cover.
    image: `${ASSET_ROOT}fashion-edit-2.webp`,
    alt: 'Category cover photograph.',
  },
  {
    id: 'other',
    label: 'Other approved marketplace categories',
    image: `${ASSET_ROOT}hero-shopping.webp`,
    alt: 'Category cover photograph.',
  },
];

/** Local -sm/-md derivatives that exist for the full-size assets above. */
const RESPONSIVE_VARIANTS = new Map([
  ['fashion-edit-1.webp', ['fashion-edit-1-sm.webp', 'fashion-edit-1-md.webp']],
  ['sneaker-red.webp', ['sneaker-red-sm.webp', 'sneaker-red-md.webp']],
  ['handbag.webp', ['handbag-sm.webp', 'handbag-md.webp']],
  ['headphones-black.webp', ['headphones-black-sm.webp', 'headphones-black-md.webp']],
  ['phone.webp', ['phone-sm.webp', 'phone-md.webp']],
  ['skincare.webp', ['skincare-sm.webp', 'skincare-md.webp']],
  ['foodstuffs-rice-grains.webp', ['foodstuffs-rice-grains-sm.webp', 'foodstuffs-rice-grains-md.webp']],
  ['drinks-fruit-juice.webp', ['drinks-fruit-juice-sm.webp', 'drinks-fruit-juice-md.webp']],
  ['store-interior.webp', ['store-interior-sm.webp', 'store-interior-md.webp']],
]);

const SIZES = '(max-width: 700px) 46vw, (max-width: 1100px) 30vw, 214px';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function srcsetFor(image) {
  const file = image.slice(image.lastIndexOf('/') + 1);
  const variants = RESPONSIVE_VARIANTS.get(file);
  if (!variants) return '';
  return `${ASSET_ROOT}${variants[0]} 480w, ${ASSET_ROOT}${variants[1]} 900w, ${image} 1200w`;
}

const CHEVRON = (direction) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${direction === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}"/></svg>`;
const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

let instanceCount = 0;

/**
 * Mount the carousel into `container`.
 * @param {Element} container
 * @param {{navigate?: (href: string) => void, toast?: (message: string, type?: string) => void}} ctx
 * @returns {{destroy: () => void}}
 */
export function mountMarketCarousel(container, ctx = {}) {
  if (!container || typeof container.replaceChildren !== 'function') {
    throw new TypeError('mountMarketCarousel: container must be a DOM element.');
  }

  const uid = `mk-${++instanceCount}`;
  const titleId = `${uid}-title`;
  const viewportId = `${uid}-viewport`;

  const cardsMarkup = MARKET_CATEGORIES.map((category) => {
    const label = escapeHtml(category.label);
    const image = escapeHtml(category.image);
    const alt = escapeHtml(category.alt);
    const id = escapeHtml(category.id);
    const srcset = srcsetFor(category.image);
    // The category lives in the query string of the catalogue address, so the
    // catalogue, a shared link and a browser reload all read the same filter.
    return `<a class="mk-card" href="/discover?category=${encodeURIComponent(category.id)}" data-mk-id="${id}" aria-label="Shop ${label}" draggable="false">
      <span class="mk-card-media">
        <img class="mk-card-image" src="${image}"${srcset ? ` srcset="${escapeHtml(srcset)}" sizes="${SIZES}"` : ''} alt="${alt}" width="800" height="1000" loading="lazy" decoding="async" draggable="false">
      </span>
      <span class="mk-card-body">
        <span class="mk-card-label">${label}</span>
        <span class="mk-card-cta">Explore ${ARROW}</span>
      </span>
    </a>`;
  }).join('');

  const template = document.createElement('template');
  template.innerHTML = `<section class="mk-carousel" aria-labelledby="${titleId}">
    <header class="mk-head">
      <div class="mk-head-copy">
        <span class="mk-eyebrow">Explore the marketplace</span>
        <h2 class="mk-title" id="${titleId}">Shop by Market</h2>
      </div>
      <div class="mk-controls">
        <button class="mk-arrow mk-prev" type="button" aria-label="Previous categories" aria-controls="${viewportId}">${CHEVRON('left')}</button>
        <button class="mk-arrow mk-next" type="button" aria-label="Next categories" aria-controls="${viewportId}">${CHEVRON('right')}</button>
      </div>
    </header>
    <div class="mk-viewport" id="${viewportId}" tabindex="0" role="region" aria-roledescription="carousel" aria-label="Shop by Market categories">
      <div class="mk-track">${cardsMarkup}</div>
    </div>
    <div class="mk-footer">
      <div class="mk-dots" role="group" aria-label="Category carousel pages"></div>
      <span class="mk-count" aria-hidden="true"></span>
    </div>
  </section>`.trim();

  const root = template.content.firstElementChild;
  if (!root) throw new Error('mountMarketCarousel: failed to build markup.');
  container.replaceChildren(root);

  const viewport = root.querySelector('.mk-viewport');
  const track = root.querySelector('.mk-track');
  const prev = root.querySelector('.mk-prev');
  const next = root.querySelector('.mk-next');
  const dots = root.querySelector('.mk-dots');
  const count = root.querySelector('.mk-count');
  const cards = Array.from(root.querySelectorAll('.mk-card'));
  const trackInset = () => parseFloat(getComputedStyle(track).paddingLeft) || 0;

  let disposed = false;
  let perPage = 1;
  let pageTargets = [0];
  let activePage = -1;
  let scrollRaf = 0;
  let snapRaf = 0;
  let initRaf = 0;
  let dragTimer = 0;
  let drag = null;
  let suppressClick = false;
  let resizeObserver = null;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const prefersReducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const maxScroll = () => Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const stepSize = () => cards.length > 1
    ? Math.max(1, cards[1].offsetLeft - cards[0].offsetLeft)
    : Math.max(1, cards[0]?.getBoundingClientRect().width || 1);

  function scrollToX(left, smooth = true) {
    const target = clamp(left, 0, maxScroll());
    const behavior = smooth && !prefersReducedMotion() ? 'smooth' : 'auto';
    try { viewport.scrollTo({ left: target, behavior }); }
    catch (_) { viewport.scrollLeft = target; }
  }

  function updateControls() {
    const left = viewport.scrollLeft;
    const max = maxScroll();

    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < pageTargets.length; i += 1) {
      const distance = Math.abs(pageTargets[i] - left);
      if (distance < bestDistance) { best = i; bestDistance = distance; }
    }
    if (best !== activePage) {
      activePage = best;
      const dotNodes = dots.children;
      for (let i = 0; i < dotNodes.length; i += 1) {
        if (i === best) dotNodes[i].setAttribute('aria-current', 'true');
        else dotNodes[i].removeAttribute('aria-current');
      }
    }
    count.textContent = `${best + 1} / ${pageTargets.length}`;
  }

  function recomputePages() {
    if (disposed) return;
    const step = stepSize();
    perPage = Math.max(1, Math.round((viewport.clientWidth || step) / step));
    const pages = Math.max(1, Math.ceil(cards.length / perPage));
    const max = maxScroll();
    pageTargets = Array.from({ length: pages }, (_, page) => Math.min(page * perPage * step, max));

    if (dots.childElementCount !== pages) {
      const nodes = pageTargets.map((_, page) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'mk-dot';
        dot.setAttribute('aria-label', `Go to page ${page + 1} of ${pages}`);
        dot.addEventListener('click', () => scrollToX(pageTargets[page]));
        return dot;
      });
      dots.replaceChildren(...nodes);
      activePage = -1;
    }
    updateControls();
  }

  const onScroll = () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; updateControls(); });
  };

  function scrollByCards(direction) {
    scrollToX(viewport.scrollLeft + direction * stepSize());
  }

  function focusCard(index) {
    const card = cards[index];
    if (!card) return;
    scrollToX(card.offsetLeft - trackInset());
    try { card.focus({ preventScroll: true }); }
    catch (_) { card.focus(); }
  }

  function onKeyDown(event) {
    const active = document.activeElement;
    const current = active && root.contains(active) ? active.closest('.mk-card') : null;
    const index = current ? cards.indexOf(current) : -1;
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault();
        if (index >= 0) focusCard(Math.min(index + 1, cards.length - 1));
        else scrollByCards(1);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        if (index >= 0) focusCard(Math.max(index - 1, 0));
        else scrollByCards(-1);
        break;
      case 'Home':
        event.preventDefault();
        if (index >= 0) focusCard(0);
        else scrollToX(0);
        break;
      case 'End':
        event.preventDefault();
        if (index >= 0) focusCard(cards.length - 1);
        else scrollToX(maxScroll());
        break;
      default:
        break;
    }
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    clearTimeout(dragTimer);
    suppressClick = false;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scroll: viewport.scrollLeft,
      moved: false,
      axis: null,
    };
    // Deliberately no setPointerCapture(): touch pointers are implicitly
    // captured to their initial target, and Chromium releases an explicit
    // capture mid-swipe (firing lostpointercapture and killing the drag).
    // On mouse, capture would retarget the following click to the viewport,
    // so a plain click could no longer reach the category card.
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;

    // Lock the gesture axis on the first meaningful movement. Vertical
    // gestures belong to the page (touch-action: pan-y) and must never move
    // the carousel track; once abandoned, a gesture stays vertical.
    if (!drag.moved && drag.axis === null) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.axis = 'y';
        drag = null;
        return;
      }
      drag.axis = 'x';
      drag.moved = true;
      viewport.classList.add('mk-dragging');
    }
    if (!drag || drag.axis !== 'x') return;
    viewport.scrollLeft = clamp(drag.scroll - dx, 0, maxScroll());
  }

  // Pointer events cannot cancel native touch scrolling, so pair them with a
  // non-passive touchmove that suppresses browser defaults only once a
  // horizontal drag is under way. Vertical gestures are left untouched and
  // scroll the page normally.
  function onTouchMove(event) {
    if (drag && drag.axis === 'x' && event.cancelable) event.preventDefault();
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    const horizontal = drag.axis === 'x';
    drag = null;
    viewport.classList.remove('mk-dragging');
    if (!moved || !horizontal) return;

    // Swallow the click that follows a drag so the category link is not opened.
    suppressClick = true;
    dragTimer = setTimeout(() => { suppressClick = false; }, 350);
    cancelAnimationFrame(snapRaf);
    snapRaf = requestAnimationFrame(() => {
      const step = stepSize();
      scrollToX(Math.round(viewport.scrollLeft / step) * step);
    });
  }

  // Capture phase runs before the card's own click listener.
  const onDragClickCapture = (event) => {
    if (!suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick = false;
  };

  const onCardClick = (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const card = event.target.closest?.('.mk-card');
    if (!card || !root.contains(card)) return;
    if (typeof ctx.navigate !== 'function') return; // native anchor navigation
    event.preventDefault();
    try {
      const result = ctx.navigate(card.getAttribute('href'));
      if (result && typeof result.catch === 'function') {
        result.catch(() => ctx.toast?.('Could not open that category.', 'error'));
      }
    } catch (_) {
      ctx.toast?.('Could not open that category.', 'error');
    }
  };

  // Wrap at either end so navigation stays continuous through every category.
  const onPrev = () => {
    if (viewport.scrollLeft <= 1) scrollToX(maxScroll());
    else scrollByCards(-1);
  };
  const onNext = () => {
    if (viewport.scrollLeft >= maxScroll() - 1) scrollToX(0);
    else scrollByCards(1);
  };

  prev.addEventListener('click', onPrev);
  next.addEventListener('click', onNext);
  viewport.addEventListener('scroll', onScroll, { passive: true });
  viewport.addEventListener('keydown', onKeyDown);
  viewport.addEventListener('pointerdown', onPointerDown);
  viewport.addEventListener('pointermove', onPointerMove);
  viewport.addEventListener('touchmove', onTouchMove, { passive: false });
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('click', onDragClickCapture, true);
  viewport.addEventListener('click', onCardClick);

  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(recomputePages);
    resizeObserver.observe(viewport);
  } else {
    window.addEventListener('resize', recomputePages);
  }

  recomputePages();
  initRaf = requestAnimationFrame(recomputePages);

  return {
    destroy() {
      if (disposed) return;
      disposed = true;
      clearTimeout(dragTimer);
      cancelAnimationFrame(scrollRaf);
      cancelAnimationFrame(snapRaf);
      cancelAnimationFrame(initRaf);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', recomputePages);
      prev.removeEventListener('click', onPrev);
      next.removeEventListener('click', onNext);
      viewport.removeEventListener('scroll', onScroll);
      viewport.removeEventListener('keydown', onKeyDown);
      viewport.removeEventListener('pointerdown', onPointerDown);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('pointerup', endDrag);
      viewport.removeEventListener('pointercancel', endDrag);
      viewport.removeEventListener('click', onDragClickCapture, true);
      viewport.removeEventListener('click', onCardClick);
      root.remove();
    },
  };
}
