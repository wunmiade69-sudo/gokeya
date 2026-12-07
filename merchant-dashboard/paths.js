// Path adapter for the same existing app at its standalone origin OR the
// local /merchant/workspace mount. This does not read/copy authentication.
export const WORKSPACE_MOUNT = '/merchant/workspace';
export const MERCHANT_ROUTES = Object.freeze(['/', '/login', '/dashboard', '/store', '/products', '/orders', '/finance', '/coupons', '/referrals', '/analytics', '/settings']);

export function merchantMountPath(pathname) {
  return pathname === WORKSPACE_MOUNT || pathname.startsWith(`${WORKSPACE_MOUNT}/`) ? WORKSPACE_MOUNT : '';
}

export function merchantRoutePath(pathname, mount = '') {
  if (mount && (pathname === mount || pathname.startsWith(`${mount}/`))) return pathname.slice(mount.length) || '/';
  return pathname || '/';
}

export function merchantHref(path, mount = '') {
  const route = merchantRoutePath(path, mount);
  if (!MERCHANT_ROUTES.includes(route.split(/[?#]/)[0])) return path;
  return `${mount}${route}`;
}

export function normalizeMerchantLinks(root, mount = '') {
  for (const link of root.querySelectorAll('a[href^="/"]')) {
    if (link.hasAttribute('data-customer-link') || link.target === '_blank') continue;
    const raw = link.getAttribute('href');
    const route = merchantRoutePath(raw, mount);
    if (!MERCHANT_ROUTES.includes(route.split(/[?#]/)[0])) continue;
    link.setAttribute('href', merchantHref(route, mount));
    link.dataset.path = route;
  }
}
