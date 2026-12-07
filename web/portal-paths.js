// Navigation context only. Never use a URL or this value to authorize a role.
export const MERCHANT_WORKSPACE_PATH = '/merchant/workspace';
export const COURIER_PATHS = Object.freeze(['/courier', '/courier/dashboard', '/delivery', '/delivery/dashboard', '/join/courier']);

export function isMerchantWorkspacePath(path) {
  return path === MERCHANT_WORKSPACE_PATH || path.startsWith(`${MERCHANT_WORKSPACE_PATH}/`);
}

export function portalSurfaceForLocation(value) {
  const url = new URL(value.href || String(value), 'https://navigation.invalid');
  let path = url.pathname.replace(/\/$/, '') || '/';
  if (['/login', '/register', '/forgot-password', '/reset-password', '/username-setup'].includes(path)) {
    const next = url.searchParams.get('next') || '';
    if (!next.startsWith('/') || next.startsWith('//') || /[\\\r\n]/.test(next)) return '';
    const target = new URL(next, url.origin);
    if (target.origin !== url.origin) return '';
    path = target.pathname.replace(/\/$/, '') || '/';
  }
  if (COURIER_PATHS.includes(path)) return 'courier';
  if (path === '/merchant' || path.startsWith('/merchant/') || path === '/join/merchant') return 'merchant';
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin';
  return '';
}
