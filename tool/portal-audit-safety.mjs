// Shared, pure safety/diagnostic helpers for the read-only portal audit.
export const STAGING_HOST = 'ychrpqszowkdaywtfmca.supabase.co';
const READ_RPCS = new Set([
  'is_staff', 'merchant_dashboard_metrics', 'get_merchant_financial_summary', 'get_financial_rules',
  // Exact reviewed STABLE reads only; no courier prefix or mutation permission.
  'merchant_find_couriers', 'get_delivery_tracking', 'courier_get_workspace',
]);

export function redactDiagnostic(value = '') {
  return String(value).replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[token]')
    .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+\b/g, '[key]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\+?\d[\d -]{8,}\d/g, '[number]')
    .replace(/'[^']*'/g, "'[value]'").slice(0, 1200);
}

export function requestDiagnostic(rawUrl, method = 'GET') {
  const url = new URL(rawUrl);
  const query = {};
  for (const [name, value] of url.searchParams) {
    // Preserve column selections and ordering, never user filters or secrets.
    query[name] = ['select', 'order', 'limit', 'offset', 'grant_type'].includes(name)
      ? redactDiagnostic(value) : '[filter]';
  }
  return { host: url.hostname, path: redactDiagnostic(url.pathname), method, query };
}

export function permitsAuditRequest(rawUrl, method = 'GET') {
  let url;
  try { url = new URL(rawUrl); } catch { return false; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;
  if (url.hostname !== STAGING_HOST || url.protocol !== 'https:' || url.port) return false;
  if (method !== 'POST') return false;
  if (url.pathname === '/auth/v1/token') return ['password', 'refresh_token'].includes(url.searchParams.get('grant_type'));
  if (url.pathname === '/auth/v1/logout') return true;
  if (/^\/auth\/v1\/factors\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(challenge|verify)$/.test(url.pathname)) return true;
  return url.pathname.startsWith('/rest/v1/rpc/') && READ_RPCS.has(url.pathname.slice('/rest/v1/rpc/'.length));
}

// Required groups, not a fallback to whichever control happens to exist. Finance
// and staff support/audit/roles are read-only: their navigation is the control.
export function primaryControlGroups(portal, page, width) {
  const group = (name, selector, minimum = 1) => ({ name, selector, minimum });
  if (portal === 'merchant') {
    const pages = {
      '/dashboard': [group('overview links', '.dashboard-sections .section-header a.btn', 2)],
      '/store': [group('store save', '#store-form button[type="submit"]')],
      '/products': [group('add product', '#add-product-btn')],
      '/orders': [group('order search', '#order-search')],
      '/finance': [],
      '/coupons': [group('create coupon', '#add-coupon-btn')],
      '/referrals': [group('create campaign', '#add-campaign-btn')],
      '/analytics': [group('date ranges', '.date-filter > .btn', 2)],
      '/settings': [group('delivery preferences save', '#settings-delivery-form button[type="submit"]')],
    };
    if (!Object.hasOwn(pages, page)) throw new Error('Unknown merchant control contract');
    return [width < 769 ? group('mobile navigation', '#menu-toggle') : group('desktop navigation', '#desktop-nav a[data-path]', 9), ...pages[page]];
  }
  if (portal !== 'admin') throw new Error('Unknown portal control contract');
  const pages = {
    overview: [group('date range', '#adm-range')],
    sales: [group('date range', '#adm-range')],
    customers: [group('customer search', '#adm-cust-q')],
    merchants: [group('merchant search', '#adm-mer-q')],
    refunds: [group('payment controls', '.adm-main .adm-btn')],
    support: [], audit: [], roles: [],
    location: [group('location refresh', '.aloc-app [data-action="refresh"]'), group('location tabs', '.aloc-tabs [role="tab"]', 2)],
    risk: [group('risk refresh', '.ark-app [data-action="refresh"]')],
    delivery: [group('delivery refresh', '.adel-app [data-action="refresh"]')],
    promotions: [group('promotion navigation', '.prom-nav-item', 4), group('promotion refresh', '.prom-topbar [data-action="refresh"]')],
    referrals: [group('referral navigation', '.ref-nav-item', 4), group('referral refresh', '.ref-topbar [data-action="refresh"]')],
  };
  if (!Object.hasOwn(pages, page)) throw new Error('Unknown admin control contract');
  return [width < 901 ? group('mobile navigation', '[data-adm-toggle-nav]') : group('desktop navigation', '.adm-nav [data-adm-nav]', 14), ...pages[page]];
}

export const PORTAL_LOADING = '.adm-skel,.aloc-skeleton,.ark-skeleton,.adel-skeleton,.prom-skeleton,.ref-skeleton,.pr-loading,.pr-skel,.prv-loading,.prv-skel,.loading-skeleton';
export const PORTAL_ERRORS = '.aloc-error,.adel-error,.ark-error,.ref-error,.prom-error,[class$="-bootstrap-error"],.pr-banner--error,.prv-banner--error';

export function staffRouteReadiness(route) {
  const content = {
    '/admin': '.adm-main .adm-grid',
    '/admin/dashboard': '.adm-main .adm-grid',
    '/admin/products/review': '.pr-app--admin .pr-filters',
    '/admin/reviews': '.prv-app #prv-list',
  }[route];
  if (!content) throw new Error('Unknown staff route readiness contract');
  return { path: route, root: '#app', content, loading: PORTAL_LOADING, errors: PORTAL_ERRORS, portalMode: true, minimumLength: 10 };
}

// Serializable browser probe, also exercised with DOM doubles in the helper
// tests. Diagnostics contain booleans/counts only, never content or form values.
export function inspectPortalReadiness(spec, doc = document, pathname = location.pathname) {
  const root = doc.querySelector(spec.root);
  const content = !spec.content || spec.content === ':scope' ? root : root?.querySelector(spec.content);
  const contentLength = (content?.innerText || '').trim().length;
  const active = !spec.active || !!doc.querySelector(spec.active);
  const loadingCount = doc.querySelectorAll(spec.loading).length;
  const errorCount = doc.querySelectorAll(spec.errors).length;
  const sectionError = !!root && /Could not load this section/.test(root.innerText || '');
  const portalMode = !!doc.body?.classList.contains('portal-mode');
  const pathMatches = !spec.path || pathname === spec.path;
  const ready = !!root && !!content && active && loadingCount === 0 && errorCount === 0 && !sectionError
    && contentLength >= (spec.minimumLength ?? 20) && pathMatches && (!spec.portalMode || portalMode);
  const activeSections = [...doc.querySelectorAll('.adm-nav [data-adm-nav].adm-active,.ref-nav-item.is-active,.prom-nav-item.is-active')]
    .map(node=>node.getAttribute('data-adm-nav') || node.getAttribute('data-id'));
  return { path: pathname, expectedPath: spec.path || null, root: !!root, content: !!content, contentLength,
    activeSections, readyState:doc.readyState, mainInert:!!doc.querySelector('.adm-main')?.inert,
    active, loadingCount, errorCount, sectionError, portalMode, pathMatches, ready, spec };
}
