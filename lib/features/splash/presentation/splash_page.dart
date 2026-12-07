// Required DB tables: none — this screen is purely branded presentation.
// Data note: nothing is fetched, so no values are fabricated here.
//
// Branded launch screen. Wire it from app.dart only when you are ready to
// change routing; it is intentionally self-contained and does not alter auth.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';

class SplashPage extends ConsumerStatefulWidget {
  const SplashPage({
    super.key,
    this.onFinished,
    this.wait = const Duration(milliseconds: 2200),
  });

  /// Called once the animation completes. When omitted the app goes to the
  /// customer dashboard.
  final VoidCallback? onFinished;
  final Duration wait;

  @override
  ConsumerState<SplashPage> createState() => _SplashPageState();
}

class _SplashPageState extends ConsumerState<SplashPage>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _halo;
  late final Animation<double> _mark;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    );
    _halo = CurvedAnimation(
      parent: _controller,
      curve: Curves.easeOutBack,
    );
    _mark = Tween<double>(begin: 0.86, end: 1).animate(
      CurvedAnimation(parent: _controller, curve: AppTheme.easing),
    );
    _controller.forward();
    Future.delayed(widget.wait, _finish);
  }

  void _finish() {
    if (!mounted) return;
    final callback = widget.onFinished;
    if (callback != null) {
      callback();
      return;
    }
    context.go('/customer/dashboard');
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.of(context).size;
    final compact = size.width < 420;
    return Scaffold(
      body: SafeArea(
        child: Container(
          width: double.infinity,
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                AppTheme.lightBackground,
                AppTheme.softLavender,
                Colors.white,
              ],
            ),
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 48),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Spacer(),
                    SizedBox(
                      width: compact ? 190 : 230,
                      height: compact ? 190 : 230,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          AnimatedBuilder(
                            animation: _controller,
                            builder: (context, child) => ScaleTransition(
                              scale: _halo,
                              child: Container(
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  gradient: RadialGradient(
                                    colors: [
                                      AppTheme.primaryLight.withOpacity(0.24),
                                      AppTheme.primary.withOpacity(0.08),
                                      Colors.transparent,
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                          ScaleTransition(
                            scale: _mark,
                            child: const PaxiEntrance(child: PaxiLogo()),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 28),
                    PaxiEntrance(
                      delay: 260,
                      child: Text(
                        'A marketplace by GOKE.',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontSize: compact ? 20 : 24,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    PaxiEntrance(
                      delay: 420,
                      child: const Text(
                        'Discover GOKEYA stores you love. Track every order in one calm place.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontFamily: 'Inter',
                          fontSize: 13,
                          height: 1.5,
                          color: Color(0xFF6B6480),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    PaxiEntrance(
                      delay: 480,
                      child: const Text(
                        'Technology That Moves You Forward.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontFamily: 'Inter',
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.8,
                          color: AppTheme.primary,
                        ),
                      ),
                    ),
                    const Spacer(),
                    PaxiEntrance(
                      delay: 560,
                      child: Column(
                        children: [
                          SizedBox(
                            width: compact ? 150 : 180,
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: LinearProgressIndicator(
                                minHeight: 4,
                                backgroundColor: AppTheme.softLavender,
                                valueColor: AlwaysStoppedAnimation<Color>(
                                  AppTheme.primary,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          const Text(
                            'Preparing your experience',
                            style: TextStyle(
                              fontFamily: 'Inter',
                              fontSize: 11,
                              color: Color(0xFF9A93AC),
                            ),
                          ),
                        ],
                      ),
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
