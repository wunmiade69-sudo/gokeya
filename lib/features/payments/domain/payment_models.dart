// The payment records the GOKEYA backend returns.
//
// Every amount in these models is an INTEGER MINOR UNIT (kobo for NGN). The
// models mirror the fields the backend actually returns; a field the backend
// does not send is not invented here.

/// The values the checkout hands to the payment status screen.
///
/// The reference and the phone number are the two facts the backend needs to
/// find the payment again. The payment link is optional: it is only there so
/// the customer can continue to the provider's hosted checkout.
class PaymentStatusArguments {
  const PaymentStatusArguments({
    required this.reference,
    required this.phone,
    this.paymentLink,
    this.provider,
  });

  final String reference;
  final String phone;
  final String? paymentLink;
  final String? provider;
}

/// Hides all but the last four characters of a provider reference.
///
/// A provider reference is not a secret, but a receipt does not need to show
/// all of it, so only the last four characters are printed.
String maskProviderReference(String reference) {
  final value = reference.trim();
  if (value.isEmpty) return '';
  if (value.length <= 4) return '•' * value.length;
  return '${'•' * (value.length - 4)}${value.substring(value.length - 4)}';
}

/// True when [link] is an HTTPS payment link from a provider GOKEYA knows.
///
/// The provider's hosted checkout is opened outside the app, so the link is
/// checked before it is opened: a link that does not come from the provider
/// the checkout used is never followed.
bool isTrustedPaymentLink(String link, {String? provider}) {
  final uri = Uri.tryParse(link.trim());
  if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) return false;

  final host = uri.host.toLowerCase();
  final name = (provider ?? '').trim().toLowerCase();

  if (uri.port != 443 || uri.userInfo.isNotEmpty) return false;

  if (name == 'flutterwave') {
    // Exact sandbox host returned by the authenticated Flutterwave v3 API.
    // Other dev-flutterwave.com hosts and subdomains remain untrusted.
    return host == 'flutterwave.com' ||
        host.endsWith('.flutterwave.com') ||
        host == 'checkout-v2.dev-flutterwave.com';
  }
  if (name == 'paystack') {
    return host == 'paystack.com' || host.endsWith('.paystack.com');
  }

  // Unknown providers are not trusted payment destinations.
  return false;
}

/// A payment provider from the `payment_providers` catalogue.
class PaymentProviderOption {
  const PaymentProviderOption({
    required this.provider,
    required this.displayName,
    required this.isEnabled,
    required this.environment,
    required this.supportedCountries,
    required this.supportedCurrencies,
    required this.paymentMethods,
    this.capabilities = const <String, String>{},
  });

  final String provider;
  final String displayName;
  final bool isEnabled;
  final String environment;
  final List<String> supportedCountries;
  final List<String> supportedCurrencies;
  final List<String> paymentMethods;
  final Map<String, String> capabilities;

  /// True only for a provider that is switched on AND still in sandbox.
  ///
  /// GOKEYA does not take live payments until the owner approves them, so a
  /// live provider is never offered to a customer.
  bool get isUsable =>
      isEnabled &&
      environment.toLowerCase() == 'sandbox' &&
      capabilities['initiate_payment'] == 'confirmed';

  bool supportsCurrency(String currency) => supportedCurrencies
      .map((code) => code.trim().toUpperCase())
      .contains(currency.trim().toUpperCase());

  bool supportsCountry(String country) => supportedCountries
      .map((code) => code.trim().toUpperCase())
      .contains(country.trim().toUpperCase());

  factory PaymentProviderOption.fromMap(Map<String, dynamic> map) =>
      PaymentProviderOption(
        provider: _text(map['provider']),
        displayName: _text(map['display_name']).isEmpty
            ? _text(map['provider'])
            : _text(map['display_name']),
        // The available-methods RPC omits is_enabled because it has already
        // filtered disabled providers. A direct registry row must still say
        // true explicitly.
        isEnabled: map.containsKey('is_enabled')
            ? map['is_enabled'] == true
            : true,
        environment: _text(map['environment']),
        supportedCountries: _stringList(map['supported_countries']),
        supportedCurrencies: _stringList(map['supported_currencies']),
        paymentMethods: _stringList(map['payment_methods']),
        capabilities: _stringMap(map['capabilities']),
      );
}

/// The settlement currency and its minor-unit exponent.
class SettlementCurrency {
  const SettlementCurrency({
    required this.code,
    required this.exponent,
    required this.supported,
  });

  final String code;
  final int exponent;
  final List<String> supported;

  factory SettlementCurrency.fromSettings(Map<String, dynamic>? value) {
    final settings = value ?? <String, dynamic>{};
    final code = _text(settings['default']).trim().toUpperCase();
    final exponent = settings['minor_unit_exponent'] is int
        ? settings['minor_unit_exponent'] as int
        : int.tryParse('${settings['minor_unit_exponent']}') ?? 2;
    return SettlementCurrency(
      code: code.isEmpty ? 'NGN' : code,
      exponent: exponent < 0 ? 2 : exponent,
      supported: _stringList(settings['supported']),
    );
  }
}

/// One basket line. The client never sends a price: the price always comes
/// from the product record on the server.
class CheckoutItemInput {
  const CheckoutItemInput({required this.productId, required this.quantity});

  final String productId;
  final int quantity;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'product_id': productId,
        'quantity': quantity,
      };
}

/// The order totals the server calculated.
class CheckoutTotals {
  const CheckoutTotals({
    required this.subtotalKobo,
    required this.discountKobo,
    required this.merchantDiscountKobo,
    required this.platformDiscountKobo,
    required this.eligibleSubtotalKobo,
    required this.commissionKobo,
    required this.deliveryFeeKobo,
    required this.totalKobo,
    required this.isComplete,
  });

  const CheckoutTotals.empty()
      : subtotalKobo = 0,
        discountKobo = 0,
        merchantDiscountKobo = 0,
        platformDiscountKobo = 0,
        eligibleSubtotalKobo = 0,
        commissionKobo = 0,
        deliveryFeeKobo = 0,
        totalKobo = 0,
        isComplete = false;

  final int subtotalKobo;
  final int discountKobo;

  /// The part of the discount the store funded. It reduces the store's
  /// proceeds.
  final int merchantDiscountKobo;

  /// The part of the discount GOKEYA funded. It does NOT reduce the store's
  /// proceeds.
  final int platformDiscountKobo;

  final int eligibleSubtotalKobo;
  final int commissionKobo;
  final int deliveryFeeKobo;
  final int totalKobo;

  /// False when the server sent no totals, for example on an idempotent
  /// replay, where the server returns the first result without the split.
  final bool isComplete;

  factory CheckoutTotals.fromMap(Map<String, dynamic>? map) {
    if (map == null || map.isEmpty) return const CheckoutTotals.empty();
    return CheckoutTotals(
      subtotalKobo: _int(map['subtotal_kobo']),
      discountKobo: _int(map['discount_kobo']),
      merchantDiscountKobo: _int(map['merchant_discount_kobo']),
      platformDiscountKobo: _int(map['platform_discount_kobo']),
      eligibleSubtotalKobo: _int(map['eligible_subtotal_kobo']),
      commissionKobo: _int(map['commission_kobo']),
      deliveryFeeKobo: _int(map['delivery_fee_kobo']),
      totalKobo: _int(map['total_kobo']),
      isComplete: true,
    );
  }
}

/// One store's share of a checkout.
class CheckoutMerchantSplit {
  const CheckoutMerchantSplit({
    required this.merchantId,
    required this.subtotalKobo,
    required this.discountKobo,
    required this.merchantDiscountKobo,
    required this.platformDiscountKobo,
    required this.eligibleSubtotalKobo,
    required this.commissionKobo,
    required this.processingFeeKobo,
    required this.deliveryFeeKobo,
    required this.deliveryProceedsKobo,
    required this.totalKobo,
    required this.merchantNetKobo,
  });

  final String merchantId;
  final int subtotalKobo;
  final int discountKobo;
  final int merchantDiscountKobo;
  final int platformDiscountKobo;
  final int eligibleSubtotalKobo;
  final int commissionKobo;
  final int processingFeeKobo;
  final int deliveryFeeKobo;
  final int deliveryProceedsKobo;
  final int totalKobo;
  final int merchantNetKobo;

  factory CheckoutMerchantSplit.fromMap(Map<String, dynamic> map) =>
      CheckoutMerchantSplit(
        merchantId: _text(map['merchant_id']),
        subtotalKobo: _int(map['subtotal_kobo']),
        discountKobo: _int(map['discount_kobo']),
        merchantDiscountKobo: _int(map['merchant_discount_kobo']),
        platformDiscountKobo: _int(map['platform_discount_kobo']),
        eligibleSubtotalKobo: _int(map['eligible_subtotal_kobo']),
        commissionKobo: _int(map['commission_kobo']),
        processingFeeKobo: _int(map['processing_fee_kobo']),
        deliveryFeeKobo: _int(map['delivery_fee_kobo']),
        deliveryProceedsKobo: _int(map['delivery_proceeds_kobo']),
        totalKobo: _int(map['total_kobo']),
        merchantNetKobo: _int(map['merchant_net_kobo']),
      );
}

/// The answer of the `create-payment` Edge Function.
class CheckoutResult {
  const CheckoutResult({
    required this.orderId,
    required this.publicReference,
    required this.provider,
    required this.paymentLink,
    required this.currency,
    required this.countryCode,
    required this.totals,
    required this.merchants,
    required this.couponCode,
    required this.couponDiscountKobo,
    required this.referralDiscountKobo,
    required this.warnings,
    required this.idempotentReplay,
  });

  final String orderId;
  final String publicReference;
  final String provider;
  final String paymentLink;
  final String currency;
  final String countryCode;
  final CheckoutTotals totals;
  final List<CheckoutMerchantSplit> merchants;
  final String couponCode;
  final int couponDiscountKobo;
  final int referralDiscountKobo;
  final List<String> warnings;

  /// True when the server replayed an earlier attempt instead of starting a
  /// new one.
  final bool idempotentReplay;

  factory CheckoutResult.fromMap(Map<String, dynamic> map) => CheckoutResult(
        orderId: _text(map['order_id']),
        publicReference: _text(map['public_reference']),
        provider: _text(map['provider']),
        paymentLink: _text(map['payment_link']),
        currency: _text(map['currency']),
        countryCode: _text(map['country_code']),
        totals: CheckoutTotals.fromMap(_map(map['totals'])),
        merchants: _list(map['merchants'])
            .map(CheckoutMerchantSplit.fromMap)
            .toList(),
        couponCode: _text(map['coupon_code']),
        couponDiscountKobo: _int(map['coupon_discount_kobo']),
        referralDiscountKobo: _int(map['referral_discount_kobo']),
        warnings: _stringList(map['warnings']),
        idempotentReplay: map['idempotent_replay'] == true,
      );
}

/// The payment record the backend verified.
class PaymentRecord {
  const PaymentRecord({
    required this.paymentIntentId,
    required this.status,
    required this.provider,
    required this.providerReference,
    required this.amountKobo,
    required this.currency,
    required this.providerFeeKobo,
    required this.reconciliationStatus,
    required this.paidAt,
    required this.receiptNumber,
  });

  final String paymentIntentId;
  final String status;
  final String provider;
  final String providerReference;
  final int amountKobo;
  final String currency;
  final int providerFeeKobo;
  final String reconciliationStatus;
  final DateTime? paidAt;
  final String receiptNumber;

  /// True only when the backend says the payment settled and the amount was
  /// reconciled with the provider.
  bool get isVerifiedSuccessful =>
      (status == 'successful' || status == 'refunded') &&
      reconciliationStatus == 'verified';

  factory PaymentRecord.fromMap(Map<String, dynamic> map) => PaymentRecord(
        paymentIntentId: _text(map['payment_intent_id']),
        status: _text(map['status']),
        provider: _text(map['provider']),
        providerReference: _text(map['provider_reference']),
        amountKobo: _int(map['amount_kobo']),
        currency: _text(map['currency']),
        providerFeeKobo: _int(map['provider_fee_kobo']),
        reconciliationStatus: _text(map['reconciliation_status']),
        paidAt: _date(map['paid_at']),
        receiptNumber: _text(map['receipt_number']),
      );
}

/// One refund of an order.
class PaymentRefund {
  const PaymentRefund({
    required this.refundId,
    required this.amountKobo,
    required this.status,
    required this.reason,
    required this.refundType,
    required this.requestedAt,
  });

  final String refundId;
  final int amountKobo;

  /// The real backend value: `requested`, `processing`, `successful` or
  /// `failed`.
  final String status;
  final String reason;

  /// The real backend value: `full`, `partial` or `item`.
  final String refundType;
  final DateTime? requestedAt;

  factory PaymentRefund.fromMap(Map<String, dynamic> map) => PaymentRefund(
        refundId: _text(map['refund_id']),
        amountKobo: _int(map['amount_kobo']),
        status: _text(map['status']),
        reason: _text(map['reason']),
        refundType: _text(map['refund_type']),
        requestedAt: _date(map['requested_at']),
      );
}

/// The customer-facing payment state from `get_order_payment_status`.
class PaymentStatusReport {
  const PaymentStatusReport({
    required this.orderId,
    required this.publicReference,
    required this.orderStatus,
    required this.paymentState,
    required this.currency,
    required this.totalKobo,
    required this.payment,
    required this.refunds,
    required this.refundedKobo,
    required this.attemptCount,
    required this.receiptAvailable,
    required this.receiptNumber,
  });

  final String orderId;
  final String publicReference;
  final String orderStatus;

  /// The state the backend reports. An unknown state is shown verbatim.
  final String paymentState;
  final String currency;
  final int totalKobo;
  final PaymentRecord? payment;
  final List<PaymentRefund> refunds;
  final int refundedKobo;
  final int attemptCount;

  /// True when the backend holds a verified payment, so a receipt may be
  /// opened.
  final bool receiptAvailable;
  final String receiptNumber;

  /// True only when the backend reports a verified successful payment.
  ///
  /// A redirect, a returned URL or a local flag never makes a payment
  /// successful; only this does.
  bool get isVerifiedSuccessful =>
      paymentState == 'successful' && (payment?.isVerifiedSuccessful ?? false);

  factory PaymentStatusReport.fromMap(Map<String, dynamic> map) {
    final payment = _map(map['payment']);
    return PaymentStatusReport(
      orderId: _text(map['order_id']),
      publicReference: _text(map['public_reference']),
      orderStatus: _text(map['order_status']),
      paymentState: _text(map['payment_state']),
      currency: _text(map['currency']),
      totalKobo: _int(map['total_kobo']),
      payment: payment == null ? null : PaymentRecord.fromMap(payment),
      refunds: _list(map['refunds']).map(PaymentRefund.fromMap).toList(),
      refundedKobo: _int(map['refunded_kobo']),
      attemptCount: _int(map['attempt_count']),
      receiptAvailable: map['receipt_available'] == true,
      receiptNumber: _text(map['receipt_number']),
    );
  }
}

/// One store's part of a receipt.
class PaymentReceiptMerchant {
  const PaymentReceiptMerchant({
    required this.orderMerchantId,
    required this.merchantId,
    required this.storeName,
    required this.status,
    required this.subtotalKobo,
    required this.discountKobo,
    required this.commissionKobo,
    required this.deliveryFeeKobo,
    required this.totalKobo,
    required this.deliveredAt,
    required this.payoutEligibleAt,
  });

  final String orderMerchantId;
  final String merchantId;
  final String storeName;
  final String status;
  final int subtotalKobo;
  final int discountKobo;
  final int commissionKobo;
  final int deliveryFeeKobo;
  final int totalKobo;
  final DateTime? deliveredAt;
  final DateTime? payoutEligibleAt;

  factory PaymentReceiptMerchant.fromMap(Map<String, dynamic> map) =>
      PaymentReceiptMerchant(
        orderMerchantId: _text(map['order_merchant_id']),
        merchantId: _text(map['merchant_id']),
        storeName: _text(map['store_name']),
        status: _text(map['status']),
        subtotalKobo: _int(map['subtotal_kobo']),
        discountKobo: _int(map['discount_kobo']),
        commissionKobo: _int(map['commission_kobo']),
        deliveryFeeKobo: _int(map['delivery_fee_kobo']),
        totalKobo: _int(map['total_kobo']),
        deliveredAt: _date(map['delivered_at']),
        payoutEligibleAt: _date(map['payout_eligible_at']),
      );
}

/// One line of a receipt.
class PaymentReceiptItem {
  const PaymentReceiptItem({
    required this.productName,
    required this.variantName,
    required this.imageUrl,
    required this.quantity,
    required this.unitPriceKobo,
    required this.originalUnitPriceKobo,
    required this.discountKobo,
    required this.lineTotalKobo,
    required this.orderMerchantId,
  });

  final String productName;
  final String variantName;
  final String imageUrl;
  final int quantity;
  final int unitPriceKobo;
  final int originalUnitPriceKobo;
  final int discountKobo;
  final int lineTotalKobo;
  final String orderMerchantId;

  factory PaymentReceiptItem.fromMap(Map<String, dynamic> map) =>
      PaymentReceiptItem(
        productName: _text(map['product_name']),
        variantName: _text(map['variant_name']),
        imageUrl: _text(map['image_url']),
        quantity: _int(map['quantity']),
        unitPriceKobo: _int(map['unit_price_kobo']),
        originalUnitPriceKobo: _int(map['original_unit_price_kobo']),
        discountKobo: _int(map['discount_kobo']),
        lineTotalKobo: _int(map['line_total_kobo']),
        orderMerchantId: _text(map['order_merchant_id']),
      );
}

/// One refund on a receipt.
class PaymentReceiptRefund {
  const PaymentReceiptRefund({
    required this.amountKobo,
    required this.reason,
    required this.status,
    required this.requestedAt,
  });

  final int amountKobo;
  final String reason;
  final String status;
  final DateTime? requestedAt;

  factory PaymentReceiptRefund.fromMap(Map<String, dynamic> map) =>
      PaymentReceiptRefund(
        amountKobo: _int(map['amount_kobo']),
        reason: _text(map['reason']),
        status: _text(map['status']),
        requestedAt: _date(map['requested_at']),
      );
}

/// The verified receipt of a paid order.
class PaymentReceipt {
  const PaymentReceipt({
    required this.orderId,
    required this.publicReference,
    required this.createdAt,
    required this.orderStatus,
    required this.currency,
    required this.customerName,
    required this.customerEmail,
    required this.fulfilmentMethod,
    required this.houseAddress,
    required this.state,
    required this.lga,
    required this.subtotalKobo,
    required this.couponDiscountKobo,
    required this.referralDiscountKobo,
    required this.deliveryFeeKobo,
    required this.commissionKobo,
    required this.totalKobo,
    required this.payment,
    required this.merchants,
    required this.items,
    required this.refunds,
  });

  final String orderId;
  final String publicReference;
  final DateTime? createdAt;
  final String orderStatus;
  final String currency;
  final String customerName;
  final String customerEmail;
  final String fulfilmentMethod;
  final String houseAddress;
  final String state;
  final String lga;
  final int subtotalKobo;
  final int couponDiscountKobo;
  final int referralDiscountKobo;
  final int deliveryFeeKobo;
  final int commissionKobo;
  final int totalKobo;
  final PaymentRecord? payment;
  final List<PaymentReceiptMerchant> merchants;
  final List<PaymentReceiptItem> items;
  final List<PaymentReceiptRefund> refunds;

  /// The items of one store, in the order the receipt lists them.
  List<PaymentReceiptItem> itemsFor(String orderMerchantId) => items
      .where((item) => item.orderMerchantId == orderMerchantId)
      .toList(growable: false);

  factory PaymentReceipt.fromMap(Map<String, dynamic> map) {
    final payment = _map(map['payment']);
    return PaymentReceipt(
      orderId: _text(map['order_id']),
      publicReference: _text(map['public_reference']),
      createdAt: _date(map['created_at']),
      orderStatus: _text(map['status']),
      currency: _text(map['currency']),
      customerName: _text(map['customer_name']),
      customerEmail: _text(map['customer_email']),
      fulfilmentMethod: _text(map['fulfilment_method']),
      houseAddress: _text(map['house_address']),
      state: _text(map['state']),
      lga: _text(map['lga']),
      subtotalKobo: _int(map['subtotal_kobo']),
      couponDiscountKobo: _int(map['coupon_discount_kobo']),
      referralDiscountKobo: _int(map['referral_discount_kobo']),
      deliveryFeeKobo: _int(map['delivery_fee_kobo']),
      commissionKobo: _int(map['commission_kobo']),
      totalKobo: _int(map['total_kobo']),
      payment: payment == null ? null : PaymentRecord.fromMap(payment),
      merchants: _list(map['merchants'])
          .map(PaymentReceiptMerchant.fromMap)
          .toList(),
      items: _list(map['items']).map(PaymentReceiptItem.fromMap).toList(),
      refunds: _list(map['refunds']).map(PaymentReceiptRefund.fromMap).toList(),
    );
  }
}

int _int(Object? value) {
  if (value is int) return value;
  if (value is double) return value.round();
  return int.tryParse('$value') ?? 0;
}

String _text(Object? value) {
  if (value == null) return '';
  final text = value is String ? value : value.toString();
  return text.trim();
}

DateTime? _date(Object? value) {
  if (value == null) return null;
  final text = value.toString().trim();
  if (text.isEmpty) return null;
  return DateTime.tryParse(text);
}

Map<String, dynamic>? _map(Object? value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  return null;
}

List<Map<String, dynamic>> _list(Object? value) {
  if (value is! List) return const <Map<String, dynamic>>[];
  return value
      .map(_map)
      .whereType<Map<String, dynamic>>()
      .toList(growable: false);
}

List<String> _stringList(Object? value) {
  if (value is! List) return const <String>[];
  return value
      .map((item) => item.toString().trim())
      .where((item) => item.isNotEmpty)
      .toList(growable: false);
}

Map<String, String> _stringMap(Object? value) {
  if (value is! Map) return const <String, String>{};
  return value.map(
    (key, item) => MapEntry(key.toString(), item.toString().trim()),
  );
}
