// Required DB tables (existing): products, categories, merchants,
// storage bucket 'product-images' (migration 0007).
// Optional table: product_variants(product_id, name, price_kobo, stock_quantity)
// — queried with a graceful fallback when absent.
// Multi-image approach: files are uploaded to product-images at
//   {merchant_id}/{product_id}/{timestamp}_{index}_{safe_name}
// and the first public URL is saved to products.image_url. A gallery would
// require an additional product_images(product_id, image_url, position) table
// with owner-scoped RLS — that table is NOT created here.
// No migrations are applied by this file. Writes are scoped by merchant_id
// belonging to the authenticated owner.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../../core/widgets/network_image.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../catalog/domain/product_models.dart';
import 'merchant_inventory_page.dart';
import 'merchant_providers.dart';

class ProductVariant {
  const ProductVariant({
    required this.variantId,
    required this.name,
    required this.priceKobo,
    required this.stockQuantity,
  });

  final String variantId;
  final String name;
  final int priceKobo;
  final int stockQuantity;

  factory ProductVariant.fromMap(Map<String, dynamic> map) => ProductVariant(
    variantId: map['variant_id'] as String? ?? '',
    name: map['name'] as String? ?? '',
    priceKobo: int.tryParse('${map['price_kobo']}') ?? 0,
    stockQuantity: int.tryParse('${map['stock_quantity']}') ?? 0,
  );
}

class MerchantProductRecord {
  const MerchantProductRecord({
    required this.product,
    required this.stockQuantity,
    required this.reservedQuantity,
    required this.lowStockThreshold,
    required this.variants,
    this.sku,
    this.categoryId,
  });

  final Product product;
  final int stockQuantity;
  final int reservedQuantity;
  final int lowStockThreshold;
  final List<ProductVariant> variants;
  final String? sku;
  final String? categoryId;

  bool get hasInventoryColumns =>
      stockQuantity != 0 || reservedQuantity != 0 || lowStockThreshold != 0;
  int get available => stockQuantity - reservedQuantity;
}

final merchantProductRecordsProvider =
    FutureProvider.autoDispose<List<MerchantProductRecord>>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) return const [];
      final client = ref.watch(supabaseClientProvider);
      final merchantId = merchant.merchantId;
      final rows = await client
          .from('products')
          .select('*')
          .eq('merchant_id', merchantId)
          .order('created_at', descending: true);

      final ids = rows
          .map((row) => row['product_id'] as String?)
          .whereType<String>()
          .toList();
      final variantsByProduct = <String, List<ProductVariant>>{};
      if (ids.isNotEmpty) {
        try {
          final variantRows = await client
              .from('product_variants')
              .select('variant_id, product_id, name, price_kobo, stock_quantity')
              .in('product_id', ids);
          for (final row in variantRows) {
            final id = row['product_id'] as String? ?? '';
            variantsByProduct
                .putIfAbsent(id, () => [])
                .add(ProductVariant.fromMap(row));
          }
        } on PostgrestException {
          // Optional table not provisioned: variants remain empty.
        }
      }

      return rows
          .map(
            (row) => MerchantProductRecord(
              product: Product.fromMap(row),
              stockQuantity: int.tryParse('${row['stock_quantity']}') ?? 0,
              reservedQuantity: int.tryParse('${row['reserved_quantity']}') ?? 0,
              lowStockThreshold:
                  int.tryParse('${row['low_stock_threshold']}') ?? 0,
              variants: variantsByProduct[row['product_id']] ?? const [],
              sku: row['sku'] as String?,
              categoryId: row['category_id'] as String?,
            ),
          )
          .toList();
    });

final merchantCategoriesProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) return const [];
      try {
        return await ref
            .watch(supabaseClientProvider)
            .from('categories')
            .select('category_id, name')
            .eq('merchant_id', merchant.merchantId)
            .order('name');
      } on PostgrestException {
        return const [];
      }
    });

class ProductDraft {
  const ProductDraft({
    this.productId,
    required this.name,
    required this.description,
    required this.priceKobo,
    this.salePriceKobo,
    this.sku,
    this.categoryId,
    required this.stockQuantity,
    required this.lowStockThreshold,
    required this.stockStatus,
    required this.isActive,
    required this.variants,
  });

  final String? productId;
  final String name;
  final String description;
  final int priceKobo;
  final int? salePriceKobo;
  final String? sku;
  final String? categoryId;
  final int stockQuantity;
  final int lowStockThreshold;
  final String stockStatus;
  final bool isActive;
  final List<VariantDraft> variants;
}

class VariantDraft {
  const VariantDraft({
    required this.name,
    required this.priceKobo,
    required this.stockQuantity,
  });

  final String name;
  final int priceKobo;
  final int stockQuantity;
}

class MerchantProductEditorState {
  const MerchantProductEditorState({
    this.isLoading = false,
    this.errorMessage,
    this.notice,
  });

  final bool isLoading;
  final String? errorMessage;
  final String? notice;
}

final merchantProductEditorProvider = NotifierProvider<
    MerchantProductEditorController,
    MerchantProductEditorState>(MerchantProductEditorController.new);

class MerchantProductEditorController
    extends Notifier<MerchantProductEditorState> {
  late final SupabaseClient _client;

  @override
  MerchantProductEditorState build() {
    _client = ref.watch(supabaseClientProvider);
    return const MerchantProductEditorState();
  }

  Future<String?> save({
    required String merchantId,
    required ProductDraft draft,
  }) async {
    state = const MerchantProductEditorState(isLoading: true);
    final payload = <String, dynamic>{
      'merchant_id': merchantId,
      'name': draft.name.trim(),
      'description': draft.description.trim(),
      'price_kobo': draft.priceKobo,
      'sale_price_kobo': draft.salePriceKobo,
      'sku': draft.sku?.trim().isEmpty ?? true ? null : draft.sku!.trim(),
      'category_id': draft.categoryId,
      'stock_quantity': draft.stockQuantity,
      'low_stock_threshold': draft.lowStockThreshold,
      'stock_status': draft.stockStatus,
      'is_active': draft.isActive,
      'updated_at': DateTime.now().toUtc().toIso8601String(),
    };

    try {
      final productId = draft.productId;
      if (productId == null || productId.isEmpty) {
        final inserted = await _client
            .from('products')
            .insert(payload)
            .select('product_id')
            .single();
        final newId = inserted['product_id'] as String;
        await _syncVariants(newId, draft.variants);
      } else {
        final updated = await _client
            .from('products')
            .update(payload)
            .eq('product_id', productId)
            .eq('merchant_id', merchantId)
            .select('product_id');
        if (updated.isEmpty) {
          state = const MerchantProductEditorState(
            errorMessage: 'Product not found in your store.',
          );
          return null;
        }
        await _syncVariants(productId, draft.variants);
      }
      final notice = state.notice;
      ref.invalidate(merchantProductRecordsProvider);
      state = MerchantProductEditorState(notice: notice);
      return null;
    } on PostgrestException catch (error) {
      final message = friendlyNetworkError(
        error,
        fallback: 'We could not save this product. Please try again.',
      );
      state = MerchantProductEditorState(errorMessage: message);
      return message;
    }
  }

  Future<void> _syncVariants(
    String productId,
    List<VariantDraft> variants,
  ) async {
    try {
      await _client
          .from('product_variants')
          .delete()
          .eq('product_id', productId);
      for (final variant in variants) {
        if (variant.name.trim().isEmpty) continue;
        await _client.from('product_variants').insert({
          'product_id': productId,
          'name': variant.name.trim(),
          'price_kobo': variant.priceKobo,
          'stock_quantity': variant.stockQuantity,
        });
      }
    } on PostgrestException {
      // Optional table: keep the product saved and surface a notice.
      state = MerchantProductEditorState(
        notice: 'Product saved. Variants need the product_variants table.',
      );
    }
  }

  Future<bool> setActive({
    required String merchantId,
    required String productId,
    required bool active,
  }) async {
    state = const MerchantProductEditorState(isLoading: true);
    try {
      await _client
          .from('products')
          .update({
            'is_active': active,
            'updated_at': DateTime.now().toUtc().toIso8601String(),
          })
          .eq('product_id', productId)
          .eq('merchant_id', merchantId);
      ref.invalidate(merchantProductRecordsProvider);
      state = const MerchantProductEditorState();
      return true;
    } on PostgrestException catch (error) {
      state = MerchantProductEditorState(
        errorMessage: friendlyNetworkError(
          error,
          fallback: 'We could not update this product. Please try again.',
        ),
      );
      return false;
    }
  }

  Future<bool> deleteProduct({
    required String merchantId,
    required String productId,
  }) async {
    state = const MerchantProductEditorState(isLoading: true);
    try {
      await _client
          .from('products')
          .delete()
          .eq('product_id', productId)
          .eq('merchant_id', merchantId);
      ref.invalidate(merchantProductRecordsProvider);
      state = const MerchantProductEditorState();
      return true;
    } on PostgrestException {
      state = MerchantProductEditorState(
        errorMessage:
            'This product cannot be deleted while orders reference it. Archive it instead.',
      );
      return false;
    }
  }

  /// Uploads selected images to the merchant-scoped storage prefix and saves
  /// the first URL to products.image_url. Extra images remain in the bucket
  /// until a gallery table is provisioned.
  Future<int> uploadImages({
    required String merchantId,
    required String productId,
  }) async {
    state = const MerchantProductEditorState(isLoading: true);
    try {
      final files = await ImagePicker().pickMultiImage(
          imageQuality: 85,
          maxWidth: 1600,
        ) ??
        <XFile>[];
      if (files.isEmpty) {
        state = const MerchantProductEditorState();
        return 0;
      }
      final storage = _client.storage.from('product-images');
      final urls = <String>[];
      for (var index = 0; index < files.length; index++) {
        final file = files[index];
        final safeName = file.name.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
        final path =
            '$merchantId/$productId/${DateTime.now().millisecondsSinceEpoch}_${index}_$safeName';
        await storage.uploadBinary(
          path,
          await file.readAsBytes(),
          fileOptions: FileOptions(
            contentType: file.mimeType ?? 'image/jpeg',
            upsert: false,
          ),
        );
        urls.add(storage.getPublicUrl(path));
      }
      await _client
          .from('products')
          .update({
            'image_url': urls.first,
            'updated_at': DateTime.now().toUtc().toIso8601String(),
          })
          .eq('product_id', productId)
          .eq('merchant_id', merchantId);
      ref.invalidate(merchantProductRecordsProvider);
      state = MerchantProductEditorState(
        notice: '${urls.length} image(s) uploaded to product storage. '
            'Only the first is shown until a gallery table is added.',
      );
      return urls.length;
    } catch (_) {
      state = const MerchantProductEditorState(
        errorMessage:
            'We could not upload that image. Please check your connection and try again.',
      );
      return 0;
    }
  }
}

class MerchantProductsPage extends ConsumerStatefulWidget {
  const MerchantProductsPage({super.key});

  @override
  ConsumerState<MerchantProductsPage> createState() =>
      _MerchantProductsPageState();
}

class _MerchantProductsPageState extends ConsumerState<MerchantProductsPage> {
  @override
  Widget build(BuildContext context) {
    final merchant = ref.watch(myMerchantProvider);
    final products = ref.watch(merchantProductRecordsProvider);
    final categories = ref.watch(merchantCategoriesProvider);
    final editor = ref.watch(merchantProductEditorProvider);
    ref.listen<MerchantProductEditorState>(
      merchantProductEditorProvider,
      (previous, next) {
        if (next.errorMessage != null &&
            next.errorMessage != previous?.errorMessage) {
          _snack(next.errorMessage!);
        }
        if (next.notice != null && next.notice != previous?.notice) {
          _snack(next.notice!);
        }
      },
    );
    return Scaffold(
      appBar: AppBar(
        title: const Text('Products'),
        actions: [
          IconButton(
            tooltip: 'Inventory',
            icon: const Icon(Icons.inventory_2_outlined),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const MerchantInventoryPage()),
            ),
          ),
        ],
      ),
      floatingActionButton: merchant.valueOrNull == null
          ? null
          : FloatingActionButton.extended(
              onPressed: () => _openEditor(
                merchantId: merchant.value!.merchantId,
                categories: categories.valueOrNull ?? const [],
              ),
              icon: const Icon(Icons.add),
              label: const Text('Add product'),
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
              onRefresh: () => ref.refresh(merchantProductRecordsProvider.future),
              child: products.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (_, __) => ListView(
                  children: [
                    const SizedBox(height: 140),
                    _EmptyState(
                      icon: Icons.cloud_off_outlined,
                      title: 'Products unavailable',
                      message:
                          'We could not load your products just now. Please try again in a moment.',
                    ),
                  ],
                ),
                data: (items) => items.isEmpty
                    ? ListView(
                        children: const [
                          SizedBox(height: 140),
                          _EmptyState(
                            icon: Icons.inventory_2_outlined,
                            title: 'No products yet',
                            message: 'Add your first product to open your storefront.',
                          ),
                        ],
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.fromLTRB(20, 20, 20, 100),
                        itemCount: items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 12),
                        itemBuilder: (context, index) => _ProductCard(
                          record: items[index],
                          merchantId: profile.merchantId,
                          categories: categories.valueOrNull ?? const [],
                          busy: editor.isLoading,
                          onEdit: () => _openEditor(
                            merchantId: profile.merchantId,
                            categories: categories.valueOrNull ?? const [],
                            record: items[index],
                          ),
                          onPreview: () => _preview(items[index]),
                          onImages: () async {
                            final count = await ref
                                .read(merchantProductEditorProvider.notifier)
                                .uploadImages(
                                  merchantId: profile.merchantId,
                                  productId:
                                      items[index].product.productId,
                                );
                            if (mounted && count > 0) {
                              _snack('$count image(s) uploaded.');
                            }
                          },
                          onSetActive: (active) async {
                            final ok = await ref
                                .read(merchantProductEditorProvider.notifier)
                                .setActive(
                                  merchantId: profile.merchantId,
                                  productId: items[index].product.productId,
                                  active: active,
                                );
                            if (mounted) {
                              _snack(ok
                                  ? active
                                      ? 'Product is now active.'
                                      : 'Product archived.'
                                  : 'Could not update availability.');
                            }
                          },
                          onDelete: () async {
                            final ok = await ref
                                .read(merchantProductEditorProvider.notifier)
                                .deleteProduct(
                                  merchantId: profile.merchantId,
                                  productId: items[index].product.productId,
                                );
                            if (mounted) {
                              _snack(ok
                                  ? 'Product deleted.'
                                  : 'Delete failed — archive it instead.');
                            }
                          },
                        ),
                      ),
              ),
            );
          },
        ),
      ),
    );
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  void _openEditor({
    required String merchantId,
    required List<Map<String, dynamic>> categories,
    MerchantProductRecord? record,
  }) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetContext) => _ProductEditorSheet(
        merchantId: merchantId,
        categories: categories,
        record: record,
        onDone: () => Navigator.of(sheetContext).pop(),
      ),
    );
  }

  void _preview(MerchantProductRecord record) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 24,
          right: 24,
          top: 24,
          bottom: MediaQuery.of(sheetContext).viewInsets.bottom + 32,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Storefront preview',
              style: Theme.of(sheetContext).textTheme.titleLarge,
            ),
            const SizedBox(height: 6),
            const Text(
              'How this product appears to shoppers.',
              style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
            ),
            const SizedBox(height: 18),
            Hero(
              tag: 'merchant-product-${record.product.productId}',
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  height: 180,
                  color: AppTheme.softLavender,
                  child: record.product.imageUrl == null ||
                          record.product.imageUrl!.isEmpty
                      ? const Icon(
                          Icons.image_outlined,
                          size: 48,
                          color: AppTheme.primaryLight,
                        )
                      : PaxiNetworkImage(
                          url: record.product.imageUrl!,
                          fit: BoxFit.cover,
                        ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              record.product.name,
              style: Theme.of(sheetContext).textTheme.titleLarge,
            ),
            const SizedBox(height: 4),
            Text(record.product.description),
            const SizedBox(height: 10),
            Row(
              children: [
                Text(
                  _money(record.product.effectivePriceKobo),
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primary,
                  ),
                ),
                if (record.product.hasSale) ...[
                  const SizedBox(width: 10),
                  Text(
                    _money(record.product.priceKobo),
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF9A93AC),
                      decoration: TextDecoration.lineThrough,
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 10),
            _StockChip(status: record.product.stockStatus),
          ],
        ),
      ),
    );
  }
}

class _ProductCard extends StatelessWidget {
  const _ProductCard({
    required this.record,
    required this.merchantId,
    required this.categories,
    required this.busy,
    required this.onEdit,
    required this.onPreview,
    required this.onImages,
    required this.onSetActive,
    required this.onDelete,
  });

  final MerchantProductRecord record;
  final String merchantId;
  final List<Map<String, dynamic>> categories;
  final bool busy;
  final VoidCallback onEdit;
  final VoidCallback onPreview;
  final VoidCallback onImages;
  final ValueChanged<bool> onSetActive;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final product = record.product;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          ListTile(
            contentPadding: const EdgeInsets.fromLTRB(12, 10, 8, 6),
            leading: Hero(
              tag: 'merchant-product-${product.productId}',
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: SizedBox(
                  width: 56,
                  height: 56,
                  child: product.imageUrl == null || product.imageUrl!.isEmpty
                      ? Container(
                          color: AppTheme.softLavender,
                          child: const Icon(
                            Icons.image_outlined,
                            color: AppTheme.primaryLight,
                          ),
                        )
                      : PaxiNetworkImage(
                          url: product.imageUrl!,
                          fit: BoxFit.cover,
                        ),
                ),
              ),
            ),
            title: Text(
              product.name,
              style: const TextStyle(
                fontFamily: 'Plus Jakarta Sans',
                fontSize: 14,
                fontWeight: FontWeight.w800,
              ),
            ),
            subtitle: Text(
              '${_money(product.effectivePriceKobo)}${product.hasSale ? ' · sale' : ''}'
              '${record.sku == null || record.sku!.isEmpty ? '' : ' · SKU ${record.sku}'}',
              style: const TextStyle(fontSize: 11),
            ),
            trailing: PopupMenuButton<String>(
              enabled: !busy,
              onSelected: (action) {
                switch (action) {
                  case 'edit':
                    onEdit();
                    break;
                  case 'preview':
                    onPreview();
                    break;
                  case 'images':
                    onImages();
                    break;
                  case 'toggle':
                    onSetActive(!product.isActive);
                    break;
                  case 'delete':
                    _confirmDelete(context, onDelete);
                    break;
                }
              },
              itemBuilder: (context) => [
                const PopupMenuItem(value: 'edit', child: Text('Edit')),
                const PopupMenuItem(value: 'images', child: Text('Upload images')),
                const PopupMenuItem(value: 'preview', child: Text('Preview')),
                PopupMenuItem(
                  value: 'toggle',
                  child: Text(product.isActive ? 'Archive' : 'Activate'),
                ),
                const PopupMenuItem(value: 'delete', child: Text('Delete')),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
            child: Row(
              children: [
                _StockChip(status: product.stockStatus),
                const SizedBox(width: 8),
                if (record.variants.isNotEmpty)
                  Chip(
                    visualDensity: VisualDensity.compact,
                    label: Text(
                      '${record.variants.length} variant(s)',
                      style: const TextStyle(fontSize: 10),
                    ),
                  ),
                const Spacer(),
                Text(
                  product.isActive ? 'Active' : 'Archived',
                  style: const TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 11,
                    color: Color(0xFF6B6480),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _confirmDelete(BuildContext context, VoidCallback onDelete) {
    showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete product?'),
        content: const Text(
          'Products referenced by orders cannot be deleted. Archive instead '
          'to hide it from your storefront.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Try delete'),
          ),
        ],
      ),
    ).then((confirmed) {
      if (confirmed == true) onDelete();
    });
  }
}

class _StockChip extends StatelessWidget {
  const _StockChip({required this.status});
  final StockStatus status;

  @override
  Widget build(BuildContext context) {
    final color = switch (status) {
      StockStatus.inStock => const Color(0xFF15803D),
      StockStatus.lowStock => const Color(0xFFB45309),
      StockStatus.outOfStock => const Color(0xFFE11D48),
      StockStatus.service => AppTheme.primary,
    };
    final label = switch (status) {
      StockStatus.inStock => 'In stock',
      StockStatus.lowStock => 'Low stock',
      StockStatus.outOfStock => 'Out of stock',
      StockStatus.service => 'Service',
    };
    return Chip(
      visualDensity: VisualDensity.compact,
      backgroundColor: color.withOpacity(0.09),
      side: BorderSide(color: color.withOpacity(0.25)),
      label: Text(label, style: TextStyle(color: color, fontSize: 10)),
    );
  }
}

class _ProductEditorSheet extends ConsumerStatefulWidget {
  const _ProductEditorSheet({
    required this.merchantId,
    required this.categories,
    this.record,
    required this.onDone,
  });

  final String merchantId;
  final List<Map<String, dynamic>> categories;
  final MerchantProductRecord? record;
  final VoidCallback onDone;

  @override
  ConsumerState<_ProductEditorSheet> createState() =>
      _ProductEditorSheetState();
}

class _VariantControllerRow {
  _VariantControllerRow({this.name = '', this.price = '', this.stock = ''}) {
    nameController = TextEditingController(text: name);
    priceController = TextEditingController(text: price);
    stockController = TextEditingController(text: stock);
  }

  _VariantControllerRow.from(ProductVariant variant)
      : this(
          name: variant.name,
          price: (variant.priceKobo / 100).toStringAsFixed(2),
          stock: '${variant.stockQuantity}',
        );

  final String name;
  final String price;
  final String stock;
  late final TextEditingController nameController;
  late final TextEditingController priceController;
  late final TextEditingController stockController;

  void dispose() {
    nameController.dispose();
    priceController.dispose();
    stockController.dispose();
  }
}

class _ProductEditorSheetState extends ConsumerState<_ProductEditorSheet> {
  late final TextEditingController _name;
  late final TextEditingController _description;
  late final TextEditingController _price;
  late final TextEditingController _salePrice;
  late final TextEditingController _sku;
  late final TextEditingController _stock;
  late final TextEditingController _threshold;
  late final List<_VariantControllerRow> _variants;
  late String _stockStatus;
  late bool _isActive;
  String? _categoryId;
  String? _formError;

  @override
  void initState() {
    super.initState();
    final record = widget.record;
    final product = record?.product;
    _name = TextEditingController(text: product?.name ?? '');
    _description = TextEditingController(text: product?.description ?? '');
    _price = TextEditingController(
      text: product == null ? '' : (product.priceKobo / 100).toStringAsFixed(2),
    );
    _salePrice = TextEditingController(
      text: product?.salePriceKobo == null
          ? ''
          : (product!.salePriceKobo! / 100).toStringAsFixed(2),
    );
    _sku = TextEditingController(text: record?.sku ?? '');
    _stock = TextEditingController(
      text: record == null ? '0' : '${record.stockQuantity}',
    );
    _threshold = TextEditingController(
      text: record == null ? '5' : '${record.lowStockThreshold}',
    );
    _variants = record == null
        ? <_VariantControllerRow>[]
        : record.variants.map(_VariantControllerRow.from).toList();
    _stockStatus = product?.stockStatus.value ?? StockStatus.inStock.value;
    _isActive = product?.isActive ?? true;
    _categoryId = record?.categoryId;
  }

  @override
  void dispose() {
    for (final controller in [
      _name,
      _description,
      _price,
      _salePrice,
      _sku,
      _stock,
      _threshold,
    ]) {
      controller.dispose();
    }
    for (final variant in _variants) {
      variant.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final price = double.tryParse(_price.text.replaceAll(',', '').trim());
    final sale = _salePrice.text.trim().isEmpty
        ? null
        : double.tryParse(_salePrice.text.replaceAll(',', '').trim());
    final stock = int.tryParse(_stock.text.trim()) ?? 0;
    final threshold = int.tryParse(_threshold.text.trim()) ?? 0;
    if (_name.text.trim().isEmpty || price == null) {
      setState(() => _formError = 'Add a name and a valid price.');
      return;
    }
    final variants = <VariantDraft>[];
    for (final row in _variants) {
      variants.add(
        VariantDraft(
          name: row.nameController.text.trim(),
          priceKobo: ((double.tryParse(row.priceController.text.trim()) ?? 0) * 100)
              .round(),
          stockQuantity: int.tryParse(row.stockController.text.trim()) ?? 0,
        ),
      );
    }
    final error = await ref.read(merchantProductEditorProvider.notifier).save(
      merchantId: widget.merchantId,
      draft: ProductDraft(
        productId: widget.record?.product.productId,
        name: _name.text,
        description: _description.text,
        priceKobo: (price * 100).round(),
        salePriceKobo: sale == null ? null : (sale * 100).round(),
        sku: _sku.text,
        categoryId: _categoryId,
        stockQuantity: stock,
        lowStockThreshold: threshold,
        stockStatus: _stockStatus,
        isActive: _isActive,
        variants: variants,
      ),
    );
    if (!mounted || error != null) return;
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final busy = ref.watch(merchantProductEditorProvider).isLoading;
    return Padding(
      padding: EdgeInsets.only(
        left: 24,
        right: 24,
        top: 24,
        bottom: MediaQuery.of(context).viewInsets.bottom + 28,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              widget.record == null ? 'Add product' : 'Edit product',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Product name'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _description,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Description'),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _price,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Price (₦)'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _salePrice,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Sale price (optional)',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _sku,
                    decoration: const InputDecoration(labelText: 'SKU'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: DropdownButtonFormField<String?>(
                    value: _categoryId,
                    decoration: const InputDecoration(labelText: 'Category'),
                    items: [
                      const DropdownMenuItem<String?>(
                        value: null,
                        child: Text('Uncategorised'),
                      ),
                      ...widget.categories.map(
                        (category) => DropdownMenuItem<String?>(
                          value: category['category_id'] as String?,
                          child: Text('${category['name']}'),
                        ),
                      ),
                    ],
                    onChanged: (value) =>
                        setState(() => _categoryId = value),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _stock,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Stock quantity'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _threshold,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Low stock threshold',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _stockStatus,
              decoration: const InputDecoration(labelText: 'Availability'),
              items: StockStatus.values
                  .map(
                    (status) => DropdownMenuItem<String>(
                      value: status.value,
                      child: Text(status.value.replaceAll('_', ' ')),
                    ),
                  )
                  .toList(),
              onChanged: (value) =>
                  setState(() => _stockStatus = value ?? StockStatus.inStock.value),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Available on storefront'),
              value: _isActive,
              onChanged: (value) => setState(() => _isActive = value),
            ),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Variants',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                TextButton.icon(
                  onPressed: () => setState(
                    () => _variants.add(_VariantControllerRow()),
                  ),
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Add'),
                ),
              ],
            ),
            if (_variants.isEmpty)
              const Padding(
                padding: EdgeInsets.only(bottom: 8),
                child: Text(
                  'No variants. Add size, colour or bundle options if needed.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                ),
              )
            else
              ...List.generate(_variants.length, (index) {
                final row = _variants[index];
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: row.nameController,
                          decoration: const InputDecoration(
                            labelText: 'Variant name',
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(
                        width: 90,
                        child: TextField(
                          controller: row.priceController,
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                          ),
                          decoration: const InputDecoration(labelText: '₦'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(
                        width: 64,
                        child: TextField(
                          controller: row.stockController,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Qty'),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Remove variant',
                        icon: const Icon(Icons.close, size: 18),
                        onPressed: () => setState(() {
                          _variants[index].dispose();
                          _variants.removeAt(index);
                        }),
                      ),
                    ],
                  ),
                );
              }),
            if (_formError != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: AuthError(message: _formError!),
              ),
            const SizedBox(height: 18),
            PaxiButton(
              label: widget.record == null ? 'Create product' : 'Save changes',
              isLoading: busy,
              onPressed: busy ? null : _save,
            ),
          ],
        ),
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

String _money(int kobo) => '₦${(kobo / 100).toStringAsFixed(2)}';
