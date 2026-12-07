import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/widgets/auth_widgets.dart';
import '../domain/auth_models.dart';
import 'auth_providers.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key, this.onProfileReady});

  /// Lets the router gate apply the already-fetched profile immediately.
  final ValueChanged<Map<String, dynamic>?>? onProfileReady;

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final ok = await ref.read(authControllerProvider.notifier).login(
          email: _email.text.trim(),
          password: _password.text,
        );
    if (!mounted || !ok) return;
    final profile = await ref.read(authControllerProvider.notifier).ensureProfile();
    if (!mounted) return;
    widget.onProfileReady?.call(profile);
    final username = profile?['username'] as String?;
    context.go(
      (username == null || username.isEmpty)
          ? '/username-setup'
          : '/customer/dashboard',
    );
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
              constraints: const BoxConstraints(maxWidth: 440),
              child: PaxiEntrance(
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Hero(tag: 'paxi-logo', child: PaxiLogo()),
                      const SizedBox(height: 28),
                      Text('Welcome back', style: Theme.of(context).textTheme.headlineMedium),
                      const SizedBox(height: 6),
                      const Text('Sign in to continue your GOKEYA journey.',
                          style: TextStyle(color: Color(0xFF6B6480))),
                      const SizedBox(height: 26),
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
                        textInputAction: TextInputAction.done,
                        validator: (v) => AuthValidators.password(v),
                      ),
                      const SizedBox(height: 6),
                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton(
                          onPressed: () => context.go('/forgot-password'),
                          child: const Text('Forgot password?'),
                        ),
                      ),
                      AuthError(message: auth.errorMessage ?? ''),
                      const SizedBox(height: 6),
                      PaxiButton(label: 'Sign in', isLoading: auth.isLoading, onPressed: _submit),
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
                          const Text("Don't have an account? ", style: TextStyle(fontSize: 13)),
                          TextButton(onPressed: () => context.go('/register'), child: const Text('Create account')),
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
