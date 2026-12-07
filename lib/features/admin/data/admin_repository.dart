import 'package:supabase_flutter/supabase_flutter.dart';

import '../domain/admin_models.dart';

/// All staff data access goes through this repository.
///
/// Reads use the existing SECURITY DEFINER RPCs where RLS blocks direct table
/// access (users, merchants, transactions, KYC, fee rules). Writes either call
/// the audited backend RPCs or attempt a REST update that RLS must allow;
/// nothing here silently pretends a denied action succeeded.
class AdminRepository {
  AdminRepository(this._client);

  final SupabaseClient _client;

  // ------------------------------------------------------------------
  // Permissions
  // ------------------------------------------------------------------

  /// `is_staff` is a stable SECURITY DEFINER RPC. A NULL role means "any
  /// active staff role"; the function also requires an AAL2 (MFA) session in
  /// the deployed schema, so a false result is reported honestly.
  Future<bool> isStaff([String? role]) async {
    try {
      final response = await _client.rpc(
        'is_staff',
        params: {'required_role': role},
      );
      return response == true || '$response' == 'true';
    } catch (_) {
      return false;
    }
  }

  // ------------------------------------------------------------------
  // Overview
  // ------------------------------------------------------------------

  Future<AdminMetrics> getMetrics() async {
    final response = await _client.rpc('admin_metrics');
    return AdminMetrics.fromMap(Map<String, dynamic>.from(response as Map));
  }

  Future<List<AdminUser>> listUsers(String search) async {
    final term = search.trim().toLowerCase();
    final response = await _client.rpc(
      'admin_list_users',
      params: {'p_search': search.trim()},
    );
    var rows = adminRows(response).map(AdminUser.fromMap).toList();
    // The RPC covers username/email/phone/id but not full_name, so name
    // matches are computed from the same real RPC rows instead of invented.
    if (term.isNotEmpty) {
      try {
        final allResponse =
            await _client.rpc('admin_list_users', params: {'p_search': ''});
        final seen = rows.map((row) => row.userId).toSet();
        final byName = adminRows(allResponse)
            .map(AdminUser.fromMap)
            .where((row) => row.fullName.toLowerCase().contains(term));
        rows = [
          ...rows,
          ...byName.where((row) => !seen.contains(row.userId)),
        ];
      } catch (_) {
        // Keep the RPC's own matches if the supplementary lookup is refused.
      }
    }
    return rows;
  }

  Future<List<AdminMerchant>> listMerchants(String search) async {
    final response = await _client.rpc(
      'admin_list_merchants',
      params: {'p_search': search.trim()},
    );
    return adminRows(response).map(AdminMerchant.fromMap).toList();
  }

  Future<List<AdminTransaction>> listTransactions(String search) async {
    final response = await _client.rpc(
      'admin_list_transactions',
      params: {'p_search': search.trim()},
    );
    return adminRows(response).map(AdminTransaction.fromMap).toList();
  }

  Future<List<AdminFeeRule>> listFeeRules(String search) async {
    final response = await _client.rpc(
      'admin_list_fee_rules',
      params: {'p_search': search.trim()},
    );
    return adminRows(response).map(AdminFeeRule.fromMap).toList();
  }

  /// Builds a real overview from live RPC rows. The RPCs cap their result at
  /// 100 recent rows, which is disclosed in the UI rather than extrapolated.
  Future<AdminOverview> loadOverview(AdminDateFilter filter) async {
    final metricsFuture = getMetrics();
    final usersFuture = listUsers('');
    final merchantsFuture = listMerchants('');
    final transactionsFuture = listTransactions('');

    final metrics = await metricsFuture;
    final users = await usersFuture;
    final merchants = await merchantsFuture;
    final transactions = await transactionsFuture;

    var feeRuleCount = -1;
    try {
      feeRuleCount = (await listFeeRules('')).length;
    } catch (_) {
      // Fee rules require staff access; -1 renders as "unavailable".
    }

    final inWindow =
        transactions.where((row) => filter.contains(row.createdAt)).toList();
    final revenueRows = inWindow.where((row) => row.isRevenue).toList();
    final revenueKobo =
        revenueRows.fold<int>(0, (sum, row) => sum + row.totalKobo);
    final feesKobo =
        revenueRows.fold<int>(0, (sum, row) => sum + row.paxiFeeKobo);
    final refundedKobo = inWindow
        .where((row) => row.isRefunded)
        .fold<int>(0, (sum, row) => sum + row.totalKobo);

    return AdminOverview(
      filter: filter,
      metrics: metrics,
      transactions: transactions,
      users: users,
      merchants: merchants,
      feeRuleCount: feeRuleCount,
      dailySales: _buildDailySales(inWindow, filter),
      ordersInWindow: inWindow.length,
      paidOrders: revenueRows.length,
      revenueKobo: revenueKobo,
      feesKobo: feesKobo,
      refundedKobo: refundedKobo,
      averageOrderValueKobo:
          revenueRows.isEmpty ? 0 : (revenueKobo / revenueRows.length).round(),
      newUsersInWindow: users.where((row) => filter.contains(row.createdAt)).length,
      newMerchantsInWindow:
          merchants.where((row) => filter.contains(row.createdAt)).length,
    );
  }

  List<AdminDailySales> _buildDailySales(
    List<AdminTransaction> rows,
    AdminDateFilter filter,
  ) {
    final start = filter.start;
    final end = filter.end ?? DateTime.now();
    final days = end.difference(start).inDays + 1;
    final hourly = filter.preset == AdminDatePreset.today;
    final buckets = <DateTime, _SalesBucket>{};

    if (hourly) {
      for (var hour = 0; hour < 24; hour++) {
        buckets[DateTime(start.year, start.month, start.day, hour)] =
            _SalesBucket();
      }
    } else if (days <= 31) {
      final first = DateTime(start.year, start.month, start.day);
      for (var day = 0; day < days; day++) {
        buckets[first.add(Duration(days: day))] = _SalesBucket();
      }
    } else {
      final weeks = ((days + 6) / 7).ceil().clamp(1, 16).toInt();
      final first = DateTime(start.year, start.month, start.day);
      for (var week = 0; week < weeks; week++) {
        buckets[first.add(Duration(days: week * 7))] = _SalesBucket();
      }
    }

    for (final row in rows) {
      if (!row.isRevenue || row.createdAt == null) continue;
      final created = row.createdAt!;
      DateTime key;
      if (hourly) {
        key = DateTime(created.year, created.month, created.day, created.hour);
      } else if (days <= 31) {
        key = DateTime(created.year, created.month, created.day);
      } else {
        final diff = created.difference(start).inDays;
        final week = (diff / 7).floor().clamp(0, buckets.length - 1).toInt();
        key = DateTime(start.year, start.month, start.day)
            .add(Duration(days: week * 7));
      }
      final bucket = buckets[key];
      if (bucket == null) continue;
      bucket.revenueKobo += row.totalKobo;
      bucket.feeKobo += row.paxiFeeKobo;
      bucket.orderCount += 1;
    }

    return buckets.entries.map((entry) {
      final date = entry.key;
      final label = hourly
          ? '${date.hour.toString().padLeft(2, '0')}:00'
          : '${date.day}/${date.month}';
      return AdminDailySales(
        label: label,
        date: date,
        revenueKobo: entry.value.revenueKobo,
        feeKobo: entry.value.feeKobo,
        orderCount: entry.value.orderCount,
      );
    }).toList();
  }

  // ------------------------------------------------------------------
  // Customer detail
  // ------------------------------------------------------------------

  Future<AdminCustomerDetail> getCustomerDetail(String userId) async {
    final profileFuture = listUsers(userId);
    final transactionFuture = listTransactions('');
    final ticketsFuture = listTicketsForUser(userId);

    final profiles = await profileFuture;
    if (profiles.isEmpty) {
      throw StateError(
        'Customer profile not found. It may be outside the 100-row RPC window or hidden by row-level security.',
      );
    }
    final user = profiles.first;
    final transactions = await transactionFuture;
    final tickets = await ticketsFuture;

    final name = user.fullName.toLowerCase();
    final phone = user.phoneNumber;
    final orders = transactions.where((row) {
      final sameName = name.isNotEmpty && row.customerName.toLowerCase() == name;
      final samePhone = phone.isNotEmpty && row.customerPhone == phone;
      return sameName || samePhone;
    }).toList();

    List<Map<String, dynamic>> addresses = const <Map<String, dynamic>>[];
    var addressesAvailable = true;
    try {
      final rows = await _client
          .from('customer_addresses')
          .select(
            'address_id,label,full_name,phone,address_line1,address_line2,city,state,lga,is_default,created_at',
          )
          .eq('user_id', userId)
          .limit(20);
      addresses = rows;
    } catch (_) {
      addressesAvailable = false;
    }

    return AdminCustomerDetail(
      user: user,
      orders: orders,
      addresses: addresses,
      tickets: tickets,
      addressesAvailable: addressesAvailable,
    );
  }

  /// Restores map to `active`, suspends to `suspended`.
  ///
  /// The deployed schema has no staff-facing account-status RPC, so this
  /// attempts the RLS-scoped REST update and then an audit insert. If either
  /// is refused the returned message says exactly what happened.
  Future<AdminMutationResult> setCustomerStatus({
    required String userId,
    required String status,
    required String reason,
  }) async {
    if (status != 'active' && status != 'suspended') {
      return const AdminMutationResult(false, 'Unsupported account status.');
    }
    if (reason.trim().length < 3) {
      return const AdminMutationResult(false, 'A reason is required.');
    }
    try {
      final rows = await _client
          .from('user_profiles')
          .update({'account_status': status})
          .eq('user_id', userId)
          .select();
      if (rows.isEmpty) {
        return const AdminMutationResult(
          false,
          'No profile was updated. Staff may not have update access; the backend needs an audited, MFA-gated status RPC.',
        );
      }
      final audited = await _writeAudit(
        action: status == 'active' ? 'restore_customer' : 'suspend_customer',
        entityType: 'user',
        entityId: userId,
        metadata: {'status': status, 'reason': reason.trim()},
      );
      return AdminMutationResult(
        true,
        audited
            ? status == 'active'
                ? 'Customer restored and audit event recorded.'
                : 'Customer suspended and audit event recorded.'
            : 'Status changed, but the audit insert was denied by backend policy. Ask an administrator to move this action into an audited RPC.',
      );
    } catch (error) {
      return AdminMutationResult(
        false,
        'Status change refused: ${_short(error)}. This deployment needs a staff RPC with MFA and server-side audit logging.',
      );
    }
  }

  // ------------------------------------------------------------------
  // Merchants and KYC
  // ------------------------------------------------------------------

  static const _kycDecisions = <String>{
    'approved',
    'rejected',
    'needs_more_information',
    'suspended',
  };

  Future<List<AdminKycCase>> listKycCases() async {
    final response = await _client.rpc('admin_list_kyc_cases');
    return adminRows(response).map(AdminKycCase.fromMap).toList();
  }

  /// `admin_review_kyc` is MFA/KYC-reviewer gated and writes its own audit
  /// event on the server, so the client does not insert audit rows here.
  Future<AdminMutationResult> reviewKyc({
    required String merchantId,
    required String status,
    required String reason,
  }) async {
    if (!_kycDecisions.contains(status)) {
      return const AdminMutationResult(false, 'Unsupported KYC decision.');
    }
    if (reason.trim().length < 3) {
      return const AdminMutationResult(false, 'A reason is required.');
    }
    try {
      final response = await _client.rpc('admin_review_kyc', params: {
        'p_merchant_id': merchantId,
        'p_status': status,
        'p_reason': reason.trim(),
      });
      final ok = response == true || '$response' == 'true';
      return AdminMutationResult(
        ok,
        ok
            ? 'KYC decision saved. The backend recorded the audit event.'
            : 'The backend did not confirm this decision.',
      );
    } catch (error) {
      return AdminMutationResult(
        false,
        'KYC review refused: ${_short(error)}. A KYC reviewer session with MFA is required.',
      );
    }
  }

  // ------------------------------------------------------------------
  // Transactions and refunds
  // ------------------------------------------------------------------

  Future<List<AdminRefund>> listRefunds() async {
    final rows = await _client
        .from('refunds')
        .select(
          'refund_id,order_id,payment_intent_id,amount_kobo,reason,status,provider_refund_id,requested_by,requested_at,last_error',
        )
        .order('requested_at', ascending: false)
        .limit(100);
    return rows.map(AdminRefund.fromMap).toList();
  }

  /// Refunds are ONLY initiated through the Edge Function. The function
  /// re-checks staff role + MFA through `admin_request_refund`, verifies the
  /// captured Flutterwave payment and owns every payment/refund state change.
  Future<AdminMutationResult> requestRefund({
    required String orderId,
    required int amountKobo,
    required String reason,
  }) async {
    if (amountKobo < 10000 || amountKobo % 100 != 0) {
      return const AdminMutationResult(
        false,
        'Refunds must be at least ₦100 and in whole-naira amounts.',
      );
    }
    if (reason.trim().length < 3) {
      return const AdminMutationResult(false, 'A reason is required.');
    }
    try {
      final response = await _client.functions.invoke('refund-flutterwave', body: {
        'order_id': orderId,
        'amount_kobo': amountKobo,
        'reason': reason.trim(),
      });
      final data = response.data;
      final message = data is Map
          ? adminString(data['message'] ?? data['error'])
          : adminString(data);
      if (response.status >= 400) {
        return AdminMutationResult(false, message.isEmpty ? 'Refund refused.' : message);
      }
      return AdminMutationResult(
        true,
        message.isEmpty ? 'Refund request accepted.' : message,
      );
    } catch (error) {
      return AdminMutationResult(
        false,
        'Refund could not be initiated: ${_short(error)}. Check the refund record before retrying.',
      );
    }
  }

  // ------------------------------------------------------------------
  // Support
  // ------------------------------------------------------------------

  Future<List<AdminSupportTicket>> _tickets({String? userId}) async {
    var query = _client
        .from('support_tickets')
        .select(
          'ticket_id,user_id,customer_email,customer_name,order_reference,category,subject,message,status,staff_response,responded_by,responded_at,created_at',
        );
    if (userId != null) query = query.eq('user_id', userId);
    final rows = await query.order('created_at', ascending: false).limit(100);
    return rows.map(AdminSupportTicket.fromMap).toList();
  }

  Future<List<AdminSupportTicket>> listTicketsForUser(String userId) =>
      _tickets(userId: userId);

  Future<List<AdminSupportTicket>> listTickets(String search) async {
    final all = await _tickets();
    final term = search.trim().toLowerCase();
    if (term.isEmpty) return all;
    return all.where((ticket) {
      return ticket.subject.toLowerCase().contains(term) ||
          ticket.customerEmail.toLowerCase().contains(term) ||
          ticket.customerName.toLowerCase().contains(term) ||
          ticket.orderReference.toLowerCase().contains(term) ||
          ticket.ticketId.toLowerCase().contains(term);
    }).toList();
  }

  /// Staff replies are scoped by the `support_tickets` RLS policy to holders
  /// of the `support` role (admins included). There is no dedicated assignee
  /// column in the schema, so "take ownership" records the acting staff id
  /// and prefixes the response note - disclosed in the UI.
  Future<AdminMutationResult> respondToTicket({
    required String ticketId,
    required String responseText,
    required String status,
    required bool takeOwnership,
    required String staffLabel,
  }) async {
    if (responseText.trim().length < 3) {
      return const AdminMutationResult(false, 'Write a response first.');
    }
    final actor = _client.auth.currentUser?.id;
    final note = takeOwnership
        ? 'Assigned to ${staffLabel.trim().isEmpty ? "staff" : staffLabel.trim()}. ${responseText.trim()}'
        : responseText.trim();
    try {
      await _client.from('support_tickets').update({
        'staff_response': note,
        'responded_by': actor,
        'responded_at': DateTime.now().toUtc().toIso8601String(),
        'status': status,
      }).eq('ticket_id', ticketId);
      final audited = await _writeAudit(
        action: 'respond_ticket',
        entityType: 'support_ticket',
        entityId: ticketId,
        metadata: {'status': status, 'take_ownership': takeOwnership},
      );
      return AdminMutationResult(
        true,
        audited
            ? 'Response saved and audit event recorded.'
            : 'Response saved. The audit insert was denied by backend policy.',
      );
    } catch (error) {
      return AdminMutationResult(false, 'Response refused: ${_short(error)}');
    }
  }

  // ------------------------------------------------------------------
  // Audit
  // ------------------------------------------------------------------

  Future<List<AdminAuditEvent>> listAuditEvents(String search) async {
    final rows = await _client
        .from('admin_audit_events')
        .select(
          'admin_audit_event_id,actor_user_id,action,entity_type,entity_id,metadata,created_at',
        )
        .order('created_at', ascending: false)
        .limit(100);
    final events = rows.map(AdminAuditEvent.fromMap).toList();
    final term = search.trim().toLowerCase();
    if (term.isEmpty) return events;
    return events.where((event) {
      return event.action.toLowerCase().contains(term) ||
          event.entityType.toLowerCase().contains(term) ||
          event.entityId.toLowerCase().contains(term) ||
          event.actorUserId.toLowerCase().contains(term) ||
          event.metadata.toString().toLowerCase().contains(term);
    }).toList();
  }

  Future<bool> _writeAudit({
    required String action,
    required String entityType,
    String? entityId,
    Map<String, dynamic> metadata = const <String, dynamic>{},
  }) async {
    try {
      await _client.from('admin_audit_events').insert({
        'actor_user_id': _client.auth.currentUser?.id,
        'action': action,
        'entity_type': entityType,
        'entity_id': entityId,
        'metadata': metadata,
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  // ------------------------------------------------------------------
  // Promotions: coupons, referrals and fee rules
  // ------------------------------------------------------------------

  Future<List<AdminCoupon>> listCoupons(String search) async {
    final rows = await _client
        .from('merchant_coupons')
        .select(
          'coupon_id,merchant_id,code,name,discount_type,discount_value,min_purchase_kobo,max_discount_kobo,usage_limit,usage_count,starts_at,expires_at,is_active,created_at',
        )
        .order('created_at', ascending: false)
        .limit(100);
    final coupons = rows.map(AdminCoupon.fromMap).toList();
    final term = search.trim().toLowerCase();
    if (term.isEmpty) return coupons;
    return coupons
        .where((coupon) =>
            coupon.code.toLowerCase().contains(term) ||
            coupon.name.toLowerCase().contains(term) ||
            coupon.merchantId.toLowerCase().contains(term))
        .toList();
  }

  Future<List<AdminReferralAttribution>> listReferrals(String search) async {
    final rows = await _client
        .from('referral_attributions')
        .select(
          'attribution_id,campaign_id,referral_code_id,referred_customer_email,order_id,order_kobo,commission_kobo,customer_discount_kobo,status,rejection_reason,created_at,approved_at,paid_at,reversed_at',
        )
        .order('created_at', ascending: false)
        .limit(100);
    final rowsTyped = rows.map(AdminReferralAttribution.fromMap).toList();
    final term = search.trim().toLowerCase();
    if (term.isEmpty) return rowsTyped;
    return rowsTyped.where((row) {
      return row.status.toLowerCase().contains(term) ||
          row.orderId.toLowerCase().contains(term) ||
          row.attributionId.toLowerCase().contains(term) ||
          row.referredCustomerEmail.toLowerCase().contains(term);
    }).toList();
  }

  Future<AdminMutationResult> approveReferral(String attributionId) async {
    try {
      final response = await _client.rpc(
        'approve_referral_commission',
        params: {'p_attribution_id': attributionId},
      );
      final ok = response == true || '$response' == 'true';
      if (!ok) {
        return const AdminMutationResult(
          false,
          'Only ELIGIBLE attributions can be approved. No state changed.',
        );
      }
      await _writeAudit(
        action: 'approve_referral',
        entityType: 'referral_attribution',
        entityId: attributionId,
      );
      return const AdminMutationResult(true, 'Commission approved.');
    } catch (error) {
      return AdminMutationResult(
        false,
        'Approval refused: ${_short(error)}. Admin role with MFA is required.',
      );
    }
  }

  Future<AdminMutationResult> rejectReferral(
    String attributionId,
    String reason,
  ) async {
    if (reason.trim().length < 3) {
      return const AdminMutationResult(false, 'A reason is required.');
    }
    try {
      final response = await _client.rpc('reject_referral_commission', params: {
        'p_attribution_id': attributionId,
        'p_reason': reason.trim(),
      });
      final ok = response == true || '$response' == 'true';
      return AdminMutationResult(
        ok,
        ok ? 'Commission rejected and reason recorded.' : 'Attribution was not eligible for rejection.',
      );
    } catch (error) {
      return AdminMutationResult(
        false,
        'Rejection refused: ${_short(error)}. Admin role with MFA is required.',
      );
    }
  }

  /// Manual reversal is intentionally not a payout. The deployed function is
  /// granted to service_role only; full refunds reverse commissions on the
  /// server. The UI calls it anyway and surfaces the backend decision instead
  /// of faking success.
  Future<AdminMutationResult> reverseReferral(
    String attributionId,
    String reason,
  ) async {
    if (reason.trim().length < 3) {
      return const AdminMutationResult(false, 'A reason is required.');
    }
    try {
      final response = await _client.rpc('reverse_referral_commission', params: {
        'p_attribution_id': attributionId,
        'p_reason': reason.trim(),
      });
      final ok = response == true || '$response' == 'true';
      return AdminMutationResult(
        ok,
        ok
            ? 'Reversal recorded in the commission ledger by the backend.'
            : 'Attribution was already reversed or not found.',
      );
    } catch (error) {
      return AdminMutationResult(
        false,
        'Reversal refused: ${_short(error)}. Current migrations grant this RPC to service_role only; full-refund processing reverses commissions automatically. No payout was performed.',
      );
    }
  }

  // ------------------------------------------------------------------
  // Risk and security
  // ------------------------------------------------------------------

  Future<List<AdminRiskEvent>> listRiskEvents() async {
    final rows = await _client
        .from('risk_events')
        .select('*')
        .order('created_at', ascending: false)
        .limit(100);
    return rows.map(AdminRiskEvent.new).toList();
  }

  Future<AdminMutationResult> updateRiskEvent({
    required AdminRiskEvent event,
    required String status,
    String? assignee,
    String? note,
  }) async {
    final key = event.idKey;
    if (key.isEmpty) {
      return const AdminMutationResult(
        false,
        'This event has no recognised identifier column; nothing was changed.',
      );
    }
    if (status.trim().isEmpty) {
      return const AdminMutationResult(false, 'Choose a status.');
    }
    final payload = <String, dynamic>{
      'status': status.trim(),
      'updated_at': DateTime.now().toUtc().toIso8601String(),
    };
    if (assignee != null && assignee.trim().isNotEmpty) {
      payload['assigned_to'] = assignee.trim();
    }
    if (note != null && note.trim().isNotEmpty) {
      payload['resolution_notes'] = note.trim();
    }
    try {
      try {
        await _client.from('risk_events').update(payload).eq(key, event.id);
      } catch (_) {
        // Some deployments do not carry updated_at; retry without it.
        payload.remove('updated_at');
        await _client.from('risk_events').update(payload).eq(key, event.id);
      }
      final audited = await _writeAudit(
        action: 'update_risk_event',
        entityType: 'risk_event',
        entityId: event.id,
        metadata: {
          'status': status.trim(),
          'assignee': assignee?.trim() ?? '',
          'note': note?.trim() ?? '',
        },
      );
      return AdminMutationResult(
        true,
        audited
            ? 'Risk event updated and audit event recorded.'
            : 'Risk event updated, but the audit insert was denied by backend policy.',
      );
    } catch (error) {
      return AdminMutationResult(
        false,
        'Risk update refused: ${_short(error)}. Check the deployed risk_events columns and staff write policy.',
      );
    }
  }

  String _short(Object error) {
    final text = error.toString().trim();
    if (text.length <= 220) return text;
    return '${text.substring(0, 220)}…';
  }
}

class _SalesBucket {
  int revenueKobo = 0;
  int feeKobo = 0;
  int orderCount = 0;
}
