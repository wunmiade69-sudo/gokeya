/* Shared authenticated transport. No service keys, session copies or GPS storage. */
export const escapeCourierHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '&quot;': '&#39;' }[c]));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const shipment = (value) => record(value) && UUID.test(value.assignment_id)
  && ['assigned', 'accepted', 'in_progress', 'completed', 'cancelled'].includes(value.status);

export function courierWorkspaceResult(value) {
  if (!record(value) || !(value.profile === null || (record(value.profile) && UUID.test(value.profile.user_id)
    && ['draft', 'pending', 'needs_information', 'approved', 'rejected', 'suspended'].includes(value.profile.verification_status)))
    || !Array.isArray(value.documents) || !value.documents.every((doc) => record(doc)
      && ['government_id', 'selfie', 'drivers_licence'].includes(doc.document_type) && typeof doc.file_path === 'string')
    || !Array.isArray(value.jobs) || !value.jobs.every(shipment)) {
    throw new Error('We could not read your courier details. Refresh to try again.');
  }
  return value;
}
