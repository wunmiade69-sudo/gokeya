// The single place the GOKEYA app talks to the payment backend.
//
// Every read comes from the backend's own RPCs, and every write goes through
// the `create-payment` Edge Function with the signed-in customer's session.
// Nothing here trusts a value the client calculated: prices, totals, discounts
// and commission are always the server's numbers.

import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/edge_functions.dart';
import '../../../core/services/network_resilience.dart';
import '../domain/payment_models.dart';

class PaymentRepository {
  PaymentRepository({
    required this.client,
    required this.edgeFunctions,
  });

  final SupabaseClient client;
  final EdgeFunctionClient edgeFunctions;

  /// The payment providers GOKEYA knows about.
  ///
  /// The catalogue is readable by anon and authenticated callers. The server
  /// still decides whether a provider may be used for a real checkout.
  Future<List<PaymentProviderOption>> listPaymentProviders() async {
    final rows = await withRetry(
      () => client.from('payment_providers').select(
            'provider, display_name, is_enabled, environment, '
            'supported_countries, supported_currencies, payment_methods',
          ),
    );
    return rows
        .map((row) => PaymentProviderOption.fromMap(row))
        .toList(growable: false);
  }

  /// Payment methods the backend has both enabled and approved for checkout.
  ///
  /// This is deliberately separate from [listPaymentProviders]: the registry
  /// is useful for display, but a customer must only be offered a provider
  /// whose `initiate_payment` capability is confirmed by the database.
  Future<List<PaymentProviderOption>> listAvailablePaymentProviders({
    String countryCode = 'NG',
    String currency = 'NGN',
  }) async {
    final response = await withRetry(
      () => client.rpc(
        'get_available_payment_methods',
        params: {
          'p_country_code': countryCode.trim().toUpperCase(),
          'p_currency': currency.trim().toUpperCase(),
        },
      ),
    );
    final map = _asMap(response);
    final providers = map['providers'];
    if (providers is! List) return const <PaymentProviderOption>[];
    return providers
        .whereType<Map>()
        .map((row) => PaymentProviderOption.fromMap(
              Map<String, dynamic>.from(row),
            ))
        .where((provider) => provider.isUsable)
        .toList(growable: false);
  }

  /// The settlement currency and its minor-unit exponent.
  Future<SettlementCurrency> settlementCurrency() async {
    final rows = await withRetry(
      () => client
          .from('gokeya_financial_settings')
          .select('setting_key, setting_value')
          .eq('setting_key', 'currency'),
    );
    final row = rows.isEmpty ? null : rows.first['setting_value'];
    return SettlementCurrency.fromSettings(
      row is Map ? Map<String, dynamic>.from(row) : null,
    );
  }

  /// Starts a checkout.
  ///
  /// [checkoutAttemptId] is the client's idempotency key: the SAME id is sent
  /// again when a request fails because the network dropped, so the server
  /// replays the first answer instead of charging twice.
  Future<CheckoutResult> createCheckout({
    required String checkoutAttemptId,
    required String provider,
    required List<CheckoutItemInput> items,
    required String customerFullName,
    required String customerPhone,
    required String customerEmail,
    required String fulfilmentMethod,
    required String turnstileToken,
    String? houseAddress,
    String? state,
    String? lga,
    String? landmark,
    String? deliveryNote,
    String? couponCode,
    String? referralCode,
    String countryCode = 'NG',
    String? currency,
  }) async {
    final body = <String, dynamic>{
      'provider': provider,
      'checkout_attempt_id': checkoutAttemptId,
      // Only the product and the quantity travel: the price always comes
      // from the product record on the server.
      'items': items.map((item) => item.toJson()).toList(),
      'customer_full_name': customerFullName,
      'customer_phone': customerPhone,
      'customer_email': customerEmail,
      'fulfilment_method': fulfilmentMethod,
      'house_address': houseAddress,
      'state': state,
      'lga': lga,
      'landmark': landmark,
      'delivery_note': deliveryNote,
      'coupon_code': couponCode,
      'referral_code': referralCode,
      'country_code': countryCode,
      'currency': currency,
      'turnstile_token': turnstileToken,
    };

    final response = await edgeFunctions.invoke(
      'create-payment',
      body: body,
    );
    return CheckoutResult.fromMap(response.data);
  }

  /// The customer-facing payment state of an order.
  Future<PaymentStatusReport> fetchPaymentStatus({
    required String publicReference,
    required String customerPhone,
  }) async {
    final response = await withRetry(
      () => client.rpc(
        'get_order_payment_status',
        params: {
          'p_public_reference': publicReference.trim(),
          'p_customer_phone': customerPhone.trim(),
        },
      ),
    );
    return PaymentStatusReport.fromMap(_asMap(response));
  }

  /// The verified receipt of a paid order.
  ///
  /// A signed-in customer opens their own receipt with `get_order_receipt`.
  /// A customer without a session, or a customer whose session does not own
  /// the order, uses `get_public_order_receipt` with the reference and the
  /// phone number used at checkout. The backend refuses a receipt until a
  /// payment has been verified.
  Future<PaymentReceipt> fetchReceipt({
    required String publicReference,
    required String customerPhone,
  }) async {
    final reference = publicReference.trim();

    if (client.auth.currentSession != null) {
      try {
        final response = await withRetry(
          () => client.rpc(
            'get_order_receipt',
            params: {'p_public_reference': reference},
          ),
        );
        return PaymentReceipt.fromMap(_asMap(response));
      } catch (_) {
        // The signed-in caller does not own this order. The public receipt
        // below still requires the phone number used at checkout.
      }
    }

    Object? lastError;
    for (final phone in _phoneVariants(customerPhone)) {
      try {
        final response = await withRetry(
          () => client.rpc(
            'get_public_order_receipt',
            params: {
              'p_public_reference': reference,
              'p_customer_phone': phone,
            },
          ),
        );
        return PaymentReceipt.fromMap(_asMap(response));
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError ?? StateError('The receipt could not be opened.');
  }

  /// The phone number exactly as it was typed, and the digits only version.
  ///
  /// The public receipt matches the stored phone number exactly, while the
  /// payment status ignores every non-digit. Both are tried so a customer
  /// who typed a formatted number is still recognised.
  List<String> _phoneVariants(String phone) {
    final trimmed = phone.trim();
    final digits = trimmed.replaceAll(RegExp(r'[^0-9]'), '');
    final variants = <String>[];
    if (trimmed.isNotEmpty) variants.add(trimmed);
    if (digits.isNotEmpty && !variants.contains(digits)) variants.add(digits);
    if (variants.isEmpty) variants.add(trimmed);
    return variants;
  }
}

Map<String, dynamic> _asMap(Object? value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  return <String, dynamic>{};
}
