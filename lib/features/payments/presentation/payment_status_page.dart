// The customer payment status screen.
//
// What this screen is for:
//
//   * it asks the backend (`get_order_payment_status`) what really happened to
//     the payment;
//   * it NEVER shows success because the customer came back from the payment
//     page. Only a verified successful payment reported by the backend is
//     shown as a success;
//   * it shows the attempt count, the refund information and a link to the
//     receipt when the backend says a receipt is available;
//   * it lets the customer check again, either automatically or by hand.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/config/money.dart';
import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../domain/payment_models.dart';
import 'payment_providers.dart';

/// The states the backend can report that will not change on their own.
const Set<String> _terminalStates = <String>{
  'successful',
  'failed',
  'cancelled',
  'expired',
  'refund_completed',
  'refund_partial',
};

class PaymentStatusPage extends ConsumerStatefulWidget {
  const PaymentStatusPage({
    super.key,
    this.reference = '',
    this.phone = '',
    this.paymentLink,
    this.provider,
  });

  final String reference;
  final String phone;

  /// The provider's hosted checkout, when the checkout just created one.
  final String? paymentLink;

  /// The provider the checkout used.
  final String? provider;

  @override
  ConsumerState<PaymentStatusPage> createState() => _PaymentStatusPageState();
}

class _PaymentStatusPageState extends ConsumerState<PaymentStatusPage> {
  late final TextEditingController _reference;
  late final TextEditingController _phone;

  late (String, String) _query;
  PaymentStatusReport? _lastReport;
  Timer? _pollTimer;

  @override
  void initState() {
    super.initState();
    _reference = TextEditingController(text: widget.reference);
    _phone = TextEditingController(text: widget.phone);
    _query = (widget.reference.trim(), widget.phone.trim());
    _startPolling();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _reference.dispose();
    _phone.dispose();
    super.dispose();
  }

  /// Checks the payment again every 20 seconds while the payment is still
  /// being decided. A settled payment stops the polling.
  void _startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (!mounted) return;
      if (_query.$1.isEmpty || _query.$2.isEmpty) return;
      final report = _lastReport;
      if (report != null && _terminalStates.contains(report.paymentState)) {
        return;
      }
      ref.invalidate(paymentStatusProvider(_query));
    });
  }

  void _check({bool manual = false}) {
    final reference = _reference.text.trim();
    final phone = _phone.text.trim();
    if (reference.isEmpty || phone.isEmpty) {
      setState(() => _lastReport = null);
      return;
    }
    setState(() {
      _query = (reference, phone);
    });
    ref.invalidate(paymentStatusProvider(_query));
    if (manual) _startPolling();
  }

  Future<void> _openPaymentLink() async {
    final link = widget.paymentLink;
    if (link == null || link.isEmpty) return;
    if (!isTrustedPaymentLink(link, provider: widget.provider)) {
      _showMessage('We could not open a safe payment link. Please contact support.');
      return;
    }
    final uri = Uri.tryParse(link);
    if (uri == null) return;
    final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!opened) {
      _showMessage('We could not open the payment page. Please try again.');
    }
  }

  void _showMessage(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final status = ref.watch(paymentStatusProvider(_query));
    status.whenData((report) => _lastReport = report);

    final report = status.valueOrNull;
    final view = _stateView(report);

    return Scaffold(
      appBar: AppBar(title: const Text('Payment status')),
      body: RefreshIndicator(
        onRefresh: () async {
          _check();
          await ref.read(paymentStatusProvider(_query).future);
        },
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              'Payment status',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 6),
            const Text(
              'Your return from the payment page does not confirm a payment. '
              'GOKEYA verifies every transaction with the payment provider '
              'before it says a payment succeeded.',
            ),
            const SizedBox(height: 20),
            TextField(
              controller: _reference,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'Order reference',
                hintText: 'PAXI-...',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Phone number used at checkout',
              ),
            ),
            const SizedBox(height: 14),
            ElevatedButton(
              onPressed: () => _check(manual: true),
              child: const Text('I have paid — check status'),
            ),
            const SizedBox(height: 20),
            status.when(
              loading: () => const Padding(
                padding: EdgeInsets.symmetric(vertical: 40),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (error, __) => _MessageCard(
                icon: Icons.cloud_off_outlined,
                title: 'We could not read the payment status',
                message: friendlyNetworkError(
                  error,
                  fallback:
                      'We could not reach GOKEYA. Check your connection and try again.',
                ),
                tone: _CardTone.error,
                actionLabel: 'Try again',
                onAction: () => _check(manual: true),
              ),
              data: (data) {
                if (data == null) {
                  return const _MessageCard(
                    icon: Icons.receipt_long_outlined,
                    title: 'Enter your order details',
                    message:
                        'Enter the order reference and the phone number used '
                        'at checkout to see the payment status.',
                  );
                }
                return _statusBody(data, view);
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _statusBody(PaymentStatusReport report, _StateView view) {
    final currency = report.currency.isEmpty ? 'NGN' : report.currency;
    final exponent = minorUnitExponent(currency);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _MessageCard(
          icon: view.icon,
          title: view.title,
          message: view.message,
          tone: view.tone,
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _row('Order reference', report.publicReference),
                _row('Order status', report.orderStatus),
                _row('Payment state', report.paymentState),
                _row('Amount', formatMoney(report.totalKobo, currency: currency, exponent: exponent)),
                _row('Currency', currency),
                _row('Payment attempts', '${report.attemptCount}'),
                if (report.payment != null) ...[
                  _row('Payment provider', report.payment!.provider),
                  _row(
                    'Provider reference',
                    maskProviderReference(report.payment!.providerReference),
                  ),
                  _row('Provider status', report.payment!.status),
                  _row(
                    'Reconciliation',
                    report.payment!.reconciliationStatus,
                  ),
                  if (report.payment!.paidAt != null)
                    _row('Paid at', _date(report.payment!.paidAt!)),
                  if (report.payment!.receiptNumber.isNotEmpty)
                    _row('Receipt number', report.payment!.receiptNumber),
                ],
                if (report.refundedKobo > 0)
                  _row(
                    'Refunded',
                    formatMoney(
                      report.refundedKobo,
                      currency: currency,
                      exponent: exponent,
                    ),
                  ),
              ],
            ),
          ),
        ),
        if (report.refunds.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text('Refunds', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Card(
            child: Column(
              children: report.refunds
                  .map(
                    (refund) => ListTile(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 4,
                      ),
                      title: Text(
                        formatMoney(
                          refund.amountKobo,
                          currency: currency,
                          exponent: exponent,
                        ),
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        [
                          _refundLabel(refund.status),
                          if (refund.refundType.isNotEmpty)
                            _refundTypeLabel(refund.refundType),
                          if (refund.reason.isNotEmpty) refund.reason,
                        ].join(' · '),
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: refund.requestedAt == null
                          ? null
                          : Text(
                              _date(refund.requestedAt!),
                              style: const TextStyle(
                                fontSize: 11,
                                color: Color(0xFF6B6480),
                              ),
                            ),
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
        const SizedBox(height: 16),
        if (widget.paymentLink != null && widget.paymentLink!.isNotEmpty)
          OutlinedButton.icon(
            onPressed: _openPaymentLink,
            icon: const Icon(Icons.open_in_new, size: 18),
            label: const Text('Continue to payment'),
          ),
        if (report.receiptAvailable)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: ElevatedButton.icon(
              onPressed: () => context.go(
                '/payments/receipt',
                queryParameters: {
                  'ref': report.publicReference,
                },
                extra: PaymentStatusArguments(
                  reference: report.publicReference,
                  phone: _phone.text.trim(),
                ),
              ),
              icon: const Icon(Icons.receipt_long_outlined, size: 18),
              label: const Text('Open payment receipt'),
            ),
          ),
        const SizedBox(height: 10),
        TextButton.icon(
          onPressed: () => _check(manual: true),
          icon: const Icon(Icons.refresh, size: 18),
          label: const Text('Check again'),
        ),
        const SizedBox(height: 12),
        const Text(
          'Please do not pay again while a payment is still being confirmed. '
          'GOKEYA keeps one payment per attempt so you are not charged twice.',
          style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
        ),
      ],
    );
  }

  Widget _row(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 150,
              child: Text(
                label,
                style: const TextStyle(
                  fontSize: 12,
                  color: Color(0xFF6B6480),
                ),
              ),
            ),
            Expanded(
              child: Text(
                value.isEmpty ? 'Not available' : value,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      );
}

/// The customer-facing meaning of the state the backend reported.
class _StateView {
  const _StateView({
    required this.title,
    required this.message,
    required this.icon,
    required this.tone,
  });

  final String title;
  final String message;
  final IconData icon;
  final _CardTone tone;
}

/// Maps the backend state onto what the customer is told.
///
/// An unknown state is shown verbatim: the backend is the authority and GOKEYA
/// never hides a state it does not recognise.
_StateView _stateView(PaymentStatusReport? report) {
  if (report == null) {
    return const _StateView(
      title: 'No payment found yet',
      message:
          'We could not read a payment for those details yet. Check again '
          'in a moment.',
      icon: Icons.hourglass_empty,
      tone: _CardTone.info,
    );
  }

  final state = report.paymentState;
  switch (state) {
    case 'awaiting':
      return const _StateView(
        title: 'Awaiting payment',
        message:
            'We have your order. Complete the payment and GOKEYA will confirm '
            'it here.',
        icon: Icons.hourglass_empty,
        tone: _CardTone.info,
      );
    case 'processing':
      return const _StateView(
        title: 'Payment processing',
        message:
            'The payment provider is still confirming this payment. GOKEYA '
            'marks an order paid only after the provider confirms it.',
        icon: Icons.sync,
        tone: _CardTone.info,
      );
    case 'successful':
      if (!report.isVerifiedSuccessful) {
        return const _StateView(
          title: 'Payment confirmation pending',
          message:
              'The payment has not been verified with the provider yet, so it '
              'is not confirmed as successful.',
          icon: Icons.sync,
          tone: _CardTone.info,
        );
      }
      return const _StateView(
        title: 'Payment successful',
        message:
            'GOKEYA verified this payment with the payment provider. Your '
            'receipt is ready.',
        icon: Icons.check_circle_outline,
        tone: _CardTone.success,
      );
    case 'failed':
      return const _StateView(
        title: 'Payment failed',
        message:
            'The payment provider reported that this payment did not succeed. '
            'Nothing was charged.',
        icon: Icons.error_outline,
        tone: _CardTone.error,
      );
    case 'cancelled':
      return const _StateView(
        title: 'Payment cancelled',
        message: 'This payment was cancelled.',
        icon: Icons.cancel_outlined,
        tone: _CardTone.warning,
      );
    case 'duplicate_prevention':
      return const _StateView(
        title: 'Duplicate payment prevented',
        message:
            'More than one payment attempt was made for this order. GOKEYA '
            'keeps one payment and refuses the others, so you are not charged '
            'twice.',
        icon: Icons.shield_outlined,
        tone: _CardTone.warning,
      );
    case 'refund_pending':
      return const _StateView(
        title: 'Refund pending',
        message:
            'A refund has been requested and the payment provider is still '
            'processing it.',
        icon: Icons.replay_circle_filled_outlined,
        tone: _CardTone.warning,
      );
    case 'refund_completed':
      return const _StateView(
        title: 'Refund completed',
        message: 'This payment has been refunded in full.',
        icon: Icons.replay_circle_filled_outlined,
        tone: _CardTone.info,
      );
    case 'refund_partial':
      return const _StateView(
        title: 'Part of this payment was refunded',
        message:
            'Part of this payment has been refunded. The rest of the payment '
            'is unchanged.',
        icon: Icons.replay_circle_filled_outlined,
        tone: _CardTone.info,
      );
    case 'expired':
      return const _StateView(
        title: 'Payment expired',
        message:
            'This payment attempt expired before it was completed. Nothing was '
            'charged.',
        icon: Icons.timer_off_outlined,
        tone: _CardTone.warning,
      );
    default:
      return _StateView(
        title: state.isEmpty ? 'Unknown payment state' : state,
        message:
            'The backend reported this payment state: $state. GOKEYA does not '
            'have a message for it yet.',
        icon: Icons.help_outline,
        tone: _CardTone.info,
      );
  }
}

enum _CardTone { info, success, warning, error }

class _MessageCard extends StatelessWidget {
  const _MessageCard({
    required this.icon,
    required this.title,
    required this.message,
    this.tone = _CardTone.info,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String message;
  final _CardTone tone;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final color = switch (tone) {
      _CardTone.info => AppTheme.primary,
      _CardTone.success => const Color(0xFF15803D),
      _CardTone.warning => const Color(0xFFB45309),
      _CardTone.error => const Color(0xFFE11D48),
    };
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: color.withOpacity(0.07),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withOpacity(0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, color: color, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.ink,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            message,
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 13,
              height: 1.5,
              color: Color(0xFF4B3F63),
            ),
          ),
          if (actionLabel != null) ...[
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onAction, child: Text(actionLabel!)),
          ],
        ],
      ),
    );
  }
}

String _refundLabel(String status) => switch (status) {
      'requested' => 'Refund requested',
      'processing' => 'Refund processing',
      'successful' => 'Refund completed',
      'failed' => 'Refund failed',
      _ => status.isEmpty ? 'Refund' : status.replaceAll('_', ' '),
    };

String _refundTypeLabel(String type) => switch (type) {
      'full' => 'Full refund',
      'partial' => 'Partial refund',
      'item' => 'Item refund',
      _ => type.replaceAll('_', ' '),
    };

String _date(DateTime value) =>
    '${value.day.toString().padLeft(2, '0')}/'
    '${value.month.toString().padLeft(2, '0')}/'
    '${value.year.toString().padLeft(4, '0')}';
