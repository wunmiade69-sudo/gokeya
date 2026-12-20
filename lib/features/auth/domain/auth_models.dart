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
<<<<<<< HEAD
      };
=======
  };
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}

class AuthFailure implements Exception {
  const AuthFailure(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Shared, reusable validation used by registration, login and onboarding.
class AuthValidators {
  AuthValidators._();

  static const reservedUsernames = <String>{
    'admin', 'administrator', 'paxi', 'paxicommerce', 'support', 'help',
    'team', 'staff', 'root', 'system', 'null', 'me', 'you', 'api', 'www',
    'mail', 'info', 'sales', 'security', 'moderator', 'owner', 'test',
    'anonymous', 'gokeya', 'goke',
  };

  static final RegExp usernamePattern = RegExp(r'^[a-z0-9_]{3,24}$');
  static final RegExp emailPattern = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

  static String? username(String? value) {
    final v = (value ?? '').trim().toLowerCase();
    if (v.isEmpty) return 'Enter a username.';
    if (!usernamePattern.hasMatch(v)) {
      return 'Use 3–24 lowercase letters, numbers or underscores.';
    }
    if (reservedUsernames.contains(v)) return 'This username is reserved.';
    return null;
  }

  static String? email(String? value) {
    final v = (value ?? '').trim().toLowerCase();
    if (v.isEmpty) return 'Enter your email address.';
    if (!emailPattern.hasMatch(v)) return 'Enter a valid email address.';
    return null;
  }

  static String? password(String? value, {String? confirm}) {
    final v = value ?? '';
    if (v.isEmpty) return 'Enter a password.';
    if (v.length < 6) return 'Password must be at least 6 characters.';
    if (confirm != null && v != confirm) return 'Passwords do not match.';
    return null;
  }

  static String? requiredField(String? value, String label) {
    final v = (value ?? '').trim();
    return v.isEmpty ? 'Enter $label.' : null;
  }
}
