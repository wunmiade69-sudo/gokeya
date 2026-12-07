import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminTransactionsPage extends ConsumerStatefulWidget {
  const AdminTransactionsPage({super.key});

  @override
  ConsumerState<AdminTransactionsPage> createState() =>
      _AdminTransactionsPageState();
}

class _AdminTransactionsPageState extends ConsumerState<AdminTransactionsPage> {
  final _search = TextEditingController();
  String _query = '';
  String? _busyOrder;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    ref.invalidate(adminTransactionsProvider(_query));
    ref.invalidate(adminRefundsProvider);
    await Future.wait([
      ref.read(adminTransactionsProvider(_query).future),
      ref.read(adminRefundsProvider.future),
    ]);
  }

  Future<void> _openRefund(AdminTransaction transaction) async {
    final amountController = TextEditingController(
      text: (transaction.totalKobo / 100).toStringAsFixed(0),
    );
    final reasonController = TextEditingController();
    final formKey = GlobalKey<FormState>();
    int? amountKobo;
    String reason = '';

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Initiate refund'),
        content: Form(
          key: formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AdminInfoBanner(
                text: 'Reference ${transaction.publicReference}  ·  captured ${formatKobo(transaction.totalKobo)}. '
                    'The Edge Function re-checks MFA, verified payment and cumulative refunds before contacting Flutterwave.',
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: amountController,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Amount (NGN)',
                  hintText: 'Whole naira, minimum 100',
                ),
                validator: (value) {
                  final amount = double.tryParse((value ?? '').trim()) ?? 0;
                  if (amount < 100) return 'Minimum refund is ₦100.';
                  if (amount != amount.roundToDouble()) {
                    return 'Use whole naira amounts only.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: reasonController,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Reason',
                  hintText: 'Why is this order being refunded?',
                ),
                validator: (value) => (value ?? '').trim().length < 3
                    ? 'A reason of at least 3 characters is required.'
                    : null,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              if (!(formKey.currentState?.validate() ?? false)) return;
              amountKobo =
                  (adminDouble(amountController.text) * 100).round();
              reason = reasonController.text.trim();
              Navigator.of(dialogContext).pop(true);
            },
            child: const Text('Initiate via Edge Function'),
          ),
        ],
      ),
    );
    amountController.dispose();
    reasonController.dispose();
    if (confirmed != true || amountKobo == null) return;

    setState(() => _busyOrder = transaction.orderId);
    final result = await ref.read(adminRepositoryProvider).requestRefund(
          orderId: transaction.orderId,
          amountKobo: amountKobo!,
          reason: reason,
    );
    if (!mounted) return;
    setState(() => _busyOrder = null);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(result.message)));
    if (result.ok) {
      ref.invalidate(adminTransactionsProvider(_query));
      ref.invalidate(adminRefundsProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final transactions = ref.watch(adminTransactionsProvider(_query));
    final refunds = ref.watch(adminRefundsProvider);
    final roles = ref.watch(adminRolesProvider);

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Transactions & refunds',
          subtitle: 'Payment intents and orders from the staff RPC. Refunds never edit payment state directly.',
          actions: [
            AdminSearchField(
              controller: _search,
              hint: 'Reference, order ID or merchant ID',
              onSubmitted: (value) => setState(() => _query = value.trim()),
            ),
            OutlinedButton.icon(
              onPressed: _refresh,
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: const Text('Refresh'),
            ),
          ],
        ),
        const Padding(
          padding: EdgeInsets.only(bottom: 18),
          child: AdminInfoBanner(
            text: 'Refunds are initiated only through the refund-flutterwave Edge Function. '
                'It verifies the captured Flutterwave transaction and owns every payment/refund state change; '
                'this screen cannot mark a payment refunded.',
            tone: AdminTone.warning,
          ),
        ),
        AdminPermissionNote(
          role: 'admin',
          message: 'Refund initiation requires the admin role and an MFA session. Backend enforcement is authoritative.',
        ),
        AdminAsyncView<List<AdminTransaction>>(
          value: transactions,
          onRetry: () => ref.invalidate(adminTransactionsProvider(_query)),
          emptyTitle: 'No transactions found',
          emptyMessage: _query.isEmpty
              ? 'admin_list_transactions returned no joined order/payment rows.'
              : 'No transaction matched "$_query" in the available RPC window.',
          builder: (rows) => AdminListPane(
            children: [
              for (final transaction in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              transaction.publicReference.isEmpty
                                  ? maskId(transaction.orderId)
                                  : transaction.publicReference,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          AdminStatusChip(transaction.status),
                        ],
                      ),
                      const SizedBox(height: 10),
                      AdminKeyValue('Customer', transaction.customerName),
                      AdminKeyValue('Merchant ID', maskId(transaction.merchantId), monospace: true),
                      AdminKeyValue('Total', formatKobo(transaction.totalKobo)),
                      AdminKeyValue(
                        'Breakdown',
                        'Subtotal ${formatKobo(transaction.subtotalKobo)}  ·  '
                            'Delivery ${formatKobo(transaction.deliveryFeeKobo)}  ·  '
                            'GOKEYA fee ${formatKobo(transaction.paxiFeeKobo)}',
                      ),
                      AdminKeyValue(
                        'Payment',
                        '${transaction.provider.isEmpty ? "none" : transaction.provider}  ·  '
                            '${maskId(transaction.providerReference)}',
                      ),
                      AdminKeyValue('Created', formatDate(transaction.createdAt, withTime: true)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          AdminStatusChip(
                            transaction.paymentStatus.isEmpty
                                ? 'no payment intent'
                                : transaction.paymentStatus,
                            compact: true,
                          ),
                          const Spacer(),
                          if (transaction.isRefundable &&
                              (roles.value?.can('admin') ?? false))
                            _busyOrder == transaction.orderId
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(strokeWidth: 2.2),
                                  )
                                : OutlinedButton.icon(
                                    onPressed: () => _openRefund(transaction),
                                    icon: const Icon(Icons.undo_rounded, size: 16),
                                    label: const Text('Refund'),
                                  ),
                        ],
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 26),
        const AdminSectionTitle('Refund records'),
        AdminAsyncView<List<AdminRefund>>(
          value: refunds,
          onRetry: () => ref.invalidate(adminRefundsProvider),
          emptyTitle: 'No refunds visible',
          emptyMessage: 'Refund rows are customer-scoped under current RLS. '
              'A staff read policy is needed to show all refund records here.',
          icon: Icons.receipt_long_outlined,
          builder: (rows) => AdminListPane(
            children: [
              for (final refund in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${formatKobo(refund.amountKobo)}  ·  ${maskId(refund.refundId)}',
                              style: const TextStyle(
                                  fontSize: 13, fontWeight: FontWeight.w700),
                            ),
                          ),
                          AdminStatusChip(refund.status),
                        ],
                      ),
                      const SizedBox(height: 8),
                      AdminKeyValue('Order', maskId(refund.orderId), monospace: true),
                      AdminKeyValue('Reason', refund.reason),
                      AdminKeyValue('Requested', formatDate(refund.requestedAt, withTime: true)),
                      if (refund.providerRefundId.isNotEmpty)
                        AdminKeyValue('Provider refund', maskId(refund.providerRefundId)),
                      if (refund.lastError.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: AdminInfoBanner(
                            text: refund.lastError,
                            tone: AdminTone.danger,
                          ),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
