import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminMerchantsPage extends ConsumerStatefulWidget {
  const AdminMerchantsPage({super.key});

  @override
  ConsumerState<AdminMerchantsPage> createState() => _AdminMerchantsPageState();
}

class _AdminMerchantsPageState extends ConsumerState<AdminMerchantsPage> {
  final _search = TextEditingController();
  String _query = '';
  String? _busyId;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _review(AdminKycCase item, String status, String label) async {
    final reason = await showAdminReasonDialog(
      context: context,
      title: '$label – ${item.businessName.isEmpty ? "merchant" : item.businessName}',
      actionLabel: label,
      note: status == 'suspended'
          ? 'Suspension is recorded by the backend KYC RPC and is audited server-side.'
          : 'The backend KYC RPC writes its own audit event. A reason is mandatory.',
    );
    if (reason == null) return;
    setState(() => _busyId = item.merchantId);
    final result = await ref.read(adminRepositoryProvider).reviewKyc(
          merchantId: item.merchantId,
          status: status,
          reason: reason,
        );
    if (!mounted) return;
    setState(() => _busyId = null);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(result.message)));
    if (result.ok) {
      ref.invalidate(adminKycCasesProvider);
      ref.invalidate(adminMerchantsProvider);
      ref.invalidate(adminMetricsProvider);
      ref.invalidate(adminOverviewProvider);
    }
  }

  Widget _queueCard(BuildContext context, AdminKycCase item) {
    final busy = _busyId == item.merchantId;
    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  item.businessName.isEmpty ? 'Unnamed merchant' : item.businessName,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              AdminStatusChip(item.verificationStatus),
            ],
          ),
          const SizedBox(height: 12),
          AdminKeyValue('Case ID', item.kycCaseId, monospace: true),
          AdminKeyValue('Applicant', item.fullName),
          AdminKeyValue('Contact', '${maskEmail(item.email)}  ·  ${maskPhone(item.phoneNumber)}'),
          AdminKeyValue('Address', item.residentialAddress.isEmpty ? '—' : item.residentialAddress),
          AdminKeyValue('Business motive', item.businessMotive),
          AdminKeyValue('Product source', item.productSource),
          AdminKeyValue('Shipping plan', item.shippingPlan),
          AdminKeyValue('Fulfilment time', item.fulfilmentTime),
          AdminKeyValue('Returns plan', item.returnsPlan),
          AdminKeyValue('Submitted', formatDate(item.submittedAt, withTime: true)),
          if (item.reviewNotes.isNotEmpty)
            AdminKeyValue('Reviewer note', item.decisionReason.isEmpty
                ? item.reviewNotes
                : item.decisionReason),
          const SizedBox(height: 12),
          const AdminInfoBanner(
            text: 'NIN, identity type/reference and uploaded evidence are deliberately not '
                'displayed here. Review those only in the restricted KYC evidence area.',
            tone: AdminTone.info,
          ),
          const SizedBox(height: 14),
          if (busy)
            const LinearProgressIndicator(minHeight: 3)
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ElevatedButton.icon(
                  onPressed: () => _review(item, 'approved', 'Approve'),
                  icon: const Icon(Icons.check_circle_outline, size: 17),
                  label: const Text('Approve'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _review(item, 'needs_more_information', 'Request info'),
                  icon: const Icon(Icons.help_outline, size: 17),
                  label: const Text('Needs info'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _review(item, 'rejected', 'Reject'),
                  icon: const Icon(Icons.close_rounded, size: 17),
                  label: const Text('Reject'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _review(item, 'suspended', 'Suspend'),
                  icon: const Icon(Icons.block_outlined, size: 17),
                  label: const Text('Suspend'),
                ),
                TextButton.icon(
                  onPressed: () => _review(item, 'approved', 'Restore'),
                  icon: const Icon(Icons.restore_from_trash_outlined, size: 17),
                  label: const Text('Restore'),
                ),
              ],
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cases = ref.watch(adminKycCasesProvider);
    final merchants = ref.watch(adminMerchantsProvider(_query));

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Merchants & KYC',
          subtitle: 'Review verification cases and monitor merchant accounts.',
        ),
        AdminPermissionNote(
          role: 'kyc_reviewer',
          message: 'The KYC queue and review actions require the kyc_reviewer role (or admin) '
              'and an MFA session. The backend enforces this even if the controls are visible.',
        ),
        const AdminSectionTitle('KYC review queue'),
        AdminAsyncView<List<AdminKycCase>>(
          value: cases,
          onRetry: () => ref.invalidate(adminKycCasesProvider),
          emptyTitle: 'Queue is clear',
          emptyMessage: 'No submitted, under-review or needs-information cases were returned.',
          icon: Icons.verified_user_outlined,
          builder: (rows) => AdminListPane(
            children: [for (final item in rows) _queueCard(context, item)],
          ),
        ),
        const SizedBox(height: 26),
        AdminSectionTitle('All merchants'),
        AdminSearchField(
          controller: _search,
          hint: 'Business name, phone, merchant or owner ID',
          onSubmitted: (value) => setState(() => _query = value.trim()),
        ),
        const SizedBox(height: 14),
        AdminAsyncView<List<AdminMerchant>>(
          value: merchants,
          onRetry: () => ref.invalidate(adminMerchantsProvider(_query)),
          emptyTitle: 'No merchants found',
          emptyMessage: _query.isEmpty
              ? 'admin_list_merchants returned no rows.'
              : 'No merchant matched "$_query" in the available RPC window.',
          builder: (rows) => AdminListPane(
            children: [
              for (final merchant in rows)
                AdminCard(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      CircleAvatar(
                        backgroundColor: AppTheme.softLavender,
                        foregroundColor: AppTheme.primaryDeep,
                        child: const Icon(Icons.storefront_outlined, size: 19),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              merchant.displayName.isEmpty
                                  ? merchant.businessName
                                  : merchant.displayName,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${merchant.category}  ·  ${merchant.state} ${merchant.lga}',
                              style: const TextStyle(
                                  fontSize: 12, color: Color(0xFF6B6480)),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${maskId(merchant.merchantId)}  ·  owner ${maskId(merchant.ownerUserId)}',
                              style: const TextStyle(
                                  fontSize: 11, color: Color(0xFF8B849D)),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${maskPhone(merchant.businessPhone)}  ·  /${merchant.storeSlug}',
                              style: const TextStyle(
                                  fontSize: 11, color: Color(0xFF8B849D)),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 10),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          AdminStatusChip(merchant.verificationStatus),
                          const SizedBox(height: 6),
                          Text(formatDate(merchant.createdAt),
                              style: const TextStyle(
                                  fontSize: 10.5, color: Color(0xFF8B849D))),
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
}
