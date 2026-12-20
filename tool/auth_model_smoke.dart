import '../lib/features/auth/domain/auth_models.dart';

void main() {
  const details = RegistrationDetails(
    fullName: 'Ada Commerce',
    phoneNumber: '+2348012345678',
    email: 'ada@gmail.com',
    username: 'ada_store',
  );
  final metadata = details.toMetadata();
  assert(metadata['full_name'] == 'Ada Commerce');
  assert(metadata['phone_number'] == '+2348012345678');
  assert(metadata['username'] == 'ada_store');
  print('auth model smoke test passed');
}
