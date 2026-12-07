// The Turnstile abstraction the checkout uses.
//
// The payment backend requires a verified Cloudflare Turnstile token on EVERY
// checkout, with no exception and no bypass:
// see `supabase/functions/_shared/payment/http.ts`.
//
// This repository has no verified Turnstile NATIVE widget dependency, and an
// unverified third-party package must not be added to a payment flow. The
// default provider below therefore does the honest thing: it reports that no
// token can be produced, and the checkout says so on the pay button instead
// of pretending a payment can be started.
//
// TO ENABLE NATIVE CHECKOUT, THE OWNER MUST:
//   1. supply an approved Cloudflare Turnstile widget for Android (or another
//      verification route the backend accepts), and
//   2. override [turnstileTokenProvider] with an implementation whose
//      [obtainToken] returns the real token for the `checkout` action.
//
// The token is bound to GOKEYA's hostname and to the `checkout` action, so a
// token for any other action is rejected by the server.

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Supplies the Cloudflare Turnstile token a checkout needs.
abstract class TurnstileTokenProvider {
  /// Whether this provider can produce a token at all.
  ///
  /// The checkout reads this before it lets the customer pay, so a missing
  /// widget is stated plainly instead of failing at the last moment.
  bool get isAvailable;

  /// Returns a Turnstile token for [action], or null when there is none.
  Future<String?> obtainToken({required String action, String? hostname});
}

/// The default provider: this build cannot produce a Turnstile token.
class UnavailableTurnstileTokenProvider implements TurnstileTokenProvider {
  const UnavailableTurnstileTokenProvider();

  @override
  bool get isAvailable => false;

  @override
  Future<String?> obtainToken({required String action, String? hostname}) async =>
      null;
}

/// The blocker the checkout shows when no Turnstile token can be produced.
const String kTurnstileUnavailableMessage =
    'Secure checkout verification is not available on this app build yet. '
    'GOKEYA needs an approved Cloudflare Turnstile widget for Android before '
    'a payment can be started. Please contact GOKEYA support and we will help '
    'you complete this payment.';

/// The provider the checkout reads. Override it to supply a real widget.
final turnstileTokenProvider = Provider<TurnstileTokenProvider>(
  (ref) => const UnavailableTurnstileTokenProvider(),
);
