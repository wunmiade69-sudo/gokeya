// The merchant financial area.
//
// Required DB tables (existing): merchant_payables, order_merchants,
// commission_records, merchant_payouts, ledger_entries.
//
// This screen is READ-ONLY. The financial tables grant a signed-in store owner
// SELECT only, so nothing here writes. Row Level Security is the security
// boundary: the policies let a store owner read their own payables, ledger,
// commission records and payouts, and nobody else's.
//
// Every amount is an INTEGER MINOR UNIT (kobo for NGN) and is formatted with
// the helpers in lib/core/config/money.dart. No amount is ever a double.
//
// The states shown here are the ones the database really stores:
//
//   merchant_payables  awaiting_delivery, waiting_period, eligible, on_hold,
//                      payout_processing, paid, reversed
//   merchant_payouts   requested, blocked, processing, paid, failed, reversed
//
// An amount is only ever described as eligible, processing, paid or failed.
// This screen never claims that money was transferred.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/money.dart';
import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import 'merchant_finance_providers.dart';

class MerchantFinancePage extends ConsumerWidget {
  const MerchantFinancePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final summary = ref.watch(merchantFinanceProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Finance'),
        actions: [
          IconButton(
            tooltip: 'Support',
            icon: const Icon(Icons.support_agent_outlined),
            onPressed: () => context.go('/support'),
          ),
        ],
      ),
      body: SafeArea(
        child: summary.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, __) => _ErrorState(
            message: friendlyNetworkError(
              error,
              fallback:
                  'We could not load your financial records just now. Please '
                  'try again in a moment.',
            ),
            onRetry: () => ref.invalidate(merchantFinanceProvider),
          ),
          data: (data) {
            if (data == null) {
              return const _EmptyState(
                icon: Icons.storefront_outlined,
                title: 'No store connected',
                message:
                    'Create a merchant profile first. Your sales, commission '
                    'and payout records appear here.',
              );
            }
            return RefreshIndicator(
              onRefresh: () => ref.refresh(merchantFinanceProvider.future),
              child: _FinanceBody(summary: data),
            );
          },
        ),
      ),
    );
  }
}

class _FinanceBody extends StatelessWidget {
  const _FinanceBody({required this.summary});

  final MerchantFinanceSummary summary;

  @override
  Widget build(BuildContext context) {
    if (summary.orders.isEmpty &&
        summary.payouts.isEmpty &&
        summary.ledgerEntries.isEmpty) {
      return ListView(
        children: const [
          SizedBox(height: 120),
          _EmptyState(
            icon: Icons.account_balance_wallet_outlined,
            title: 'No financial records yet',
            message:
                'Your sales, commission and payout records appear here as soon '
                'as an order is paid.',
          ),
        ],
      );
    }

    // The payout a payable was attached to. The payout carries the date the
    // money was actually settled, which is the only "paid" date that exists.
    final payoutsById = <String, MerchantPayout>{
      for (final payout in summary.payouts) payout.payoutId: payout,
    };

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
      children: [
        _OverviewSection(summary: summary),
        const SizedBox(height: 20),
        _PipelineSection(summary: summary),
        const SizedBox(height: 20),
        _OrdersSection(summary: summary, payoutsById: payoutsById),
        const SizedBox(height: 20),
        _PayoutsSection(summary: summary),
        const SizedBox(height: 20),
        _LedgerSection(summary: summary),
        const SizedBox(height: 20),
        const _ReadOnlyNote(),
      ],
    );
  }
}

/// The money headline: what the store sold and what GOKEYA owes the store.
class _OverviewSection extends StatelessWidget {
  const _OverviewSection({required this.summary});

  final MerchantFinanceSummary summary;

  @override
  Widget build(BuildContext context) {
    // Every amount below is a whole number of kobo. The parts are worked out
    // with integer arithmetic only.
    final gross = summary.grossSalesKobo;
    final commission = summary.commissionKobo;
    final discount = summary.merchantDiscountKobo;
    final delivery = summary.deliveryProceedsKobo;
    final net = summary.netProceedsKobo;
    final residual = net - (gross - discount - commission + delivery);
    final rate = _commissionRateBps(summary);

    return _Section(
      title: 'Sales and proceeds',
      subtitle: rate == null
          ? 'Amounts in kobo, taken from your own financial records'
          : 'GOKEYA commission ${_bpsLabel(rate)}',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _BigAmount(
                  label: 'Sales revenue (gross)',
                  amount: formatKobo(gross),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _BigAmount(
                  label: 'Net proceeds (owed to you)',
                  amount: formatKobo(net),
                  emphasised: true,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _MoneyRow(
                    'Sales revenue (gross product sales)',
                    formatKobo(gross),
                  ),
                  _MoneyRow(
                    'GOKEYA commission${rate == null ? '' : ' (${_bpsLabel(rate)})'}',
                    '-${formatKobo(commission)}',
                  ),
                  _MoneyRow(
                    'Store-funded discount',
                    '-${formatKobo(discount)}',
                  ),
                  _MoneyRow(
                    'Delivery proceeds (separate from product sales)',
                    formatKobo(delivery),
                  ),
                  if (residual != 0)
                    _MoneyRow(
                      'Refund and fee adjustments',
                      formatKobo(residual),
                    ),
                  const Divider(height: 20),
                  _MoneyRow(
                    'Net proceeds (what GOKEYA owes you)',
                    formatKobo(net),
                    emphasised: true,
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Delivery proceeds are delivery charges only and are shown apart '
            'from your product revenue. The commission is deducted from your '
            'eligible product sales after store-funded discounts, including '
            'every unit sold, never from delivery. It is not a customer fee '
            'or a customer discount.',
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Color(0xFF6B6480),
            ),
          ),
        ],
      ),
    );
  }
}

/// Where every owed amount currently sits.
class _PipelineSection extends StatelessWidget {
  const _PipelineSection({required this.summary});

  final MerchantFinanceSummary summary;

  @override
  Widget build(BuildContext context) {
    final rows = <_PipelineRow>[
      _PipelineRow(
        status: 'awaiting_delivery',
        label: 'Awaiting delivery',
        amountKobo: summary.awaitingDeliveryKobo,
        note: 'The delivery has not been verified yet.',
      ),
      _PipelineRow(
        status: 'waiting_period',
        label: '48-hour wait',
        amountKobo: summary.waitingPeriodKobo,
        note:
            'Delivery was verified. The amount becomes eligible for a payout '
            '48 hours after the delivery was recorded.',
      ),
      _PipelineRow(
        status: 'on_hold',
        label: 'On hold',
        amountKobo: summary.onHoldKobo,
        note:
            'Something has to be resolved first, such as a dispute or a refund '
            'request.',
      ),
      _PipelineRow(
        status: 'eligible',
        label: 'Eligible for payout',
        amountKobo: summary.eligibleKobo,
        note: 'Eligible is not paid. The amount may be requested for payout.',
      ),
      _PipelineRow(
        status: 'payout_processing',
        label: 'Payout processing',
        amountKobo: summary.processingKobo,
        note: 'A payout request for this amount is being processed.',
      ),
      _PipelineRow(
        status: 'paid',
        label: 'Paid',
        amountKobo: summary.paidKobo,
        note: 'The backend recorded this amount as settled in a payout.',
      ),
      _PipelineRow(
        status: 'reversed',
        label: 'Reversed',
        amountKobo: summary.reversedKobo,
        note: 'This amount was reversed and is no longer owed.',
      ),
    ];

    return _Section(
      title: 'Where the money is',
      subtitle: 'Each amount is shown in the state the database stores',
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final row in rows) ...[
                _PipelineTile(row: row),
                const SizedBox(height: 10),
              ],
              const Divider(height: 20),
              _MoneyRow(
                'Failed payouts (payout status failed)',
                formatKobo(summary.failedPayoutKobo),
                emphasised: true,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PipelineTile extends StatelessWidget {
  const _PipelineTile({required this.row});

  final _PipelineRow row;

  @override
  Widget build(BuildContext context) {
    final color = _payableStatusColor(row.status);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: color.withOpacity(0.07),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withOpacity(0.22)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  row.label,
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              Text(
                formatKobo(row.amountKobo),
                style: const TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.primary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            'Status: ${row.status}',
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 11,
              color: Color(0xFF6B6480),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            row.note,
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              height: 1.4,
              color: Color(0xFF4B3F63),
            ),
          ),
        ],
      ),
    );
  }
}

/// The money of every order, order by order.
class _OrdersSection extends StatelessWidget {
  const _OrdersSection({required this.summary, required this.payoutsById});

  final MerchantFinanceSummary summary;
  final Map<String, MerchantPayout> payoutsById;

  @override
  Widget build(BuildContext context) {
    return _Section(
      title: 'Orders',
      subtitle: '${summary.orders.length} orders with financial records',
      child: Column(
        children: [
          for (final order in summary.orders) ...[
            _OrderFinanceCard(order: order, payoutsById: payoutsById),
            const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}

class _OrderFinanceCard extends StatelessWidget {
  const _OrderFinanceCard({required this.order, required this.payoutsById});

  final MerchantFinanceOrder order;
  final Map<String, MerchantPayout> payoutsById;

  @override
  Widget build(BuildContext context) {
    return PaxiEntrance(
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: ExpansionTile(
          tilePadding: const EdgeInsets.fromLTRB(16, 10, 8, 10),
          title: Text(
            order.reference.isEmpty ? 'Order ${_shortId(order.orderId)}' : order.reference,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 14,
              fontWeight: FontWeight.w800,
            ),
          ),
          subtitle: Text(
            'Net ${formatKobo(order.netProceedsKobo)} · gross '
            '${formatKobo(order.grossSalesKobo)}',
            style: const TextStyle(fontSize: 12),
          ),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Divider(height: 1),
                  const SizedBox(height: 14),
                  _MoneyRow(
                    'Sales revenue (gross)',
                    formatKobo(order.grossSalesKobo),
                  ),
                  _MoneyRow(
                    'GOKEYA commission',
                    '-${formatKobo(order.commissionKobo)}',
                  ),
                  _MoneyRow(
                    'Delivery proceeds',
                    formatKobo(order.deliveryProceedsKobo),
                  ),
                  if (order.discountKobo != 0)
                    _MoneyRow(
                      'Store-funded discount',
                      '-${formatKobo(order.discountKobo)}',
                    ),
                  if (order.refundsKobo != 0)
                    _MoneyRow(
                      'Refund adjustments',
                      formatKobo(order.refundsKobo),
                    ),
                  const Divider(height: 18),
                  _MoneyRow(
                    'Net proceeds',
                    formatKobo(order.netProceedsKobo),
                    emphasised: true,
                  ),
                  const SizedBox(height: 14),
                  for (final payable in order.payables) ...[
                    _PayableTile(
                      payable: payable,
                      payout: payable.payoutId == null
                          ? null
                          : payoutsById[payable.payoutId],
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (order.commissions.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Commission records',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 6),
                    for (final commission in order.commissions)
                      _MoneyRow(
                        'Commission on ${formatKobo(commission.basisKobo)} at '
                        '${_bpsLabel(commission.rateBps)}',
                        formatKobo(commission.amountKobo),
                      ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One payable: the amount GOKEYA owes for one order, in one state.
class _PayableTile extends StatelessWidget {
  const _PayableTile({required this.payable, this.payout});

  final MerchantPayable payable;
  final MerchantPayout? payout;

  @override
  Widget build(BuildContext context) {
    final color = _payableStatusColor(payable.status);
    final settled = payout?.settledAt;

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withOpacity(0.28)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  _payableStatusLabel(payable.status),
                  style: TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: color,
                  ),
                ),
              ),
              Text(
                formatMoney(
                  payable.netKobo,
                  currency: payable.currency,
                  exponent: minorUnitExponent(payable.currency),
                ),
                style: const TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.ink,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            'Status: ${payable.status}',
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 11,
              color: Color(0xFF6B6480),
            ),
          ),
          const SizedBox(height: 8),
          _Fact(
            'Eligible after (48-hour wait)',
            payable.eligibleAt == null
                ? 'Not set yet'
                : _dateTime(payable.eligibleAt!),
          ),
          _Fact(
            'Paid at (payout settled)',
            settled == null ? 'Not settled' : _dateTime(settled),
          ),
          if (payable.holdReason != null && payable.holdReason!.isNotEmpty)
            _Fact('Hold reason', payable.holdReason!),
          _Fact('Delivery proceeds', formatKobo(payable.deliveryProceedsKobo)),
          _Fact('Recorded', payable.createdAt == null
              ? 'Not available'
              : _dateTime(payable.createdAt!)),
        ],
      ),
    );
  }
}

/// Every payout request this store has.
class _PayoutsSection extends StatelessWidget {
  const _PayoutsSection({required this.summary});

  final MerchantFinanceSummary summary;

  @override
  Widget build(BuildContext context) {
    if (summary.payouts.isEmpty) {
      return _Section(
        title: 'Payouts',
        subtitle: 'Requests to move money to this store',
        child: const _EmptyState(
          icon: Icons.payments_outlined,
          title: 'No payout requests yet',
          message:
              'A payout request appears here when an eligible amount is '
              'requested.',
        ),
      );
    }

    return _Section(
      title: 'Payouts',
      subtitle: 'Requests to move money to this store',
      child: Card(
        child: Column(
          children: [
            for (final payout in summary.payouts)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 4,
                ),
                title: Text(
                  formatMoney(
                    payout.amountKobo,
                    currency: payout.currency,
                    exponent: minorUnitExponent(payout.currency),
                  ),
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                subtitle: Text(
                  [
                    _payoutStatusLabel(payout.status),
                    'Status: ${payout.status}',
                    if (payout.providerReference != null &&
                        payout.providerReference!.isNotEmpty)
                      'Reference: ${payout.providerReference}',
                    if (payout.failureReason != null &&
                        payout.failureReason!.isNotEmpty)
                      'Reason: ${payout.failureReason}',
                  ].join(' · '),
                  style: const TextStyle(fontSize: 12),
                ),
                trailing: Text(
                  payout.requestedAt == null
                      ? ''
                      : _date(payout.requestedAt!),
                  style: const TextStyle(
                    fontSize: 11,
                    color: Color(0xFF6B6480),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// The append-only ledger of what GOKEYA owes the store.
class _LedgerSection extends StatelessWidget {
  const _LedgerSection({required this.summary});

  final MerchantFinanceSummary summary;

  @override
  Widget build(BuildContext context) {
    if (summary.ledgerEntries.isEmpty) {
      return _Section(
        title: 'Ledger',
        subtitle: 'Every movement of what GOKEYA owes you',
        child: const _EmptyState(
          icon: Icons.menu_book_outlined,
          title: 'No ledger entries yet',
          message:
              'Each sale, commission and payout is written to the ledger as '
              'it happens.',
        ),
      );
    }

    return _Section(
      title: 'Ledger',
      subtitle: 'Every movement of what GOKEYA owes you',
      child: Card(
        child: Column(
          children: [
            for (final entry in summary.ledgerEntries)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 2,
                ),
                title: Text(
                  _entryTypeLabel(entry.entryType),
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                subtitle: Text(
                  [
                    entry.direction == 'credit' ? 'Credit' : 'Debit',
                    if (entry.description != null && entry.description!.isNotEmpty)
                      entry.description!,
                    'Balance ${formatMoney(entry.runningBalanceKobo, currency: entry.currency, exponent: minorUnitExponent(entry.currency))}',
                  ].join(' · '),
                  style: const TextStyle(fontSize: 11),
                ),
                trailing: Text(
                  formatMoney(
                    entry.direction == 'credit'
                        ? entry.amountKobo
                        : -entry.amountKobo,
                    currency: entry.currency,
                    exponent: minorUnitExponent(entry.currency),
                  ),
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primary,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _ReadOnlyNote extends StatelessWidget {
  const _ReadOnlyNote();

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppTheme.softLavender.withOpacity(0.5),
          borderRadius: BorderRadius.circular(16),
        ),
        child: const Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.lock_outline, size: 18, color: AppTheme.primary),
            SizedBox(width: 10),
            Expanded(
              child: Text(
                'These records are read-only. GOKEYA never moves money from '
                'this screen: an amount is only eligible, processing, paid or '
                'failed, and only the backend can change that.',
                style: TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  height: 1.4,
                  color: Color(0xFF4B3F63),
                ),
              ),
            ),
          ],
        ),
      );
}

class _Section extends StatelessWidget {
  const _Section({
    required this.title,
    required this.child,
    this.subtitle,
  });

  final String title;
  final String? subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return PaxiEntrance(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: Theme.of(context).textTheme.titleLarge),
          if (subtitle != null) ...[
            const SizedBox(height: 2),
            Text(
              subtitle!,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 12,
                color: Color(0xFF6B6480),
              ),
            ),
          ],
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

class _BigAmount extends StatelessWidget {
  const _BigAmount({
    required this.label,
    required this.amount,
    this.emphasised = false,
  });

  final String label;
  final String amount;
  final bool emphasised;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: emphasised
            ? AppTheme.softLavender.withOpacity(0.6)
            : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.softLavender),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 11,
              color: Color(0xFF6B6480),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            amount,
            style: TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 20,
              fontWeight: FontWeight.w800,
              color: emphasised ? AppTheme.primaryDeep : AppTheme.ink,
            ),
          ),
        ],
      ),
    );
  }
}

class _MoneyRow extends StatelessWidget {
  const _MoneyRow(this.label, this.value, {this.emphasised = false});

  final String label;
  final String value;
  final bool emphasised;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(
              label,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 12,
                color: Color(0xFF6B6480),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Text(
            value,
            style: TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: emphasised ? 15 : 13,
              fontWeight: FontWeight.w800,
              color: emphasised ? AppTheme.primary : AppTheme.ink,
            ),
          ),
        ],
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 170,
            child: Text(
              label,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 11,
                color: Color(0xFF6B6480),
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                fontFamily: 'Inter',
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    required this.message,
  });

  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) => PaxiEntrance(
        child: Column(
          children: [
            Icon(icon, size: 42, color: AppTheme.primaryLight),
            const SizedBox(height: 14),
            Text(title, style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 6),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Text(
                message,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: Color(0xFF6B6480),
                ),
              ),
            ),
          ],
        ),
      );
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.cloud_off_outlined,
                size: 42,
                color: AppTheme.primaryLight,
              ),
              const SizedBox(height: 14),
              Text(
                'Financial records unavailable',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 6),
              Text(
                message,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: Color(0xFF6B6480),
                ),
              ),
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: const Text('Try again'),
              ),
            ],
          ),
        ),
      );
}

class _PipelineRow {
  const _PipelineRow({
    required this.status,
    required this.label,
    required this.amountKobo,
    required this.note,
  });

  final String status;
  final String label;
  final int amountKobo;
  final String note;
}

/// The commission rate the backend actually recorded, when every record
/// agrees. A mixed set of rates is never summarised into one number.
int? _commissionRateBps(MerchantFinanceSummary summary) {
  final rates = <int>{};
  for (final order in summary.orders) {
    for (final commission in order.commissions) {
      if (commission.rateBps > 0) rates.add(commission.rateBps);
    }
  }
  if (rates.length != 1) return null;
  return rates.first;
}

/// `500` is written as `5% (500 bps)`. The percentage is worked out with
/// integer arithmetic so no money figure ever becomes a double.
String _bpsLabel(int rateBps) {
  final whole = rateBps ~/ 100;
  final fraction = (rateBps % 100).toString().padLeft(2, '0');
  return '$whole.$fraction% ($rateBps bps)';
}

String _payableStatusLabel(String status) => switch (status) {
  'awaiting_delivery' => 'Awaiting delivery',
  'waiting_period' => '48-hour wait',
  'eligible' => 'Eligible for payout',
  'on_hold' => 'On hold',
  'payout_processing' => 'Payout processing',
  'paid' => 'Paid',
  'reversed' => 'Reversed',
  _ => status.isEmpty ? 'Unknown status' : status.replaceAll('_', ' '),
};

String _payoutStatusLabel(String status) => switch (status) {
  'requested' => 'Requested',
  'blocked' => 'Blocked',
  'processing' => 'Processing',
  'paid' => 'Paid',
  'failed' => 'Failed',
  'reversed' => 'Reversed',
  _ => status.isEmpty ? 'Unknown status' : status.replaceAll('_', ' '),
};

String _entryTypeLabel(String type) => switch (type) {
  'sale' => 'Sale',
  'commission' => 'GOKEYA commission',
  'merchant_discount' => 'Store-funded discount',
  'platform_discount_reimbursement' => 'GOKEYA-funded discount',
  'processing_fee' => 'Processing fee',
  'refund' => 'Refund',
  'refund_reversal' => 'Refund reversal',
  'delivery_proceeds' => 'Delivery proceeds',
  'payout' => 'Payout',
  'payout_reversal' => 'Payout reversal',
  'adjustment' => 'Adjustment',
  _ => type.isEmpty ? 'Entry' : type.replaceAll('_', ' '),
};

Color _payableStatusColor(String status) => switch (status) {
  'awaiting_delivery' => const Color(0xFFB45309),
  'waiting_period' => const Color(0xFFB45309),
  'eligible' => AppTheme.primary,
  'on_hold' => const Color(0xFFE11D48),
  'payout_processing' => const Color(0xFF2563EB),
  'paid' => const Color(0xFF15803D),
  'reversed' => const Color(0xFFE11D48),
  _ => const Color(0xFF6B6480),
};

String _shortId(String value) =>
    value.length <= 8 ? value : value.substring(value.length - 8);

String _date(DateTime value) {
  final local = value.toLocal();
  return '${local.day.toString().padLeft(2, '0')}/'
      '${local.month.toString().padLeft(2, '0')}/'
      '${local.year.toString().padLeft(4, '0')}';
}

String _dateTime(DateTime value) => '${_date(value)} ${_time(value)}';

String _time(DateTime value) {
  final local = value.toLocal();
  return '${local.hour.toString().padLeft(2, '0')}:'
      '${local.minute.toString().padLeft(2, '0')}';
}
