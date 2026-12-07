// The checkout attempt id: the client's idempotency key.
//
// The backend claims a checkout attempt before it creates an order, so the
// SAME attempt id is sent again whenever a request failed because the
// network dropped. The server then replays the first answer instead of
// creating a second order or charging twice.
//
// A new id is only created when the previous attempt is definitively finished
// (the server refused it) or when the customer starts a brand-new basket.

import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/utils/uuid.dart';

/// One checkout attempt and the basket it belongs to.
class CheckoutAttempt {
  const CheckoutAttempt({required this.id, required this.fingerprint});

  /// The uuid v4 the server uses as the idempotency key.
  final String id;

  /// A fingerprint of the basket the attempt was created for.
  final String fingerprint;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'fingerprint': fingerprint,
      };

  factory CheckoutAttempt.fromJson(Map<String, dynamic> json) =>
      CheckoutAttempt(
        id: '${json['id'] ?? ''}'.trim(),
        fingerprint: '${json['fingerprint'] ?? ''}'.trim(),
      );
}

/// Reads and writes the stored checkout attempt.
class CheckoutAttemptStore {
  const CheckoutAttemptStore._();

  /// The storage key follows the GOKEYA `paxi-*` convention.
  static const String storageKey = 'paxi-checkout-attempt';

  /// The attempt for [fingerprint].
  ///
  /// The stored attempt is reused when it belongs to the same basket. A new
  /// attempt is created when the basket changed, because a different basket
  /// is a different checkout.
  static Future<CheckoutAttempt> loadOrCreate(String fingerprint) async {
    final preferences = await SharedPreferences.getInstance();
    final stored = preferences.getString(storageKey);

    if (stored != null && stored.isNotEmpty) {
      try {
        final decoded = jsonDecode(stored);
        if (decoded is Map) {
          final attempt = CheckoutAttempt.fromJson(
            Map<String, dynamic>.from(decoded),
          );
          if (attempt.id.isNotEmpty && attempt.fingerprint == fingerprint) {
            return attempt;
          }
        }
      } catch (_) {
        // A corrupt value is replaced by a fresh attempt below.
      }
    }

    final attempt = CheckoutAttempt(
      id: generateUuidV4(),
      fingerprint: fingerprint,
    );
    await save(attempt);
    return attempt;
  }

  /// Stores [attempt] as the current checkout attempt.
  static Future<void> save(CheckoutAttempt attempt) async {
    final preferences = await SharedPreferences.getInstance();
    await preferences.setString(storageKey, jsonEncode(attempt.toJson()));
  }

  /// Forgets the current attempt.
  ///
  /// Called after the server has definitively refused the attempt, so the next
  /// attempt starts with a new id.
  static Future<void> clear() async {
    final preferences = await SharedPreferences.getInstance();
    await preferences.remove(storageKey);
  }
}

/// A fingerprint of the basket contents.
///
/// Two baskets with the same products and quantities are the same checkout;
/// a different basket is a new one and needs a new attempt id.
String checkoutBasketFingerprint(Iterable<({String productId, int quantity})> lines) =>
    lines.map((line) => '${line.productId}:${line.quantity}').join('|');
