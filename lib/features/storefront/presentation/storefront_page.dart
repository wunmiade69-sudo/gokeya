import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/services/haptics_service.dart';
import '../../../core/widgets/network_image.dart';
import 'cart_action.dart';
import 'storefront_providers.dart';

class StorefrontPage extends ConsumerWidget {
  const StorefrontPage({required this.slug, super.key});
  final String slug;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final store = ref.watch(storefrontProvider(slug));
    final cart = ref.watch(cartProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('GOKEYA Store'),
        actions: const [CartActionButton()],
      ),
      body: store.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'We could not open this store just now. Please try again in a moment.',
              textAlign: TextAlign.center,
            ),
          ),
        ),
        data: (data) {
          if (data == null)
            return const Center(child: Text('This store is unavailable.'));
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text(
                data.displayName,
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              Text('${data.category} · ${data.lga}, ${data.state}'),
              if (data.deliveryEnabled && data.deliveryTerms.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text('Delivery: ${data.deliveryTerms}'),
                ),
              if (data.pickupEnabled && data.pickupInstructions.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text('Pickup: ${data.pickupInstructions}'),
                ),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => context.go('/order-lookup'),
                  icon: const Icon(Icons.local_shipping_outlined),
                  label: const Text('Track an existing order'),
                ),
              ),
              const SizedBox(height: 20),
              if (data.products.isEmpty)
                const Text('No products are available yet.'),
                ...data.products.map(
                (product) => Card(
                  child: ListTile(
                    leading: product.imageUrl == null
                        ? const Icon(Icons.image_outlined)
                        : PaxiNetworkImage(
                            url: product.imageUrl!,
                            width: 64,
                            height: 64,
                            fit: BoxFit.cover,
                          ),
                    title: Text(product.name),
                    subtitle: Text(product.description),
                    trailing: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        if (product.hasSale)
                          Text(
                            '₦${(product.priceKobo / 100).toStringAsFixed(2)}',
                            style: const TextStyle(decoration: TextDecoration.lineThrough),
                          ),
                        Text(
                          '₦${(product.effectivePriceKobo / 100).toStringAsFixed(2)}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        TextButton(
                          onPressed: product.stockStatus.value == 'out_of_stock'
                              ? null
                              : () {
                                  ref
                                      .read(cartProvider.notifier)
                                      .add(product, store: data);
                                  Haptics.impact(ref);
                                },
                          child: const Text('Add'),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (cart.lines.isNotEmpty) ...[
                const SizedBox(height: 20),
                OutlinedButton(
                  onPressed: () => context.go('/cart'),
                  child: Text(
                    'View bag · ₦${(cart.totalKobo / 100).toStringAsFixed(2)}',
                  ),
                ),
                const SizedBox(height: 10),
                ElevatedButton(
                  onPressed: () => context.go('/checkout'),
                  child: const Text('Continue to checkout'),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}
