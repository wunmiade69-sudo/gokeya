/// Typed, read-only models for the GOKEYA staff control centre.
///
/// Every value is parsed from a real Supabase RPC or table response. No demo,
/// sample or fabricated records live in this file.

int adminInt(dynamic value) {
  if (value is num) return value.toInt();
  return int.tryParse('$value') ?? 0;
}

double adminDouble(dynamic value) {
  if (value is num) return value.toDouble();
  return double.tryParse('$value') ?? 0;
}

String adminString(dynamic value) => value == null ? '' : '$value';

DateTime? adminDate(dynamic value) {
  if (value == null) return null;
  return DateTime.tryParse('$value')?.toLocal();
}

bool adminBool(dynamic value) {
  if (value is bool) return value;
  return '$value'.toLowerCase() == 'true';
}

List<Map<String, dynamic>> adminRows(dynamic response) {
  final list = response is List ? response : const <dynamic>[];
  return list
      .whereType<Map>()
      .map((row) => Map<String, dynamic>.from(row))
      .toList();
}

Map<String, dynamic> adminMap(dynamic value) {
  if (value is Map) return Map<String, dynamic>.from(value);
  return <String, dynamic>{};
}

/// One possible status change outcome. `message` is safe to show to staff and
/// explains exactly what the backend allowed or refused.
class AdminMutationResult {
  const AdminMutationResult(this.ok, this.message);

  final bool ok;
  final String message;
}

/// Date window used by the executive overview. `Custom` is the only preset
/// that carries explicit bounds; the other presets are relative to now.
enum AdminDatePreset { today, days7, days30, days90, custom }

class AdminDateFilter {
  const AdminDateFilter(this.preset, {this.customStart, this.customEnd});

  final AdminDatePreset preset;
  final DateTime? customStart;
  final DateTime? customEnd;

  static final AdminDateFilter today = AdminDateFilter(AdminDatePreset.today);
  static final AdminDateFilter days7 = AdminDateFilter(AdminDatePreset.days7);
  static final AdminDateFilter days30 = AdminDateFilter(AdminDatePreset.days30);
  static final AdminDateFilter days90 = AdminDateFilter(AdminDatePreset.days90);

  DateTime get start {
    final now = DateTime.now();
    final midnight = DateTime(now.year, now.month, now.day);
    switch (preset) {
      case AdminDatePreset.today:
        return midnight;
      case AdminDatePreset.days7:
        return midnight.subtract(const Duration(days: 6));
      case AdminDatePreset.days30:
        return midnight.subtract(const Duration(days: 29));
      case AdminDatePreset.days90:
        return midnight.subtract(const Duration(days: 89));
      case AdminDatePreset.custom:
        return customStart ?? midnight.subtract(const Duration(days: 29));
    }
  }

  /// Inclusive end of window. `null` means "up to now".
  DateTime? get end {
    if (preset != AdminDatePreset.custom || customEnd == null) return null;
    final day = customEnd!;
    return DateTime(day.year, day.month, day.day, 23, 59, 59, 999);
  }

  String get label {
    switch (preset) {
      case AdminDatePreset.today:
        return 'Today';
      case AdminDatePreset.days7:
        return 'Last 7 days';
      case AdminDatePreset.days30:
        return 'Last 30 days';
      case AdminDatePreset.days90:
        return 'Last 90 days';
      case AdminDatePreset.custom:
        return 'Custom range';
    }
  }

  bool contains(DateTime? date) {
    if (date == null) return false;
    if (date.isBefore(start)) return false;
    final upper = end;
    if (upper != null && date.isAfter(upper)) return false;
    return true;
  }

  @override
  bool operator ==(Object other) =>
      other is AdminDateFilter &&
      other.preset == preset &&
      other.customStart == customStart &&
      other.customEnd == customEnd;

  @override
  int get hashCode => Object.hash(preset, customStart, customEnd);
}

class AdminMetrics {
  const AdminMetrics({
    required this.totalUsers,
    required this.activeUsers,
    required this.totalMerchants,
    required this.approvedMerchants,
    required this.pendingKyc,
    required this.suspendedMerchants,
  });

  final int totalUsers;
  final int activeUsers;
  final int totalMerchants;
  final int approvedMerchants;
  final int pendingKyc;
  final int suspendedMerchants;

  factory AdminMetrics.fromMap(Map<String, dynamic> map) => AdminMetrics(
        totalUsers: adminInt(map['total_users']),
        activeUsers: adminInt(map['active_users']),
        totalMerchants: adminInt(map['total_merchants']),
        approvedMerchants: adminInt(map['approved_merchants']),
        pendingKyc: adminInt(map['pending_kyc']),
        suspendedMerchants: adminInt(map['suspended_merchants']),
      );
}

class AdminUser {
  const AdminUser({
    required this.userId,
    required this.fullName,
    required this.username,
    required this.email,
    required this.phoneNumber,
    required this.accountStatus,
    required this.emailVerifiedAt,
    required this.lastActivityAt,
    required this.createdAt,
  });

  final String userId;
  final String fullName;
  final String username;
  final String email;
  final String phoneNumber;
  final String accountStatus;
  final DateTime? emailVerifiedAt;
  final DateTime? lastActivityAt;
  final DateTime? createdAt;

  factory AdminUser.fromMap(Map<String, dynamic> map) => AdminUser(
        userId: adminString(map['user_id']),
        fullName: adminString(map['full_name']),
        username: adminString(map['username']),
        email: adminString(map['email']),
        phoneNumber: adminString(map['phone_number']),
        accountStatus: adminString(map['account_status']),
        emailVerifiedAt: adminDate(map['email_verified_at']),
        lastActivityAt: adminDate(map['last_meaningful_activity_at']),
        createdAt: adminDate(map['created_at']),
      );

  bool get isActive => accountStatus == 'active';
}

class AdminMerchant {
  const AdminMerchant({
    required this.merchantId,
    required this.ownerUserId,
    required this.businessName,
    required this.displayName,
    required this.category,
    required this.businessPhone,
    required this.state,
    required this.lga,
    required this.storeSlug,
    required this.verificationStatus,
    required this.createdAt,
  });

  final String merchantId;
  final String ownerUserId;
  final String businessName;
  final String displayName;
  final String category;
  final String businessPhone;
  final String state;
  final String lga;
  final String storeSlug;
  final String verificationStatus;
  final DateTime? createdAt;

  factory AdminMerchant.fromMap(Map<String, dynamic> map) => AdminMerchant(
        merchantId: adminString(map['merchant_id']),
        ownerUserId: adminString(map['owner_user_id']),
        businessName: adminString(map['business_name']),
        displayName: adminString(map['display_name']),
        category: adminString(map['category']),
        businessPhone: adminString(map['business_phone']),
        state: adminString(map['state']),
        lga: adminString(map['lga']),
        storeSlug: adminString(map['store_slug']),
        verificationStatus: adminString(map['verification_status']),
        createdAt: adminDate(map['created_at']),
      );
}

/// An order joined to its payment intent by `admin_list_transactions`.
/// Revenue is only counted when the payment is successful and the order is in
/// a paid/fulfilment state. Pending, failed, cancelled and refunded orders are
/// explicitly excluded.
class AdminTransaction {
  const AdminTransaction({
    required this.orderId,
    required this.publicReference,
    required this.merchantId,
    required this.customerName,
    required this.customerPhone,
    required this.fulfilmentMethod,
    required this.subtotalKobo,
    required this.paxiFeeKobo,
    required this.deliveryFeeKobo,
    required this.totalKobo,
    required this.currency,
    required this.status,
    required this.createdAt,
    required this.provider,
    required this.providerReference,
    required this.paymentStatus,
  });

  final String orderId;
  final String publicReference;
  final String merchantId;
  final String customerName;
  final String customerPhone;
  final String fulfilmentMethod;
  final int subtotalKobo;
  final int paxiFeeKobo;
  final int deliveryFeeKobo;
  final int totalKobo;
  final String currency;
  final String status;
  final DateTime? createdAt;
  final String provider;
  final String providerReference;
  final String paymentStatus;

  factory AdminTransaction.fromMap(Map<String, dynamic> map) => AdminTransaction(
        orderId: adminString(map['order_id']),
        publicReference: adminString(map['public_reference']),
        merchantId: adminString(map['merchant_id']),
        customerName: adminString(map['customer_full_name']),
        customerPhone: adminString(map['customer_phone']),
        fulfilmentMethod: adminString(map['fulfilment_method']),
        subtotalKobo: adminInt(map['subtotal_kobo']),
        paxiFeeKobo: adminInt(map['paxi_fee_kobo']),
        deliveryFeeKobo: adminInt(map['delivery_fee_kobo']),
        totalKobo: adminInt(map['total_kobo']),
        currency: adminString(map['currency']).isEmpty ? 'NGN' : adminString(map['currency']),
        status: adminString(map['status']),
        createdAt: adminDate(map['created_at']),
        provider: adminString(map['provider']),
        providerReference: adminString(map['provider_reference']),
        paymentStatus: adminString(map['payment_status']),
      );

  static const _nonRevenueStatuses = <String>{
    'pending_payment',
    'payment_failed',
    'cancelled',
    'refunded',
    'delivery_failed',
  };

  bool get isRevenue =>
      !_nonRevenueStatuses.contains(status) && paymentStatus == 'successful';

  bool get isRefunded => status == 'refunded' || paymentStatus == 'refunded';

  bool get isRefundable => isRevenue;
}

class AdminDailySales {
  const AdminDailySales({
    required this.label,
    required this.date,
    required this.revenueKobo,
    required this.feeKobo,
    required this.orderCount,
  });

  final String label;
  final DateTime date;
  final int revenueKobo;
  final int feeKobo;
  final int orderCount;
}

class AdminOverview {
  const AdminOverview({
    required this.filter,
    required this.metrics,
    required this.transactions,
    required this.users,
    required this.merchants,
    required this.feeRuleCount,
    required this.dailySales,
    required this.ordersInWindow,
    required this.paidOrders,
    required this.revenueKobo,
    required this.feesKobo,
    required this.refundedKobo,
    required this.averageOrderValueKobo,
    required this.newUsersInWindow,
    required this.newMerchantsInWindow,
  });

  final AdminDateFilter filter;
  final AdminMetrics metrics;
  final List<AdminTransaction> transactions;
  final List<AdminUser> users;
  final List<AdminMerchant> merchants;
  final int feeRuleCount;
  final List<AdminDailySales> dailySales;
  final int ordersInWindow;
  final int paidOrders;
  final int revenueKobo;
  final int feesKobo;
  final int refundedKobo;
  final int averageOrderValueKobo;
  final int newUsersInWindow;
  final int newMerchantsInWindow;
}

class AdminKycCase {
  const AdminKycCase({
    required this.kycCaseId,
    required this.merchantId,
    required this.fullName,
    required this.phoneNumber,
    required this.email,
    required this.residentialAddress,
    required this.businessMotive,
    required this.productSource,
    required this.shippingPlan,
    required this.fulfilmentTime,
    required this.returnsPlan,
    required this.reviewNotes,
    required this.decisionReason,
    required this.submittedAt,
    required this.reviewedAt,
    required this.businessName,
    required this.verificationStatus,
  });

  final String kycCaseId;
  final String merchantId;
  final String fullName;
  final String phoneNumber;
  final String email;
  final String residentialAddress;
  final String businessMotive;
  final String productSource;
  final String shippingPlan;
  final String fulfilmentTime;
  final String returnsPlan;
  final String reviewNotes;
  final String decisionReason;
  final DateTime? submittedAt;
  final DateTime? reviewedAt;
  final String businessName;
  final String verificationStatus;

  factory AdminKycCase.fromMap(Map<String, dynamic> map) => AdminKycCase(
        kycCaseId: adminString(map['kyc_case_id']),
        merchantId: adminString(map['merchant_id']),
        fullName: adminString(map['full_name']),
        phoneNumber: adminString(map['phone_number']),
        email: adminString(map['email']),
        residentialAddress: adminString(map['residential_address']),
        businessMotive: adminString(map['business_motive']),
        productSource: adminString(map['product_source']),
        shippingPlan: adminString(map['shipping_plan']),
        fulfilmentTime: adminString(map['fulfilment_time']),
        returnsPlan: adminString(map['returns_plan']),
        reviewNotes: adminString(map['review_notes']),
        decisionReason: adminString(map['decision_reason']),
        submittedAt: adminDate(map['submitted_at']),
        reviewedAt: adminDate(map['reviewed_at']),
        businessName: adminString(map['business_name']),
        verificationStatus: adminString(map['verification_status']),
      );
}

class AdminRefund {
  const AdminRefund({
    required this.refundId,
    required this.orderId,
    required this.paymentIntentId,
    required this.amountKobo,
    required this.reason,
    required this.status,
    required this.providerRefundId,
    required this.requestedBy,
    required this.requestedAt,
    required this.lastError,
  });

  final String refundId;
  final String orderId;
  final String paymentIntentId;
  final int amountKobo;
  final String reason;
  final String status;
  final String providerRefundId;
  final String requestedBy;
  final DateTime? requestedAt;
  final String lastError;

  factory AdminRefund.fromMap(Map<String, dynamic> map) => AdminRefund(
        refundId: adminString(map['refund_id']),
        orderId: adminString(map['order_id']),
        paymentIntentId: adminString(map['payment_intent_id']),
        amountKobo: adminInt(map['amount_kobo']),
        reason: adminString(map['reason']),
        status: adminString(map['status']),
        providerRefundId: adminString(map['provider_refund_id']),
        requestedBy: adminString(map['requested_by']),
        requestedAt: adminDate(map['requested_at']),
        lastError: adminString(map['last_error']),
      );
}

class AdminSupportTicket {
  const AdminSupportTicket({
    required this.ticketId,
    required this.userId,
    required this.customerEmail,
    required this.customerName,
    required this.orderReference,
    required this.category,
    required this.subject,
    required this.message,
    required this.status,
    required this.staffResponse,
    required this.respondedBy,
    required this.respondedAt,
    required this.createdAt,
  });

  final String ticketId;
  final String userId;
  final String customerEmail;
  final String customerName;
  final String orderReference;
  final String category;
  final String subject;
  final String message;
  final String status;
  final String staffResponse;
  final String respondedBy;
  final DateTime? respondedAt;
  final DateTime? createdAt;

  factory AdminSupportTicket.fromMap(Map<String, dynamic> map) =>
      AdminSupportTicket(
        ticketId: adminString(map['ticket_id']),
        userId: adminString(map['user_id']),
        customerEmail: adminString(map['customer_email']),
        customerName: adminString(map['customer_name']),
        orderReference: adminString(map['order_reference']),
        category: adminString(map['category']),
        subject: adminString(map['subject']),
        message: adminString(map['message']),
        status: adminString(map['status']),
        staffResponse: adminString(map['staff_response']),
        respondedBy: adminString(map['responded_by']),
        respondedAt: adminDate(map['responded_at']),
        createdAt: adminDate(map['created_at']),
      );
}

class AdminAuditEvent {
  const AdminAuditEvent({
    required this.eventId,
    required this.actorUserId,
    required this.action,
    required this.entityType,
    required this.entityId,
    required this.metadata,
    required this.createdAt,
  });

  final String eventId;
  final String actorUserId;
  final String action;
  final String entityType;
  final String entityId;
  final Map<String, dynamic> metadata;
  final DateTime? createdAt;

  factory AdminAuditEvent.fromMap(Map<String, dynamic> map) => AdminAuditEvent(
        eventId: adminString(map['admin_audit_event_id']),
        actorUserId: adminString(map['actor_user_id']),
        action: adminString(map['action']),
        entityType: adminString(map['entity_type']),
        entityId: adminString(map['entity_id']),
        metadata: adminMap(map['metadata']),
        createdAt: adminDate(map['created_at']),
      );
}

class AdminFeeRule {
  const AdminFeeRule({
    required this.merchantId,
    required this.businessName,
    required this.displayName,
    required this.merchantFeeBps,
    required this.merchantFeeKoboPerUnit,
    required this.productOverrides,
  });

  final String merchantId;
  final String businessName;
  final String displayName;
  final int merchantFeeBps;
  final int merchantFeeKoboPerUnit;
  final List<Map<String, dynamic>> productOverrides;

  factory AdminFeeRule.fromMap(Map<String, dynamic> map) => AdminFeeRule(
        merchantId: adminString(map['merchant_id']),
        businessName: adminString(map['business_name']),
        displayName: adminString(map['display_name']),
        merchantFeeBps: adminInt(map['merchant_fee_bps']),
        merchantFeeKoboPerUnit: adminInt(map['merchant_fee_kobo_per_unit']),
        productOverrides: adminRows(map['product_overrides']),
      );
}

class AdminCoupon {
  const AdminCoupon({
    required this.couponId,
    required this.merchantId,
    required this.code,
    required this.name,
    required this.discountType,
    required this.discountValue,
    required this.minPurchaseKobo,
    required this.maxDiscountKobo,
    required this.usageLimit,
    required this.usageCount,
    required this.startsAt,
    required this.expiresAt,
    required this.isActive,
    required this.createdAt,
  });

  final String couponId;
  final String merchantId;
  final String code;
  final String name;
  final String discountType;
  final int discountValue;
  final int minPurchaseKobo;
  final int maxDiscountKobo;
  final int usageLimit;
  final int usageCount;
  final DateTime? startsAt;
  final DateTime? expiresAt;
  final bool isActive;
  final DateTime? createdAt;

  factory AdminCoupon.fromMap(Map<String, dynamic> map) => AdminCoupon(
        couponId: adminString(map['coupon_id']),
        merchantId: adminString(map['merchant_id']),
        code: adminString(map['code']),
        name: adminString(map['name']),
        discountType: adminString(map['discount_type']),
        discountValue: adminInt(map['discount_value']),
        minPurchaseKobo: adminInt(map['min_purchase_kobo']),
        maxDiscountKobo: adminInt(map['max_discount_kobo']),
        usageLimit: adminInt(map['usage_limit']),
        usageCount: adminInt(map['usage_count']),
        startsAt: adminDate(map['starts_at']),
        expiresAt: adminDate(map['expires_at']),
        isActive: adminBool(map['is_active']),
        createdAt: adminDate(map['created_at']),
      );

  String get discountLabel => discountType == 'percentage'
      ? '${(discountValue / 100).toStringAsFixed(1)}% off'
      : '₦${(discountValue / 100).toStringAsFixed(0)} off';
}

class AdminReferralAttribution {
  const AdminReferralAttribution({
    required this.attributionId,
    required this.campaignId,
    required this.referralCodeId,
    required this.referredCustomerEmail,
    required this.orderId,
    required this.orderKobo,
    required this.commissionKobo,
    required this.customerDiscountKobo,
    required this.status,
    required this.rejectionReason,
    required this.createdAt,
    required this.approvedAt,
    required this.paidAt,
    required this.reversedAt,
  });

  final String attributionId;
  final String campaignId;
  final String referralCodeId;
  final String referredCustomerEmail;
  final String orderId;
  final int orderKobo;
  final int commissionKobo;
  final int customerDiscountKobo;
  final String status;
  final String rejectionReason;
  final DateTime? createdAt;
  final DateTime? approvedAt;
  final DateTime? paidAt;
  final DateTime? reversedAt;

  factory AdminReferralAttribution.fromMap(Map<String, dynamic> map) =>
      AdminReferralAttribution(
        attributionId: adminString(map['attribution_id']),
        campaignId: adminString(map['campaign_id']),
        referralCodeId: adminString(map['referral_code_id']),
        referredCustomerEmail: adminString(map['referred_customer_email']),
        orderId: adminString(map['order_id']),
        orderKobo: adminInt(map['order_kobo']),
        commissionKobo: adminInt(map['commission_kobo']),
        customerDiscountKobo: adminInt(map['customer_discount_kobo']),
        status: adminString(map['status']),
        rejectionReason: adminString(map['rejection_reason']),
        createdAt: adminDate(map['created_at']),
        approvedAt: adminDate(map['approved_at']),
        paidAt: adminDate(map['paid_at']),
        reversedAt: adminDate(map['reversed_at']),
      );

  bool get canApprove => status == 'ELIGIBLE';
  bool get canReject => status == 'PENDING' || status == 'ELIGIBLE';
  bool get canReverse =>
      status != 'REVERSED' && status != 'REJECTED' && status.isNotEmpty;
}

/// Risk schema can differ between deployments; keep the raw record and read
/// the first available key so the screen never invents a value.
class AdminRiskEvent {
  AdminRiskEvent(this.raw);

  final Map<String, dynamic> raw;

  String _pick(List<String> keys) {
    for (final key in keys) {
      final value = raw[key];
      if (value != null && '$value'.isNotEmpty) return '$value';
    }
    return '';
  }

  String _pickKey(List<String> keys) {
    for (final key in keys) {
      final value = raw[key];
      if (value != null && '$value'.isNotEmpty) return key;
    }
    return '';
  }

  String get id => _pick(const ['risk_event_id', 'event_id', 'id']);
  String get idKey => _pickKey(const ['risk_event_id', 'event_id', 'id']);
  String get reason => _pick(const ['reason', 'detected_pattern', 'description', 'title']);
  String get level =>
      _pick(const ['level', 'severity', 'risk_level']).toLowerCase();
  String get status =>
      _pick(const ['status', 'state', 'resolution_status']).toLowerCase();
  String get score => _pick(const ['score', 'risk_score']);
  String get subjectId =>
      _pick(const ['user_id', 'merchant_id', 'order_id', 'entity_id']);
  String get assignee =>
      _pick(const ['assigned_to', 'assigned_to_name', 'assignee']);
  String get resolutionNote =>
      _pick(const ['resolution_notes', 'resolution_note', 'notes']);
  DateTime? get createdAt =>
      adminDate(raw['created_at'] ?? raw['detected_at']);
}

/// Profile detail assembled from several real sources. Individual sections
/// may be empty when RLS prevents staff from reading them; the UI says so.
class AdminCustomerDetail {
  const AdminCustomerDetail({
    required this.user,
    required this.orders,
    required this.addresses,
    required this.tickets,
    this.addressesAvailable = true,
  });

  final AdminUser user;
  final List<AdminTransaction> orders;
  final List<Map<String, dynamic>> addresses;
  final List<AdminSupportTicket> tickets;
  final bool addressesAvailable;
}
