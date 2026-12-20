// Shared Supabase Storage helper for the merchant dashboard.
// Uses the Storage REST API directly (no JS SDK) and XMLHttpRequest so we can
// report real upload progress to the UI.

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB

function baseUrl(supabaseUrl) {
<<<<<<< HEAD
  return String(supabaseUrl || '').replace(/\/+$/, '');
=======
  return String(supabaseUrl || '').replace(//+$/, '');
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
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
<<<<<<< HEAD

export function publicObjectUrl(supabaseUrl, bucket, path) {
  return `${baseUrl(supabaseUrl)}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath(path)}`;
}

export function validateImageFile(file) {
  if (!file) throw new Error('Choose an image file first.');
  if (typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error(`"${file.name || 'file'}" is not an image. Only image/* files are allowed.`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`"${file.name || 'file'}" is larger than 10MB.`);
  }
  return true;
}

/**
 * Upload a file to a Supabase Storage bucket using the authenticated user token.
 * Resolves with { path, publicUrl }. Reports 0-100 progress via onProgress.
 */
export function uploadToBucket({
  supabaseUrl,
  accessToken,
  anonKey,
  bucket,
  path,
  file,
  onProgress,
}) {
  return new Promise((resolve, reject) => {
    try {
      validateImageFile(file);
      if (!supabaseUrl || !bucket || !path) throw new Error('Storage is not configured.');
    } catch (err) {
      reject(err);
      return;
    }

    const url = `${baseUrl(supabaseUrl)}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath(path)}`;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken || anonKey}`);
    xhr.setRequestHeader('apikey', anonKey);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('Cache-Control', '3600');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100);
        resolve({ path, publicUrl: publicObjectUrl(supabaseUrl, bucket, path) });
        return;
      }
      let message = '';
      try {
        const payload = JSON.parse(xhr.responseText || '{}');
        message = payload.message || payload.error || '';
      } catch (_) { /* non-JSON error body */ }
      reject(new Error(message || `Upload failed (HTTP ${xhr.status}). Check the storage bucket policies.`));
    };

    xhr.onerror = () => reject(new Error('Network error during upload. Check your connection and retry.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));
    xhr.send(file);
  });
}
=======
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
