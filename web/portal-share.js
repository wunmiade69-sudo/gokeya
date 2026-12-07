import { createJoinQr, publicJoinUrl } from './join-qr.js';

const TITLES = { customer: 'Join GOKEYA to shop', merchant: 'Join GOKEYA as a merchant', courier: 'Join GOKEYA to deliver' };

export function joinShareMarkup(kind) {
  if (!Object.hasOwn(TITLES, kind)) throw new Error('Unknown joining page.');
  return `<section class="join-share" data-join-share="${kind}" aria-label="Share ${kind} joining page"><div class="join-share-qr" data-join-qr><p>Preparing QR code…</p></div><div class="join-share-content"><h2>${TITLES[kind]}</h2><p>Scan with your phone camera, or open the same public link below.</p><label>Public joining link<input class="join-share-url" data-join-url type="url" readonly spellcheck="false" autocomplete="off"></label><div class="join-share-actions"><button type="button" data-join-action="share">Share link</button><button type="button" data-join-action="copy">Copy link</button><button type="button" data-join-action="download" disabled>Save QR</button><a data-join-open>Open joining page</a></div><p class="join-share-status" data-join-status role="status" aria-live="polite"></p></div></section>`;
}

// Exported for small, network-free fallback tests. Manual selection remains
// available when platform share/clipboard permissions are unavailable.
export async function shareJoinLink({ kind, origin, navigator: platform, input, action = 'share' }) {
  const url = publicJoinUrl(kind, origin);
  if (action === 'share' && typeof platform?.share === 'function') {
    try { await platform.share({ title: TITLES[kind], url }); return 'The joining link was shared.'; }
    catch (error) { if (error?.name === 'AbortError') return 'Sharing cancelled. You can still copy the link.'; }
  }
  if (typeof platform?.clipboard?.writeText === 'function') {
    try { await platform.clipboard.writeText(url); return 'Joining link copied.'; } catch { /* Offer manual copying. */ }
  }
  input?.focus(); input?.select();
  return 'The link is selected. Use your device’s Copy command, then paste it into a message.';
}

export function mountJoinShares(container, { origin = window.location.origin, platform = navigator } = {}) {
  let destroyed = false;
  const removers = [];
  const ready = Promise.all([...container.querySelectorAll('[data-join-share]')].map(async (section) => {
    const kind = section.dataset.joinShare;
    const input = section.querySelector('[data-join-url]');
    const status = section.querySelector('[data-join-status]');
    let qr = null;
    const click = async (event) => {
      const button = event.target.closest('[data-join-action]');
      if (!button || !section.contains(button)) return;
      event.preventDefault();
      if (button.dataset.joinAction === 'download') {
        if (!qr) return;
        const blobUrl = URL.createObjectURL(new Blob([qr.svg], { type: 'image/svg+xml' }));
        const link = document.createElement('a');
        link.href = blobUrl; link.download = `gokeya-${kind}-joining-qr.svg`;
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        status.textContent = 'QR file prepared. If your browser blocks saving, copy the joining link instead.';
        return;
      }
      button.disabled = true;
      const message = await shareJoinLink({ kind, origin, navigator: platform, input, action: button.dataset.joinAction });
      if (!destroyed) { status.textContent = message; button.disabled = false; }
    };
    try {
      input.value = publicJoinUrl(kind, origin);
      const open = section.querySelector('[data-join-open]');
      open.href = input.value;
      section.addEventListener('click', click);
      removers.push(() => section.removeEventListener('click', click));
      qr = await createJoinQr(kind, origin);
      if (destroyed) return;
      section.querySelector('[data-join-qr]').innerHTML = qr.svg;
      section.querySelector('[data-join-action="download"]').disabled = false;
    } catch (error) {
      if (destroyed) return;
      section.querySelector('[data-join-qr]').innerHTML = '<p>QR code unavailable. Use the joining link instead.</p>';
      status.textContent = error.message || 'Could not prepare the joining link. Reload this page and try again.';
      if (!input.value) section.querySelectorAll('button').forEach((button) => { button.disabled = true; });
    }
  }));
  return { ready, destroy() { destroyed = true; removers.forEach((remove) => remove()); } };
}
