import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../services/haptics_service.dart';
import '../theme/app_theme.dart';

/// A single customer destination shown in [AppShell].
class AppShellDestination {
  const AppShellDestination({
    required this.label,
    required this.icon,
    required this.selectedIcon,
    required this.path,
  });

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final String path;
}

/// Shared responsive shell for customer screens.
///
/// Phones use a Material 3 [NavigationBar]; wide screens use a
/// [NavigationRail]. The shell owns the only [Scaffold]/[AppBar] so pages pass
/// just their body. Destinations are router paths, so deep links and the
/// profile guard stay consistent.
class AppShell extends ConsumerStatefulWidget {
  const AppShell({
    super.key,
    required this.currentIndex,
    required this.child,
    this.title = 'GOKEYA',
    this.actions = const <Widget>[],
    this.showAppBar = true,
  });

  final int currentIndex;
  final Widget child;
  final String title;
  final List<Widget> actions;
  final bool showAppBar;

  static const List<AppShellDestination> destinations =
      <AppShellDestination>[
    AppShellDestination(
      label: 'Home',
      icon: Icons.home_outlined,
      selectedIcon: Icons.home_rounded,
      path: '/customer/dashboard',
    ),
    AppShellDestination(
      label: 'Discover',
      icon: Icons.explore_outlined,
      selectedIcon: Icons.explore_rounded,
      path: '/categories',
    ),
    AppShellDestination(
      label: 'Orders',
      icon: Icons.receipt_long_outlined,
      selectedIcon: Icons.receipt_long_rounded,
      path: '/customer/orders',
    ),
    AppShellDestination(
      label: 'Wishlist',
      icon: Icons.favorite_border,
      selectedIcon: Icons.favorite_rounded,
      path: '/customer/wishlist',
    ),
    AppShellDestination(
      label: 'Account',
      icon: Icons.person_outline,
      selectedIcon: Icons.person_rounded,
      path: '/account',
    ),
  ];

  /// The index of a destination, by its path.
  static int indexOfPath(String path) {
    for (var i = 0; i < destinations.length; i++) {
      if (destinations[i].path == path) return i;
    }
    return 0;
  }

  /// Resolves the highlighted destination from the active route, so deep
  /// links into a customer page highlight the correct tab.
  static int indexForLocation(String location) {
    final path = location.split('?').first;
    for (var i = 0; i < destinations.length; i++) {
      if (path == destinations[i].path ||
          path.startsWith('${destinations[i].path}/')) {
        return i;
      }
    }
    return 0;
  }

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  void _navigate(int index) {
    if (index == widget.currentIndex) return;
    final target = AppShell.destinations[index].path;
    // A light tick confirms the move to another part of the shop.
    Haptics.selection(ref);
    context.go(target);
  }

  List<NavigationDestination> get _barDestinations =>
      AppShell.destinations
          .map(
            (destination) => NavigationDestination(
              icon: Semantics(
                button: true,
                label: 'Go to ${destination.label}',
                child: Icon(destination.icon),
              ),
              selectedIcon: Icon(destination.selectedIcon),
              label: destination.label,
            ),
          )
          .toList();

  List<NavigationRailDestination> get _railDestinations =>
      AppShell.destinations
          .map(
            (destination) => NavigationRailDestination(
              icon: Semantics(
                button: true,
                label: 'Go to ${destination.label}',
                child: Icon(destination.icon),
              ),
              selectedIcon: Icon(destination.selectedIcon),
              label: Text(destination.label),
            ),
          )
          .toList();

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 840;

    final content = AnimatedSwitcher(
      duration: AppTheme.base,
      switchInCurve: AppTheme.easing,
      switchOutCurve: AppTheme.easing,
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: child,
      ),
      child: KeyedSubtree(key: ValueKey(widget.currentIndex), child: widget.child),
    );

    return Scaffold(
      appBar: widget.showAppBar
          ? AppBar(
              title: Text(widget.title),
              actions: widget.actions,
            )
          : null,
      body: SafeArea(
        child: wide
            ? Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  NavigationRail(
                    selectedIndex: widget.currentIndex,
                    onDestinationSelected: _navigate,
                    destinations: _railDestinations,
                    backgroundColor: Colors.white,
                    indicatorColor: AppTheme.softLavender,
                    selectedIconTheme:
                        const IconThemeData(color: AppTheme.primary),
                    unselectedIconTheme:
                        const IconThemeData(color: Color(0xFF9A93AC)),
                    selectedLabelTextStyle: const TextStyle(
                      fontFamily: 'Inter',
                      fontWeight: FontWeight.w700,
                      color: AppTheme.primary,
                      fontSize: 12,
                    ),
                    unselectedLabelTextStyle: const TextStyle(
                      fontFamily: 'Inter',
                      color: Color(0xFF9A93AC),
                      fontSize: 12,
                    ),
                    minWidth: 88,
                    groupAlignment: -0.6,
                    labelType: NavigationRailLabelType.all,
                  ),
                  const VerticalDivider(width: 1, thickness: 1),
                  Expanded(child: content),
                ],
              )
            : content,
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: widget.currentIndex,
              onDestinationSelected: _navigate,
              destinations: _barDestinations,
              backgroundColor: Colors.white,
              indicatorColor: AppTheme.softLavender,
              height: 80,
              elevation: 0,
              overlayColor: WidgetStateProperty.all(
                AppTheme.primary.withOpacity(0.08),
              ),
            ),
    );
  }
}
