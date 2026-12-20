import 'package:google_sign_in/google_sign_in.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../domain/auth_models.dart';

class AuthRepository {
  AuthRepository(this._client, {AppEnvironment? environment})
      : _environment = environment;

  final SupabaseClient _client;
  final AppEnvironment? _environment;

  Stream<AuthState> get authStateChanges => _client.auth.onAuthStateChange;
  User? get currentUser => _client.auth.currentUser;
  Session? get currentSession => _client.auth.currentSession;

  /// Legacy email OTP registration (kept for backward compatibility).
  Future<void> sendEmailVerificationCode(RegistrationDetails details) async {
    try {
      await _client.auth.signInWithOtp(
        email: details.email.trim().toLowerCase(),
        shouldCreateUser: true,
        data: details.toMetadata(),
      );
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
      throw const AuthFailure(
        'We could not send the verification code. Try again.',
      );
    }
  }

  Future<void> verifyEmailCode({
    required String email,
    required String code,
  }) async {
    try {
      await _client.auth.verifyOTP(
        token: HashProvider.sha256(convert.utf8.encode(code)),
        email: email.trim().toLowerCase(),
        type: OtpType.email,
      );
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
      throw const AuthFailure(
        'We could not verify the code. Try again.',
      );
    }
  }
}
