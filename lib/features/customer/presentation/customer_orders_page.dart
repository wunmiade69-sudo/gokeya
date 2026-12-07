// Required DB tables (existing): orders, order_items, merchants (store name).
// No migrations are applied by this file.
// Queries are scoped to the signed-in customer via orders.customer_user_id = auth.uid().
// Only statuses present in the orders table are shown; labels below are display
// names for the actual database values, never invented statuses.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_shell.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../storefront/presentation/cart_action.dart';

class CustomerOrderLine {
  const CustomerOrderLine({
    required this.productName,
    required this.quantity,
    required this.lineTotalKobo,
  });

  final String productName;
  final int quantity;
  final int lineTotalKobo;

  factory CustomerOrderLine.fromMap(Map<String, dynamic> map) =>
      CustomerOrderLine(
        productName: map['product_name'] as String? ?? 'Item',
        quantity: int.tryParse('${map['quantity']}') ?? 0,
        lineTotalKobo: int.tryParse('${map['line_total_kobo']}') ?? 0,
      );
}

class CustomerOrder {
  const CustomerOrder({
    required this.orderId,
    required this.reference,
    required this.merchantId,
    required this.totalKobo,
    required this.status,
    required this.fulfilmentMethod,
    required this.createdAt,
    required this.items,
    this.trackingReference,
    this.storeName,
  });

  final String orderId;
  final String reference;
  final String merchantId;
  final int totalKobo;
  final String status;
  final String fulfilmentMethod;
  final DateTime createdAt;
  final List<CustomerOrderLine> items;
  final String? trackingReference;
  final String? storeName;

  factory CustomerOrder.fromMap(
    Map<String, dynamic> map,
    List<CustomerOrderLine> items, {
    String? storeName,
  }) => CustomerOrder(
    orderId: map['order_id'] as String? ?? '',
    reference: map['public_reference'] as String? ?? '',
    merchantId: map['merchant_id'] as String? ?? '',
    totalKobo: int.tryParse('${map['total_kobo']}') ?? 0,
    status: map['status'] as String? ?? '',
    fulfilmentMethod: map['fulfilment_method'] as String? ?? '',
    createdAt: DateTime.tryParse('${map['created_at']}') ?? DateTime.now(),
    items: items,
    trackingReference: map['tracking_reference'] as String?,
    storeName: storeName,
  );
}

final customerOrdersProvider =
    FutureProvider.autoDispose<List<CustomerOrder>>((ref) async {
      final client = ref.watch(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null) return const [];

      final rows = await withRetry(
        () => client
            .from('orders')
            .select('*')
            .eq('customer_user_id', uid)
            .order('created_at', descending: true)
            .limit(60),
      );

      final itemsByOrder = <String, List<CustomerOrderLine>>{};
      final orderIds = rows
          .map((row) => row['order_id'] as String?)
          .whereType<String>()
          .toList();
      if (orderIds.isNotEmpty) {
        final itemRows = await withRetry(
          () => client
              .from('order_items')
              .select('order_id, product_name, quantity, line_total_kobo')
              .in('order_id', orderIds),
        );
        for (final row in itemRows) {
          final id = row['order_id'] as String? ?? '';
          itemsByOrder.putIfAbsent(id, () => []).add(
                CustomerOrderLine.fromMap(row),
              );
        }
      }

      final merchantIds = rows
          .map((row) => row['merchant_id'] as String?)
          .whereType<String>()
          .toSet()
          .toList();
      final storeNames = <String, String>{};
      if (merchantIds.isNotEmpty) {
        try {
          final merchants = await withRetry(
            () => client
                .from('merchants')
                .select('merchant_id, display_name, business_name')
                .in('merchant_id', merchantIds),
          );
          for (final merchant in merchants) {
            storeNames[merchant['merchant_id'] as String] =
                (merchant['display_name'] as String?)?.isNotEmpty == true
                    ? merchant['display_name'] as String
                    : merchant['business_name'] as String? ?? 'Store';
          }
        } on Exception {
          // Store names are a presentation detail; keep orders usable.
        }
      }

      return rows
          .map(
            (row) => CustomerOrder.fromMap(
              row,
              itemsByOrder[row['order_id']] ?? const [],
              storeName: storeNames[row['merchant_id']],
            ),
          )
          .toList();
    });

class CustomerOrdersPage extends ConsumerWidget {
  const CustomerOrdersPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = ref.watch(customerOrdersProvider);
    return AppShell(
      currentIndex: AppShell.indexForLocation('/customer/orders'),
      title: 'My orders',
      actions: [
        const CartActionButton(),
        IconButton(
          tooltip: 'Help & support',
          icon: const Icon(Icons.support_agent_outlined),
          onPressed: () => context.go('/support'),
        ),
      ],
      child: RefreshIndicator(
        onRefresh: () => ref.refresh(customerOrdersProvider.future),
        child: orders.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, __) => ListView(
            children: [
              const SizedBox(height: 140),
              _EmptyState(
                icon: Icons.cloud_off_outlined,
                title: 'Orders unavailable',
                message: friendlyNetworkError(error),
                actionLabel: 'Try again',
                onAction: () => ref.invalidate(customerOrdersProvider),
              ),
            ],
          ),
          data: (items) => items.isEmpty
              ? ListView(
                  children: [
                    const SizedBox(height: 140),
                    const _EmptyState(
                      icon: Icons.receipt_long_outlined,
                      title: 'No orders yet',
                      message: 'Your purchases and their delivery progress '
                          'will live here.',
                      actionLabel: 'Start shopping',
                      goHome: true,
                    ),
                  ],
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 14),
                  itemBuilder: (context, index) =>
                      _OrderCard(order: items[index]),
                ),
        ),
      ),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({required this.order});

  final CustomerOrder order;

  @override
  Widget build(BuildContext context) {
    return PaxiEntrance(
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: ExpansionTile(
          tilePadding: const EdgeInsets.fromLTRB(18, 10, 12, 10),
          leading: Container(
            width: 42,
            height: 42,
            decoration: const BoxDecoration(
              color: AppTheme.softLavender,
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.local_shipping_outlined,
              color: AppTheme.primary,
              size: 20,
            ),
          ),
          title: Text(
            order.reference.isEmpty ? 'Order' : order.reference,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 14,
              fontWeight: FontWeight.w800,
            ),
          ),
          subtitle: Text(
            '${order.storeName ?? 'Store'} · ${_date(order.createdAt)}',
            style: const TextStyle(fontSize: 12),
          ),
          trailing: _StatusChip(status: order.status),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Divider(height: 1),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      const Icon(Icons.inventory_2_outlined,
                          size: 16, color: AppTheme.primary),
                      const SizedBox(width: 8),
                      Text(
                        'Fulfilment: ${_label(order.fulfilmentMethod)}',
                        style: const TextStyle(
                          fontFamily: 'Inter',
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (order.items.isEmpty)
                    const Text(
                      'Item details are not available for this order.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                    )
                  else
                    ...order.items.map(
                      (line) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${line.quantity} × ${line.productName}',
                                style: const TextStyle(fontSize: 12),
                              ),
                            ),
                            Text(
                              _money(line.lineTotalKobo),
                              style: const TextStyle(
                                fontFamily: 'Plus Jakarta Sans',
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Total',
                        style: TextStyle(
                          fontFamily: 'Plus Jakarta Sans',
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        _money(order.totalKobo),
                        style: const TextStyle(
                          fontFamily: 'Plus Jakarta Sans',
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.primary,
                        ),
                      ),
                    ],
                  ),
                  if (order.trackingReference != null &&
                      order.trackingReference!.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: AppTheme.softLavender.withOpacity(0.5),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.local_shipping_outlined,
                              size: 18, color: AppTheme.primary),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Tracking: ${order.trackingReference}',
                              style: const TextStyle(
                                fontFamily: 'Inter',
                                fontSize: 12,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: () => context.go('/support'),
                      icon: const Icon(Icons.support_agent_outlined, size: 18),
                      label: const Text('Need help with this order?'),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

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

class _EmptyState extends ConsumerWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
    this.goHome = false,
  });

  final IconData icon;
  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool goHome;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return PaxiEntrance(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          children: [
            Container(
              width: 92,
              height: 92,
              decoration: const BoxDecoration(
                color: AppTheme.softLavender,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 42, color: AppTheme.primary),
            ),
            const SizedBox(height: 20),
            Text(title, style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 13,
                height: 1.5,
                color: Color(0xFF6B6480),
              ),
            ),
            if (actionLabel != null) ...[
              const SizedBox(height: 22),
              PaxiButton(
                label: actionLabel!,
                onPressed: goHome ? () => context.go('/customer/dashboard') : onAction,
                outlined: !goHome,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

String customerStatusLabel(String status) => switch (status) {
  'pending_payment' => 'Pending payment',
  'paid' => 'Paid',
  'accepted' || 'preparing' || 'ready_for_delivery' => 'Processing',
  'dispatched' => 'Shipped',
  'delivered' => 'Delivered',
  'cancelled' => 'Cancelled',
  'refunded' => 'Refunded',
  'payment_failed' => 'Payment failed',
  'delivery_failed' => 'Delivery failed',
  _ => status.replaceAll('_', ' '),
};

Color customerStatusColor(String status) => switch (status) {
  'pending_payment' => const Color(0xFFB45309),
  'paid' || 'accepted' => AppTheme.primary,
  'preparing' || 'ready_for_delivery' => AppTheme.primaryLight,
  'dispatched' => const Color(0xFF2563EB),
  'delivered' => const Color(0xFF15803D),
  'cancelled' || 'refunded' || 'payment_failed' || 'delivery_failed' =>
    const Color(0xFFE11D48),
  _ => const Color(0xFF6B6480),
};

String _label(String value) => value.isEmpty ? 'Not specified' : value;

String _money(int kobo) => '₦${(kobo / 100).toStringAsFixed(2)}';

String _date(DateTime value) =>
    '${value.day}/${value.month}/${value.year.toString().padLeft(4, '0')}';
