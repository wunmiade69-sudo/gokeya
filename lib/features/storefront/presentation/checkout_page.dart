// The GOKEYA checkout.
//
// The checkout calls the provider-independent `create-payment` Edge Function.
// The rules this screen keeps:
//
//   * the client NEVER sends a price. Only the product id and the quantity
//     travel; the server reads the price from the product record;
//   * every checkout carries a client-generated uuid v4 (`checkout_attempt_id`)
//     which is the idempotency key. The SAME id is sent again after a
//     network failure, so the server replays instead of charging twice. A
//     new id is only created for a new basket or after the server has
//     definitively refused the attempt;
//   * the payment methods come from the `payment_providers` catalogue and the
//     currency from `gokeya_financial_settings`. When no provider is usable
//     the screen says so and the pay button stays disabled;
//   * the server needs a Turnstile token on every checkout. This build has no
//     approved Turnstile native widget, so the pay button states the blocker
//     instead of pretending to pay;
//   * the order totals shown after the checkout is created are the SERVER's
//     numbers, never the client's estimate.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/money.dart';
import '../../../core/services/edge_functions.dart';
import '../../../core/services/haptics_service.dart';
import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../customer/presentation/saved_addresses.dart';
import '../../payments/domain/payment_models.dart';
import '../../payments/presentation/payment_providers.dart';
import 'checkout_attempt.dart';
import 'storefront_providers.dart';
import 'turnstile_token_provider.dart';

/// The server codes after which a checkout attempt is definitively finished.
///
/// A new attempt id is created for the next attempt; a request that only
/// failed because the network dropped keeps the same id.
const Set<String> _definitiveFailureCodes = <String>{
  'attempt_not_claimed',
  'provider_disabled',
  'provider_unknown',
  'provider_not_sandbox',
  'provider_unavailable',
  'currency_not_supported',
  'country_not_supported',
};

class CheckoutPage extends ConsumerStatefulWidget {
  const CheckoutPage({super.key});

  @override
  ConsumerState<CheckoutPage> createState() => _CheckoutPageState();
}

class _CheckoutPageState extends ConsumerState<CheckoutPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _address = TextEditingController();
  final _state = TextEditingController();
  final _lga = TextEditingController();
  final _landmark = TextEditingController();
  final _note = TextEditingController();
  final _promo = TextEditingController();

  bool _delivery = true;
  bool _loading = false;
  String? _error;
  String? _errorCode;
  String? _notice;
  String? _savedAddressId;
  String _selectedProvider = '';

  String? _checkoutAttemptId;
  String? _basketFingerprint;
  bool _attemptReady = false;

  /// The totals the server calculated. They replace the estimate as soon as
  /// the server has answered.
  CheckoutTotals? _serverTotals;
  int _couponDiscountKobo = 0;
  int _referralDiscountKobo = 0;
  List<String> _warnings = const <String>[];

  @override
  void initState() {
    super.initState();
    final store = ref.read(cartProvider).store;
    if (store != null) {
      _delivery = store.deliveryEnabled || !store.pickupEnabled;
    }
    _prepareAttempt();
  }

  @override
  void dispose() {
    for (final controller in [
      _name,
      _phone,
      _email,
      _address,
      _state,
      _lga,
      _landmark,
      _note,
      _promo,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  /// Loads the checkout attempt for the current basket, creating one when the
  /// basket has never been checked out.
  Future<void> _prepareAttempt() async {
    final fingerprint = _fingerprint(ref.read(cartProvider));
    final attempt = await CheckoutAttemptStore.loadOrCreate(fingerprint);
    if (!mounted) return;
    setState(() {
      _checkoutAttemptId = attempt.id;
      _basketFingerprint = fingerprint;
      _attemptReady = true;
    });
  }

  String _fingerprint(CartState cart) => checkoutBasketFingerprint(
        cart.lines.map(
          (line) => (
            productId: line.product.productId,
            quantity: line.quantity,
          ),
        ),
      );

  /// Fills the delivery fields from one of the customer's saved addresses.
  void _applySavedAddress(SavedAddress saved) {
    setState(() {
      _savedAddressId = saved.addressId;
      if (saved.fullName.isNotEmpty) _name.text = saved.fullName;
      if (saved.phone.isNotEmpty) _phone.text = saved.phone;
      _address.text = saved.summary;
      if (saved.state.isNotEmpty) _state.text = saved.state;
      if (saved.lga.isNotEmpty) _lga.text = saved.lga;
    });
  }

  /// Confirms the items are still available before the shopper is sent to
  /// payment. This mirrors the server's own stock rule, so the shopper gets a
  /// clear message instead of a failed payment.
  Future<void> _confirmAvailability(CartState cart) async {
    final client = ref.read(supabaseClientProvider);
    for (final line in cart.lines) {
      final availability = await client.rpc(
        'get_product_availability',
        params: {'p_product_id': line.product.productId},
      );
      if (availability is Map) {
        final status = '${availability['stock_status'] ?? ''}';
        final available =
            int.tryParse('${availability['available_quantity']}') ?? 0;
        if (status == 'out_of_stock') {
          throw const EdgeFunctionException(
            functionName: 'create-payment',
            statusCode: 409,
            code: 'stock_unavailable',
            message:
                'One of the items in your basket is no longer available. Please review your basket.',
          );
        }
        if (available < line.quantity) {
          throw EdgeFunctionException(
            functionName: 'create-payment',
            statusCode: 409,
            code: 'stock_unavailable',
            message:
                'Only $available of ${line.product.name} left. Please lower the quantity.',
          );
        }
      }
    }
  }

  Future<void> _pay() async {
    final cart = ref.read(cartProvider);
    if (cart.lines.isEmpty) {
      setState(() => _error = 'Your basket is empty.');
      return;
    }
    if (!_formKey.currentState!.validate()) return;

    final providers = ref.read(usablePaymentProvidersProvider).valueOrNull ??
        const <PaymentProviderOption>[];
    if (providers.isEmpty) {
      setState(() {
        _error =
            'Payments are not available yet. Please try again later or contact GOKEYA support.';
        _errorCode = 'provider_disabled';
      });
      return;
    }

    final provider = providers.firstWhere(
      (option) => option.provider == _selectedProvider,
      orElse: () => providers.first,
    );

    final turnstile = ref.read(turnstileTokenProvider);
    if (!turnstile.isAvailable) {
      setState(() {
        _error = kTurnstileUnavailableMessage;
        _errorCode = 'turnstile_unavailable';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
      _errorCode = null;
      _notice = null;
    });

    try {
      // The basket may have changed since this page was opened. A different
      // basket is a different checkout, so it gets its own attempt id.
      final fingerprint = _fingerprint(cart);
      var attemptId = _checkoutAttemptId;
      if (attemptId == null || fingerprint != _basketFingerprint) {
        final attempt = await CheckoutAttemptStore.loadOrCreate(fingerprint);
        attemptId = attempt.id;
        if (mounted) {
          setState(() {
            _checkoutAttemptId = attempt.id;
            _basketFingerprint = fingerprint;
          });
        }
      }

      await _confirmAvailability(cart);

      final token = await turnstile.obtainToken(action: 'checkout');
      if (token == null || token.trim().isEmpty) {
        throw const EdgeFunctionException(
          functionName: 'create-payment',
          statusCode: 400,
          code: 'turnstile_missing',
          message: kTurnstileUnavailableMessage,
        );
      }

      final currency = ref.read(settlementCurrencyProvider).valueOrNull;

      final result = await ref.read(paymentRepositoryProvider).createCheckout(
            checkoutAttemptId: attemptId,
            provider: provider.provider,
            items: cart.lines
                .map(
                  (line) => CheckoutItemInput(
                    productId: line.product.productId,
                    quantity: line.quantity,
                  ),
                )
                .toList(),
            customerFullName: _name.text.trim(),
            customerPhone: _phone.text.trim(),
            customerEmail: _email.text.trim(),
            fulfilmentMethod: _delivery ? 'delivery' : 'pickup',
            houseAddress: _delivery ? _address.text.trim() : null,
            state: _state.text.trim(),
            lga: _lga.text.trim(),
            landmark: _landmark.text.trim(),
            deliveryNote: _note.text.trim(),
            couponCode: _promo.text.trim().isEmpty
                ? null
                : _promo.text.trim().toUpperCase(),
            countryCode: 'NG',
            currency: currency?.code,
            turnstileToken: token,
          );

      if (!mounted) return;
      Haptics.success(ref);
      setState(() {
        _serverTotals = result.totals.isComplete ? result.totals : null;
        _couponDiscountKobo = result.couponDiscountKobo;
        _referralDiscountKobo = result.referralDiscountKobo;
        _warnings = result.warnings;
        _notice = result.idempotentReplay
            ? 'We already started this payment — resuming.'
            : null;
      });

      // The order exists now. The status screen is the honest place to be:
      // only the backend may say that a payment succeeded.
      context.go(
        '/payments/status',
        extra: PaymentStatusArguments(
          reference: result.publicReference,
          phone: _phone.text.trim(),
          paymentLink: result.paymentLink,
          provider: result.provider,
        ),
        queryParameters: {
          'ref': result.publicReference,
          'phone': _phone.text.trim(),
        },
      );
    } on EdgeFunctionException catch (error) {
      Haptics.impact(ref);
      if (_definitiveFailureCodes.contains(error.code)) {
        // The attempt is finished on the server. The next attempt is a new
        // one, with a new id.
        await CheckoutAttemptStore.clear();
        if (mounted) {
          setState(() {
            _checkoutAttemptId = null;
            _basketFingerprint = null;
          });
        }
      }
      if (!mounted) return;
      setState(() {
        _error = _checkoutErrorMessage(error);
        _errorCode = error.code;
      });
    } catch (error) {
      Haptics.impact(ref);
      if (!mounted) return;
      setState(() {
        _error = friendlyNetworkError(
          error,
          fallback:
              'We could not start checkout just now. Please check your connection and try again.',
        );
        _errorCode = null;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// The customer-facing reason for a refused checkout.
  String _checkoutErrorMessage(EdgeFunctionException error) {
    switch (error.code) {
      case 'attempt_in_progress':
        return 'This payment is already being prepared. Wait a moment and try again.';
      case 'security_check_failed':
      case 'turnstile_failed':
        return 'Secure checkout verification failed. Refresh the app and try again.';
      default:
        // The server's own message is the real reason. It is never replaced
        // with a generic "payment failed".
        return error.message;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cart = ref.watch(cartProvider);
    final providers =
        ref.watch(usablePaymentProvidersProvider).valueOrNull ??
            const <PaymentProviderOption>[];
    final currency = ref.watch(settlementCurrencyProvider).valueOrNull;
    final currencyCode = currency?.code ?? 'NGN';
    final exponent = currency?.exponent ?? minorUnitExponent(currencyCode);

    final selectedProvider = providers.firstWhere(
      (option) => option.provider == _selectedProvider,
      orElse: () => providers.isEmpty
          ? const PaymentProviderOption(
              provider: '',
              displayName: '',
              isEnabled: false,
              environment: '',
              supportedCountries: <String>[],
              supportedCurrencies: <String>[],
              paymentMethods: <String>[],
              capabilities: <String, String>{},
            )
          : providers.first,
    );

    final turnstile = ref.read(turnstileTokenProvider);
    final paymentsUnavailable = providers.isEmpty;
    final verificationUnavailable = !turnstile.isAvailable;
    final canPay = !paymentsUnavailable &&
        !verificationUnavailable &&
        !_loading &&
        _attemptReady;

    final payLabel = _loading
        ? 'Preparing your payment…'
        : paymentsUnavailable
            ? 'Payments are not available yet'
            : verificationUnavailable
                ? 'Secure checkout verification is not available yet'
                : 'Continue to secure payment';

    final serverTotals = _serverTotals;
    final estimatedDeliveryKobo =
        _delivery ? (cart.store?.defaultDeliveryFeeKobo ?? 0) : 0;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Checkout'),
        actions: [
          IconButton(
            onPressed: () => context.go('/order-lookup'),
            icon: const Icon(Icons.receipt_long_outlined),
            tooltip: 'Track an order',
          ),
        ],
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              'Your order',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            ...cart.lines.map(
              (line) => ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(line.product.name),
                subtitle: Text('Quantity: ${line.quantity}'),
                trailing: Text(
                  formatMoney(
                    line.product.effectivePriceKobo * line.quantity,
                    currency: currencyCode,
                    exponent: exponent,
                  ),
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ),
            const Divider(),
            Text('Payment method', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            if (paymentsUnavailable)
              _NoticeCard(
                icon: Icons.info_outline,
                title: 'Payments are not available yet',
                message:
                    'No payment method is switched on for GOKEYA at the moment, '
                    'so a payment cannot be started. Please try again later or '
                    'contact GOKEYA support.',
                tone: _NoticeTone.warning,
              )
            else ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: providers
                    .map(
                      (option) => ChoiceChip(
                        label: Text(option.displayName),
                        selected: option.provider == selectedProvider.provider,
                        onSelected: (_) => setState(
                          () => _selectedProvider = option.provider,
                        ),
                      ),
                    )
                    .toList(),
              ),
              const SizedBox(height: 8),
              Text(
                'Paying in $currencyCode · Nigeria (NG)',
                style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
              ),
            ],
            const Divider(),
            Text('Fulfilment', style: Theme.of(context).textTheme.titleLarge),
            if (cart.store?.deliveryEnabled == true &&
                cart.store?.pickupEnabled == true)
              SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(value: true, label: Text('Delivery')),
                  ButtonSegment(value: false, label: Text('Pickup')),
                ],
                selected: {_delivery},
                onSelectionChanged: (value) =>
                    setState(() => _delivery = value.first),
              )
            else
              Text(
                cart.store?.deliveryEnabled == true
                    ? 'Delivery only'
                    : 'Pickup only',
              ),
            if (_delivery && (cart.store?.deliveryTerms.isNotEmpty ?? false))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Text(cart.store!.deliveryTerms),
              ),
            if (!_delivery &&
                (cart.store?.pickupInstructions.isNotEmpty ?? false))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Text(cart.store!.pickupInstructions),
              ),
            const SizedBox(height: 16),
            if (_delivery) _savedAddressPicker(),
            _field(_name, 'Full name'),
            _field(_phone, 'Phone number', keyboard: TextInputType.phone),
            _field(
              _email,
              'Email/Gmail',
              keyboard: TextInputType.emailAddress,
            ),
            if (_delivery) ...[
              _field(_address, 'House/address'),
              _field(_state, 'State'),
              _field(_lga, 'LGA'),
              _field(_landmark, 'Landmark', required: false),
            ],
            _field(
              _note,
              'Delivery or pickup note',
              maxLines: 2,
              required: false,
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _promo,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'Promo code (optional)',
                hintText: 'Enter a GOKEYA promo code',
                prefixIcon: Icon(Icons.local_offer_outlined),
              ),
            ),
            const Padding(
              padding: EdgeInsets.only(top: 6, left: 4),
              child: Text(
                'Your discount is calculated and confirmed by GOKEYA before payment.',
                style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
              ),
            ),
            if (verificationUnavailable) ...[
              const SizedBox(height: 12),
              _NoticeCard(
                icon: Icons.shield_outlined,
                title: 'Secure checkout verification is not available',
                message: kTurnstileUnavailableMessage,
                tone: _NoticeTone.warning,
              ),
            ],
            if (_warnings.isNotEmpty) ...[
              const SizedBox(height: 12),
              for (final warning in _warnings)
                _NoticeCard(
                  icon: Icons.info_outline,
                  title: 'Payment notice',
                  message: warning,
                  tone: _NoticeTone.info,
                ),
            ],
            if (_notice != null) ...[
              const SizedBox(height: 12),
              _NoticeCard(
                icon: Icons.info_outline,
                title: 'Payment in progress',
                message: _notice!,
                tone: _NoticeTone.info,
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 12),
              _NoticeCard(
                icon: Icons.error_outline,
                title: 'We could not start your payment',
                message: _error!,
                detail: _errorCode,
                tone: _NoticeTone.error,
              ),
            ],
            const SizedBox(height: 12),
            const Divider(),
            Text(
              'Order summary',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 4),
            _summaryRow(
              'Subtotal',
              formatMoney(
                serverTotals?.subtotalKobo ?? cart.subtotalKobo,
                currency: currencyCode,
                exponent: exponent,
              ),
            ),
            if (serverTotals != null &&
                serverTotals.discountKobo >
                    _couponDiscountKobo + _referralDiscountKobo)
              _summaryRow(
                'Discount',
                '-${formatMoney(serverTotals.discountKobo - _couponDiscountKobo - _referralDiscountKobo, currency: currencyCode, exponent: exponent)}',
              ),
            if (_couponDiscountKobo > 0)
              _summaryRow(
                'Voucher',
                '-${formatMoney(_couponDiscountKobo, currency: currencyCode, exponent: exponent)}',
              ),
            if (_referralDiscountKobo > 0)
              _summaryRow(
                'Referral discount',
                '-${formatMoney(_referralDiscountKobo, currency: currencyCode, exponent: exponent)}',
              ),
            _summaryRow(
              _delivery ? 'Delivery' : 'Pickup',
              formatMoney(
                serverTotals?.deliveryFeeKobo ?? estimatedDeliveryKobo,
                currency: currencyCode,
                exponent: exponent,
              ),
            ),
            const SizedBox(height: 4),
            _summaryRow(
              'Total',
              formatMoney(
                serverTotals?.totalKobo ??
                    (cart.subtotalKobo + estimatedDeliveryKobo),
                currency: currencyCode,
                exponent: exponent,
              ),
              emphasised: true,
            ),
            if (serverTotals == null)
              const Padding(
                padding: EdgeInsets.only(top: 4, left: 4),
                child: Text(
                  'The total shown here is an estimate. GOKEYA confirms the '
                  'final amount before the payment starts.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                ),
              ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: canPay ? _pay : null,
              child: Text(payLabel),
            ),
          ],
        ),
      ),
    );
  }

  Widget _summaryRow(
    String label,
    String amount, {
    bool emphasised = false,
    String? detail,
  }) {
    final style = emphasised
        ? const TextStyle(
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 16,
            fontWeight: FontWeight.w800,
            color: AppTheme.primary,
          )
        : const TextStyle(fontSize: 13);
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label, style: style),
              Text(amount, style: style),
            ],
          ),
          if (detail != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                detail,
                style: const TextStyle(
                  fontSize: 11,
                  color: Color(0xFF6B6480),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _savedAddressPicker() {
    final saved = ref.watch(savedAddressesProvider);
    return saved.maybeWhen(
      data: (addresses) {
        if (addresses.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Use a saved address',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: addresses
                    .map(
                      (address) => ChoiceChip(
                        label: Text(
                          address.isDefault
                              ? '${address.label} (default)'
                              : address.label,
                        ),
                        selected: _savedAddressId == address.addressId,
                        onSelected: (_) => _applySavedAddress(address),
                      ),
                    )
                    .toList(),
              ),
            ],
          ),
        );
      },
      orElse: () => const SizedBox.shrink(),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    TextInputType? keyboard,
    int? maxLines,
    bool required = true,
  }) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: controller,
          keyboardType: keyboard,
          maxLines: maxLines ?? 1,
          decoration: InputDecoration(labelText: label),
          validator: required
              ? (value) =>
                  value == null || value.trim().isEmpty ? 'Enter $label.' : null
              : null,
        ),
      );
}

enum _NoticeTone { info, warning, error }

/// A small branded banner for the states a checkout can be in.
class _NoticeCard extends StatelessWidget {
  const _NoticeCard({
    required this.icon,
    required this.title,
    required this.message,
    this.detail,
    this.tone = _NoticeTone.info,
  });

  final IconData icon;
  final String title;
  final String message;
  final String? detail;
  final _NoticeTone tone;

  @override
  Widget build(BuildContext context) {
    final color = switch (tone) {
      _NoticeTone.info => AppTheme.primary,
      _NoticeTone.warning => const Color(0xFFB45309),
      _NoticeTone.error => const Color(0xFFE11D48),
    };
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withOpacity(0.07),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withOpacity(0.25)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.ink,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  message,
                  style: const TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 12,
                    height: 1.45,
                    color: Color(0xFF4B3F63),
                  ),
                ),
                if (detail != null && detail!.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Reason: $detail',
                    style: const TextStyle(
                      fontFamily: 'Inter',
                      fontSize: 11,
                      color: Color(0xFF6B6480),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
