// Runs before the body is painted, preventing shopper chrome on direct portal
// entry while config/modules load. Presentation only; backend guards still apply.
(() => {
  try {
    const url = new URL(location.href);
    let path = url.pathname.replace(/\/$/, '') || '/';
    if (['/login', '/register', '/forgot-password', '/reset-password', '/username-setup'].includes(path)) {
      const next = url.searchParams.get('next') || '';
      if (!next.startsWith('/') || next.startsWith('//') || /[\\\r\n]/.test(next)) return;
      const target = new URL(next, url.origin);
      if (target.origin !== url.origin) return;
      path = target.pathname.replace(/\/$/, '') || '/';
    }
    const surface = ['/courier', '/courier/dashboard', '/delivery', '/delivery/dashboard', '/join/courier'].includes(path) ? 'courier'
      : path === '/merchant' || path.startsWith('/merchant/') || path === '/join/merchant' ? 'merchant'
        : path === '/admin' || path.startsWith('/admin/') ? 'admin' : '';
    if (surface) {
      document.documentElement.dataset.portalSurface = surface;
      document.documentElement.dataset.portalLoading = 'true';
    }
  } catch { /* Leave ordinary customer navigation alone for malformed URLs. */ }
})();
