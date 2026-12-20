/* Presentation-only helpers for existing admin tables and detail dialogs. */
let dialogNumber = 0;

export function containAdminTables(root) {
  root.querySelectorAll('table.adm-table').forEach(table => {
    if (table.parentElement.classList.contains('adm-table-scroll')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'adm-table-scroll';
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', table.closest('.adm-panel,[role="tabpanel"]')?.querySelector('h2,h4')?.textContent || 'Scrollable records');
    table.before(wrapper);
    wrapper.append(table);
  });
}

export function mountAdminDialog(overlay) {
  const dialog = overlay.querySelector('.adm-modal-inner');
  const opener = document.activeElement;
  const labelId = `admin-detail-${++dialogNumber}`;
<<<<<<< HEAD
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.tabIndex = -1;
  const background = [...document.body.children].filter(el => el !== overlay && !el.inert
    && !el.matches('script,style,link,[aria-live],[role="status"],[role="alert"]'));
  background.forEach(el => { el.inert = true; });
  document.body.classList.add('adm-dialog-open');
  const controls = () => [...dialog.querySelectorAll('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[hidden]'));
  function refresh() {
    if (!overlay.isConnected) return;
    const heading = dialog.querySelector('h3');
    if (heading) { heading.id = labelId; dialog.setAttribute('aria-labelledby', labelId); }
    containAdminTables(dialog);
    (dialog.querySelector('[data-adm-dialog-close]') || controls()[0] || dialog).focus({ preventScroll: true });
  }
  function onKey(event) {
    if ([...document.querySelectorAll('.adm-modal')].at(-1) !== overlay) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); overlay.remove();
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
  overlay.addEventListener('click', event => {
    if (event.target === overlay || event.target.closest('[data-adm-dialog-close]')) overlay.remove();
  });
  document.addEventListener('keydown', onKey, true);
  refresh();
  const observer = new MutationObserver(() => {
    if (overlay.isConnected) return;
    observer.disconnect();
    document.removeEventListener('keydown', onKey, true);
    background.forEach(el => { el.inert = false; });
    if (!document.querySelector('.adm-modal')) document.body.classList.remove('adm-dialog-open');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  observer.observe(document.body, { childList: true });
  return { refresh };
}
=======
  const dialog = overlay.querySelector('.adm-modal-inner');
  ...
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
