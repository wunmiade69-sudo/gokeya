/*
 * GOKEYA — Admin Control Centre
 * Real Supabase REST data only. Staff authorization enforced by backend RLS/RPCs.
 */
import { renderAdminLocation } from './admin-location.js';
import { renderAdminRisk } from './admin-risk.js';
import { renderAdminDelivery } from './admin-delivery.js';
import { renderPromotions } from './promotions.js';
import { renderReferrals } from './referrals.js';
import { renderAdminPayments } from './admin-payments.js';
import { containAdminTables, mountAdminDialog } from './admin-dashboard-ui.js';

const ICONS = {
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  sales: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>',
  customers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 4a4 4 0 0 1 0 8M18 15c2 1 3 3 3 6"/></svg>',
  merchants: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9 12 3l9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21V12h6v9"/></svg>',
  kyc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  refunds: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  support: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2" y="14" width="4" height="6" rx="1"/><rect x="18" y="14" width="4" height="6" rx="1"/><path d="M20 20a2 2 0 0 1-2 2h-3"/></svg>',
  audit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg>',
  location: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
  risk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
  delivery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 17h4V5H2v12h3"/><path d="M14 8h4l4 4v5h-2"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="17.5" r="2.5"/></svg>',
  promo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12 12 20l-9-9V3h8Z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  referral: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg>',
  roles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="M9 12l2 2 4-4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
};

const NAV = [
  ['overview', 'Overview', ICONS.overview],
  ['sales', 'Sales analytics', ICONS.sales],
  ['customers', 'Customers', ICONS.customers],
  ['merchants', 'Merchants & KYC', ICONS.merchants],
  ['product-review', 'Product approvals', ICONS.merchants],
  ['refunds', 'Payments & providers', ICONS.refunds],
  ['support', 'Support cases', ICONS.support],
  ['audit', 'Audit log', ICONS.audit],
  ['location', 'Locations', ICONS.location],
  ['risk', 'Risk & security', ICONS.risk],
  ['delivery', 'Delivery', ICONS.delivery],
  ['promotions', 'Promotions', ICONS.promo],
  ['referrals', 'Referrals', ICONS.referral],
  ['join-links', 'Share joining links', ICONS.referral],
  ['roles', 'Roles & access', ICONS.roles],
];

export async function renderAdminDashboard(container, ctx = {}) {
  const c = {
    supabaseUrl: ctx.supabaseUrl || '', anonKey: ctx.anonKey || '',
    navigate: ctx.navigate || (() => {}), toast: ctx.toast || (() => {}),
    money: ctx.money || ((k) => `₦${(Number(k||0)/100).toLocaleString('en-NG',{minimumFractionDigits:2})}`),
    esc: ctx.escapeHtml || ((v='') => String(v).replace(/[&<>"']/g, (x)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))),
    getUser: ctx.getUser || (() => null),
    getSession: ctx.getSession || (() => { try { return JSON.parse(localStorage.getItem('paxi-auth-session')||'null'); } catch { return null; } }),
  };
  let current = 'overview';
  let range = '30d';
  let subController = null;
  let destroyed = false;

  function token() { return c.getSession()?.access_token || c.anonKey; }
  async function api(path, options = {}) {
    const res = await fetch(`${c.supabaseUrl}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: c.anonKey, Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json', Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data?.message || data?.hint || `Request failed (${res.status})`);
    return data;
  }
  async function rpc(name, params = {}) {
    const res = await fetch(`${c.supabaseUrl}/rest/v1/rpc/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { apikey: c.anonKey, Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message || data?.hint || `RPC failed (${res.status})`);
    return data;
  }
  function rangeStart() {
    const now = new Date();
    if (range === 'today') return new Date(now.setHours(0,0,0,0)).toISOString();
    if (range === '7d') return new Date(Date.now()-7*864e5).toISOString();
    if (range === '30d') return new Date(Date.now()-30*864e5).toISOString();
    if (range === '90d') return new Date(Date.now()-90*864e5).toISOString();
    if (range === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    if (range === 'prevmonth') return new Date(now.getFullYear(), now.getMonth()-1, 1).toISOString();
    return '2000-01-01T00:00:00Z';
  }
  function rangeEnd() {
    if (range === 'prevmonth') { const n=new Date(); return new Date(n.getFullYear(),n.getMonth(),1).toISOString(); }
    return new Date().toISOString();
  }
  const skeleton = () => '<div class="adm-skel" style="width:60%"></div><div class="adm-skel" style="width:40%"></div><div class="adm-skel" style="width:75%"></div>';
  const empty = (t='No records yet') => `<div class="adm-empty"><strong>${t}</strong>Data will appear here when records exist.</div>`;
  const badge = (s='') => `<span class="adm-badge ${/fail|reject|suspend|cancel|refund|high|critical/i.test(s)?'bad':/paid|deliver|approved|complete|success/i.test(s)?'ok':/pending|review|processing/i.test(s)?'warn':''}">${c.esc(String(s).replaceAll('_',' '))}</span>`;

  /* Mobile/tablet navigation drawer. Modules stay in the same .adm-nav
   * list; only the container becomes an off-canvas panel at <=900px. */
  let navOpen = false;
  const appRoot = () => container.querySelector('.adm-wrap');
  const navMq = (typeof window !== 'undefined' && window.matchMedia)
    ? window.matchMedia('(max-width: 900px)')
    : { matches: false, addEventListener() {}, removeEventListener() {} };
  const navIsOpen = () => navOpen && Boolean(appRoot());

  function openNav() {
    const wrap = appRoot();
    if (!wrap) return;
    navOpen = true;
    wrap.classList.add('adm-nav-open');
    container.querySelector('.adm-side')?.removeAttribute('inert');
    container.querySelector('.adm-side')?.removeAttribute('aria-hidden');
    container.querySelectorAll('.adm-main,.adm-mobile-bar').forEach(el => { el.inert = true; });
    document.body.classList.add('adm-nav-is-open');
    const backdrop = container.querySelector('.adm-nav-backdrop');
    if (backdrop) backdrop.hidden = false;
    const toggle = container.querySelector('[data-adm-toggle-nav]');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
    // Focus must wait for the drawer to become visible: while the panel is
    // still `visibility: hidden` the close button cannot take focus.
    requestAnimationFrame(() => {
      const close = container.querySelector('.adm-nav-close');
      if (!close) return;
      close.focus({ preventScroll: true });
      if (document.activeElement !== close) {
        // The visibility transition starts on the next frame; retry once it has.
        setTimeout(() => close.focus({ preventScroll: true }), 80);
      }
    });
  }

  function closeNav({ returnFocus = true } = {}) {
    navOpen = false;
    const wrap = appRoot();
    if (wrap) wrap.classList.remove('adm-nav-open');
    const sidebar = container.querySelector('.adm-side');
    if (sidebar) {
      sidebar.inert = navMq.matches;
      if (navMq.matches) sidebar.setAttribute('aria-hidden', 'true');
      else sidebar.removeAttribute('aria-hidden');
    }
    container.querySelectorAll('.adm-main,.adm-mobile-bar').forEach(el => { el.inert = false; });
    document.body.classList.remove('adm-nav-is-open');
    const backdrop = container.querySelector('.adm-nav-backdrop');
    if (backdrop) backdrop.hidden = true;
    const toggle = container.querySelector('[data-adm-toggle-nav]');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    if (returnFocus && navMq.matches) toggle?.focus({ preventScroll: true });
  }

  function onNavKeydown(event) {
    if (!navIsOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeNav();
      return;
    }
    if (event.key !== 'Tab') return;
    const sidebar = container.querySelector('.adm-side');
    if (!sidebar) return;
    const focusable = [...sidebar.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.disabled && el.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  function onNavBreakpoint(event) {
    closeNav({ returnFocus: false });
  }
  document.addEventListener('keydown', onNavKeydown);
  navMq.addEventListener?.('change', onNavBreakpoint);

  /**
   * Repaints the admin shell.
   *
   * `owner` is the section the content belongs to. A section that was still
   * loading when the reader moved on must not overwrite the page they are
   * looking at now, so a stale owner is ignored.
   */
  function shell(inner, owner) {
    if (owner && owner !== current) return;
    container.innerHTML = `<div class="adm-wrap">
      <aside class="adm-side" id="adm-sidebar" aria-label="Admin control centre navigation"${navMq.matches ? ' inert aria-hidden="true"' : ''}>
        <div class="adm-side-head">
          <div class="adm-brand"><a href="/" class="adm-brand-link" title="Back to the GOKEYA marketplace"><img src="/assets/brand/gokeya-horizontal.svg" alt="GOKEYA — back to the marketplace"></a>
            <a href="/" class="adm-back-link">Back to the marketplace</a></div>
          <button type="button" class="adm-nav-close" data-adm-close-nav aria-label="Close navigation menu">${ICONS.close}</button>
        </div>
        <nav aria-label="Dashboard sections"><ul class="adm-nav">${NAV.map(([id,label,icon]) => `<li><button type="button" data-adm-nav="${id}" class="${current===id?'adm-active':''}"${current===id?' aria-current="page"':''}>${icon}<span>${label}</span></button></li>`).join('')}</ul></nav>
      </aside>
      <div class="adm-nav-backdrop" data-adm-close-nav hidden></div>
      <div class="adm-mobile-bar">
        <button type="button" class="adm-nav-toggle" data-adm-toggle-nav aria-label="Open navigation menu" aria-expanded="false" aria-controls="adm-sidebar">${ICONS.menu}</button>
        <span class="adm-mobile-title">GOKEYA admin</span>
      </div>
      <div class="adm-main">${inner}</div></div>`;
    navOpen = false;
    document.body.classList.remove('adm-nav-is-open');
    containAdminTables(container);
    container.querySelector('[data-adm-toggle-nav]')?.addEventListener('click', () => navIsOpen() ? closeNav() : openNav());
    container.querySelectorAll('[data-adm-close-nav]').forEach(b => b.addEventListener('click', () => closeNav()));
    container.querySelectorAll('[data-adm-nav]').forEach(b => b.addEventListener('click', async () => {
      await select(b.dataset.admNav);
      closeNav();
    }));
  }
  function filterBar() {
    return `<div class="adm-filters"><select id="adm-range">
      ${[['today','Today'],['7d','Last 7 days'],['30d','Last 30 days'],['90d','Last 90 days'],['month','This month'],['prevmonth','Previous month'],['all','All time']].map(([v,l])=>`<option value="${v}" ${range===v?'selected':''}>${l}</option>`).join('')}
    </select></div>`;
  }
  function head(title, sub) { return `<div class="adm-head"><div><h1>${c.esc(title)}</h1><p>${c.esc(sub)}</p></div></div>`; }

  async function select(id) {
    if (id === 'join-links') {
      c.navigate('/admin/join-links');
      return;
    }
    if (id === 'product-review') {
      if (typeof c.navigate === 'function') { c.navigate('/admin/products/review'); return; }
    }
    if (subController?.destroy) { try { subController.destroy(); } catch(_){} }
    subController = null; current = id;
    shell(`${head(NAV.find(n=>n[0]===id)?.[1]||'Admin', 'GOKEYA operations control centre')}<div class="adm-panel">${skeleton()}</div>`, id);
    try {
      if (['location','risk','delivery','promotions','referrals','refunds'].includes(id)) {
        const mods = { location: renderAdminLocation, risk: renderAdminRisk, delivery: renderAdminDelivery, promotions: renderPromotions, referrals: renderReferrals, refunds: renderAdminPayments };
        const target = container.querySelector('.adm-main');
        subController = await mods[id](target, c);
        return;
      }
      await renderSection(id, id);
    } catch (e) {
      shell(`${head('Admin', 'GOKEYA operations control centre')}<div class="adm-panel"><div class="adm-empty"><strong>Could not load this section</strong>${c.esc(e.message)}</div></div>`, id);
    }
  }

  async function loadRangeData() {
    const [users, merchants, orders, payints, refunds, kyc] = await Promise.all([
      api('user_profiles?select=user_id,full_name,username,email,account_status,email_verified_at,created_at'),
      api('merchants?select=merchant_id,business_name,display_name,category,verification_status,state,lga,created_at,owner_user_id'),
      api(`orders?select=order_id,public_reference,merchant_id,customer_user_id,total_kobo,status,created_at,state,lga&created_at=gte.${rangeStart()}&created_at=lt.${rangeEnd()}`),
      api('payment_intents?select=payment_intent_id,order_id,status,amount_kobo,provider_transaction_id'),
      api('refunds?select=refund_id,order_id,amount_kobo,status,reason,requested_at'),
      api('kyc_cases?select=kyc_case_id,merchant_id,submitted_at,reviewed_at,decision_reason'),
    ]);
    return { users, merchants, orders, payints, refunds, kyc };
  }

  async function renderSection(id, owner) {
    // Every renderer paints through this function, so a renderer that
    // finishes late cannot replace the section the reader has moved to.
    const paint = (inner) => shell(inner, owner);
    if (id === 'overview') return renderOverview(paint);
    if (id === 'sales') return renderSales(paint);
    if (id === 'customers') return renderCustomers(paint);
    if (id === 'merchants') return renderMerchants(paint);
    if (id === 'support') return renderSupport(paint);
    if (id === 'audit') return renderAudit(paint);
    if (id === 'roles') return renderRoles(paint);
  }

  function paidOrders(orders, payints, refunds) {
    const paidIds = new Set(payints.filter(p=>p.status==='successful').map(p=>p.order_id));
    const settledRefund = refunds.filter(r=>r.status==='successful').reduce((s,r)=>s+Number(r.amount_kobo||0),0);
    const gross = orders.filter(o=>paidIds.has(o.order_id)).reduce((s,o)=>s+Number(o.total_kobo||0),0);
    return { paidIds, gross, net: Math.max(0, gross-settledRefund), settledRefund };
  }

  async function renderOverview(paint) {
    const d = await loadRangeData();
    const { paidIds, gross, net, settledRefund } = paidOrders(d.orders, d.payints, d.refunds);
    const paid = d.orders.filter(o=>paidIds.has(o.order_id)).length;
    const refundRate = gross ? ((settledRefund/gross)*100).toFixed(1) : '0.0';
    const aov = paid ? Math.round(gross/paid) : 0;
    const cards = [
      ['Users', d.users.length, 'Registered'], ['Active users', d.users.filter(u=>u.account_status==='active').length, 'Active'],
      ['Verified users', d.users.filter(u=>u.email_verified_at).length, 'Email verified'],
      ['New registrations', d.users.filter(u=>new Date(u.created_at)>=new Date(rangeStart())).length, 'Selected range'],
      ['Merchants', d.merchants.length, 'Registered'], ['Approved merchants', d.merchants.filter(m=>m.verification_status==='approved').length, 'Live'],
      ['Pending KYC', d.merchants.filter(m=>['submitted','under_review','needs_more_information'].includes(m.verification_status)).length, 'Needs review'],
      ['Suspended merchants', d.merchants.filter(m=>m.verification_status==='suspended').length, 'Suspended'],
      ['Orders', d.orders.length, 'Selected range'], ['Paid orders', paid, 'Verified payments'],
      ['Gross sales', c.money(gross), 'Paid orders only'], ['Net sales', c.money(net), `After ${c.money(settledRefund)} refunds`],
      ['GOKEYA fees', c.money(Math.round(gross*0.02)), 'Estimated at 2% configurable'], ['Refund rate', `${refundRate}%`, 'Settled refunds'],
      ['Average order value', c.money(aov), 'Paid orders'],
    ];
    // Real outstanding tasks
    const tasks = [
      ['KYC applications awaiting review', d.merchants.filter(m=>['submitted','under_review'].includes(m.verification_status)).length, 'merchants'],
      ['Open support cases', null, 'support'],
      ['Open risk events', null, 'risk'],
      ['Unsettled refund requests', d.refunds.filter(r=>['requested','processing'].includes(r.status)).length, 'refunds'],
    ];
    try {
      const [tickets, risks] = await Promise.all([api('support_tickets?select=ticket_id,status'), api('risk_events?select=event_id,status')]);
      tasks[1][1] = tickets.filter(t=>['open','pending'].includes(t.status)).length;
      tasks[2][1] = risks.filter(r=>r.status==='open').length;
    } catch(_) {}
    paint(`${filterBar()}<div class="adm-grid">${cards.map(([l,v,s])=>`<article class="adm-card"><div class="adm-label">${c.esc(l)}</div><div class="adm-value">${c.esc(String(v))}</div><div class="adm-sub">${c.esc(s)}</div></article>`).join('')}</div>
      <div class="adm-panel"><h2>Outstanding operational tasks</h2><table class="adm-table"><thead><tr><th>Task</th><th>Count</th><th>Page</th></tr></thead><tbody>
      ${tasks.map(([l,n,target])=>`<tr><td>${c.esc(l)}</td><td><strong>${n===null?'—':n}</strong></td><td><button class="adm-btn ghost" data-adm-nav="${target}">Open</button></td></tr>`).join('')}
      </tbody></table></div>`);
    container.querySelector('#adm-range')?.addEventListener('change',e=>{range=e.target.value;renderOverview(paint);});
  }

  async function renderSales(paint) {
    const d = await loadRangeData();
    const { paidIds, gross, net, settledRefund } = paidOrders(d.orders, d.payints, d.refunds);
    const byDay = {};
    d.orders.filter(o=>paidIds.has(o.order_id)).forEach(o=>{ const k=(o.created_at||'').slice(0,10); byDay[k]=(byDay[k]||0)+Number(o.total_kobo||0); });
    const days = Object.keys(byDay).sort().slice(-21);
    const max = Math.max(1, ...days.map(k=>byDay[k]));
    const failed = d.payints.filter(p=>p.status==='failed').length;
    const byMerchant = {};
    d.orders.filter(o=>paidIds.has(o.order_id)).forEach(o=>{ byMerchant[o.merchant_id]=(byMerchant[o.merchant_id]||0)+Number(o.total_kobo||0); });
    const topMerchants = Object.entries(byMerchant).sort((a,b)=>b[1]-a[1]).slice(0,8);
    paint(`${filterBar()}<div class="adm-grid">
      <article class="adm-card"><div class="adm-label">Gross sales</div><div class="adm-value">${c.money(gross)}</div></article>
      <article class="adm-card"><div class="adm-label">Net sales</div><div class="adm-value">${c.money(net)}</div></article>
      <article class="adm-card"><div class="adm-label">Refunds</div><div class="adm-value">${c.money(settledRefund)}</div></article>
      <article class="adm-card"><div class="adm-label">Failed payments</div><div class="adm-value">${failed}</div></article>
      </div>
      <div class="adm-panel"><h2>Daily collected revenue (paid orders only)</h2>
      ${days.length?`<div class="adm-chart">${days.map(k=>`<div class="adm-bar" style="height:${(byDay[k]/max)*100}%" title="${k}: ${c.money(byDay[k])}"><span>${k.slice(5)}</span></div>`).join('')}</div>`:empty('No paid orders in this range')}
      </div>
      <div class="adm-panel"><h2>Sales by merchant</h2>${topMerchants.length?`<table class="adm-table"><thead><tr><th>Merchant ID</th><th>Collected</th></tr></thead><tbody>${topMerchants.map(([id,v])=>`<tr><td class="adm-mask">${c.esc(id.slice(0,8))}…</td><td>${c.money(v)}</td></tr>`).join('')}</tbody></table>`:empty('No merchant sales')}</div>`);
    container.querySelector('#adm-range')?.addEventListener('change',e=>{range=e.target.value;renderSales(paint);});
  }

  async function renderCustomers(paint) {
    const data = await api('user_profiles?select=*&order=created_at.desc&limit=200');
    let q = '';
    function draw() {
      const rows = data.filter(u=>!q||[u.username,u.full_name,u.email,u.phone_number,u.user_id].some(v=>String(v||'').toLowerCase().includes(q)));
      paint(`<div class="adm-panel"><h2>Customer directory</h2>
        <input class="adm-search" id="adm-cust-q" placeholder="Search username, name, email, phone or user ID" value="${c.esc(q)}">
        ${rows.length?`<table class="adm-table"><thead><tr><th>User</th><th>Username</th><th>Email</th><th>Phone</th><th>Status</th><th>Joined</th><th>Action</th></tr></thead><tbody>
        ${rows.slice(0,100).map(u=>`<tr><td>${c.esc(u.full_name||'—')}</td><td>@${c.esc(u.username||'—')}</td><td>${c.esc(u.email||'—')}</td><td class="adm-mask">${c.esc((u.phone_number||'—').replace(/\d(?=\d{4})/g,'*'))}</td><td>${badge(u.account_status||'active')}</td><td>${(u.created_at||'').slice(0,10)}</td><td><button class="adm-btn ghost" data-adm-cust="${c.esc(u.user_id)}">View</button></td></tr>`).join('')}
        </tbody></table>`:empty('No customers found')}</div>`);
      container.querySelector('#adm-cust-q')?.addEventListener('input',e=>{q=e.target.value.toLowerCase();drawKeepFocus();});
      container.querySelectorAll('[data-adm-cust]').forEach(b=>b.addEventListener('click',()=>customerDetail(b.dataset.admCust)));
    }
    function drawKeepFocus(){ const el=container.querySelector('#adm-cust-q'); const v=el?.value; draw(); const n=container.querySelector('#adm-cust-q'); if(n){n.value=v||'';n.focus();} }
    draw();
  }
  async function customerDetail(id) {
    const modal=document.createElement('div'); modal.className='adm-modal';
    modal.innerHTML=`<div class="adm-modal-inner"><h3>Customer profile</h3><div>${skeleton()}</div><button class="adm-btn ghost" id="adm-close" data-adm-dialog-close>Close</button></div>`;
    document.body.append(modal);
    const dialog = mountAdminDialog(modal);
    try {
      const [u,orders,refunds,tickets,addr,refs] = await Promise.all([
        api(`user_profiles?user_id=eq.${encodeURIComponent(id)}&select=*`),
        api(`orders?customer_user_id=eq.${encodeURIComponent(id)}&select=order_id,public_reference,total_kobo,status,created_at`),
        api(`refunds?select=refund_id,amount_kobo,status`),
        api(`support_tickets?user_id=eq.${encodeURIComponent(id)}&select=ticket_id,subject,status,category`),
        api(`customer_addresses?user_id=eq.${encodeURIComponent(id)}&select=address_id,label,city,state,lga,is_default`).catch(()=>[]),
        api(`referral_attributions?referred_customer_user_id=eq.${encodeURIComponent(id)}&select=attribution_id,status,commission_kobo`).catch(()=>[]),
      ]);
      const p=u[0]||{}; const spent=orders.filter(o=>['paid','accepted','preparing','ready_for_delivery','dispatched','delivered'].includes(o.status)).reduce((s,o)=>s+Number(o.total_kobo||0),0);
      modal.querySelector('.adm-modal-inner').innerHTML=`<h3>${c.esc(p.full_name||'Customer')}</h3>
        <div class="adm-note">Sensitive fields (email, phone, address) are masked by default. Access is role-restricted and logged by the backend.</div>
        <div class="adm-grid"><article class="adm-card"><div class="adm-label">Username</div><div class="adm-value">@${c.esc(p.username||'—')}</div></article>
        <article class="adm-card"><div class="adm-label">Email</div><div class="adm-value" style="font-size:15px">${c.esc(String(p.email||'').replace(/^(.{2}).*(@.*)$/,'$1***$2'))}</div></article>
        <article class="adm-card"><div class="adm-label">Orders</div><div class="adm-value">${orders.length}</div></article>
        <article class="adm-card"><div class="adm-label">Verified spend</div><div class="adm-value">${c.money(spent)}</div></article></div>
        <div class="adm-tabs" role="tablist" aria-label="Customer details">${['Orders','Payments','Addresses','Referrals','Support'].map((label,index)=>`<button type="button" role="tab" id="adm-customer-tab-${index}" aria-controls="adm-customer-panel-${index}" aria-selected="${index===0}" tabindex="${index===0?'0':'-1'}" data-adm-customer-tab="${index}" class="${index===0?'adm-tab-active':''}">${label}</button>`).join('')}</div>
        <div role="tabpanel" id="adm-customer-panel-0" aria-labelledby="adm-customer-tab-0"><h4>Order history</h4>${orders.length?`<table class="adm-table"><thead><tr><th>Reference</th><th>Total</th><th>Status</th><th>Date</th></tr></thead><tbody>${orders.map(o=>`<tr><td>${c.esc(o.public_reference)}</td><td>${c.money(o.total_kobo)}</td><td>${badge(o.status)}</td><td>${(o.created_at||'').slice(0,10)}</td></tr>`).join('')}</tbody></table>`:empty('No orders')}</div>
        <div role="tabpanel" id="adm-customer-panel-1" aria-labelledby="adm-customer-tab-1" hidden><h4>Payments</h4><p class="adm-note">Verified payment and refund records are available on the Payments & providers page. Open it and look up an order reference from this profile.</p><button type="button" class="adm-btn ghost" data-adm-open-payments>Open Payments & providers</button></div>
        <div role="tabpanel" id="adm-customer-panel-2" aria-labelledby="adm-customer-tab-2" hidden><h4>Addresses</h4>${addr.length?addr.map(a=>`<div class="adm-note">${c.esc(a.label)} · ${c.esc(a.city)}, ${c.esc(a.state)}${a.is_default?' (default)':''}</div>`).join(''):empty('No saved addresses')}</div>
        <div role="tabpanel" id="adm-customer-panel-3" aria-labelledby="adm-customer-tab-3" hidden><h4>Referrals</h4>${refs.length?refs.map(r=>`<div class="adm-note">${badge(r.status)} · ${c.money(r.commission_kobo)}</div>`).join(''):empty('No referral activity')}</div>
        <div role="tabpanel" id="adm-customer-panel-4" aria-labelledby="adm-customer-tab-4" hidden><h4>Support history</h4>${tickets.length?tickets.map(t=>`<div class="adm-note">${c.esc(t.subject)} · ${badge(t.status)}</div>`).join(''):empty('No support cases')}</div>
        <button class="adm-btn ghost" id="adm-close2" data-adm-dialog-close>Close</button>`;
      const tabs = [...modal.querySelectorAll('[data-adm-customer-tab]')];
      function selectTab(index) {
        tabs.forEach((tab,i) => {
          tab.classList.toggle('adm-tab-active', i===index);
          tab.setAttribute('aria-selected', String(i===index));
          tab.tabIndex = i===index ? 0 : -1;
          modal.querySelector(`#adm-customer-panel-${i}`).hidden = i!==index;
        });
      }
      tabs.forEach((tab,index) => {
        tab.addEventListener('click', () => selectTab(index));
        tab.addEventListener('keydown', event => {
          let next;
          if (event.key==='ArrowRight') next=(index+1)%tabs.length;
          else if (event.key==='ArrowLeft') next=(index+tabs.length-1)%tabs.length;
          else if (event.key==='Home') next=0;
          else if (event.key==='End') next=tabs.length-1;
          if (next===undefined) return;
          event.preventDefault(); selectTab(next); tabs[next].focus();
        });
      });
      modal.querySelector('[data-adm-open-payments]').onclick=()=>{modal.remove();select('refunds');};
      dialog.refresh();
    } catch(e){ modal.querySelector('.adm-modal-inner').innerHTML=`<h3>Customer profile</h3><div class="adm-empty">${c.esc(e.message)}</div><button class="adm-btn ghost" data-adm-dialog-close>Close</button>`; dialog.refresh(); }
  }

  async function renderMerchants(paint) {
    const d = await loadRangeData();
    const { paidIds } = paidOrders(d.orders, d.payints, d.refunds);
    let q='';
    function draw(){
      const rows=d.merchants.filter(m=>!q||[m.business_name,m.display_name,m.category,m.state,m.lga].some(v=>String(v||'').toLowerCase().includes(q)));
      paint(`<div class="adm-panel"><h2>Merchant directory & KYC</h2>
        <input class="adm-search" id="adm-mer-q" placeholder="Search business, store, category, state, LGA" value="${c.esc(q)}">
        ${rows.length?`<table class="adm-table"><thead><tr><th>Business</th><th>Category</th><th>Location</th><th>KYC</th><th>Orders</th><th>Sales</th><th>Action</th></tr></thead><tbody>
        ${rows.map(m=>{const orders=d.orders.filter(o=>o.merchant_id===m.merchant_id&&paidIds.has(o.order_id));const sales=orders.reduce((s,o)=>s+Number(o.total_kobo||0),0);
        return `<tr><td>${c.esc(m.display_name||m.business_name)}</td><td>${c.esc(m.category||'—')}</td><td>${c.esc([m.lga,m.state].filter(Boolean).join(', ')||'—')}</td><td>${badge(m.verification_status)}</td><td>${orders.length}</td><td>${c.money(sales)}</td><td><button class="adm-btn ghost" data-adm-mer="${c.esc(m.merchant_id)}">Review</button></td></tr>`;}).join('')}
        </tbody></table>`:empty('No merchants found')}</div>`);
      const input=container.querySelector('#adm-mer-q'); input?.addEventListener('input',e=>{q=e.target.value.toLowerCase();const v=q;draw();const n=container.querySelector('#adm-mer-q');if(n){n.value=v;n.focus();}});
      container.querySelectorAll('[data-adm-mer]').forEach(b=>b.addEventListener('click',()=>merchantDetail(b.dataset.admMer, paint)));
    }
    draw();
  }
  async function merchantDetail(id, paint) {
    const modal=document.createElement('div');modal.className='adm-modal';
    modal.innerHTML=`<div class="adm-modal-inner"><h3>Merchant details</h3>${skeleton()}<button class="adm-btn ghost" data-adm-dialog-close>Close</button></div>`;document.body.append(modal);
    const dialog = mountAdminDialog(modal);
    try{
      const [m,products,orders] = await Promise.all([
        api(`merchants?merchant_id=eq.${encodeURIComponent(id)}&select=*`),
        api(`products?merchant_id=eq.${encodeURIComponent(id)}&select=product_id,name,price_kobo,stock_status,is_active&limit=20`).catch(()=>[]),
        api(`orders?merchant_id=eq.${encodeURIComponent(id)}&select=order_id,public_reference,total_kobo,status&limit=20`),
      ]);
      const p=m[0]||{};
      modal.querySelector('.adm-modal-inner').innerHTML=`<h3>${c.esc(p.display_name||p.business_name||'Merchant')}</h3>
        <div class="adm-note">KYC: ${badge(p.verification_status)} · Business location and identity evidence are restricted to authorized reviewers.</div>
        <div class="adm-grid"><article class="adm-card"><div class="adm-label">Category</div><div class="adm-value" style="font-size:16px">${c.esc(p.category||'—')}</div></article>
        <article class="adm-card"><div class="adm-label">Location</div><div class="adm-value" style="font-size:16px">${c.esc([p.lga,p.state].filter(Boolean).join(', ')||'—')}</div></article>
        <article class="adm-card"><div class="adm-label">Products</div><div class="adm-value">${products.length}</div></article>
        <article class="adm-card"><div class="adm-label">Orders</div><div class="adm-value">${orders.length}</div></article></div>
        <h4>Products</h4>${products.length?`<table class="adm-table"><thead><tr><th>Name</th><th>Price</th><th>Stock</th></tr></thead><tbody>${products.map(pd=>`<tr><td>${c.esc(pd.name)}</td><td>${c.money(pd.price_kobo)}</td><td>${badge(pd.stock_status)}</td></tr>`).join('')}</tbody></table>`:empty('No products')}
        <h4>Recent orders</h4>${orders.length?`<table class="adm-table"><thead><tr><th>Reference</th><th>Total</th><th>Status</th></tr></thead><tbody>${orders.map(o=>`<tr><td>${c.esc(o.public_reference)}</td><td>${c.money(o.total_kobo)}</td><td>${badge(o.status)}</td></tr>`).join('')}</tbody></table>`:empty('No orders')}
        <h4>Verification decision</h4><div class="adm-field"><label for="adm-kyc-reason">Reason (mandatory)</label><textarea id="adm-kyc-reason" rows="2"></textarea></div>
        <div class="adm-row"><button class="adm-btn primary" data-adm-decision="approved">Approve</button><button class="adm-btn ghost" data-adm-decision="needs_more_information">Request more info</button><button class="adm-btn ghost" data-adm-decision="suspended">Suspend</button><button class="adm-btn ghost" data-adm-decision="rejected">Reject</button></div>
        <button class="adm-btn ghost" id="adm-mer-close" data-adm-dialog-close style="margin-top:16px">Close</button>`;
      dialog.refresh();
      modal.querySelectorAll('[data-adm-decision]').forEach(b=>b.onclick=async()=>{
        const reason=modal.querySelector('#adm-kyc-reason').value.trim(); if(!reason){c.toast('A reason is required.','error');return;}
        try{ await rpc('admin_review_kyc',{p_merchant_id:id,p_status:b.dataset.admDecision,p_reason:reason}); c.toast('Decision recorded with audit.','success'); modal.remove(); await renderMerchants(paint); }
        catch(e){c.toast(e.message,'error');}
      });
    }catch(e){modal.querySelector('.adm-modal-inner').innerHTML=`<h3>Merchant details</h3><div class="adm-empty">${c.esc(e.message)}</div><button class="adm-btn ghost" data-adm-dialog-close>Close</button>`;dialog.refresh();}
  }

  async function renderSupport(paint) {
    const tickets = await api('support_tickets?select=*&order=created_at.desc&limit=200');
    paint(`<div class="adm-note">Support contact: <a href="mailto:paxisupport@gmail.com">paxisupport@gmail.com</a></div>
      <div class="adm-panel"><h2>Support cases</h2>${tickets.length?`<table class="adm-table"><thead><tr><th>Subject</th><th>Category</th><th>Customer</th><th>Order</th><th>Status</th><th>Date</th></tr></thead><tbody>
      ${tickets.map(t=>`<tr><td>${c.esc(t.subject)}</td><td>${c.esc(t.category)}</td><td>${c.esc(t.customer_email||'—')}</td><td>${c.esc(t.order_reference||'—')}</td><td>${badge(t.status)}</td><td>${(t.created_at||'').slice(0,10)}</td></tr>`).join('')}
      </tbody></table>`:empty('No support cases')}</div>`);
  }

  async function renderAudit(paint) {
    const logs = await api('admin_audit_events?select=*&order=created_at.desc&limit=200');
    paint(`<div class="adm-panel"><h2>Audit log</h2>${logs.length?`<table class="adm-table"><thead><tr><th>Action</th><th>Entity</th><th>Actor</th><th>Metadata</th><th>Date</th></tr></thead><tbody>
      ${logs.map(l=>`<tr><td>${c.esc(l.action)}</td><td>${c.esc(l.entity_type)} ${c.esc(l.entity_id||'')}</td><td class="adm-mask">${c.esc((l.actor_user_id||'').slice(0,8))}…</td><td class="adm-mask">${c.esc(JSON.stringify(l.metadata||{}).slice(0,80))}</td><td>${new Date(l.created_at).toLocaleString('en-NG')}</td></tr>`).join('')}
      </tbody></table>`:empty('No audit events yet')}</div>`);
  }

  async function renderRoles(paint) {
    const [roles, perms] = await Promise.all([
      api('staff_roles?select=*').catch(()=>[]),
      api('staff_permissions?select=*').catch(()=>[]),
    ]);
    paint(`<div class="adm-note">Permissions are enforced inside protected RPCs and RLS. MFA/AAL2 is required for sensitive staff operations. Role assignment is restricted to Super Admin and is disabled if the backend RPC is unavailable.</div>
      <div class="adm-panel"><h2>Role permissions (backend-enforced)</h2>${perms.length?`<table class="adm-table"><thead><tr><th>Role</th><th>Permissions</th><th>Description</th></tr></thead><tbody>
      ${perms.map(p=>`<tr><td>${c.esc(p.role)}</td><td class="adm-mask">${c.esc(JSON.stringify(p.permissions||[]).slice(0,100))}</td><td>${c.esc(p.description||'—')}</td></tr>`).join('')}
      </tbody></table>`:empty('Permission matrix unavailable')}</div>
      <div class="adm-panel"><h2>Current staff</h2>${roles.length?`<table class="adm-table"><thead><tr><th>User</th><th>Role</th><th>Assigned</th></tr></thead><tbody>${roles.map(r=>`<tr><td class="adm-mask">${c.esc(r.user_id.slice(0,8))}…</td><td>${badge(r.role)}</td><td>${(r.created_at||'').slice(0,10)}</td></tr>`).join('')}</tbody></table>`:empty('No staff assignments')}</div>`);
  }

  await select('overview');
  return {
    destroy() {
      destroyed = true;
      closeNav({ returnFocus: false });
      if (subController?.destroy) try { subController.destroy(); } catch (_) {}
      document.removeEventListener('keydown', onNavKeydown);
      navMq.removeEventListener?.('change', onNavBreakpoint);
    },
    refresh() { return select(current); },
    get ready() { return Promise.resolve(); },
  };
}
