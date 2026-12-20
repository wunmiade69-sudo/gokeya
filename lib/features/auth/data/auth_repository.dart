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
<<<<<<< HEAD
        email: email.trim().toLowerCase(),
        token: code.trim(),
=======
        token: HashProvider.sha256(convert.utf8.encode(code)),
        email: email.trim().toLowerCase(),
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
        type: OtpType.email,
      );
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
<<<<<<< HEAD
      throw const AuthFailure('That code could not be verified. Request a new code.');
    }
  }

  /// Modern email + password registration.
  Future<AuthResponse> signUpWithPassword(RegistrationDetails details) async {
    try {
      final response = await _client.auth.signUp(
        email: details.email.trim().toLowerCase(),
        password: details.password,
        data: details.toMetadata(),
      );
      // Supabase returns identities: [] when the email already exists.
      if (response.user != null && (response.user!.identities?.isEmpty ?? false)) {
        throw const AuthFailure(
          'An account already exists with this email. Sign in instead.',
        );
      }
      return response;
    } on AuthFailure {
      rethrow;
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
      throw const AuthFailure('We could not create your account. Try again.');
    }
  }

  Future<void> signInWithPassword({
    required String email,
    required String password,
  }) async {
    try {
      await _client.auth.signInWithPassword(
        email: email.trim().toLowerCase(),
        password: password,
      );
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
      throw const AuthFailure('Sign in failed. Check your connection and try again.');
    }
  }

  Future<void> resetPassword({
    required String email,
    String? redirectUrl,
  }) async {
    try {
      await _client.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        redirectTo: redirectUrl,
      );
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
      throw const AuthFailure('Could not send a reset link. Try again.');
    }
  }

  Future<void> changePassword(String newPassword) async {
    try {
      await _client.auth.updateUser(UserAttributes(password: newPassword));
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (_) {
      throw const AuthFailure('Could not update your password.');
    }
  }

  /// Native Google sign-in using the currently supported GoogleSignIn + Supabase
  /// signInWithIdToken flow. Requires public web client ID (and iOS client ID
  /// on iOS) supplied through dart defines.
  Future<void> signInWithGoogle() async {
    final env = _environment;
    if (env == null || !env.googleSignInConfigured) {
      throw const AuthFailure(
        'Google sign-in is not configured yet. Use email sign in.',
      );
    }
    try {
      final googleSignIn = GoogleSignIn.instance;
      await googleSignIn.initialize(
        serverClientId: env.googleWebClientId,
        clientId: env.googleIosClientId.isEmpty ? null : env.googleIosClientId,
      );

      final GoogleSignInAccount? account;
      try {
        account = await googleSignIn.authenticate();
      } on GoogleSignInException catch (e) {
        if (e.code == GoogleSignInExceptionCode.canceled) {
          throw const AuthFailure('Google sign-in was cancelled.');
        }
        rethrow;
      }
      if (account == null) {
        throw const AuthFailure('Google sign-in was cancelled.');
      }

      final idToken = account.authentication.idToken;
      if (idToken == null) {
        throw const AuthFailure('Google did not return a valid identity token.');
      }

      final authorization = await account.authorizationClient
          .authorizeScopes(const ['email', 'profile']);

      await _client.auth.signInWithIdToken(
        provider: OAuthProvider.google,
        idToken: idToken,
        accessToken: authorization.accessToken,
      );
    } on AuthFailure {
      rethrow;
    } on AuthException catch (error) {
      throw AuthFailure(_friendly(error.message));
    } catch (error) {
      throw AuthFailure(
        'Google sign-in failed: ${error.toString().replaceAll('Exception:', '').trim()}',
      );
    }
  }

  Future<Map<String, dynamic>?> checkUsername(String username) async {
    try {
      final result = await _client.rpc(
        'check_username_available',
        params: {'p_username': username.trim().toLowerCase()},
      );
      return result == null ? null : Map<String, dynamic>.from(result as Map);
    } catch (_) {
      return null;
    }
  }

  Future<Map<String, dynamic>?> ensureProfile({
    String? fullName,
    String? phone,
    String? username,
    String? avatarUrl,
  }) async {
    try {
      final result = await _client.rpc('ensure_customer_profile', params: {
        'p_full_name': fullName ?? '',
        'p_phone': phone ?? '',
        'p_username': username ?? '',
        'p_avatar_url': avatarUrl ?? '',
      });
      return result == null ? null : Map<String, dynamic>.from(result as Map);
    } catch (_) {
      return null;
    }
  }

  Future<void> signOut() => _client.auth.signOut();

  String _friendly(String message) {
    final m = message.toLowerCase();
    if (m.contains('invalid login credentials')) {
      return 'Incorrect email or password. Please try again.';
    }
    if (m.contains('email not confirmed')) {
      return 'Please verify your email before signing in.';
    }
    if (m.contains('already registered') || m.contains('user already')) {
      return 'An account already exists with this email. Sign in instead.';
    }
    if (m.contains('rate limit')) return 'Too many attempts. Please wait a moment.';
    return message;
=======
      throw const AuthFailure(
        'We could not verify the code. Try again.',
      );
    }
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  }
}
