/**
 * GOKEYA — animated "Shop with Confidence" trust presentation.
 * Dependency-free. Mount with:
 *   import { mountTrustSection } from './trust-section.js';
 *   const trust = mountTrustSection(container);
 *   trust.destroy();
 *
 * Animation runs only while the section is in view and is disabled entirely
 * when the visitor prefers reduced motion. No static image is used to fake
 * animation — the shield, verification cards and stage indicators are real
 * DOM/CSS animations.
 */

const COPY = {
  eyebrow: 'SHOP WITH CONFIDENCE',
  title: 'Shop with Confidence. Discover Verified GOKEYA Stores.',
  body: "At GOKEYA, we work to make shopping safer and more confident. Merchants and product listings go through GOKEYA's review and approval process before being made available for purchase. Explore approved stores, discover products and shop with greater confidence.",
  points: [
    'Verified badges appear only when the relevant GOKEYA review is genuinely complete.',
    'Only approved merchants and approved listings appear in the public marketplace.',
    'GOKEYA reviews submitted information, photographs and product details — not physical inspection or laboratory testing.',
  ],
};

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const STORE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9 4.5 4h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/><path d="M9 20v-5h6v5"/></svg>';

const LISTING_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

function stageDots() {
  return '<span class="ts-stages" aria-hidden="true"><i></i><i></i><i></i></span>';
}

/** Mount the trust section into `container` (replacing its content). */
export function mountTrustSection(container) {
  if (!container) return { destroy() {} };

  const template = document.createElement('template');
  template.innerHTML = `<section class="ts-section" id="shop-with-confidence" aria-labelledby="ts-title">
    <div class="ts-inner">
      <div class="ts-visual" aria-hidden="true">
        <span class="ts-glow"></span>
        <span class="ts-ring ts-ring-a"></span>
        <span class="ts-ring ts-ring-b"></span>
        <div class="ts-shield">
          <svg viewBox="0 0 120 140" role="presentation">
            <defs>
              <linearGradient id="ts-shield-gradient" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#8B5CF6"/>
                <stop offset="100%" stop-color="#4C1D95"/>
              </linearGradient>
            </defs>
            <path class="ts-shield-body" d="M60 4 108 22v48c0 33-20 55-48 66C32 125 12 103 12 70V22L60 4Z" fill="url(#ts-shield-gradient)"/>
            <path class="ts-shield-edge" d="M60 4 108 22v48c0 33-20 55-48 66C32 125 12 103 12 70V22L60 4Z" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
            <path class="ts-shield-check" d="m38 70 15 15 30-32" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="ts-card ts-card--merchant">
          <span class="ts-card-icon">${STORE_ICON}</span>
          <span class="ts-card-copy"><strong>Merchant verification</strong><small>Business details reviewed</small></span>
          ${stageDots()}
        </div>
        <div class="ts-card ts-card--listing">
          <span class="ts-card-icon">${LISTING_ICON}</span>
          <span class="ts-card-copy"><strong>Listing review</strong><small>Photos &amp; product details checked</small></span>
          ${stageDots()}
        </div>
        <span class="ts-stage-tag ts-stage-tag--one">01 · Business</span>
        <span class="ts-stage-tag ts-stage-tag--two">02 · Listing</span>
      </div>
      <div class="ts-copy">
        <span class="eyebrow">${COPY.eyebrow}</span>
        <h2 id="ts-title">${escapeHtml(COPY.title)}</h2>
        <p>${escapeHtml(COPY.body)}</p>
        <ul class="ts-list">
          ${COPY.points.map((point) => `<li>${CHECK}<span>${escapeHtml(point)}</span></li>`).join('')}
        </ul>
      </div>
    </div>
  </section>`.trim();

  const root = template.content.firstElementChild;
  container.replaceChildren(root);

  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reducedMotion) root.dataset.reduced = 'true';

  let observer = null;
  let disposed = false;
  if (reducedMotion) {
    root.classList.add('is-visible');
  } else if (typeof IntersectionObserver === 'function') {
    // The hidden start state is only applied when the observer is running, so
    // the section can never be left as an empty box.
    root.dataset.anim = 'true';
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (disposed) return;
        root.classList.toggle('is-visible', entry.isIntersecting);
      });
    }, { threshold: 0.18, rootMargin: '0px 0px -40px 0px' });
    observer.observe(root);
  } else {
    root.classList.add('is-visible');
  }

  return {
    destroy() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      root.remove();
    },
  };
}
