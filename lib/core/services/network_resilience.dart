import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:http/http.dart' show ClientException;
import 'package:supabase_flutter/supabase_flutter.dart';

/// Raised when a caller deliberately cancels a network-backed operation.
///
/// Cancellation is never treated as a transient failure, so [withRetry] will
/// not turn an intentional cancellation into duplicate writes.
class NetworkRequestCancelled implements Exception {
  const NetworkRequestCancelled([this.message = 'The request was cancelled.']);

  final String message;

  @override
  String toString() => message;
}

/// Retries an operation only when its failure is likely to be transient.
///
/// Timeouts, socket failures, HTTP 429 responses and HTTP 5xx responses are
/// retried with exponential backoff and a small amount of jitter. Validation
/// failures and other 4xx responses are rethrown immediately. A cancelled
/// request is never retried.
Future<T> withRetry<T>(
  Future<T> Function() action, {
  int attempts = 3,
  Duration baseDelay = const Duration(milliseconds: 400),
}) async {
  final maxAttempts = attempts < 1 ? 1 : attempts;

  for (var attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (!_isTransientFailure(error) || attempt == maxAttempts - 1) {
        rethrow;
      }

      final exponentialDelay = baseDelay * pow(2, attempt);
      final jitter = Duration(milliseconds: Random().nextInt(250));
      await Future<void>.delayed(exponentialDelay + jitter);
    }
  }

  throw StateError('Retry loop ended without a result.');
}

/// Converts a network or Supabase failure into safe, human-readable copy.
///
/// This intentionally never returns an exception's stack trace or raw
/// database details. Known validation messages are preserved after removing
/// service prefixes; infrastructure failures receive a stable fallback.
String friendlyNetworkError(
  Object error, {
  String fallback = 'We could not reach GOKEYA. Check your connection and try again.',
}) {
  if (error is NetworkRequestCancelled) {
    return 'The request was cancelled. Please try again when you are ready.';
  }

  final lower = error.toString().toLowerCase();

  if (_isSessionExpired(lower)) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error is TimeoutException ||
      error is SocketException ||
      error is HandshakeException ||
      error is TlsException ||
      error is ClientException ||
      _containsTransientNetworkPhrase(lower)) {
    return fallback;
  }

  if (error is AuthException) {
    final plain = _plainValidationMessage(error.message);
    if (plain != null) return plain;
    return 'We could not complete that request. Please check your details and try again.';
  }

  if (error is PostgrestException) {
    final code = error.code.toString().toLowerCase();
    if (code == '42501' || lower.contains('row-level security')) {
      return 'You do not have access to that information.';
    }

    final plain = _plainValidationMessage(error.message);
    if (plain != null) return plain;
    return fallback;
  }

  final plain = _plainValidationMessage(error.toString());
  return plain ?? fallback;
}

/// Maps an account-closure RPC failure to safe, actionable customer copy.
///
/// The backend's validation messages are intentionally human-readable. Known
/// business-rule messages are retained, while implementation details and raw
/// database errors are never shown.
String friendlyAccountClosureError(Object error) {
  if (error is PostgrestException) {
    final message = error.message.trim();
    final lower = message.toLowerCase();

    if (lower.contains('staff')) {
      return 'Staff accounts cannot be closed from the app. Please contact support.';
    }
    if (lower.contains('products') && lower.contains('orders')) {
      return 'Your store still has products or orders. Please contact support before closing your account.';
    }
    if (lower.contains('confirmation') || lower.contains('type delete')) {
      return 'Type DELETE to confirm that you want to close your account.';
    }

    final plain = _plainValidationMessage(message);
    if (plain != null) return plain;
  }

  return friendlyNetworkError(
    error,
    fallback:
        'We could not confirm that your account was closed. Please try again or contact support.',
  );
}

bool _isTransientFailure(Object error) {
  if (error is NetworkRequestCancelled) return false;

  final lower = error.toString().toLowerCase();
  if (_containsCancellationPhrase(lower)) return false;

  if (error is TimeoutException ||
      error is SocketException ||
      error is HandshakeException ||
      error is TlsException ||
      error is ClientException) {
    return true;
  }

  if (error is HttpException) {
    final status = error.statusCode;
    return status == 429 || (status != null && status >= 500);
  }

  if (error is PostgrestException) {
    final code = error.code.toString().toLowerCase();
    final numericCode = int.tryParse(code);
    if (numericCode == 429 || (numericCode != null && numericCode >= 500)) {
      return true;
    }
    return _containsTransientNetworkPhrase(lower);
  }

  return _containsTransientNetworkPhrase(lower);
}

bool _isSessionExpired(String message) {
  return message.contains('jwt') ||
      message.contains('refresh token') ||
      message.contains('auth session missing') ||
      message.contains('not authenticated') ||
      message.contains('session expired') ||
      message.contains('invalid or expired') ||
      message.contains('status code: 401') ||
      message.contains('status: 401');
}

bool _containsCancellationPhrase(String message) {
  return message.contains('request was cancelled') ||
      message.contains('request canceled') ||
      message.contains('operation was cancelled') ||
      message.contains('operation canceled');
}

bool _containsTransientNetworkPhrase(String message) {
  return message.contains('timed out') ||
      message.contains('timeout') ||
      message.contains('connection refused') ||
      message.contains('connection reset') ||
      message.contains('network is unreachable') ||
      message.contains('host lookup failed') ||
      message.contains('failed host lookup') ||
      message.contains('temporarily unavailable') ||
      message.contains('service unavailable') ||
      message.contains('bad gateway') ||
      message.contains('gateway timeout') ||
      message.contains('internal server error') ||
      message.contains('server error') ||
      message.contains('too many requests') ||
      message.contains('rate limit') ||
      message.contains('status code: 429') ||
      message.contains('status: 429') ||
      RegExp(r'status(?: code)?\s*:\s*5\d{2}\b').hasMatch(message) ||
      RegExp(r'"code"\s*:\s*"5\d{2}"').hasMatch(message);
}

/// Returns a safe validation sentence, or null when the source may contain
/// database implementation details.
String? _plainValidationMessage(String message) {
  var value = message.trim();
  value = value.replaceFirst(RegExp(r'^\[[^\]]+\]\s*'), '');
  value = value.replaceFirst(RegExp(r'^[A-Za-z]+Exception:\s*'), '');
  value = value.replaceAll(RegExp(r'\s+'), ' ').trim();

  if (value.isEmpty || value.length > 300) return null;

  final lower = value.toLowerCase();
  if (lower.contains('sqlstate') ||
      lower.contains('stack trace') ||
      lower.contains('select ') ||
      lower.contains('insert into') ||
      lower.contains('update ') ||
      lower.contains('delete from') ||
      lower.contains(' where ') ||
      lower.contains('constraint ') ||
      lower.contains('violates ')) {
    return null;
  }

  final looksLikeValidation = lower.contains(' must ') ||
      lower.contains(' must') ||
      lower.contains(' should ') ||
      lower.contains(' should') ||
      lower.contains(' cannot ') ||
      lower.contains(' cannot') ||
      lower.contains(' could not ') ||
      lower.contains(' invalid ') ||
      lower.contains(' invalid') ||
      lower.contains(' required') ||
      lower.contains(' enter ') ||
      lower.contains(' type delete') ||
      lower.contains(' does not match') ||
      lower.contains(' contact support') ||
      lower.contains(' already ') ||
      lower.contains(' expired');

  return looksLikeValidation ? value : null;
}
