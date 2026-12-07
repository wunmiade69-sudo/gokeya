// The branded Payment Receipt.
//
// The label on this document is exactly "Payment Receipt". It is never called
// a tax invoice and never called a receipt on its own.
//
// The receipt is rendered ONLY from the backend's verified records:
//
//   * `get_order_payment_status` decides whether a receipt may be shown at
//     all. If the backend does not report a verified successful payment, this
//     screen shows the payment state instead of a receipt;
//   * `get_order_receipt` (for the signed-in owner) or
//     `get_public_order_receipt` (reference plus phone) returns the receipt
//     itself. The backend refuses a receipt until a payment has been
//     verified.
//
// Card numbers and raw provider payloads are never shown: only the provider
// name, a masked provider reference, the amount, the currency, the date and
// the receipt number.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:printing/printing.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/config/money.dart';
import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../domain/payment_models.dart';
import 'payment_providers.dart';
import 'payment_receipt_pdf.dart';

class PaymentReceiptPage extends ConsumerStatefulWidget {
  const PaymentReceiptPage({
    super.key,
    this.reference = '',
    this.phone = '',
  });

  final String reference;
  final String phone;

  @override
  ConsumerState<PaymentReceiptPage> createState() => _PaymentReceiptPageState();
}

class _PaymentReceiptPageState extends ConsumerState<PaymentReceiptPage> {
  late final TextEditingController _reference;
  late final TextEditingController _phone;
  late (String, String) _query;

  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _reference = TextEditingController(text: widget.reference);
    _phone = TextEditingController(text: widget.phone);
    _query = (widget.reference.trim(), widget.phone.trim());
  }

  @override
  void dispose() {
    _reference.dispose();
    _phone.dispose();
    super.dispose();
  }

  void _check() {
    setState(() {
      _query = (_reference.text.trim(), _phone.text.trim());
    });
    ref.invalidate(paymentStatusProvider(_query));
    ref.invalidate(paymentReceiptProvider(_query));
  }

  void _message(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  /// Prints the receipt, or saves it as a PDF through the system dialog.
  Future<void> _print(PaymentReceipt receipt) async {
    setState(() => _busy = true);
    try {
      final bytes = await buildPaymentReceiptPdf(receipt);
      await Printing.layoutPdf(
        name: 'GOKEYA Payment Receipt',
        onLayout: (_) async => bytes,
      );
    } catch (_) {
      _message('We could not prepare the Payment Receipt for printing.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Shares the Payment Receipt through the platform share sheet.
  Future<void> _share(PaymentReceipt receipt) async {
    setState(() => _busy = true);
    try {
      final bytes = await buildPaymentReceiptPdf(receipt);
      final renderObject = context.findRenderObject();
      final box = renderObject is RenderBox ? renderObject : null;
      await Share.shareXFiles(
        [
          XFile.fromData(
            bytes,
            mimeType: 'application/pdf',
            name: 'gokeya-payment-receipt.pdf',
          ),
        ],
        subject: 'GOKEYA Payment Receipt',
        text: 'GOKEYA Payment Receipt ${receipt.publicReference}',
        sharePositionOrigin:
            box == null ? null : box.localToGlobal(Offset.zero) & box.size,
      );
    } catch (_) {
      _message('We could not share the Payment Receipt.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final status = ref.watch(paymentStatusProvider(_query));
    final catalogue = ref.watch(paymentProviderCatalogProvider).valueOrNull ??
        const <PaymentProviderOption>[];

    return Scaffold(
      appBar: AppBar(title: const Text('Payment Receipt')),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            'Payment Receipt',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 6),
          const Text(
            'A Payment Receipt is only issued for a payment GOKEYA has verified '
            'with the payment provider.',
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
            onPressed: _check,
            child: const Text('Find receipt'),
          ),
          const SizedBox(height: 20),
          status.when(
            loading: () => const Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (error, __) => _MessageCard(
              icon: Icons.cloud_off_outlined,
              title: 'We could not read the payment',
              message: friendlyNetworkError(
                error,
                fallback:
                    'We could not reach GOKEYA. Check your connection and try again.',
              ),
              tone: _CardTone.error,
              actionLabel: 'Try again',
              onAction: _check,
            ),
            data: (report) {
              if (report == null) {
                return const _MessageCard(
                  icon: Icons.receipt_long_outlined,
                  title: 'Enter your order details',
                  message:
                      'Enter the order reference and the phone number used at '
                      'checkout to open your Payment Receipt.',
                );
              }
              if (!report.receiptAvailable) {
                // The backend has no verified payment for this order, so no
                // receipt is rendered. The payment state is shown instead.
                return _MessageCard(
                  icon: Icons.info_outline,
                  title: 'No Payment Receipt yet',
                  message:
                      'GOKEYA has not verified a payment for this order yet, '
                      'so a Payment Receipt cannot be issued. The payment '
                      'state is: ${report.paymentState}.',
                  tone: _CardTone.warning,
                  actionLabel: 'Open payment status',
                  onAction: () => context.go(
                    '/payments/status',
                    queryParameters: {
                      'ref': report.publicReference,
                      'phone': _phone.text.trim(),
                    },
                  ),
                );
              }
              return _receiptSection(catalogue);
            },
          ),
        ],
      ),
    );
  }

  Widget _receiptSection(List<PaymentProviderOption> catalogue) {
    final receipt = ref.watch(paymentReceiptProvider(_query));

    return receipt.when(
      loading: () => const Padding(
        padding: EdgeInsets.symmetric(vertical: 40),
        child: Center(child: CircularProgressIndicator()),
      ),
      error: (error, __) => _MessageCard(
        icon: Icons.cloud_off_outlined,
        title: 'We could not open the Payment Receipt',
        message: friendlyNetworkError(
          error,
          fallback:
              'We could not reach GOKEYA. Check your connection and try again.',
        ),
        tone: _CardTone.error,
        actionLabel: 'Try again',
        onAction: () => ref.invalidate(paymentReceiptProvider(_query)),
      ),
      data: (data) {
        if (data == null) return const SizedBox.shrink();
        return _ReceiptBody(
          receipt: data,
          catalogue: catalogue,
          busy: _busy,
          onPrint: () => _print(data),
          onShare: () => _share(data),
        );
      },
    );
  }
}

class _ReceiptBody extends StatelessWidget {
  const _ReceiptBody({
    required this.receipt,
    required this.catalogue,
    required this.busy,
    required this.onPrint,
    required this.onShare,
  });

  final PaymentReceipt receipt;
  final List<PaymentProviderOption> catalogue;
  final bool busy;
  final VoidCallback onPrint;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final currency = receipt.currency.isEmpty ? 'NGN' : receipt.currency;
    final exponent = minorUnitExponent(currency);
    final payment = receipt.payment;

    final providerName = payment == null
        ? ''
        : _providerDisplayName(catalogue, payment.provider);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [AppTheme.primaryDeep, AppTheme.primary],
            ),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'GOKEYA',
                style: TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  letterSpacing: 3,
                  color: AppTheme.gold,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Payment Receipt',
                style: TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                receipt.publicReference.isEmpty
                    ? 'Receipt number not available'
                    : 'Receipt ${_receiptNumber(receipt)}',
                style: const TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: AppTheme.softGold,
                ),
              ),
              const SizedBox(height: 14),
              Text(
                formatMoney(
                  receipt.totalKobo,
                  currency: currency,
                  exponent: exponent,
                ),
                style: const TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 26,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
              Text(
                'Paid · $currency',
                style: const TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: Colors.white70,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _row('Receipt number', _receiptNumber(receipt)),
                _row('Date', _date(receipt.createdAt)),
                _row('Customer', receipt.customerName),
                if (receipt.customerEmail.isNotEmpty)
                  _row('Email', receipt.customerEmail),
                _row('Order reference', receipt.publicReference),
                _row('Order status', receipt.orderStatus),
                _row('Fulfilment', receipt.fulfilmentMethod),
                if (receipt.houseAddress.isNotEmpty)
                  _row(
                    'Delivery address',
                    [
                      receipt.houseAddress,
                      receipt.lga,
                      receipt.state,
                    ].where((part) => part.isNotEmpty).join(', '),
                  ),
                if (payment != null) ...[
                  _row('Payment method', providerName),
                  _row(
                    'Provider reference',
                    maskProviderReference(payment.providerReference),
                  ),
                  _row('Payment status', payment.status),
                  if (payment.paidAt != null)
                    _row('Paid at', _date(payment.paidAt)),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text('Stores', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        if (receipt.merchants.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No store breakdown was returned for this order.'),
            ),
          )
        else
          ...receipt.merchants.map(
            (merchant) => _StoreCard(
              merchant: merchant,
              items: receipt.itemsFor(merchant.orderMerchantId),
              currency: currency,
              exponent: exponent,
            ),
          ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                _row(
                  'Subtotal',
                  formatMoney(
                    receipt.subtotalKobo,
                    currency: currency,
                    exponent: exponent,
                  ),
                ),
                if (receipt.couponDiscountKobo > 0)
                  _row(
                    'Voucher discount',
                    '-${formatMoney(receipt.couponDiscountKobo, currency: currency, exponent: exponent)}',
                  ),
                if (receipt.referralDiscountKobo > 0)
                  _row(
                    'Referral discount',
                    '-${formatMoney(receipt.referralDiscountKobo, currency: currency, exponent: exponent)}',
                  ),
                _row(
                  'Delivery',
                  formatMoney(
                    receipt.deliveryFeeKobo,
                    currency: currency,
                    exponent: exponent,
                  ),
                ),
                const Divider(height: 18),
                _row(
                  'Total paid',
                  formatMoney(
                    receipt.totalKobo,
                    currency: currency,
                    exponent: exponent,
                  ),
                  emphasised: true,
                ),
              ],
            ),
          ),
        ),
        if (receipt.refunds.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text('Refunds', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Card(
            child: Column(
              children: receipt.refunds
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
                          if (refund.reason.isNotEmpty) refund.reason,
                        ].join(' · '),
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: refund.requestedAt == null
                          ? null
                          : Text(
                              _date(refund.requestedAt),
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
        const SizedBox(height: 20),
        ElevatedButton.icon(
          onPressed: busy ? null : onPrint,
          icon: const Icon(Icons.print_outlined, size: 18),
          label: const Text('Print or save as PDF'),
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: busy ? null : onShare,
          icon: const Icon(Icons.ios_share, size: 18),
          label: const Text('Share Payment Receipt'),
        ),
        const SizedBox(height: 12),
        const Text(
          'Card numbers and raw provider payloads are never shown on a '
          'Payment Receipt.',
          style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
        ),
      ],
    );
  }

  Widget _row(String label, String value, {bool emphasised = false}) {
    final style = emphasised
        ? const TextStyle(
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 15,
            fontWeight: FontWeight.w800,
            color: AppTheme.primary,
          )
        : const TextStyle(fontSize: 13);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
            ),
          ),
          Expanded(
            child: Text(
              value.isEmpty ? 'Not available' : value,
              style: style,
            ),
          ),
        ],
      ),
    );
  }
}

class _StoreCard extends StatelessWidget {
  const _StoreCard({
    required this.merchant,
    required this.items,
    required this.currency,
    required this.exponent,
  });

  final PaymentReceiptMerchant merchant;
  final List<PaymentReceiptItem> items;
  final String currency;
  final int exponent;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      merchant.storeName.isEmpty
                          ? 'GOKEYA store'
                          : merchant.storeName,
                      style: const TextStyle(
                        fontFamily: 'Plus Jakarta Sans',
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  Text(
                    merchant.status,
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF6B6480),
                    ),
                  ),
                ],
              ),
              const Divider(height: 18),
              if (items.isEmpty)
                const Text(
                  'No item details were returned for this store.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                )
              else
                ...items.map(
                  (item) => Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Text(
                            '${item.quantity} × ${item.productName}'
                            '${item.variantName.isEmpty ? '' : ' (${item.variantName})'}',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                        Text(
                          formatMoney(
                            item.lineTotalKobo,
                            currency: currency,
                            exponent: exponent,
                          ),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              const Divider(height: 18),
              _amountRow('Subtotal', merchant.subtotalKobo),
              if (merchant.discountKobo > 0)
                _amountRow('Discount', -merchant.discountKobo),
              _amountRow('Delivery', merchant.deliveryFeeKobo),
              _amountRow('Store total', merchant.totalKobo),
            ],
          ),
        ),
      ),
    );
  }

  Widget _amountRow(String label, int amountKobo) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              label,
              style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
            ),
            Text(
              formatMoney(
                amountKobo,
                currency: currency,
                exponent: exponent,
              ),
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
            ),
          ],
        ),
      );
}

enum _CardTone { info, warning, error }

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

String _receiptNumber(PaymentReceipt receipt) {
  final number = receipt.payment?.receiptNumber ?? '';
  if (number.isNotEmpty) return number;
  if (receipt.publicReference.isEmpty) return 'Not available';
  return 'PAX-${receipt.publicReference}';
}

/// The name the customer knows the payment provider by.
String _providerDisplayName(
  List<PaymentProviderOption> catalogue,
  String provider,
) {
  for (final option in catalogue) {
    if (option.provider == provider) return option.displayName;
  }
  return provider;
}

String _refundLabel(String status) => switch (status) {
      'requested' => 'Refund requested',
      'processing' => 'Refund processing',
      'successful' => 'Refund completed',
      'failed' => 'Refund failed',
      _ => status.isEmpty ? 'Refund' : status.replaceAll('_', ' '),
    };

String _date(DateTime? value) {
  if (value == null) return 'Not available';
  final local = value.toLocal();
  return '${local.day.toString().padLeft(2, '0')}/'
      '${local.month.toString().padLeft(2, '0')}/'
      '${local.year.toString().padLeft(4, '0')}';
}
