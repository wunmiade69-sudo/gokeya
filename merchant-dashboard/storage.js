// Shared Supabase Storage helper for the merchant dashboard.
// Uses the Storage REST API directly (no JS SDK) and XMLHttpRequest so we can
// report real upload progress to the UI.

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB

function baseUrl(supabaseUrl) {
  return String(supabaseUrl || '').replace(//+$/, '');
}

export function safeFileName(name = 'image') {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(-80) || 'image';
}

export function encodedPath(path = '') {
  return String(path).split('/').filter(Boolean).map(encodeURIComponent).join('/');
}
