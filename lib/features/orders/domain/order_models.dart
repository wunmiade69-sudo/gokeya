class MerchantOrder {
  const MerchantOrder({required this.orderId, required this.publicReference, required this.customerName, required this.customerPhone, required this.fulfilmentMethod, required this.totalKobo, required this.status, required this.createdAt, required this.items});
  final String orderId;
  final String publicReference;
  final String customerName;
  final String customerPhone;
  final String fulfilmentMethod;
  final int totalKobo;
  final String status;
  final DateTime createdAt;
  final List<OrderLine> items;

  factory MerchantOrder.fromMap(Map<String, dynamic> map) => MerchantOrder(
        orderId: map['order_id'] as String,
        publicReference: map['public_reference'] as String,
        customerName: map['customer_full_name'] as String,
        customerPhone: map['customer_phone'] as String,
        fulfilmentMethod: map['fulfilment_method'] as String,
        totalKobo: int.tryParse('${map['total_kobo']}') ?? 0,
        status: map['status'] as String,
        createdAt: DateTime.tryParse('${map['created_at']}') ?? DateTime.now(),
        items: ((map['items'] as List?) ?? const []).map((item) => OrderLine.fromMap(Map<String, dynamic>.from(item as Map))).toList(),
      );
}

class OrderLine {
  const OrderLine({required this.productName, required this.quantity, required this.totalKobo});
  final String productName;
  final int quantity;
  final int totalKobo;

  factory OrderLine.fromMap(Map<String, dynamic> map) => OrderLine(productName: map['product_name'] as String, quantity: int.tryParse('${map['quantity']}') ?? 0, totalKobo: int.tryParse('${map['line_total_kobo']}') ?? 0);
}
