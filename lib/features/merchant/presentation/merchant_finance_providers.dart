// The merchant financial records.
//
// Every query here goes straight to the backend with the merchant's own
// session. Row Level Security is the security boundary: the policies in
// `supabase/migrations/0049_payment_architecture.sql` only let a store owner
// read their own payables, ledger, commission records and payouts. No filter
// is added in the client to stand in for that.

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/network_resilience.dart';
import '../../auth/presentation/auth_providers.dart';

/// One row of `merchant_payables`: what GOKEYA owes a store for one order.
class MerchantPayable {
  const MerchantPayable({
    required this.payableId,
    required this.merchantId,
    required this.orderMerchantId,
    required this.grossSalesKobo,
    required this.merchantDiscountKobo,
    required this.commissionKobo,
    required this.processingFeeKobo,
    required this.refundAdjustmentKobo,
    required this.deliveryProceedsKobo,
    required this.netKobo,
    required this.currency,
    required this.status,
    required this.eligibleAt,
    required this.holdReason,
    required this.payoutId,
    required this.createdAt,
  });

  final String payableId;
  final String merchantId;
  final String orderMerchantId;
  final int grossSalesKobo;
  final int merchantDiscountKobo;
  final int commissionKobo;
  final int processingFeeKobo;
  final int refundAdjustmentKobo;
  final int deliveryProceedsKobo;
  final int netKobo;
  final String currency;

  /// The real backend state: `awaiting_delivery`, `waiting_period`,
  /// `eligible`, `on_hold`, `payout_processing`, `paid` or `reversed`.
  final String status;
  final DateTime? eligibleAt;
  final String? holdReason;
  final String? payoutId;
  final DateTime? createdAt;

  factory MerchantPayable.fromMap(Map<String, dynamic> map) => MerchantPayable(
        payableId: '${map['payable_id'] ?? ''}',
        merchantId: '${map['merchant_id'] ?? ''}',
        orderMerchantId: '${map['order_merchant_id'] ?? ''}',
        grossSalesKobo: _int(map['gross_sales_kobo']),
        merchantDiscountKobo: _int(map['merchant_discount_kobo']),
        commissionKobo: _int(map['commission_kobo']),
        processingFeeKobo: _int(map['processing_fee_kobo']),
        refundAdjustmentKobo: _int(map['refund_adjustment_kobo']),
        deliveryProceedsKobo: _int(map['delivery_proceeds_kobo']),
        netKobo: _int(map['net_kobo']),
        currency: '${map['currency'] ?? 'NGN'}',
        status: '${map['status'] ?? ''}',
        eligibleAt: _date(map['eligible_at']),
        holdReason: _textOrNull(map['hold_reason']),
        payoutId: _textOrNull(map['payout_id']),
        createdAt: _date(map['created_at']),
      );
}

/// One row of the append-only `ledger_entries` table.
class MerchantLedgerEntry {
  const MerchantLedgerEntry({
    required this.ledgerEntryId,
    required this.orderId,
    required this.orderMerchantId,
    required this.payableId,
    required this.entryType,
    required this.direction,
    required this.amountKobo,
    required this.currency,
    required this.runningBalanceKobo,
    required this.description,
    required this.createdAt,
  });

  final String ledgerEntryId;
  final String? orderId;
  final String? orderMerchantId;
  final String? payableId;

  /// The real backend type: `sale`, `commission`, `merchant_discount`,
  /// `platform_discount_reimbursement`, `processing_fee`, `refund`,
  /// `refund_reversal`, `delivery_proceeds`, `payout`, `payout_reversal` or
  /// `adjustment`.
  final String entryType;

  /// `credit` or `debit`.
  final String direction;
  final int amountKobo;
  final String currency;
  final int runningBalanceKobo;
  final String? description;
  final DateTime? createdAt;

  factory MerchantLedgerEntry.fromMap(Map<String, dynamic> map) =>
      MerchantLedgerEntry(
        ledgerEntryId: '${map['ledger_entry_id'] ?? ''}',
        orderId: _textOrNull(map['order_id']),
        orderMerchantId: _textOrNull(map['order_merchant_id']),
        payableId: _textOrNull(map['payable_id']),
        entryType: '${map['entry_type'] ?? ''}',
        direction: '${map['direction'] ?? ''}',
        amountKobo: _int(map['amount_kobo']),
        currency: '${map['currency'] ?? 'NGN'}',
        runningBalanceKobo: _int(map['running_balance_kobo']),
        description: _textOrNull(map['description']),
        createdAt: _date(map['created_at']),
      );
}

/// One row of `commission_records`: the GOKEYA commission for one store in
/// one order.
class MerchantCommissionRecord {
  const MerchantCommissionRecord({
    required this.commissionRecordId,
    required this.orderId,
    required this.orderMerchantId,
    required this.basisKobo,
    required this.rateBps,
    required this.amountKobo,
    required this.currency,
    required this.basis,
    required this.createdAt,
  });

  final String commissionRecordId;
  final String orderId;
  final String orderMerchantId;
  final int basisKobo;
  final int rateBps;
  final int amountKobo;
  final String currency;

  /// The real backend basis, for example
  /// `eligible_discounted_product_subtotal`.
  final String basis;
  final DateTime? createdAt;

  factory MerchantCommissionRecord.fromMap(Map<String, dynamic> map) =>
      MerchantCommissionRecord(
        commissionRecordId: '${map['commission_record_id'] ?? ''}',
        orderId: '${map['order_id'] ?? ''}',
        orderMerchantId: '${map['order_merchant_id'] ?? ''}',
        basisKobo: _int(map['basis_kobo']),
        rateBps: _int(map['rate_bps']),
        amountKobo: _int(map['amount_kobo']),
        currency: '${map['currency'] ?? 'NGN'}',
        basis: '${map['basis'] ?? ''}',
        createdAt: _date(map['created_at']),
      );
}

/// One row of `merchant_payouts`: a request to move money to the store.
class MerchantPayout {
  const MerchantPayout({
    required this.payoutId,
    required this.provider,
    required this.amountKobo,
    required this.currency,
    required this.status,
    required this.providerReference,
    required this.failureReason,
    required this.requestedAt,
    required this.settledAt,
  });

  final String payoutId;
  final String? provider;
  final int amountKobo;
  final String currency;

  /// The real backend state: `requested`, `blocked`, `processing`, `paid`,
  /// `failed` or `reversed`.
  final String status;
  final String? providerReference;
  final String? failureReason;
  final DateTime? requestedAt;
  final DateTime? settledAt;

  factory MerchantPayout.fromMap(Map<String, dynamic> map) => MerchantPayout(
        payoutId: '${map['payout_id'] ?? ''}',
        provider: _textOrNull(map['provider']),
        amountKobo: _int(map['amount_kobo']),
        currency: '${map['currency'] ?? 'NGN'}',
        status: '${map['status'] ?? ''}',
        providerReference: _textOrNull(map['provider_reference']),
        failureReason: _textOrNull(map['failure_reason']),
        requestedAt: _date(map['requested_at']),
        settledAt: _date(map['settled_at']),
      );
}

/// One order's money, seen from the store's side.
class MerchantFinanceOrder {
  const MerchantFinanceOrder({
    required this.orderId,
    required this.reference,
    required this.payables,
    required this.commissions,
    required this.ledgerEntries,
  });

  final String orderId;

  /// The customer-facing order reference, when the backend lets this store
  /// read it.
  final String reference;
  final List<MerchantPayable> payables;
  final List<MerchantCommissionRecord> commissions;
  final List<MerchantLedgerEntry> ledgerEntries;

  int get grossSalesKobo => payables.fold(
        0,
        (sum, payable) => sum + payable.grossSalesKobo,
      );
  int get netProceedsKobo => payables.fold(
        0,
        (sum, payable) => sum + payable.netKobo,
      );
  int get commissionKobo => payables.fold(
        0,
        (sum, payable) => sum + payable.commissionKobo,
      );
  int get deliveryProceedsKobo => payables.fold(
        0,
        (sum, payable) => sum + payable.deliveryProceedsKobo,
      );
  int get refundsKobo => payables.fold(
        0,
        (sum, payable) => sum + payable.refundAdjustmentKobo,
      );
  int get discountKobo => payables.fold(
        0,
        (sum, payable) => sum + payable.merchantDiscountKobo,
      );
}

/// Everything the merchant finance screen shows.
class MerchantFinanceSummary {
  const MerchantFinanceSummary({
    required this.grossSalesKobo,
    required this.netProceedsKobo,
    required this.commissionKobo,
    required this.merchantDiscountKobo,
    required this.deliveryProceedsKobo,
    required this.refundsKobo,
    required this.awaitingDeliveryKobo,
    required this.waitingPeriodKobo,
    required this.onHoldKobo,
    required this.eligibleKobo,
    required this.processingKobo,
    required this.paidKobo,
    required this.reversedKobo,
    required this.failedPayoutKobo,
    required this.orders,
    required this.ledgerEntries,
    required this.payouts,
  });

  /// Sales revenue, gross of every deduction.
  final int grossSalesKobo;

  /// What GOKEYA owes the store.
  final int netProceedsKobo;
  final int commissionKobo;
  final int merchantDiscountKobo;
  final int deliveryProceedsKobo;
  final int refundsKobo;

  /// The amount waiting for the delivery to be verified.
  final int awaitingDeliveryKobo;

  /// The amount inside the 48-hour waiting period.
  final int waitingPeriodKobo;

  /// The amount on hold because something needs to be resolved.
  final int onHoldKobo;

  /// The amount that may be requested. Eligible is NOT paid.
  final int eligibleKobo;

  /// The amount whose payout is being processed.
  final int processingKobo;

  /// The amount that has been paid out.
  final int paidKobo;

  /// The amount that was reversed.
  final int reversedKobo;

  /// The amount of a payout that failed.
  final int failedPayoutKobo;

  final List<MerchantFinanceOrder> orders;
  final List<MerchantLedgerEntry> ledgerEntries;
  final List<MerchantPayout> payouts;
}

/// The merchant's own financial records.
final merchantFinanceProvider =
    FutureProvider.autoDispose<MerchantFinanceSummary?>((ref) async {
  final client = ref.watch(supabaseClientProvider);
  final userId = client.auth.currentUser?.id;
  if (userId == null) return null;

  final payables = await withRetry(
    () => client
        .from('merchant_payables')
        .select(
          'payable_id, merchant_id, order_merchant_id, gross_sales_kobo, '
          'merchant_discount_kobo, commission_kobo, processing_fee_kobo, '
          'refund_adjustment_kobo, delivery_proceeds_kobo, net_kobo, currency, '
          'status, eligible_at, hold_reason, payout_id, created_at, updated_at',
        )
        .order('created_at', descending: true)
        .limit(300),
  );

  final ledgerEntries = await withRetry(
    () => client
        .from('ledger_entries')
        .select(
          'ledger_entry_id, order_id, order_merchant_id, payable_id, '
          'entry_type, direction, amount_kobo, currency, running_balance_kobo, '
          'description, created_at',
        )
        .order('created_at', descending: true)
        .limit(300),
  );

  final commissions = await withRetry(
    () => client
        .from('commission_records')
        .select(
          'commission_record_id, order_id, order_merchant_id, merchant_id, '
          'basis_kobo, rate_bps, amount_kobo, currency, basis, created_at',
        )
        .order('created_at', descending: true)
        .limit(300),
  );

  final payouts = await withRetry(
    () => client
        .from('merchant_payouts')
        .select(
          'payout_id, provider, amount_kobo, currency, status, '
          'provider_reference, failure_reason, requested_at, settled_at',
        )
        .order('requested_at', descending: true)
        .limit(100),
  );

  // The order a sub-order belongs to. A store owner may only read its own
  // sub-orders.
  final subOrders = await withRetry(
    () => client
        .from('order_merchants')
        .select('order_merchant_id, order_id')
        .limit(300),
  );

  // The customer-facing reference, when this store is allowed to read the
  // order row itself.
  final orderRows = await withRetry(
    () => client
        .from('orders')
        .select('order_id, public_reference')
        .limit(300),
  );

  final orderIdBySubOrder = <String, String>{
    for (final row in subOrders)
      '${row['order_merchant_id'] ?? ''}': '${row['order_id'] ?? ''}',
  };
  final referenceByOrder = <String, String>{
    for (final row in orderRows)
      '${row['order_id'] ?? ''}': '${row['public_reference'] ?? ''}',
  };

  final payableModels = payables
      .map((row) => MerchantPayable.fromMap(row))
      .toList(growable: false);
  final ledgerModels = ledgerEntries
      .map((row) => MerchantLedgerEntry.fromMap(row))
      .toList(growable: false);
  final commissionModels = commissions
      .map((row) => MerchantCommissionRecord.fromMap(row))
      .toList(growable: false);
  final payoutModels = payouts
      .map((row) => MerchantPayout.fromMap(row))
      .toList(growable: false);

  // Group the money by order.
  final orderBuckets = <String, _OrderBucket>{};
  for (final payable in payableModels) {
    final orderId = orderIdBySubOrder[payable.orderMerchantId] ?? '';
    final bucket = orderBuckets.putIfAbsent(orderId, _OrderBucket.new);
    bucket.payables.add(payable);
  }
  for (final commission in commissionModels) {
    final bucket = orderBuckets.putIfAbsent(commission.orderId, _OrderBucket.new);
    bucket.commissions.add(commission);
  }
  for (final entry in ledgerModels) {
    final orderId = entry.orderId ?? '';
    final bucket = orderBuckets.putIfAbsent(orderId, _OrderBucket.new);
    bucket.ledgerEntries.add(entry);
  }

  final orders = orderBuckets.entries
      .map(
        (entry) => MerchantFinanceOrder(
          orderId: entry.key,
          reference: referenceByOrder[entry.key] ?? '',
          payables: entry.value.payables,
          commissions: entry.value.commissions,
          ledgerEntries: entry.value.ledgerEntries,
        ),
      )
      .toList()
    ..sort((a, b) {
      final left = a.payables.isNotEmpty ? a.payables.first.createdAt : null;
      final right = b.payables.isNotEmpty ? b.payables.first.createdAt : null;
      if (left == null || right == null) return 0;
      return right.compareTo(left);
    });

  var awaitingDelivery = 0;
  var waitingPeriod = 0;
  var onHold = 0;
  var eligible = 0;
  var processing = 0;
  var paid = 0;
  var reversed = 0;
  var grossSales = 0;
  var netProceeds = 0;
  var commission = 0;
  var merchantDiscount = 0;
  var deliveryProceeds = 0;
  var refunds = 0;

  for (final payable in payableModels) {
    grossSales += payable.grossSalesKobo;
    netProceeds += payable.netKobo;
    commission += payable.commissionKobo;
    merchantDiscount += payable.merchantDiscountKobo;
    deliveryProceeds += payable.deliveryProceedsKobo;
    refunds += payable.refundAdjustmentKobo;

    switch (payable.status) {
      case 'awaiting_delivery':
        awaitingDelivery += payable.netKobo;
      case 'waiting_period':
        waitingPeriod += payable.netKobo;
      case 'on_hold':
        onHold += payable.netKobo;
      case 'eligible':
        eligible += payable.netKobo;
      case 'payout_processing':
        processing += payable.netKobo;
      case 'paid':
        paid += payable.netKobo;
      case 'reversed':
        reversed += payable.netKobo;
      default:
        // An unknown state is never guessed: it is left out of the buckets
        // and shown with its own label in the per-order breakdown.
        break;
    }
  }

  var failedPayout = 0;
  for (final payout in payoutModels) {
    if (payout.status == 'failed') failedPayout += payout.amountKobo;
  }

  return MerchantFinanceSummary(
    grossSalesKobo: grossSales,
    netProceedsKobo: netProceeds,
    commissionKobo: commission,
    merchantDiscountKobo: merchantDiscount,
    deliveryProceedsKobo: deliveryProceeds,
    refundsKobo: refunds,
    awaitingDeliveryKobo: awaitingDelivery,
    waitingPeriodKobo: waitingPeriod,
    onHoldKobo: onHold,
    eligibleKobo: eligible,
    processingKobo: processing,
    paidKobo: paid,
    reversedKobo: reversed,
    failedPayoutKobo: failedPayout,
    orders: orders,
    ledgerEntries: ledgerModels,
    payouts: payoutModels,
  );
});

class _OrderBucket {
  final List<MerchantPayable> payables = <MerchantPayable>[];
  final List<MerchantCommissionRecord> commissions = <MerchantCommissionRecord>[];
  final List<MerchantLedgerEntry> ledgerEntries = <MerchantLedgerEntry>[];
}

int _int(Object? value) {
  if (value is int) return value;
  if (value is double) return value.round();
  return int.tryParse('$value') ?? 0;
}

String? _textOrNull(Object? value) {
  if (value == null) return null;
  final text = value.toString().trim();
  return text.isEmpty ? null : text;
}

DateTime? _date(Object? value) {
  final text = _textOrNull(value);
  if (text == null) return null;
  return DateTime.tryParse(text);
}
