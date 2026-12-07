import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminRiskPage extends ConsumerStatefulWidget {
  const AdminRiskPage({super.key});

  @override
  ConsumerState<AdminRiskPage> createState() => _AdminRiskPageState();
}

class _AdminRiskPageState extends ConsumerState<AdminRiskPage> {
  String? _busyId;

  static const _statuses = <String>[
    'open', 'under_review', 'assigned', 'resolved', 'dismissed',
  ];

  Future<Map<String, String>?> _openDialog(
    AdminRiskEvent event, {
    required bool resolve,
  }) async {
    final assignee = TextEditingController(text: event.assignee);
    final note = TextEditingController(text: event.resolutionNote);
    var status = resolve
        ? 'resolved'
        : (_statuses.contains(event.status) ? event.status : 'under_review');
    final formKey = GlobalKey<FormState>();

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (builderContext, setDialogState) => AlertDialog(
          title: Text(resolve ? 'Resolve risk event' : 'Assign risk event'),
          content: Form(
            key: formKey,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    event.reason.isEmpty ? 'Risk event' : event.reason,
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 12),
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
                  TextFormField(
                    controller: assignee,
                    decoration: const InputDecoration(
                      labelText: 'Assigned to',
                      hintText: 'Staff member or team',
                    ),
                    validator: resolve
                        ? null
                        : (value) => (value ?? '').trim().isEmpty
                            ? 'Enter who is investigating.'
                            : null,
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: note,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      labelText: resolve ? 'Resolution note' : 'Investigation note',
                      hintText: 'Record evidence reviewed and conclusion',
                    ),
                    validator: (value) => (value ?? '').trim().length < 3
                        ? 'A note of at least 3 characters is required.'
                        : null,
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () {
                if (formKey.currentState?.validate() ?? false) {
                  Navigator.of(dialogContext).pop(true);
                }
              },
              child: Text(resolve ? 'Resolve' : 'Assign'),
            ),
          ],
        ),
      ),
    );

    if (confirmed != true) {
      assignee.dispose();
      note.dispose();
      return null;
    }
    final payload = <String, String>{
      'status': status,
      'assignee': assignee.text.trim(),
      'note': note.text.trim(),
    };
    assignee.dispose();
    note.dispose();
    return payload;
  }

  Future<void> _apply(AdminRiskEvent event, Map<String, String> payload) async {
    setState(() => _busyId = event.id);
    final result = await ref.read(adminRepositoryProvider).updateRiskEvent(
          event: event,
          status: payload['status'] ?? 'open',
          assignee: payload['assignee'],
          note: payload['note'],
        );
    if (!mounted) return;
    setState(() => _busyId = null);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(result.message)));
    if (result.ok) ref.invalidate(adminRiskEventsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final events = ref.watch(adminRiskEventsProvider);
    final roles = ref.watch(adminRolesProvider);

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Risk & security',
          subtitle: 'Risk signals raised on accounts, merchants and orders.',
          actions: [
            OutlinedButton.icon(
              onPressed: () => ref.invalidate(adminRiskEventsProvider),
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: const Text('Refresh'),
            ),
          ],
        ),
        const Padding(
          padding: EdgeInsets.only(bottom: 16),
          child: AdminInfoBanner(
            text: 'Scores and risk levels are investigation aids, not proof of wrongdoing. '
                'Corroborate with order, payment and KYC evidence before restricting an account. '
                'Assignments and resolutions are recorded where backend write policy allows.',
            tone: AdminTone.warning,
          ),
        ),
        AdminPermissionNote(
          role: 'admin',
          message: 'Risk updates depend on a staff write policy on risk_events. The backend is the final authority.',
        ),
        AdminAsyncView<List<AdminRiskEvent>>(
          value: events,
          onRetry: () => ref.invalidate(adminRiskEventsProvider),
          emptyTitle: 'No risk events',
          emptyMessage: 'risk_events returned no rows. If the table or staff read policy is '
              'missing, the backend must expose it before this screen can show signals.',
          icon: Icons.shield_outlined,
          builder: (rows) => AdminListPane(
            children: [
              for (final event in rows)
                AdminCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              event.reason.isEmpty ? 'Risk event' : event.reason,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          if (event.level.isNotEmpty)
                            AdminStatusChip(event.level, compact: true),
                        ],
                      ),
                      const SizedBox(height: 10),
                      AdminKeyValue('Event ID', maskId(event.id), monospace: true),
                      AdminKeyValue('Subject ID', maskId(event.subjectId), monospace: true),
                      AdminKeyValue('Score', event.score.isEmpty ? '—' : event.score),
                      AdminKeyValue('Status', event.status.isEmpty ? '—' : event.status),
                      AdminKeyValue('Assignee', event.assignee.isEmpty ? '—' : event.assignee),
                      AdminKeyValue('Detected', formatDate(event.createdAt, withTime: true)),
                      if (event.resolutionNote.isNotEmpty)
                        AdminKeyValue('Note', event.resolutionNote),
                      const SizedBox(height: 12),
                      if (_busyId == event.id)
                        const LinearProgressIndicator(minHeight: 3)
                      else
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            OutlinedButton.icon(
                              onPressed: () async {
                                final payload = await _openDialog(event, resolve: false);
                                if (payload != null && mounted) {
                                  await _apply(event, payload);
                                }
                              },
                              icon: const Icon(Icons.person_add_outlined, size: 16),
                              label: const Text('Assign'),
                            ),
                            ElevatedButton.icon(
                              onPressed: (roles.value?.can('admin') ?? false)
                                  ? () async {
                                      final payload =
                                          await _openDialog(event, resolve: true);
                                      if (payload != null && mounted) {
                                        await _apply(event, payload);
                                      }
                                    }
                                  : null,
                              icon: const Icon(Icons.verified_outlined, size: 16),
                              label: const Text('Resolve'),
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
