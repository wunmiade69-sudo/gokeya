import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/presentation/auth_providers.dart';

class OrderLookupPage extends ConsumerStatefulWidget {
  const OrderLookupPage({super.key});

  @override
  ConsumerState<OrderLookupPage> createState() => _OrderLookupPageState();
}

class _OrderLookupPageState extends ConsumerState<OrderLookupPage> {
  final _reference = TextEditingController();
  final _phone = TextEditingController();
  bool _loading = false;
  String? _error;
  Map<String, dynamic>? _order;

  @override
  void dispose() {
    _reference.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    if (_reference.text.trim().isEmpty || _phone.text.trim().isEmpty) return;
    setState(() { _loading = true; _error = null; _order = null; });
    try {
      final response = await ref.read(supabaseClientProvider).rpc(
        'lookup_public_order',
        params: {
          'p_public_reference': _reference.text.trim(),
          'p_customer_phone': _phone.text.trim(),
        },
      );
      if (!mounted) return;
      if (response == null) {
        setState(() => _error = 'We could not find an order with those details.');
      } else {
        setState(() => _order = Map<String, dynamic>.from(response as Map));
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'We could not find an order with those details.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    return Scaffold(
      appBar: AppBar(title: const Text('Track an order')),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text('Order lookup', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text('Enter the GOKEYA order reference and the phone number used at checkout.'),
          const SizedBox(height: 20),
          TextField(controller: _reference, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Order reference', hintText: 'PAXI-...')),
          const SizedBox(height: 12),
          TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Customer phone number')),
          const SizedBox(height: 16),
          ElevatedButton(onPressed: _loading ? null : _lookup, child: Text(_loading ? 'Looking up...' : 'Find order')),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 16), child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
          if (order != null) ...[
            const SizedBox(height: 24),
            Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${order['public_reference']}', style: Theme.of(context).textTheme.titleLarge), Text('${order['merchant_name']} · ${order['fulfilment_method']}'), const SizedBox(height: 8), Chip(label: Text('${order['status']}')), Text('Total: ₦${((int.tryParse('${order['total_kobo']}') ?? 0) / 100).toStringAsFixed(2)}'), const SizedBox(height: 12), ...((order['items'] as List?) ?? const []).map((item) { final line = Map<String, dynamic>.from(item as Map); return Text('${line['quantity']} × ${line['product_name']}'); })])),),
            const SizedBox(height: 12),
            Text('Status history', style: Theme.of(context).textTheme.titleMedium),
            ...((order['events'] as List?) ?? const []).map((item) { final event = Map<String, dynamic>.from(item as Map); return ListTile(leading: const Icon(Icons.check_circle_outline), title: Text('${event['next_status']}'), subtitle: Text('${event['created_at']}')); }),
          ],
        ],
      ),
    );
  }
}
