import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../domain/auth_models.dart';
import 'auth_providers.dart';

class RegisterPage extends ConsumerStatefulWidget {
  const RegisterPage({super.key, this.onProfileReady});

  /// Lets the router gate apply the already-fetched profile immediately.
  final ValueChanged<Map<String, dynamic>?>? onProfileReady;

  @override
  ConsumerState<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends ConsumerState<RegisterPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _username = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _terms = false;
  String? _usernameHint;

  @override
  void dispose() {
    _name.dispose();
    _username.dispose();
    _phone.dispose();
    _email.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _checkUsername(String value) async {
    final error = AuthValidators.username(value);
    if (error != null) {
      if (mounted) setState(() => _usernameHint = error);
      return;
    }
    final result = await ref.read(authControllerProvider.notifier).checkUsername(value);
    if (!mounted) return;
    setState(() {
      if (result?['available'] == true) {
        _usernameHint = '✓ Available';
      } else {
        final suggestion = result?['suggestion'] as String?;
        _usernameHint = suggestion != null && suggestion.isNotEmpty
            ? 'Taken — try $suggestion'
            : (result?['reason'] as String?) ?? 'Unavailable';
      }
    });
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (!_terms) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please acknowledge the platform terms.')),
      );
      return;
    }
    final usernameError = AuthValidators.username(_username.text);
    if (usernameError != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(usernameError)));
      return;
    }
    final details = RegistrationDetails(
      fullName: _name.text.trim(),
      phoneNumber: _phone.text.trim(),
      email: _email.text.trim(),
      username: _username.text.trim(),
      password: _password.text,
    );
    final ok = await ref.read(authControllerProvider.notifier).register(details);
    if (!mounted) return;
    if (ok) {
      showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => AlertDialog(
          title: const Text('Check your inbox'),
          content: Text(
            'We sent a verification link to ${details.email}. Confirm your address, then sign in.',
          ),
          actions: [
            TextButton(
              onPressed: () { Navigator.pop(context); context.go('/login'); },
              child: const Text('Go to sign in'),
            ),
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: PaxiEntrance(
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Hero(tag: 'paxi-logo', child: PaxiLogo()),
                      const SizedBox(height: 28),
                      Text(
                        'Create your account',
                        style: Theme.of(context).textTheme.headlineMedium,
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Discover independent stores and shop with confidence.',
                        style: TextStyle(color: Color(0xFF6B6480)),
                      ),
                      const SizedBox(height: 26),
                      TextFormField(
                        controller: _name,
                        decoration: const InputDecoration(
                          labelText: 'Full name',
                          prefixIcon: Icon(Icons.person_outline, size: 20),
                        ),
                        validator: (v) => AuthValidators.requiredField(v, 'your full name'),
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: _username,
                        decoration: InputDecoration(
                          labelText: 'Username',
                          prefixIcon: const Icon(Icons.alternate_email, size: 20),
                          helperText: _usernameHint ?? '3–24 letters, numbers or underscores',
                          helperStyle: TextStyle(
                            color: (_usernameHint?.startsWith('✓') ?? false)
                                ? AppTheme.primaryDeep
                                : const Color(0xFF6B6480),
                          ),
                        ),
                        validator: AuthValidators.username,
                        onChanged: _checkUsername,
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: _phone,
                        keyboardType: TextInputType.phone,
                        decoration: const InputDecoration(
                          labelText: 'Phone number (optional)',
                          prefixIcon: Icon(Icons.phone_outlined, size: 20),
                        ),
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                          labelText: 'Email address',
                          prefixIcon: Icon(Icons.mail_outline, size: 20),
                        ),
                        validator: AuthValidators.email,
                      ),
                      const SizedBox(height: 14),
                      PasswordField(
                        controller: _password,
                        label: 'Password',
                        validator: (v) => AuthValidators.password(v),
                      ),
                      const SizedBox(height: 14),
                      PasswordField(
                        controller: _confirm,
                        label: 'Confirm password',
                        textInputAction: TextInputAction.done,
                        validator: (v) => AuthValidators.password(_password.text, confirm: v),
                      ),
                      const SizedBox(height: 10),
                      CheckboxListTile(
                        value: _terms,
                        onChanged: (v) => setState(() => _terms = v ?? false),
                        title: const Text(
                          'I acknowledge the platform terms and privacy notice',
                          style: TextStyle(fontSize: 12),
                        ),
                        controlAffinity: ListTileControlAffinity.leading,
                        contentPadding: EdgeInsets.zero,
                      ),
                      const SizedBox(height: 8),
                      AuthError(message: auth.errorMessage ?? ''),
                      const SizedBox(height: 10),
                      PaxiButton(
                        label: 'Create account',
                        isLoading: auth.isLoading,
                        onPressed: _submit,
                      ),
                      const SizedBox(height: 14),
                      GoogleButton(
                        isLoading: auth.isLoading,
                        onPressed: () async {
                          final ok = await ref.read(authControllerProvider.notifier).googleSignIn();
                          if (!mounted || !ok) return;
                          final profile = await ref.read(authControllerProvider.notifier).ensureProfile();
                          if (!mounted) return;
                          widget.onProfileReady?.call(profile);
                          final username = profile?['username'] as String?;
                          context.go((username == null || username.isEmpty)
                              ? '/username-setup'
                              : '/customer/dashboard');
                        },
                      ),
                      const SizedBox(height: 20),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Text('Already have an account? ',
                              style: TextStyle(fontSize: 13)),
                          TextButton(
                            onPressed: () => context.go('/login'),
                            child: const Text('Sign in'),
                          ),
                        ],
                      ),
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
