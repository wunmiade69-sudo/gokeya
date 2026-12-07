import 'package:flutter_test/flutter_test.dart';
import 'package:paxi_commerce/features/catalog/domain/product_models.dart';

void main() {
  group('Product sale pricing', () {
    test('uses the sale price as the effective customer price', () {
      final product = Product.fromMap({
        'product_id': 'product-1',
        'merchant_id': 'merchant-1',
        'name': 'Test product',
        'description': '',
        'price_kobo': 10000,
        'sale_price_kobo': 7500,
        'stock_status': 'in_stock',
        'is_active': true,
        'image_url': null,
      });

      expect(product.priceKobo, 10000);
      expect(product.salePriceKobo, 7500);
      expect(product.effectivePriceKobo, 7500);
      expect(product.hasSale, isTrue);
    });

    test('falls back to the regular price when no sale price exists', () {
      final product = Product.fromMap({
        'product_id': 'product-2',
        'merchant_id': 'merchant-1',
        'name': 'Regular product',
        'price_kobo': 5000,
        'sale_price_kobo': null,
        'stock_status': 'in_stock',
        'is_active': true,
      });

      expect(product.effectivePriceKobo, 5000);
      expect(product.hasSale, isFalse);
    });

    test('ignores an invalid sale price greater than the regular price', () {
      final product = Product.fromMap({
        'product_id': 'product-3',
        'merchant_id': 'merchant-1',
        'name': 'Invalid sale product',
        'price_kobo': 5000,
        'sale_price_kobo': 7000,
        'stock_status': 'in_stock',
        'is_active': true,
      });

      expect(product.effectivePriceKobo, 5000);
      expect(product.hasSale, isFalse);
    });
  });
}
