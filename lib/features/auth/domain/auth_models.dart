/// Authentication domain models and client-side validation rules.
class RegistrationDetails {
  const RegistrationDetails({
    required this.fullName,
    required this.phoneNumber,
    required this.email,
    required this.username,
    required this.password,
  });

  final String fullName;
  final String phoneNumber;
  final String email;
  final String username;
  final String password;

  Map<String, dynamic> toMetadata() => {
        'full_name': fullName.trim(),
        'phone_number': phoneNumber.trim(),
        'username': username.trim().toLowerCase(),
  };
}
