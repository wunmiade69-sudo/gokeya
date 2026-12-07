enum StockStatus { inStock, lowStock, outOfStock, service }

extension StockStatusValue on StockStatus {
  String get value => switch (this) {
    StockStatus.inStock => 'in_stock',
    StockStatus.lowStock => 'low_stock',
    StockStatus.outOfStock => 'out_of_stock',
    StockStatus.service => 'service',
  };
}

class Product {
  const Product({
    required this.productId,
    required this.merchantId,
    required this.name,
    required this.description,
    required this.priceKobo,
    this.salePriceKobo,
    required this.stockStatus,
    required this.isActive,
    required this.imageUrl,
    this.storeSlug,
    this.storeName,
  });

  final String productId;
  final String merchantId;
  final String name;
  final String description;
  final int priceKobo;
  final int? salePriceKobo;
  int get effectivePriceKobo => hasSale ? salePriceKobo! : priceKobo;
  bool get hasSale => salePriceKobo != null && salePriceKobo! < priceKobo;
  final StockStatus stockStatus;
  final bool isActive;
  final String? imageUrl;

  /// Public storefront slug of the store selling this product.
  ///
  /// The catalogue RPCs (`get_public_catalog`, `get_public_product`) return it
  /// because shoppers cannot read the merchants table directly.
  final String? storeSlug;

  /// Display name of the store selling this product, when the caller has it.
  final String? storeName;

  factory Product.fromMap(Map<String, dynamic> map) => Product(
    productId: map['product_id'] as String,
    merchantId: map['merchant_id'] as String,
    name: map['name'] as String,
    description: map['description'] as String? ?? '',
    priceKobo: int.tryParse('${map['price_kobo']}') ?? 0,
    salePriceKobo: map['sale_price_kobo'] == null
        ? null
        : int.tryParse('${map['sale_price_kobo']}'),
    stockStatus: StockStatus.values.firstWhere(
      (item) => item.value == map['stock_status'],
      orElse: () => StockStatus.inStock,
    ),
    isActive: map['is_active'] as bool? ?? true,
    imageUrl: map['image_url'] as String?,
    storeSlug: _cleanText(map['store_slug']),
    storeName: _cleanText(map['store_name']),
  );

  /// Reads an optional text field without ever throwing on a different type.
  static String? _cleanText(Object? value) {
    if (value == null) return null;
    final text = value is String ? value : value.toString();
    final trimmed = text.trim();
    return trimmed.isEmpty ? null : trimmed;
  }
}
