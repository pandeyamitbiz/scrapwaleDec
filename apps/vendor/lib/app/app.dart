import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/i18n/strings.dart';
import '../core/theme/app_theme.dart';
import '../data/api_repositories.dart';
import '../data/repositories.dart';
import '../features/account/account_pages.dart';
import '../features/account/help_screens.dart';
import '../features/account/legal_screens.dart';
import '../features/auth/auth_screens.dart';
import '../features/home/home_screen.dart';
import '../features/inbox/inbox_screen.dart';
import '../features/kyc/kyc_screens.dart';
import '../features/onboarding/onboarding_screens.dart';
import '../features/permissions/permissions_screen.dart';
import '../features/rates/item_request_screen.dart';
import '../features/splash/splash_screen.dart';
import '../features/status/status_screens.dart';
import '../features/trip/trip_screen.dart';
import '../features/setup/setup_screens.dart';
import 'session.dart';

CustomTransitionPage<void> _page(GoRouterState s, Widget child) => CustomTransitionPage<void>(
      key: s.pageKey,
      child: child,
      transitionDuration: Motion.slow,
      reverseTransitionDuration: Motion.base,
      transitionsBuilder: (_, a, _, w) => FadeTransition(
        opacity: CurvedAnimation(parent: a, curve: Motion.curve),
        child: SlideTransition(
          position: Tween(begin: const Offset(.04, 0), end: Offset.zero).animate(CurvedAnimation(parent: a, curve: Motion.curve)),
          child: w,
        ),
      ),
    );

final routerProvider = Provider<GoRouter>((ref) {
  GoRoute r(String path, Widget Function(GoRouterState) b) => GoRoute(path: path, pageBuilder: (_, s) => _page(s, b(s)));
  return GoRouter(
    initialLocation: '/splash',
    routes: [
      r('/splash', (_) => const SplashScreen()),
      r('/onboarding', (_) => const OnboardingScreen()),
      r('/language', (_) => const LanguageScreen()),
      r('/login', (_) => const LoginScreen()),
      r('/otp', (_) => const OtpScreen()),
      r('/serve', (_) => const ServeScreen()),
      r('/shop', (s) => ShopScreen(editing: s.extra == true)),
      r('/map', (_) => const MapScreen()),
      r('/categories', (s) => CategoriesScreen(editing: s.extra == true)),
      r('/documents', (s) => DocumentsScreen(editing: s.extra == true)),
      r('/review', (_) => const ReviewScreen()),
      r('/setup-fee', (_) => const SetupFeeScreen()),
      r('/setup-pending', (_) => const PendingSetupScreen()),
      r('/pending', (_) => const PendingScreen()),
      r('/rejected', (_) => const RejectedScreen()),
      r('/approved', (_) => const ApprovedScreen()),
      r('/plan', (_) => const PlanScreen()),
      r('/welcome', (_) => const WelcomeScreen()),
      r('/home', (_) => const HomeShell()),
      r('/trip', (s) => TripScreen(pickupId: s.extra as String? ?? 'o1')),
      r('/plan-manage', (_) => const ManagePlanScreen()),
      r('/kyc-docs', (_) => const KycDocsScreen()),
      r('/shop-details', (_) => const ShopDetailsScreen()),
      r('/notifications', (_) => const NotificationsScreen()),
      r('/inbox', (_) => const InboxScreen()),
      r('/permissions', (_) => const PermissionsScreen()),
      r('/help', (_) => const HelpScreen()),
      r('/privacy', (_) => const LegalScreen(privacy: true)),
      r('/terms', (_) => const LegalScreen(privacy: false)),
      r('/help/new', (s) {
        // A topic alone, or a topic with the start of a message.
        final x = s.extra;
        return x is Map ? NewRequestScreen(topic: x['topic'] as String?, message: x['message'] as String?) : NewRequestScreen(topic: x as String?);
      }),
      r('/item-request', (_) => const ItemRequestScreen()),
      r('/help/ticket', (s) => TicketScreen(id: s.extra! as String)),
    ],
  );
});

class VendorApp extends ConsumerWidget {
  const VendorApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lang = ref.watch(langProvider);
    final hindi = lang == 'hi';
    // The server refused our sign-in and it could not be renewed: back to the login screen.
    ref.listen(sessionExpiredProvider, (_, expired) async {
      if (!expired) return;
      ref.read(sessionExpiredProvider.notifier).set(false);
      try {
        await ref.read(authRepoProvider).signOut();
      } catch (_) {} // offline: still leave the signed-in screens
      clearSession(ref);
      ref.read(routerProvider).go('/login');
    });
    return MaterialApp.router(
      title: 'Vendor',
      debugShowCheckedModeBanner: false,
      routerConfig: ref.watch(routerProvider),
      locale: Locale(lang),
      supportedLocales: const [Locale('en'), Locale('hi')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: buildTheme(dark: false, hindi: hindi),
      darkTheme: buildTheme(dark: true, hindi: hindi),
      themeMode: ThemeMode.system,
    );
  }
}
