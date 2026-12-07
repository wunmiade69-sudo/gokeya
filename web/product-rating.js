// GOKEYA — product rating presentation.
//
// Shared by the marketplace product cards (client side) and the
// server-rendered homepage so both show exactly the same thing.
//
// Rules:
//   * a rating is shown ONLY when at least one APPROVED review exists;
//   * when there is no approved review nothing is rendered at all — no zero
//     stars, no "0.0" and never an invented rating;
//   * the visible text is the real average and the real review count.

const STAR_PATH = '<path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z"/>';

/**
 * @param {{average_rating?: number, review_count?: number}} product
 * @returns {{average: number, count: number, rounded: number, label: string}|null}
 */
export function ratingSummary(product) {
  const count = Number(product?.review_count) || 0;
  const average = Number(product?.average_rating) || 0;
  if (!Number.isFinite(average) || average <= 0 || count <= 0) return null;
  const rounded = Math.min(5, Math.max(0, Math.round(average)));
  return {
    average,
    count,
    rounded,
    label: `Rated ${average.toFixed(1)} out of 5 from ${count} ${count === 1 ? 'review' : 'reviews'}`,
  };
}

export function ratingStars(rounded, label) {
  const stars = Array.from({ length: 5 }, (_, index) => {
    const filled = index < rounded ? ' pdr-rating__star--filled' : '';
    return `<svg class="pdr-rating__star${filled}" viewBox="0 0 24 24" aria-hidden="true">${STAR_PATH}</svg>`;
  }).join('');
  return `<span class="pdr-rating__stars" role="img" aria-label="${label}">${stars}</span>`;
}

/**
 * Rating row for a product card. Returns an empty string when the product has
 * no approved review, so a card never shows a placeholder rating.
 */
export function ratingMarkup(product, { className = 'pdr-rating' } = {}) {
  const summary = ratingSummary(product);
  if (!summary) return '';
  return `<span class="${className}">${ratingStars(summary.rounded, summary.label)}<span class="pdr-rating__value">${summary.average.toFixed(1)}</span><span class="pdr-rating__count">(${summary.count})</span></span>`;
}
