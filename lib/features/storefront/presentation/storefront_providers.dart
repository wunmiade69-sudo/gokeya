import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../catalog/domain/product_models.dart';
import '../../auth/presentation/auth_providers.dart';

class StorefrontData {
  const StorefrontData({
    required this.merchantId,
    required this.slug,
    required this.displayName,
    required this.category,
    required this.state,
    required this.lga,
    required this.products,
    required this.deliveryEnabled,
    required this.pickupEnabled,
    required this.deliveryTerms,
    required this.pickupInstructions,
    required this.defaultDeliveryFeeKobo,
  });
  final String merchantId;
  final String slug;
  final String displayName;
  final String category;
  final String state;
  final String lga;
  final List<Product> products;
  final bool deliveryEnabled;
  final bool pickupEnabled;
  final String deliveryTerms;
  final String pickupInstructions;
  final int defaultDeliveryFeeKobo;

  factory StorefrontData.fromMap(Map<String, dynamic> map) => StorefrontData(
    merchantId: map['merchant_id'] as String,
    slug: map['store_slug'] as String? ?? '',
    displayName: map['display_name'] as String? ?? '',
    category: map['category'] as String? ?? '',
    state: map['state'] as String? ?? '',
    lga: map['lga'] as String? ?? '',
    products: ((map['products'] as List?) ?? const [])
        .map((item) => Product.fromMap(Map<String, dynamic>.from(item as Map)))
        .toList(),
    deliveryEnabled: map['delivery_enabled'] as bool? ?? true,
    pickupEnabled: map['pickup_enabled'] as bool? ?? true,
    deliveryTerms: map['delivery_terms'] as String? ?? '',
    pickupInstructions: map['pickup_instructions'] as String? ?? '',
    defaultDeliveryFeeKobo: int.tryParse('${map['default_delivery_fee_kobo']}') ?? 0,
  );
}

final storefrontProvider = FutureProvider.family<StorefrontData?, String>((
  ref,
  slug,
) async {
  final response = await ref
      .watch(supabaseClientProvider)
      .rpc('get_public_storefront', params: {'p_slug': slug});
  if (response == null) return null;
  return StorefrontData.fromMap(Map<String, dynamic>.from(response as Map));
});

class CartLine {
  const CartLine({required this.product, required this.quantity});
  final Product product;
  final int quantity;

  CartLine copyWith({int? quantity}) =>
      CartLine(product: product, quantity: quantity ?? this.quantity);
}

class CartState {
  const CartState({this.lines = const [], this.store});
  final List<CartLine> lines;
  final StorefrontData? store;
  int get subtotalKobo => lines.fold(
    0,
    (sum, line) => sum + line.product.effectivePriceKobo * line.quantity,
  );
  int get totalKobo => subtotalKobo;
  String? get merchantId =>
      lines.isEmpty ? null : lines.first.product.merchantId;
}

final cartProvider = NotifierProvider<CartController, CartState>(
  CartController.new,
);

class CartController extends Notifier<CartState> {
  @override
  CartState build() => const CartState();

  void add(Product product, {required StorefrontData store}) {
    if (state.merchantId != null && state.merchantId != product.merchantId)
      return;
    final index = state.lines.indexWhere(
      (line) => line.product.productId == product.productId,
    );
    if (index < 0) {
      state = CartState(
        store: store,
        lines: [
          ...state.lines,
          CartLine(product: product, quantity: 1),
        ],
      );
      return;
    }
    final updated = [...state.lines];
    updated[index] = updated[index].copyWith(
      quantity: updated[index].quantity + 1,
    );
    state = CartState(lines: updated, store: store);
  }

  void decrement(Product product) {
    final index = state.lines.indexWhere(
      (line) => line.product.productId == product.productId,
    );
    if (index < 0) return;
    final line = state.lines[index];
    if (line.quantity <= 1) {
      remove(product);
      return;
    }
    final updated = [...state.lines];
    updated[index] = line.copyWith(quantity: line.quantity - 1);
    state = CartState(lines: updated, store: state.store);
  }

  void remove(Product product) {
    final remaining = state.lines
        .where((line) => line.product.productId != product.productId)
        .toList();
    state = CartState(lines: remaining, store: remaining.isEmpty ? null : state.store);
  }
  void clear() => state = const CartState();
}
