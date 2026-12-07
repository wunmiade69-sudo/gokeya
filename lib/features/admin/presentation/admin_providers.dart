import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/presentation/auth_providers.dart';
import '../data/admin_repository.dart';
import '../domain/admin_models.dart';

final adminRepositoryProvider = Provider<AdminRepository>((ref) {
  return AdminRepository(ref.watch(supabaseClientProvider));
});

/// Role snapshot for UI gating only. The backend RPCs and RLS policies remain
/// the real permission boundary; these checks merely avoid offering actions
/// that would be refused anyway.
class AdminRoleState {
  const AdminRoleState({
    required this.staff,
    required this.admin,
    required this.kycReviewer,
    required this.support,
  });

  final bool staff;
  final bool admin;
  final bool kycReviewer;
  final bool support;

  bool can(String role) {
    switch (role) {
      case 'admin':
        return admin;
      case 'kyc_reviewer':
        return admin || kycReviewer;
      case 'support':
        return admin || support;
      default:
        return staff;
    }
  }

  String get primaryLabel {
    if (admin) return 'Administrator';
    if (kycReviewer) return 'KYC reviewer';
    if (support) return 'Support staff';
    return 'Staff';
  }
}

final adminRolesProvider = FutureProvider<AdminRoleState>((ref) async {
  final repository = ref.watch(adminRepositoryProvider);
  final results = await Future.wait([
    repository.isStaff(),
    repository.isStaff('admin'),
    repository.isStaff('kyc_reviewer'),
    repository.isStaff('support'),
  ]);
  return AdminRoleState(
    staff: results[0],
    admin: results[1],
    kycReviewer: results[2],
    support: results[3],
  );
});

/// Kept for compatibility with existing callers.
final adminMetricsProvider = FutureProvider<AdminMetrics>((ref) {
  return ref.watch(adminRepositoryProvider).getMetrics();
});

final adminOverviewProvider =
    FutureProvider.family<AdminOverview, AdminDateFilter>((ref, filter) {
  return ref.watch(adminRepositoryProvider).loadOverview(filter);
});

final adminUsersProvider =
    FutureProvider.family<List<AdminUser>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listUsers(search);
});

final adminCustomerDetailProvider =
    FutureProvider.family<AdminCustomerDetail, String>((ref, userId) {
  return ref.watch(adminRepositoryProvider).getCustomerDetail(userId);
});

final adminMerchantsProvider =
    FutureProvider.family<List<AdminMerchant>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listMerchants(search);
});

final adminKycCasesProvider = FutureProvider<List<AdminKycCase>>((ref) {
  return ref.watch(adminRepositoryProvider).listKycCases();
});

final adminTransactionsProvider =
    FutureProvider.family<List<AdminTransaction>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listTransactions(search);
});

final adminRefundsProvider = FutureProvider<List<AdminRefund>>((ref) {
  return ref.watch(adminRepositoryProvider).listRefunds();
});

final adminTicketsProvider =
    FutureProvider.family<List<AdminSupportTicket>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listTickets(search);
});

final adminAuditProvider =
    FutureProvider.family<List<AdminAuditEvent>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listAuditEvents(search);
});

final adminFeeRulesProvider =
    FutureProvider.family<List<AdminFeeRule>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listFeeRules(search);
});

final adminCouponsProvider =
    FutureProvider.family<List<AdminCoupon>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listCoupons(search);
});

final adminReferralsProvider =
    FutureProvider.family<List<AdminReferralAttribution>, String>((ref, search) {
  return ref.watch(adminRepositoryProvider).listReferrals(search);
});

final adminRiskEventsProvider = FutureProvider<List<AdminRiskEvent>>((ref) {
  return ref.watch(adminRepositoryProvider).listRiskEvents();
});
