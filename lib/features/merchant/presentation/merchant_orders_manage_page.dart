// Required DB tables (existing): orders, order_items, payment_intents,
// merchants, order_status_events. orders.tracking_reference is optional in
// older schemas — updates fail gracefully with a visible message.
// Fulfilment transitions go through the existing merchant_update_order_status
// RPC (owner-checked). Payment state is read-only here. No migrations applied.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../orders/presentation/order_providers.dart';
import 'merchant_providers.dart';

class ManagedOrderLine {
  const ManagedOrderLine({
    required this.productName,
    required this.quantity,
    required this.lineTotalKobo,
  });

  final String productName;
  final int quantity;
  final int lineTotalKobo;

  factory ManagedOrderLine.fromMap(Map<String, dynamic> map) =>
      ManagedOrderLine(
        productName: map['product_name'] as String? ?? 'Item',
        quantity: int.tryParse('${map['quantity']}') ?? 0,
        lineTotalKobo: int.tryParse('${map['line_total_kobo']}') ?? 0,
      );
}

class ManagedOrder {
  const ManagedOrder({
    required this.orderId,
    required this.reference,
    required this.customerName,
    required this.customerPhone,
    required this.fulfilmentMethod,
    required this.totalKobo,
    required this.status,
    required this.createdAt,
    required this.items,
    this.trackingReference,
    this.paymentStatus,
    this.deliveryNote,
  });

  final String orderId;
  final String reference;
  final String customerName;
  final String customerPhone;
  final String fulfilmentMethod;
  final int totalKobo;
  final String status;
  final DateTime createdAt;
  final List<ManagedOrderLine> items;
  final String? trackingReference;
  final String? paymentStatus;
  final String? deliveryNote;

  factory ManagedOrder.fromMap(
    Map<String, dynamic> map,
    List<ManagedOrderLine> items, {
    String? paymentStatus,
  }) => ManagedOrder(
    orderId: map['order_id'] as String? ?? '',
    reference: map['public_reference'] as String? ?? '',
    customerName: map['customer_full_name'] as String? ?? 'Customer',
    customerPhone: map['customer_phone'] as String? ?? '',
    fulfilmentMethod: map['fulfilment_method'] as String? ?? '',
    totalKobo: int.tryParse('${map['total_kobo']}') ?? 0,
    status: map['status'] as String? ?? '',
    createdAt: DateTime.tryParse('${map['created_at']}') ?? DateTime.now(),
    items: items,
    trackingReference: map['tracking_reference'] as String?,
    paymentStatus: paymentStatus,
    deliveryNote: map['delivery_note'] as String?,
  );
}

final merchantManageOrdersProvider =
    FutureProvider.autoDispose<List<ManagedOrder>>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) return const [];
      final client = ref.watch(supabaseClientProvider);
      final merchantId = merchant.merchantId;
      final rows = await client
          .from('orders')
          .select('*')
          .eq('merchant_id', merchantId)
          .order('created_at', descending: true)
          .limit(100);
      final orderIds = rows
          .map((row) => row['order_id'] as String?)
          .whereType<String>()
          .toList();

      final itemsByOrder = <String, List<ManagedOrderLine>>{};
      final paymentsByOrder = <String, String>{};
      if (orderIds.isNotEmpty) {
        final itemRows = await client
            .from('order_items')
            .select('order_id, product_name, quantity, line_total_kobo')
            .in('order_id', orderIds);
        for (final row in itemRows) {
          final id = row['order_id'] as String? ?? '';
          itemsByOrder.putIfAbsent(id, () => []).add(
                ManagedOrderLine.fromMap(row),
              );
        }
        try {
          final paymentRows = await client
              .from('payment_intents')
              .select('order_id, status')
              .in('order_id', orderIds);
          for (final row in paymentRows) {
            paymentsByOrder[row['order_id'] as String? ?? ''] =
                row['status'] as String? ?? 'unknown';
          }
        } on PostgrestException {
          // Payment data is optional presentation detail; stay read-only.
        }
      }

      return rows
          .map(
            (row) => ManagedOrder.fromMap(
              row,
              itemsByOrder[row['order_id']] ?? const [],
              paymentStatus: paymentsByOrder[row['order_id']],
            ),
          )
          .toList();
    });

class MerchantOrderActionState {
  const MerchantOrderActionState({this.isLoading = false, this.errorMessage});

  final bool isLoading;
  final String? errorMessage;
}

final merchantOrderActionsProvider =
    NotifierProvider<MerchantOrderActions, MerchantOrderActionState>(
      MerchantOrderActions.new,
    );

class MerchantOrderActions extends Notifier<MerchantOrderActionState> {
  late final SupabaseClient _client;

  @override
  MerchantOrderActionState build() {
    _client = ref.watch(supabaseClientProvider);
    return const MerchantOrderActionState();
  }

  Future<String?> advanceStatus(String orderId, String nextStatus) async {
    state = const MerchantOrderActionState(isLoading: true);
    try {
      await ref.read(orderRepositoryProvider).updateStatus(
        orderId: orderId,
        nextStatus: nextStatus,
      );
      ref.invalidate(merchantManageOrdersProvider);
      state = const MerchantOrderActionState();
      return null;
    } on PostgrestException {
      state = const MerchantOrderActionState(
        errorMessage:
            'We could not update that order just now. Please try again in a moment.',
      );
      return 'We could not update that order just now. Please try again in a moment.';
    } catch (_) {
      state = const MerchantOrderActionState(
        errorMessage:
            'We could not update that order just now. Please try again in a moment.',
      );
      return 'We could not update that order just now. Please try again in a moment.';
    }
  }

  Future<String?> updateTracking({
    required String merchantId,
    required String orderId,
    required String trackingReference,
  }) async {
    state = const MerchantOrderActionState(isLoading: true);
    try {
      await _client
          .from('orders')
          .update({
            'tracking_reference': trackingReference.trim().isEmpty
                ? null
                : trackingReference.trim(),
            'updated_at': DateTime.now().toUtc().toIso8601String(),
          })
          .eq('order_id', orderId)
          .eq('merchant_id', merchantId);
      ref.invalidate(merchantManageOrdersProvider);
      state = const MerchantOrderActionState();
      return null;
    } on PostgrestException {
      state = const MerchantOrderActionState(
        errorMessage:
            'We could not save the tracking reference just now. Please try again in a moment.',
      );
      return 'We could not save the tracking reference just now. Please try again in a moment.';
    }
  }
}

const Map<String, List<String>> allowedTransitions = {
  'paid': ['accepted', 'cancelled'],
  'accepted': ['preparing', 'cancelled'],
  'preparing': ['ready_for_delivery', 'cancelled'],
  'ready_for_delivery': ['dispatched', 'delivered'],
  'dispatched': ['delivered'],
};

class MerchantOrdersManagePage extends ConsumerWidget {
  const MerchantOrdersManagePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final merchant = ref.watch(myMerchantProvider);
    final orders = ref.watch(merchantManageOrdersProvider);
    ref.listen<MerchantOrderActionState>(
      merchantOrderActionsProvider,
      (previous, next) {
        if (next.errorMessage != null &&
            next.errorMessage != previous?.errorMessage &&
            context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(next.errorMessage!)),
          );
        }
      },
    );
    return Scaffold(
      appBar: AppBar(
        title: const Text('Manage orders'),
        actions: [
          IconButton(
            tooltip: 'Support',
            icon: const Icon(Icons.support_agent_outlined),
            onPressed: () => context.go('/support'),
          ),
        ],
      ),
      body: SafeArea(
        child: merchant.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (_, __) => const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'We could not load your store just now. Please try again in a moment.',
                textAlign: TextAlign.center,
              ),
            ),
          ),
          data: (profile) {
            if (profile == null) {
              return const Center(
                child: Padding(
                  padding: EdgeInsets.all(32),
                  child: Text('Create a merchant profile first.'),
                ),
              );
            }
            return RefreshIndicator(
              onRefresh: () => ref.refresh(merchantManageOrdersProvider.future),
              child: orders.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (_, __) => ListView(
                  children: [
                    const SizedBox(height: 140),
                    _EmptyState(
                      icon: Icons.cloud_off_outlined,
                      title: 'Orders unavailable',
                      message:
                          'We could not load your orders just now. Please try again in a moment.',
                    ),
                  ],
                ),
                data: (items) => items.isEmpty
                    ? ListView(
                        children: const [
                          SizedBox(height: 140),
                          _EmptyState(
                            icon: Icons.receipt_long_outlined,
                            title: 'No orders yet',
                            message: 'New storefront orders appear here first.',
                          ),
                        ],
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
                        itemCount: items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 12),
                        itemBuilder: (context, index) => _OrderCard(
                          order: items[index],
                          merchantId: profile.merchantId,
                        ),
                      ),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _OrderCard extends ConsumerWidget {
  const _OrderCard({required this.order, required this.merchantId});

  final ManagedOrder order;
  final String merchantId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final next = allowedTransitions[order.status] ?? const <String>[];
    final busy = ref.watch(merchantOrderActionsProvider).isLoading;
    return PaxiEntrance(
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: ExpansionTile(
          tilePadding: const EdgeInsets.fromLTRB(16, 10, 8, 10),
          title: Text(
            order.reference.isEmpty ? 'Order' : order.reference,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 14,
              fontWeight: FontWeight.w800,
            ),
          ),
          subtitle: Text(
            '${order.customerName} · ${_date(order.createdAt)}',
            style: const TextStyle(fontSize: 12),
          ),
          trailing: _StatusChip(status: order.status),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Divider(height: 1),
                  const SizedBox(height: 14),
                  _info(Icons.call_outlined, 'Customer', order.customerPhone),
                  const SizedBox(height: 6),
                  _info(
                    Icons.local_shipping_outlined,
                    'Fulfilment',
                    order.fulfilmentMethod,
                  ),
                  if (order.deliveryNote != null &&
                      order.deliveryNote!.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    _info(Icons.note_outlined, 'Note', order.deliveryNote!),
                  ],
                  const SizedBox(height: 12),
                  Text(
                    'Payment (read-only): ${_label(order.paymentStatus)}',
                    style: const TextStyle(
                      fontFamily: 'Inter',
                      fontSize: 12,
                      color: Color(0xFF4B3F63),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (order.items.isEmpty)
                    const Text(
                      'Item details are not available.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                    )
                  else
                    ...order.items.map(
                      (line) => Padding(
                        padding: const EdgeInsets.only(bottom: 6),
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
                  const SizedBox(height: 8),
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
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppTheme.softLavender.withOpacity(0.4),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.local_shipping_outlined,
                            size: 18, color: AppTheme.primary),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            order.trackingReference == null ||
                                    order.trackingReference!.isEmpty
                                ? 'No tracking reference yet'
                                : 'Tracking: ${order.trackingReference}',
                            style: const TextStyle(
                              fontFamily: 'Inter',
                              fontSize: 12,
                            ),
                          ),
                        ),
                        TextButton(
                          onPressed: busy
                              ? null
                              : () => _editTracking(context, ref),
                          child: const Text('Edit'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (next.isEmpty)
                    Text(
                      order.status == 'pending_payment'
                          ? 'Waiting for customer payment. No fulfilment action yet.'
                          : 'No further fulfilment actions for this status.',
                      style: const TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 12,
                        color: Color(0xFF6B6480),
                      ),
                    )
                  else
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: next
                          .map(
                            (status) => OutlinedButton(
                              onPressed: busy
                                  ? null
                                  : () async {
                                      final error = await ref
                                          .read(
                                            merchantOrderActionsProvider
                                                .notifier,
                                          )
                                          .advanceStatus(
                                            order.orderId,
                                            status,
                                          );
                                      if (context.mounted && error == null) {
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          SnackBar(
                                            content: Text(
                                              'Order marked $status.',
                                            ),
                                          ),
                                        );
                                      }
                                    },
                              child: Text(
                                'Mark ${status.replaceAll('_', ' ')}',
                              ),
                            ),
                          )
                          .toList(),
                    ),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: () => context.go('/support'),
                      icon: const Icon(Icons.support_agent_outlined, size: 18),
                      label: const Text('Report an issue'),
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

  Widget _info(IconData icon, String label, String value) => Row(
    children: [
      Icon(icon, size: 16, color: AppTheme.primary),
      const SizedBox(width: 8),
      Expanded(
        child: Text(
          '$label: $value',
          style: const TextStyle(fontFamily: 'Inter', fontSize: 12),
        ),
      ),
    ],
  );

  void _editTracking(BuildContext context, WidgetRef ref) {
    final controller = TextEditingController(
      text: order.trackingReference ?? '',
    );
    showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Tracking reference'),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: const InputDecoration(
            labelText: 'Courier or tracking reference',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Save'),
          ),
        ],
      ),
    ).then((confirmed) async {
      if (confirmed != true) return;
      final error = await ref.read(merchantOrderActionsProvider.notifier)
          .updateTracking(
        merchantId: merchantId,
        orderId: order.orderId,
        trackingReference: controller.text,
      );
      if (context.mounted && error == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Tracking reference saved.')),
        );
      }
    });
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.status});
  final String status;

  @override
  Widget build(BuildContext context) {
    final color = _statusColor(status);
    return Chip(
      visualDensity: VisualDensity.compact,
      backgroundColor: color.withOpacity(0.1),
      side: BorderSide(color: color.withOpacity(0.25)),
      label: Text(
        status.replaceAll('_', ' '),
        style: TextStyle(color: color, fontSize: 10),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    required this.message,
  });

  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) => PaxiEntrance(
    child: Column(
      children: [
        Icon(icon, size: 42, color: AppTheme.primaryLight),
        const SizedBox(height: 14),
        Text(title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 6),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 40),
          child: Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Color(0xFF6B6480),
            ),
          ),
        ),
      ],
    ),
  );
}

Color _statusColor(String status) => switch (status) {
  'pending_payment' => const Color(0xFFB45309),
  'paid' || 'accepted' => AppTheme.primary,
  'preparing' || 'ready_for_delivery' => AppTheme.primaryLight,
  'dispatched' => const Color(0xFF2563EB),
  'delivered' => const Color(0xFF15803D),
  'cancelled' || 'refunded' || 'payment_failed' || 'delivery_failed' =>
    const Color(0xFFE11D48),
  _ => const Color(0xFF6B6480),
};

String _label(String? value) =>
    value == null || value.isEmpty ? 'No payment record' : value.replaceAll('_', ' ');

String _money(int kobo) => '₦${(kobo / 100).toStringAsFixed(2)}';

String _date(DateTime value) =>
    '${value.day}/${value.month}/${value.year.toString().padLeft(4, '0')}';
