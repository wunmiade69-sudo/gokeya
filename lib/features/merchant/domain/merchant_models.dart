enum MerchantCategory {
  fashion,
  food,
  foodstuffs,
  drinks,
  beauty,
  electronics,
  services,
  mixedRetail,
}

enum VerificationStatus {
  draft,
  submitted,
  needsMoreInformation,
  underReview,
  approved,
  rejected,
  suspended,
  expired,
}

extension MerchantCategoryLabel on MerchantCategory {
  String get value => switch (this) {
    MerchantCategory.fashion => 'fashion',
    MerchantCategory.food => 'food',
    MerchantCategory.foodstuffs => 'foodstuffs',
    MerchantCategory.drinks => 'drinks',
    MerchantCategory.beauty => 'beauty',
    MerchantCategory.electronics => 'electronics',
    MerchantCategory.services => 'services',
    MerchantCategory.mixedRetail => 'mixed_retail',
  };

  String get label => switch (this) {
    MerchantCategory.fashion => 'Fashion',
    MerchantCategory.food => 'Food',
    MerchantCategory.foodstuffs => 'Foodstuffs',
    MerchantCategory.drinks => 'Drinks',
    MerchantCategory.beauty => 'Beauty',
    MerchantCategory.electronics => 'Electronics',
    MerchantCategory.services => 'Services',
    MerchantCategory.mixedRetail => 'Mixed retail',
  };
}

class MerchantProfile {
  const MerchantProfile({
    required this.merchantId,
    required this.ownerUserId,
    required this.businessName,
    required this.displayName,
    required this.category,
    required this.businessPhone,
    required this.businessAddress,
    required this.state,
    required this.lga,
    required this.verificationStatus,
    required this.deliveryEnabled,
    required this.pickupEnabled,
    required this.deliveryTerms,
    required this.pickupInstructions,
    required this.defaultDeliveryFeeKobo,
  });

  final String merchantId;
  final String ownerUserId;
  final String businessName;
  final String displayName;
  final MerchantCategory category;
  final String businessPhone;
  final String businessAddress;
  final String state;
  final String lga;
  final VerificationStatus verificationStatus;
  final bool deliveryEnabled;
  final bool pickupEnabled;
  final String deliveryTerms;
  final String pickupInstructions;
  final int defaultDeliveryFeeKobo;

  factory MerchantProfile.fromMap(Map<String, dynamic> map) {
    return MerchantProfile(
      merchantId: map['merchant_id'] as String,
      ownerUserId: map['owner_user_id'] as String,
      businessName: map['business_name'] as String? ?? '',
      displayName: map['display_name'] as String? ?? '',
      category: MerchantCategory.values.firstWhere(
        (item) => item.value == map['category'],
        orElse: () => MerchantCategory.mixedRetail,
      ),
      businessPhone: map['business_phone'] as String? ?? '',
      businessAddress: map['business_address'] as String? ?? '',
      state: map['state'] as String? ?? '',
      lga: map['lga'] as String? ?? '',
      verificationStatus: VerificationStatus.values.firstWhere(
        (item) =>
            item.name ==
            _statusName(map['verification_status'] as String? ?? 'draft'),
        orElse: () => VerificationStatus.draft,
      ),
      deliveryEnabled: map['delivery_enabled'] as bool? ?? true,
      pickupEnabled: map['pickup_enabled'] as bool? ?? true,
      deliveryTerms: map['delivery_terms'] as String? ?? '',
      pickupInstructions: map['pickup_instructions'] as String? ?? '',
      defaultDeliveryFeeKobo: int.tryParse('${map['default_delivery_fee_kobo']}') ?? 0,
    );
  }

  static String _statusName(String value) => value == 'needs_more_information'
      ? 'needsMoreInformation'
      : value == 'under_review'
      ? 'underReview'
      : value;
}

class KycSubmission {
  const KycSubmission({
    required this.fullName,
    required this.phoneNumber,
    required this.email,
    required this.nin,
    required this.identityType,
    required this.identityReference,
    required this.residentialAddress,
    required this.businessMotive,
    required this.productSource,
    required this.sourceDetails,
    required this.shippingPlan,
    required this.fulfilmentTime,
    required this.returnsPlan,
  });

  final String fullName;
  final String phoneNumber;
  final String email;
  final String nin;
  final String identityType;
  final String identityReference;
  final String residentialAddress;
  final String businessMotive;
  final String productSource;
  final String sourceDetails;
  final String shippingPlan;
  final String fulfilmentTime;
  final String returnsPlan;

  Map<String, dynamic> toMap(String merchantId) => {
    'merchant_id': merchantId,
    'full_name': fullName,
    'phone_number': phoneNumber,
    'email': email,
    'nin': nin,
    'identity_type': identityType,
    'identity_reference': identityReference,
    'residential_address': residentialAddress,
    'business_motive': businessMotive,
    'product_source': productSource,
    'source_details': sourceDetails,
    'shipping_plan': shippingPlan,
    'fulfilment_time': fulfilmentTime,
    'returns_plan': returnsPlan,
    'submitted_at': DateTime.now().toUtc().toIso8601String(),
  };
}
