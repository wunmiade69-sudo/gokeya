import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Branded GOKEYA mark used on auth, splash and dashboard surfaces.
///
/// Uses the official assets declared in pubspec.yaml. The full wordmark is a
/// wide (520x128) image, so it is sized by height and kept at `BoxFit.contain`
/// to avoid cropping. Compact contexts use the square launcher mark.
class PaxiLogo extends StatelessWidget {
  const PaxiLogo({
    super.key,
    this.compact = false,
    this.height = 44,
  });

  final bool compact;

  /// Rendered height of the wordmark. Ignored in [compact] mode.
  final double height;

  @override
  Widget build(BuildContext context) {
    if (compact) {
      return Image.asset(
        'lib/assets/brand/gokeya-launcher.png',
        width: 40,
        height: 40,
        fit: BoxFit.contain,
        semanticLabel: 'GOKEYA',
      );
    }
    return Image.asset(
      'lib/assets/brand/gokeya-wordmark.png',
      height: height,
      fit: BoxFit.contain,
      semanticLabel: 'GOKEYA marketplace by GOKE',
    );
  }
}

/// Animated entrance wrapper. Fades and rises into place once on mount.
class PaxiEntrance extends StatefulWidget {
  const PaxiEntrance({super.key, required this.child, this.delay = 0});

  final Widget child;
  final int delay;

  @override
  State<PaxiEntrance> createState() => _PaxiEntranceState();
}

class _PaxiEntranceState extends State<PaxiEntrance>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: AppTheme.slow,
    );
    _fade = CurvedAnimation(parent: _controller, curve: AppTheme.easing);
    _slide = Tween<Offset>(begin: const Offset(0, 0.08), end: Offset.zero)
        .animate(_fade);
    Future.delayed(Duration(milliseconds: widget.delay), () {
      if (mounted) _controller.forward();
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _fade,
      child: SlideTransition(position: _slide, child: widget.child),
    );
  }
}

/// Password field with a visibility toggle and validation.
class PasswordField extends StatefulWidget {
  const PasswordField({
    super.key,
    required this.controller,
    required this.label,
    this.validator,
    this.textInputAction,
  });

  final TextEditingController controller;
  final String label;
  final String? Function(String?)? validator;
  final TextInputAction? textInputAction;

  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _obscure = true;

  @override
  Widget build(BuildContext context) {
    return TextFormField(
      controller: widget.controller,
      obscureText: _obscure,
      autofillHints: const [AutofillHints.password],
      textInputAction: widget.textInputAction,
      decoration: InputDecoration(
        labelText: widget.label,
        prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
        suffixIcon: IconButton(
          icon: Icon(
            _obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined,
            size: 20,
          ),
          onPressed: () => setState(() => _obscure = !_obscure),
          tooltip: _obscure ? 'Show password' : 'Hide password',
        ),
      ),
      validator: widget.validator,
    );
  }
}

/// Primary action button with loading indicator.
class PaxiButton extends StatelessWidget {
  const PaxiButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.isLoading = false,
    this.outlined = false,
    this.icon,
  });

  final String label;
  final VoidCallback? onPressed;
  final bool isLoading;
  final bool outlined;
  final Widget? icon;

  @override
  Widget build(BuildContext context) {
    final child = isLoading
        ? const SizedBox(
            width: 22,
            height: 22,
            child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
          )
        : Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (icon != null) ...[icon!, const SizedBox(width: 10)],
              Text(label),
            ],
          );

    return AnimatedContainer(
      duration: AppTheme.fast,
      curve: AppTheme.easing,
      child: outlined
          ? OutlinedButton(onPressed: isLoading ? null : onPressed, child: child)
          : ElevatedButton(onPressed: isLoading ? null : onPressed, child: child),
    );
  }
}

/// Google sign-in button (uses a simple "G" mark; no external image asset).
class GoogleButton extends StatelessWidget {
  const GoogleButton({super.key, required this.onPressed, this.isLoading = false});

  final VoidCallback onPressed;
  final bool isLoading;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: isLoading ? null : onPressed,
      icon: isLoading
          ? const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : const Text(
              'G',
              style: TextStyle(
                color: Color(0xFF4285F4),
                fontWeight: FontWeight.w800,
                fontSize: 18,
              ),
            ),
      label: const Text('Continue with Google'),
    );
  }
}

/// Inline error banner styled with the design system.
class AuthError extends StatelessWidget {
  const AuthError({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    if (message.isEmpty) return const SizedBox.shrink();
    return AnimatedSwitcher(
      duration: AppTheme.fast,
      child: Container(
        key: ValueKey(message),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: const Color(0xFFE11D48).withOpacity(0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE11D48).withOpacity(0.25)),
        ),
        child: Row(
          children: [
            const Icon(Icons.error_outline, color: Color(0xFFE11D48), size: 18),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(color: Color(0xFFE11D48), fontSize: 13),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
