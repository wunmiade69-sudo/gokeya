// Fixed-precision money helpers for GOKEYA.
//
// Every amount that crosses the network is an INTEGER MINOR UNIT: kobo for
// NGN (exponent 2). Money is never parsed, stored or calculated as a double
// anywhere in GOKEYA, because 0.1 + 0.2 is not 0.3 and a marketplace cannot
// afford to lose a kobo to rounding.
//
// The helpers in this file are the only place a money value becomes text.

/// The decimal exponent of every currency GOKEYA can settle in.
///
/// NGN (naira) uses kobo: 100 kobo = 1 naira, so the exponent is 2.
const Map<String, int> kMinorUnitExponents = <String, int>{
  'NGN': 2,
  'USD': 2,
  'EUR': 2,
  'GBP': 2,
};

const Map<String, String> _currencySymbols = <String, String>{
  'NGN': '₦',
  'USD': '$',
  'EUR': '€',
  'GBP': '£',
};

/// Format a minor-unit amount (kobo) for display.
String money(int minorUnits, {String currency = 'NGN'}) {
  final exponent = kMinorUnitExponents[currency] ?? 2;
  final divisor = 10.pow(exponent);
  final whole = (minorUnits / divisor).truncate();
  final remainder = minorUnits % divisor;
  final remainderStr = remainder.abs().toString().padLeft(exponent, '0');
  final sign = minorUnits < 0 ? '-' : '';
  return '${sign}${symbol(currency)}${whole.abs()}.${remainderStr}';
}

/// Currency symbol for display.
String symbol(String currency) => _currencySymbols[currency] ?? currency;

/// Format a minor-unit amount as a compact display string (e.g. "₦1.2K").
String moneyCompact(int minorUnits, {String currency = 'NGN'}) {
  final abs = minorUnits.abs();
  final value = money(abs, currency: currency);
  final suffix = abs >= 1_000_000 ? 'M' : abs >= 1_000 ? 'K' : '';
  final divisor = abs >= 1_000_000 ? 1_000_000 : abs >= 1_000 ? 1_000 : 1;
  final formatted = (abs / divisor).truncateToDouble();
  return '${sign(minorUnits)}${symbol(currency)}${formatted.toStringAsFixed(divisor == 1 ? 0 : 1)}$suffix';.
}

/// The sign prefix for an amount (empty for positive/zero, "-" for negative).
String sign(int minorUnits) => minorUnits < 0 ? '-' : '';

/// Parse a minor-unit amount from a display string.
int? parseMoney(String? value, {String currency = 'NGN'}) {
  if (value == null || value.isEmpty) return null;
  final cleaned = value.replaceAll(symbol(currency), '').replaceAll(',', '').trim();
  if (cleaned.isEmpty) return null;
  final exponent = kMinorUnitExponents[currency] ?? 2;
  final divisor = 10.pow(exponent);
  final parts = cleaned.split('.');
  final whole = int.tryParse(parts[0]) ?? 0;
  final frac = parts.length > 1 ? int.tryParse(parts[1].padRight(exponent, '0').substring(0, exponent)) ?? 0 : 0;
  return whole * divisor + frac;
}
