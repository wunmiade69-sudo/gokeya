// Multi-image product uploader for the merchant dashboard.
// Storage bucket: product-images (public read, owner-scoped write).
// Image records live in public.product_images when that table exists; otherwise
// the module falls back to products.image_url (primary image only).
//
// Required DB changes are documented in REQUIRED_MIGRATIONS.md. No DB changes
// are applied by this module.

import { uploadToBucket, safeFileName, validateImageFile } from './storage.js';
import { mountDialog } from './dialog.js';

const BUCKET = 'product-images';
const MAX_FILES = 10;

export function createProductImages(ctx) {
  const {
    config, token, request, toast, escapeHtml, getProduct, onChanged,
  } = ctx;

  let modal = null;
  let session = null; // { productId, merchantId, productName }
  let items = [];
  let tableAvailable = null; // null = unknown, true/false = probed
  let busy = false;

  const esc = (value) => escapeHtml(value == null ? '' : value);
  const key = () => `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  function close() {
    items.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    items = [];
    modal?.remove();
    modal = null;
    session = null;
    onChanged?.();
  }

  async function probeTable() {
    if (tableAvailable !== null) return tableAvailable;
    try {
      await request('GET', 'product_images?select=product_id&limit=1');
      tableAvailable = true;
    } catch (_) {
      tableAvailable = false;
    }
    return tableAvailable;
  }

  function primaryItem() {
    return items.find((item) => item.isPrimary) || null;
  }

  function ensurePrimary() {
    if (!items.length) return;
    if (!primaryItem()) items[0].isPrimary = true;
  }

  function renderList() {
    const list = modal?.querySelector('#pi-list');
    if (!list) return;
    if (!items.length) {
      list.innerHTML = '<p class="empty-state">No images yet. Choose image files above to add them.</p>';
      return;
    }
    const canReorder = !busy;
    list.innerHTML = items.map((item, index) => `
      <article class="pi-item" data-key="${esc(item.key)}">
        <div class="pi-thumb">
          <img src="${esc(item.url || item.previewUrl)}" alt="${esc(item.file?.name || 'Product image')}">
          ${item.isPrimary ? '<span class="pi-primary-tag">Primary</span>' : ''}
        </div>
        <div class="pi-meta">
          <strong>${esc(item.file?.name || (item.url ? 'Stored image' : 'Image'))}</strong>
          <span class="pi-status-text">${esc(item.statusText || item.status)}</span>
          <div class="pi-progress" ${item.status === 'uploading' || item.status === 'queued' ? '' : 'hidden'}>
            <div class="pi-progress-fill" style="width:${Number(item.progress) || 0}%"></div>
          </div>
          ${item.error ? `<p class="pi-error">${esc(item.error)}</p>` : ''}
        </div>
        <div class="pi-actions">
          <button type="button" class="btn btn-sm btn-secondary pi-up" data-action="up" ${canReorder && index > 0 ? '' : 'disabled'} title="Move up">↑</button>
          <button type="button" class="btn btn-sm btn-secondary pi-down" data-action="down" ${canReorder && index < items.length - 1 ? '' : 'disabled'} title="Move down">↓</button>
          <button type="button" class="btn btn-sm ${item.isPrimary ? 'btn-primary' : 'btn-secondary'}" data-action="primary" ${canReorder && !item.isPrimary ? '' : 'disabled'}>${item.isPrimary ? 'Primary' : 'Make primary'}</button>
          ${item.status === 'error' ? '<button type="button" class="btn btn-sm btn-secondary" data-action="retry">Retry</button>' : ''}
          <button type="button" class="btn btn-sm btn-danger" data-action="remove" ${canReorder ? '' : 'disabled'}>Remove</button>
        </div>
      </article>
    `).join('');
  }

  function updateProgress(item) {
    const row = modal?.querySelector(`.pi-item[data-key="${item.key}"]`);
    if (!row) return;
    const fill = row.querySelector('.pi-progress-fill');
    const text = row.querySelector('.pi-status-text');
    if (fill) fill.style.width = `${Number(item.progress) || 0}%`;
    if (text) text.textContent = item.statusText || item.status;
  }

  function setBusy(value) {
    busy = value;
    const uploadBtn = modal?.querySelector('#pi-upload-all');
    if (uploadBtn) {
      uploadBtn.disabled = value;
      uploadBtn.textContent = value ? 'Uploading…' : 'Upload all images';
    }
    renderList();
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const remaining = MAX_FILES - items.length;
    if (remaining <= 0) {
      toast(`A product can have at most ${MAX_FILES} images.`, 'error');
      return;
    }
    const accepted = [];
    for (const file of files.slice(0, remaining)) {
      try {
        validateImageFile(file);
        accepted.push(file);
      } catch (err) {
        toast(err.message, 'error');
      }
    }
    if (files.length > remaining) toast(`Only ${remaining} more image(s) can be added.`, 'error');

    accepted.forEach((file) => {
      items.push({
        key: key(),
        id: null,
        file,
        url: null,
        path: null,
        previewUrl: URL.createObjectURL(file),
        status: 'queued',
        statusText: 'Ready to upload',
        progress: 0,
        error: '',
        isPrimary: false,
      });
    });
    ensurePrimary();
    renderList();
  }

  async function saveRecord(item, position) {
    const rows = await request('POST', 'product_images', {
      product_id: session.productId,
      merchant_id: session.merchantId,
      image_url: item.url,
      position,
      is_primary: !!item.isPrimary,
    });
    const saved = Array.isArray(rows) ? rows[0] : null;
    if (saved?.image_id) item.id = saved.image_id;
  }

  async function syncPrimaryToProduct() {
    const primary = primaryItem();
    try {
      await request('PATCH', `products?product_id=eq.${encodeURIComponent(session.productId)}`, {
        image_url: primary?.url || null,
      });
    } catch (err) {
      toast(`Image saved, but the storefront thumbnail could not be updated: ${err.message}`, 'error');
    }
  }

  async function persistOrder() {
    if (await probeTable()) {
      const updates = items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => item.id)
        .map(({ item, index }) => request('PATCH', `product_images?image_id=eq.${encodeURIComponent(item.id)}`, {
          position: index + 1,
          is_primary: !!item.isPrimary,
        }));
      await Promise.allSettled(updates);
    }
    await syncPrimaryToProduct();
  }

  async function uploadItem(item, index) {
    if (item.url) {
      // The file reached storage but the DB insert failed: retry just the record.
      if (await probeTable()) {
        item.status = 'uploading';
        item.statusText = 'Saving image record…';
        item.error = '';
        renderList();
        await saveRecord(item, index + 1);
      }
      item.status = 'uploaded';
      item.statusText = 'Saved';
      item.progress = 100;
      return;
    }

    item.status = 'uploading';
    item.statusText = 'Uploading 0%';
    item.progress = 0;
    item.error = '';
    renderList();

    const path = `${session.merchantId}/${session.productId}/${Date.now()}-${safeFileName(item.file.name)}`;
    const result = await uploadToBucket({
      supabaseUrl: config().supabaseUrl,
      accessToken: token(),
      anonKey: config().supabaseAnonKey,
      bucket: BUCKET,
      path,
      file: item.file,
      onProgress: (percent) => {
        item.progress = percent;
        item.statusText = `Uploading ${percent}%`;
        updateProgress(item);
      },
    });

    item.path = result.path;
    item.url = result.publicUrl;
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    item.previewUrl = null;

    if (await probeTable()) {
      item.statusText = 'Saving image record…';
      renderList();
      await saveRecord(item, index + 1);
    } else {
      const note = modal?.querySelector('#pi-fallback-note');
      if (note) note.hidden = false;
    }

    item.status = 'uploaded';
    item.statusText = tableAvailable ? 'Saved' : 'Uploaded (fallback mode)';
    item.progress = 100;
    renderList();
  }

  async function uploadAll() {
    const pending = items.filter((item) => item.status !== 'uploaded');
    if (!pending.length) {
      toast('All images are already uploaded.');
      return;
    }
    setBusy(true);
    let uploaded = 0;
    for (const item of pending) {
      const index = items.indexOf(item);
      try {
        await uploadItem(item, index);
        uploaded += 1;
      } catch (err) {
        item.status = 'error';
        item.statusText = 'Upload failed';
        item.error = err.message || 'Upload failed. Use Retry to try again.';
      }
      renderList();
    }
    try {
      await persistOrder();
    } catch (err) {
      toast(`Could not save image ordering: ${err.message}`, 'error');
    }
    setBusy(false);
    if (uploaded) toast(`${uploaded} image${uploaded === 1 ? '' : 's'} uploaded.`);
    const failed = items.filter((item) => item.status === 'error').length;
    if (failed) toast(`${failed} image${failed === 1 ? '' : 's'} failed. Use Retry.`, 'error');
  }

  async function move(index, direction) {
    if (busy) return;
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    renderList();
    try {
      await persistOrder();
    } catch (err) {
      toast(`Ordering could not be saved: ${err.message}`, 'error');
    }
  }

  async function makePrimary(index) {
    if (busy) return;
    items.forEach((item, i) => { item.isPrimary = i === index; });
    renderList();
    try {
      await persistOrder();
      toast('Primary image updated.');
    } catch (err) {
      toast(`Could not update primary image: ${err.message}`, 'error');
    }
  }

  async function remove(index) {
    if (busy) return;
    const item = items[index];
    if (!item) return;
    if (!confirm('Remove this image from the product?')) return;
    if (item.id && (await probeTable())) {
      try {
        await request('DELETE', `product_images?image_id=eq.${encodeURIComponent(item.id)}`);
      } catch (err) {
        toast(`Could not delete the image record: ${err.message}`, 'error');
        return;
      }
    }
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    items.splice(index, 1);
    ensurePrimary();
    renderList();
    try {
      await persistOrder();
    } catch (err) {
      toast(`Could not save image ordering: ${err.message}`, 'error');
    }
  }

  async function loadExisting(productId) {
    if (!(await probeTable())) return [];
    try {
      const rows = await request('GET', `product_images?product_id=eq.${encodeURIComponent(productId)}&select=*&order=position.asc`);
      return (rows || []).map((row) => ({
        key: key(),
        id: row.image_id,
        file: null,
        url: row.image_url,
        path: null,
        previewUrl: null,
        status: 'uploaded',
        statusText: 'Saved',
        progress: 100,
        error: '',
        isPrimary: !!row.is_primary,
      }));
    } catch (err) {
      toast(`Existing images could not be loaded: ${err.message}`, 'error');
      return [];
    }
  }

  async function open(productId, productHint = null) {
    if (!productId) return;
    const product = productHint || getProduct?.(productId) || null;
    session = {
      productId,
      merchantId: ctx.merchantId?.() || product?.merchant_id,
      productName: product?.name || 'Product',
    };
    modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal large">
        <div class="modal-header">
          <h3>Product Images · ${esc(session.productName)}</h3>
          <button class="modal-close" aria-label="Close" type="button">&times;</button>
        </div>
        <div class="modal-body">
          <p class="form-hint">Upload up to ${MAX_FILES} images (JPEG, PNG, WebP, HEIC, or any image type, max 10MB each). Drag to reorder with the arrows. One image is marked primary.</p>
          <label class="upload-dropzone" for="pi-input">
            <span class="upload-icon">＋</span>
            <strong>Choose image files</strong>
            <small>Multiple files allowed · image/* · 10MB max</small>
            <input type="file" id="pi-input" accept="image/*" multiple hidden>
          </label>
          <p class="form-hint warn" id="pi-fallback-note" hidden>Image records table is unavailable. Uploads still work, but only the primary image is shown on the storefront (via products.image_url). Apply the migration in REQUIRED_MIGRATIONS.md to enable galleries.</p>
          <div id="pi-list" class="image-list"><p class="empty-state">Loading images…</p></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary modal-close">Close</button>
          <button type="button" class="btn btn-primary" id="pi-upload-all">Upload all images</button>
        </div>
      </div>
    `;
    document.body.append(modal);
    mountDialog(modal, { onClose: close });
    modal.querySelector('#pi-input')?.addEventListener('change', (event) => {
      addFiles(event.target.files);
      event.target.value = '';
    });
    modal.querySelector('#pi-upload-all')?.addEventListener('click', uploadAll);
    modal.querySelector('#pi-list')?.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const row = button.closest('.pi-item');
      const idx = items.findIndex((item) => item.key === row?.dataset.key);
      if (idx < 0) return;
      const action = button.dataset.action;
      if (action === 'up') move(idx, -1);
      else if (action === 'down') move(idx, 1);
      else if (action === 'primary') makePrimary(idx);
      else if (action === 'retry') {
        const item = items[idx];
        item.error = '';
        uploadItem(item, idx).then(persistOrder).then(renderList).catch((err) => {
          item.status = 'error';
          item.error = err.message;
          renderList();
        });
      } else if (action === 'remove') remove(idx);
    });

    items = await loadExisting(productId);
    if (!(await probeTable())) {
      // Fallback: show the single image stored on products.image_url.
      if (product?.image_url) {
        items.push({
          key: key(), id: null, file: null, url: product.image_url, path: null,
          previewUrl: null, status: 'uploaded', statusText: 'Stored (fallback)',
          progress: 100, error: '', isPrimary: true,
        });
      }
      const note = modal?.querySelector('#pi-fallback-note');
      if (note) note.hidden = false;
    }
    ensurePrimary();
    renderList();
  }

  return { open, close };
}
