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
<<<<<<< HEAD
  'USD': r'$',
=======
  'USD': '$',
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  'EUR': '€',
  'GBP': '£',
};

<<<<<<< HEAD
/// The number of decimal places [currency] uses.
///
/// An unknown currency falls back to 2, the ISO-4217 default for the
/// currencies GOKEYA supports.
int minorUnitExponent(String currency) =>
    kMinorUnitExponents[currency.trim().toUpperCase()] ?? 2;

/// Formats an integer amount of minor units for display.
///
/// `formatMoney(123456)` is `₦1,234.56`. Negative amounts keep their sign in
/// front of the symbol so a credit is never mistaken for a charge.
String formatMoney(
  int minorUnits, {
  String currency = 'NGN',
  int exponent = 2,
}) {
  final safeExponent = exponent < 0 ? 0 : exponent;
  final scale = _tenPow(safeExponent);
  final negative = minorUnits < 0;
  final magnitude = minorUnits.abs();
  final whole = magnitude ~/ scale;
  final fraction = magnitude % scale;
  final sign = negative ? '-' : '';
  final symbol = _symbolFor(currency);
  final grouped = _groupDigits(whole.toString());

  if (safeExponent == 0) return '$sign$symbol$grouped';
  final padded = fraction.toString().padLeft(safeExponent, '0');
  return '$sign$symbol$grouped.$padded';
}

/// Formats kobo (the NGN minor unit) for display.
String formatKobo(int kobo) => formatMoney(kobo, currency: 'NGN', exponent: 2);

/// Formats an integer amount of minor units with the currency code instead
/// of a symbol, for documents that cannot rely on a symbol font.
///
/// `formatMoneyWithCode(123456)` is `NGN 1,234.56`.
String formatMoneyWithCode(
  int minorUnits, {
  String currency = 'NGN',
  int exponent = 2,
}) {
  final code = currency.trim().toUpperCase();
  final symbol = _currencySymbols[code];
  final amount = formatMoney(
    minorUnits,
    currency: currency,
    exponent: exponent,
  );
  if (symbol == null) return '$code $amount';
  // Drop the leading symbol so the code is not written twice.
  return '$code ${amount.replaceFirst(symbol, '').trim()}';
}

/// Parses a user-typed amount into integer minor units.
///
/// Only integer and string arithmetic is used: the text is split into its
/// whole and fractional parts and the parts are combined with integer maths.
/// The function returns null when the text is not a valid amount, so a caller
/// never has to guess what a broken amount meant.
///
/// A fraction with more decimal places than the currency allows is rejected
/// rather than rounded: rounding a typed amount silently is how a customer
/// ends up paying a different number than they typed.
int? parseAmountToMinorUnits(
  String value, {
  String currency = 'NGN',
  int exponent = 2,
}) {
  final safeExponent = exponent < 0 ? 0 : exponent;
  final code = currency.trim().toUpperCase();

  var text = value.trim();
  if (text.isEmpty) return null;

  // A currency marker the customer typed may be removed before parsing.
  final symbol = _currencySymbols[code];
  if (symbol != null && text.startsWith(symbol)) {
    text = text.substring(symbol.length).trim();
  }
  if (text.toUpperCase().startsWith('$code ')) {
    text = text.substring(code.length + 1).trim();
  }

  // Thousands separators are presentation, not value.
  text = text.replaceAll(',', '').replaceAll(' ', '');

  final match = RegExp(r'^(\d+)(?:\.(\d*))?$').firstMatch(text);
  if (match == null) return null;

  final whole = match.group(1)!;
  final fraction = match.group(2) ?? '';
  if (fraction.length > safeExponent) return null;

  final wholeValue = int.tryParse(whole);
  if (wholeValue == null) return null;

  final padded = fraction.padRight(safeExponent, '0');
  final fractionValue = padded.isEmpty ? 0 : int.tryParse(padded);
  if (fractionValue == null) return null;

  return wholeValue * _tenPow(safeExponent) + fractionValue;
}

/// The symbol GOKEYA prints for [currency].
String _symbolFor(String currency) {
  final code = currency.trim().toUpperCase();
  final symbol = _currencySymbols[code];
  if (symbol != null) return symbol;
  return '$code ';
}

int _tenPow(int exponent) {
  var result = 1;
  for (var index = 0; index < exponent; index++) {
    result *= 10;
  }
  return result;
}

/// Inserts a thousands separator into a run of digits.
String _groupDigits(String digits) {
  if (digits.length <= 3) return digits;
  final buffer = StringBuffer();
  final first = digits.length % 3;
  if (first > 0) buffer.write(digits.substring(0, first));
  for (var index = first; index < digits.length; index += 3) {
    if (buffer.isNotEmpty) buffer.write(',');
    buffer.write(digits.substring(index, index + 3));
  }
  return buffer.toString();
=======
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
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}
