import 'package:flutter/material.dart';

/// GOKEYA design system — premium royal-violet identity.
/// Every screen consumes these tokens; no scattered hex values.
///
/// Gold is an accent only: never use it as low-contrast text on white.
class AppTheme {
  // Approved brand palette
  static const Color royal = Color(0xFF32105F);
  static const Color deep = Color(0xFF1D0A36);
  static const Color gold = Color(0xFFD6AD55);
  static const Color softGold = Color(0xFFF0D99C);
  static const Color white = Color(0xFFFFFFFF);
  static const Color inkColor = Color(0xFF17131D);
  static const Color lavender = Color(0xFFF4EFFB);

  // Compatibility token names — values come from the approved palette above.
  static const Color primary = royal;
  static const Color primaryDeep = deep;
  static const Color primaryLight = gold;
  static const Color softLavender = lavender;
  static const Color lightBackground = white;
  static const Color darkBackground = inkColor;
  static const Color darkSurface = deep;

  // Semantic aliases
  static const Color ink = darkBackground;
  static const Color surface = lightBackground;
  /// Legacy alias retained for compatibility; now points to royal purple.
  static const Color paxiGreen = primary;

  /// Numeric style base for prices, balances and monetary amounts.
  static const TextStyle amount = TextStyle(
    fontFeatures: [FontFeature.tabularFigures()],
  );

  static const Duration fast = Duration(milliseconds: 140);
  static const Duration base = Duration(milliseconds: 240);
  static const Duration slow = Duration(milliseconds: 420);
  static const Curve easing = Curves.easeOutCubic;

  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: primary,
      brightness: Brightness.light,
      primary: primary,
      onPrimary: Colors.white,
      secondary: primaryLight,
      // Dark ink on gold keeps the accent legible; gold is never text on white.
      onSecondary: ink,
      surface: lightBackground,
      error: const Color(0xFFE11D48),
    );

    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide(color: scheme.outline.withOpacity(0.35)),
    );
    final focused = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: primary, width: 2),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: lightBackground,
      fontFamily: 'Inter',
      visualDensity: VisualDensity.adaptivePlatformDensity,
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        },
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.white.withOpacity(0.96),
        foregroundColor: ink,
        elevation: 0,
        scrolledUnderElevation: 1,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: const TextStyle(
          fontFamily: 'Plus Jakarta Sans', fontSize: 18, fontWeight: FontWeight.w700,
          color: ink, letterSpacing: -0.4,
        ),
      ),
      textTheme: const TextTheme(
        displayLarge: TextStyle(fontFamily: 'Plus Jakarta Sans', fontSize: 42, fontWeight: FontWeight.w800, letterSpacing: -2, color: ink),
        headlineMedium: TextStyle(fontFamily: 'Plus Jakarta Sans', fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: -1.2, color: ink),
        titleLarge: TextStyle(fontFamily: 'Plus Jakarta Sans', fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: -0.5, color: ink),
        titleMedium: TextStyle(fontFamily: 'Plus Jakarta Sans', fontSize: 16, fontWeight: FontWeight.w700, color: ink),
        bodyLarge: TextStyle(fontFamily: 'Inter', fontSize: 15, color: Color(0xFF4B3F63)),
        bodyMedium: TextStyle(fontFamily: 'Inter', fontSize: 13, color: Color(0xFF6B6480)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        border: border,
        enabledBorder: border,
        focusedBorder: focused,
        errorBorder: border.copyWith(borderSide: const BorderSide(color: Color(0xFFE11D48))),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        labelStyle: const TextStyle(color: Color(0xFF6B6480), fontFamily: 'Inter'),
        floatingLabelStyle: const TextStyle(color: primary, fontFamily: 'Inter'),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          minimumSize: const Size.fromHeight(54),
          backgroundColor: primary,
          foregroundColor: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          textStyle: const TextStyle(fontFamily: 'Plus Jakarta Sans', fontWeight: FontWeight.w700, fontSize: 15),
          padding: const EdgeInsets.symmetric(horizontal: 22),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(54),
          foregroundColor: primary,
          side: const BorderSide(color: primary, width: 1.5),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          textStyle: const TextStyle(fontFamily: 'Plus Jakarta Sans', fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: primaryDeep),
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: BorderSide(color: scheme.outline.withOpacity(0.16)),
        ),
      ),
      bottomNavigationBarTheme: BottomNavigationBarThemeData(
        backgroundColor: Colors.white,
        selectedItemColor: primary,
        unselectedItemColor: const Color(0xFF9A93AC),
        selectedLabelStyle: const TextStyle(fontFamily: 'Inter', fontWeight: FontWeight.w700, fontSize: 11),
        unselectedLabelStyle: const TextStyle(fontFamily: 'Inter', fontSize: 11),
        type: BottomNavigationBarType.fixed,
        elevation: 8,
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: darkBackground,
        contentTextStyle: const TextStyle(fontFamily: 'Inter', color: Colors.white),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      dialogTheme: DialogThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        titleTextStyle: const TextStyle(fontFamily: 'Plus Jakarta Sans', fontSize: 18, fontWeight: FontWeight.w800, color: ink),
      ),
      chipTheme: ChipThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        labelStyle: const TextStyle(fontFamily: 'Inter', fontSize: 12, fontWeight: FontWeight.w600),
      ),
      splashFactory: InkSparkle.splashFactory,
    );
  }
}
