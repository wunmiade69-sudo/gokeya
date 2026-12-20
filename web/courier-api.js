/* Shared authenticated transport. No service keys, session copies or GPS storage. */
export const escapeCourierHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g,
<<<<<<< HEAD
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
=======
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '&quot;': '&#39;' }[c]));
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76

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
<<<<<<< HEAD

export function courierTrackingResult(value) {
  if (!Array.isArray(value) || !value.every((row) => shipment(row)
    && ['live', 'stale', 'not_shared', 'inactive', 'awaiting_collection'].includes(row.location_state)
    && (row.location === null || record(row.location)) && Array.isArray(row.trail) && row.trail.every(record))) {
    throw new Error('The server returned invalid delivery updates. Refresh to try again.');
  }
  return value;
}

export function courierSignedDocumentUrl(base, path, value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('A private document link could not be created.');
  // The Storage API returns /object/sign/… relative to its /storage/v1 base.
  const source = value.startsWith('/object/') ? `/storage/v1${value}` : value;
  const url = new URL(source, `${base}/storage/v1/`);
  if (url.origin !== new URL(base).origin || url.username || url.password || url.hash
    || url.pathname !== `/storage/v1/object/sign/courier-kyc/${path}`
    || !url.searchParams.get('token')) throw new Error('The private document link is invalid.');
  return url.href;
}

export function createCourierApi(ctx = {}) {
  const base = String(ctx.supabaseUrl || '').replace(/\/+$/, '');
  const key = String(ctx.anonKey || '');
  const pending = new Set();
  let destroyed = false;
  async function request(path, { method = 'GET', body, raw = false, keepalive = false } = {}) {
    if (destroyed) throw new Error('This delivery page is closed.');
    const session = ctx.getSession?.();
    const token = session?.access_token;
    const actor = session?.user?.id;
    if (!base || !key) throw new Error('The delivery page has not been set up yet.');
    if (!token || !actor) throw new Error('Please sign in again to manage your deliveries.');
    const abort = new AbortController();
    pending.add(abort);
    const timeout = setTimeout(() => abort.abort(), 20000);
    try {
      const response = await fetch(`${base}/${path}`, {
        method, signal: abort.signal, keepalive, cache: 'no-store',
        headers: { apikey: key, Authorization: `Bearer ${token}`, Accept: 'application/json',
          'Content-Type': raw ? body.type : 'application/json', ...(raw ? { 'x-upsert': 'false' } : {}) },
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null);
      if (destroyed || ctx.getSession?.()?.user?.id !== actor) throw new Error('Your sign-in details changed. Reopen the delivery page.');
      if (!response.ok) {
        if (response.status === 401) throw new Error('Your session has expired. Please sign in again.');
        if (response.status === 404 || payload?.code === 'PGRST202') throw new Error('The courier upgrade is not available on this server yet.');
        throw new Error(payload?.message || payload?.error || 'The delivery request could not be completed.');
      }
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('The delivery request timed out. Refresh to check its result before trying again.');
      throw error;
    } finally { clearTimeout(timeout); pending.delete(abort); }
  }
  const rpc = (name, params = {}, options = {}) => request(`rest/v1/rpc/${encodeURIComponent(name)}`, { method: 'POST', body: params, keepalive: options.keepalive === true });
  return {
    rpc,
    async mutate(name, params = {}, options = {}) {
      const result = await rpc(name, params, options);
      if (result === false || result === null) throw new Error('The server did not confirm this change. Refresh to check its result before trying again.');
      return result;
    },
    select: (path) => request(`rest/v1/${path}`),
    upload: (path, file) => request(`storage/v1/object/courier-kyc/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: file, raw: true }),
    async signedDocument(path) {
      if (typeof path !== 'string' || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|pdf)$/i.test(path)) throw new Error('The document path is invalid.');
      const payload = await request(`storage/v1/object/sign/courier-kyc/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: { expiresIn: 60 } });
      const value = payload?.signedURL || payload?.signedUrl;
      return courierSignedDocumentUrl(base, path, value);
    },
    destroy() { destroyed = true; pending.forEach((abort) => abort.abort()); pending.clear(); },
  };
}
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
