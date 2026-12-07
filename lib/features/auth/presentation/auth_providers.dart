import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../data/auth_repository.dart';
import '../domain/auth_models.dart';

final appEnvironmentProvider = Provider<AppEnvironment>((ref) {
  // Environment is read once in main(); this provider exposes a lightweight
  // fallback for screens that need public config. Values are supplied by defines.
  return AppEnvironment.fromDefines(
    supabaseUrl: const String.fromEnvironment('SUPABASE_URL'),
    supabaseAnonKey: const String.fromEnvironment('SUPABASE_ANON_KEY'),
    googleWebClientId: const String.fromEnvironment('GOOGLE_WEB_CLIENT_ID'),
    googleIosClientId: const String.fromEnvironment('GOOGLE_IOS_CLIENT_ID'),
  );
});

final supabaseClientProvider = Provider<SupabaseClient>((ref) {
  return Supabase.instance.client;
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    ref.watch(supabaseClientProvider),
    environment: ref.watch(appEnvironmentProvider),
  );
});

final authStateProvider = StreamProvider<AuthState>((ref) {
  return ref.watch(authRepositoryProvider).authStateChanges;
});

final authControllerProvider =
    NotifierProvider<AuthController, AuthControllerState>(AuthController.new);

class AuthControllerState {
  const AuthControllerState({
    this.isLoading = false,
    this.errorMessage,
    this.successMessage,
  });

  final bool isLoading;
  final String? errorMessage;
  final String? successMessage;

  AuthControllerState copyWith({
    bool? isLoading,
    String? errorMessage,
    String? successMessage,
  }) {
    return AuthControllerState(
      isLoading: isLoading ?? this.isLoading,
      errorMessage: errorMessage,
      successMessage: successMessage,
    );
  }
}

class AuthController extends Notifier<AuthControllerState> {
  late final AuthRepository _repository;

  @override
  AuthControllerState build() {
    _repository = ref.watch(authRepositoryProvider);
    return const AuthControllerState();
  }

  void _start() => state = const AuthControllerState(isLoading: true);
  bool _fail(AuthFailure e) {
    state = AuthControllerState(errorMessage: e.message);
    return false;
  }

  Future<bool> sendCode(RegistrationDetails details) async {
    _start();
    try {
      await _repository.sendEmailVerificationCode(details);
      state = const AuthControllerState(successMessage: 'Verification code sent.');
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<bool> verifyCode({required String email, required String code}) async {
    _start();
    try {
      await _repository.verifyEmailCode(email: email, code: code);
      state = const AuthControllerState();
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<bool> register(RegistrationDetails details) async {
    _start();
    try {
      await _repository.signUpWithPassword(details);
      state = const AuthControllerState(
        successMessage: 'Account created. Check your email to verify your address.',
      );
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<bool> login({required String email, required String password}) async {
    _start();
    try {
      await _repository.signInWithPassword(email: email, password: password);
      state = const AuthControllerState();
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<bool> googleSignIn() async {
    _start();
    try {
      await _repository.signInWithGoogle();
      state = const AuthControllerState();
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<bool> resetPassword({
    required String email,
    String? redirectUrl,
  }) async {
    _start();
    try {
      await _repository.resetPassword(email: email, redirectUrl: redirectUrl);
      state = const AuthControllerState(successMessage: 'Reset link sent to your email.');
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<bool> changePassword(String newPassword) async {
    _start();
    try {
      await _repository.changePassword(newPassword);
      state = const AuthControllerState(successMessage: 'Password updated.');
      return true;
    } on AuthFailure catch (e) {
      return _fail(e);
    }
  }

  Future<Map<String, dynamic>?> checkUsername(String username) =>
      _repository.checkUsername(username);

  Future<Map<String, dynamic>?> ensureProfile({
    String? fullName,
    String? phone,
    String? username,
    String? avatarUrl,
  }) =>
      _repository.ensureProfile(
        fullName: fullName,
        phone: phone,
        username: username,
        avatarUrl: avatarUrl,
      );

  Future<void> signOut() => _repository.signOut();
}
