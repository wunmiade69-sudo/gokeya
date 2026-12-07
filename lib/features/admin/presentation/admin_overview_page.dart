import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_sales_chart.dart';
import 'admin_widgets.dart';

class AdminOverviewPage extends ConsumerStatefulWidget {
  const AdminOverviewPage({super.key});

  @override
  ConsumerState<AdminOverviewPage> createState() => _AdminOverviewPageState();
}

class _AdminOverviewPageState extends ConsumerState<AdminOverviewPage> {
  AdminDateFilter _filter = AdminDateFilter.days30;

  Future<void> _refresh() async {
    ref.invalidate(adminOverviewProvider(_filter));
    await ref.read(adminOverviewProvider(_filter).future);
  }

  @override
  Widget build(BuildContext context) {
    final overview = ref.watch(adminOverviewProvider(_filter));

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          AdminPageHeader(
            title: 'Executive overview',
            subtitle:
                'Live operations metrics. Revenue only includes successful payments on paid or fulfilment-stage orders.',
            actions: [
              AdminDateRangeBar(
                filter: _filter,
                onChanged: (value) => setState(() => _filter = value),
              ),
            ],
          ),
          const Padding(
            padding: EdgeInsets.only(bottom: 16),
            child: AdminInfoBanner(
              text: 'Pending, failed, cancelled and refunded orders are excluded from revenue. '
                  'The backend RPCs return the latest 100 rows, so window totals reflect that window of data, '
                  'not an extrapolated all-time figure.',
              tone: AdminTone.info,
            ),
          ),
          AdminAsyncView<AdminOverview>(
            value: overview,
            onRetry: _refresh,
            emptyTitle: 'No overview data',
            emptyMessage: 'No live records were returned for this period.',
            builder: (data) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                LayoutBuilder(
                  builder: (context, constraints) {
                    final width = constraints.maxWidth >= 1100
                        ? (constraints.maxWidth - 5 * 14) / 6
                        : constraints.maxWidth >= 700
                            ? (constraints.maxWidth - 2 * 14) / 3
                            : constraints.maxWidth;
                    return Wrap(
                      spacing: 14,
                      runSpacing: 14,
                      children: [
                        _tile(
                          width,
                          'Revenue (${data.filter.label.toLowerCase()})',
                          formatKobo(data.revenueKobo, compact: true),
                          '${data.paidOrders} paid orders',
                          Icons.payments_outlined,
                          AdminTone.success,
                        ),
                        _tile(width, 'GOKEYA fees', formatKobo(data.feesKobo, compact: true),
                            'Captured on paid orders', Icons.account_balance_wallet_outlined, AdminTone.info),
                        _tile(width, 'Average order value', formatKobo(data.averageOrderValueKobo),
                            'Paid orders only', Icons.analytics_outlined, AdminTone.info),
                        _tile(width, 'Orders in window', formatCount(data.ordersInWindow),
                            'All statuses, for context', Icons.receipt_long_outlined, AdminTone.info),
                        _tile(width, 'Refunded value', formatKobo(data.refundedKobo, compact: true),
                            'From order/payment status', Icons.undo_rounded, AdminTone.danger),
                        _tile(width, 'New users', formatCount(data.newUsersInWindow),
                            'Of ${formatCount(data.metrics.totalUsers)} total accounts', Icons.people_outline, AdminTone.info),
                        _tile(width, 'New merchants', formatCount(data.newMerchantsInWindow),
                            'Of ${formatCount(data.metrics.totalMerchants)} total', Icons.storefront_outlined, AdminTone.info),
                        _tile(width, 'Pending KYC', formatCount(data.metrics.pendingKyc),
                            'All-time queue', Icons.verified_user_outlined, AdminTone.warning),
                        _tile(width, 'Approved merchants', formatCount(data.metrics.approvedMerchants),
                            'All-time', Icons.check_circle_outline, AdminTone.success),
                        _tile(width, 'Suspended merchants', formatCount(data.metrics.suspendedMerchants),
                            'All-time', Icons.block_outlined, AdminTone.danger),
                        _tile(width, 'Active accounts', formatCount(data.metrics.activeUsers),
                            'All-time', Icons.how_to_reg_outlined, AdminTone.success),
                        _tile(width, 'Fee rules', data.feeRuleCount < 0
                            ? '—'
                            : formatCount(data.feeRuleCount),
                            'Configured merchant rules', Icons.tune_outlined, AdminTone.info),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 22),
                const AdminSectionTitle('Sales analytics'),
                AnimatedSwitcher(
                  duration: AppTheme.base,
                  switchInCurve: AppTheme.easing,
                  transitionBuilder: (child, animation) => FadeTransition(
                    opacity: animation,
                    child: child,
                  ),
                  child: AdminSalesChart(
                    key: ValueKey('revenue-${data.filter.label}-${data.revenueKobo}'),
                    points: data.dailySales,
                  ),
                ),
                const SizedBox(height: 14),
                AnimatedSwitcher(
                  duration: AppTheme.base,
                  child: AdminSalesChart(
                    key: ValueKey('fees-${data.filter.label}-${data.feesKobo}'),
                    points: data.dailySales,
                    showFees: true,
                    height: 190,
                  ),
                ),
                const SizedBox(height: 20),
                AdminInfoBanner(
                  text: 'Data sources: admin_metrics (all-time counts), admin_list_users, '
                      'admin_list_merchants and admin_list_transactions (joined orders + payment intents). '
                      'Refunded value uses order/payment status because refund rows are customer-scoped under current RLS. '
                      'Fee rules come from admin_list_fee_rules and may be unavailable without staff access.',
                  icon: Icons.data_object_outlined,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _tile(
    double width,
    String label,
    String value,
    String subtitle,
    IconData icon,
    AdminTone tone,
  ) {
    return SizedBox(
      width: width,
      child: AdminMetricTile(
        label: label,
        value: value,
        subtitle: subtitle,
        icon: icon,
        tone: tone,
      ),
    );
  }
}
