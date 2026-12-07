import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/services/network_resilience.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/auth_widgets.dart';

const String paxiSupportEmail = 'paxisupport@gmail.com';

class SupportPage extends StatefulWidget {
  const SupportPage({super.key});

  @override
  State<SupportPage> createState() => _SupportPageState();
}

class _SupportPageState extends State<SupportPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _reference = TextEditingController();
  final _subject = TextEditingController();
  final _message = TextEditingController();
  String _category = 'order';
  bool _sending = false;

  static const _categories = [
    ('order', 'Order help'),
    ('payment', 'Payment or checkout'),
    ('refund', 'Refund'),
    ('account', 'Account and login'),
    ('merchant', 'Merchant question'),
    ('technical', 'Technical problem'),
    ('general', 'General'),
  ];

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _reference.dispose();
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _sending = true);
    try {
      await SupabaseSupport.submit(
        name: _name.text.trim(),
        email: _email.text.trim(),
        category: _category,
        subject: _subject.text.trim(),
        message: _message.text.trim(),
        orderReference: _reference.text.trim(),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Your message has been sent to GOKEYA support.')),
      );
      _subject.clear();
      _message.clear();
      _reference.clear();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            friendlyNetworkError(
              error,
              fallback:
                  'We could not send your message just now. Please try again in a moment.',
            ),
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Help & support')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: PaxiEntrance(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [AppTheme.softLavender, Color(0xFFFAF8FF)],
                    ),
                    borderRadius: BorderRadius.circular(22),
                  ),
                  child: Column(
                    children: [
                      const Icon(Icons.support_agent, size: 52, color: AppTheme.primary),
                      const SizedBox(height: 14),
                      Text('GOKEYA customer care', style: Theme.of(context).textTheme.titleLarge),
                      const SizedBox(height: 8),
                      const Text(
                        'Need help with an order, payment or your account? Contact our support team.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Color(0xFF6B6480), fontSize: 13),
                      ),
                      const SizedBox(height: 18),
                      OutlinedButton.icon(
                        onPressed: () => launchUrl(
                          Uri.parse('mailto:$paxiSupportEmail?subject=GOKEYA%20support%20request'),
                          mode: LaunchMode.externalApplication,
                        ),
                        icon: const Icon(Icons.mail_outline),
                        label: const Text(paxiSupportEmail),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text('Send a secure message', style: Theme.of(context).textTheme.titleMedium),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _name,
                            decoration: const InputDecoration(labelText: 'Your name'),
                            validator: (v) => (v ?? '').trim().isEmpty ? 'Enter your name.' : null,
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _email,
                            keyboardType: TextInputType.emailAddress,
                            decoration: const InputDecoration(labelText: 'Email address'),
                            validator: (v) => (v ?? '').contains('@') ? null : 'Enter a valid email.',
                          ),
                          const SizedBox(height: 12),
                          DropdownButtonFormField<String>(
                            value: _category,
                            decoration: const InputDecoration(labelText: 'Category'),
                            items: _categories
                                .map((c) => DropdownMenuItem(value: c.$1, child: Text(c.$2)))
                                .toList(),
                            onChanged: (v) => setState(() => _category = v ?? 'general'),
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _reference,
                            decoration: const InputDecoration(
                              labelText: 'Order reference (optional)',
                              hintText: 'PAXI-...',
                            ),
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _subject,
                            decoration: const InputDecoration(labelText: 'Subject'),
                            validator: (v) => (v ?? '').trim().isEmpty ? 'Enter a subject.' : null,
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _message,
                            maxLines: 5,
                            decoration: const InputDecoration(labelText: 'How can we help?'),
                            validator: (v) => (v ?? '').trim().isEmpty ? 'Tell us how we can help.' : null,
                          ),
                          const SizedBox(height: 18),
                          PaxiButton(
                            label: 'Send message',
                            isLoading: _sending,
                            onPressed: _submit,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Quick help', style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: 10),
                        _tip('Tracking an order',
                            'Use the order reference and the phone number used at checkout on the Track Order page.'),
                        _tip('Payment confirmation',
                            'Orders are confirmed only after GOKEYA independently verifies payment with Flutterwave.'),
                        _tip('Account access',
                            'Use Forgot password on the sign-in screen, or email paxisupport@gmail.com.'),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _tip(String title, String body) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontFamily: 'Plus Jakarta Sans', fontWeight: FontWeight.w700, fontSize: 13)),
            const SizedBox(height: 4),
            Text(body, style: const TextStyle(fontSize: 12, color: Color(0xFF6B6480), height: 1.5)),
          ],
        ),
      );
}

/// Backend submission helper using the existing Supabase backend.
class SupabaseSupport {
  SupabaseSupport._();

  static Future<void> submit({
    required String name,
    required String email,
    required String category,
    required String subject,
    required String message,
    String? orderReference,
  }) async {
    await withRetry(
      () => Supabase.instance.client.from('support_tickets').insert({
        'user_id': Supabase.instance.client.auth.currentUser?.id,
        'customer_name': name,
        'customer_email': email.toLowerCase(),
        'category': category,
        'subject': subject,
        'message': message,
        'order_reference': orderReference?.isEmpty ?? true ? null : orderReference,
      }),
    );
  }
}
