import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../auth/presentation/auth_providers.dart';

/// One saved delivery address on the signed-in customer's account.
class SavedAddress {
  const SavedAddress({
    required this.addressId,
    required this.label,
    required this.fullName,
    required this.phone,
    required this.addressLine1,
    required this.addressLine2,
    required this.city,
    required this.state,
    required this.lga,
    required this.postalCode,
    required this.isDefault,
  });

  final String addressId;
  final String label;
  final String fullName;
  final String phone;
  final String addressLine1;
  final String addressLine2;
  final String city;
  final String state;
  final String lga;
  final String postalCode;
  final bool isDefault;

  String get summary {
    final parts = <String>[addressLine1];
    if (addressLine2.isNotEmpty) parts.add(addressLine2);
    if (city.isNotEmpty) parts.add(city);
    if (state.isNotEmpty) parts.add(state);
    if (lga.isNotEmpty) parts.add(lga);
    return parts.join(', ');
  }

  factory SavedAddress.fromMap(Map<String, dynamic> map) => SavedAddress(
        addressId: '${map['address_id'] ?? ''}',
        label: '${map['label'] ?? ''}'.trim().isEmpty
            ? 'Saved address'
            : '${map['label']}'.trim(),
        fullName: '${map['full_name'] ?? ''}'.trim(),
        phone: '${map['phone'] ?? ''}'.trim(),
        addressLine1: '${map['address_line1'] ?? ''}'.trim(),
        addressLine2: '${map['address_line2'] ?? ''}'.trim(),
        city: '${map['city'] ?? ''}'.trim(),
        state: '${map['state'] ?? ''}'.trim(),
        lga: '${map['lga'] ?? ''}'.trim(),
        postalCode: '${map['postal_code'] ?? ''}'.trim(),
        isDefault: map['is_default'] == true,
      );
}

/// Reads the signed-in customer's saved delivery addresses.
///
/// The database policy scopes every row to the signed-in customer, so no
/// other shopper's address can be read from the app.
final savedAddressesProvider =
    FutureProvider.autoDispose<List<SavedAddress>>((ref) async {
  final client = ref.watch(supabaseClientProvider);
  final uid = client.auth.currentUser?.id;
  if (uid == null) return const <SavedAddress>[];
  final rows = await client
      .from('customer_addresses')
      .select('*')
      .eq('user_id', uid)
      .order('is_default', ascending: false)
      .order('created_at', ascending: false);
  return (rows as List)
      .map((row) => SavedAddress.fromMap(Map<String, dynamic>.from(row as Map)))
      .toList();
});
