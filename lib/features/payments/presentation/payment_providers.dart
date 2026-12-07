// Riverpod providers for the payment screens.
//
// The payment backend is read through RLS-scoped queries and the backend's
// own RPCs, so the database remains the security boundary. Nothing in this
// file filters by role or by ownership in the client.

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/services/edge_functions.dart';
import '../../auth/presentation/auth_providers.dart';
import '../data/payment_repository.dart';
import '../domain/payment_models.dart';

final paymentRepositoryProvider = Provider<PaymentRepository>((ref) {
  final client = ref.watch(supabaseClientProvider);
  final environment = ref.watch(appEnvironmentProvider);

  final edgeFunctions = EdgeFunctionClient(
    supabaseUrl: environment.supabaseUrl,
    anonKey: environment.supabaseAnonKey,
    // A customer call always carries the signed-in customer's own token.
    accessTokenReader: () => client.auth.currentSession?.accessToken,
  );
  ref.onDispose(edgeFunctions.dispose);

  return PaymentRepository(client: client, edgeFunctions: edgeFunctions);
});

/// Every provider GOKEYA knows about, enabled or not.
final paymentProviderCatalogProvider =
    FutureProvider<List<PaymentProviderOption>>((ref) async {
  return ref.watch(paymentRepositoryProvider).listPaymentProviders();
});

/// The settlement currency GOKEYA charges in.
final settlementCurrencyProvider = FutureProvider<SettlementCurrency>((ref) async {
  return ref.watch(paymentRepositoryProvider).settlementCurrency();
});

/// The providers a customer may choose.
///
/// A provider is only offered when the catalogue says it is enabled AND it
/// is still in sandbox, AND it accepts the settlement currency and the
/// customer's country. When the list is empty the checkout says so honestly
/// instead of pretending a payment can be made.
final usablePaymentProvidersProvider =
    FutureProvider<List<PaymentProviderOption>>((ref) async {
  final currency = await ref.watch(settlementCurrencyProvider.future);
  return ref.read(paymentRepositoryProvider).listAvailablePaymentProviders(
        countryCode: 'NG',
        currency: currency.code,
      );
});

/// The payment state of one order, looked up by reference and phone.
final paymentStatusProvider =
    FutureProvider.family<PaymentStatusReport?, (String, String)>((ref, query) async {
  final reference = query.$1.trim();
  final phone = query.$2.trim();
  if (reference.isEmpty || phone.isEmpty) return null;
  return ref
      .watch(paymentRepositoryProvider)
      .fetchPaymentStatus(publicReference: reference, customerPhone: phone);
});

/// The verified receipt of one paid order.
final paymentReceiptProvider =
    FutureProvider.family<PaymentReceipt?, (String, String)>((ref, query) async {
  final reference = query.$1.trim();
  final phone = query.$2.trim();
  if (reference.isEmpty) return null;
  return ref
      .watch(paymentRepositoryProvider)
      .fetchReceipt(publicReference: reference, customerPhone: phone);
});
