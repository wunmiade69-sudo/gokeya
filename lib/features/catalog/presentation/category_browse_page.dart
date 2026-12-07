import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/network_image.dart';
import '../../catalog/domain/product_models.dart';

/// Categories backed by the real Supabase catalog RPC.
/// Foodstuffs and Drinks are first-class categories, not decorative tiles.
const List<({String id, String label, IconData icon})> kShopCategories = [
  (id: 'fashion', label: 'Fashion', icon: Icons.checkroom_outlined),
  (id: 'electronics', label: 'Electronics', icon: Icons.headphones_outlined),
  (id: 'beauty', label: 'Beauty', icon: Icons.spa_outlined),
  (id: 'foodstuffs', label: 'Foodstuffs', icon: Icons.local_grocery_store_outlined),
  (id: 'drinks', label: 'Drinks', icon: Icons.local_drink_outlined),
  (id: 'services', label: 'Services', icon: Icons.handyman_outlined),
  (id: 'mixed_retail', label: 'Mixed retail', icon: Icons.storefront_outlined),
];

/// The sort orders the public catalogue accepts.
const List<({String id, String label})> kCatalogSorts = [
  (id: 'newest', label: 'Newest'),
  (id: 'price_asc', label: 'Price: low to high'),
  (id: 'price_desc', label: 'Price: high to low'),
  (id: 'rating', label: 'Top rated'),
  (id: 'name', label: 'Name A–Z'),
];

/// One search request against the public catalogue.
@immutable
class CatalogQuery {
  const CatalogQuery({
    this.search = '',
    this.category = '',
    this.sort = 'newest',
    this.onSale = false,
    this.minRating,
    this.offset = 0,
  });

  final String search;
  final String category;
  final String sort;
  final bool onSale;
  final double? minRating;
  final int offset;

  Map<String, dynamic> toRpcParams() => {
        'p_search': search.trim().isEmpty ? null : search.trim(),
        'p_category': category.trim().isEmpty ? null : category.trim(),
        'p_min_price_kobo': null,
        'p_max_price_kobo': null,
        'p_on_sale': onSale ? true : null,
        'p_min_rating': minRating,
        'p_sort': sort,
        'p_limit': 24,
        'p_offset': offset,
      };

  @override
  bool operator ==(Object other) =>
      other is CatalogQuery &&
      other.search == search &&
      other.category == category &&
      other.sort == sort &&
      other.onSale == onSale &&
      other.minRating == minRating &&
      other.offset == offset;

  @override
  int get hashCode => Object.hash(
        search,
        category,
        sort,
        onSale,
        minRating,
        offset,
      );
}

/// A page of catalogue results.
@immutable
class CatalogResult {
  const CatalogResult({required this.items, required this.total});

  final List<Product> items;
  final int total;
}

/// Reads a page of approved products from the public catalogue.
final catalogResultsProvider =
    FutureProvider.family<CatalogResult, CatalogQuery>((ref, query) async {
  final response = await withRetry(
    () => Supabase.instance.client.rpc(
      'search_public_catalog',
      params: query.toRpcParams(),
    ),
  );
  if (response is! Map) return const CatalogResult(items: [], total: 0);
  final rawItems = (response['items'] as List?) ?? const [];
  final items = rawItems
      .map((row) => Product.fromMap(Map<String, dynamic>.from(row as Map)))
      .toList();
  final total = int.tryParse('${response['total'] ?? 0}') ?? items.length;
  return CatalogResult(items: items, total: total);
});

class CategoryBrowsePage extends ConsumerStatefulWidget {
  const CategoryBrowsePage({super.key, this.initialCategory = 'foodstuffs', this.initialSearch = ''});

  final String initialCategory;
  final String initialSearch;

  @override
  ConsumerState<CategoryBrowsePage> createState() => _CategoryBrowsePageState();
}

class _CategoryBrowsePageState extends ConsumerState<CategoryBrowsePage> {
  final _searchController = TextEditingController();
  late String _category;
  late String _search;
  String _sort = 'newest';
  bool _onSale = false;
  double? _minRating;
  int _loaded = 0;

  static const int _pageSize = 24;

  @override
  void initState() {
    super.initState();
    _category = kShopCategories.any((c) => c.id == widget.initialCategory)
        ? widget.initialCategory
        : 'foodstuffs';
    _search = widget.initialSearch;
    _searchController.text = widget.initialSearch;
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  CatalogQuery _query({int offset = 0}) => CatalogQuery(
        search: _search,
        category: _category,
        sort: _sort,
        onSale: _onSale,
        minRating: _minRating,
        offset: offset,
      );

  void _applySearch(String value) {
    setState(() {
      _search = value.trim();
      _loaded = 0;
    });
  }

  void _setCategory(String category) {
    setState(() {
      _category = category;
      _loaded = 0;
    });
  }

  void _setSort(String sort) {
    setState(() {
      _sort = sort;
      _loaded = 0;
    });
  }

  void _toggleOnSale() {
    setState(() {
      _onSale = !_onSale;
      _loaded = 0;
    });
  }

  void _setMinRating(double? rating) {
    setState(() {
      _minRating = _minRating == rating ? null : rating;
      _loaded = 0;
    });
  }

  void _clearFilters() {
    setState(() {
      _search = '';
      _searchController.clear();
      _category = 'foodstuffs';
      _sort = 'newest';
      _onSale = false;
      _minRating = null;
      _loaded = 0;
    });
  }

  /// Opens the store that sells [product].
  ///
  /// The storefront route is keyed by the public store slug, not by the
  /// merchant id. Shoppers cannot read the merchants table directly, so the
  /// slug is taken from the catalogue row and, when it is missing, resolved
  /// through the public product RPC.
  Future<void> _openStore(Product product) async {
    var slug = product.storeSlug;
    if (slug == null || slug.isEmpty) {
      try {
        final row = await Supabase.instance.client.rpc(
          'get_public_product',
          params: {'p_product_id': product.productId},
        );
        if (row is Map) {
          final resolved = row['store_slug'] as String?;
          if (resolved != null && resolved.trim().isNotEmpty) {
            slug = resolved.trim();
          }
        }
      } catch (_) {
        slug = null;
      }
    }
    if (!mounted) return;
    if (slug == null || slug.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('This store is not available for shopping right now.'),
        ),
      );
      return;
    }
    context.go('/store/$slug');
  }

  @override
  Widget build(BuildContext context) {
    final results = ref.watch(catalogResultsProvider(_query()));
    return Column(
      children: [
        _searchBar(),
        _categoryStrip(),
        _filterBar(),
        Expanded(
          child: results.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (error, __) => Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.cloud_off_outlined,
                      size: 44,
                      color: AppTheme.primary,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      friendlyNetworkError(error),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),
                    OutlinedButton.icon(
                      onPressed: () => ref.invalidate(
                        catalogResultsProvider(_query()),
                      ),
                      icon: const Icon(Icons.refresh_rounded),
                      label: const Text('Try again'),
                    ),
                  ],
                ),
              ),
            ),
            data: (result) {
              if (result.items.isEmpty) {
                return ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 40),
                    const Icon(
                      Icons.search_off_rounded,
                      size: 48,
                      color: AppTheme.primary,
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'No products match these filters.',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Try another search, or clear a filter to see more of the marketplace.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 18),
                    OutlinedButton.icon(
                      onPressed: _clearFilters,
                      icon: const Icon(Icons.filter_alt_off_outlined),
                      label: const Text('Clear filters'),
                    ),
                  ],
                );
              }
              final shown = _loaded == 0
                  ? result.items
                  : result.items.take(_loaded).toList();
              return Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 10, 20, 6),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        '${result.total} product${result.total == 1 ? '' : 's'} found',
                        style: const TextStyle(
                          color: Color(0xFF6B6480),
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  Expanded(
                    child: GridView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      gridDelegate:
                          const SliverGridDelegateWithMaxCrossAxisExtent(
                        maxCrossAxisExtent: 220,
                        mainAxisSpacing: 12,
                        crossAxisSpacing: 12,
                        childAspectRatio: 0.72,
                      ),
                      itemCount: shown.length,
                      itemBuilder: (_, index) =>
                          _productCard(context, shown[index]),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _searchBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      child: TextField(
        controller: _searchController,
        textInputAction: TextInputAction.search,
        onSubmitted: _applySearch,
        onChanged: (value) {
          // Search as the shopper types, but only once the term is meaningful.
          if (value.trim().isEmpty) {
            _applySearch('');
          }
        },
        decoration: InputDecoration(
          hintText: 'Search products and stores',
          prefixIcon: const Icon(Icons.search_rounded),
          suffixIcon: _searchController.text.isEmpty
              ? null
              : IconButton(
                  tooltip: 'Clear search',
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () {
                    _searchController.clear();
                    _applySearch('');
                  },
                ),
          filled: true,
          fillColor: const Color(0xFFF4EFFB),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: BorderSide.none,
          ),
        ),
      ),
    );
  }

  Widget _categoryStrip() {
    return SizedBox(
      height: 48,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: kShopCategories.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final c = kShopCategories[i];
          final selected = c.id == _category;
          return ChoiceChip(
            avatar: Icon(c.icon, size: 16),
            label: Text(c.label),
            selected: selected,
            onSelected: (_) => _setCategory(c.id),
            selectedColor: AppTheme.softLavender,
            labelStyle: TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontWeight: FontWeight.w700,
              color: selected ? AppTheme.primary : AppTheme.ink,
            ),
          );
        },
      ),
    );
  }

  Widget _filterBar() {
    return SizedBox(
      height: 48,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        children: [
          DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              value: _sort,
              isDense: true,
              borderRadius: BorderRadius.circular(12),
              items: kCatalogSorts
                  .map(
                    (s) => DropdownMenuItem<String>(
                      value: s.id,
                      child: Text(s.label),
                    ),
                  )
                  .toList(),
              onChanged: (value) {
                if (value != null) _setSort(value);
              },
            ),
          ),
          const SizedBox(width: 10),
          FilterChip(
            label: const Text('On sale'),
            avatar: const Icon(Icons.sell_outlined, size: 16),
            selected: _onSale,
            onSelected: (_) => _toggleOnSale(),
          ),
          const SizedBox(width: 10),
          for (final rating in const [4.0, 3.0])
            Padding(
              padding: const EdgeInsets.only(right: 10),
              child: FilterChip(
                label: Text('${rating.toInt()}★ & up'),
                selected: _minRating == rating,
                onSelected: (_) => _setMinRating(rating),
              ),
            ),
        ],
      ),
    );
  }

  Widget _productCard(BuildContext context, Product product) {
    final soldOut = product.stockStatus.value == 'out_of_stock';
    return Card(
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: InkWell(
        onTap: soldOut ? null : () => _openStore(product),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 1,
              child: product.imageUrl == null
                  ? Container(
                      color: AppTheme.softLavender,
                      child: const Icon(
                        Icons.image_outlined,
                        color: AppTheme.primary,
                      ),
                    )
                  : PaxiNetworkImage(
                      url: product.imageUrl!,
                      fit: BoxFit.cover,
                    ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      product.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontFamily: 'Plus Jakarta Sans',
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      product.storeName ?? 'GOKEYA store',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xFF6B6480),
                        fontSize: 11,
                      ),
                    ),
                    const Spacer(),
                    if (product.hasSale)
                      Text(
                        '₦${(product.priceKobo / 100).toStringAsFixed(2)}',
                        style: const TextStyle(
                          fontSize: 11,
                          decoration: TextDecoration.lineThrough,
                          color: Color(0xFF6B6480),
                        ),
                      ),
                    Text(
                      '₦${(product.effectivePriceKobo / 100).toStringAsFixed(2)}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 13,
                        color: AppTheme.primary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
