import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminSupportPage extends ConsumerStatefulWidget {
  const AdminSupportPage({super.key});

  @override
  ConsumerState<AdminSupportPage> createState() => _AdminSupportPageState();
}

class _AdminSupportPageState extends ConsumerState<AdminSupportPage> {
  final _search = TextEditingController();
  String _query = '';
  String? _busyTicket;

  static const _statuses = <String>['open', 'pending', 'resolved', 'closed'];

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _respond(AdminSupportTicket ticket) async {
    final responseController = TextEditingController(text: ticket.staffResponse);
    var status = _statuses.contains(ticket.status) ? ticket.status : 'open';
    var takeOwnership = false;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (builderContext, setDialogState) => AlertDialog(
          title: const Text('Respond to ticket'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ticket.subject,
                    style: const TextStyle(
                        fontSize: 13, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                Text(
                  '${maskEmail(ticket.customerEmail)}  ·  ${ticket.category}  ·  '
                  '${formatDate(ticket.createdAt)}',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF6B6480)),
                ),
                const SizedBox(height: 12),
                Text(
                  ticket.message,
                  style: const TextStyle(fontSize: 12.5, height: 1.5),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                  value: status,
                  decoration: const InputDecoration(labelText: 'Status'),
                  items: [
                    for (final option in _statuses)
                      DropdownMenuItem<String>(
                        value: option,
                        child: Text(option.replaceAll('_', ' ')),
                      ),
                  ],
                  onChanged: (value) =>
                      setDialogState(() => status = value ?? 'open'),
                ),
                const SizedBox(height: 10),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Take ownership'),
                  subtitle: const Text(
                    'Records the acting staff member. The schema has no dedicated assignee column.',
                    style: TextStyle(fontSize: 11),
                  ),
                  value: takeOwnership,
                  onChanged: (value) =>
                      setDialogState(() => takeOwnership = value),
                ),
                const SizedBox(height: 8),
                TextFormField(
                  controller: responseController,
                  maxLines: 5,
                  decoration: const InputDecoration(
                    labelText: 'Staff response',
                    hintText: 'Write a clear, actionable reply',
                  ),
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
                if (responseController.text.trim().length < 3) return;
                Navigator.of(dialogContext).pop(true);
              },
              child: const Text('Save response'),
            ),
          ],
        ),
      ),
    );
    final response = responseController.text.trim();
    responseController.dispose();
    if (confirmed != true) return;

    setState(() => _busyTicket = ticket.ticketId);
    final label = ref.read(adminRolesProvider).value?.primaryLabel ?? 'staff';
    final result = await ref.read(adminRepositoryProvider).respondToTicket(
          ticketId: ticket.ticketId,
          responseText: response,
          status: status,
          takeOwnership: takeOwnership,
          staffLabel: label,
        );
    if (!mounted) return;
    setState(() => _busyTicket = null);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(result.message)));
    if (result.ok) ref.invalidate(adminTicketsProvider(_query));
  }

  @override
  Widget build(BuildContext context) {
    final tickets = ref.watch(adminTicketsProvider(_query));

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Support cases',
          subtitle: 'Customer tickets visible to staff. Replies and status changes are REST updates scoped by RLS.',
          actions: [
            AdminSearchField(
              controller: _search,
              hint: 'Subject, customer email or order reference',
              onSubmitted: (value) => setState(() => _query = value.trim()),
            ),
          ],
        ),
        const Padding(
          padding: EdgeInsets.only(bottom: 16),
          child: AdminInfoBanner(
            text: 'Only the support role (or admin) can read and update tickets, and the backend '
                'requires an MFA session. There is no dedicated assignee column, so taking ownership '
                'records the acting staff id and a note in the response.',
            tone: AdminTone.info,
          ),
        ),
        AdminPermissionNote(
          role: 'support',
          message: 'Your session does not currently have the support role. The backend will refuse ticket writes.',
        ),
        AdminAsyncView<List<AdminSupportTicket>>(
          value: tickets,
          onRetry: () => ref.invalidate(adminTicketsProvider(_query)),
          emptyTitle: 'No tickets found',
          emptyMessage: _query.isEmpty
              ? 'No support tickets are visible to this session.'
              : 'No ticket matched "$_query".',
          icon: Icons.support_agent_outlined,
          builder: (rows) => AdminListPane(
            children: [
              for (final ticket in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              ticket.subject,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          AdminStatusChip(ticket.status),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        '${maskEmail(ticket.customerEmail)}  ·  ${ticket.category}  ·  '
                        '${formatDate(ticket.createdAt, withTime: true)}',
                        style: const TextStyle(
                            fontSize: 11, color: Color(0xFF6B6480)),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        ticket.message,
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12.5, height: 1.45),
                      ),
                      if (ticket.staffResponse.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: AppTheme.softLavender.withOpacity(0.5),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            'Staff: ${ticket.staffResponse}',
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12, height: 1.45),
                          ),
                        ),
                      ],
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          if (ticket.orderReference.isNotEmpty)
                            Expanded(
                              child: Text(
                                'Order ${ticket.orderReference}',
                                style: const TextStyle(
                                    fontSize: 11, color: Color(0xFF8B849D)),
                              ),
                            )
                          else
                            const Spacer(),
                          _busyTicket == ticket.ticketId
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(strokeWidth: 2.2),
                                )
                              : OutlinedButton.icon(
                                  onPressed: () => _respond(ticket),
                                  icon: const Icon(Icons.reply_outlined, size: 16),
                                  label: const Text('Respond'),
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
}
