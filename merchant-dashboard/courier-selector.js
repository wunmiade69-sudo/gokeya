/* Uses the merchant workspace's existing authenticated RPC transport. */
export function mountCourierSelector(container, { rpc, merchantId, orderId, orderMerchantId = null, escapeHtml, toast } = {}) {
  const esc = escapeHtml || ((v = '') => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  let generation = 0, busy = false, couriers = [], shipments = [], error = '', query = '', nearby = false;
  const active = () => container.isConnected;
  function render() {
    if (!active()) return;
    const current = shipments.filter((s) => !['completed', 'cancelled'].includes(s.status));
    container.innerHTML = `<h4>Choose a delivery partner</h4><p class="form-hint">Only KYC-approved, available couriers appear. Choose by approximate distance, name or service area. Distances are straight-line estimates, not road travel times.</p>${current.length ? current.map((s) => `<div class="courier-selected"><strong>${esc(s.courier_name || 'Assigned courier')}</strong><span class="status">${esc(String(s.courier_milestone || s.status).replaceAll('_', ' '))}</span><p class="form-hint">An active delivery partner is already assigned. New assignment is blocked until it ends.</p></div>`).join('') : `<form data-courier-search class="courier-search"><div class="form-group"><label for="merchant-courier-query">Courier name or service area</label><input id="merchant-courier-query" name="query" type="search" maxlength="100" value="${esc(query)}" placeholder="Find an available courier"></div><label class="courier-nearby"><input type="checkbox" name="nearby" ${nearby ? 'checked' : ''}> Nearby only (within approximately 50 km)</label><button type="submit" class="btn btn-secondary" ${busy ? 'disabled' : ''}>Find couriers</button></form><p class="form-hint">Nearby needs a saved store location and a courier who opted to share their approximate pickup area. Uncheck nearby to choose by preference instead.</p><div class="courier-candidates">${couriers.length ? couriers.map((c) => `<div class="courier-candidate"><div><strong>${esc(c.display_name)}</strong><small>${esc(String(c.vehicle_type).replaceAll('_', ' '))} · ${esc(c.service_area)}</small><small>${c.distance_km !== null && c.distance_km !== undefined && Number.isFinite(Number(c.distance_km)) ? `Approximately ${Number(c.distance_km).toFixed(1)} km away` : 'Distance not shared / store location unavailable'}</small></div><button type="button" class="btn btn-primary" data-choose-courier="${esc(c.user_id)}" ${busy ? 'disabled' : ''}>Choose courier</button></div>`).join('') : '<p class="data-note">No matching available couriers. Try another name or service area, or turn off the nearby filter.</p>'}</div>`}${error ? `<p class="error-message" role="alert">${esc(error)}</p>` : ''}<button type="button" class="btn btn-secondary" data-courier-reload ${busy ? 'disabled' : ''}>Refresh delivery partner</button>`;
  }
  async function refresh() {
    const requestId = ++generation;
    busy = true; error = ''; render();
    try {
      const [tracking, directory] = await Promise.all([
        rpc('get_delivery_tracking', { p_order_id: orderId }),
        rpc('merchant_find_couriers', { p_merchant_id: merchantId, p_query: query, p_nearby_only: nearby }),
      ]);
      if (!active() || requestId !== generation) return;
      shipments = Array.isArray(tracking) ? tracking : [];
      couriers = Array.isArray(directory) ? directory : [];
    } catch (err) { if (requestId === generation) { shipments = []; couriers = []; error = err.message; } }
    finally { if (requestId === generation) { busy = false; render(); } }
  }
  async function onSubmit(event) {
    if (!event.target.matches('[data-courier-search]')) return;
    event.preventDefault(); if (busy) return;
    const data = new FormData(event.target); query = String(data.get('query') || '').trim(); nearby = Boolean(data.get('nearby'));
    await refresh();
  }
  async function onClick(event) {
    if (busy) return;
    if (event.target.closest('[data-courier-reload]')) { await refresh(); return; }
    const button = event.target.closest('[data-choose-courier]');
    if (!button) return;
    const person = couriers.find((c) => c.user_id === button.dataset.chooseCourier);
    if (!person || !window.confirm(`Assign ${person.display_name} to collect and deliver this package?`)) return;
    busy = true; button.disabled = true; error = '';
    try {
      const result = await rpc('merchant_assign_courier', { p_order_id: orderId, p_agent_user_id: person.user_id, p_order_merchant_id: orderMerchantId });
      if (result === false || result === null) throw new Error('The server did not confirm this assignment.');
      toast?.('Delivery partner assigned. They can now accept this package.');
    } catch (err) { error = `${err.message} Refresh to check the assignment before retrying.`; busy = false; render(); return; }
    busy = false; await refresh();
  }
  container.addEventListener('submit', onSubmit); container.addEventListener('click', onClick);
  const ready = refresh();
  return { ready, refresh, destroy() { generation++; container.removeEventListener('submit', onSubmit); container.removeEventListener('click', onClick); } };
}
