import 'package:supabase_flutter/supabase_flutter.dart';

import '../domain/order_models.dart';

class OrderRepository {
  OrderRepository(this._client);
  final SupabaseClient _client;

  Future<List<MerchantOrder>> listMerchantOrders(String merchantId) async {
    final response = await _client.rpc('merchant_orders', params: {'p_merchant_id': merchantId});
    final rows = (response as List?) ?? const [];
    return rows.map((row) => MerchantOrder.fromMap(Map<String, dynamic>.from(row as Map))).toList();
  }

  Future<void> updateStatus({required String orderId, required String nextStatus, String? reason}) async {
    await _client.rpc('merchant_update_order_status', params: {'p_order_id': orderId, 'p_next_status': nextStatus, 'p_reason': reason});
  }
}
