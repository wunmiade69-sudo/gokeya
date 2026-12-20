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
    if (label.htmlFor || label.querySelector('input:not([type="hidden"]),select,textarea')) return;
    const input = label.parentElement.querySelector('input:not([type="hidden"]),select,textarea');
    if (!input) return;
  });
}
