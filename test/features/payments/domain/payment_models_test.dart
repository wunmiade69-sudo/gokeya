import 'package:flutter_test/flutter_test.dart';
import 'package:paxi_commerce/features/payments/domain/payment_models.dart';

void main() {
  group('Trusted provider payment links', () {
    test('accepts Flutterwave production and exact observed sandbox hosts', () {
      for (final link in [
        'https://checkout.flutterwave.com/pay/test',
        'https://checkout-v2.dev-flutterwave.com/pay/test',
      ]) {
        expect(isTrustedPaymentLink(link, provider: 'flutterwave'), isTrue);
      }
    });

    test('rejects sandbox lookalikes, credentials, ports and other providers', () {
      for (final link in [
        'http://checkout-v2.dev-flutterwave.com/pay/test',
        'https://checkout-v2.dev-flutterwave.com:8443/pay/test',
        'https://user@checkout-v2.dev-flutterwave.com/pay/test',
        'https://checkout-v2.dev-flutterwave.com.attacker.test/pay/test',
        'https://attacker.checkout-v2.dev-flutterwave.com/pay/test',
        'https://other.dev-flutterwave.com/pay/test',
        'https://dev-flutterwave.com/pay/test',
      ]) {
        expect(isTrustedPaymentLink(link, provider: 'flutterwave'), isFalse);
      }
      const sandboxLink = 'https://checkout-v2.dev-flutterwave.com/pay/test';
      expect(isTrustedPaymentLink(sandboxLink, provider: 'paystack'), isFalse);
      expect(isTrustedPaymentLink(sandboxLink), isFalse);
    });
  });
}
