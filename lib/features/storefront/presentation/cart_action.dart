import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'storefront_providers.dart';

/// The bag button shown in the header of every customer screen.
///
/// The count comes from the live cart, so a shopper always sees how many
/// items are waiting before they open the bag.
class CartActionButton extends ConsumerWidget {
  const CartActionButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cart = ref.watch(cartProvider);
    return IconButton(
      tooltip: 'Your bag',
      onPressed: () => context.go('/cart'),
      icon: Badge(
        isLabelVisible: cart.lines.isNotEmpty,
        label: Text('${cart.lines.length}'),
        child: const Icon(Icons.shopping_bag_outlined),
      ),
    );
  }
}
