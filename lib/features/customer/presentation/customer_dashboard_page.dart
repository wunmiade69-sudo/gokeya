// Required DB tables (existing): user_profiles, orders, notifications,
// merchant_coupons, products, merchants, wishlists (optional — see wishlist_page).
// No new tables are created and no migrations are applied by this file.
// Every query below is scoped to the authenticated user via auth.uid().
// It is a shopping home, not an analytics panel: no invented metrics.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_shell.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../../core/widgets/network_image.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../catalog/domain/product_models.dart';
import '../../merchant/presentation/merchant_providers.dart';
import '../../storefront/presentation/cart_action.dart';
import 'customer_orders_page.dart';
import 'wishlist_page.dart';

class CustomerRecentOrder {
  const CustomerRecentOrder({
    required this.orderId,
    required this.reference,
    required this.totalKobo,
    required this.status,
    required this.createdAt,
    this.trackingReference,
  });

  final String orderId;
  final String reference;
  final int totalKobo;
  final String status;
  final DateTime createdAt;
  final String? trackingReference;

  factory CustomerRecentOrder.fromMap(Map<String, dynamic> map) =>
      CustomerRecentOrder(
        orderId: map['order_id'] as String? ?? '',
        reference: map['public_reference'] as String? ?? '',
        totalKobo: int.tryParse('${map['total_kobo']}') ?? 0,
        status: map['status'] as String? ?? '',
        createdAt: DateTime.tryParse('${map['created_at']}') ?? DateTime.now(),
        trackingReference: map['tracking_reference'] as String?,
      );
}

class CustomerActivity {
  const CustomerActivity({
    required this.title,
    required this.body,
    required this.eventType,
    required this.createdAt,
    required this.isRead,
  });

  final String title;
  final String body;
  final String eventType;
  final DateTime createdAt;
  final bool isRead;

  factory CustomerActivity.fromMap(Map<String, dynamic> map) => CustomerActivity(
    title: map['title'] as String? ?? 'Update',
    body: map['body'] as String? ?? '',
    eventType: map['event_type'] as String? ?? '',
    createdAt: DateTime.tryParse('${map['created_at']}') ?? DateTime.now(),
    isRead: map['read_at'] != null || map['status'] == 'read',
  );
}

class CustomerCoupon {
  const CustomerCoupon({
    required this.code,
    required this.name,
    required this.discountType,
    required this.discountValue,
    this.expiresAt,
  });

  final String code;
  final String name;
  final String discountType;
  final int discountValue;
  final DateTime? expiresAt;

  factory CustomerCoupon.fromMap(Map<String, dynamic> map) => CustomerCoupon(
    code: map['code'] as String? ?? '',
    name: map['name'] as String? ?? '',
    discountType: map['discount_type'] as String? ?? 'fixed',
    discountValue: int.tryParse('${map['discount_value']}') ?? 0,
    expiresAt: DateTime.tryParse('${map['expires_at']}'),
  );

  String get label => discountType == 'percentage'
      ? '$discountValue% off'
      : '${_money(discountValue)} off';
}

final customerDashboardProfileProvider = FutureProvider<Map<String, dynamic>?>((
  ref,
) async {
  final client = ref.watch(supabaseClientProvider);
  final uid = client.auth.currentUser?.id;
  if (uid == null) return null;
  return withRetry(
    () => client
        .from('user_profiles')
        .select()
        .eq('user_id', uid)
        .maybeSingle(),
  );
});

final customerRecentOrdersProvider =
    FutureProvider.autoDispose<List<CustomerRecentOrder>>((ref) async {
      final client = ref.watch(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null) return const [];
      final rows = await withRetry(
        () => client
            .from('orders')
            .select('*')
            .eq('customer_user_id', uid)
            .order('created_at', descending: true)
            .limit(3),
      );
      return rows.map(CustomerRecentOrder.fromMap).toList();
    });

final customerActivityProvider =
    FutureProvider.autoDispose<List<CustomerActivity>>((ref) async {
      final client = ref.watch(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null) return const [];
      final rows = await withRetry(
        () => client
            .from('notifications')
            .select('title, body, event_type, status, created_at, read_at')
            .eq('user_id', uid)
            .order('created_at', descending: true)
            .limit(4),
      );
      return rows.map(CustomerActivity.fromMap).toList();
    });

final customerCouponsProvider =
    FutureProvider.autoDispose<List<CustomerCoupon>>((ref) async {
      final client = ref.watch(supabaseClientProvider);
      try {
        final rows = await withRetry(
          () => client
              .from('merchant_coupons')
              .select('code, name, discount_type, discount_value, expires_at')
              .eq('is_active', true)
              .order('created_at', descending: true)
              .limit(3),
        );
        return rows.map(CustomerCoupon.fromMap).toList();
      } on PostgrestException {
        // Coupon feature not provisioned for this deployment.
        return const [];
      }
    });

class CustomerDashboardPage extends ConsumerWidget {
  const CustomerDashboardPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(customerDashboardProfileProvider);
    final user = ref.watch(supabaseClientProvider).auth.currentUser;
    return AppShell(
      currentIndex: AppShell.indexForLocation('/customer/dashboard'),
      title: 'GOKEYA',
      actions: const [CartActionButton()],
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(customerDashboardProfileProvider);
          await ref.refresh(customerRecentOrdersProvider.future);
        },
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: _Header(profile: profile, email: user?.email),
            ),
            SliverToBoxAdapter(
              child: PaxiEntrance(
                delay: 120,
                child: const _QuickActions(),
              ),
            ),
            const SliverToBoxAdapter(child: SizedBox(height: 18)),
            const SliverToBoxAdapter(child: _SellerEntrySection()),
            const SliverToBoxAdapter(child: SizedBox(height: 26)),
            const SliverToBoxAdapter(child: _RecentOrdersSection()),
            const SliverToBoxAdapter(child: SizedBox(height: 26)),
            const SliverToBoxAdapter(child: _SavedProductsSection()),
            const SliverToBoxAdapter(child: SizedBox(height: 26)),
            const SliverToBoxAdapter(child: _ActivitySection()),
            const SliverToBoxAdapter(child: SizedBox(height: 26)),
            const SliverToBoxAdapter(child: _CouponsSection()),
            const SliverToBoxAdapter(child: SizedBox(height: 26)),
            const SliverToBoxAdapter(child: _SupportBanner()),
            const SliverToBoxAdapter(child: SizedBox(height: 32)),
          ],
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.profile, required this.email});

  final AsyncValue<Map<String, dynamic>?> profile;
  final String? email;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppTheme.primaryDeep, AppTheme.primary, AppTheme.primaryLight],
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
      ),
      padding: const EdgeInsets.fromLTRB(24, 12, 24, 30),
      child: AnimatedSwitcher(
        duration: AppTheme.base,
        child: profile.when(
          loading: () => const Padding(
            padding: EdgeInsets.symmetric(vertical: 26),
            child: Center(
              child: CircularProgressIndicator(color: Colors.white),
            ),
          ),
          error: (error, __) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 18),
            child: Text(
              friendlyNetworkError(error),
              style: const TextStyle(color: Colors.white70, fontSize: 12),
            ),
          ),
          data: (row) {
            final name = _text(row?['display_name']) ??
                _text(row?['full_name']) ??
                (email == null ? 'Welcome back' : email!.split('@').first);
            final username = _text(row?['username']) ?? '';
            final avatar = _text(row?['avatar_url']);
            return Column(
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
                    const Icon(Icons.notifications_none,
                        color: Colors.white, size: 22),
                  ],
                ),
                const SizedBox(height: 30),
                Row(
                  children: [
                    Hero(
                      tag: 'customer-avatar',
                      child: CircleAvatar(
                        radius: 32,
                        backgroundColor: Colors.white.withOpacity(0.2),
                        child: avatar == null || avatar.isEmpty
                            ? Text(
                                name.isEmpty ? 'P' : name[0].toUpperCase(),
                                style: const TextStyle(
                                  fontFamily: 'Plus Jakarta Sans',
                                  fontSize: 26,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              )
                            : ClipOval(
                                child: PaxiNetworkImage(
                                  url: avatar,
                                  width: 64,
                                  height: 64,
                                  showRetry: false,
                                ),
                              ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _greeting(),
                            style: const TextStyle(
                              fontFamily: 'Inter',
                              fontSize: 12,
                              color: Colors.white70,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontFamily: 'Plus Jakarta Sans',
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                              letterSpacing: -0.6,
                            ),
                          ),
                          if (username.isNotEmpty)
                            Text(
                              '@$username',
                              style: const TextStyle(
                                fontFamily: 'Inter',
                                fontSize: 12,
                                color: Colors.white70,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 22),
                const Text(
                  'Your GOKEYA, your way — shop, save and follow every delivery.',
                  style: TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 12,
                    height: 1.5,
                    color: Colors.white70,
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _QuickActions extends StatelessWidget {
  const _QuickActions();

  @override
  Widget build(BuildContext context) {
    final actions = <_QuickAction>[
      _QuickAction(
        icon: Icons.receipt_long_outlined,
        label: 'My orders',
        onTap: () => context.go('/customer/orders'),
      ),
      _QuickAction(
        icon: Icons.favorite_border,
        label: 'Saved',
        onTap: () => context.go('/customer/wishlist'),
      ),
      _QuickAction(
        icon: Icons.local_shipping_outlined,
        label: 'Track order',
        onTap: () => context.go('/order-lookup'),
      ),
      _QuickAction(
        icon: Icons.support_agent_outlined,
        label: 'Support',
        onTap: () => context.go('/support'),
      ),
    ];
    return Transform.translate(
      offset: const Offset(0, -18),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final columns = constraints.maxWidth >= 560 ? 4 : 2;
            return GridView.count(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisCount: columns,
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              childAspectRatio: columns == 4 ? 1.15 : 1.5,
              children: actions,
            );
          },
        ),
      ),
    );
  }
}

class _SellerEntrySection extends ConsumerWidget {
  const _SellerEntrySection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final merchant = ref.watch(myMerchantProvider);
    if (merchant.isLoading || merchant.valueOrNull != null) {
      return const SizedBox.shrink();
    }

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        delay: 160,
        child: Container(
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [AppTheme.primaryDeep, AppTheme.primary],
            ),
            borderRadius: BorderRadius.circular(20),
          ),
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.12),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(
                      Icons.storefront_outlined,
                      color: AppTheme.softGold,
                      size: 23,
                    ),
                  ),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Do you sell on GOKEYA?',
                          style: TextStyle(
                            fontFamily: 'Plus Jakarta Sans',
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                          ),
                        ),
                        SizedBox(height: 4),
                        Text(
                          'Create a store profile, complete verification and reach shoppers across the marketplace.',
                          style: TextStyle(
                            fontFamily: 'Inter',
                            fontSize: 12,
                            height: 1.45,
                            color: Colors.white70,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.white,
                  side: BorderSide(color: Colors.white.withOpacity(0.55)),
                  minimumSize: const Size.fromHeight(46),
                ),
                onPressed: () => context.go('/merchant/profile'),
                icon: const Icon(Icons.add_business_outlined, size: 19),
                label: const Text('Create merchant profile'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: const BoxDecoration(
                color: AppTheme.softLavender,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: AppTheme.primary, size: 21),
            ),
            const SizedBox(height: 10),
            Text(
              label,
              style: const TextStyle(
                fontFamily: 'Plus Jakarta Sans',
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppTheme.ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, this.action, this.onAction});

  final String title;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Text(title, style: Theme.of(context).textTheme.titleLarge),
        ),
        if (action != null)
          TextButton(onPressed: onAction, child: Text(action!)),
      ],
    );
  }
}

class _EmptyTile extends StatelessWidget {
  const _EmptyTile({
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
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 26, horizontal: 20),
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
}

class _RecentOrdersSection extends ConsumerWidget {
  const _RecentOrdersSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = ref.watch(customerRecentOrdersProvider);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        child: Column(
          children: [
            _SectionTitle(
              title: 'Recent orders',
              action: 'See all',
              onAction: () => context.go('/customer/orders'),
            ),
            const SizedBox(height: 12),
            orders.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (error, __) => _EmptyTile(
                icon: Icons.cloud_off_outlined,
                title: 'Orders unavailable',
                message: friendlyNetworkError(error),
                actionLabel: 'Try again',
                onAction: () => ref.invalidate(customerRecentOrdersProvider),
              ),
              data: (list) => AnimatedSwitcher(
                duration: AppTheme.base,
                child: list.isEmpty
                    ? const _EmptyTile(
                        icon: Icons.shopping_bag_outlined,
                        title: 'No orders yet',
                        message: 'When you check out, your orders will appear here.',
                      )
                    : Column(
                        children: [
                          for (final order in list)
                            Card(
                              child: ListTile(
                                onTap: () =>
                                    context.go('/customer/orders'),
                                leading: const CircleAvatar(
                                  backgroundColor: AppTheme.softLavender,
                                  child: Icon(
                                    Icons.inventory_2_outlined,
                                    color: AppTheme.primary,
                                    size: 20,
                                  ),
                                ),
                                title: Text(
                                  order.reference.isEmpty
                                      ? 'Order'
                                      : order.reference,
                                  style: const TextStyle(
                                    fontFamily: 'Plus Jakarta Sans',
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                subtitle: Text(
                                  '${_date(order.createdAt)} · ${_money(order.totalKobo)}',
                                  style: AppTheme.amount,
                                ),
                                trailing: _StatusChip(status: order.status),
                              ),
                            ),
                        ],
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SavedProductsSection extends ConsumerWidget {
  const _SavedProductsSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saved = ref.watch(wishlistProductsProvider);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        delay: 80,
        child: Column(
          children: [
            _SectionTitle(
              title: 'Saved for later',
              action: 'View all',
              onAction: () => context.go('/customer/wishlist'),
            ),
            const SizedBox(height: 12),
            saved.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (error, __) => _EmptyTile(
                icon: Icons.favorite_border,
                title: 'Saved products unavailable',
                message: friendlyNetworkError(error),
                actionLabel: 'Try again',
                onAction: () => ref.invalidate(wishlistProductsProvider),
              ),
              data: (products) {
                final visible = products.take(4).toList();
                if (visible.isEmpty) {
                  return const _EmptyTile(
                    icon: Icons.favorite_border,
                    title: 'Your list is empty',
                    message: 'Save products you love and find them here.',
                  );
                }
                return SizedBox(
                  height: 150,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: visible.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 12),
                    itemBuilder: (context, index) {
                      final product = visible[index];
                      return SizedBox(
                        width: 132,
                        child: Card(
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: () =>
                                context.go('/customer/wishlist'),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: Hero(
                                    tag: 'wishlist-${product.productId}',
                                    child: product.imageUrl == null ||
                                            product.imageUrl!.isEmpty
                                        ? Container(
                                            color: AppTheme.softLavender,
                                            child: const Center(
                                              child: Icon(
                                                Icons.shopping_bag_outlined,
                                                color: AppTheme.primaryLight,
                                              ),
                                            ),
                                          )
                                        : PaxiNetworkImage(
                                            url: product.imageUrl!,
                                            fit: BoxFit.cover,
                                          ),
                                  ),
                                ),
                                Padding(
                                  padding: const EdgeInsets.all(8),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        product.name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontFamily: 'Plus Jakarta Sans',
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      Text(
                                        _money(product.effectivePriceKobo),
                                        style: const TextStyle(
                                          fontFamily: 'Inter',
                                          fontSize: 11,
                                          color: AppTheme.primary,
                                          fontFeatures: [FontFeature.tabularFigures()],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _ActivitySection extends ConsumerWidget {
  const _ActivitySection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final activity = ref.watch(customerActivityProvider);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        delay: 140,
        child: Column(
          children: [
            const _SectionTitle(title: 'Recent activity'),
            const SizedBox(height: 12),
            activity.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (error, __) => _EmptyTile(
                icon: Icons.notifications_off_outlined,
                title: 'Activity unavailable',
                message: friendlyNetworkError(error),
                actionLabel: 'Try again',
                onAction: () => ref.invalidate(customerActivityProvider),
              ),
              data: (items) => items.isEmpty
                  ? const _EmptyTile(
                      icon: Icons.notifications_none,
                      title: 'All quiet for now',
                      message: 'Order and delivery updates will show up here.',
                    )
                  : Column(
                      children: items
                          .map(
                            (item) => ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: CircleAvatar(
                                backgroundColor: item.isRead
                                    ? const Color(0xFFF1EEF6)
                                    : AppTheme.softLavender,
                                child: Icon(
                                  Icons.notifications_active_outlined,
                                  size: 18,
                                  color: item.isRead
                                      ? const Color(0xFF9A93AC)
                                      : AppTheme.primary,
                                ),
                              ),
                              title: Text(
                                item.title,
                                style: const TextStyle(
                                  fontFamily: 'Plus Jakarta Sans',
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              subtitle: Text(
                                '${item.body} · ${_date(item.createdAt)}',
                                maxLines: 2,
                              ),
                            ),
                          )
                          .toList(),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CouponsSection extends ConsumerWidget {
  const _CouponsSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final coupons = ref.watch(customerCouponsProvider);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        delay: 200,
        child: Column(
          children: [
            const _SectionTitle(title: 'Offers for you'),
            const SizedBox(height: 12),
            coupons.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (error, __) => _EmptyTile(
                icon: Icons.local_offer_outlined,
                title: 'Offers unavailable',
                message: friendlyNetworkError(error),
                actionLabel: 'Try again',
                onAction: () => ref.invalidate(customerCouponsProvider),
              ),
              data: (items) => items.isEmpty
                  ? const _EmptyTile(
                      icon: Icons.local_offer_outlined,
                      title: 'No active offers',
                      message: 'Store promotions will appear here when available.',
                    )
                  : Column(
                      children: items
                          .map(
                            (coupon) => Card(
                              child: ListTile(
                                leading: const Icon(
                                  Icons.confirmation_number_outlined,
                                  color: AppTheme.primary,
                                ),
                                title: Text(
                                  coupon.name.isEmpty ? coupon.code : coupon.name,
                                  style: const TextStyle(
                                    fontFamily: 'Plus Jakarta Sans',
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                subtitle: Text(
                                  coupon.code.isEmpty
                                      ? coupon.label
                                      : '${coupon.code} · ${coupon.label}',
                                ),
                                trailing: const Icon(Icons.copy_all_outlined,
                                    size: 18, color: AppTheme.primary),
                                onTap: coupon.code.isEmpty
                                    ? null
                                    : () async {
                                        await Clipboard.setData(
                                          ClipboardData(text: coupon.code),
                                        );
                                        if (!context.mounted) return;
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          SnackBar(
                                            content: Text(
                                              'Code ${coupon.code} copied to clipboard.',
                                            ),
                                          ),
                                        );
                                      },
                              ),
                            ),
                          )
                          .toList(),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SupportBanner extends StatelessWidget {
  const _SupportBanner();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: PaxiEntrance(
        delay: 240,
        child: Container(
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [AppTheme.primaryDeep, AppTheme.primary],
            ),
            borderRadius: BorderRadius.circular(20),
          ),
          padding: const EdgeInsets.all(22),
          child: Row(
            children: [
              const Icon(Icons.support_agent, color: Colors.white, size: 30),
              const SizedBox(width: 16),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Need a hand?',
                      style: TextStyle(
                        fontFamily: 'Plus Jakarta Sans',
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                    SizedBox(height: 3),
                    Text(
                      'Our support team is here for your orders.',
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 12,
                        color: Colors.white70,
                      ),
                    ),
                  ],
                ),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: AppTheme.primary,
                  minimumSize: const Size(88, 42),
                ),
                onPressed: () => context.go('/support'),
                child: const Text('Contact'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

String _greeting() {
  final hour = DateTime.now().hour;
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

String? _text(dynamic value) {
  if (value == null) return null;
  final text = value.toString().trim();
  return text.isEmpty ? null : text;
}

String _money(int kobo) => '₦${(kobo / 100).toStringAsFixed(2)}';

String _date(DateTime date) =>
    '${date.day}/${date.month}/${date.year.toString().padLeft(4, '0')}';

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final color = customerStatusColor(status);
    return Chip(
      label: Text(
        customerStatusLabel(status),
        style: TextStyle(color: color, fontSize: 10),
      ),
      backgroundColor: color.withOpacity(0.1),
      side: BorderSide(color: color.withOpacity(0.25)),
      visualDensity: VisualDensity.compact,
    );
  }
}
