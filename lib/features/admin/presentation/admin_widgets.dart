import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../domain/admin_models.dart';
import 'admin_providers.dart';

// ---------------------------------------------------------------------------
// Formatting and masking helpers (no invented values)
// ---------------------------------------------------------------------------

String formatKobo(int kobo, {bool compact = false}) {
  final naira = kobo / 100;
  if (compact && naira.abs() >= 1000) {
    return '₦${(naira / 1000).toStringAsFixed(1)}k';
  }
  final parts = naira.toStringAsFixed(2).split('.');
  final whole = parts.first;
  final buffer = StringBuffer();
  for (var index = 0; index < whole.length; index++) {
    if (index > 0 && (whole.length - index) % 3 == 0) buffer.write(',');
    buffer.write(whole[index]);
  }
  return '₦$buffer.${parts.last}';
}

String formatCount(int value) => value.toString().replaceAllMapped(
      RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'),
      (match) => '${match[1]},',
    );

String formatDate(DateTime? date, {bool withTime = false}) {
  if (date == null) return '—';
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  final base = '${date.day} ${months[date.month - 1]} ${date.year}';
  if (!withTime) return base;
  return '$base, ${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}';
}

String maskEmail(String email) {
  if (email.isEmpty) return '—';
  final at = email.indexOf('@');
  if (at <= 0) return '${email[0]}•••';
  final local = email.substring(0, at);
  final head = local.length > 2 ? local.substring(0, 2) : local.substring(0, 1);
  return '$head•••${email.substring(at)}';
}

String maskPhone(String phone) {
  final digits = phone.replaceAll(RegExp(r'\D'), '');
  if (digits.isEmpty) return '—';
  if (digits.length <= 4) return '••••';
  return '••••••${digits.substring(digits.length - 4)}';
}

String maskId(String id) {
  if (id.isEmpty) return '—';
  if (id.length <= 12) return id;
  return '${id.substring(0, 6)}…${id.substring(id.length - 4)}';
}

enum AdminTone { info, success, warning, danger }

AdminTone toneForStatus(String status) {
  final value = status.toLowerCase();
  if (const {
    'active', 'approved', 'successful', 'paid', 'delivered', 'resolved',
    'closed', 'eligible', 'completed', 'verified', 'reenabled',
  }.contains(value)) {
    return AdminTone.success;
  }
  if (const {
    'suspended', 'rejected', 'failed', 'cancelled', 'refunded',
    'payment_failed', 'delivery_failed', 'reversed', 'error', 'mismatch',
    'high', 'critical', 'deleted',
  }.contains(value)) {
    return AdminTone.danger;
  }
  if (const {
    'pending', 'pending_payment', 'under_review', 'submitted',
    'needs_more_information', 'processing', 'open', 'draft', 'medium',
    'moderate', 'unverified', 'created',
  }.contains(value)) {
    return AdminTone.warning;
  }
  return AdminTone.info;
}

Color _toneColor(AdminTone tone) {
  switch (tone) {
    case AdminTone.success:
      return const Color(0xFF059669);
    case AdminTone.warning:
      return const Color(0xFFD97706);
    case AdminTone.danger:
      return const Color(0xFFE11D48);
    case AdminTone.info:
      return AppTheme.primary;
  }
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

class AdminCard extends StatelessWidget {
  const AdminCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
  });

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return Card(child: Padding(padding: padding, child: child));
  }
}

class AdminPageHeader extends StatelessWidget {
  const AdminPageHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.actions = const <Widget>[],
  });

  final String title;
  final String? subtitle;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: Theme.of(context).textTheme.headlineMedium),
        if (subtitle != null) ...[
          const SizedBox(height: 6),
          Text(subtitle!, style: Theme.of(context).textTheme.bodyMedium),
        ],
        if (actions.isNotEmpty) ...[
          const SizedBox(height: 14),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: actions,
          ),
        ],
        const SizedBox(height: 22),
      ],
    );
  }
}

class AdminSectionTitle extends StatelessWidget {
  const AdminSectionTitle(this.title, {super.key, this.trailing});

  final String title;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        children: [
          Expanded(
            child: Text(title, style: Theme.of(context).textTheme.titleLarge),
          ),
          if (trailing != null) trailing!,
        ],
      ),
    );
  }
}

class AdminStatusChip extends StatelessWidget {
  const AdminStatusChip(
    this.label, {
    super.key,
    this.tone,
    this.compact = false,
  });

  final String label;
  final AdminTone? tone;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final effective = tone ?? toneForStatus(label);
    final color = _toneColor(effective);
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 8 : 11,
        vertical: compact ? 4 : 6,
      ),
      decoration: BoxDecoration(
        color: color.withOpacity(0.10),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withOpacity(0.28)),
      ),
      child: Text(
        label.isEmpty ? 'unknown' : label.replaceAll('_', ' '),
        style: TextStyle(
          color: color,
          fontSize: compact ? 10 : 11,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class AdminInfoBanner extends StatelessWidget {
  const AdminInfoBanner({
    super.key,
    required this.text,
    this.tone = AdminTone.info,
    this.icon,
  });

  final String text;
  final AdminTone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final color = _toneColor(tone);
    var fallback = Icons.info_outlined;
    switch (tone) {
      case AdminTone.success:
        fallback = Icons.check_circle_outline;
        break;
      case AdminTone.warning:
        fallback = Icons.report_problem_outlined;
        break;
      case AdminTone.danger:
        fallback = Icons.block_outlined;
        break;
      case AdminTone.info:
        fallback = Icons.info_outline;
        break;
    }
    return AnimatedContainer(
      duration: AppTheme.base,
      curve: AppTheme.easing,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withOpacity(0.07),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withOpacity(0.22)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon ?? fallback, color: color, size: 18),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: TextStyle(color: color, fontSize: 12.5, height: 1.5),
            ),
          ),
        ],
      ),
    );
  }
}

class AdminKeyValue extends StatelessWidget {
  const AdminKeyValue(this.label, this.value, {super.key, this.monospace = false});

  final String label;
  final String value;
  final bool monospace;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 128,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
            ),
          ),
          Expanded(
            child: Text(
              value.isEmpty ? '—' : value,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w600,
                fontFamily: monospace ? 'monospace' : null,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class AdminMetricTile extends StatelessWidget {
  const AdminMetricTile({
    super.key,
    required this.label,
    required this.value,
    this.subtitle,
    this.icon = Icons.analytics_outlined,
    this.tone = AdminTone.info,
  });

  final String label;
  final String value;
  final String? subtitle;
  final IconData icon;
  final AdminTone tone;

  @override
  Widget build(BuildContext context) {
    final color = _toneColor(tone);
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0.94, end: 1),
      duration: AppTheme.base,
      curve: AppTheme.easing,
      builder: (context, scale, child) =>
          Transform.scale(scale: scale, alignment: Alignment.centerLeft, child: child),
      child: AdminCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 17, color: color),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    label,
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: Color(0xFF6B6480),
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              value,
              style: const TextStyle(
                fontFamily: 'Plus Jakarta Sans',
                fontSize: 24,
                fontWeight: FontWeight.w800,
                color: AppTheme.ink,
                letterSpacing: -0.8,
              ),
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 4),
              Text(subtitle!, style: const TextStyle(fontSize: 11, color: Color(0xFF8B849D))),
            ],
          ],
        ),
      ),
    );
  }
}

class AdminListPane extends StatelessWidget {
  const AdminListPane({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth >= 940 && children.length > 1) {
          final width = (constraints.maxWidth - 14) / 2;
          return Wrap(
            spacing: 14,
            runSpacing: 14,
            children: [
              for (final child in children)
                SizedBox(width: width, child: child),
            ],
          );
        }
        return Column(
          children: [
            for (final child in children)
              Padding(padding: const EdgeInsets.only(bottom: 12), child: child),
          ],
        );
      },
    );
  }
}

// ---------------------------------------------------------------------------
// Search and date filter
// ---------------------------------------------------------------------------

class AdminSearchField extends StatefulWidget {
  const AdminSearchField({
    super.key,
    required this.controller,
    required this.hint,
    required this.onSubmitted,
  });

  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onSubmitted;

  @override
  State<AdminSearchField> createState() => _AdminSearchFieldState();
}

class _AdminSearchFieldState extends State<AdminSearchField> {
  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onChanged);
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onChanged);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 340,
      child: TextField(
        controller: widget.controller,
        onSubmitted: widget.onSubmitted,
        decoration: InputDecoration(
          hintText: widget.hint,
          prefixIcon: const Icon(Icons.search_rounded, size: 20),
          suffixIcon: widget.controller.text.isEmpty
              ? null
              : IconButton(
                  icon: const Icon(Icons.close_rounded, size: 18),
                  tooltip: 'Clear search',
                  onPressed: () {
                    widget.controller.clear();
                    widget.onSubmitted('');
                  },
                ),
        ),
      ),
    );
  }
}

class AdminDateRangeBar extends StatelessWidget {
  const AdminDateRangeBar({
    super.key,
    required this.filter,
    required this.onChanged,
  });

  final AdminDateFilter filter;
  final ValueChanged<AdminDateFilter> onChanged;

  static const _labels = <AdminDatePreset, String>{
    AdminDatePreset.today: 'Today',
    AdminDatePreset.days7: '7 days',
    AdminDatePreset.days30: '30 days',
    AdminDatePreset.days90: '90 days',
    AdminDatePreset.custom: 'Custom',
  };

  Future<void> _pickCustom(BuildContext context) async {
    final now = DateTime.now();
    final range = await showDateRangePicker(
      context: context,
      firstDate: now.subtract(const Duration(days: 730)),
      lastDate: now,
      initialDateRange: filter.customStart == null
          ? null
          : DateTimeRange(
              start: filter.customStart!,
              end: filter.customEnd ?? now,
            ),
    );
    if (range != null && context.mounted) {
      onChanged(AdminDateFilter(
        AdminDatePreset.custom,
        customStart: range.start,
        customEnd: range.end,
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (final preset in AdminDatePreset.values)
          ChoiceChip(
            label: Text(_labels[preset] ?? preset.name),
            selected: filter.preset == preset,
            onSelected: (_) async {
              if (preset == AdminDatePreset.custom) {
                await _pickCustom(context);
              } else {
                onChanged(AdminDateFilter(preset));
              }
            },
          ),
        if (filter.preset == AdminDatePreset.custom)
          Padding(
            padding: const EdgeInsets.only(left: 4),
            child: Text(
              '${formatDate(filter.start)} – ${formatDate(filter.end ?? DateTime.now())}',
              style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
            ),
          ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Async states
// ---------------------------------------------------------------------------

class _SkeletonRow extends StatelessWidget {
  const _SkeletonRow();

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 78,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.softLavender),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: AppTheme.softLavender,
              borderRadius: BorderRadius.circular(12),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(height: 11, width: 180, color: AppTheme.softLavender),
                const SizedBox(height: 9),
                Container(height: 9, width: 110, color: AppTheme.softLavender),
              ],
            ),
          ),
          Container(width: 58, height: 20, color: AppTheme.softLavender),
        ],
      ),
    );
  }
}

class AdminSkeletonList extends StatefulWidget {
  const AdminSkeletonList({super.key, this.count = 5});

  final int count;

  @override
  State<AdminSkeletonList> createState() => _AdminSkeletonListState();
}

class _AdminSkeletonListState extends State<AdminSkeletonList>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: AppTheme.slow)
      ..repeat(reverse: true);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween<double>(begin: 0.45, end: 1).animate(_controller),
      child: Column(
        children: [for (var i = 0; i < widget.count; i++) const _SkeletonRow()],
      ),
    );
  }
}

class AdminEmptyState extends StatelessWidget {
  const AdminEmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.inbox_outlined,
    this.action,
  });

  final String title;
  final String message;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      child: Column(
        children: [
          const SizedBox(height: 18),
          Icon(icon, size: 42, color: AppTheme.primaryLight),
          const SizedBox(height: 14),
          Text(title, style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 12.5, color: Color(0xFF6B6480), height: 1.5),
          ),
          if (action != null) ...[const SizedBox(height: 16), action!],
          const SizedBox(height: 18),
        ],
      ),
    );
  }
}

class AdminErrorState extends StatelessWidget {
  const AdminErrorState({
    super.key,
    required this.message,
    required this.onRetry,
  });

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return AdminInfoBanner(
      text: message,
      tone: AdminTone.danger,
      icon: Icons.cloud_off_outlined,
    );
  }
}

class AdminAsyncView<T> extends StatelessWidget {
  const AdminAsyncView({
    super.key,
    required this.value,
    required this.builder,
    required this.onRetry,
    this.emptyTitle = 'Nothing to show',
    this.emptyMessage = 'No records matched this view.',
    this.isEmpty,
    this.icon = Icons.inbox_outlined,
  });

  final AsyncValue<T> value;
  final Widget Function(T data) builder;
  final VoidCallback onRetry;
  final String emptyTitle;
  final String emptyMessage;
  final bool Function(T data)? isEmpty;
  final IconData icon;

  static String _errorText(Object error) {
    var text = error.toString().trim();
    if (text.startsWith('Exception:')) text = text.substring(10).trim();
    if (text.length > 260) text = '${text.substring(0, 260)}…';
    return text.isEmpty ? 'Unknown error.' : text;
  }

  @override
  Widget build(BuildContext context) {
    return value.when(
      loading: () => const AdminSkeletonList(),
      error: (error, _) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AdminErrorState(
            message: 'Could not load this data: ${_errorText(error)}',
            onRetry: onRetry,
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: onRetry,
            icon: const Icon(Icons.refresh_rounded, size: 18),
            label: const Text('Try again'),
          ),
        ],
      ),
      data: (data) {
        if (isEmpty?.call(data) == true) {
          return AdminEmptyState(
            title: emptyTitle,
            message: emptyMessage,
            icon: icon,
          );
        }
        return PaxiEntrance(child: builder(data));
      },
    );
  }
}

/// Shows a note only when the current session lacks the required role.
class AdminPermissionNote extends ConsumerWidget {
  const AdminPermissionNote({
    super.key,
    required this.role,
    required this.message,
  });

  final String role;
  final String message;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final roles = ref.watch(adminRolesProvider);
    return roles.when(
      loading: () => const SizedBox.shrink(),
      error: (_, __) => const SizedBox.shrink(),
      data: (state) => state.can(role)
          ? const SizedBox.shrink()
          : Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: AdminInfoBanner(text: message, tone: AdminTone.warning),
            ),
    );
  }
}

// ---------------------------------------------------------------------------
// Mandatory reason dialog
// ---------------------------------------------------------------------------

Future<String?> showAdminReasonDialog({
  required BuildContext context,
  required String title,
  String actionLabel = 'Confirm',
  String hint = 'Explain why this action is needed (minimum 3 characters)',
  String? note,
  String? initialValue,
}) async {
  final controller = TextEditingController(text: initialValue ?? '');
  final formKey = GlobalKey<FormState>();
  final result = await showDialog<String>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: Text(title),
      content: Form(
        key: formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (note != null) ...[
              AdminInfoBanner(text: note, tone: AdminTone.warning),
              const SizedBox(height: 14),
            ],
            TextFormField(
              controller: controller,
              maxLines: 4,
              autofocus: true,
              decoration: InputDecoration(labelText: 'Reason', hintText: hint),
              validator: (value) => (value ?? '').trim().length < 3
                  ? 'A reason of at least 3 characters is required.'
                  : null,
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(dialogContext).pop(),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: () {
            if (formKey.currentState?.validate() ?? false) {
              Navigator.of(dialogContext).pop(controller.text.trim());
            }
          },
          child: Text(actionLabel),
        ),
      ],
    ),
  );
  controller.dispose();
  return result;
}
