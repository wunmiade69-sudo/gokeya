import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminPromotionsPage extends ConsumerStatefulWidget {
  const AdminPromotionsPage({super.key});

  @override
  ConsumerState<AdminPromotionsPage> createState() =>
      _AdminPromotionsPageState();
}

class _AdminPromotionsPageState extends ConsumerState<AdminPromotionsPage> {
  final _search = TextEditingController();
  String _query = '';
  int _tab = 0;
  String? _busyId;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _referralAction(
    AdminReferralAttribution row,
    String action,
  ) async {
    String reason = '';
    if (action != 'approve') {
      final entered = await showAdminReasonDialog(
        context: context,
        title: action == 'reject' ? 'Reject commission?' : 'Reverse commission?',
        actionLabel: action == 'reject' ? 'Reject' : 'Reverse',
        note: action == 'reverse'
            ? 'This is not a payout. Current migrations grant reverse_referral_commission to '
                'service_role only; full refunds reverse commissions on the server. '
                'The backend decision will be shown, never assumed.'
            : 'The reason is stored with the rejection. Admin role with MFA is required.',
      );
      if (entered == null) return;
      reason = entered;
    }

    setState(() => _busyId = row.attributionId);
    final repository = ref.read(adminRepositoryProvider);
    final result = switch (action) {
      'approve' => await repository.approveReferral(row.attributionId),
      'reject' => await repository.rejectReferral(row.attributionId, reason),
      _ => await repository.reverseReferral(row.attributionId, reason),
    };
    if (!mounted) return;
    setState(() => _busyId = null);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(result.message)));
    if (result.ok) {
      ref.invalidate(adminReferralsProvider);
      ref.invalidate(adminAuditProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final coupons = ref.watch(adminCouponsProvider(_query));
    final referrals = ref.watch(adminReferralsProvider(_query));
    final feeRules = ref.watch(adminFeeRulesProvider(_query));

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Promotions & commissions',
          subtitle: 'Read-only coupon monitoring, referral review and fee-rule visibility.',
          actions: [
            AdminSearchField(
              controller: _search,
              hint: 'Code, merchant, order or status',
              onSubmitted: (value) => setState(() => _query = value.trim()),
            ),
          ],
        ),
        SegmentedButton<int>(
          segments: const [
            ButtonSegment<int>(value: 0, label: Text('Coupons'), icon: Icon(Icons.local_offer_outlined)),
            ButtonSegment<int>(value: 1, label: Text('Referrals'), icon: Icon(Icons.group_outlined)),
            ButtonSegment<int>(value: 2, label: Text('Fee rules'), icon: Icon(Icons.tune_outlined)),
          ],
          selected: <int>{_tab},
          onSelectionChanged: (selection) =>
              setState(() => _tab = selection.first),
        ),
        const SizedBox(height: 20),
        AnimatedSwitcher(
          duration: AppTheme.base,
          switchInCurve: AppTheme.easing,
          transitionBuilder: (child, animation) => FadeTransition(
            opacity: animation,
            child: child,
          ),
          child: KeyedSubtree(
            key: ValueKey(_tab),
            child: _tab == 0
                ? _coupons(context, coupons)
                : _tab == 1
                    ? _referrals(context, referrals)
                    : _fees(context, feeRules),
          ),
        ),
      ],
    );
  }

  Widget _coupons(BuildContext context, AsyncValue<List<AdminCoupon>> value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(bottom: 14),
          child: AdminInfoBanner(
            text: 'Coupons are monitored read-only. Under current RLS only active coupons '
                'of approved merchants are exposed to non-owner sessions; deactivated or '
                'unapproved merchants’ coupons will not appear.',
            icon: Icons.visibility_outlined,
          ),
        ),
        AdminAsyncView<List<AdminCoupon>>(
          value: value,
          onRetry: () => ref.invalidate(adminCouponsProvider(_query)),
          emptyTitle: 'No coupons visible',
          emptyMessage: _query.isEmpty
              ? 'No active coupons were returned.'
              : 'No coupon matched "$_query".',
          icon: Icons.local_offer_outlined,
          builder: (rows) => AdminListPane(
            children: [
              for (final coupon in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${coupon.code}  ·  ${coupon.name}',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          AdminStatusChip(
                            coupon.isActive ? 'active' : 'inactive',
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      AdminKeyValue('Discount', coupon.discountLabel),
                      AdminKeyValue('Merchant ID', maskId(coupon.merchantId), monospace: true),
                      AdminKeyValue(
                        'Usage',
                        '${coupon.usageCount}'
                            '${coupon.usageLimit > 0 ? " / ${coupon.usageLimit}" : ""}',
                      ),
                      AdminKeyValue('Minimum purchase', formatKobo(coupon.minPurchaseKobo)),
                      AdminKeyValue(
                        'Valid',
                        '${formatDate(coupon.startsAt)} – ${formatDate(coupon.expiresAt)}',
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

  Widget _referrals(
    BuildContext context,
    AsyncValue<List<AdminReferralAttribution>> value,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(bottom: 14),
          child: AdminInfoBanner(
            text: 'Payouts are disabled in this console. Approve and reject are admin/MFA RPCs; '
                'reversal is a backend service-role workflow triggered by full refunds, not a payout. '
                'Referral rows are only visible where RLS grants the session access.',
            tone: AdminTone.warning,
          ),
        ),
        AdminPermissionNote(
          role: 'admin',
          message: 'Approve and reject require the admin role with MFA. The backend enforces this.',
        ),
        AdminAsyncView<List<AdminReferralAttribution>>(
          value: value,
          onRetry: () => ref.invalidate(adminReferralsProvider(_query)),
          emptyTitle: 'No referrals visible',
          emptyMessage: _query.isEmpty
              ? 'No attributions are visible to this session.'
              : 'No attribution matched "$_query".',
          icon: Icons.group_outlined,
          builder: (rows) => AdminListPane(
            children: [
              for (final row in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'Commission ${formatKobo(row.commissionKobo)}',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          AdminStatusChip(row.status),
                        ],
                      ),
                      const SizedBox(height: 10),
                      AdminKeyValue('Attribution', maskId(row.attributionId), monospace: true),
                      AdminKeyValue('Order', maskId(row.orderId), monospace: true),
                      AdminKeyValue('Order value', formatKobo(row.orderKobo)),
                      AdminKeyValue('Customer', maskEmail(row.referredCustomerEmail)),
                      AdminKeyValue('Created', formatDate(row.createdAt, withTime: true)),
                      if (row.rejectionReason.isNotEmpty)
                        AdminKeyValue('Reason', row.rejectionReason),
                      const SizedBox(height: 12),
                      if (_busyId == row.attributionId)
                        const LinearProgressIndicator(minHeight: 3)
                      else
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            if (row.canApprove)
                              ElevatedButton.icon(
                                onPressed: () => _referralAction(row, 'approve'),
                                icon: const Icon(Icons.check_circle_outline, size: 16),
                                label: const Text('Approve'),
                              ),
                            if (row.canReject)
                              OutlinedButton.icon(
                                onPressed: () => _referralAction(row, 'reject'),
                                icon: const Icon(Icons.close_rounded, size: 16),
                                label: const Text('Reject'),
                              ),
                            if (row.canReverse)
                              TextButton.icon(
                                onPressed: () => _referralAction(row, 'reverse'),
                                icon: const Icon(Icons.undo_rounded, size: 16),
                                label: const Text('Request reversal'),
                              ),
                          ],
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

  Widget _fees(BuildContext context, AsyncValue<List<AdminFeeRule>> value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(bottom: 14),
          child: AdminInfoBanner(
            text: 'Fee rules are read from admin_list_fee_rules. They are percentages in basis '
                'points plus a fixed kobo amount per sold unit. Changes require the admin role '
                'with MFA and are recorded in the audit log by the backend RPC.',
            icon: Icons.tune_outlined,
          ),
        ),
        AdminAsyncView<List<AdminFeeRule>>(
          value: value,
          onRetry: () => ref.invalidate(adminFeeRulesProvider(_query)),
          emptyTitle: 'No fee rules',
          emptyMessage: 'No merchant fee rules were returned for this session.',
          icon: Icons.tune_outlined,
          builder: (rows) => AdminListPane(
            children: [
              for (final rule in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        rule.displayName.isEmpty
                            ? rule.businessName
                            : rule.displayName,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 10),
                      AdminKeyValue('Merchant ID', maskId(rule.merchantId), monospace: true),
                      AdminKeyValue(
                        'Merchant fee',
                        '${(rule.merchantFeeBps / 100).toStringAsFixed(2)}%  +  '
                            '${formatKobo(rule.merchantFeeKoboPerUnit)} / unit',
                      ),
                      AdminKeyValue(
                        'Product overrides',
                        '${rule.productOverrides.length}',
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
