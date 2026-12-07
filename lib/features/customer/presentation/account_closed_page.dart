import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';

/// Calm confirmation shown after a customer account has been closed.
class AccountClosedPage extends StatelessWidget {
  const AccountClosedPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: PaxiEntrance(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const PaxiLogo(),
                    const SizedBox(height: 28),
                    Container(
                      width: 88,
                      height: 88,
                      decoration: const BoxDecoration(
                        color: AppTheme.softLavender,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.check_rounded,
                        size: 44,
                        color: AppTheme.primary,
                      ),
                    ),
                    const SizedBox(height: 22),
                    Text(
                      'Your account is closed',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                    const SizedBox(height: 10),
                    const Text(
                      'Your saved items and personal details have been removed, '
                      'and the account can no longer be signed into. Order '
                      'history is kept for accounting and legal retention. '
                      'Support may be able to help with eligible requests during '
                      'the retention window, but you cannot undo the closure '
                      'yourself.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 13,
                        height: 1.5,
                        color: Color(0xFF6B6480),
                      ),
                    ),
                    const SizedBox(height: 24),
                    PaxiButton(
                      label: 'Back to GOKEYA',
                      onPressed: () => context.go('/'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
