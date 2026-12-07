// Authoritative merchant workspace (/merchant/dashboard).
//
// This file deliberately contains the richer business dashboard that used to
// live at /merchant/business: metrics, 7-day revenue chart, top products,
// recent orders, coupons, referrals and onboarding/verification state.
// Legacy merchant dashboard deep links redirect to this authoritative page.
//
// Required DB tables (existing): merchants, orders, order_items, products,
// merchant_coupons (optional), merchant_referral_campaigns, referral_codes,
// referral_attributions (optional).
// Optional columns: products.stock_quantity, products.reserved_quantity,
// products.low_stock_threshold (migration 0018). If absent, low-stock warnings
// are shown as unavailable rather than guessed.
// Every query is scoped to the merchant owned by auth.uid(); backend RLS and
// owner-checked RPCs remain authoritative. No migrations are applied here.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../auth/presentation/auth_providers.dart';
import '../domain/merchant_models.dart';
import 'merchant_inventory_page.dart';
import 'merchant_products_page.dart';
import 'merchant_providers.dart';

class MerchantDailySale {
  const MerchantDailySale({required this.date, required this.kobo});
  final DateTime date;
  final int kobo;
}

class MerchantTopProduct {
  const MerchantTopProduct({
    required this.name,
    required this.units,
    required this.revenueKobo,
  });
  final String name;
  final int units;
  final int revenueKobo;
}

class MerchantRecentOrder {
  const MerchantRecentOrder({
    required this.reference,
    required this.customerName,
    required this.totalKobo,
    required this.status,
    required this.createdAt,
  });
  final String reference;
  final String customerName;
  final int totalKobo;
  final String status;
  final DateTime createdAt;
}

class MerchantActiveCoupon {
  const MerchantActiveCoupon({
    required this.code,
    required this.name,
    required this.discountLabel,
    required this.usageCount,
  });
  final String code;
  final String name;
  final String discountLabel;
  final int usageCount;
}

class MerchantIntelligence {
  const MerchantIntelligence({
    required this.totalSalesKobo,
    required this.orderCount,
    required this.pendingCount,
    required this.completedCount,
    required this.productCount,
    required this.lowStockCount,
    required this.hasInventoryColumns,
    required this.dailySales,
    required this.topProducts,
    required this.recentOrders,
    required this.activeCoupons,
    required this.referralCount,
    required this.referralCommissionKobo,
    this.storeSlug,
  });

  final int totalSalesKobo;
  final int orderCount;
  final int pendingCount;
  final int completedCount;
  final int productCount;
  final int lowStockCount;
  final bool hasInventoryColumns;
  final List<MerchantDailySale> dailySales;
  final List<MerchantTopProduct> topProducts;
  final List<MerchantRecentOrder> recentOrders;
  final List<MerchantActiveCoupon> activeCoupons;
  final int referralCount;
  final int referralCommissionKobo;
  final String? storeSlug;
}

const _terminalStatuses = <String>{
  'delivered',
  'cancelled',
  'refunded',
  'payment_failed',
  'delivery_failed',
};

const _salesStatuses = <String>{
  'paid',
  'accepted',
  'preparing',
  'ready_for_delivery',
  'dispatched',
  'delivered',
};

final merchantIntelligenceProvider =
    FutureProvider.autoDispose<MerchantIntelligence?>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) return null;
      final client = ref.watch(supabaseClientProvider);
      final merchantId = merchant.merchantId;

      final orderRows = await withRetry(
        () => client
            .from('orders')
            .select('*')
            .eq('merchant_id', merchantId)
            .order('created_at', descending: true)
            .limit(200),
      );
      final productRows = await withRetry(
        () => client
            .from('products')
            .select('*')
            .eq('merchant_id', merchantId)
            .order('created_at'),
      );

      final orderIds = orderRows
          .map((row) => row['order_id'] as String?)
          .whereType<String>()
          .toList();
      final itemRows = <Map<String, dynamic>>[];
      if (orderIds.isNotEmpty) {
        final rows = await withRetry(
          () => client
              .from('order_items')
              .select('order_id, product_name, quantity, line_total_kobo')
              .in('order_id', orderIds),
        );
        itemRows.addAll(rows);
      }

      // Optional features: a missing table/column must not break the dashboard.
      final couponRows = await _safeList(client, () async {
        return await client
            .from('merchant_coupons')
            .select('code, name, discount_type, discount_value, usage_count')
            .eq('merchant_id', merchantId)
            .eq('is_active', true)
            .limit(5);
      });

      final attributionRows = await _referralRows(client, merchantId);

      String? storeSlug;
      try {
        final row = await client
            .from('merchants')
            .select('store_slug')
            .eq('merchant_id', merchantId)
            .maybeSingle();
        storeSlug = row?['store_slug'] as String?;
      } on PostgrestException {
        storeSlug = null;
      }

      final hasInventoryColumns = productRows.isNotEmpty &&
          productRows.first.containsKey('stock_quantity');

      final today = DateTime.now();
      final daily = <MerchantDailySale>[];
      for (var offset = 6; offset >= 0; offset--) {
        final day = DateTime(today.year, today.month, today.day - offset);
        final key = _dayKey(day);
        var kobo = 0;
        for (final order in orderRows) {
          final status = order['status'] as String? ?? '';
          if (!_salesStatuses.contains(status)) continue;
          final created = DateTime.tryParse('${order['created_at']}');
          if (created == null || _dayKey(created.toLocal()) != key) continue;
          kobo += int.tryParse('${order['total_kobo']}') ?? 0;
        }
        daily.add(MerchantDailySale(date: day, kobo: kobo));
      }
      final top = <String, MerchantTopProduct>{};
      for (final item in itemRows) {
        final name = item['product_name'] as String? ?? 'Unnamed item';
        final units = int.tryParse('${item['quantity']}') ?? 0;
        final revenue = int.tryParse('${item['line_total_kobo']}') ?? 0;
        final existing = top[name];
        if (existing == null) {
          top[name] = MerchantTopProduct(
            name: name,
            units: units,
            revenueKobo: revenue,
          );
        } else {
          top[name] = MerchantTopProduct(
            name: name,
            units: existing.units + units,
            revenueKobo: existing.revenueKobo + revenue,
          );
        }
      }
      final topProducts = top.values.toList()
        ..sort((a, b) => b.units.compareTo(a.units));

      var salesKobo = 0;
      var pending = 0;
      var completed = 0;
      for (final order in orderRows) {
        final status = order['status'] as String? ?? '';
        if (_salesStatuses.contains(status)) {
          salesKobo += int.tryParse('${order['total_kobo']}') ?? 0;
        }
        if (!_terminalStatuses.contains(status)) pending++;
        if (status == 'delivered') completed++;
      }

      var lowStock = 0;
      if (hasInventoryColumns) {
        for (final product in productRows) {
          if (product['is_active'] == false) continue;
          final stock = int.tryParse('${product['stock_quantity']}') ?? 0;
          final reserved = int.tryParse('${product['reserved_quantity']}') ?? 0;
          final threshold =
              int.tryParse('${product['low_stock_threshold']}') ?? 0;
          if (stock - reserved <= threshold) lowStock++;
        }
      }

      return MerchantIntelligence(
        totalSalesKobo: salesKobo,
        orderCount: orderRows.length,
        pendingCount: pending,
        completedCount: completed,
        productCount: productRows.length,
        lowStockCount: lowStock,
        hasInventoryColumns: hasInventoryColumns,
        dailySales: daily,
        topProducts: topProducts.take(5).toList(),
        recentOrders: orderRows
            .take(5)
            .map(
              (row) => MerchantRecentOrder(
                reference: row['public_reference'] as String? ?? '',
                customerName: row['customer_full_name'] as String? ?? 'Customer',
                totalKobo: int.tryParse('${row['total_kobo']}') ?? 0,
                status: row['status'] as String? ?? '',
                createdAt:
                    DateTime.tryParse('${row['created_at']}') ?? DateTime.now(),
              ),
            )
            .toList(),
        activeCoupons: couponRows
            .map(
              (row) => MerchantActiveCoupon(
                code: row['code'] as String? ?? '',
                name: row['name'] as String? ?? '',
                discountLabel: row['discount_type'] == 'percentage'
                    ? '${int.tryParse('${row['discount_value']}') ?? 0}% off'
                    : _money(int.tryParse('${row['discount_value']}') ?? 0),
                usageCount: int.tryParse('${row['usage_count']}') ?? 0,
              ),
            )
            .toList(),
        referralCount: attributionRows.length,
        referralCommissionKobo: attributionRows.fold(
          0,
          (sum, row) => sum + (int.tryParse('${row['commission_kobo']}') ?? 0),
        ),
        storeSlug: storeSlug,
      );
    });

Future<List<Map<String, dynamic>>> _safeList(
  SupabaseClient client,
  Future<List<Map<String, dynamic>>> Function() query,
) async {
  try {
    return await query();
  } on PostgrestException {
    return const [];
  }
}

Future<List<Map<String, dynamic>>> _referralRows(
  SupabaseClient client,
  String merchantId,
) async {
  try {
    final campaigns = await client
        .from('merchant_referral_campaigns')
        .select('campaign_id')
        .eq('merchant_id', merchantId);
    final campaignIds = campaigns
        .map((row) => row['campaign_id'] as String?)
        .whereType<String>()
        .toList();
    if (campaignIds.isEmpty) return const [];
    final codes = await client
        .from('referral_codes')
        .select('referral_code_id')
        .in('campaign_id', campaignIds);
    final codeIds = codes
        .map((row) => row['referral_code_id'] as String?)
        .whereType<String>()
        .toList();
    if (codeIds.isEmpty) return const [];
    return await client
        .from('referral_attributions')
        .select('commission_kobo, status')
        .in('referral_code_id', codeIds)
        .limit(200);
  } on PostgrestException {
    return const [];
  }
}

String _dayKey(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

// Server-side dashboard RPC (kept from the original /merchant/dashboard).
class MerchantDashboardMetrics {
  const MerchantDashboardMetrics({
    required this.productCount,
    required this.openOrders,
    required this.paidOrders,
    required this.grossSalesKobo,
    required this.storeSlug,
  });
  final int productCount;
  final int openOrders;
  final int paidOrders;
  final int grossSalesKobo;
  final String? storeSlug;

  factory MerchantDashboardMetrics.fromMap(Map<String, dynamic> map) =>
      MerchantDashboardMetrics(
        productCount: int.tryParse('${map['product_count']}') ?? 0,
        openOrders: int.tryParse('${map['open_orders']}') ?? 0,
        paidOrders: int.tryParse('${map['paid_orders']}') ?? 0,
        grossSalesKobo: int.tryParse('${map['gross_sales_kobo']}') ?? 0,
        storeSlug: map['store_slug'] as String?,
      );
}

final merchantDashboardMetricsProvider =
    FutureProvider.autoDispose<MerchantDashboardMetrics?>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) return null;
      final response = await withRetry(
        () => Supabase.instance.client.rpc(
          'merchant_dashboard_metrics',
          params: {'p_merchant_id': merchant.merchantId},
        ),
      );
      return MerchantDashboardMetrics.fromMap(
        Map<String, dynamic>.from(response as Map),
      );
    });

/// Single authoritative merchant entry point. Navigation is persistent:
/// NavigationRail on wide screens, a hamburger Drawer on narrow screens.
class MerchantDashboardPage extends ConsumerStatefulWidget {
  const MerchantDashboardPage({super.key});

  @override
  ConsumerState<MerchantDashboardPage> createState() =>
      _MerchantDashboardPageState();
}

class _MerchantDashboardPageState extends ConsumerState<MerchantDashboardPage> {
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  int _section = 0;

  // (label, icon) — order is shared by the rail and the drawer.
  static const _destinations = <(String, IconData)>[
    ('Dashboard', Icons.dashboard_outlined),
    ('Store', Icons.storefront_outlined),
    ('Products', Icons.inventory_2_outlined),
    ('Inventory', Icons.move_to_inbox_outlined),
    ('Orders', Icons.receipt_long_outlined),
    ('Fulfilment', Icons.local_shipping_outlined),
    ('Coupons & referrals', Icons.local_offer_outlined),
    ('Analytics', Icons.bar_chart_outlined),
    ('Settings', Icons.settings_outlined),
  ];

  void _select(int index) {
    setState(() => _section = index);
    // Only the narrow layout opens a drawer; never pop the dashboard route.
    if (MediaQuery.of(context).size.width < 1080) {
      _scaffoldKey.currentState?.closeDrawer();
    }
  }

  @override
  Widget build(BuildContext context) {
    final merchant = ref.watch(myMerchantProvider);
    final wide = MediaQuery.of(context).size.width >= 1080;
    final profile = merchant.valueOrNull;
    final verified = profile?.verificationStatus == VerificationStatus.approved;

    Widget body = merchant.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (error, __) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: _InformationCard(
            icon: Icons.cloud_off_outlined,
            title: 'Store details unavailable',
            message: friendlyNetworkError(error),
            actionLabel: 'Try again',
            onAction: () => ref.invalidate(myMerchantProvider),
          ),
        ),
      ),
      data: (current) {
        if (current == null) {
          return Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text(
                        'Create your store',
                        style: TextStyle(
                          fontFamily: 'Plus Jakarta Sans',
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'Set up a merchant profile to manage your store. '
                        'Your store goes live after manual KYC approval.',
                      ),
                      const SizedBox(height: 16),
                      PaxiButton(
                        label: 'Start onboarding',
                        onPressed: () => context.go('/merchant/profile'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        }
        return _sectionView(current, verified);
      },
    );

    body = KeyedSubtree(key: ValueKey(_section), child: body);

    if (wide) {
      return Scaffold(
        appBar: AppBar(
          title: Text('Merchant dashboard · ${_destinations[_section].$1}'),
          actions: [
            if (verified)
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16),
                child: Chip(
                  avatar: Icon(Icons.verified, size: 15, color: AppTheme.primary),
                  label: Text('Verified'),
                ),
              ),
          ],
        ),
        body: SafeArea(
          child: Row(
            children: [
              NavigationRail(
                selectedIndex: _section,
                onDestinationSelected: _select,
                extended: MediaQuery.of(context).size.width >= 1400,
                labelType: MediaQuery.of(context).size.width >= 1400
                    ? NavigationRailLabelType.none
                    : NavigationRailLabelType.all,
                backgroundColor: Colors.white,
                indicatorColor: AppTheme.softLavender,
                selectedIconTheme: const IconThemeData(color: AppTheme.primary),
                selectedLabelTextStyle: const TextStyle(
                  color: AppTheme.primary,
                  fontWeight: FontWeight.w700,
                  fontSize: 11,
                ),
                unselectedLabelTextStyle: const TextStyle(fontSize: 11),
                leading: const Padding(
                  padding: EdgeInsets.only(top: 12, bottom: 20),
                  child: Icon(Icons.storefront_outlined,
                      color: AppTheme.primary, size: 26),
                ),
                destinations: [
                  for (final destination in _destinations)
                    NavigationDestination(
                      icon: Icon(destination.$2),
                      label: destination.$1,
                    ),
                ],
              ),
              const VerticalDivider(width: 1),
              Expanded(child: body),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      key: _scaffoldKey,
      appBar: AppBar(
        title: Text(_destinations[_section].$1),
        leading: IconButton(
          tooltip: 'Open merchant navigation',
          icon: const Icon(Icons.menu_rounded),
          onPressed: () => _scaffoldKey.currentState?.openDrawer(),
        ),
      ),
      drawer: Drawer(
        child: Column(
          children: [
            UserAccountsDrawerHeader(
              accountName: Text(
                profile == null
                    ? 'Merchant dashboard'
                    : (profile.displayName.isEmpty
                        ? profile.businessName
                        : profile.displayName),
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              accountEmail: Text(
                profile == null
                    ? 'Create a store to get started'
                    : 'Verification: ${_statusLabel(profile.verificationStatus)}',
              ),
              currentAccountPicture: const CircleAvatar(
                backgroundColor: AppTheme.softLavender,
                child: Icon(Icons.storefront_outlined, color: AppTheme.primary),
              ),
            ),
            Expanded(
              child: ListView(
                children: [
                  for (var index = 0; index < _destinations.length; index++)
                    ListTile(
                      leading: Icon(_destinations[index].$2),
                      title: Text(_destinations[index].$1),
                      selected: _section == index,
                      selectedTileColor: AppTheme.softLavender,
                      textColor: _section == index ? AppTheme.primary : null,
                      iconColor: _section == index ? AppTheme.primary : null,
                      onTap: () => _select(index),
                    ),
                ],
              ),
            ),
            const Divider(height: 1),
            ListTile(
              leading: const Icon(Icons.person_outline),
              title: const Text('My account'),
              onTap: () {
                _scaffoldKey.currentState?.closeDrawer();
                context.go('/account');
              },
            ),
          ],
        ),
      ),
      body: SafeArea(child: body),
    );
  }

  Widget _sectionView(MerchantProfile profile, bool verified) {
    switch (_section) {
      case 0:
        return _DashboardSection(
          profile: profile,
          verified: verified,
          onNavigate: _select,
        );
      case 1:
        return _StoreSection(profile: profile, verified: verified);
      case 2:
        return _ProductsSection(verified: verified);
      case 3:
        return _InventorySection(verified: verified);
      case 4:
        return _OrdersSection(verified: verified);
      case 5:
        return _FulfilmentSection(profile: profile);
      case 6:
        return const _CouponsReferralsSection();
      case 7:
        return const _AnalyticsSection();
      case 8:
        return _SettingsSection(profile: profile);
      default:
        return const _DashboardSectionPlaceholder();
    }
  }
}

class _DashboardSection extends ConsumerWidget {
  const _DashboardSection({
    required this.profile,
    required this.verified,
    required this.onNavigate,
  });

  final MerchantProfile profile;
  final bool verified;
  final ValueChanged<int> onNavigate;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final intelligence = ref.watch(merchantIntelligenceProvider);
    final serverMetrics = ref.watch(merchantDashboardMetricsProvider);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(merchantIntelligenceProvider);
        ref.invalidate(merchantDashboardMetricsProvider);
        await ref.read(merchantIntelligenceProvider.future);
      },
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(child: _MerchantHeader(profile: profile)),
          SliverToBoxAdapter(child: _VerificationCard(profile: profile)),
          SliverToBoxAdapter(
            child: serverMetrics.when(
              loading: () => const SizedBox.shrink(),
              error: (_, __) => const SizedBox.shrink(),
              data: (data) => data == null
                  ? const SizedBox.shrink()
                  : Padding(
                      padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Server metrics',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 12,
                            runSpacing: 12,
                            children: [
                              _metricCard(
                                  'Products (server)', data.productCount),
                              _metricCard('Open orders (server)', data.openOrders),
                              _metricCard('Paid orders (server)', data.paidOrders),
                              _metricCard(
                                  'Gross sales (server)', data.grossSalesKobo ~/ 100),
                            ],
                          ),
                        ],
                      ),
                    ),
            ),
          ),
          SliverToBoxAdapter(
            child: intelligence.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(40),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (error, __) => Padding(
                padding: const EdgeInsets.all(24),
                child: _InformationCard(
                  icon: Icons.cloud_off_outlined,
                  title: 'Dashboard data unavailable',
                  message: friendlyNetworkError(error),
                  actionLabel: 'Try again',
                  onAction: () => ref.invalidate(merchantIntelligenceProvider),
                ),
              ),
              data: (data) {
                if (data == null) {
                  return const Padding(
                    padding: EdgeInsets.all(24),
                    child: _InformationCard(
                      icon: Icons.storefront_outlined,
                      title: 'No store connected',
                      message: 'Create a merchant profile to get started.',
                    ),
                  );
                }
                return PaxiEntrance(
                  child: Column(
                    children: [
                      const SizedBox(height: 10),
                      _QuickActions(
                        data: data,
                        profile: profile,
                        verified: verified,
                        onNavigate: onNavigate,
                      ),
                      const SizedBox(height: 26),
                      _MetricsGrid(data: data),
                      const SizedBox(height: 26),
                      _StoreSnapshot(profile: profile, data: data),
                      const SizedBox(height: 26),
                      if (!verified) ...[
                        _PendingTasks(profile: profile),
                        const SizedBox(height: 26),
                      ],
                      _RevenueChart(data: data),
                      const SizedBox(height: 26),
                      _TopProducts(data: data),
                      const SizedBox(height: 26),
                      _RecentOrders(data: data, verified: verified),
                      const SizedBox(height: 26),
                      _CouponsCard(data: data),
                      const SizedBox(height: 26),
                      _ReferralCard(data: data),
                      const SizedBox(height: 32),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _DashboardSectionPlaceholder extends StatelessWidget {
  const _DashboardSectionPlaceholder();

  @override
  Widget build(BuildContext context) => const Center(
        child: Text('Dashboard section is not available in this build.'),
      );
}

class _MerchantHeader extends StatelessWidget {
  const _MerchantHeader({required this.profile});

  final MerchantProfile profile;

  @override
  Widget build(BuildContext context) {
    final title =
        profile.displayName.isEmpty ? profile.businessName : profile.displayName;
    final approved = profile.verificationStatus == VerificationStatus.approved;
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppTheme.primaryDeep, AppTheme.primary, AppTheme.primaryLight],
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
      ),
      padding: const EdgeInsets.fromLTRB(24, 18, 24, 30),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const PaxiLogo(compact: true),
              ),
              IconButton(
                tooltip: 'Onboarding',
                icon: const Icon(Icons.help_outline, color: Colors.white),
                onPressed: () => context.go('/merchant/onboarding'),
              ),
            ],
          ),
          const SizedBox(height: 22),
          Text(
            title,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 26,
              fontWeight: FontWeight.w800,
              color: Colors.white,
              letterSpacing: -0.8,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            '${profile.category.label} · ${profile.state}',
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Colors.white70,
            ),
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _HeaderChip(
                label: approved ? 'Verified' : _statusLabel(profile.verificationStatus),
                icon: approved ? Icons.verified : Icons.pending_actions,
              ),
              if (profile.deliveryEnabled)
                const _HeaderChip(
                    label: 'Delivery', icon: Icons.local_shipping_outlined),
              if (profile.pickupEnabled)
                const _HeaderChip(label: 'Pickup', icon: Icons.storefront),
            ],
          ),
          if (!approved) ...[
            const SizedBox(height: 18),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.12),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                children: [
                  const Icon(Icons.info_outline,
                      color: Colors.white, size: 20),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      'Your store goes live after verification. Finish onboarding to sell.',
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 12,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  TextButton(
                    style: TextButton.styleFrom(foregroundColor: Colors.white),
                    onPressed: () => context.go('/merchant/onboarding'),
                    child: const Text('Continue'),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _HeaderChip extends StatelessWidget {
  const _HeaderChip({required this.label, required this.icon});
  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.white.withOpacity(0.16),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: Colors.white),
            const SizedBox(width: 6),
            Text(
              label,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 11,
                color: Colors.white,
              ),
            ),
          ],
        ),
      );
}

class _VerificationCard extends StatelessWidget {
  const _VerificationCard({required this.profile});

  final MerchantProfile profile;

  @override
  Widget build(BuildContext context) {
    final status = profile.verificationStatus;
    if (status == VerificationStatus.approved) return const SizedBox.shrink();
    final hardBlocked = status == VerificationStatus.suspended ||
        status == VerificationStatus.expired;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.verified_user_outlined,
                      color: AppTheme.primary),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Verification: ${_statusLabel(status)}',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              const Text(
                'You cannot sell until manual KYC is approved. '
                'Product publishing and storefront actions stay locked.',
              ),
              const SizedBox(height: 8),
              Text(_taskHint(status)),
              const SizedBox(height: 14),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  ElevatedButton.icon(
                    onPressed: () => context.go(
                      '/merchant/kyc?merchantId=${profile.merchantId}',
                    ),
                    icon: const Icon(Icons.fact_check_outlined, size: 18),
                    label: Text(hardBlocked
                        ? 'Review verification details'
                        : status == VerificationStatus.draft
                            ? 'Open KYC application'
                            : 'Update KYC application'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => context.go('/merchant/onboarding'),
                    icon: const Icon(Icons.school_outlined, size: 18),
                    label: const Text('Onboarding guide'),
                  ),
                  if (hardBlocked)
                    OutlinedButton.icon(
                      onPressed: () => context.go('/support'),
                      icon: const Icon(Icons.support_agent_outlined, size: 18),
                      label: const Text('Contact support'),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

String _taskHint(VerificationStatus status) {
  switch (status) {
    case VerificationStatus.draft:
      return 'Next step: submit your business details and KYC application.';
    case VerificationStatus.submitted:
      return 'Submitted. A reviewer will respond; no further action is required yet.';
    case VerificationStatus.needsMoreInformation:
      return 'Correction requested: review the reviewer notes and resubmit.';
    case VerificationStatus.underReview:
      return 'Under manual review. Watch this space for a decision.';
    case VerificationStatus.rejected:
      return 'Rejected. Correct the information and submit a new application.';
    case VerificationStatus.suspended:
    case VerificationStatus.expired:
      return 'Access is restricted. Contact support before applying again.';
    case VerificationStatus.approved:
      return 'Verification complete.';
  }
}

String _statusLabel(VerificationStatus status) => switch (status) {
      VerificationStatus.draft => 'Draft',
      VerificationStatus.submitted => 'Submitted',
      VerificationStatus.needsMoreInformation => 'Needs more information',
      VerificationStatus.underReview => 'Under review',
      VerificationStatus.approved => 'Approved',
      VerificationStatus.rejected => 'Rejected',
      VerificationStatus.suspended => 'Suspended',
      VerificationStatus.expired => 'Expired',
    };

class _PendingTasks extends StatelessWidget {
  const _PendingTasks({required this.profile});

  final MerchantProfile profile;

  @override
  Widget build(BuildContext context) {
    final status = profile.verificationStatus;
    final tasks = <String>[_taskHint(status)];
    if (!profile.deliveryEnabled && !profile.pickupEnabled) {
      tasks.add('Enable delivery or pickup in Fulfilment before going live.');
    }
    return _Section(
      title: 'Pending tasks',
      subtitle: 'Shoppers cannot buy from this store until verification is approved.',
      child: Card(
        child: Column(
          children: [
            for (final task in tasks)
              ListTile(
                leading: const Icon(Icons.task_alt_outlined,
                    color: AppTheme.primary),
                title: Text(task, style: const TextStyle(fontSize: 12)),
              ),
          ],
        ),
      ),
    );
  }
}

class _QuickActions extends StatelessWidget {
  const _QuickActions({
    required this.data,
    required this.profile,
    required this.verified,
    required this.onNavigate,
  });

  final MerchantIntelligence data;
  final MerchantProfile profile;
  final bool verified;
  final ValueChanged<int> onNavigate;

  @override
  Widget build(BuildContext context) {
    final actions = <_ActionTile>[
      if (verified) ...[
        _ActionTile(
          icon: Icons.inventory_2_outlined,
          label: 'Products',
          onTap: () => onNavigate(2),
        ),
        _ActionTile(
          icon: Icons.move_to_inbox_outlined,
          label: 'Inventory',
          onTap: () => onNavigate(3),
        ),
        _ActionTile(
          icon: Icons.receipt_long_outlined,
          label: 'Orders',
          onTap: () => onNavigate(4),
        ),
      ] else ...[
        _ActionTile(
          icon: Icons.fact_check_outlined,
          label: 'Verification',
          onTap: () => context.go(
            '/merchant/kyc?merchantId=${profile.merchantId}',
          ),
        ),
        _ActionTile(
          icon: Icons.school_outlined,
          label: 'Onboarding',
          onTap: () => context.go('/merchant/onboarding'),
        ),
      ],
      _ActionTile(
        icon: Icons.local_shipping_outlined,
        label: 'Fulfilment',
        onTap: () => onNavigate(5),
      ),
      _ActionTile(
        icon: Icons.account_balance_wallet_outlined,
        label: 'Finance',
        onTap: () => context.go('/merchant/finance'),
      ),
      if (data.storeSlug != null && data.storeSlug!.isNotEmpty && verified)
        _ActionTile(
          icon: Icons.storefront_outlined,
          label: 'Storefront',
          onTap: () => context.go('/store/${data.storeSlug}'),
        ),
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final columns = constraints.maxWidth >= 600 ? 4 : 2;
          return GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: columns,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: columns == 4 ? 1.2 : 1.6,
            children: actions,
          );
        },
      ),
    );
  }
}

class _ActionTile extends StatelessWidget {
  const _ActionTile({
    required this.icon,
    required this.label,
    required this.onTap,
  });
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(18),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, color: AppTheme.primary, size: 24),
              const SizedBox(height: 10),
              Text(
                label,
                style: const TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      );
}

class _MetricsGrid extends StatelessWidget {
  const _MetricsGrid({required this.data});
  final MerchantIntelligence data;

  @override
  Widget build(BuildContext context) {
    final metrics = <_Metric>[
      _Metric('Sales', _money(data.totalSalesKobo),
          Icons.account_balance_wallet_outlined),
      _Metric('Orders', '${data.orderCount}', Icons.receipt_long_outlined),
      _Metric('In progress', '${data.pendingCount}', Icons.hourglass_empty),
      _Metric('Delivered', '${data.completedCount}', Icons.check_circle_outline),
      _Metric('Products', '${data.productCount}', Icons.inventory_2_outlined),
      _Metric(
        'Low stock',
        data.hasInventoryColumns ? '${data.lowStockCount}' : 'N/A',
        Icons.warning_amber_outlined,
      ),
    ];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final columns = constraints.maxWidth >= 640
              ? 3
              : constraints.maxWidth >= 420
                  ? 2
                  : 1;
          return GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: columns,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: columns == 1 ? 3 : 1.6,
            children: metrics
                .map(
                  (metric) => Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(metric.icon, size: 18, color: AppTheme.primary),
                          const SizedBox(height: 10),
                          Text(
                            metric.value,
                            style: const TextStyle(
                              fontFamily: 'Plus Jakarta Sans',
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.ink,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            metric.label,
                            style: const TextStyle(
                              fontFamily: 'Inter',
                              fontSize: 11,
                              color: Color(0xFF6B6480),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                )
                .toList(),
          );
        },
      ),
    );
  }
}

class _Metric {
  const _Metric(this.label, this.value, this.icon);
  final String label;
  final String value;
  final IconData icon;
}

Widget _metricCard(String label, int value) => SizedBox(
      width: 168,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label),
              const SizedBox(height: 8),
              Text(
                '$value',
                style: const TextStyle(
                    fontSize: 24, fontWeight: FontWeight.bold),
              ),
            ],
          ),
        ),
      ),
    );

class _StoreSnapshot extends StatelessWidget {
  const _StoreSnapshot({required this.profile, required this.data});

  final MerchantProfile profile;
  final MerchantIntelligence data;

  @override
  Widget build(BuildContext context) => _Section(
        title: 'Store snapshot',
        subtitle: 'Products and inventory summary from your own records',
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Wrap(
              spacing: 18,
              runSpacing: 12,
              children: [
                _snapshot('Products', '${data.productCount}'),
                _snapshot(
                  'Low stock',
                  data.hasInventoryColumns
                      ? '${data.lowStockCount}'
                      : 'Unavailable',
                ),
                _snapshot(
                  'Delivery',
                  profile.deliveryEnabled ? 'Enabled' : 'Disabled',
                ),
                _snapshot(
                  'Pickup',
                  profile.pickupEnabled ? 'Enabled' : 'Disabled',
                ),
              ],
            ),
          ),
        ),
      );

  Widget _snapshot(String label, String value) => SizedBox(
        width: 120,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              value,
              style: const TextStyle(
                fontFamily: 'Plus Jakarta Sans',
                fontSize: 17,
                fontWeight: FontWeight.w800,
                color: AppTheme.primaryDeep,
              ),
            ),
            Text(
              label,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 11,
                color: Color(0xFF6B6480),
              ),
            ),
          ],
        ),
      );
}

class _RevenueChart extends StatelessWidget {
  const _RevenueChart({required this.data});
  final MerchantIntelligence data;

  @override
  Widget build(BuildContext context) {
    final max = data.dailySales.fold<int>(
      0,
      (highest, day) => day.kobo > highest ? day.kobo : highest,
    );
    return _Section(
      title: 'Revenue trend',
      subtitle: 'Paid orders grouped by day (last 7 days)',
      child: max == 0
          ? const _InformationCard(
              icon: Icons.bar_chart_rounded,
              title: 'No paid orders in the last 7 days',
              message: 'Paid orders will appear here automatically.',
            )
          : SizedBox(
              height: 168,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: data.dailySales
                    .map(
                      (day) => Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.end,
                            children: [
                              Text(
                                day.kobo == 0 ? '' : _shortMoney(day.kobo),
                                style: const TextStyle(
                                  fontFamily: 'Inter',
                                  fontSize: 9,
                                  color: Color(0xFF6B6480),
                                ),
                              ),
                              const SizedBox(height: 6),
                              AnimatedContainer(
                                duration: AppTheme.slow,
                                curve: AppTheme.easing,
                                height: 12 + (day.kobo / max) * 100,
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    begin: Alignment.bottomCenter,
                                    end: Alignment.topCenter,
                                    colors: [
                                      AppTheme.primaryDeep,
                                      AppTheme.primaryLight,
                                    ],
                                  ),
                                  borderRadius: BorderRadius.circular(8),
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                _weekday(day.date),
                                style: const TextStyle(
                                  fontFamily: 'Inter',
                                  fontSize: 10,
                                  color: Color(0xFF6B6480),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    )
                    .toList(),
              ),
            ),
    );
  }
}

class _TopProducts extends StatelessWidget {
  const _TopProducts({required this.data});
  final MerchantIntelligence data;

  @override
  Widget build(BuildContext context) => _Section(
        title: 'Top products',
        subtitle: 'Based on units sold in your orders',
        child: data.topProducts.isEmpty
            ? const _InformationCard(
                icon: Icons.star_border,
                title: 'No sales data yet',
                message: 'Your best sellers will be listed here.',
              )
            : Column(
                children: data.topProducts
                    .map(
                      (product) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: CircleAvatar(
                          backgroundColor: AppTheme.softLavender,
                          child: Text(
                            '${product.units}',
                            style: const TextStyle(
                              fontFamily: 'Plus Jakarta Sans',
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.primary,
                            ),
                          ),
                        ),
                        title: Text(
                          product.name,
                          style: const TextStyle(
                            fontFamily: 'Plus Jakarta Sans',
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text('${_money(product.revenueKobo)} in sales'),
                      ),
                    )
                    .toList(),
              ),
      );
}

class _RecentOrders extends StatelessWidget {
  const _RecentOrders({required this.data, required this.verified});
  final MerchantIntelligence data;
  final bool verified;

  @override
  Widget build(BuildContext context) => _Section(
        title: 'Recent orders',
        subtitle: 'Newest orders first',
        action: verified ? 'Manage all' : null,
        onAction: verified
            ? () => context.go('/merchant/orders/manage')
            : null,
        child: data.recentOrders.isEmpty
            ? const _InformationCard(
                icon: Icons.receipt_long_outlined,
                title: 'No orders yet',
                message: 'Orders from your storefront will show up here.',
              )
            : Column(
                children: data.recentOrders
                    .map(
                      (order) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          order.reference.isEmpty ? 'Order' : order.reference,
                          style: const TextStyle(
                            fontFamily: 'Plus Jakarta Sans',
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          '${order.customerName} · ${_date(order.createdAt)}',
                        ),
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              _money(order.totalKobo),
                              style: const TextStyle(
                                fontFamily: 'Plus Jakarta Sans',
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                color: AppTheme.primary,
                              ),
                            ),
                            Text(
                              order.status.replaceAll('_', ' '),
                              style: const TextStyle(fontSize: 10),
                            ),
                          ],
                        ),
                      ),
                    )
                    .toList(),
              ),
      );
}

class _CouponsCard extends StatelessWidget {
  const _CouponsCard({required this.data});
  final MerchantIntelligence data;

  @override
  Widget build(BuildContext context) => _Section(
        title: 'Active coupons',
        subtitle: 'Promotions currently running',
        child: data.activeCoupons.isEmpty
            ? const _InformationCard(
                icon: Icons.local_offer_outlined,
                title: 'No active coupons',
                message:
                    'Create a promotion in your merchant console to see it here.',
              )
            : Column(
                children: data.activeCoupons
                    .map(
                      (coupon) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(
                          Icons.confirmation_number_outlined,
                          color: AppTheme.primary,
                        ),
                        title: Text(
                          coupon.code,
                          style: const TextStyle(
                            fontFamily: 'Plus Jakarta Sans',
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          '${coupon.name} · ${coupon.discountLabel} · ${coupon.usageCount} uses',
                        ),
                      ),
                    )
                    .toList(),
              ),
      );
}

class _ReferralCard extends StatelessWidget {
  const _ReferralCard({required this.data});
  final MerchantIntelligence data;

  @override
  Widget build(BuildContext context) => _Section(
        title: 'Referral performance',
        subtitle: 'Attributions linked to your campaigns',
        child: Row(
          children: [
            Expanded(child: _miniStat('Referrals', '${data.referralCount}')),
            const SizedBox(width: 12),
            Expanded(
              child: _miniStat(
                'Commission',
                _money(data.referralCommissionKobo),
              ),
            ),
          ],
        ),
      );

  Widget _miniStat(String label, String value) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.softLavender.withOpacity(0.55),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              value,
              style: const TextStyle(
                fontFamily: 'Plus Jakarta Sans',
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: AppTheme.primaryDeep,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 11,
                color: Color(0xFF6B6480),
              ),
            ),
          ],
        ),
      );
}

class _Section extends StatelessWidget {
  const _Section({
    required this.title,
    required this.child,
    this.subtitle,
    this.action,
    this.onAction,
  });

  final String title;
  final String? subtitle;
  final Widget child;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    title,
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                ),
                if (action != null)
                  TextButton(onPressed: onAction, child: Text(action!)),
              ],
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 2),
              Text(
                subtitle!,
                style: const TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: Color(0xFF6B6480),
                ),
              ),
            ],
            const SizedBox(height: 12),
            child,
          ],
        ),
      ),
    );
  }
}

class _InformationCard extends StatelessWidget {
  const _InformationCard({
    required this.icon,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 20),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppTheme.softLavender),
        ),
        child: Column(
          children: [
            Icon(icon, size: 30, color: AppTheme.primaryLight),
            const SizedBox(height: 12),
            Text(title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 12,
                color: Color(0xFF6B6480),
              ),
            ),
            if (actionLabel != null) ...[
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: onAction,
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: Text(actionLabel!),
              ),
            ],
          ],
        ),
      );
}

// ---------------------------------------------------------------------------
// Persistent navigation destinations
// ---------------------------------------------------------------------------

class _StoreSection extends ConsumerWidget {
  const _StoreSection({required this.profile, required this.verified});

  final MerchantProfile profile;
  final bool verified;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final storeSlug =
        ref.watch(merchantIntelligenceProvider).valueOrNull?.storeSlug ?? '';
    final title =
        profile.displayName.isEmpty ? profile.businessName : profile.displayName;
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        _Section(
          title: title,
          subtitle: '${profile.category.label} · ${profile.state}, ${profile.lga}',
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _row('Verification', _statusLabel(profile.verificationStatus)),
                  _row('Business phone', profile.businessPhone),
                  _row('Business address', profile.businessAddress),
                  _row('Delivery', profile.deliveryEnabled ? 'Enabled' : 'Disabled'),
                  _row('Pickup', profile.pickupEnabled ? 'Enabled' : 'Disabled'),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            FilledButton.icon(
              onPressed: () => context.go('/merchant/profile'),
              icon: const Icon(Icons.edit_outlined, size: 18),
              label: const Text('Edit store profile'),
            ),
            OutlinedButton.icon(
              onPressed: () => context.go('/merchant/fulfilment'),
              icon: const Icon(Icons.local_shipping_outlined, size: 18),
              label: const Text('Delivery & pickup'),
            ),
            if (verified && storeSlug.isNotEmpty)
              OutlinedButton.icon(
                onPressed: () => context.go('/store/$storeSlug'),
                icon: const Icon(Icons.storefront_outlined, size: 18),
                label: const Text('View storefront'),
              ),
          ],
        ),
        const SizedBox(height: 18),
        const _InformationCard(
          icon: Icons.info_outline,
          title: 'Store editing in this build',
          message: 'Profile, fulfilment and storefront preview use the existing '
              'pages. Advanced theme and branding editors are not available '
              'in this build.',
        ),
      ],
    );
  }

  Widget _row(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 140,
              child: Text(label,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480))),
            ),
            Expanded(
              child: Text(
                value.isEmpty ? '—' : value,
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              ),
            ),
          ],
        ),
      );

}

class _ProductsSection extends ConsumerWidget {
  const _ProductsSection({required this.verified});

  final bool verified;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final products = ref.watch(merchantProductRecordsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(merchantProductRecordsProvider.future),
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (verified)
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton.icon(
                onPressed: () => context.go('/merchant/products'),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Open product manager'),
              ),
            )
          else
            const _InformationCard(
              icon: Icons.lock_outline,
              title: 'Products unlock after verification',
              message: 'Publishing products requires an approved merchant account.',
            ),
          const SizedBox(height: 18),
          products.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (error, __) => _InformationCard(
              icon: Icons.cloud_off_outlined,
              title: 'Products unavailable',
              message: friendlyNetworkError(error),
              actionLabel: 'Try again',
              onAction: () =>
                  ref.invalidate(merchantProductRecordsProvider),
            ),
            data: (items) {
              final active = items.where((item) => item.product.isActive).length;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _Section(
                    title: 'Products',
                    subtitle: '$active active · ${items.length} total',
                    child: items.isEmpty
                        ? const _InformationCard(
                            icon: Icons.inventory_2_outlined,
                            title: 'No products yet',
                            message: 'Add a product after verification is approved.',
                          )
                        : Card(
                            child: Column(
                              children: [
                                for (final item in items.take(10))
                                  ListTile(
                                    title: Text(item.product.name),
                                    subtitle: Text(
                                      '${_money(item.product.effectivePriceKobo)} · '
                                      '${item.available} available',
                                    ),
                                    trailing: Text(
                                      item.product.isActive ? 'Active' : 'Archived',
                                      style: const TextStyle(fontSize: 11),
                                    ),
                                  ),
                                if (items.length > 10)
                                  const Padding(
                                    padding: EdgeInsets.all(12),
                                    child: Text(
                                      'Showing 10 most recent. Open the product '
                                      'manager for the full list.',
                                      style: TextStyle(fontSize: 11),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                  ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

class _InventorySection extends ConsumerWidget {
  const _InventorySection({required this.verified});

  final bool verified;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final inventory = ref.watch(merchantInventoryProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(merchantInventoryProvider.future),
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (verified)
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton.icon(
                onPressed: () => context.go('/merchant/inventory'),
                icon: const Icon(Icons.edit_outlined, size: 18),
                label: const Text('Open inventory manager'),
              ),
            )
          else
            const _InformationCard(
              icon: Icons.lock_outline,
              title: 'Stock editing unlocks after verification',
              message: 'Read-only stock information is shown below.',
            ),
          const SizedBox(height: 18),
          inventory.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (error, __) => _InformationCard(
              icon: Icons.cloud_off_outlined,
              title: 'Inventory unavailable',
              message: friendlyNetworkError(error),
              actionLabel: 'Try again',
              onAction: () => ref.invalidate(merchantInventoryProvider),
            ),
            data: (data) {
              if (!data.hasColumns) {
                return const _InformationCard(
                  icon: Icons.inventory_2_outlined,
                  title: 'Stock tracking not enabled',
                  message: 'Stock columns are not available for this deployment. '
                      'No quantities are shown.',
                );
              }
              final low = data.rows.where((row) => row.isLow).length;
              return _Section(
                title: 'Inventory summary',
                subtitle: 'From your own product and order records',
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Wrap(
                      spacing: 24,
                      runSpacing: 12,
                      children: [
                        _snapshot('Products', '${data.rows.length}'),
                        _snapshot('Low stock', '$low'),
                        _snapshot(
                          'Reserved',
                          '${data.rows.fold<int>(0, (sum, row) => sum + row.reservedQuantity)}',
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _snapshot(String label, String value) => SizedBox(
        width: 120,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value,
                style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primaryDeep)),
            Text(label,
                style: const TextStyle(fontSize: 11, color: Color(0xFF6B6480))),
          ],
        ),
      );
}

class _OrdersSection extends ConsumerWidget {
  const _OrdersSection({required this.verified});

  final bool verified;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final intelligence = ref.watch(merchantIntelligenceProvider);
    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(merchantIntelligenceProvider);
        await ref.read(merchantIntelligenceProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.only(top: 20, bottom: 32),
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: verified
                ? FilledButton.icon(
                    onPressed: () => context.go('/merchant/orders/manage'),
                    icon: const Icon(Icons.receipt_long_outlined, size: 18),
                    label: const Text('Manage orders'),
                  )
                : const _InformationCard(
                    icon: Icons.lock_outline,
                    title: 'Order management unlocks after verification',
                    message: 'Recent order history is read-only for now.',
                  ),
          ),
          const SizedBox(height: 18),
          intelligence.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (error, __) => Padding(
              padding: const EdgeInsets.all(24),
              child: _InformationCard(
                icon: Icons.cloud_off_outlined,
                title: 'Orders unavailable',
                message: friendlyNetworkError(error),
                actionLabel: 'Try again',
                onAction: () => ref.invalidate(merchantIntelligenceProvider),
              ),
            ),
            data: (data) => data == null
                ? const Padding(
                    padding: EdgeInsets.all(24),
                    child: _InformationCard(
                      icon: Icons.storefront_outlined,
                      title: 'No store connected',
                      message: 'Create a merchant profile to get started.',
                    ),
                  )
                : _RecentOrders(data: data, verified: verified),
          ),
        ],
      ),
    );
  }
}

class _FulfilmentSection extends StatelessWidget {
  const _FulfilmentSection({required this.profile});

  final MerchantProfile profile;

  @override
  Widget build(BuildContext context) => ListView(
        padding: const EdgeInsets.all(20),
        children: [
          _Section(
            title: 'Delivery & pickup',
            subtitle: 'These terms are shown to customers at checkout',
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _row('Delivery', profile.deliveryEnabled ? 'Enabled' : 'Disabled'),
                    if (profile.deliveryEnabled) ...[
                      _row('Delivery fee', _money(profile.defaultDeliveryFeeKobo)),
                      _row('Delivery terms', profile.deliveryTerms),
                    ],
                    _row('Pickup', profile.pickupEnabled ? 'Enabled' : 'Disabled'),
                    if (profile.pickupEnabled)
                      _row('Pickup instructions', profile.pickupInstructions),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 18),
          Align(
            alignment: Alignment.centerLeft,
            child: FilledButton.icon(
              onPressed: () => context.go('/merchant/fulfilment'),
              icon: const Icon(Icons.edit_outlined, size: 18),
              label: const Text('Edit delivery & pickup'),
            ),
          ),
        ],
      );

  Widget _row(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 150,
              child: Text(label,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480))),
            ),
            Expanded(
              child: Text(
                value.isEmpty ? '—' : value,
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              ),
            ),
          ],
        ),
      );
}

class _CouponsReferralsSection extends ConsumerWidget {
  const _CouponsReferralsSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final intelligence = ref.watch(merchantIntelligenceProvider);
    return ListView(
      padding: const EdgeInsets.only(top: 20, bottom: 32),
      children: [
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 20),
          child: _InformationCard(
            icon: Icons.info_outline,
            title: 'Coupon and referral editing is not available in this build',
            message: 'Active coupons and referral attributions are shown '
                'read-only below. No creation or payout action is offered here.',
          ),
        ),
        const SizedBox(height: 18),
        intelligence.when(
          loading: () => const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          ),
          error: (error, __) => Padding(
            padding: const EdgeInsets.all(24),
            child: _InformationCard(
              icon: Icons.cloud_off_outlined,
              title: 'Data unavailable',
              message: friendlyNetworkError(error),
              actionLabel: 'Try again',
              onAction: () => ref.invalidate(merchantIntelligenceProvider),
            ),
          ),
          data: (data) => data == null
              ? const Padding(
                  padding: EdgeInsets.all(24),
                  child: _InformationCard(
                    icon: Icons.storefront_outlined,
                    title: 'No store connected',
                    message: 'Create a merchant profile to get started.',
                  ),
                )
              : Column(
                  children: [
                    _CouponsCard(data: data),
                    const SizedBox(height: 26),
                    _ReferralCard(data: data),
                  ],
                ),
        ),
      ],
    );
  }
}

class _AnalyticsSection extends ConsumerWidget {
  const _AnalyticsSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final intelligence = ref.watch(merchantIntelligenceProvider);
    return ListView(
      padding: const EdgeInsets.only(top: 20, bottom: 32),
      children: [
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 20),
          child: _InformationCard(
            icon: Icons.info_outline,
            title: 'Detailed analytics export is not available in this build',
            message: 'Revenue, order and product figures below come from your '
                'own stored records. No dates or figures are extrapolated.',
          ),
        ),
        const SizedBox(height: 18),
        intelligence.when(
          loading: () => const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          ),
          error: (error, __) => Padding(
            padding: const EdgeInsets.all(24),
            child: _InformationCard(
              icon: Icons.cloud_off_outlined,
              title: 'Analytics unavailable',
              message: friendlyNetworkError(error),
              actionLabel: 'Try again',
              onAction: () => ref.invalidate(merchantIntelligenceProvider),
            ),
          ),
          data: (data) => data == null
              ? const Padding(
                  padding: EdgeInsets.all(24),
                  child: _InformationCard(
                    icon: Icons.storefront_outlined,
                    title: 'No store connected',
                    message: 'Create a merchant profile to get started.',
                  ),
                )
              : Column(
                  children: [
                    _MetricsGrid(data: data),
                    const SizedBox(height: 26),
                    _RevenueChart(data: data),
                    const SizedBox(height: 26),
                    _TopProducts(data: data),
                  ],
                ),
        ),
      ],
    );
  }
}

class _SettingsSection extends StatelessWidget {
  const _SettingsSection({required this.profile});

  final MerchantProfile profile;

  @override
  Widget build(BuildContext context) => ListView(
        padding: const EdgeInsets.all(20),
        children: [
          _Section(
            title: 'Store settings',
            subtitle: 'Account and verification settings for this store',
            child: Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.storefront_outlined),
                    title: const Text('Store profile'),
                    subtitle: const Text('Business details and category'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go('/merchant/profile'),
                  ),
                  ListTile(
                    leading: const Icon(Icons.fact_check_outlined),
                    title: const Text('Manual verification'),
                    subtitle: Text(_statusLabel(profile.verificationStatus)),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go(
                      '/merchant/kyc?merchantId=${profile.merchantId}',
                    ),
                  ),
                  ListTile(
                    leading: const Icon(Icons.local_shipping_outlined),
                    title: const Text('Delivery & pickup'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go('/merchant/fulfilment'),
                  ),
                  ListTile(
                    leading: const Icon(Icons.school_outlined),
                    title: const Text('Onboarding guide'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go('/merchant/onboarding'),
                  ),
                  ListTile(
                    leading: const Icon(Icons.support_agent_outlined),
                    title: const Text('Support'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go('/support'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 18),
          const _InformationCard(
            icon: Icons.info_outline,
            title: 'Account security settings are not available in this build',
            message: 'Password, MFA and session controls are handled by the '
                'main account page and the backend.',
          ),
        ],
      );
}

String _money(int kobo) => '₦${(kobo / 100).toStringAsFixed(2)}';

String _shortMoney(int kobo) {
  final naira = kobo / 100;
  if (naira >= 1000) return '₦${(naira / 1000).toStringAsFixed(1)}k';
  return '₦${naira.round()}';
}

String _weekday(DateTime date) => const [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
][date.weekday - 1];

String _date(DateTime value) =>
    '${value.day}/${value.month}/${value.year.toString().padLeft(4, '0')}';
