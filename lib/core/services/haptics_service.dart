import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The stored key for the shopper's haptic feedback preference.
const String kHapticsPreferenceKey = 'gokeya.haptics.enabled';

/// Holds the shopper's haptic feedback preference.
///
/// Haptics are on by default and can be switched off from the account
/// screen. The choice is stored on the device, so it survives a restart and
/// never leaves the phone.
class HapticsSettings extends Notifier<bool> {
  @override
  bool build() => true;

  /// Reads the stored preference. A device that cannot read its preferences
  /// keeps the default rather than blocking the app.
  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      state = prefs.getBool(kHapticsPreferenceKey) ?? true;
    } catch (_) {
      state = true;
    }
  }

  /// Stores the preference and applies it immediately.
  Future<void> setEnabled(bool enabled) async {
    state = enabled;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(kHapticsPreferenceKey, enabled);
    } catch (_) {
      // The session value still applies even when the device cannot store it.
    }
  }
}

/// The shopper's haptic feedback preference.
final hapticsSettingsProvider =
    NotifierProvider<HapticsSettings, bool>(HapticsSettings.new);

/// Purposeful, subtle haptics.
///
/// Only three moments produce feedback, each one confirming an action the
/// shopper just took:
///   * [selection] — a tap that changes a value or moves between tabs.
///   * [impact] — an item entering or leaving the bag.
///   * [success] — a completed checkout.
///
/// Nothing fires while a shopper is simply reading, and every call is
/// suppressed when the preference is off.
class Haptics {
  const Haptics._();

  static bool _enabled(WidgetRef ref) => ref.read(hapticsSettingsProvider);

  /// A light tick for a selection change.
  static void selection(WidgetRef ref) {
    if (!_enabled(ref)) return;
    HapticFeedback.selectionClick();
  }

  /// A soft tap for an item being added or removed.
  static void impact(WidgetRef ref) {
    if (!_enabled(ref)) return;
    HapticFeedback.lightImpact();
  }

  /// A firmer confirmation for a completed checkout.
  static void success(WidgetRef ref) {
    if (!_enabled(ref)) return;
    HapticFeedback.mediumImpact();
  }
}
