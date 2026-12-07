import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../domain/merchant_models.dart';
import 'merchant_providers.dart';

class MerchantKycPage extends ConsumerStatefulWidget {
  const MerchantKycPage({required this.merchantId, super.key});

  final String merchantId;

  @override
  ConsumerState<MerchantKycPage> createState() => _MerchantKycPageState();
}

class _MerchantKycPageState extends ConsumerState<MerchantKycPage> {
  final _formKey = GlobalKey<FormState>();
  final _fullName = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _nin = TextEditingController();
  final _identityType = TextEditingController(text: 'NIN');
  final _identityReference = TextEditingController();
  final _residentialAddress = TextEditingController();
  final _motive = TextEditingController();
  final _productSource = TextEditingController();
  final _sourceDetails = TextEditingController();
  final _shippingPlan = TextEditingController();
  final _fulfilmentTime = TextEditingController();
  final _returnsPlan = TextEditingController();

  @override
  void dispose() {
    for (final controller in [
      _fullName,
      _phone,
      _email,
      _nin,
      _identityType,
      _identityReference,
      _residentialAddress,
      _motive,
      _productSource,
      _sourceDetails,
      _shippingPlan,
      _fulfilmentTime,
      _returnsPlan,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final submitted = await ref
        .read(merchantControllerProvider.notifier)
        .submitKyc(
          merchantId: widget.merchantId,
          submission: KycSubmission(
            fullName: _fullName.text,
            phoneNumber: _phone.text,
            email: _email.text,
            nin: _nin.text,
            identityType: _identityType.text,
            identityReference: _identityReference.text,
            residentialAddress: _residentialAddress.text,
            businessMotive: _motive.text,
            productSource: _productSource.text,
            sourceDetails: _sourceDetails.text,
            shippingPlan: _shippingPlan.text,
            fulfilmentTime: _fulfilmentTime.text,
            returnsPlan: _returnsPlan.text,
          ),
        );
    if (!mounted || !submitted) return;
    context.go('/merchant/dashboard');
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Verification submitted for manual review.'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(merchantControllerProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Manual verification')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              'Verify your business',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            const Text(
              'Your information is reviewed by an authorized GOKEYA reviewer before you can sell.',
            ),
            const SizedBox(height: 20),
            _section('Identity and contact'),
            _field(_fullName, 'Full legal name'),
            _field(_phone, 'Phone number', keyboard: TextInputType.phone),
            _field(_email, 'Gmail/email', keyboard: TextInputType.emailAddress),
            _field(
              _nin,
              'NIN or approved identity number',
              keyboard: TextInputType.number,
            ),
            _field(_identityType, 'Identity type'),
            _field(_identityReference, 'Identity evidence reference'),
            _field(_residentialAddress, 'Residential address', maxLines: 2),
            _section('Business safety questions'),
            _field(_motive, 'What is your business motive?', maxLines: 3),
            _field(
              _productSource,
              'Where do you get your products?',
              maxLines: 3,
            ),
            _field(
              _sourceDetails,
              'Explain your sourcing, ownership, manufacturing, import, or resale process.',
              maxLines: 4,
            ),
            _field(
              _shippingPlan,
              'How will products be packaged and shipped?',
              maxLines: 3,
            ),
            _field(_fulfilmentTime, 'Expected fulfilment time'),
            _field(
              _returnsPlan,
              'How will returns and complaints be handled?',
              maxLines: 3,
            ),
            if (state.errorMessage != null) _error(state.errorMessage!),
            const SizedBox(height: 8),
            ElevatedButton(
              onPressed: state.isLoading ? null : _submit,
              child: const Text('Submit for manual review'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _section(String label) => Padding(
    padding: const EdgeInsets.only(top: 16, bottom: 12),
    child: Text(label, style: Theme.of(context).textTheme.titleLarge),
  );

  Widget _field(
    TextEditingController controller,
    String label, {
    TextInputType? keyboard,
    int? maxLines,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: TextFormField(
        controller: controller,
        keyboardType: keyboard,
        maxLines: maxLines ?? 1,
        decoration: InputDecoration(labelText: label),
        validator: (value) => value == null || value.trim().isEmpty
            ? 'Enter this information.'
            : null,
      ),
    );
  }

  Widget _error(String message) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Text(
      message,
      style: TextStyle(color: Theme.of(context).colorScheme.error),
    ),
  );
}
