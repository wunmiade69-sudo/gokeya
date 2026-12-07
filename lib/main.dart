import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'app/app.dart';
import 'core/config/env.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Keep Flutter's decoded-image cache deliberately bounded. GOKEYA commonly
  // runs on low-memory Android devices with intermittent connectivity, so a
  // small image count and an 80 MB byte ceiling avoid evicting useful app
  // state while still allowing recently viewed products to render instantly.
  PaintingBinding.instance.imageCache.maximumSize = 200;
  PaintingBinding.instance.imageCache.maximumSizeBytes = 80 << 20;

  // Supply only public Supabase + public OAuth client IDs via dart defines.
  // Never include a service-role key or payment-provider secret here.
  final env = AppEnvironment.fromDefines(
    supabaseUrl: const String.fromEnvironment('SUPABASE_URL'),
    supabaseAnonKey: const String.fromEnvironment('SUPABASE_ANON_KEY'),
    googleWebClientId: const String.fromEnvironment('GOOGLE_WEB_CLIENT_ID'),
    googleIosClientId: const String.fromEnvironment('GOOGLE_IOS_CLIENT_ID'),
    authRedirectScheme: const String.fromEnvironment(
      'AUTH_REDIRECT_SCHEME',
      defaultValue: 'com.paxi.commerce',
    ),
    authRedirectHost: const String.fromEnvironment(
      'AUTH_REDIRECT_HOST',
      defaultValue: 'login-callback',
    ),
  );
  env.validate();

  await Supabase.initialize(
    url: env.supabaseUrl,
    anonKey: env.supabaseAnonKey,
    authOptions: const FlutterAuthClientOptions(
      autoRefreshToken: true,
      persistSession: true,
    ),
  );

  runApp(const PaxiCommerceApp());
}
