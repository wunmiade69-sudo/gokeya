import { createCourierApi, courierTrackingResult, escapeCourierHtml as esc } from './courier-api.js';

const STEPS = [
  ['assigned', 'Courier assigned', 'assigned_at'],
  ['accepted', 'Courier accepted', 'accepted_at'],
  ['package_collected', 'Package collected', 'collected_at'],
  ['on_the_way', 'On the way — delivery soon', 'on_the_way_at'],
  ['arriving', 'Arriving soon', 'arriving_at'],
  ['delivered', 'Delivered', 'ended_at'],
];
const dateLabel = (value) => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleString('en-NG') : '';
};

export function validCourierPoint(point) {
  return Boolean(point && typeof point.latitude === 'number' && typeof point.longitude === 'number'
    && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180);
}

<<<<<<< HEAD
export function isFreshCourierPoint(point, now = Date.now()) {
  if (!validCourierPoint(point)) return false;
  const age = now - new Date(point.captured_at).getTime();
  return Number.isFinite(age) && age >= -30000 && age <= 120000;
}

export function courierMilestonesMarkup(shipment) {
  const cancelled = shipment.status === 'cancelled' || shipment.courier_milestone === 'cancelled';
  const complete = !cancelled && (shipment.status === 'completed' || shipment.courier_milestone === 'delivered');
  const position = complete ? 5 : STEPS.findIndex(([key]) => key === shipment.courier_milestone);
  return `<ol class="courier-milestones" aria-label="Package delivery milestones">${STEPS.map(([key, label, timestamp], index) => {
    const done = key === 'delivered' ? complete : Boolean(dateLabel(shipment[timestamp])) || (!cancelled && position === index);
    return `<li class="${done ? 'is-done' : ''}"${!cancelled && position === index ? ' aria-current="step"' : ''}><span class="courier-step-mark" aria-hidden="true">${done ? '✓' : '○'}</span><div><strong>${esc(label)}</strong>${done && dateLabel(shipment[timestamp]) ? `<small>${esc(dateLabel(shipment[timestamp]))}</small>` : ''}</div><span class="sr-only">${done ? 'Recorded' : 'Not yet recorded'}</span></li>`;
  }).join('')}</ol>${cancelled ? '<p class="courier-warning">This delivery assignment was cancelled. Completed steps above are retained as history.</p>' : ''}`;
}

export function courierLocationMarkup(shipment, now = Date.now()) {
  const point = shipment.location;
  const live = ['accepted', 'in_progress'].includes(shipment.status)
    && shipment.location_state === 'live' && isFreshCourierPoint(point, now);
  const messages = {
    inactive: 'Location sharing has ended for this delivery.',
    not_shared: 'The courier is not sharing their location.',
    awaiting_collection: 'Live courier movement becomes available after package collection, with the courier’s consent.',
    stale: 'Location is not current. Waiting for a fresh GPS update.',
  };
  if (!live) return `<div class="courier-location-empty" role="status">${esc(messages[shipment.location_state] || messages.stale)}</div>`;
  const trail = (Array.isArray(shipment.trail) ? shipment.trail : []).filter(validCourierPoint)
    .filter((p) => { const age = now - new Date(p.captured_at).getTime(); return age >= -30000 && age <= 1800000; }).slice(-30);
  if (!trail.length || trail[trail.length - 1].captured_at !== point.captured_at) trail.push(point);
  const cosLat = Math.max(0.01, Math.cos(point.latitude * Math.PI / 180));
  const xs = trail.map((p) => p.longitude * cosLat), ys = trail.map((p) => p.latitude);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const scale = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 0.002);
  const projected = trail.map((p) => [160 + (p.longitude * cosLat - cx) / scale * 210, 130 - (p.latitude - cy) / scale * 210]);
  const last = projected[projected.length - 1];
  const href = `https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=16/${point.latitude}/${point.longitude}`;
  const accuracy = Number.isFinite(point.accuracy) ? ` · accuracy ±${Math.round(point.accuracy)} m` : '';
  return `<figure class="courier-trail"><svg viewBox="0 0 320 260" role="img" aria-label="Recorded courier GPS trail. North is up; no street map or estimated route."><rect width="320" height="260" rx="12" fill="#F4EFFB"/><path d="M0 65H320M0 130H320M0 195H320M80 0V260M160 0V260M240 0V260" stroke="#ded4eb"/><polyline points="${projected.map((p) => p.map((n) => n.toFixed(2)).join(',')).join(' ')}" fill="none" stroke="#32105F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${projected.slice(0, -1).map(([x, y]) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3" fill="#32105F"/>`).join('')}<circle cx="${last[0].toFixed(2)}" cy="${last[1].toFixed(2)}" r="8" fill="#32105F" stroke="white" stroke-width="3"/><text x="296" y="24" fill="#32105F" font-size="12" text-anchor="middle">N ↑</text></svg><figcaption>Recorded GPS trail · schematic, not a street map. No movement or arrival time is estimated.</figcaption></figure><p class="courier-fine">Last GPS capture: ${esc(dateLabel(point.captured_at))}${esc(accuracy)}</p><a class="courier-text-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Open latest point in an external map ↗</a><p class="courier-fine">The map service receives these coordinates only if you open that link.</p>`;
}

export function shipmentMarkup(shipment) {
  return `<article class="courier-card courier-shipment" data-shipment="${esc(shipment.assignment_id)}"><header class="courier-card-head"><div><span class="courier-eyebrow">${esc(shipment.public_reference || 'Delivery')}</span><h2>${esc(shipment.merchant_name || 'Your package')}</h2><p>${esc(shipment.courier_name || 'Assigned courier')}</p></div><span class="courier-badge">${esc(String(shipment.courier_milestone || shipment.status || 'assigned').replaceAll('_', ' '))}</span></header>${courierMilestonesMarkup(shipment)}<div class="courier-location">${courierLocationMarkup(shipment)}</div></article>`;
}

/** Owner/merchant/operations access is enforced by the RPC, never by a URL flag. */
export function renderCourierTracking(container, ctx = {}, options = {}) {
  const api = createCourierApi(ctx);
  let destroyed = false, busy = false, shipments = [], error = '', loaded = false, epoch = 0, refreshAfterPending = false;
  const params = { p_order_id: options.orderId || null, p_public_reference: options.publicReference || null };
  function render() {
    if (destroyed) return;
    container.innerHTML = `<section class="courier-tracking" aria-label="Live package progress"><div class="courier-toolbar"><div><h1>Follow your delivery</h1><p>Package milestones and consent-based live courier movement.</p></div><button class="courier-btn courier-btn--soft" data-courier-refresh type="button" ${busy ? 'disabled' : ''}>Refresh</button></div>${error ? `<p class="courier-error" role="alert">${esc(error)}</p>` : !loaded ? '<p role="status">Loading delivery updates…</p>' : shipments.length ? shipments.map(shipmentMarkup).join('') : '<div class="courier-card"><h2>No courier assigned yet</h2><p>Your store’s courier updates will appear here after assignment.</p></div>'}<p class="courier-fine">GPS may pause when the courier closes or backgrounds their browser. Stale locations are hidden, not presented as live. Delivery is complete only after the existing delivery confirmation.</p></section>`;
  }
  async function refresh() {
    if (destroyed || document.hidden) return;
    if (busy) { refreshAfterPending = true; return; }
    const generation = epoch;
    busy = true;
    render();
    try {
      const rows = await api.rpc('get_delivery_tracking', params);
      if (destroyed || document.hidden || generation !== epoch) return;
      shipments = courierTrackingResult(rows);
      error = ''; loaded = true;
    } catch (err) {
      if (!destroyed && !document.hidden && generation === epoch) { shipments = []; error = err.message; loaded = true; }
    } finally {
      busy = false; render();
      if (refreshAfterPending && !destroyed && !document.hidden) { refreshAfterPending = false; void refresh(); }
    }
  }
  const onClick = (event) => { if (event.target.closest('[data-courier-refresh]')) refresh(); };
  const onVisibility = () => {
    if (document.hidden) { ++epoch; shipments = []; error = ''; loaded = false; refreshAfterPending = false; render(); }
    else refresh();
  };
  container.addEventListener('click', onClick);
  document.addEventListener('visibilitychange', onVisibility);
  const timer = setInterval(() => { if (!document.hidden) refresh(); }, Math.max(5000, Number(options.pollIntervalMs) || 15000));
  const freshnessTimer = setInterval(() => {
    if (destroyed || document.hidden) return;
    container.querySelectorAll('.courier-shipment').forEach((card, index) => {
      const shipment = shipments[index];
      if (shipment?.location && !isFreshCourierPoint(shipment.location)) {
        shipment.location = null; shipment.trail = []; shipment.location_state = 'stale';
        card.querySelector('.courier-location').innerHTML = courierLocationMarkup(shipment);
      }
    });
  }, 5000);
  render();
  return { ready: refresh(), refresh, destroy() { destroyed = true; ++epoch; shipments = []; api.destroy(); clearInterval(timer); clearInterval(freshnessTimer); container.removeEventListener('click', onClick); document.removeEventListener('visibilitychange', onVisibility); } };
=======
export function courierTrackingResult(raw) {
  if (!raw) return null;
  const steps = [];
  let latest = null;
  for (const [key, label, tsKey] of STEPS) {
    const v = raw[key];
    if (v) {
      steps.push({ key, label, at: v });
      if (!latest || v > latest.at) latest = { key, label, at: v };
    }
  }
  return { steps, latest };
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}
