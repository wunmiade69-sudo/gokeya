// Required DB tables (existing): merchants, products, kyc_cases.
// No migrations are applied by this file.
// Step state comes from the signed-in owner's merchant row, product count and
// verification status — no fabricated progress.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';
import '../../auth/presentation/auth_providers.dart';
import '../../storefront/presentation/storefront_page.dart';
import '../domain/merchant_models.dart';
import 'merchant_products_page.dart';
import 'merchant_providers.dart';

class OnboardingStatus {
  const OnboardingStatus({
    required this.merchant,
    required this.hasProduct,
    required this.storeSlug,
  });

  final MerchantProfile merchant;
  final bool hasProduct;
  final String? storeSlug;

  bool get profileComplete => merchant.businessName.trim().isNotEmpty;
  bool get fulfilmentReady => merchant.deliveryEnabled || merchant.pickupEnabled;
  bool get kycSubmitted => merchant.verificationStatus != VerificationStatus.draft;
  bool get approved => merchant.verificationStatus == VerificationStatus.approved;
  bool get storeLive => approved && storeSlug != null && storeSlug!.isNotEmpty;

  int get completed => [
    profileComplete,
    hasProduct,
    fulfilmentReady,
    kycSubmitted,
    storeLive,
  ].where((done) => done).length;
}

final onboardingStatusProvider =
    FutureProvider.autoDispose<OnboardingStatus?>((ref) async {
      final merchant = await ref.watch(myMerchantProvider.future);
      if (merchant == null) return null;
      final client = ref.watch(supabaseClientProvider);
      final merchantId = merchant.merchantId;
      final products = await client
          .from('products')
          .select('product_id')
          .eq('merchant_id', merchantId)
          .limit(1);
      String? slug;
      try {
        final row = await client
            .from('merchants')
            .select('store_slug')
            .eq('merchant_id', merchantId)
            .maybeSingle();
        slug = row?['store_slug'] as String?;
      } on PostgrestException {
        slug = null;
      }
      return OnboardingStatus(
        merchant: merchant,
        hasProduct: products.isNotEmpty,
        storeSlug: slug,
      );
    });

String verificationLabel(VerificationStatus status) => switch (status) {
  VerificationStatus.draft => 'Not submitted',
  VerificationStatus.submitted => 'Submitted',
  VerificationStatus.needsMoreInformation => 'More information needed',
  VerificationStatus.underReview => 'Under review',
  VerificationStatus.approved => 'Approved',
  VerificationStatus.rejected => 'Rejected',
  VerificationStatus.suspended => 'Suspended',
  VerificationStatus.expired => 'Expired',
};

class MerchantOnboardingPage extends ConsumerWidget {
  const MerchantOnboardingPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(onboardingStatusProvider);
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.refresh(onboardingStatusProvider.future),
          child: status.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (_, __) => ListView(
              children: [
                const SizedBox(height: 140),
                Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(
                      'We could not load your application just now. Please try again in a moment.',
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
              ],
            ),
            data: (data) {
              if (data == null) {
                return ListView(
                  children: [
                    const SizedBox(height: 140),
                    const _Message(
                      icon: Icons.storefront_outlined,
                      title: 'Start with your store',
                      message: 'Create a merchant profile before onboarding.',
                      actionLabel: 'Create profile',
                      route: '/merchant/profile',
                    ),
                  ],
                );
              }
              final steps = _steps(context, data);
              final progress = data.completed / steps.length;
              return ListView(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 36),
                children: [
                  PaxiEntrance(
                    child: _ProgressHeader(
                      businessName: data.merchant.businessName,
                      verification: verificationLabel(data.merchant.verificationStatus),
                      progress: progress,
                      completed: data.completed,
                      total: steps.length,
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    'Your setup checklist',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 10),
                  ...List.generate(steps.length, (index) {
                    final step = steps[index];
                    return PaxiEntrance(
                      delay: index * 90,
                      child: _StepCard(step: step, index: index + 1),
                    );
                  }),
                  const SizedBox(height: 24),
                  const _HelpCard(),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  List<_OnboardingStep> _steps(BuildContext context, OnboardingStatus data) {
    final merchantId = data.merchant.merchantId;
    return [
      _OnboardingStep(
        title: 'Create your merchant profile',
        subtitle: 'Business name, category and location are saved.',
        done: data.profileComplete,
        icon: Icons.storefront_outlined,
        actionLabel: data.profileComplete ? null : 'Set up profile',
        onAction: () => context.go('/merchant/profile'),
      ),
      _OnboardingStep(
        title: 'Add your first product',
        subtitle: 'Products appear in your storefront once verified.',
        done: data.hasProduct,
        icon: Icons.inventory_2_outlined,
        actionLabel: data.hasProduct ? null : 'Add product',
        onAction: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => const MerchantProductsPage()),
        ),
      ),
      _OnboardingStep(
        title: 'Choose delivery and pickup',
        subtitle: 'Set fees, terms and pickup instructions.',
        done: data.fulfilmentReady,
        icon: Icons.local_shipping_outlined,
        actionLabel: data.fulfilmentReady ? null : 'Set fulfilment',
        onAction: () => context.go('/merchant/fulfilment'),
      ),
      _OnboardingStep(
        title: 'Submit verification (KYC)',
        subtitle: 'Manual review is required before you can sell.',
        done: data.kycSubmitted,
        icon: Icons.verified_user_outlined,
        actionLabel: data.kycSubmitted ? null : 'Submit KYC',
        onAction: () => context.go('/merchant/kyc?merchantId=$merchantId'),
        note: 'Current status: ${verificationLabel(data.merchant.verificationStatus)}',
      ),
      _OnboardingStep(
        title: 'Go live',
        subtitle: 'Approved stores get a public storefront link.',
        done: data.storeLive,
        icon: Icons.language,
        actionLabel: data.approved && data.storeSlug != null
            ? 'View storefront'
            : null,
        onAction: data.storeSlug == null
            ? null
            : () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => StorefrontPage(slug: data.storeSlug!),
                  ),
                ),
        note: data.approved
            ? null
            : 'Waiting for manual approval of your verification.',
      ),
    ];
  }
}

class _OnboardingStep {
  const _OnboardingStep({
    required this.title,
    required this.subtitle,
    required this.done,
    required this.icon,
    this.actionLabel,
    this.onAction,
    this.note,
  });

  final String title;
  final String subtitle;
  final bool done;
  final IconData icon;
  final String? actionLabel;
  final VoidCallback? onAction;
  final String? note;
}

class _ProgressHeader extends StatelessWidget {
  const _ProgressHeader({
    required this.businessName,
    required this.verification,
    required this.progress,
    required this.completed,
    required this.total,
  });

  final String businessName;
  final String verification;
  final double progress;
  final int completed;
  final int total;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppTheme.primaryDeep, AppTheme.primary, AppTheme.primaryLight],
        ),
        borderRadius: BorderRadius.all(Radius.circular(26)),
      ),
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
            ),
            child: const PaxiLogo(compact: true),
          ),
          const SizedBox(height: 24),
          Text(
            businessName.isEmpty ? 'Your store' : businessName,
            style: const TextStyle(
              fontFamily: 'Plus Jakarta Sans',
              fontSize: 22,
              fontWeight: FontWeight.w800,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Verification: $verification',
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Colors.white70,
            ),
          ),
          const SizedBox(height: 22),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                '$completed of $total steps complete',
                style: const TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: Colors.white,
                ),
              ),
              Text(
                '${(progress * 100).round()}%',
                style: const TextStyle(
                  fontFamily: 'Plus Jakarta Sans',
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 8,
              backgroundColor: Colors.white.withOpacity(0.24),
              valueColor: const AlwaysStoppedAnimation<Color>(Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}

class _StepCard extends StatelessWidget {
  const _StepCard({required this.step, required this.index});

  final _OnboardingStep step;
  final int index;

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: AppTheme.base,
      curve: AppTheme.easing,
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: step.done ? AppTheme.primaryLight : AppTheme.softLavender,
        ),
      ),
      padding: const EdgeInsets.all(16),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: step.done ? AppTheme.primary : AppTheme.softLavender,
              shape: BoxShape.circle,
            ),
            child: Icon(
              step.done ? Icons.check_rounded : step.icon,
              color: step.done ? Colors.white : AppTheme.primary,
              size: 20,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$index. ${step.title}',
                  style: const TextStyle(
                    fontFamily: 'Plus Jakarta Sans',
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  step.subtitle,
                  style: const TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 12,
                    color: Color(0xFF6B6480),
                  ),
                ),
                if (step.note != null) ...[
                  const SizedBox(height: 6),
                  Text(
                    step.note!,
                    style: const TextStyle(
                      fontFamily: 'Inter',
                      fontSize: 11,
                      color: AppTheme.primary,
                    ),
                  ),
                ],
                if (step.actionLabel != null && step.onAction != null) ...[
                  const SizedBox(height: 10),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: PaxiButton(
                      label: step.actionLabel!,
                      onPressed: step.onAction,
                      outlined: true,
                      icon: const Icon(Icons.arrow_forward, size: 16),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _HelpCard extends StatelessWidget {
  const _HelpCard();

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Need help with verification?',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 6),
          const Text(
            'Our support team can clarify document requirements and review status.',
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Color(0xFF6B6480),
            ),
          ),
          const SizedBox(height: 14),
          Align(
            alignment: Alignment.centerLeft,
            child: PaxiButton(
              label: 'Contact support',
              onPressed: () => context.go('/support'),
              icon: const Icon(Icons.support_agent_outlined, size: 18),
            ),
          ),
        ],
      ),
    ),
  );
}

class _Message extends StatelessWidget {
  const _Message({
    required this.icon,
    required this.title,
    required this.message,
    required this.actionLabel,
    required this.route,
  });

  final IconData icon;
  final String title;
  final String message;
  final String actionLabel;
  final String route;

  @override
  Widget build(BuildContext context) => PaxiEntrance(
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 32),
      child: Column(
        children: [
          Icon(icon, size: 42, color: AppTheme.primaryLight),
          const SizedBox(height: 14),
          Text(title, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              color: Color(0xFF6B6480),
            ),
          ),
          const SizedBox(height: 18),
          PaxiButton(
            label: actionLabel,
            onPressed: () => context.go(route),
          ),
        ],
      ),
    ),
  );
}
