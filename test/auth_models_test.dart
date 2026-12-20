import 'package:flutter_test/flutter_test.dart';

import 'package:paxi_commerce/features/auth/domain/auth_models.dart';

void main() {
  test('registration details map the account identity fields to metadata', () {
    const details = RegistrationDetails(
      fullName: 'Ada Commerce',
      phoneNumber: '+2348012345678',
      email: 'ada@gmail.com',
      username: 'ada_store',
    );

    expect(details.toMetadata(), {
      'full_name': 'Ada Commerce',
      'phone_number': '+2348012345678',
      'username': 'ada_store',
    });
  });
}
