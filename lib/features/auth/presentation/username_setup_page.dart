import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../domain/auth_models.dart';
import 'auth_providers.dart';

class UsernameSetupPage extends ConsumerStatefulWidget {
  const UsernameSetupPage({super.key, this.onProfileReady});

  /// Lets the router gate apply the claimed username immediately so the
  /// guard does not bounce the user back to this screen.
  final ValueChanged<Map<String, dynamic>?>? onProfileReady;

  @override
  ConsumerState<UsernameSetupPage> createState() => _UsernameSetupPageState();
}

class _UsernameSetupPageState extends ConsumerState<UsernameSetupPage> {
  final _formKey = GlobalKey<FormState>();
  final _username = TextEditingController();
  String? _hint;
  bool _checking = false;

  @override
  void initState() {
    super.initState();
    final email = Supabase.instance.client.auth.currentUser?.email ?? '';
    final base = email.split('@').first.replaceAll(RegExp(r'[^a-z0-9_]'), '').toLowerCase();
    _username.text = base.length >= 3
        ? base.substring(0, base.length > 24 ? 24 : base.length)
        : 'paxi_customer';
  }

  @override
  void dispose() { _username.dispose(); super.dispose(); }

  Future<void> _check() async {
    final error = AuthValidators.username(_username.text);
    if (error != null) { setState(() => _hint = error); return; }
    setState(() => _checking = true);
    final result = await ref.read(authControllerProvider.notifier).checkUsername(_username.text);
    if (!mounted) return;
    setState(() {
      _checking = false;
      if (result?['available'] == true) {
        _hint = '✓ Available';
      } else {
        final s = result?['suggestion'] as String?;
        if (s != null && s.isNotEmpty) {
          _username.text = s;
          _hint = 'Taken — we suggested $s. Save to continue.';
        } else {
          _hint = (result?['reason'] as String?) ?? 'Unavailable';
        }
      }
    });
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final error = AuthValidators.username(_username.text);
    if (error != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error)));
      return;
    }
    final result = await Supabase.instance.client.rpc(
      'claim_username',
      params: {'p_username': _username.text.trim().toLowerCase()},
    );
    if (!mounted) return;
    if (result is Map && result['available'] == true) {
      final claimed = _username.text.trim().toLowerCase();
      final profile = await ref.read(authControllerProvider.notifier)
          .ensureProfile(username: claimed);
      if (!mounted) return;
      // Always tell the guard the claimed username, even if the profile
      // payload could not be read, to avoid a redirect loop.
      widget.onProfileReady?.call(<String, dynamic>{
        ...?profile,
        'username': claimed,
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Username saved.')),
      );
      context.go('/customer/dashboard');
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not save that username. Try another.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Choose a username')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: PaxiEntrance(
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        width: 64, height: 64,
                        decoration: BoxDecoration(
                          color: AppTheme.softLavender,
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: const Icon(Icons.alternate_email, color: AppTheme.primary, size: 30),
                      ),
                      const SizedBox(height: 20),
                      Text('Pick your username', style: Theme.of(context).textTheme.headlineMedium),
                      const SizedBox(height: 8),
                      const Text('This is how other shoppers will recognise you on GOKEYA.',
                          style: TextStyle(color: Color(0xFF6B6480))),
                      const SizedBox(height: 24),
                      TextFormField(
                        controller: _username,
                        decoration: InputDecoration(
                          labelText: 'Username',
                          prefixText: '@',
                          helperText: _hint ?? '3–24 letters, numbers or underscores',
                          helperStyle: TextStyle(
                            color: (_hint?.startsWith('✓') ?? false)
                                ? AppTheme.primaryDeep
                                : const Color(0xFF6B6480),
                          ),
                        ),
                        validator: AuthValidators.username,
                      ),
                      const SizedBox(height: 12),
                      OutlinedButton(
                        onPressed: _checking ? null : _check,
                        child: _checking
                            ? const SizedBox(width: 18, height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2))
                            : const Text('Check availability'),
                      ),
                      const SizedBox(height: 20),
                      PaxiButton(label: 'Save username', onPressed: _save),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
