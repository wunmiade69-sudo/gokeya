import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../domain/merchant_models.dart';
import 'merchant_providers.dart';

class MerchantProfilePage extends ConsumerStatefulWidget {
  const MerchantProfilePage({super.key});

  @override
  ConsumerState<MerchantProfilePage> createState() =>
      _MerchantProfilePageState();
}

class _MerchantProfilePageState extends ConsumerState<MerchantProfilePage> {
  final _formKey = GlobalKey<FormState>();
  final _businessName = TextEditingController();
  final _displayName = TextEditingController();
  final _phone = TextEditingController();
  final _address = TextEditingController();
  final _state = TextEditingController();
  final _lga = TextEditingController();
  MerchantCategory _category = MerchantCategory.mixedRetail;

  @override
  void dispose() {
    for (final controller in [
      _businessName,
      _displayName,
      _phone,
      _address,
      _state,
      _lga,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final merchant = await ref
        .read(merchantControllerProvider.notifier)
        .createMerchant(
          businessName: _businessName.text,
          displayName: _displayName.text,
          category: _category,
          businessPhone: _phone.text,
          businessAddress: _address.text,
          stateName: _state.text,
          lga: _lga.text,
        );
    if (!mounted || merchant == null) return;
    context.go('/merchant/kyc?merchantId=${merchant.merchantId}');
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(merchantControllerProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Merchant profile')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Text(
              'Tell us about your business',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            const Text(
              'You will complete manual verification before you can sell.',
            ),
            const SizedBox(height: 24),
            _field(_businessName, 'Business name'),
            _field(_displayName, 'Store display name'),
            DropdownButtonFormField<MerchantCategory>(
              value: _category,
              decoration: const InputDecoration(labelText: 'Business category'),
              items: MerchantCategory.values
                  .map(
                    (item) =>
                        DropdownMenuItem(value: item, child: Text(item.label)),
                  )
                  .toList(),
              onChanged: (value) =>
                  setState(() => _category = value ?? _category),
            ),
            const SizedBox(height: 14),
            _field(_phone, 'Business phone', keyboard: TextInputType.phone),
            _field(_address, 'Business address', maxLines: 2),
            _field(_state, 'State'),
            _field(_lga, 'Local Government Area'),
            if (state.errorMessage != null) _error(state.errorMessage!),
            const SizedBox(height: 8),
            ElevatedButton(
              onPressed: state.isLoading ? null : _save,
              child: const Text('Continue to verification'),
            ),
          ],
        ),
      ),
    );
  }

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
        validator: (value) =>
            value == null || value.trim().isEmpty ? 'Enter $label.' : null,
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
