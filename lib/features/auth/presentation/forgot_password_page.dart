import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/widgets/auth_widgets.dart';
import '../domain/auth_models.dart';
import 'auth_providers.dart';

class ForgotPasswordPage extends ConsumerStatefulWidget {
  const ForgotPasswordPage({super.key});

  @override
  ConsumerState<ForgotPasswordPage> createState() => _ForgotPasswordPageState();
}

class _ForgotPasswordPageState extends ConsumerState<ForgotPasswordPage> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();

  @override
  void dispose() { _email.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Reset password')),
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
                      const Icon(Icons.lock_reset_rounded, size: 64, color: Color(0xFF8B5CF6)),
                      const SizedBox(height: 20),
                      Text('Forgot your password?', style: Theme.of(context).textTheme.headlineMedium),
                      const SizedBox(height: 8),
                      const Text('Enter your email and we will send a secure reset link.',
                          style: TextStyle(color: Color(0xFF6B6480))),
                      const SizedBox(height: 24),
                      TextFormField(
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                          labelText: 'Email address',
                          prefixIcon: Icon(Icons.mail_outline, size: 20),
                        ),
                        validator: AuthValidators.email,
                      ),
                      const SizedBox(height: 16),
                      AuthError(message: auth.errorMessage ?? ''),
                      if (auth.successMessage != null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Text(auth.successMessage!,
                              style: const TextStyle(color: Color(0xFF059669))),
                        ),
                      PaxiButton(
                        label: 'Send reset link',
                        isLoading: auth.isLoading,
                        onPressed: () async {
                          if (!_formKey.currentState!.validate()) return;
                          await ref.read(authControllerProvider.notifier).resetPassword(
                                email: _email.text.trim(),
                                redirectUrl: 'com.paxi.commerce://login-callback',
                              );
                        },
                      ),
                      const SizedBox(height: 16),
                      TextButton(onPressed: () => context.go('/login'), child: const Text('Back to sign in')),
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
