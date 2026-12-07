import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/theme/app_theme.dart';
import '../core/services/haptics_service.dart';
import '../core/widgets/app_shell.dart';
import '../core/widgets/auth_widgets.dart';
import '../features/admin/presentation/admin_dashboard_page.dart';
import '../features/auth/presentation/auth_providers.dart';
import '../features/auth/presentation/forgot_password_page.dart';
import '../features/auth/presentation/login_page.dart';
import '../features/auth/presentation/register_page.dart';
import '../features/auth/presentation/username_setup_page.dart';
import '../features/auth/presentation/verify_email_page.dart';
import '../features/catalog/presentation/category_browse_page.dart';
import '../features/customer/presentation/account_closed_page.dart';
import '../features/customer/presentation/account_page.dart';
import '../features/customer/presentation/customer_dashboard_page.dart';
import '../features/customer/presentation/customer_orders_page.dart';
import '../features/customer/presentation/wishlist_page.dart';
import '../features/merchant/presentation/fulfilment_settings_page.dart';
import '../features/merchant/presentation/merchant_dashboard_page.dart';
import '../features/merchant/presentation/merchant_finance_page.dart';
import '../features/merchant/presentation/merchant_inventory_page.dart';
import '../features/merchant/presentation/merchant_kyc_page.dart';
import '../features/merchant/presentation/merchant_onboarding_page.dart';
import '../features/merchant/presentation/merchant_orders_manage_page.dart';
import '../features/merchant/presentation/merchant_products_page.dart';
import '../features/merchant/presentation/merchant_profile_page.dart';
import '../features/orders/presentation/order_lookup_page.dart';
import '../features/payments/domain/payment_models.dart';
import '../features/payments/presentation/payment_receipt_page.dart';
import '../features/payments/presentation/payment_status_page.dart';
import '../features/splash/presentation/splash_page.dart';
import '../features/storefront/presentation/cart_action.dart';
import '../features/storefront/presentation/checkout_page.dart';
import '../features/storefront/presentation/storefront_page.dart';
import '../features/support/presentation/support_page.dart';

class PaxiCommerceApp extends ConsumerStatefulWidget {
  const PaxiCommerceApp({super.key});

  @override
  ConsumerState<PaxiCommerceApp> createState() => _PaxiCommerceAppState();
}

class _PaxiCommerceAppState extends ConsumerState<PaxiCommerceApp> {
  late final ProfileGate _profileGate;
  late final GoRouter _router;
  String? _merchantRoleCheckKey;

  @override
  void initState() {
    super.initState();

    // The gate reuses the existing ensureProfile RPC via the auth controller.
    // It is also the router's refreshListenable, so a profile change re-runs
    // the redirect guard without waiting for a manual navigation event.
    _profileGate = ProfileGate(
      ensureProfile: () =>
          ref.read(authControllerProvider.notifier).ensureProfile(),
    );

    // Load the shopper's haptic feedback preference from the device. It is
    // read once at start-up; the account screen can change it at any time.
    ref.read(hapticsSettingsProvider.notifier).load();

    _router = GoRouter(
      initialLocation: '/',
      refreshListenable: _profileGate,
      redirect: (context, state) {
        final signedIn =
            Supabase.instance.client.auth.currentSession != null;
        final location = state.matchedLocation;

        const publicRoutes = <String>{
          '/', '/splash', '/login', '/register', '/forgot-password',
          '/verify-email', '/support', '/checkout', '/order-lookup',
          '/categories', '/cart', '/account/closed',
          // The payment status and receipt screens answer a question with a
          // reference and a phone number, exactly like the order lookup
          // screen, so they follow the same rules.
          '/payment/status', '/payment/receipt',
          '/payments/status', '/payments/receipt',
        };
        final isPublic = publicRoutes.contains(location) ||
            location.startsWith('/store/');

        if (!signedIn) {
          // /username-setup requires an authenticated session.
          if (location == '/username-setup') return '/login';
          if (!isPublic) return '/login';
          return null;
        }

        // Profile and role lookup is async. Hold position while it resolves;
        // the app draws a branded gate screen over the router during this
        // window.
        if (!_profileGate.isResolved || !_profileGate.rolesResolved) {
          return null;
        }

        final needsUsername = !_profileGate.hasUsername;

        // Signed-in users never sit on an auth entry screen.
        const entryRoutes = <String>{
          '/', '/splash', '/login', '/register', '/forgot-password',
        };
        if (entryRoutes.contains(location)) {
          return needsUsername ? '/username-setup' : '/customer/dashboard';
        }

        // Once a username exists the setup screen is no longer needed.
        if (location == '/username-setup') {
          return needsUsername ? null : '/customer/dashboard';
        }

        // The merchant workspace and the staff control centre are separate
        // experiences from customer shopping. The backend refuses every
        // merchant and staff operation for anybody else; the router keeps a
        // shopper from reaching these screens at all.
        if (location == '/admin' && !_profileGate.isStaff) {
          return '/customer/dashboard';
        }
        if (location.startsWith('/merchant') &&
            !_profileGate.isMerchant &&
            !_profileGate.isStaff) {
          // Store profile creation and KYC are customer onboarding routes. A
          // shopper must be able to reach them before a merchant row exists;
          // the backend still verifies ownership and rejects invalid writes.
          // The actual merchant workspace remains protected below.
          final merchantEntryRoute =
              location == '/merchant/profile' || location == '/merchant/kyc';
          if (merchantEntryRoute) return null;

          // Refresh the confirmed merchant role once for a newly-created store
          // before redirecting somebody away from the protected workspace.
          final userId = Supabase.instance.client.auth.currentUser?.id ?? '';
          final roleCheckKey = '$userId::$location';
          if (_merchantRoleCheckKey != roleCheckKey) {
            _merchantRoleCheckKey = roleCheckKey;
            _profileGate.refreshRoles();
            return null;
          }
          return '/customer/dashboard';
        }

        // Protected customer destinations require a claimed username first.
        // Public browse routes (categories, storefronts, etc.) remain reachable
        // so signed-in shoppers can still browse. Track is part of the
        // customer shell, so it is treated as an authenticated destination.
        // The order lookup and the payment screens are public for a
        // customer without a username: they only ever read a payment by
        // reference and phone number.
        if (needsUsername &&
            (!isPublic ||
                location == '/order-lookup' ||
                location == '/payment/status' ||
                location == '/payment/receipt' ||
                location == '/payments/status' ||
                location == '/payments/receipt')) {
          return '/username-setup';
        }

        return null;
      },
      routes: [
        GoRoute(
          path: '/',
          builder: (_, __) =>
              LoginPage(onProfileReady: _profileGate.applyProfile),
        ),
        GoRoute(
          path: '/login',
          builder: (_, __) =>
              LoginPage(onProfileReady: _profileGate.applyProfile),
        ),
        GoRoute(
          path: '/register',
          builder: (_, __) =>
              RegisterPage(onProfileReady: _profileGate.applyProfile),
        ),
        GoRoute(
          path: '/forgot-password',
          builder: (_, __) => const ForgotPasswordPage(),
        ),
        GoRoute(
          path: '/verify-email',
          builder: (_, state) => VerifyEmailPage(
            email: state.uri.queryParameters['email'] ?? '',
          ),
        ),
        GoRoute(path: '/splash', builder: (_, __) => const SplashPage()),
        GoRoute(
          path: '/username-setup',
          builder: (_, __) =>
              UsernameSetupPage(onProfileReady: _profileGate.applyProfile),
        ),
        GoRoute(path: '/home', redirect: (_, __) => '/customer/dashboard'),
        GoRoute(path: '/account', builder: (_, __) => const AccountPage()),
        GoRoute(
          path: '/account/closed',
          builder: (_, __) => const AccountClosedPage(),
        ),
        GoRoute(path: '/support', builder: (_, __) => const SupportPage()),
        GoRoute(
          path: '/customer/dashboard',
          builder: (_, __) => const CustomerDashboardPage(),
        ),
        GoRoute(
          path: '/customer/orders',
          builder: (_, __) => const CustomerOrdersPage(),
        ),
        GoRoute(
          path: '/customer/wishlist',
          builder: (_, __) => const WishlistPage(),
        ),
        GoRoute(
          path: '/merchant/dashboard',
          builder: (_, __) => const MerchantDashboardPage(),
        ),
        GoRoute(
          path: '/merchant/business',
          redirect: (_, __) => '/merchant/dashboard',
        ),
        GoRoute(
          path: '/merchant/products',
          builder: (_, __) => const MerchantProductsPage(),
        ),
        GoRoute(
          path: '/merchant/inventory',
          builder: (_, __) => const MerchantInventoryPage(),
        ),
        GoRoute(
          path: '/merchant/orders/manage',
          builder: (_, __) => const MerchantOrdersManagePage(),
        ),
        GoRoute(
          path: '/merchant/onboarding',
          builder: (_, __) => const MerchantOnboardingPage(),
        ),
        GoRoute(
          path: '/merchant/orders',
          redirect: (_, __) => '/merchant/orders/manage',
        ),
        GoRoute(
          path: '/merchant/fulfilment',
          builder: (_, __) => const FulfilmentSettingsPage(),
        ),
        GoRoute(
          path: '/merchant/finance',
          builder: (_, __) => const MerchantFinancePage(),
        ),
        GoRoute(
          path: '/payment/status',
          builder: (_, state) => _paymentStatusPage(state),
        ),
        GoRoute(
          path: '/payments/status',
          builder: (_, state) => _paymentStatusPage(state),
        ),
        GoRoute(
          path: '/payment/receipt',
          builder: (_, state) => _paymentReceiptPage(state),
        ),
        GoRoute(
          path: '/payments/receipt',
          builder: (_, state) => _paymentReceiptPage(state),
        ),
        GoRoute(
          path: '/catalog',
          redirect: (_, __) => '/merchant/products',
        ),
        GoRoute(
          path: '/categories',
          builder: (_, state) => AppShell(
            currentIndex: AppShell.indexForLocation('/categories'),
            title: 'Discover',
            actions: const [CartActionButton()],
            child: CategoryBrowsePage(
              initialCategory:
                  state.uri.queryParameters['category'] ?? 'foodstuffs',
            ),
          ),
        ),
        GoRoute(
          path: '/store/:slug',
          builder: (_, state) => StorefrontPage(
            slug: state.pathParameters['slug'] ?? '',
          ),
        ),
        GoRoute(path: '/checkout', builder: (_, __) => const CheckoutPage()),
        GoRoute(path: '/cart', builder: (_, __) => const CartPreviewPage()),
        GoRoute(path: '/order-lookup', builder: (_, __) => const OrderLookupPage()),
        GoRoute(
          path: '/merchant/profile',
          builder: (_, __) => const MerchantProfilePage(),
        ),
        GoRoute(
          path: '/merchant/kyc',
          builder: (_, state) => MerchantKycPage(
            merchantId: state.uri.queryParameters['merchantId'] ?? '',
          ),
        ),
        GoRoute(path: '/admin', builder: (_, __) => const AdminDashboardPage()),
      ],
      errorBuilder: (context, state) => Scaffold(
        appBar: AppBar(title: const Text('Page not found')),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.explore_off, size: 56, color: AppTheme.primary),
              const SizedBox(height: 16),
              Text('We could not find ${state.uri.path}'),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => context.go('/customer/dashboard'),
                child: const Text('Go home'),
              ),
            ],
          ),
        ),
      ),
    );

    _profileGate.start();
  }

  @override
  void dispose() {
    _profileGate.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _profileGate,
      builder: (context, _) {
        final signedIn =
            Supabase.instance.client.auth.currentSession != null;
        final waitingForProfile = signedIn && !_profileGate.isResolved;

        return MaterialApp.router(
          title: 'GOKEYA',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light(),
          routerConfig: _router,
          builder: (context, child) {
            if (waitingForProfile) {
              return const _ProfileGateScreen();
            }
            return child ?? const SizedBox.shrink();
          },
        );
      },
    );
  }
}

/// The customer payment status screen.
///
/// The order reference may come from the URL. The phone number is kept out of
/// URLs and is passed through in-memory checkout arguments when available.
PaymentStatusPage _paymentStatusPage(GoRouterState state) {
  final arguments = _paymentArguments(state);
  return PaymentStatusPage(
    reference: _paymentReference(state, arguments),
    phone: _paymentPhone(arguments),
    paymentLink: arguments?.paymentLink,
    provider: arguments?.provider,
  );
}

/// The customer Payment Receipt screen.
PaymentReceiptPage _paymentReceiptPage(GoRouterState state) {
  final arguments = _paymentArguments(state);
  return PaymentReceiptPage(
    reference: _paymentReference(state, arguments),
    phone: _paymentPhone(arguments),
  );
}

/// The values the checkout handed to the payment screens, when it is still
/// in the navigation state.
PaymentStatusArguments? _paymentArguments(GoRouterState state) {
  final extra = state.extra;
  return extra is PaymentStatusArguments ? extra : null;
}

/// The order reference the customer is asking about.
String _paymentReference(GoRouterState state, PaymentStatusArguments? args) {
  final query = state.uri.queryParameters;
  final fromQuery = (query['reference'] ?? query['ref'] ?? '').trim();
  if (fromQuery.isNotEmpty) return fromQuery;
  return args?.reference.trim() ?? '';
}

/// The phone number the customer is asking about. It is never read from the
/// URL, where it could be copied into browser history, logs or referrer data.
String _paymentPhone(PaymentStatusArguments? args) {
  return args?.phone.trim() ?? '';
}

/// Branded screen shown only while a signed-in user's profile is being
/// resolved (app restart, fresh sign-in). It prevents auth screens flashing
/// before the router guard knows whether a username is present.
class _ProfileGateScreen extends StatelessWidget {
  const _ProfileGateScreen();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: SafeArea(
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              PaxiLogo(),
              SizedBox(height: 28),
              SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(strokeWidth: 2.6),
              ),
              SizedBox(height: 14),
              Text(
                'Preparing your GOKEYA experience',
                style: TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 12,
                  color: Color(0xFF6B6480),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Synchronous state used by the router redirect guard.
///
/// Profile resolution is asynchronous, so the guard reads this cached state.
/// Auth changes reset it and trigger a fresh [resolve] (which reuses the
/// existing `ensure_customer_profile` path through [ensureProfile]).
class ProfileGate extends ChangeNotifier {
  ProfileGate({required this.ensureProfile});

  final Future<Map<String, dynamic>?> Function() ensureProfile;

  bool _resolved = false;
  bool _hasUsername = false;
  bool _rolesResolved = false;
  bool _isStaff = false;
  bool _isMerchant = false;
  bool _roleRefreshPending = false;
  bool _disposed = false;
  String? _resolvedForUserId;
  StreamSubscription<AuthState>? _authSubscription;
  bool _started = false;

  bool get isResolved => _resolved;
  bool get hasUsername => _hasUsername;

  /// True once the backend has confirmed whether the signed-in account is a
  /// staff member, a store owner, or neither.
  bool get rolesResolved => _rolesResolved;

  /// True when the backend confirms a staff role on an MFA (aal2) session.
  bool get isStaff => _isStaff;

  /// True when the backend confirms the account owns a store.
  bool get isMerchant => _isMerchant;

  void start() {
    if (_started) return;
    _started = true;
    _authSubscription =
        Supabase.instance.client.auth.onAuthStateChange.listen((_) {
      final userId = Supabase.instance.client.auth.currentUser?.id;
      // Token refreshes keep the same user: no need to re-resolve.
      if (_resolved && _resolvedForUserId == userId) return;
      _reset();
      if (userId != null) resolve();
    });
    resolve();
  }

  void _reset() {
    _resolved = false;
    _hasUsername = false;
    _rolesResolved = false;
    _isStaff = false;
    _isMerchant = false;
    _resolvedForUserId = null;
    notifyListeners();
  }

  Future<void> resolve() async {
    final user = Supabase.instance.client.auth.currentUser;
    if (user == null) {
      if (_resolved || _resolvedForUserId != null || _hasUsername) _reset();
      return;
    }
    if (_resolved && _resolvedForUserId == user.id) return;

    Map<String, dynamic>? row;
    try {
      row = await ensureProfile();
    } catch (_) {
      row = null;
    }

    // Fall back to the existing profile table if the RPC payload is empty.
    if (row == null || (row['username']?.toString().trim().isEmpty ?? true)) {
      try {
        final fetched = await Supabase.instance.client
            .from('user_profiles')
            .select('username')
            .eq('user_id', user.id)
            .maybeSingle();
        if (fetched != null) row = Map<String, dynamic>.from(fetched);
      } catch (_) {
        // Keep the RPC result, if any; absence means "needs username".
      }
    }

    final username = row?['username']?.toString().trim() ?? '';
    _hasUsername = username.isNotEmpty;
    _resolvedForUserId = user.id;
    await _resolveRoles(user.id);
    _resolved = true;
    notifyListeners();
  }

  /// Asks the backend whether this account may use the merchant workspace or
  /// the staff control centre.
  ///
  /// `is_staff` is the backend's own check and already requires an MFA (aal2)
  /// session, so a staff member without a verified second factor is not
  /// treated as staff. A store owner is confirmed from the merchants row the
  /// account is allowed to read. Nothing here grants access: the database
  /// policies and functions remain the authority.
  Future<void> _resolveRoles(String userId) async {
    var staff = false;
    var merchant = false;
    try {
      final value = await Supabase.instance.client.rpc('is_staff');
      staff = value == true;
    } catch (_) {
      staff = false;
    }
    try {
      final row = await Supabase.instance.client
          .from('merchants')
          .select('merchant_id')
          .eq('owner_user_id', userId)
          .maybeSingle();
      merchant = row != null;
    } catch (_) {
      merchant = false;
    }
    _isStaff = staff;
    _isMerchant = merchant;
    _rolesResolved = true;
  }

  /// Refreshes the backend-confirmed staff and merchant roles.
  ///
  /// This is used after store onboarding so the guard can recognise a newly
  /// created merchant row without granting any additional authority.
  Future<void> refreshRoles() async {
    if (_roleRefreshPending) return;
    final user = Supabase.instance.client.auth.currentUser;
    if (user == null) return;

    _roleRefreshPending = true;
    try {
      await _resolveRoles(user.id);
    } finally {
      _roleRefreshPending = false;
    }
    if (!_disposed) notifyListeners();
  }

  /// Applies a profile that was already fetched by an auth screen, so the
  /// guard can make an immediate decision without another round trip.
  void applyProfile(Map<String, dynamic>? profile) {
    final user = Supabase.instance.client.auth.currentUser;
    if (user == null) {
      _reset();
      return;
    }
    final username = profile?['username']?.toString().trim() ?? '';
    _hasUsername = username.isNotEmpty;
    _resolvedForUserId = user.id;
    _resolved = true;
    notifyListeners();
    // The role check still has to run, so the guard waits for it before it
    // decides whether a merchant or staff address may be opened.
    _resolveRoles(user.id).then((_) {
      if (_disposed) return;
      notifyListeners();
    });
  }

  @override
  void dispose() {
    _disposed = true;
    _authSubscription?.cancel();
    super.dispose();
  }
}
