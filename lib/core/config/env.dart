/// Public configuration only. Never place service-role keys or
/// Google client secrets in the application.
class AppEnvironment {
  const AppEnvironment({
    required this.supabaseUrl,
    required this.supabaseAnonKey,
    this.googleWebClientId = '',
    this.googleIosClientId = '',
    this.authRedirectScheme = 'com.paxi.commerce',
    this.authRedirectHost = 'login-callback',
  });

  final String supabaseUrl;
  final String supabaseAnonKey;
  final String googleWebClientId;
  final String googleIosClientId;
  final String authRedirectScheme;
  final String authRedirectHost;

  factory AppEnvironment.fromDefines({
    required String supabaseUrl,
    required String supabaseAnonKey,
    String googleWebClientId = '',
    String googleIosClientId = '',
    String authRedirectScheme = 'com.paxi.commerce',
    String authRedirectHost = 'login-callback',
  }) => AppEnvironment(
        supabaseUrl: supabaseUrl.trim(),
        supabaseAnonKey: supabaseAnonKey.trim(),
        googleWebClientId: googleWebClientId.trim(),
        googleIosClientId: googleIosClientId.trim(),
        authRedirectScheme: authRedirectScheme.trim(),
        authRedirectHost: authRedirectHost.trim(),
      );

  String get authRedirectUrl => '$authRedirectScheme://$authRedirectHost';

  void validate() {
    final uri = Uri.tryParse(supabaseUrl);
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) {
      throw StateError('SUPABASE_URL must be a valid HTTPS URL.');
    }
    if (supabaseAnonKey.isEmpty ||
        supabaseAnonKey == 'your-anon-key' ||
        supabaseAnonKey == 'YOUR_PUBLIC_ANON_KEY') {
      throw StateError('SUPABASE_ANON_KEY is missing.');
    }
  }

  bool get googleSignInConfigured => googleWebClientId.isNotEmpty;
}
