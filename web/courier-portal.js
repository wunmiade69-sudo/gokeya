import { createCourierApi, courierWorkspaceResult, escapeCourierHtml as esc } from './courier-api.js';
import { courierMilestonesMarkup } from './courier-tracking.js';
import { createCourierLocation } from './courier-location.js';
import { joinShareMarkup, mountJoinShares } from './portal-share.js';

const VEHICLES = [['bicycle', 'Bicycle'], ['motorcycle', 'Motorcycle'], ['car', 'Car'], ['van', 'Van'], ['on_foot', 'On foot']];
const IDENTITIES = [['national_id', 'National identity card'], ['passport', 'Passport'], ['drivers_licence', 'Driver’s licence'], ['voters_card', 'Voter’s card']];
const DOCS = [['government_id', 'Government-issued identity document'], ['selfie', 'Recent selfie'], ['drivers_licence', 'Valid driver’s licence (motorcycle, car or van)']];
const EDITABLE = new Set(['draft', 'needs_information', 'rejected']);
const ACTIVE = new Set(['accepted', 'in_progress']);
const time = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toLocaleString('en-NG') : 'Not recorded';
const label = (value) => String(value || '').replaceAll('_', ' ');
const hasConsent = (job) => Boolean(job.location_consent_at
  && (!job.location_revoked_at || new Date(job.location_consent_at) > new Date(job.location_revoked_at)));

export function renderCourierPortal(container, ctx = {}) {
  let shareController = null;
  const api = createCourierApi(ctx);
  const state = { destroyed: false, busy: false, loading: true, workspaceFailed: false, refreshing: null, profile: null, documents: [], jobs: [], error: '', message: '',
    gps: { assignmentId: '', pendingRevocations: [], message: 'Location sharing is off.', error: '' } };
  // Keep consent requests alive through navigation so a successful late enable
  // is followed by its ordered revoke even after the ordinary page API closes.
  const trackingApi = createCourierApi(ctx);
  const location = createCourierLocation({ geolocation: navigator.geolocation,
    isSecure: () => window.isSecureContext, isHidden: () => document.hidden,
    setConsent: (id, enabled, options) => trackingApi.mutate('courier_set_tracking', { p_assignment_id: id, p_enabled: enabled }, options),
    record: (id, point) => trackingApi.mutate('courier_record_location', { p_assignment_id: id, p_latitude: point.latitude, p_longitude: point.longitude, p_accuracy: point.accuracy, p_captured_at: point.captured_at }),
    onChange(next) {
      if (state.destroyed) return;
      const layoutChanged = next.assignmentId !== state.gps.assignmentId || next.pendingRevocations.join() !== state.gps.pendingRevocations.join();
      state.gps = next;
      if (layoutChanged && !state.loading) render(); else showNotice();
    },
  });
  const signedIn = () => Boolean(ctx.getSession?.()?.access_token);
  const currentPosition = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation || !window.isSecureContext) { reject(new Error('Location needs a secure connection and a browser with GPS permission.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Location was unavailable or permission was denied. You can choose availability without a location.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
  function showNotice() {
    if (state.destroyed) return;
    const notice = container.querySelector('[data-courier-notice]');
    if (notice) { notice.className = state.error || state.gps.error ? 'courier-error' : 'courier-notice'; notice.textContent = state.error || state.gps.error || state.message; notice.hidden = !notice.textContent; }
    const gps = container.querySelector('[data-gps-status]');
    if (gps) gps.textContent = state.gps.message;
  }
  function profileMarkup() {
    const p = state.profile || {};
    const editable = !state.profile || EDITABLE.has(p.verification_status);
    const input = (name, title, value, attrs = '') => `<div class="courier-field"><label for="courier-${name}">${title}</label><input id="courier-${name}" name="${name}" value="${esc(value || '')}" ${attrs} required></div>`;
    return `<section class="courier-card" aria-labelledby="courier-kyc-title"><header class="courier-card-head"><div><span class="courier-eyebrow">01 / IDENTITY REVIEW</span><h2 id="courier-kyc-title">Your courier profile &amp; KYC</h2></div><span class="courier-badge">${esc(label(p.verification_status || 'not started'))}</span></header><p>Only approved couriers can receive delivery assignments. Your identity documents and residential address are private: merchants and customers cannot see them.</p>${p.review_reason ? `<p class="courier-warning">Reviewer feedback: ${esc(p.review_reason)}</p>` : ''}<form data-courier-form="profile"><fieldset ${!editable ? 'disabled' : ''}><div class="courier-form-grid">${input('display_name', 'Full legal name', p.display_name, 'autocomplete="name" minlength="2" maxlength="100"')}${input('phone_number', 'Contact phone number', p.phone_number, 'type="tel" autocomplete="tel" minlength="7" maxlength="30"')}<div class="courier-field"><label for="courier-vehicle">Delivery vehicle</label><select id="courier-vehicle" name="vehicle_type">${VEHICLES.map(([value, title]) => `<option value="${value}" ${p.vehicle_type === value ? 'selected' : ''}>${title}</option>`).join('')}</select></div>${input('service_area', 'Service area / city', p.service_area, 'maxlength="150"')}<div class="courier-field"><label for="courier-identity">Identity document type</label><select id="courier-identity" name="identity_type">${IDENTITIES.map(([value, title]) => `<option value="${value}" ${p.identity_type === value ? 'selected' : ''}>${title}</option>`).join('')}</select></div>${input('residential_address', 'Residential address (private)', p.residential_address, 'autocomplete="street-address" minlength="10" maxlength="500"')}</div>${editable ? '<button class="courier-btn" type="submit">Save courier profile</button>' : ''}</fieldset></form>${!editable ? '<p class="courier-fine">Profile and evidence are locked during review or approval. Contact support for changes.</p>' : ''}<div class="courier-documents">${DOCS.map(([type, title]) => {
      const doc = state.documents.find((d) => d.document_type === type);
      return `<div class="courier-document"><div><strong>${esc(title)}</strong><small>${doc ? 'Private evidence attached' : 'Not attached'}</small></div>${editable && state.profile ? `<form data-courier-form="document" data-document-type="${type}"><label class="sr-only" for="courier-file-${type}">${esc(title)}</label><input id="courier-file-${type}" name="document" type="file" accept="${type === 'selfie' ? 'image/jpeg,image/png' : 'image/jpeg,image/png,application/pdf'}" required><button class="courier-btn courier-btn--soft" type="submit">${doc ? 'Replace evidence' : 'Upload'}</button></form>` : ''}</div>`;
    }).join('')}</div><p class="courier-fine">JPEG or PNG; identity documents and licences may also be PDF. Maximum 5 MB per file. Use genuine documents. This is a manual review workflow, not an automated identity-verification claim.</p>${editable && state.profile ? '<button type="button" class="courier-btn" data-courier-action="submit-kyc">Submit KYC for review</button>' : ''}</section>`;
  }
  function availabilityMarkup() {
    const p = state.profile;
    if (p?.verification_status !== 'approved') return '';
    const online = p.is_available && new Date(p.availability_expires_at).getTime() > Date.now();
    return `<section class="courier-card"><span class="courier-eyebrow">02 / WORK AVAILABILITY</span><h2>${online ? 'Available for selection' : 'Not listed for new deliveries'}</h2><p>${online ? `Availability expires ${esc(time(p.availability_expires_at))}.` : 'Choose when merchants can find and select you. Availability lasts 30 minutes; refresh it when you are still ready.'}</p><form data-courier-form="availability"><label class="courier-check"><input type="checkbox" name="share_area"> Share my approximate pickup area once so nearby merchants can find me.</label><p class="courier-fine">Optional. This uses a rounded location for proximity, not a live GPS trail. Without it, merchants can still choose you by name or service area. Active-trip precise sharing is a separate choice.</p><div class="courier-actions"><button type="submit" class="courier-btn">${online ? 'Refresh availability' : 'Make me available'}</button><button type="button" class="courier-btn courier-btn--soft" data-courier-action="offline">Go offline</button></div></form></section>`;
  }
  function jobsMarkup() {
    const jobs = [...state.jobs].sort((a, b) => Number(['completed', 'cancelled'].includes(a.status)) - Number(['completed', 'cancelled'].includes(b.status)));
    return `<section id="courier-deliveries" aria-labelledby="courier-jobs-title"><div class="courier-toolbar"><div><h2 id="courier-jobs-title">Deliveries</h2><p class="courier-fine">Current assignments appear before completed deliveries.</p></div><button type="button" class="courier-btn courier-btn--soft" data-courier-action="refresh">Refresh jobs</button></div><p class="courier-fine" data-gps-status role="status">${esc(state.gps.message)}</p>${state.gps.pendingRevocations.length ? '<button type="button" class="courier-btn courier-btn--danger" data-courier-action="stop-gps">Retry stopping server location sharing</button>' : ''}${jobs.length ? jobs.map((job) => {
      const next = { assigned: ['accepted', 'Accept delivery'], accepted: ['package_collected', 'Confirm package collected'], package_collected: ['on_the_way', 'Start journey — on the way'], on_the_way: ['arriving', 'Notify customer: arriving soon'] }[job.courier_milestone || job.status];
      const approved = state.profile?.verification_status === 'approved';
      const live = ACTIVE.has(job.status);
      const tracking = state.gps.assignmentId === job.assignment_id;
      return `<article class="courier-card" data-courier-job="${esc(job.assignment_id)}"><header class="courier-card-head"><div><span class="courier-eyebrow">${esc(job.public_reference || 'Delivery')}</span><h3>${esc(job.merchant_name || 'GOKEYA store')}</h3></div><span class="courier-badge">${esc(label(job.courier_milestone || job.status))}</span></header>${job.pickup_address ? `<p><strong>Collect from:</strong> ${esc(job.pickup_address)}</p>` : ''}${job.delivery_address ? `<p><strong>Deliver to:</strong> ${esc(job.delivery_address)}</p>` : `<p><strong>Delivery area:</strong> ${esc(job.delivery_area || 'Details are available after acceptance.')}</p>`}${job.customer_name ? `<p><strong>Recipient:</strong> ${esc(job.customer_name)}${job.customer_phone ? ` · ${esc(job.customer_phone)}` : ''}</p>` : ''}${courierMilestonesMarkup(job)}<div class="courier-actions">${next && approved && !['completed', 'cancelled'].includes(job.status) ? `<button type="button" class="courier-btn" data-courier-action="milestone" data-assignment="${esc(job.assignment_id)}" data-milestone="${next[0]}">${next[1]}</button>` : ''}</div>${live && approved ? `<div class="courier-tracking-consent"><h4>Active-delivery location</h4><p>Your precise GPS can be shared with authorised delivery staff and, after package collection, the customer for this delivery only. Stop at any time. No tracking starts automatically.</p>${!tracking ? `<label class="courier-check"><input type="checkbox" data-gps-consent="${esc(job.assignment_id)}"> I consent to precise location sharing for this active delivery.</label><button type="button" class="courier-btn courier-btn--soft" data-courier-action="start-gps" data-assignment="${esc(job.assignment_id)}">Start location sharing</button>` : `<button type="button" class="courier-btn courier-btn--danger" data-courier-action="stop-gps">Stop location sharing</button>`}<p class="courier-fine">Keep this page open in the foreground. Browsers may stop GPS in the background; this website does not promise background tracking.</p></div>` : ''}${live ? '<p class="courier-notice">At handover, ask the customer to share the delivery code with the merchant for verification. You cannot mark an unverified package delivered or view its stored code.</p>' : ''}</article>`;
    }).join('') : '<div class="courier-card"><h3>No assignments yet</h3><p>Once approved, make yourself available. A merchant can then choose you for a delivery.</p></div>'}</section>`;
  }
  function render() {
    if (state.destroyed) return;
    shareController?.destroy(); shareController = null;
    const focused = container.contains(document.activeElement) ? document.activeElement : null;
    const focusId = focused?.id;
    const focusAction = focused?.dataset.courierAction;
    const focusAssignment = focused?.dataset.assignment;
    const profileOpen = Boolean(container.querySelector('.courier-profile-details')?.open);
    if (!signedIn()) {
      container.innerHTML = `<section class="courier-portal courier-welcome"><header class="courier-portal-head"><a href="/courier" class="courier-wordmark"><img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA"><span>Delivery</span></a><a class="courier-text-link" href="mailto:paxisupport@gmail.com">Delivery support</a></header><div class="courier-welcome-grid"><div><h1>Manage your deliveries.</h1><p>From collection to handover: manage assigned packages, update each milestone and choose when to share your live location.</p><div class="courier-actions"><a class="courier-btn" href="/login?next=%2Fcourier">Sign in to your courier dashboard</a><a class="courier-btn courier-btn--soft" href="/register?next=%2Fcourier">Create your GOKEYA account</a></div><p class="courier-fine">Already have a GOKEYA account? Use it here. Creating an account does not approve you for deliveries.</p></div><aside class="courier-onboarding"><h2>Before your first delivery</h2><ol><li>Save your courier profile and upload your identity documents privately.</li><li>Submit for manual review. Only approved couriers can receive assignments.</li><li>Choose your availability, then manage deliveries from your Courier dashboard.</li></ol><p class="courier-fine">GPS is optional and never starts automatically. Keep an active delivery page open in the foreground when sharing.</p></aside></div><details class="portal-share-details"><summary>Share this courier joining page</summary>${joinShareMarkup('courier')}</details></section>`;
      shareController = mountJoinShares(container);
      return;
    }
    const approved = state.profile?.verification_status === 'approved';
    const profile = `<div id="courier-profile">${profileMarkup()}</div>`;
    const deliveryLayout = approved
      ? `<div class="courier-workspace-grid courier-workspace-grid--delivery"><div>${jobsMarkup()}</div><aside>${availabilityMarkup()}<details class="courier-profile-details"${profileOpen ? ' open' : ''}><summary>View your approved courier profile</summary>${profile}</details></aside></div>`
      : `<div class="courier-workspace-grid"><div>${profile}</div><aside><section class="courier-card courier-next-step"><h2>Your next step</h2><p>${state.profile?.verification_status === 'submitted' || state.profile?.verification_status === 'under_review' ? 'Your details are being reviewed. Check reviewer feedback here before making any changes.' : 'Save your profile, attach the required evidence, then submit for manual review.'}</p><p class="courier-fine">Delivery assignments unlock after approval. Your identity evidence stays private.</p></section>${jobsMarkup()}</aside></div>`;
    container.innerHTML = `<div class="courier-portal"><header class="courier-portal-head"><a href="/courier" class="courier-wordmark"><img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA"><span>Delivery</span></a><nav aria-label="Courier navigation"><a href="#courier-deliveries">Deliveries</a><a href="#courier-profile" data-courier-profile-link>Profile</a><a href="mailto:paxisupport@gmail.com">Delivery support</a><button type="button" class="courier-btn courier-btn--soft" data-courier-action="signout">Sign out</button></nav></header><div class="courier-intro"><h1>${approved ? 'Your deliveries, in one place.' : 'Your courier application.'}</h1><p>${approved ? 'Manage your assignments and availability. Location sharing stays under your control.' : 'Complete your identity checks to get ready for delivery work.'}</p></div><p data-courier-notice role="status" tabindex="-1" hidden></p>${state.loading ? '<p role="status">Loading your deliveries…</p>' : state.workspaceFailed ? '<button type="button" class="courier-btn courier-btn--soft" data-courier-action="refresh">Try loading deliveries again</button>' : deliveryLayout}</div>`;
    // Server consent may outlive a browser refresh or belong to another device.
    // Always offer explicit revocation even without a local watchPosition ID.
    for (const job of state.jobs.filter(hasConsent)) {
      if (state.gps.assignmentId === job.assignment_id) continue;
      const card = container.querySelector(`[data-courier-job="${job.assignment_id}"]`);
      if (!card) continue;
      const stop = document.createElement('button');
      stop.type = 'button'; stop.className = 'courier-btn courier-btn--danger';
      stop.dataset.courierAction = 'stop-gps'; stop.dataset.assignment = job.assignment_id;
      stop.textContent = 'Revoke location sharing for this delivery'; card.append(stop);
    }
    if (state.workspaceFailed && state.gps.pendingRevocations.length) {
      const stop = document.createElement('button');
      stop.type = 'button'; stop.className = 'courier-btn courier-btn--danger';
      stop.dataset.courierAction = 'stop-gps'; stop.textContent = 'Retry stopping server location sharing';
      container.querySelector('.courier-portal').append(stop);
    }
    if (state.busy) container.querySelectorAll('button:not([data-courier-action="stop-gps"])').forEach((button) => { button.disabled = true; });
    showNotice();
    if (focusId) {
      const nextFocus = document.getElementById(focusId);
      if (nextFocus && container.contains(nextFocus)) nextFocus.focus({ preventScroll: true });
    } else if (focusAction) {
      const nextFocus = [...container.querySelectorAll('[data-courier-action]')].find((control) => control.dataset.courierAction === focusAction && (!focusAssignment || control.dataset.assignment === focusAssignment));
      nextFocus?.focus({ preventScroll: true });
    }
  }
  async function refresh() {
    if (state.destroyed || !signedIn()) return;
    if (state.refreshing) return state.refreshing;
    state.refreshing = loadWorkspace();
    try { await state.refreshing; } finally { state.refreshing = null; }
  }
  async function loadWorkspace() {
    try {
      const result = courierWorkspaceResult(await api.rpc('courier_get_workspace'));
      if (state.destroyed) return;
      state.profile = result.profile;
      state.documents = result.documents;
      state.jobs = result.jobs;
      state.error = ''; state.workspaceFailed = false;
      const sharingId = state.gps.assignmentId;
      if (sharingId && (state.profile?.verification_status !== 'approved' || !state.jobs.some((j) => j.assignment_id === sharingId && ACTIVE.has(j.status) && hasConsent(j)))) await location.stop();
    } catch (error) { state.error = error.message; state.workspaceFailed = true; state.profile = null; state.documents = []; state.jobs = []; await location.stop(); }
    finally { state.loading = false; render(); }
  }
  async function startTracking(id) {
    if (!container.querySelector(`[data-gps-consent="${id}"]`)?.checked) throw new Error('Confirm the active-delivery location consent first.');
    await location.start(id);
    render();
  }
  async function work(task) {
    if (state.busy || state.destroyed) return;
    state.busy = true; state.error = ''; state.message = '';
    const disabled = new Map([...container.querySelectorAll('button')].map((button) => [button, button.disabled]));
    container.querySelectorAll('button:not([data-courier-action="stop-gps"])').forEach((button) => { button.disabled = true; });
    try { await task(); }
    catch (error) { state.error = error.message; }
    finally {
      state.busy = false;
      if (!state.destroyed) {
        container.querySelectorAll('button').forEach((button) => { button.disabled = disabled.get(button) || false; });
        showNotice();
      }
    }
  }
  async function handleSubmit(event) {
    const form = event.target.closest('[data-courier-form]');
    if (!form) return;
    event.preventDefault();
    await work(async () => {
      const data = new FormData(form);
      if (form.dataset.courierForm === 'profile') {
        await api.mutate('courier_save_profile', Object.fromEntries(['display_name', 'phone_number', 'vehicle_type', 'service_area', 'residential_address', 'identity_type'].map((key) => [`p_${key}`, String(data.get(key) || '').trim()])));
        state.message = 'Courier profile saved. Attach the required private documents, then submit for review.';
      } else if (form.dataset.courierForm === 'document') {
        const file = data.get('document');
        const type = form.dataset.documentType;
        const types = type === 'selfie' ? ['image/jpeg', 'image/png'] : ['image/jpeg', 'image/png', 'application/pdf'];
        if (!file?.size || file.size > 5 * 1024 * 1024 || !types.includes(file.type)) throw new Error('Choose a supported JPEG, PNG or PDF file of no more than 5 MB. Selfies must be an image.');
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[file.type];
        const path = `${ctx.getSession().user.id}/${crypto.randomUUID()}.${ext}`;
        await api.upload(path, file);
        await api.mutate('courier_attach_document', { p_document_type: type, p_file_path: path });
        state.message = 'Private evidence attached. It is not publicly accessible.';
      } else if (form.dataset.courierForm === 'availability') {
        const position = data.get('share_area') ? await currentPosition() : null;
        await api.mutate('courier_set_availability', { p_available: true, p_latitude: position?.coords.latitude ?? null, p_longitude: position?.coords.longitude ?? null });
        state.message = 'You are available for merchant selection for up to 30 minutes.';
      }
      await refresh();
    });
  }
  async function handleClick(event) {
    const sectionLink = event.target.closest('a[href="#courier-profile"],a[href="#courier-deliveries"]');
    if (sectionLink) {
      // A native fragment change emits popstate in the surrounding SPA, which
      // would rebuild this controller and stop an active location watch.
      // These links only scroll within the current delivery workspace.
      event.preventDefault();
      if (sectionLink.hasAttribute('data-courier-profile-link')) {
        const details = container.querySelector('.courier-profile-details');
        if (details) details.open = true;
      }
      container.querySelector(sectionLink.getAttribute('href'))?.scrollIntoView({ block: 'start' });
      return;
    }
    const button = event.target.closest('[data-courier-action]');
    if (!button) return;
    const action = button.dataset.courierAction;
    if (action === 'stop-gps') {
      await location.stop({ assignmentIds: button.dataset.assignment ? [button.dataset.assignment] : state.jobs.filter(hasConsent).map((job) => job.assignment_id) });
      render(); return;
    }
    await work(async () => {
      if (action === 'refresh') await refresh();
      else if (action === 'submit-kyc') { await api.mutate('courier_submit_kyc'); state.message = 'KYC submitted for manual review. You cannot accept jobs until approved.'; await refresh(); }
      else if (action === 'offline') { await api.mutate('courier_set_availability', { p_available: false }); state.message = 'You are offline for new assignments. Any current delivery is unchanged.'; await refresh(); }
      else if (action === 'milestone') {
        if (button.dataset.milestone === 'package_collected' && !window.confirm('Confirm that the merchant has physically handed you this package?')) return;
        const confirmed = await api.mutate('courier_update_milestone', { p_assignment_id: button.dataset.assignment, p_milestone: button.dataset.milestone });
        if (confirmed !== true) throw new Error('The server did not confirm this milestone. Refresh to check its result before trying again.');
        state.message = 'Delivery milestone recorded.'; await refresh();
      } else if (action === 'start-gps') await startTracking(button.dataset.assignment);
      else if (action === 'signout') {
        await location.stop({ assignmentIds: state.jobs.filter(hasConsent).map((job) => job.assignment_id) });
        await ctx.signOut?.(); ctx.navigate?.('/courier');
      }
    });
  }
  function revokeOnExit() {
    void location.stop({ exiting: true });
  }
  const onVisibility = () => { if (document.hidden) void location.stop({ exiting: true }); };
  container.addEventListener('submit', handleSubmit);
  container.addEventListener('click', handleClick);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', revokeOnExit);
  const timer = setInterval(() => {
    if (!state.destroyed && !document.hidden && !state.busy && !container.contains(document.activeElement)) refresh();
  }, 30000);
  render();
  return { ready: refresh(), refresh, destroy() { state.destroyed = true; shareController?.destroy(); void location.destroy().finally(() => trackingApi.destroy()); api.destroy(); clearInterval(timer); container.removeEventListener('submit', handleSubmit); container.removeEventListener('click', handleClick); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', revokeOnExit); } };
}
