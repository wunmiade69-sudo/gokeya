import 'package:flutter_test/flutter_test.dart';

import 'package:paxi_commerce/features/auth/domain/auth_models.dart';

void main() {
  group('AuthValidators.username', () {
    test('accepts valid usernames', () {
      expect(AuthValidators.username('paxi_customer'), isNull);
      expect(AuthValidators.username('ade_shops'), isNull);
      expect(AuthValidators.username('purplemarket25'), isNull);
    });

    test('rejects short, long and invalid characters', () {
      expect(AuthValidators.username('ab'), isNotNull);
      expect(AuthValidators.username('a' * 25), isNotNull);
      expect(AuthValidators.username('Bad User'), isNotNull);
      expect(AuthValidators.username('user-name'), isNotNull);
      expect(AuthValidators.username(''), isNotNull);
    });

    test('rejects reserved usernames case-insensitively', () {
      expect(AuthValidators.username('Admin'), isNotNull);
      expect(AuthValidators.username('PAXI'), isNotNull);
      expect(AuthValidators.username('support'), isNotNull);
    });

    test('rejects newly reserved GOKEYA brand names', () {
      expect(AuthValidators.username('GOKEYA'), isNotNull);
      expect(AuthValidators.username('goke'), isNotNull);
    });
  });

  group('AuthValidators.email', () {
    test('accepts valid email and rejects invalid', () {
      expect(AuthValidators.email('ada@example.com'), isNull);
      expect(AuthValidators.email('ada@example'), isNotNull);
      expect(AuthValidators.email(''), isNotNull);
    });
  });

  group('AuthValidators.password', () {
    test('enforces minimum length and confirmation match', () {
      expect(AuthValidators.password('secret1'), isNull);
      expect(AuthValidators.password('short'), isNotNull);
      expect(AuthValidators.password('secret1', confirm: 'secret1'), isNull);
      expect(AuthValidators.password('secret1', confirm: 'secret2'), isNotNull);
    });
  });

  group('RegistrationDetails', () {
    test('maps metadata with trimmed values', () {
      const details = RegistrationDetails(
        fullName: '  Ada Okafor ',
        phoneNumber: '+2348012345678',
        email: 'ADA@example.com',
        username: 'Ada_Shop',
        password: 'secret1',
      );
      expect(details.toMetadata(), {
        'full_name': 'Ada Okafor',
        'phone_number': '+2348012345678',
        'username': 'ada_shop',
      });
    });
  });
}
