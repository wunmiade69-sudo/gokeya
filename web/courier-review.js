import { createCourierApi, escapeCourierHtml as esc } from './courier-api.js';

/** Manual courier review. RLS and the review RPC require the reviewer MFA role. */
export function renderCourierReview(container, ctx = {}) {
  const api = createCourierApi(ctx);
  let destroyed = false, busy = false, allowed = false, status = 'pending', rows = [], error = '', offset = 0;
  const documents = new Map();
  let documentLink = '';
  function render() {
    if (destroyed) return;
<<<<<<< HEAD
    container.innerHTML = `<section class="courier-tracking courier-kyc-review" aria-label="Courier identity review"><div class="courier-toolbar"><div><span class="courier-eyebrow">GOKEYA / PRIVATE IDENTITY REVIEW</span><h1>Courier KYC</h1><p>Review evidence before approving a delivery partner. Approval here records a manual review, not a third-party identity verification.</p></div><button class="courier-btn courier-btn--soft" type="button" data-review-refresh ${busy ? 'disabled' : ''}>Refresh</button></div>${error ? `<p class="courier-error" role="alert">${esc(error)}</p>` : ''}${!allowed ? '<p class="courier-notice">An active reviewer or operations role with completed MFA is required.</p>' : `<label for="courier-review-filter">Review status</label><select id="courier-review-filter">${['pending', 'approved', 'needs_information', 'rejected', 'suspended'].map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${esc(s.replaceAll('_', ' '))}</option>`).join('')}</select><p class="courier-fine">Identity evidence is private. Open it only for this review; access links expire after 60 seconds and must not be forwarded.</p>${rows.length ? rows.map((p) => `<article class="courier-card" data-courier-review="${esc(p.user_id)}"><header class="courier-card-head"><h2>${esc(p.display_name)}</h2><span class="courier-badge">${esc(p.verification_status.replaceAll('_', ' '))}</span></header><dl><dt>Phone</dt><dd>${esc(p.phone_number)}</dd><dt>Vehicle / service area</dt><dd>${esc(p.vehicle_type)} · ${esc(p.service_area)}</dd><dt>Residential address — private</dt><dd>${esc(p.residential_address)}</dd><dt>Identity type</dt><dd>${esc(p.identity_type)}</dd>${p.review_reason ? `<dt>Previous review feedback</dt><dd>${esc(p.review_reason)}</dd>` : ''}</dl><button class="courier-btn courier-btn--soft" type="button" data-review-documents="${esc(p.user_id)}">Load private evidence</button><div class="courier-evidence">${(documents.get(p.user_id) || []).map((doc) => `<button class="courier-btn courier-btn--soft" type="button" data-view-document="${esc(doc.document_id || doc.evidence_id || doc.file_path)}" data-document-owner="${esc(p.user_id)}">View ${esc(doc.document_type.replaceAll('_', ' '))}</button>`).join('')}</div>${['pending', 'approved'].includes(p.verification_status) ? `<form data-review-form="${esc(p.user_id)}"><label for="courier-decision-${esc(p.user_id)}">Decision</label><select id="courier-decision-${esc(p.user_id)}" name="decision">${(p.verification_status === 'pending' ? [['approved', 'Approve'], ['needs_information', 'Request more information'], ['rejected', 'Reject']] : [['suspended', 'Suspend courier']]).map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select><label for="courier-reason-${esc(p.user_id)}">Review reason (at least 10 characters for a negative decision)</label><textarea id="courier-reason-${esc(p.user_id)}" name="reason" maxlength="1000" rows="3"></textarea><div class="courier-actions"><button class="courier-btn" type="submit">Record review decision</button></div></form>` : ''}</article>`).join('') : '<div class="courier-card"><h2>No cases with this status</h2><p>Submitted courier applications will appear here.</p></div>'}<div class="courier-actions"><button type="button" class="courier-btn courier-btn--soft" data-review-page="previous" ${offset === 0 ? 'disabled' : ''}>Previous cases</button><button type="button" class="courier-btn courier-btn--soft" data-review-page="next" ${rows.length < 50 ? 'disabled' : ''}>Next cases</button></div>`}${documentLink ? `<a class="courier-private-link" href="${esc(documentLink)}" target="_blank" rel="noopener noreferrer">Open private evidence in a new tab — link expires in 60 seconds ↗</a>` : ''}</section>`;
=======
    container.innerHTML = `<section class="courier-tracking courier-kyc-review" aria-label="Courier identity review"><div class="courier-toolbar"><div><span class="courier-eyebrow">GOKEYA / PRIVATE IDENTITY REVIEW</span><h1>Courier KYC</h1><p>Review evidence before approving a delivery partner. Approval here records a manual review, not a third-party identity verification.</p></div><button class="courier-btn courier-btn--soft" type="button" data-review-refresh ${busy ? 'disabled' : ''}>Refresh</button></div>${error ? `<p class="courier-error" role="alert">${esc(error)}</p>` : ''}${!allowed ? '<p class="courier-notice">An active reviewer or operations role with completed MFA is required.</p>' : `<label for="courier-review-filter">Review status</label><select id="courier-review-filter">${['pending', 'approved', 'needs_information', 'rejected', 'suspended'].map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${esc(s.replaceAll('_', ' '))}</option>`).join('')}</select><p class="courier-fine">Identity evidence is private. Open it only for this review; access links expire after 60 seconds and must not be forwarded.</p>${rows.length ? rows.map((p) => `<article class="courier-card" data-courier-review="${esc(p.user_id)}"><header class="courier-card-head"><h2>${esc(p.display_name)}</h2><span class="courier-badge">${esc(p.verification_status.replaceAll('_', ' '))}</span></header><dl><dt>Phone</dt><dd>${esc(p.phone_number)}</dd><dt>Vehicle / service area</dt><dd>${esc(p.vehicle_type)} · ${esc(p.service_area)}</dd><dt>Residential address — private</dt><dd>${esc(p.residential_address)}</dd><dt>Identity type</dt><dd>${esc(p.identity_type)}</dd>${p.review_reason ? `<dt>Previous review feedback</dt><dd>${esc(p.review_reason)}</dd>` : ''}</dl><button class="courier-btn courier-btn--soft" type="button" data-review-documents="${esc(p.user_id)}">Load private evidence</button><div class="courier-evidence">${(documents.get(p.user_id) || []).map((doc) => `<button class="courier-btn courier-btn--soft" type="button" data-view-document="${esc(doc.document_id || doc.evidence_id || doc.file_path)}" data-document-owner="${esc(p.user_id)}">View ${esc(doc.document_type.replaceAll('_', ' '))}</button>`).join('')}</div>${['pending', 'approved'].includes(p.verification_status) ? `<form data-review-form="${esc(p.user_id)}"><label for="courier-decision-${esc(p.user_id)}">Decision</label><select id="courier-decision-${esc(p.user_id)}" name="decision">${(p.verification_status === 'pending' ? [['approved', 'Approve'], ['needs_information', 'Request more information'], ['rejected', 'Reject']] : [['suspended', 'Suspend courier']]).map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select><label for="courier-reason-${esc(p.user_id)}">Review reason (at least 10 characters for a negative decision)</label><textarea id="courier-reason-${esc(p.user_id)}" name="reason" maxlength="1000" rows="3"></textarea><div class="courier-actions"><button class="courier-btn" type="submit">Record review decision</button></div></form>` : ''}</article>`).join('') : '<div class="courier-card"><h2>No cases with this status</h2><p>Submitted courier applications will appear here.</p></div>'}</article>`).join('') : '<div class="courier-card"><h2>No cases with this status</h2><p>Submitted courier applications will appear here.</p></div>'}${documentLink ? `<a class="courier-private-link" href="${esc(documentLink)}" target="_blank" rel="noopener noreferrer">Open private evidence in a new tab — link expires in 60 seconds ↗</a>` : ''}</section>`;
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  }
  async function refresh() {
    if (destroyed || busy) return;
    busy = true; documentLink = ''; error = ''; render();
    try {
      if (!allowed) {
        const checks = await Promise.all(['kyc_reviewer', 'operations_admin', 'admin'].map((role) => api.rpc('is_staff', { required_role: role })));
        allowed = checks.some((value) => value === true);
      }
      if (!allowed) return;
      const result = await api.select(`courier_profiles?verification_status=eq.${encodeURIComponent(status)}&select=user_id,display_name,phone_number,vehicle_type,service_area,residential_address,identity_type,verification_status,review_reason&order=user_id&limit=50&offset=${offset}`);
      rows = Array.isArray(result) ? result : [];
    } catch (err) { rows = []; error = err.message; }
    finally { busy = false; render(); }
  }
  async function onClick(event) {
    const button = event.target.closest('button');
    if (!button || busy) return;
    if (button.hasAttribute('data-review-refresh')) { await refresh(); return; }
    if (button.dataset.reviewPage) { offset = button.dataset.reviewPage === 'next' ? offset + 50 : Math.max(0, offset - 50); documents.clear(); await refresh(); return; }
    const owner = button.dataset.reviewDocuments || button.dataset.documentOwner;
    if (!owner) return;
    busy = true; button.disabled = true; error = ''; documentLink = '';
    try {
      if (button.dataset.reviewDocuments) {
        const result = await api.select(`courier_kyc_documents?courier_user_id=eq.${encodeURIComponent(owner)}&select=document_type,file_path`);
        documents.set(owner, Array.isArray(result) ? result : []);
        if (!documents.get(owner).length) throw new Error('No evidence is attached to this application. Do not approve it.');
      } else {
        const doc = documents.get(owner)?.find((d) => (d.document_id || d.evidence_id || d.file_path) === button.dataset.viewDocument);
        if (!doc) throw new Error('Reload the private evidence list.');
        documentLink = await api.signedDocument(doc.file_path);
      }
    } catch (err) { error = err.message; }
    finally { busy = false; render(); if (documentLink) container.querySelector('.courier-private-link')?.focus(); }
  }
  async function onSubmit(event) {
    const form = event.target.closest('[data-review-form]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    const data = new FormData(form), decision = String(data.get('decision')), reason = String(data.get('reason') || '').trim();
    if (decision !== 'approved' && reason.length < 10) { error = 'Give a review reason of at least 10 characters.'; render(); return; }
    if (!window.confirm(`Record this courier decision: ${decision.replaceAll('_', ' ')}?`)) return;
<<<<<<< HEAD
    busy = true;
    form.querySelector('button').disabled = true;
=======
    busy = true; form.querySelector('button').disabled = true;
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
    try {
      await api.mutate('admin_review_courier', { p_user_id: form.dataset.reviewForm, p_status: decision, p_reason: reason || null });
      documents.clear(); documentLink = ''; error = '';
    } catch (err) { error = err.message; busy = false; render(); return; }
    busy = false; await refresh();
  }
  const onChange = (event) => { if (event.target.id === 'courier-review-filter') { status = event.target.value; offset = 0; documents.clear(); refresh(); } };
  container.addEventListener('click', onClick); container.addEventListener('submit', onSubmit); container.addEventListener('change', onChange);
  render();
  return { ready: refresh(), refresh, destroy() { destroyed = true; rows = []; documents.clear(); documentLink = ''; api.destroy(); container.removeEventListener('click', onClick); container.removeEventListener('submit', onSubmit); container.removeEventListener('change', onChange); } };
}
