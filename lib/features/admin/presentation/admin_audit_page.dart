import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/admin_models.dart';
import 'admin_providers.dart';
import 'admin_widgets.dart';

class AdminAuditPage extends ConsumerStatefulWidget {
  const AdminAuditPage({super.key});

  @override
  ConsumerState<AdminAuditPage> createState() => _AdminAuditPageState();
}

class _AdminAuditPageState extends ConsumerState<AdminAuditPage> {
  final _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  List<MapEntry<String, String>> _metadataRows(AdminAuditEvent event) {
    final rows = <MapEntry<String, String>>[];
    for (final entry in event.metadata.entries) {
      final raw = entry.value == null ? '' : '${entry.value}';
      if (raw.isEmpty || raw.length > 180) continue;
      final key = entry.key.toLowerCase();
      if (key.contains('email')) {
        rows.add(MapEntry(entry.key, maskEmail(raw)));
      } else if (key.contains('phone')) {
        rows.add(MapEntry(entry.key, maskPhone(raw)));
      } else if (key.contains('nin') || key.contains('identity')) {
        rows.add(MapEntry(entry.key, '••••'));
      } else {
        rows.add(MapEntry(entry.key, raw));
      }
    }
    return rows;
  }

  @override
  Widget build(BuildContext context) {
    final events = ref.watch(adminAuditProvider(_query));

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        AdminPageHeader(
          title: 'Audit log',
          subtitle: 'Read-only record of privileged actions. Events are written by backend RPCs, not by this screen.',
          actions: [
            AdminSearchField(
              controller: _search,
              hint: 'Action, entity, actor or metadata',
              onSubmitted: (value) => setState(() => _query = value.trim()),
            ),
          ],
        ),
        const Padding(
          padding: EdgeInsets.only(bottom: 16),
          child: AdminInfoBanner(
            text: 'Staff RLS grants SELECT only on admin_audit_events. The RPCs that change '
                'fee rules, KYC status, refunds and commissions insert their own audit rows; '
                'UI attempts are reported honestly when backend policy refuses them.',
            icon: Icons.history_rounded,
          ),
        ),
        AdminAsyncView<List<AdminAuditEvent>>(
          value: events,
          onRetry: () => ref.invalidate(adminAuditProvider(_query)),
          emptyTitle: 'No audit events',
          emptyMessage: _query.isEmpty
              ? 'No events are visible to this session.'
              : 'No event matched "$_query" in the latest 100 rows.',
          icon: Icons.history_toggle_off_outlined,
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
                              event.action.replaceAll('_', ' '),
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          AdminStatusChip(event.entityType, compact: true),
                        ],
                      ),
                      const SizedBox(height: 10),
                      AdminKeyValue('Event ID', maskId(event.eventId), monospace: true),
                      AdminKeyValue('Actor', maskId(event.actorUserId), monospace: true),
                      AdminKeyValue('Entity', event.entityType),
                      AdminKeyValue('Entity ID', maskId(event.entityId), monospace: true),
                      AdminKeyValue('When', formatDate(event.createdAt, withTime: true)),
                      if (_metadataRows(event).isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            for (final row in _metadataRows(event))
                              Chip(
                                label: Text(
                                  '${row.key}: ${row.value}',
                                  style: const TextStyle(fontSize: 10.5),
                                ),
                                visualDensity: VisualDensity.compact,
                              ),
                          ],
                        ),
                      ],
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
