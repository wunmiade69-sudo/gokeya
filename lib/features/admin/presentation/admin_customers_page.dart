import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminCustomersPage extends ConsumerStatefulWidget {
  const AdminCustomersPage({super.key});

  @override
  ConsumerState<AdminCustomersPage> createState() => _AdminCustomersPageState();
}

class _AdminCustomersPageState extends ConsumerState<AdminCustomersPage> {
  final _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final users = ref.watch(adminUsersProvider(_query));

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Customers',
          subtitle: 'Search by username, name, email, phone or user ID. Sensitive values are masked.',
          actions: [
            AdminSearchField(
              controller: _search,
              hint: 'Username, name, email, phone or ID',
              onSubmitted: (value) => setState(() => _query = value.trim()),
            ),
          ],
        ),
        AdminAsyncView<List<AdminUser>>(
          value: users,
          onRetry: () => ref.invalidate(adminUsersProvider(_query)),
          emptyTitle: 'No customers found',
          emptyMessage: _query.isEmpty
              ? 'admin_list_users returned no profiles.'
              : 'No profile matched "$_query". The RPC searches the latest 100 rows.',
          builder: (rows) => AdminListPane(
            children: [for (final user in rows) _userCard(context, user)],
          ),
        ),
      ],
    );
  }

  Widget _userCard(BuildContext context, AdminUser user) {
    final initial = user.fullName.isNotEmpty
        ? user.fullName[0].toUpperCase()
        : user.username.isNotEmpty
            ? user.username[0].toUpperCase()
            : '?';
    return AdminCard(
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => AdminCustomerDetailPage(userId: user.userId),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              CircleAvatar(
                backgroundColor: AppTheme.softLavender,
                foregroundColor: AppTheme.primaryDeep,
                child: Text(initial, style: const TextStyle(fontWeight: FontWeight.w800)),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      user.fullName.isEmpty ? user.username : user.fullName,
                      style: Theme.of(context).textTheme.titleMedium,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '@${user.username}  ·  ${maskEmail(user.email)}',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${maskPhone(user.phoneNumber)}  ·  Joined ${formatDate(user.createdAt)}',
                      style: const TextStyle(fontSize: 11, color: Color(0xFF8B849D)),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  AdminStatusChip(user.accountStatus),
                  const SizedBox(height: 8),
                  const Icon(Icons.chevron_right, size: 18, color: AppTheme.primary),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class AdminCustomerDetailPage extends ConsumerStatefulWidget {
  const AdminCustomerDetailPage({super.key, required this.userId});

  final String userId;

  @override
  ConsumerState<AdminCustomerDetailPage> createState() =>
      _AdminCustomerDetailPageState();
}

class _AdminCustomerDetailPageState extends ConsumerState<AdminCustomerDetailPage> {
  bool _busy = false;

  Future<void> _refresh() async {
    ref.invalidate(adminCustomerDetailProvider(widget.userId));
    await ref.read(adminCustomerDetailProvider(widget.userId).future);
  }

  Future<void> _changeStatus(AdminUser user) async {
    final restore = user.isActive;
    final reason = await showAdminReasonDialog(
      context: context,
      title: restore ? 'Suspend this customer?' : 'Restore this customer?',
      actionLabel: restore ? 'Suspend' : 'Restore',
      note: 'The reason is required. The action is only applied if backend row-level '
          'security permits staff writes; an audit row is attempted after a successful change.',
    );
    if (reason == null) return;
    setState(() => _busy = true);
    final result = await ref.read(adminRepositoryProvider).setCustomerStatus(
          userId: user.userId,
          status: restore ? 'suspended' : 'active',
          reason: reason,
        );
    if (!mounted) return;
    setState(() => _busy = false);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(result.message)));
    if (result.ok) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final detail = ref.watch(adminCustomerDetailProvider(widget.userId));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Customer detail'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _refresh,
          ),
        ],
      ),
      body: AdminAsyncView<AdminCustomerDetail>(
        value: detail,
        onRetry: _refresh,
        builder: (data) => ListView(
          padding: const EdgeInsets.all(24),
          children: [
            AdminPageHeader(
              title: data.user.fullName.isEmpty
                  ? data.user.username
                  : data.user.fullName,
              subtitle: '@${data.user.username}  ·  ${maskId(data.user.userId)}',
              actions: [
                AdminStatusChip(data.user.accountStatus),
                _busy
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2.4),
                      )
                    : OutlinedButton.icon(
                        onPressed: () => _changeStatus(data.user),
                        icon: Icon(data.user.isActive
                            ? Icons.block_outlined
                            : Icons.restore_from_trash_outlined),
                        label: Text(data.user.isActive ? 'Suspend' : 'Restore'),
                      ),
              ],
            ),
            const Padding(
              padding: EdgeInsets.only(bottom: 16),
              child: AdminInfoBanner(
                text: 'Email, phone and IDs are masked. NIN and identity evidence are '
                    'never rendered in this console. Account status changes require a backend '
                    'staff RPC with MFA and server-side audit logging; RLS may refuse the direct update.',
                tone: AdminTone.warning,
              ),
            ),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const AdminSectionTitle('Profile'),
                  AdminKeyValue('User ID', data.user.userId, monospace: true),
                  AdminKeyValue('Full name', data.user.fullName),
                  AdminKeyValue('Username', data.user.username),
                  AdminKeyValue('Email', maskEmail(data.user.email)),
                  AdminKeyValue('Phone', maskPhone(data.user.phoneNumber)),
                  AdminKeyValue('Status', data.user.accountStatus),
                  AdminKeyValue('Email verified',
                      data.user.emailVerifiedAt == null ? 'No' : formatDate(data.user.emailVerifiedAt)),
                  AdminKeyValue('Last activity', formatDate(data.user.lastActivityAt, withTime: true)),
                  AdminKeyValue('Created', formatDate(data.user.createdAt, withTime: true)),
                ],
              ),
            ),
            const SizedBox(height: 16),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AdminSectionTitle(
                    'Orders',
                    trailing: Text(
                      '${data.orders.length} matched in latest 100 transactions',
                      style: const TextStyle(fontSize: 11, color: Color(0xFF6B6480)),
                    ),
                  ),
                  if (data.orders.isEmpty)
                    const Text(
                      'No orders matched this profile name or phone number in the available RPC window.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
                    )
                  else
                    for (final order in data.orders)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          order.publicReference,
                          style: const TextStyle(
                              fontSize: 13, fontWeight: FontWeight.w700),
                        ),
                        subtitle: Text(
                          '${formatDate(order.createdAt, withTime: true)}  ·  ${order.fulfilmentMethod}',
                          style: const TextStyle(fontSize: 11),
                        ),
                        trailing: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(formatKobo(order.totalKobo),
                                style: const TextStyle(
                                    fontSize: 12, fontWeight: FontWeight.w700)),
                            const SizedBox(height: 4),
                            AdminStatusChip(order.status, compact: true),
                          ],
                        ),
                      ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const AdminSectionTitle('Payments'),
                  if (data.orders.isEmpty)
                    const Text('No payment intent is linked to a matched order.',
                        style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)))
                  else
                    for (final order in data.orders)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 7),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${order.provider.isEmpty ? "unknown provider" : order.provider}  ·  ${maskId(order.providerReference)}',
                                style: const TextStyle(fontSize: 12),
                              ),
                            ),
                            AdminStatusChip(
                              order.paymentStatus.isEmpty
                                  ? 'no payment intent'
                                  : order.paymentStatus,
                              compact: true,
                            ),
                          ],
                        ),
                      ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const AdminSectionTitle('Addresses'),
                  if (!data.addressesAvailable)
                    const AdminInfoBanner(
                      text: 'customer_addresses is owner-scoped under current RLS; no staff read is available.',
                      tone: AdminTone.info,
                    )
                  else if (data.addresses.isEmpty)
                    const Text('No saved addresses are visible for this account.',
                        style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)))
                  else
                    for (final address in data.addresses)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Text(
                          '${adminString(address['label'])}  ·  ${adminString(address['address_line1'])}, '
                          '${adminString(address['city'])}  ·  ${maskPhone(adminString(address['phone']))}',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const AdminSectionTitle('Support history'),
                  if (data.tickets.isEmpty)
                    const Text('No support tickets were found for this account.',
                        style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)))
                  else
                    for (final ticket in data.tickets)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(ticket.subject,
                            style: const TextStyle(fontSize: 13)),
                        subtitle: Text(
                          '${ticket.category}  ·  ${formatDate(ticket.createdAt)}',
                          style: const TextStyle(fontSize: 11),
                        ),
                        trailing: AdminStatusChip(ticket.status, compact: true),
                      ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
