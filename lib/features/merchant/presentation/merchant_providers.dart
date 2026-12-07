import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/services/network_resilience.dart';
import '../../auth/presentation/auth_providers.dart';
import '../data/merchant_repository.dart';
import '../domain/merchant_models.dart';

final merchantRepositoryProvider = Provider<MerchantRepository>((ref) {
  return MerchantRepository(ref.watch(supabaseClientProvider));
});

final myMerchantProvider = FutureProvider<MerchantProfile?>((ref) {
  return withRetry(
    () => ref.watch(merchantRepositoryProvider).getMyMerchant(),
  );
});

final merchantControllerProvider =
    NotifierProvider<MerchantController, MerchantControllerState>(
      MerchantController.new,
    );

class MerchantControllerState {
  const MerchantControllerState({this.isLoading = false, this.errorMessage});

  final bool isLoading;
  final String? errorMessage;
}

class MerchantController extends Notifier<MerchantControllerState> {
  late final MerchantRepository _repository;

  @override
  MerchantControllerState build() {
    _repository = ref.watch(merchantRepositoryProvider);
    return const MerchantControllerState();
  }

  Future<MerchantProfile?> createMerchant({
    required String businessName,
    required String displayName,
    required MerchantCategory category,
    required String businessPhone,
    required String businessAddress,
    required String stateName,
    required String lga,
  }) async {
    state = const MerchantControllerState(isLoading: true);
    try {
      final merchant = await _repository.createMerchant(
        businessName: businessName,
        displayName: displayName,
        category: category,
        businessPhone: businessPhone,
        businessAddress: businessAddress,
        state: stateName,
        lga: lga,
      );
      state = const MerchantControllerState();
      ref.invalidate(myMerchantProvider);
      return merchant;
    } on PostgrestException catch (error) {
      state = MerchantControllerState(
        errorMessage: friendlyNetworkError(
          error,
          fallback: 'We could not save your merchant profile. Please try again.',
        ),
      );
      return null;
    } catch (_) {
      state = const MerchantControllerState(
        errorMessage: 'We could not save your merchant profile.',
      );
      return null;
    }
  }

  Future<bool> submitKyc({
    required String merchantId,
    required KycSubmission submission,
  }) async {
    state = const MerchantControllerState(isLoading: true);
    try {
      // The KYC route accepts a merchantId query parameter, so never trust it
      // on its own. myMerchantProvider is already scoped to the signed-in
      // owner by MerchantRepository.getMyMerchant(). Backend RLS remains the
      // authoritative boundary.
      final ownedMerchant = await ref.read(myMerchantProvider.future);
      if (ownedMerchant == null || ownedMerchant.merchantId != merchantId) {
        state = const MerchantControllerState(
          errorMessage:
              'You can only submit verification for your own store.',
        );
        return false;
      }
      await _repository.submitKyc(
        merchantId: merchantId,
        submission: submission,
      );
      state = const MerchantControllerState();
      ref.invalidate(myMerchantProvider);
      return true;
    } on PostgrestException catch (error) {
      state = MerchantControllerState(
        errorMessage: friendlyNetworkError(
          error,
          fallback:
              'We could not submit your verification application. Please try again.',
        ),
      );
      return false;
    } catch (_) {
      state = const MerchantControllerState(
        errorMessage: 'We could not submit your verification application.',
      );
      return false;
    }
  }
}
