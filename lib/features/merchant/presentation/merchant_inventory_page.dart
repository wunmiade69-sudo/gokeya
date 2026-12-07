// Required DB tables/columns (existing, migration 0018):
//   products.stock_quantity, products.reserved_quantity, products.low_stock_threshold
// If those columns are missing the screen shows a clear fallback instead of
// inventing stock numbers. 'Sold' units are derived from real order_items in
// paid/fulfilled orders. No migrations are applied by this file.
//
// AUDIT NOTE: direct REST updates below bypass any application-level audit
// trail. Before enabling staff access, route stock changes through a
// SECURITY DEFINER RPC (e.g. merchant_adjust_stock) that verifies
// owner_user_id = auth.uid() and writes an audit row with actor, previous and
// new quantities. This screen does not fabricate an audit record.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../auth/presentation/auth_providers.dart';
import 'merchant_providers.dart';

class InventoryRow {
  const InventoryRow({
    required this.productId,
    required this.name,
    required this.sku,
    required this.stockQuantity,
    required this.reservedQuantity,
    required this.lowStockThreshold,
    required this.stockStatus,
    required this.soldQuantity,
    this.imageUrl,
  });

  final String productId;
  final String name;
  final String? sku;
  final int stockQuantity;
  final int reservedQuantity;
  final int lowStockThreshold;
  final String stockStatus;

  /// Units ordered by customers in paid/fulfilled orders for this product.
  final int soldQuantity;
  final String? imageUrl;

  int get available => stockQuantity - reservedQuantity;
  bool get isLow => available <= lowStockThreshold;

  factory InventoryRow.fromMap(
    Map<String, dynamic> map,
    bool hasColumns,
    int soldQuantity,
  ) =>
      InventoryRow(
        productId: map['product_id'] as String? ?? '',
        name: map['name'] as String? ?? 'Product',
        sku: map['sku'] as String?,
        imageUrl: map['image_url'] as String?,
        stockStatus: map['stock_status'] as String? ?? 'in_stock',
        stockQuantity: hasColumns
            ? int.tryParse('${map['stock_quantity']}') ?? 0
            : 0,
        reservedQuantity: hasColumns
            ? int.tryParse('${map['reserved_quantity']}') ?? 0
            : 0,
        lowStockThreshold: hasColumns
            ? int.tryParse('${map['low_stock_threshold']}') ?? 0
            : 0,
        soldQuantity: soldQuantity,
      );
}

class InventoryData {
  const InventoryData({
    required this.rows,
    required this.hasColumns,
    required this.hasSalesData,
  });

  final List<InventoryRow> rows;
  final bool hasColumns;
  final bool hasSalesData;
}

final merchantInventoryProvider =
    FutureProvider.autoDispose<InventoryData>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) {
        return const InventoryData(
          rows: [],
          hasColumns: false,
          hasSalesData: false,
        );
      }
      final client = ref.watch(supabaseClientProvider);
      final merchantId = merchant.merchantId;

      // Sold units come from real order items in paid/fulfilled orders.
      final soldByProduct = <String, int>{};
      var hasSalesData = true;
      try {
        final orderRows = await client
            .from('orders')
            .select('order_id, status')
            .eq('merchant_id', merchantId)
            .limit(500);
        const counted = <String>{
          'paid',
          'accepted',
          'preparing',
          'ready_for_delivery',
          'dispatched',
          'delivered',
        };
        final orderIds = orderRows
            .where((row) => counted.contains(row['status']))
            .map((row) => row['order_id'] as String?)
            .whereType<String>()
            .toList();
        if (orderIds.isNotEmpty) {
          final itemRows = await client
              .from('order_items')
              .select('product_id, quantity, order_id')
              .in('order_id', orderIds);
          for (final item in itemRows) {
            final id = item['product_id'] as String? ?? '';
            soldByProduct[id] = (soldByProduct[id] ?? 0) +
                (int.tryParse('${item['quantity']}') ?? 0);
          }
        }
      } on PostgrestException {
        hasSalesData = false;
      }

      try {
        final rows = await client
            .from('products')
            .select(
              'product_id, name, sku, image_url, stock_status, stock_quantity, reserved_quantity, low_stock_threshold',
            )
            .eq('merchant_id', merchantId)
            .order('name');
        return InventoryData(
          rows: rows
              .map(
                (row) => InventoryRow.fromMap(
                  row,
                  true,
                  soldByProduct[row['product_id']] ?? 0,
                ),
              )
              .toList(),
          hasColumns: true,
          hasSalesData: hasSalesData,
        );
      } on PostgrestException {
        final rows = await client
            .from('products')
            .select('product_id, name, sku, image_url, stock_status')
            .eq('merchant_id', merchantId)
            .order('name');
        return InventoryData(
          rows: rows
              .map(
                (row) => InventoryRow.fromMap(
                  row,
                  false,
                  soldByProduct[row['product_id']] ?? 0,
                ),
              )
              .toList(),
          hasColumns: false,
          hasSalesData: hasSalesData,
        );
      }
    });

class InventoryControllerState {
  const InventoryControllerState({this.isLoading = false, this.errorMessage});

  final bool isLoading;
  final String? errorMessage;
}

final inventoryControllerProvider =
    NotifierProvider<InventoryController, InventoryControllerState>(
      InventoryController.new,
    );

class InventoryController extends Notifier<InventoryControllerState> {
  late final SupabaseClient _client;

  @override
  InventoryControllerState build() {
    _client = ref.watch(supabaseClientProvider);
    return const InventoryControllerState();
  }

  /// REST update, scoped to the merchant that owns both the product and the
  /// signed-in user. Returns an error message or null on success.
  Future<String?> updateStock({
    required String merchantId,
    required String productId,
    required int stockQuantity,
    required int lowStockThreshold,
  }) async {
    state = const InventoryControllerState(isLoading: true);
    try {
      await _client
          .from('products')
          .update({
            'stock_quantity': stockQuantity,
            'low_stock_threshold': lowStockThreshold,
            'updated_at': DateTime.now().toUtc().toIso8601String(),
          })
          .eq('product_id', productId)
          .eq('merchant_id', merchantId);
      ref.invalidate(merchantInventoryProvider);
      state = const InventoryControllerState();
      return null;
    } on PostgrestException catch (error) {
      state = InventoryControllerState(errorMessage: error.message);
      return error.message;
    }
  }
}

class MerchantInventoryPage extends ConsumerWidget {
  const MerchantInventoryPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final merchant = ref.watch(myMerchantProvider);
    final inventory = ref.watch(merchantInventoryProvider);
    ref.listen<InventoryControllerState>(
      inventoryControllerProvider,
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
      appBar: AppBar(title: const Text('Inventory')),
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
              onRefresh: () => ref.refresh(merchantInventoryProvider.future),
              child: inventory.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (_, __) => ListView(
                  children: [
                    const SizedBox(height: 140),
                    _EmptyState(
                      icon: Icons.cloud_off_outlined,
                      title: 'Inventory unavailable',
                      message:
                          'We could not load your inventory just now. Please try again in a moment.',
                    ),
                  ],
                ),
                data: (data) {
                  if (!data.hasColumns) {
                    return ListView(
                      children: const [
                        SizedBox(height: 140),
                        _EmptyState(
                          icon: Icons.inventory_2_outlined,
                          title: 'Stock tracking not enabled',
                          message: 'Stock columns are not available for this '
                              'deployment. No quantities are shown.',
                        ),
                      ],
                    );
                  }
                  final lowStock = data.rows.where((row) => row.isLow).length;
                  final reserved = data.rows.fold<int>(
                    0,
                    (sum, row) => sum + row.reservedQuantity,
                  );
                  return ListView(
                    padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
                    children: [
                      PaxiEntrance(
                        child: _SummaryRow(
                          products: data.rows.length,
                          lowStock: lowStock,
                          reserved: reserved,
                        ),
                      ),
                      const SizedBox(height: 14),
                      const _AuditNote(),
                      const SizedBox(height: 22),
                      Text(
                        'Stock by product',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      const SizedBox(height: 12),
                      if (data.rows.isEmpty)
                        const _EmptyState(
                          icon: Icons.inventory_2_outlined,
                          title: 'No products to track',
                          message: 'Add products to begin managing stock.',
                        )
                      else
                        ...data.rows.map(
                          (row) => _StockCard(
                            row: row,
                            merchantId: profile.merchantId,
                            hasSalesData: data.hasSalesData,
                          ),
                        ),
                    ],
                  );
                },
              ),
            );
          },
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({
    required this.products,
    required this.lowStock,
    required this.reserved,
  });

  final int products;
  final int lowStock;
  final int reserved;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final columns = constraints.maxWidth >= 520 ? 3 : 1;
      final cards = <Widget>[
        _summaryCard('Products', '$products', Icons.inventory_2_outlined),
        _summaryCard('Low stock', '$lowStock', Icons.warning_amber_outlined),
        _summaryCard('Reserved', '$reserved', Icons.lock_outline),
      ];
      return columns == 3
          ? Row(
              children: [
                for (final card in cards) Expanded(child: card),
              ],
            )
          : Column(children: cards);
    },
  );

  Widget _summaryCard(String label, String value, IconData icon) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: AppTheme.primary, size: 18),
          const SizedBox(height: 8),
          Text(
            value,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 20,
              fontWeight: FontWeight.w800,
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
    ),
  );
}

class _AuditNote extends StatelessWidget {
  const _AuditNote();

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: AppTheme.softLavender.withOpacity(0.5),
      borderRadius: BorderRadius.circular(16),
    ),
    child: const Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(Icons.verified_user_outlined, color: AppTheme.primary, size: 20),
        SizedBox(width: 12),
        Expanded(
          child: Text(
            'Audit note: stock edits are applied through REST and are not yet '
            'logged. Add a merchant-scoped RPC with an audit trail before '
            'granting staff access.',
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              height: 1.45,
              color: Color(0xFF4B3F63),
            ),
          ),
        ),
      ],
    ),
  );
}

class _StockCard extends ConsumerWidget {
  const _StockCard({
    required this.row,
    required this.merchantId,
    required this.hasSalesData,
  });

  final InventoryRow row;
  final String merchantId;
  final bool hasSalesData;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final busy = ref.watch(inventoryControllerProvider).isLoading;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    row.name,
                    style: const TextStyle(
                      fontFamily: 'Plus Jakarta Sans',
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (row.isLow)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFB45309).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Text(
                      'Low stock',
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 10,
                        color: Color(0xFFB45309),
                      ),
                    ),
                  ),
              ],
            ),
            if (row.sku != null && row.sku!.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  'SKU: ${row.sku}',
                  style: const TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 11,
                    color: Color(0xFF6B6480),
                  ),
                ),
              ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 14,
              runSpacing: 12,
              children: [
                _figure('In stock', '${row.stockQuantity}'),
                _figure('Reserved', '${row.reservedQuantity}'),
                _figure('Available', '${row.available}'),
                _figure('Sold', hasSalesData ? '${row.soldQuantity}' : '—'),
                _figure('Threshold', '${row.lowStockThreshold}'),
              ],
            ),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: busy ? null : () => _openUpdate(context, ref),
                icon: const Icon(Icons.edit_outlined, size: 18),
                label: const Text('Update stock'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _figure(String label, String value) => SizedBox(
    width: 78,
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
            fontSize: 10,
            color: Color(0xFF6B6480),
          ),
        ),
      ],
    ),
  );

  void _openUpdate(BuildContext context, WidgetRef ref) {
    final stock = TextEditingController(text: '${row.stockQuantity}');
    final threshold = TextEditingController(text: '${row.lowStockThreshold}');
    showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text('Update stock · ${row.name}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: stock,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Stock quantity'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: threshold,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Low stock threshold',
              ),
            ),
            const SizedBox(height: 12),
            const Text(
              'Reserved units are managed by orders and cannot be edited here.',
              style: TextStyle(
                fontFamily: 'Inter',
                fontSize: 11,
                color: Color(0xFF6B6480),
              ),
            ),
          ],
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
      final error = await ref.read(inventoryControllerProvider.notifier).updateStock(
        merchantId: merchantId,
        productId: row.productId,
        stockQuantity: int.tryParse(stock.text.trim()) ?? row.stockQuantity,
        lowStockThreshold:
            int.tryParse(threshold.text.trim()) ?? row.lowStockThreshold,
      );
      if (context.mounted && error == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Stock updated.')),
        );
      }
    });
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
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 32),
      child: Column(
        children: [
          Icon(icon, size: 40, color: AppTheme.primaryLight),
          const SizedBox(height: 14),
          Text(title, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Color(0xFF6B6480),
            ),
          ),
        ],
      ),
    ),
  );
}
