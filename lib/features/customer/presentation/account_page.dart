import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/haptics_service.dart';
import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_shell.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../storefront/presentation/cart_action.dart';
import '../../storefront/presentation/storefront_providers.dart';
import 'customer_dashboard_page.dart';
import 'wishlist_page.dart';

final customerProfileProvider = FutureProvider<Map<String, dynamic>?>((ref) async {
  final user = Supabase.instance.client.auth.currentUser;
  if (user == null) return null;
  final row = await withRetry(
    () => Supabase.instance.client
        .from('user_profiles')
        .select()
        .eq('user_id', user.id)
        .maybeSingle(),
  );
  return row;
});

class AccountPage extends ConsumerStatefulWidget {
  const AccountPage({super.key});

  @override
  ConsumerState<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends ConsumerState<AccountPage> {
  bool _closingAccount = false;
  String? _accountError;

  @override
  Widget build(BuildContext context) {
    final profileAsync = ref.watch(customerProfileProvider);
    final hapticsEnabled = ref.watch(hapticsSettingsProvider);
    final user = Supabase.instance.client.auth.currentUser;

    return AppShell(
      currentIndex: AppShell.indexForLocation('/account'),
      title: 'My account',
      actions: [
        const CartActionButton(),
        IconButton(
          tooltip: 'Sign out',
          icon: const Icon(Icons.logout_rounded),
          onPressed: () async {
            await ref.read(authControllerProvider.notifier).signOut();
            if (context.mounted) context.go('/login');
          },
        ),
      ],
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: PaxiEntrance(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const _SectionLabel(label: 'Your profile'),
              const SizedBox(height: 10),
              profileAsync.when(
                loading: () => const SizedBox(
                  height: 140,
                  child: Card(
                    child: Center(child: CircularProgressIndicator()),
                  ),
                ),
                error: (error, __) => Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      children: [
                        const Icon(
                          Icons.cloud_off_outlined,
                          color: AppTheme.primary,
                          size: 32,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          friendlyNetworkError(error),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton.icon(
                          onPressed: () =>
                              ref.invalidate(customerProfileProvider),
                          icon: const Icon(Icons.refresh_rounded, size: 18),
                          label: const Text('Try again'),
                        ),
                      ],
                    ),
                  ),
                ),
                data: (profile) => _ProfileSummaryCard(
                  profile: profile,
                  email: user?.email ?? '',
                ),
              ),
              const SizedBox(height: 10),
              Card(
                child: ListTile(
                  leading: const Icon(
                    Icons.person_outline,
                    color: AppTheme.primary,
                  ),
                  title: const Text('Edit profile'),
                  subtitle: const Text(
                    'Update your name, display name and phone',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: _showProfileEditor,
                ),
              ),
              const SizedBox(height: 24),
              const _SectionLabel(label: 'Shopping'),
              const SizedBox(height: 10),
              Card(
                child: ListTile(
                  leading: const Icon(
                    Icons.local_shipping_outlined,
                    color: AppTheme.primary,
                  ),
                  title: const Text('Track an order'),
                  subtitle: const Text(
                    'Use your reference and checkout phone',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.go('/order-lookup'),
                ),
              ),
              const SizedBox(height: 24),
              const _SectionLabel(label: 'Help'),
              const SizedBox(height: 10),
              Card(
                child: ListTile(
                  leading: const Icon(
                    Icons.support_agent_outlined,
                    color: AppTheme.primary,
                  ),
                  title: const Text('Help & support'),
                  subtitle: const Text('paxisupport@gmail.com'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.go('/support'),
                ),
              ),
              const SizedBox(height: 24),
              const _SectionLabel(label: 'Preferences'),
              const SizedBox(height: 10),
              Card(
                child: SwitchListTile(
                  value: hapticsEnabled,
                  onChanged: (value) {
                    ref
                        .read(hapticsSettingsProvider.notifier)
                        .setEnabled(value);
                    if (value) Haptics.selection(ref);
                  },
                  secondary: const Icon(
                    Icons.vibration,
                    color: AppTheme.primary,
                  ),
                  title: const Text('Haptic feedback'),
                  subtitle: const Text(
                    'A light tap when you change a selection or add an item',
                  ),
                ),
              ),
              const SizedBox(height: 24),
              const _SectionLabel(label: 'Security'),
              const SizedBox(height: 10),
              Card(
                child: ListTile(
                  leading: const Icon(
                    Icons.lock_outline,
                    color: AppTheme.primary,
                  ),
                  title: const Text('Password & security'),
                  subtitle: const Text('Change your password while signed in'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: _showPasswordSheet,
                ),
              ),
              const SizedBox(height: 28),
              _closeAccountArea(context),
              const SizedBox(height: 32),
            ],
          ),
        ),
      ),
    );
  }

  Widget _closeAccountArea(BuildContext context) {
    final errorColor = Theme.of(context).colorScheme.error;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const _SectionLabel(label: 'Close account'),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: errorColor.withOpacity(0.35),
              width: 1.2,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.warning_amber_rounded, color: errorColor, size: 26),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Danger zone',
                          style: TextStyle(
                            fontFamily: 'Plus Jakarta Sans',
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        SizedBox(height: 4),
                        Text(
                          'Close your account and permanently remove your personal details and saved items.',
                          style: TextStyle(
                            fontFamily: 'Inter',
                            fontSize: 12,
                            height: 1.45,
                            color: Color(0xFF6B6480),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (_accountError != null) ...[
                const SizedBox(height: 14),
                AuthError(message: _accountError!),
              ],
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: errorColor,
                    side: BorderSide(color: errorColor.withOpacity(0.55)),
                  ),
                  onPressed: _closingAccount ? null : _confirmAccountClosure,
                  icon: _closingAccount
                      ? const SizedBox.square(
                          dimension: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.delete_outline_rounded, size: 19),
                  label: Text(
                    _closingAccount ? 'Closing account…' : 'Close account',
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Future<void> _showProfileEditor() async {
    final user = Supabase.instance.client.auth.currentUser;
    if (user == null) return;
    final profile = ref.read(customerProfileProvider).value;
    final updated = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _ProfileEditorSheet(
        profile: profile,
        userId: user.id,
      ),
    );
    if (updated == true && mounted) {
      ref.invalidate(customerProfileProvider);
      ref.invalidate(customerDashboardProfileProvider);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile updated.')),
      );
    }
  }

  Future<void> _showPasswordSheet() async {
    final updated = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => const _ChangePasswordSheet(),
    );
    if (updated == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Password updated.')),
      );
    }
  }

  Future<void> _confirmAccountClosure() async {
    final confirmation = TextEditingController();
    var typedConfirmation = '';

    final mayContinue = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Close your account?'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Closing your account deletes your personal data and saved '
                  'items. Order history is kept for accounting and legal '
                  'retention. The account can no longer be signed into.',
                ),
                const SizedBox(height: 12),
                const Text(
                  'You cannot undo this yourself. Support can help with '
                  'eligible requests during the retention window.',
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: confirmation,
                  autofocus: true,
                  textCapitalization: TextCapitalization.characters,
                  decoration: const InputDecoration(
                    labelText: 'Type DELETE to confirm',
                    hintText: 'DELETE',
                  ),
                  onChanged: (value) {
                    setDialogState(() {
                      typedConfirmation = value.trim();
                    });
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: typedConfirmation == 'DELETE'
                  ? () => Navigator.of(dialogContext).pop(true)
                  : null,
              child: const Text('Continue'),
            ),
          ],
        ),
      ),
    );
    confirmation.dispose();
    if (mayContinue != true || !mounted) return;

    final confirmed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) {
        final errorColor = Theme.of(dialogContext).colorScheme.error;
        return AlertDialog(
          title: const Text('Are you sure?'),
          content: const Text(
            'This permanently closes your GOKEYA account. You will not be able '
            'to sign back in after the closure completes.',
          ),
          actions: [
            TextButton(
              autofocus: true,
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Keep my account'),
            ),
            FilledButton(
              autofocus: false,
              style: FilledButton.styleFrom(
                backgroundColor: errorColor,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Yes, close my account'),
            ),
          ],
        );
      },
    );
    if (confirmed == true && mounted) await _closeAccount();
  }

  Future<void> _closeAccount() async {
    if (_closingAccount) return;
    setState(() {
      _closingAccount = true;
      _accountError = null;
    });

    try {
      final response = await Supabase.instance.client.rpc(
        'close_customer_account',
        params: {'p_confirmation': 'DELETE'},
      );
      if (response is! Map || response['success'] != true) {
        throw Exception(
          'The server did not confirm that the account was closed.',
        );
      }

      // The backend has already disabled the auth identity and removed its
      // sessions. Sign out locally as well, but do not turn a local sign-out
      // problem into a false account-closure failure.
      try {
        await ref.read(authControllerProvider.notifier).signOut();
      } catch (_) {
        // The account-closure RPC remains authoritative.
      }
      try {
        await _clearLocalAccountData();
      } catch (_) {
        // The backend has already confirmed closure; local cleanup must not
        // turn a successful closure into an uncertain failure.
      }
      if (!mounted) return;
      setState(() => _closingAccount = false);
      context.go('/account/closed');
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _closingAccount = false;
        _accountError = friendlyAccountClosureError(error);
      });
    }
  }

  Future<void> _clearLocalAccountData() async {
    // This build keeps the cart and wishlist in memory/on the server rather
    // than in SharedPreferences. Clear the in-memory cart and every cached
    // customer profile/order/activity provider, then evict decoded images that
    // may contain personal content.
    ref.read(cartProvider.notifier).clear();
    ref.invalidate(wishlistProductsProvider);
    ref.invalidate(customerProfileProvider);
    ref.invalidate(customerDashboardProfileProvider);
    ref.invalidate(customerRecentOrdersProvider);
    ref.invalidate(customerActivityProvider);
    ref.invalidate(customerCouponsProvider);
    PaintingBinding.instance.imageCache.clear();
    PaintingBinding.instance.imageCache.clearLiveImages();
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) => Text(
        label,
        style: const TextStyle(
          fontFamily: 'Plus Jakarta Sans',
          fontSize: 13,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.2,
          color: AppTheme.primary,
        ),
      );
}

class _ProfileSummaryCard extends StatelessWidget {
  const _ProfileSummaryCard({required this.profile, required this.email});

  final Map<String, dynamic>? profile;
  final String email;

  @override
  Widget build(BuildContext context) {
    final rawName = profile?['display_name'] ?? profile?['full_name'];
    final name = rawName?.toString().trim().isNotEmpty == true
        ? rawName.toString().trim()
        : email.split('@').first.isNotEmpty
            ? email.split('@').first
            : 'GOKEYA customer';
    final username = profile?['username']?.toString().trim() ?? '';
    final initial = name.isEmpty ? 'P' : name[0].toUpperCase();

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Row(
          children: [
            CircleAvatar(
              radius: 34,
              backgroundColor: AppTheme.softLavender,
              child: Text(
                initial,
                style: const TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 25,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.primary,
                ),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    username.isEmpty ? 'Username not set' : '@$username',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF6B6480),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    email,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF6B6480),
                    ),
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

class _ProfileEditorSheet extends StatefulWidget {
  const _ProfileEditorSheet({required this.profile, required this.userId});

  final Map<String, dynamic>? profile;
  final String userId;

  @override
  State<_ProfileEditorSheet> createState() => _ProfileEditorSheetState();
}

class _ProfileEditorSheetState extends State<_ProfileEditorSheet> {
  late final TextEditingController _name;
  late final TextEditingController _display;
  late final TextEditingController _phone;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _name = TextEditingController(
      text: widget.profile?['full_name']?.toString() ?? '',
    );
    _display = TextEditingController(
      text: widget.profile?['display_name']?.toString() ?? '',
    );
    _phone = TextEditingController(
      text: widget.profile?['phone_number']?.toString() ?? '',
    );
  }

  @override
  void dispose() {
    _name.dispose();
    _display.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final updated = await Supabase.instance.client
          .from('user_profiles')
          .update({
            'full_name': _name.text.trim(),
            'display_name': _display.text.trim(),
            'phone_number': _phone.text.trim(),
          })
          .eq('user_id', widget.userId);
      if (updated.isEmpty) {
        throw Exception('We could not update your profile. Please try again.');
      }
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = friendlyNetworkError(
          error,
          fallback: 'We could not update your profile. Please try again.',
        );
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final username = widget.profile?['username']?.toString().trim() ?? '';
    return Padding(
      padding: EdgeInsets.only(
        left: 24,
        right: 24,
        top: 24,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Edit profile', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppTheme.softLavender,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.alternate_email,
                    color: AppTheme.primary,
                    size: 20,
                  ),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      'Username',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    username.isEmpty ? 'Not set' : '@$username',
                    style: const TextStyle(
                      color: Color(0xFF6B6480),
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Your username is managed by GOKEYA and cannot be edited here.',
              style: TextStyle(fontSize: 11, color: Color(0xFF6B6480)),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Full name'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _display,
              decoration: const InputDecoration(labelText: 'Display name'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Phone number'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 14),
              AuthError(message: _error!),
            ],
            const SizedBox(height: 20),
            PaxiButton(
              label: 'Save changes',
              isLoading: _saving,
              onPressed: _saving ? null : _save,
            ),
          ],
        ),
      ),
    );
  }
}

class _ChangePasswordSheet extends StatefulWidget {
  const _ChangePasswordSheet();

  @override
  State<_ChangePasswordSheet> createState() => _ChangePasswordSheetState();
}

class _ChangePasswordSheetState extends State<_ChangePasswordSheet> {
  final _formKey = GlobalKey<FormState>();
  final _password = TextEditingController();
  final _confirmPassword = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    _confirmPassword.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await Supabase.instance.client.auth.updateUser(
        UserAttributes(password: _password.text),
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = friendlyNetworkError(
          error,
          fallback: 'We could not update your password. Please try again.',
        );
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 24,
        right: 24,
        top: 24,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Change password',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 6),
              const Text(
                'Use at least 8 characters. You will stay signed in on this device.',
                style: TextStyle(fontSize: 12, color: Color(0xFF6B6480)),
              ),
              const SizedBox(height: 16),
              PasswordField(
                controller: _password,
                label: 'New password',
                textInputAction: TextInputAction.next,
                validator: (value) {
                  final password = value ?? '';
                  if (password.isEmpty) return 'Enter a new password.';
                  if (password.length < 8) {
                    return 'Use at least 8 characters.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              PasswordField(
                controller: _confirmPassword,
                label: 'Confirm new password',
                textInputAction: TextInputAction.done,
                validator: (value) {
                  if ((value ?? '').isEmpty) {
                    return 'Enter the new password again.';
                  }
                  if (value != _password.text) {
                    return 'The passwords do not match.';
                  }
                  return null;
                },
              ),
              if (_error != null) ...[
                const SizedBox(height: 14),
                AuthError(message: _error!),
              ],
              const SizedBox(height: 20),
              PaxiButton(
                label: 'Update password',
                isLoading: _saving,
                onPressed: _saving ? null : _save,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
