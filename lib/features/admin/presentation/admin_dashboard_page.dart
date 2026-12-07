import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_audit_page.dart';
import 'admin_customers_page.dart';
import 'admin_merchants_page.dart';
import 'admin_overview_page.dart';
import 'admin_providers.dart';
import 'admin_promotions_page.dart';
import 'admin_risk_page.dart';
import 'admin_support_page.dart';
import 'admin_transactions_page.dart';
import 'admin_widgets.dart';

/// Shell for the GOKEYA staff control centre. Each section is an independent
/// screen; navigation is local state so the existing GoRouter `/admin` route
/// remains untouched. Access is advisory here: the RPCs and RLS policies
/// remain the real permission boundary.
class AdminDashboardPage extends ConsumerStatefulWidget {
  const AdminDashboardPage({super.key});

  @override
  ConsumerState<AdminDashboardPage> createState() => _AdminDashboardPageState();
}

class _AdminDashboardPageState extends ConsumerState<AdminDashboardPage> {
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  int _section = 0;

  static const _items = <(String, IconData)>[
    ('Overview', Icons.dashboard_outlined),
    ('Customers', Icons.people_outline),
    ('Merchants & KYC', Icons.storefront_outlined),
    ('Payments & refunds', Icons.payments_outlined),
    ('Support cases', Icons.support_agent_outlined),
    ('Promotions & referrals', Icons.local_offer_outlined),
    ('Risk & security', Icons.shield_outlined),
    ('Audit log', Icons.history_outlined),
    ('Roles & access', Icons.admin_panel_settings_outlined),
  ];

  List<Widget> get _pages => const <Widget>[
        AdminOverviewPage(),
        AdminCustomersPage(),
        AdminMerchantsPage(),
        AdminTransactionsPage(),
        AdminSupportPage(),
        AdminPromotionsPage(),
        AdminRiskPage(),
        AdminAuditPage(),
        _RolesAccessPage(),
      ];

  void _select(int index) {
    setState(() => _section = index);
    // Only the narrow layout opens a drawer; never pop the admin page itself.
    if (MediaQuery.of(context).size.width < 1080) {
      Navigator.of(context).maybePop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final roles = ref.watch(adminRolesProvider);

    // A non-staff account never sees a partially rendered workspace. The
    // shell, its navigation and every section are replaced by one explicit
    // full-page denial instead of a warning banner above working widgets.
    return roles.when(
      loading: () => const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      ),
      error: (_, __) => _accessDenied(
        detail:
            'We could not verify your staff roles, so access is refused until '
            'the backend role check succeeds.',
      ),
      data: (state) {
        if (!state.staff) return _accessDenied();
        return _workspace(state);
      },
    );
  }

  Widget _accessDenied({String? detail}) {
    return Scaffold(
      appBar: AppBar(title: const Text('Access denied')),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(32),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: AppTheme.softLavender.withOpacity(0.45),
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: const Icon(
                    Icons.lock_outline,
                    size: 56,
                    color: AppTheme.primary,
                  ),
                ),
                const SizedBox(height: 24),
                Text(
                  'Staff access required',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 12),
                const Text(
                  'This account has no active GOKEYA staff role, so the control '
                  'centre is not available. Staff roles, MFA (AAL2) and every '
                  'privileged operation are enforced by backend RPCs and row '
                  'level security — signing in here cannot grant access.',
                  textAlign: TextAlign.center,
                ),
                if (detail != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    detail,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF6B6480),
                    ),
                  ),
                ],
                const SizedBox(height: 28),
                FilledButton.icon(
                  onPressed: () => context.go('/customer/dashboard'),
                  icon: const Icon(Icons.home_outlined),
                  label: const Text('Back to home'),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: () => ref.invalidate(adminRolesProvider),
                  icon: const Icon(Icons.refresh),
                  label: const Text('Check access again'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _workspace(AdminRoleState roleState) {
    final wide = MediaQuery.of(context).size.width >= 1080;
    final sectionContent = AnimatedSwitcher(
      duration: AppTheme.base,
      switchInCurve: AppTheme.easing,
      switchOutCurve: AppTheme.easing,
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 0.025),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        ),
      ),
      child: KeyedSubtree(
        key: ValueKey(_section),
        child: _pages[_section],
      ),
    );

    if (wide) {
      return Scaffold(
        appBar: AppBar(
          title: const Text('GOKEYA staff control centre'),
          actions: [_roleChip(roleState)],
        ),
        body: Row(
          children: [
            NavigationRail(
              extended: MediaQuery.of(context).size.width >= 1320,
              labelType: MediaQuery.of(context).size.width >= 1320
                  ? NavigationRailLabelType.none
                  : NavigationRailLabelType.all,
              selectedIndex: _section,
              onDestinationSelected: _select,
              backgroundColor: Colors.white,
              indicatorColor: AppTheme.softLavender,
              selectedIconTheme: const IconThemeData(color: AppTheme.primary),
              selectedLabelTextStyle: const TextStyle(
                color: AppTheme.primary,
                fontWeight: FontWeight.w700,
                fontSize: 11,
              ),
              unselectedLabelTextStyle: const TextStyle(fontSize: 11),
              leading: const Padding(
                padding: EdgeInsets.only(top: 12, bottom: 20),
                child: Icon(Icons.admin_panel_settings_outlined,
                    color: AppTheme.primary, size: 26),
              ),
              destinations: [
                for (final item in _items)
                  NavigationDestination(
                    icon: Icon(item.$2),
                    label: item.$1,
                  ),
              ],
            ),
            const VerticalDivider(width: 1),
            Expanded(child: sectionContent),
          ],
        ),
      );
    }

    return Scaffold(
      key: _scaffoldKey,
      appBar: AppBar(
        title: const Text('GOKEYA staff control centre'),
        leading: IconButton(
          tooltip: 'Open navigation',
          icon: const Icon(Icons.menu_rounded),
          onPressed: () => _scaffoldKey.currentState?.openDrawer(),
        ),
        actions: [_roleChip(roleState)],
      ),
      drawer: Drawer(
        child: Column(
          children: [
            UserAccountsDrawerHeader(
              accountName: Text(
                roleState.primaryLabel,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              accountEmail:
                  const Text('Backend-enforced permissions · MFA required'),
              currentAccountPicture: const CircleAvatar(
                backgroundColor: AppTheme.softLavender,
                child: Icon(Icons.admin_panel_settings_outlined,
                    color: AppTheme.primary),
              ),
            ),
            Expanded(
              child: ListView(
                children: [
                  for (var index = 0; index < _items.length; index++)
                    ListTile(
                      leading: Icon(_items[index].$2),
                      title: Text(_items[index].$1),
                      selected: _section == index,
                      selectedTileColor: AppTheme.softLavender,
                      textColor: _section == index ? AppTheme.primary : null,
                      iconColor: _section == index ? AppTheme.primary : null,
                      onTap: () => _select(index),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
      body: sectionContent,
    );
  }

  Widget _roleChip(AdminRoleState state) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: state.staff
          ? Chip(
              avatar: const Icon(Icons.verified_user_outlined,
                  size: 15, color: AppTheme.primary),
              label: Text(state.primaryLabel),
              backgroundColor: AppTheme.softLavender,
            )
          : const Chip(
              avatar: Icon(Icons.lock_outline,
                  size: 15, color: Color(0xFFE11D48)),
              label: Text('MFA / staff access required'),
            ),
    );
  }
}

/// Read-only role snapshot backed by the existing `is_staff` RPC.
/// No assignment controls are offered: role changes are backend-only.
class _RolesAccessPage extends ConsumerWidget {
  const _RolesAccessPage();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final roles = ref.watch(adminRolesProvider);
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const AdminPageHeader(
          title: 'Roles & access',
          subtitle: 'Roles detected for the current session (read-only).',
        ),
        const Padding(
          padding: EdgeInsets.only(bottom: 16),
          child: AdminInfoBanner(
            text: 'This screen reports what the backend `is_staff` RPC returned '
                'for this session. Role assignment, MFA (AAL2) and permissions '
                'are managed on the server; no controls here can change them.',
            tone: AdminTone.info,
          ),
        ),
        AdminCard(
          child: roles.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (_, __) =>
                const Text('We could not verify your staff roles just now.'),
            data: (state) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AdminKeyValue('Active staff role', state.staff ? 'Yes' : 'No'),
                AdminKeyValue('Administrator', state.admin ? 'Yes' : 'No'),
                AdminKeyValue(
                  'KYC reviewer',
                  state.kycReviewer ? 'Yes' : 'No',
                ),
                AdminKeyValue('Support staff', state.support ? 'Yes' : 'No'),
                AdminKeyValue('Display label', state.primaryLabel),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
