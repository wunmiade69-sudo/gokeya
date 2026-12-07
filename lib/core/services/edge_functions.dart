// A shared, honest wrapper around the GOKEYA Supabase Edge Functions.
//
// The rules this wrapper enforces:
//
//   * a customer call always carries the SIGNED-IN CUSTOMER's access token in
//     the `Authorization: Bearer <jwt>` header. The anon key is only ever
//     sent as the `apikey` header, which the Supabase gateway needs to route
//     the request; it is never used as the customer identity;
//   * a request that fails because the network dropped is retried with the
//     backoff in `network_resilience.dart`;
//   * a server refusal keeps the server's own `error` message and `code`, so
//     a screen can show the real reason ("That payment method is not
//     available right now.") instead of a generic "payment failed".

import 'dart:convert';

import 'package:http/http.dart' as http;

import 'network_resilience.dart';

/// Raised when an Edge Function refuses a request, or cannot be reached.
class EdgeFunctionException implements Exception {
  const EdgeFunctionException({
    required this.functionName,
    required this.statusCode,
    required this.code,
    required this.message,
  });

  final String functionName;

  /// The HTTP status the function answered with, or 0 when the request never
  /// reached the function.
  final int statusCode;

  /// The server's machine-readable reason, for example `provider_disabled`.
  final String code;

  /// The server's customer-facing message.
  final String message;

  /// True when the request never reached the function.
  bool get isNetworkFailure => statusCode == 0;

  /// True when the function itself failed, so the same request may be tried
  /// again safely.
  bool get isServerFailure => statusCode >= 500;

  @override
  String toString() =>
      'EdgeFunctionException($functionName, status: $statusCode, code: $code)';
}

/// The successful answer of an Edge Function.
class EdgeFunctionResponse {
  const EdgeFunctionResponse({required this.data, required this.statusCode});

  /// The decoded JSON body.
  final Map<String, dynamic> data;

  final int statusCode;
}

/// Calls GOKEYA's Edge Functions with the signed-in customer's session.
class EdgeFunctionClient {
  EdgeFunctionClient({
    required this.supabaseUrl,
    required this.anonKey,
    required this.accessTokenReader,
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 30),
  }) : _httpClient = httpClient ?? http.Client();

  /// The public project URL. No secret ever lives here.
  final String supabaseUrl;

  /// The public anon key. It is sent as the `apikey` header only.
  final String anonKey;

  /// Reads the signed-in customer's current access token. The customer's
  /// token is the only credential a customer call may use.
  final String? Function() accessTokenReader;

  final Duration timeout;

  final http.Client _httpClient;

  /// Calls [functionName] with [body] and returns the decoded answer.
  ///
  /// Throws [EdgeFunctionException] when the function refuses the request or
  /// when the request cannot be delivered.
  Future<EdgeFunctionResponse> invoke(
    String functionName, {
    required Map<String, dynamic> body,
    int attempts = 3,
  }) async {
    final token = accessTokenReader()?.trim() ?? '';
    if (token.isEmpty) {
      throw EdgeFunctionException(
        functionName: functionName,
        statusCode: 401,
        code: 'not_signed_in',
        message: 'Sign in to complete this payment.',
      );
    }

    final base = supabaseUrl.endsWith('/')
        ? supabaseUrl.substring(0, supabaseUrl.length - 1)
        : supabaseUrl;
    final uri = Uri.parse('$base/functions/v1/$functionName');

    final headers = <String, String>{
      'apikey': anonKey,
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
    };

    try {
      return await withRetry(
        () => _post(
          functionName: functionName,
          uri: uri,
          headers: headers,
          body: body,
        ),
        attempts: attempts,
      );
    } on EdgeFunctionException {
      rethrow;
    } catch (error) {
      // The request never arrived. The caller may safely try again with the
      // same idempotency key.
      throw EdgeFunctionException(
        functionName: functionName,
        statusCode: 0,
        code: 'network_unreachable',
        message: friendlyNetworkError(
          error,
          fallback:
              'We could not reach GOKEYA. Check your connection and try again.',
        ),
      );
    }
  }

  Future<EdgeFunctionResponse> _post({
    required String functionName,
    required Uri uri,
    required Map<String, String> headers,
    required Map<String, dynamic> body,
  }) async {
    final response = await _httpClient
        .post(uri, headers: headers, body: jsonEncode(body))
        .timeout(timeout);

    final decoded = _decodeBody(response);

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return EdgeFunctionResponse(
        data: decoded,
        statusCode: response.statusCode,
      );
    }

    final code = _text(decoded['code']);
    final error = _text(decoded['error']);
    throw EdgeFunctionException(
      functionName: functionName,
      statusCode: response.statusCode,
      code: code.isEmpty ? 'http_${response.statusCode}' : code,
      message: error.isEmpty
          ? 'We could not complete that request. Please try again.'
          : error,
    );
  }

  /// Releases the underlying HTTP client.
  void dispose() => _httpClient.close();
}

/// Decodes a JSON object body. A body that is not a JSON object is treated as
/// an empty object: the status code still decides whether the call failed.
Map<String, dynamic> _decodeBody(http.Response response) {
  if (response.body.isEmpty) return <String, dynamic>{};
  try {
    final decoded = jsonDecode(response.body);
    if (decoded is Map<String, dynamic>) return decoded;
    if (decoded is Map) return Map<String, dynamic>.from(decoded);
  } catch (_) {
    // A non-JSON body carries no reason, so the status code is used instead.
  }
  return <String, dynamic>{};
}

String _text(Object? value) {
  if (value == null) return '';
  final text = value is String ? value : value.toString();
  return text.trim();
}
