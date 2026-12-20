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
  const dialog = overlay.querySelector('.adm-modal-inner');
  ...