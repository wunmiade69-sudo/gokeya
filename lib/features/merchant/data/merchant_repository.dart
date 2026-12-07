import 'package:supabase_flutter/supabase_flutter.dart';

import '../domain/merchant_models.dart';

class MerchantRepository {
  MerchantRepository(this._client);

  final SupabaseClient _client;

  Future<MerchantProfile?> getMyMerchant() async {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) return null;
    final row = await _client
        .from('merchants')
        .select()
        .eq('owner_user_id', userId)
        .maybeSingle();
    return row == null ? null : MerchantProfile.fromMap(row);
  }

  Future<MerchantProfile> createMerchant({
    required String businessName,
    required String displayName,
    required MerchantCategory category,
    required String businessPhone,
    required String businessAddress,
    required String state,
    required String lga,
  }) async {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) throw AuthException('You must be signed in.');
    final row = await _client
        .from('merchants')
        .insert({
          'owner_user_id': userId,
          'business_name': businessName.trim(),
          'display_name': displayName.trim(),
          'category': category.value,
          'business_phone': businessPhone.trim(),
          'business_address': businessAddress.trim(),
          'state': state.trim(),
          'lga': lga.trim(),
        })
        .select()
        .single();
    return MerchantProfile.fromMap(row);
  }

  Future<void> submitKyc({
    required String merchantId,
    required KycSubmission submission,
  }) async {
    // Additional client-side ownership check. RLS remains authoritative.
    final userId = _client.auth.currentUser?.id;
    if (userId == null) throw AuthException('You must be signed in.');

    await _client
        .from('kyc_cases')
        .upsert(submission.toMap(merchantId), onConflict: 'merchant_id');
    await _client
        .from('merchants')
        .update({
          'verification_status': 'submitted',
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        })
        .eq('merchant_id', merchantId)
        // A merchant id alone is not proof of ownership: scope the write to
        // the authenticated owner as well.
        .eq('owner_user_id', userId);
  }

  Future<void> updateFulfilmentSettings({
    required String merchantId,
    required bool deliveryEnabled,
    required bool pickupEnabled,
    required String deliveryTerms,
    required String pickupInstructions,
    required int defaultDeliveryFeeKobo,
  }) async {
    await _client.rpc(
      'merchant_update_fulfilment_settings',
      params: {
        'p_merchant_id': merchantId,
        'p_delivery_enabled': deliveryEnabled,
        'p_pickup_enabled': pickupEnabled,
        'p_delivery_terms': deliveryTerms,
        'p_pickup_instructions': pickupInstructions,
        'p_default_delivery_fee_kobo': defaultDeliveryFeeKobo,
      },
    );
  }
}
