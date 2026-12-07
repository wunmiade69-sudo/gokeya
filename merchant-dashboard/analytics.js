// Real merchant analytics built from Supabase REST queries scoped to the
// authenticated merchant. No placeholder metrics and no external chart library.

const PAID_STATUSES = ['paid', 'accepted', 'preparing', 'ready_for_delivery', 'dispatched', 'delivered'];
const REVERSED_REFERRAL_STATUSES = ['REVERSED', 'REJECTED'];
const DAY_MS = 24 * 60 * 60 * 1000;

export function createAnalytics(ctx) {
  const { state, request, setPage, escapeHtml, money, toast } = ctx;
  let range = '30d';
  let customFrom = '';
  let customTo = '';
  // Increments on every load so a slow response can be recognised as stale.
  let loadToken = 0;
  const esc = (value) => escapeHtml(value == null ? '' : value);

  function dateRange() {
    const now = new Date();
    let from;
    let to = new Date(now);
    if (range === 'custom') {
      from = customFrom ? new Date(`${customFrom}T00:00:00`) : new Date(now.getTime() - 30 * DAY_MS);
      to = customTo ? new Date(new Date(`${customTo}T00:00:00`).getTime() + DAY_MS) : new Date(now.getTime() + DAY_MS);
    } else if (range === 'today') {
      from = new Date(now);
      from.setHours(0, 0, 0, 0);
    } else {
      const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
      from = new Date(now.getTime() - days * DAY_MS);
    }
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      from = new Date(now.getTime() - 30 * DAY_MS);
      to = new Date(now.getTime() + DAY_MS);
    }
    return { from, to };
  }

  function labelForRange() {
    if (range === 'today') return 'Today';
    if (range === '7d') return 'Last 7 days';
    if (range === '90d') return 'Last 90 days';
    if (range === 'custom') return `${customFrom || '…'} → ${customTo || '…'}`;
    return 'Last 30 days';
  }

  async function exists(table) {
    try {
      const rows = await request('GET', `${table}?merchant_id=eq.${encodeURIComponent(state.merchant.merchant_id)}&select=*&limit=1`);
      return Array.isArray(rows) && rows.length > 0;
    } catch (_) {
      return false;
    }
  }

  function trendBuckets(orders, from, to) {
    const spanDays = Math.max(1, Math.ceil((to - from) / DAY_MS));
    const bucketDays = spanDays <= 31 ? 1 : 7;
    const buckets = [];
    const start = new Date(from);
    start.setHours(0, 0, 0, 0);
    for (
      const cursor = new Date(start);
      cursor < to && buckets.length < 52;
      cursor.setTime(cursor.getTime() + bucketDays * DAY_MS)
    ) {
      const end = new Date(cursor.getTime() + bucketDays * DAY_MS);
      const inBucket = orders.filter((order) => {
        const date = new Date(order.created_at);
        return date >= cursor && date < end;
      });
      buckets.push({
        label: bucketDays === 1
          ? cursor.toLocaleDateString('en-NG', { day: '2-digit', month: 'short' })
          : `wk of ${cursor.toLocaleDateString('en-NG', { day: '2-digit', month: 'short' })}`,
        value: inBucket.reduce((sum, order) => sum + (Number(order.total_kobo) || 0), 0),
        count: inBucket.length,
      });
    }
    return { buckets, bucketDays };
  }

  async function fetchData() {
    const merchantId = state.merchant.merchant_id;
    const { from, to } = dateRange();
    const created = `created_at=gte.${encodeURIComponent(from.toISOString())}&created_at=lt.${encodeURIComponent(to.toISOString())}`;
    const merchant = `merchant_id=eq.${encodeURIComponent(merchantId)}`;
    const paid = `status=in.(${PAID_STATUSES.join(',')})`;

    const [embeddedOrders, anyOrder, anyProduct, coupons, campaigns] = await Promise.all([
      request('GET', `orders?${merchant}&${created}&${paid}&select=order_id,total_kobo,created_at,order_items(product_id,product_name,quantity,line_total_kobo)&order=created_at.desc&limit=500`).catch(() => null),
      exists('orders'),
      exists('products'),
      request('GET', `merchant_coupons?${merchant}&select=coupon_id,code,name,usage_count&order=usage_count.desc&limit=10`).catch(() => []),
      request('GET', `merchant_referral_campaigns?${merchant}&select=campaign_id,name&order=created_at.desc&limit=10`).catch(() => []),
    ]);

    let orders = embeddedOrders;
    if (!orders) {
      // Fallback for deployments where the embedded select is not available.
      orders = await request('GET', `orders?${merchant}&${created}&${paid}&select=order_id,total_kobo,created_at&order=created_at.desc&limit=500`).catch(() => []);
      const ids = orders.slice(0, 100).map((order) => order.order_id);
      let items = [];
      if (ids.length) {
        items = await request('GET', `order_items?order_id=in.(${ids.join(',')})&select=order_id,product_id,product_name,quantity,line_total_kobo`).catch(() => []);
      }
      orders.forEach((order) => { order.order_items = items.filter((item) => item.order_id === order.order_id); });
    }
    orders = orders || [];

    const revenueKobo = orders.reduce((sum, order) => sum + (Number(order.total_kobo) || 0), 0);
    const orderCount = orders.length;
    const aovKobo = orderCount ? Math.round(revenueKobo / orderCount) : 0;

    // Top products come from real order_items, aggregated client-side.
    const productMap = new Map();
    orders.forEach((order) => {
      (order.order_items || []).forEach((item) => {
        const key = item.product_id || item.product_name;
        const row = productMap.get(key) || {
          label: item.product_name || 'Product', units: 0, revenue: 0,
        };
        row.units += Number(item.quantity) || 0;
        row.revenue += Number(item.line_total_kobo) || 0;
        productMap.set(key, row);
      });
    });
    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6)
      .map((row) => ({ ...row, value: row.revenue }));

    // Coupon performance. Merchant-owner SELECT on coupon_redemptions requires
    // an RLS policy (see REQUIRED_MIGRATIONS.md); fall back to real usage_count.
    const couponIds = (coupons || []).map((coupon) => coupon.coupon_id);
    let couponRows = [];
    let couponDiscountKobo = 0;
    let couponDiscountKnown = false;
    if (couponIds.length) {
      try {
        const redemptions = await request('GET', `coupon_redemptions?coupon_id=in.(${couponIds.slice(0, 10).join(',')})&${created}&select=coupon_id,discount_applied_kobo&limit=500`);
        const byCoupon = new Map();
        (redemptions || []).forEach((redemption) => {
          const row = byCoupon.get(redemption.coupon_id) || { count: 0, discount: 0 };
          row.count += 1;
          row.discount += Number(redemption.discount_applied_kobo) || 0;
          byCoupon.set(redemption.coupon_id, row);
        });
        couponRows = coupons
          .map((coupon) => {
            const row = byCoupon.get(coupon.coupon_id) || { count: 0, discount: 0 };
            return { label: coupon.code, value: row.count, count: row.count, discount: row.discount };
          })
          .filter((row) => row.count > 0);
        couponDiscountKobo = couponRows.reduce((sum, row) => sum + row.discount, 0);
        // If coupons report usage but RLS hides redemptions, do not claim zero.
        if (!couponRows.length && coupons.some((coupon) => (coupon.usage_count || 0) > 0)) {
          throw new Error('Redemptions are hidden by row level security.');
        }
        couponDiscountKnown = true;
      } catch (_) {
        couponRows = coupons
          .map((coupon) => ({ label: coupon.code, value: coupon.usage_count || 0, count: coupon.usage_count || 0, discount: null }))
          .filter((row) => row.count > 0)
          .sort((a, b) => b.count - a.count);
      }
    }

    // Referral performance. Merchant owners can read attributions for their campaigns.
    const campaignIds = (campaigns || []).map((campaign) => campaign.campaign_id);
    let referralRows = [];
    let referralCommissionKobo = 0;
    let referralDiscountKobo = 0;
    let attributedOrders = 0;
    if (campaignIds.length) {
      const attributions = await request('GET', `referral_attributions?campaign_id=in.(${campaignIds.slice(0, 10).join(',')})&${created}&select=campaign_id,order_kobo,commission_kobo,customer_discount_kobo,status&limit=500`).catch(() => []);
      const byCampaign = new Map();
      (attributions || []).forEach((attr) => {
        const row = byCampaign.get(attr.campaign_id) || { count: 0, commission: 0, discount: 0, order: 0 };
        row.count += 1;
        row.order += Number(attr.order_kobo) || 0;
        if (!REVERSED_REFERRAL_STATUSES.includes(attr.status)) {
          row.commission += Number(attr.commission_kobo) || 0;
          row.discount += Number(attr.customer_discount_kobo) || 0;
        }
        byCampaign.set(attr.campaign_id, row);
      });
      referralRows = campaigns
        .map((campaign) => {
          const row = byCampaign.get(campaign.campaign_id);
          return row ? { label: campaign.name, value: row.commission, ...row } : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.commission - a.commission);
      referralCommissionKobo = referralRows.reduce((sum, row) => sum + row.commission, 0);
      referralDiscountKobo = referralRows.reduce((sum, row) => sum + row.discount, 0);
      attributedOrders = referralRows.reduce((sum, row) => sum + row.count, 0);
    }

    const { buckets, bucketDays } = trendBuckets(orders, from, to);
    const firstRun = !anyOrder && !anyProduct && !(coupons || []).length && !(campaigns || []).length;

    return {
      orders, revenueKobo, orderCount, aovKobo, topProducts,
      couponRows, couponDiscountKobo, couponDiscountKnown,
      referralRows, referralCommissionKobo, referralDiscountKobo, attributedOrders,
      trend: buckets, bucketDays, firstRun, from, to,
      loadedAt: new Date(),
    };
  }

  function barChart(title, rows, formatValue, emptyText, footnote = '') {
    if (!rows.length) {
      return `<section class="section-card chart-card"><div class="section-header"><h3>${title}</h3></div><p class="empty-state">${emptyText}</p></section>`;
    }
    const max = Math.max(...rows.map((row) => Math.abs(row.value)), 1);
    return `
      <section class="section-card chart-card">
        <div class="section-header"><h3>${title}</h3></div>
        <div class="bar-chart">
          ${rows.map((row) => `
            <div class="bar-row">
              <span class="bar-label" title="${esc(row.label)}">${esc(row.label)}</span>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, Math.round((Math.abs(row.value) / max) * 100))}%"></div></div>
              <span class="bar-value">${esc(formatValue(row))}</span>
            </div>
          `).join('')}
        </div>
        ${footnote ? `<p class="chart-footnote">${esc(footnote)}</p>` : ''}
      </section>
    `;
  }

  function onboardingMarkup() {
    return `
      <section class="section-card onboarding-card">
        <div class="onboarding-icon">🌱</div>
        <h2>Welcome to your store</h2>
        <p>There is no activity to chart yet. These numbers will appear automatically as soon as your store has real data — nothing here is estimated.</p>
        <ol class="onboarding-steps">
          <li><a href="/store">Complete your store profile and branding</a></li>
          <li><a href="/products">Add your first product</a></li>
          <li><a href="/orders">Share your store link and wait for an order</a></li>
          <li><a href="/referrals">Optional: create a referral campaign</a></li>
        </ol>
      </section>
    `;
  }

  function filterBar() {
    const options = [
      { key: 'today', label: 'Today' },
      { key: '7d', label: '7d' },
      { key: '30d', label: '30d' },
      { key: '90d', label: '90d' },
      { key: 'custom', label: 'Custom' },
    ];
    return `
      <div class="date-filter" role="group" aria-label="Analytics date range">
        ${options.map((option) => `<button type="button" class="btn btn-sm ${range === option.key ? 'btn-primary' : 'btn-secondary'}" data-range="${option.key}" aria-pressed="${range === option.key}">${option.label}</button>`).join('')}
        <div class="custom-range" ${range === 'custom' ? '' : 'hidden'}>
          <label>From <input type="date" id="analytics-from" value="${esc(customFrom)}"></label>
          <label>To <input type="date" id="analytics-to" value="${esc(customTo)}"></label>
          <button type="button" class="btn btn-sm btn-primary" id="analytics-apply">Apply</button>
        </div>
      </div>
    `;
  }

  function bindFilters() {
    document.querySelectorAll('[data-range]').forEach((button) => {
      button.addEventListener('click', () => {
        range = button.dataset.range;
        load();
      });
    });
    document.querySelector('#analytics-apply')?.addEventListener('click', () => {
      customFrom = document.querySelector('#analytics-from')?.value || '';
      customTo = document.querySelector('#analytics-to')?.value || '';
      if (!customFrom || !customTo) {
        toast('Choose both a start and an end date.', 'error');
        return;
      }
      load();
    });
  }

  function renderSkeleton() {
    setPage(`
      <div class="dashboard-page">
        <div class="page-header"><h1>Analytics</h1></div>
        <div class="stats-grid">${Array.from({ length: 4 }, () => '<div class="skeleton skeleton-stat"></div>').join('')}</div>
        <div class="chart-grid">${Array.from({ length: 4 }, () => '<div class="skeleton skeleton-chart"></div>').join('')}</div>
      </div>
    `, { title: 'Analytics' });
  }

  function renderError(err) {
    setPage(`<div class="error-state"><strong>Analytics could not be loaded</strong><p>${esc(err.message)}</p><button class="btn btn-secondary" id="analytics-retry">Try again</button></div>`);
    document.querySelector('#analytics-retry')?.addEventListener('click', load);
  }

  function render(data) {
    const { from, to } = data;
    const discountKobo = data.referralDiscountKobo + (data.couponDiscountKnown ? data.couponDiscountKobo : 0);
    const period = `${from.toLocaleDateString('en-NG', { dateStyle: 'medium' })} – ${to.toLocaleDateString('en-NG', { dateStyle: 'medium' })}`;

    setPage(`
      <div class="dashboard-page analytics-page">
        <div class="page-header">
          <div><h1>Analytics</h1><p class="page-subtitle">${esc(labelForRange())} · ${esc(period)}</p></div>
          ${filterBar()}
        </div>
        ${data.firstRun ? onboardingMarkup() : `
          ${!data.orders.length ? '<div class="notice">No paid orders in this date range. Widen the date range or check the Orders page.</div>' : ''}
          <div class="stats-grid">
            <article class="stat-card"><span class="stat-icon">💰</span><div><strong>${money(data.revenueKobo)}</strong><span>Revenue (paid orders)</span></div></article>
            <article class="stat-card"><span class="stat-icon">🧾</span><div><strong>${data.orderCount}</strong><span>Orders in range</span></div></article>
            <article class="stat-card"><span class="stat-icon">📈</span><div><strong>${money(data.aovKobo)}</strong><span>Average order value</span></div></article>
            <article class="stat-card"><span class="stat-icon">🎟️</span><div><strong>${money(discountKobo)}</strong><span>Discounts given${data.couponDiscountKnown ? '' : ' (referrals only)'}</span></div></article>
          </div>
          <p class="data-note">Revenue and AOV include paid, accepted, preparing, ready_for_delivery, dispatched and delivered orders created in this period. Cancelled, refunded and unpaid orders are excluded. ${data.couponDiscountKnown ? '' : 'Coupon discount totals require the coupon_redemptions RLS policy in REQUIRED_MIGRATIONS.md; coupon counts still use real usage_count.'}</p>
          <div class="chart-grid">
            ${barChart('Revenue trend', data.orders.length ? data.trend.map((bucket) => ({ label: bucket.label, value: bucket.value })) : [], (row) => money(row.value), 'No revenue in this period.', data.bucketDays === 7 ? 'Grouped into weekly buckets.' : '')}
            ${barChart('Top products by revenue', data.topProducts, (row) => `${money(row.value)} · ${row.units} sold`, 'No sold products in this period.')}
            ${barChart('Coupon performance', data.couponRows, (row) => row.discount == null ? `${row.count} uses` : `${row.count} uses · ${money(row.discount)}`, 'No coupons redeemed in this period.', data.couponDiscountKnown ? '' : 'Counts come from coupon usage_count; discount totals need the RLS policy.')}
            ${barChart('Referral performance', data.referralRows, (row) => `${money(row.commission)} commission · ${row.count} order${row.count === 1 ? '' : 's'}`, 'No referral attributions in this period.')}
          </div>
        `}
        ${data.firstRun ? '' : `
          <div class="section-card summary-card">
            <div class="section-header"><h3>Referral summary</h3></div>
            <div class="mini-stats">
              <div><strong>${data.attributedOrders}</strong><span>Attributed orders</span></div>
              <div><strong>${money(data.referralCommissionKobo)}</strong><span>Commission accrued</span></div>
              <div><strong>${money(data.referralDiscountKobo)}</strong><span>Customer discounts</span></div>
            </div>
            <p class="data-note">Reversed and rejected attributions are excluded from commission totals.</p>
          </div>
        `}
        <p class="data-note">Live data loaded ${esc(data.loadedAt.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }))}. Source: Supabase tables orders, order_items, products, coupon_redemptions and referral_attributions.</p>
      </div>
    `, { title: 'Analytics' });
    bindFilters();
  }

  async function load() {
    const token = ++loadToken;
    renderSkeleton();
    try {
      const data = await fetchData();
      // The merchant may have navigated away while the data was loading, and
      // another load may have started since. A stale response must never
      // overwrite the page the merchant is actually looking at.
      if (token !== loadToken || state.currentRoute !== '/analytics') return;
      render(data);
    } catch (err) {
      if (token !== loadToken || state.currentRoute !== '/analytics') return;
      renderError(err);
    }
  }

  return { render: load };
}
