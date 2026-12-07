import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'merchant_providers.dart';

class FulfilmentSettingsPage extends ConsumerStatefulWidget {
  const FulfilmentSettingsPage({super.key});

  @override
  ConsumerState<FulfilmentSettingsPage> createState() =>
      _FulfilmentSettingsPageState();
}

class _FulfilmentSettingsPageState
    extends ConsumerState<FulfilmentSettingsPage> {
  bool _delivery = true;
  bool _pickup = true;
  bool _loading = false;
  bool _initialized = false;
  final _deliveryTerms = TextEditingController();
  final _pickupInstructions = TextEditingController();
  final _deliveryFee = TextEditingController(text: '0');

  @override
  void dispose() {
    _deliveryTerms.dispose();
    _pickupInstructions.dispose();
    _deliveryFee.dispose();
    super.dispose();
  }

  Future<void> _save(String merchantId) async {
    if (!_delivery && !_pickup) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enable delivery or pickup before saving.')),
      );
      return;
    }
    final parsedFee = int.tryParse(_deliveryFee.text.trim());
    if (parsedFee == null || parsedFee < 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a valid delivery fee in NGN.')),
      );
      return;
    }
    setState(() => _loading = true);
    try {
      final feeNaira = parsedFee;
      await ref.read(merchantRepositoryProvider).updateFulfilmentSettings(
            merchantId: merchantId,
            deliveryEnabled: _delivery,
            pickupEnabled: _pickup,
            deliveryTerms: _deliveryTerms.text.trim(),
            pickupInstructions: _pickupInstructions.text.trim(),
            defaultDeliveryFeeKobo: feeNaira * 100,
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Fulfilment settings saved.')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final merchant = ref.watch(myMerchantProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Delivery and pickup')),
      body: merchant.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'We could not load your store just now. Please try again in a moment.',
              textAlign: TextAlign.center,
            ),
          ),
        ),
        data: (profile) {
          if (profile == null) {
            return const Center(child: Text('Create a merchant profile first.'));
          }
          if (!_initialized) {
            _initialized = true;
            _delivery = profile.deliveryEnabled;
            _pickup = profile.pickupEnabled;
            _deliveryTerms.text = profile.deliveryTerms;
            _pickupInstructions.text = profile.pickupInstructions;
            _deliveryFee.text =
                (profile.defaultDeliveryFeeKobo / 100).toStringAsFixed(0);
          }
          return ListView(
            padding: const EdgeInsets.all(24),
            children: [
              const Text(
                'Tell customers how this business fulfils orders. These terms appear before checkout.',
              ),
              SwitchListTile(
                title: const Text('Offer delivery'),
                value: _delivery,
                onChanged: (value) => setState(() => _delivery = value),
              ),
              if (_delivery) ...[
                _field(_deliveryFee, 'Default delivery fee in NGN'),
                _field(_deliveryTerms, 'Delivery terms', maxLines: 3),
              ],
              SwitchListTile(
                title: const Text('Offer pickup'),
                value: _pickup,
                onChanged: (value) => setState(() => _pickup = value),
              ),
              if (_pickup)
                _field(_pickupInstructions, 'Pickup instructions', maxLines: 3),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: _loading ? null : () => _save(profile.merchantId),
                child: Text(_loading ? 'Saving...' : 'Save fulfilment settings'),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _field(TextEditingController controller, String label, {int? maxLines}) {
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: TextField(
        controller: controller,
        maxLines: maxLines ?? 1,
        keyboardType:
            label.contains('fee') ? TextInputType.number : TextInputType.text,
        decoration: InputDecoration(labelText: label),
      ),
    );
  }
}
