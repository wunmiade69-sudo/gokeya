import 'dart:math';

/// A cryptographically seeded source for the identifiers GOKEYA generates.
final Random _secureRandom = Random.secure();

/// Generates a RFC 4122 version 4 UUID string.
///
/// The checkout contract uses the client-generated UUID as its idempotency
/// key, so it has to be a real v4 UUID: the backend validates the shape
/// before it accepts the request.
String generateUuidV4() {
  final bytes = List<int>.generate(16, (_) => _secureRandom.nextInt(256));

  // Version 4 (random) and variant 1 (RFC 4122).
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  final hex = bytes
      .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
      .join();

<<<<<<< HEAD
  return '${hex.substring(0, 8)}-'
      '${hex.substring(8, 12)}-'
      '${hex.substring(12, 16)}-'
      '${hex.substring(16, 20)}-'
      '${hex.substring(20)}';
=======
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}
