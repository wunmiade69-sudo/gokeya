// Required DB tables (not created by this file — apply separately if desired):
//   wishlists(user_id uuid references auth.users, product_id uuid references products,
//             created_at timestamptz, primary key (user_id, product_id))
//   RLS must scope every row to auth.uid() = user_id.
// If the table is absent or the relationship is unavailable this screen falls
// back to an empty state instead of failing. No migrations are applied here.
//
// Existing tables used: products, merchants (for the cart storefront lookup).

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/haptics_service.dart';
import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_shell.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../../core/widgets/network_image.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../catalog/domain/product_models.dart';
import '../../storefront/presentation/storefront_providers.dart';

/// Reads saved products for the signed-in user only.
///
/// Primary query uses the PostgREST relationship; if it is unavailable we
/// fetch plain wishlist rows and then the products by id. Both are scoped by
/// the authenticated user id.
final wishlistProductsProvider = FutureProvider.autoDispose<List<Product>>((
  ref,
) async {
  final client = ref.watch(supabaseClientProvider);
  final uid = client.auth.currentUser?.id;
  if (uid == null) return const [];

  Future<List<Map<String, dynamic>>> wishlistRows() async {
    try {
      return await withRetry(
        () => client
            .from('wishlists')
            .select(
              'product_id, created_at, products(product_id, merchant_id, name, description, price_kobo, sale_price_kobo, image_url, stock_status, is_active)',
            )
            .eq('user_id', uid)
            .order('created_at', descending: true)
            .limit(30),
      );
    } on PostgrestException catch (error) {
      if (!_isWishlistSchemaUnavailable(error)) rethrow;

      // No FK relationship (or older schema): resolve products separately.
      final saved = await withRetry(
        () => client
            .from('wishlists')
            .select('product_id, created_at')
            .eq('user_id', uid)
            .order('created_at', descending: true)
            .limit(30),
      );
      final ids = saved
          .map((row) => row['product_id'] as String?)
          .whereType<String>()
          .toList();
      if (ids.isEmpty) return const [];
      final products = await withRetry(
        () => client.from('products').select('*').in('product_id', ids),
      );
      final byId = <String, Map<String, dynamic>>{
        for (final product in products)
          product['product_id'] as String: product,
      };
      return saved
          .where((row) => byId.containsKey(row['product_id']))
          .map((row) => {
                'created_at': row['created_at'],
                'products': byId[row['product_id'] as String]!,
              })
          .toList();
    }
  }

  try {
    final rows = await wishlistRows();
    final result = <Product>[];
    for (final row in rows) {
      final embedded = row['products'];
      Map<String, dynamic>? product;
      if (embedded is Map) {
        product = Map<String, dynamic>.from(embedded as Map);
      } else if (embedded is List && embedded.isNotEmpty) {
        product = Map<String, dynamic>.from(embedded.first as Map);
      }
      if (product != null && product['product_id'] != null) {
        result.add(Product.fromMap(product));
      }
    }
    return result;
  } on PostgrestException catch (error) {
    // A missing table is the only condition that should look like an empty
    // list. Connection and permission failures must remain visible so the
    // shopper can retry instead of believing their saved products disappeared.
    if (_isWishlistSchemaUnavailable(error)) return const [];
    rethrow;
  }
});

bool _isWishlistSchemaUnavailable(PostgrestException error) {
  final code = error.code.toUpperCase();
  final message = error.message.toLowerCase();
  return code == '42P01' ||
      code == '42703' ||
      code == 'PGRST200' ||
      message.contains('could not find the table') ||
      message.contains('could not find a relationship') ||
      message.contains('relation') && message.contains('does not exist');
}

class WishlistControllerState {
  const WishlistControllerState({this.isLoading = false, this.errorMessage});

  final bool isLoading;
  final String? errorMessage;
}

final wishlistControllerProvider =
    NotifierProvider<WishlistController, WishlistControllerState>(
      WishlistController.new,
    );

class WishlistController extends Notifier<WishlistControllerState> {
  late final SupabaseClient _client;

  @override
  WishlistControllerState build() {
    _client = ref.watch(supabaseClientProvider);
    return const WishlistControllerState();
  }

  Future<bool> add(String productId) async {
    final uid = _client.auth.currentUser?.id;
    if (uid == null) return false;
    state = const WishlistControllerState(isLoading: true);
    try {
      await _client.from('wishlists').upsert({
        'user_id': uid,
        'product_id': productId,
        'created_at': DateTime.now().toUtc().toIso8601String(),
      }, onConflict: 'user_id,product_id');
      ref.invalidate(wishlistProductsProvider);
      state = const WishlistControllerState();
      return true;
    } on PostgrestException catch (error) {
      state = WishlistControllerState(
        errorMessage: friendlyNetworkError(
          error,
          fallback: 'We could not save this product. Please try again.',
        ),
      );
      return false;
    }
  }

  Future<bool> remove(String productId) async {
    final uid = _client.auth.currentUser?.id;
    if (uid == null) return false;
    state = const WishlistControllerState(isLoading: true);
    try {
      await _client
          .from('wishlists')
          .delete()
          .eq('user_id', uid)
          .eq('product_id', productId);
      ref.invalidate(wishlistProductsProvider);
      state = const WishlistControllerState();
      return true;
    } on PostgrestException catch (error) {
      state = WishlistControllerState(
        errorMessage: friendlyNetworkError(
          error,
          fallback: 'We could not save this product. Please try again.',
        ),
      );
      return false;
    }
  }
}

/// Adds a saved product to the shared cart. Returns an error message or null.
///
/// The existing cart only supports a single store, and [cartProvider].add
/// requires the storefront data, so we resolve the store slug from the public
/// product record (never from user input). Shoppers cannot read the merchants
/// table directly, so the slug comes from the public product RPC.
Future<String?> addWishlistProductToCart(WidgetRef ref, Product product) async {
  final cart = ref.read(cartProvider);
  if (cart.merchantId != null && cart.merchantId != product.merchantId) {
    return 'Your cart has items from another store. Clear it first.';
  }
  try {
    final client = ref.read(supabaseClientProvider);
    var slug = product.storeSlug;
    if (slug == null || slug.isEmpty) {
      final row = await client.rpc(
        'get_public_product',
        params: {'p_product_id': product.productId},
      );
      if (row is Map) {
        final resolved = row['store_slug'] as String?;
        if (resolved != null && resolved.trim().isNotEmpty) {
          slug = resolved.trim();
        }
      }
    }
    if (slug == null || slug.isEmpty) {
      return 'This store does not have a live storefront yet.';
    }
    final store = await ref.read(storefrontProvider(slug).future);
    if (store == null) return 'This storefront is not available right now.';
    ref.read(cartProvider.notifier).add(product, store: store);
    return null;
  } on PostgrestException {
    return 'We could not add this item to your bag. Please try again.';
  }
}

class WishlistPage extends ConsumerWidget {
  const WishlistPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(wishlistProductsProvider);
    final controller = ref.watch(wishlistControllerProvider);
    return AppShell(
      currentIndex: AppShell.indexForLocation('/customer/wishlist'),
      title: 'Saved products',
      actions: [
        const CartActionButton(),
        IconButton(
          tooltip: 'Track an order',
          onPressed: () => context.go('/order-lookup'),
          icon: const Icon(Icons.local_shipping_outlined),
        ),
      ],
      child: RefreshIndicator(
        onRefresh: () => ref.refresh(wishlistProductsProvider.future),
        child: items.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, __) => _CenteredMessage(
            icon: Icons.cloud_off_outlined,
            title: 'Could not load saved products',
            message: friendlyNetworkError(error),
            actionLabel: 'Try again',
            onAction: () => ref.invalidate(wishlistProductsProvider),
          ),
          data: (products) {
            if (products.isEmpty) {
              return const _CenteredMessage(
                icon: Icons.favorite_border,
                title: 'Nothing saved yet',
                message: 'Tap the heart on any product to keep it here for later.',
                actionLabel: 'Browse stores',
                goHome: true,
              );
            }
            return LayoutBuilder(
              builder: (context, constraints) {
                final crossAxis = constraints.maxWidth >= 720
                    ? 3
                    : constraints.maxWidth >= 520
                        ? 2
                        : 1;
                return GridView.builder(
                  padding: const EdgeInsets.all(20),
                  itemCount: products.length,
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: crossAxis,
                    mainAxisSpacing: 14,
                    crossAxisSpacing: 14,
                    childAspectRatio: crossAxis == 1 ? 1.35 : 1.05,
                  ),
                  itemBuilder: (context, index) => _WishlistCard(
                    product: products[index],
                    busy: controller.isLoading,
                    onRemove: () async {
                      final ok = await ref
                          .read(wishlistControllerProvider.notifier)
                          .remove(products[index].productId);
                      if (!context.mounted) return;
                      if (ok) Haptics.selection(ref);
                      _snack(
                        context,
                        ok ? 'Removed from saved products.' : 'Could not remove this product.',
                      );
                    },
                    onAddToCart: () async {
                      final error = await addWishlistProductToCart(
                        ref,
                        products[index],
                      );
                      if (!context.mounted) return;
                      if (error == null) {
                        Haptics.impact(ref);
                        _snack(context, 'Added to cart.');
                      } else {
                        _snack(context, error);
                      }
                    },
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }

  void _snack(BuildContext context, String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }
}

class _WishlistCard extends StatelessWidget {
  const _WishlistCard({
    required this.product,
    required this.busy,
    required this.onRemove,
    required this.onAddToCart,
  });

  final Product product;
  final bool busy;
  final VoidCallback onRemove;
  final VoidCallback onAddToCart;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Hero(
              tag: 'wishlist-${product.productId}',
              child: Container(
                color: AppTheme.softLavender,
                child: product.imageUrl == null || product.imageUrl!.isEmpty
                    ? const Icon(
                        Icons.shopping_bag_outlined,
                        size: 42,
                        color: AppTheme.primaryLight,
                      )
                    : PaxiNetworkImage(
                        url: product.imageUrl!,
                        fit: BoxFit.cover,
                      ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        product.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    IconButton(
                      tooltip: 'Remove',
                      icon: const Icon(
                        Icons.favorite,
                        color: AppTheme.primary,
                        size: 20,
                      ),
                      onPressed: busy ? null : onRemove,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  _money(product.effectivePriceKobo),
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primary,
                  ),
                ),
                if (product.hasSale)
                  Text(
                    'Was ${_money(product.priceKobo)}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF9A93AC),
                      decoration: TextDecoration.lineThrough,
                    ),
                  ),
                const SizedBox(height: 10),
                SizedBox(
                  height: 40,
                  child: OutlinedButton.icon(
                    onPressed: busy ? null : onAddToCart,
                    icon: const Icon(Icons.add_shopping_cart_outlined, size: 18),
                    label: const Text('Add to cart'),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CenteredMessage extends ConsumerWidget {
  const _CenteredMessage({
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
    return ListView(
      children: [
        SizedBox(height: MediaQuery.of(context).size.height * 0.16),
        PaxiEntrance(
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
                Text(
                  title,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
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
                    onPressed: goHome
                        ? () => context.go('/categories')
                        : onAction,
                    outlined: !goHome,
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Cart preview is a router destination so navigation stays consistent with
/// the profile guard (see `/cart` in app.dart).
class CartPreviewPage extends ConsumerWidget {
  const CartPreviewPage();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cart = ref.watch(cartProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Your cart')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            if (cart.lines.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 60),
                child: Column(
                  children: [
                    const Icon(
                      Icons.shopping_bag_outlined,
                      size: 48,
                      color: AppTheme.primary,
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'Your bag is empty.',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Find something you love on the Discover page.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 18),
                    OutlinedButton(
                      onPressed: () => context.go('/categories'),
                      child: const Text('Start shopping'),
                    ),
                  ],
                ),
              )
            else ...[
              ...cart.lines.map(
                (line) => Card(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                line.product.name,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                _money(line.product.effectivePriceKobo),
                                style: const TextStyle(
                                  color: AppTheme.primary,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Reduce quantity',
                          onPressed: () => ref
                              .read(cartProvider.notifier)
                              .decrement(line.product),
                          icon: const Icon(Icons.remove_circle_outline),
                        ),
                        Text(
                          '${line.quantity}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        IconButton(
                          tooltip: 'Increase quantity',
                          onPressed: cart.store == null
                              ? null
                              : () => ref
                                  .read(cartProvider.notifier)
                                  .add(line.product, store: cart.store!),
                          icon: const Icon(Icons.add_circle_outline),
                        ),
                        IconButton(
                          tooltip: 'Remove from bag',
                          onPressed: () => ref
                              .read(cartProvider.notifier)
                              .remove(line.product),
                          icon: const Icon(Icons.delete_outline),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Subtotal: ${_money(cart.subtotalKobo)}',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 18),
              PaxiButton(
                label: 'Continue to checkout',
                onPressed: () => context.go('/checkout'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

String _money(int kobo) => '₦${(kobo / 100).toStringAsFixed(2)}';
