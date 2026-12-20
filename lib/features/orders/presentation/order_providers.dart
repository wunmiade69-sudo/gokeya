import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/presentation/auth_providers.dart';
import '../../merchant/presentation/merchant_providers.dart';
import '../data/order_repository.dart';
import '../domain/order_models.dart';

final orderRepositoryProvider = Provider<OrderRepository>((ref) => OrderRepository(ref.watch(supabaseClientProvider)));

final merchantOrdersProvider = FutureProvider.autoDispose<List<MerchantOrder>>((ref) async {
  final merchant = await ref.watch(myMerchantProvider.future);
  if (merchant == null) return [];
  return ref.watch(orderRepositoryProvider).listMerchantOrders(merchant.merchantId);
});
