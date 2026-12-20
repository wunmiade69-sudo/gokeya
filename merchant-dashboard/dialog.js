/* Small shared lifecycle for the portal's existing dialogs. Saving remains in
 * each feature; this only owns dismissal, keyboard focus and background access. */
let dialogNumber = 0;

export function mountDialog(overlay, { onClose = () => overlay.remove() } = {}) {
  const dialog = overlay.querySelector('.modal');
  if (!dialog) return;
  const opener = document.activeElement;
  const heading = dialog.querySelector('h3');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.tabIndex = -1;
  if (heading) {
    if (!heading.id) heading.id = `merchant-dialog-${++dialogNumber}`;
    dialog.setAttribute('aria-labelledby', heading.id);
  }
  dialog.querySelectorAll('.form-group > label').forEach((label, index) => {
<<<<<<< HEAD
    if (label.htmlFor || label.querySelector('input,select,textarea')) return;
    const input = label.parentElement.querySelector('input:not([type="hidden"]),select,textarea');
    if (!input) return;
    if (!input.id) input.id = `${heading?.id || `merchant-dialog-${++dialogNumber}`}-field-${index}`;
    label.htmlFor = input.id;
  });
  const background = [...document.body.children].filter(el => el !== overlay && !el.inert
    && !el.matches('script,style,link,[aria-live],[role="status"],[role="alert"]'));
  background.forEach(el => { el.inert = true; });
  document.body.classList.add('dialog-open');

  const controls = () => [...dialog.querySelectorAll('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.disabled && el.getClientRects().length && !el.closest('[hidden]'));
  function onKey(event) {
    if ([...document.querySelectorAll('.modal-overlay')].at(-1) !== overlay) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === 'Tab') {
      const list = controls();
      const first = list[0] || dialog;
      const last = list.at(-1) || dialog;
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    }
  }
  overlay.querySelectorAll('.modal-close').forEach(button => button.addEventListener('click', onClose));
  overlay.addEventListener('click', event => { if (event.target === overlay) onClose(); });
  document.addEventListener('keydown', onKey, true);
  (controls()[0] || dialog).focus({ preventScroll: true });

  // Existing save handlers remove their own overlay. Observe that same path so
  // successful saves clean up focus just as Cancel, Escape and the backdrop do.
  const observer = new MutationObserver(() => {
    if (overlay.isConnected) return;
    observer.disconnect();
    document.removeEventListener('keydown', onKey, true);
    background.forEach(el => { el.inert = false; });
    if (!document.querySelector('.modal-overlay')) document.body.classList.remove('dialog-open');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  observer.observe(document.body, { childList: true });
=======
    if (label.htmlFor || label.querySelector('input:not([type="hidden"]),select,textarea')) return;
    const input = label.parentElement.querySelector('input:not([type="hidden"]),select,textarea');
    if (!input) return;
  });
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}
