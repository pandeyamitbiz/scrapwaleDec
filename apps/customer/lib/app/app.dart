import 'package:flutter/material.dart';
import '../features/inbox/inbox_screen.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/i18n/strings.dart';
import '../core/theme/app_theme.dart';
import '../data/models.dart';
import '../data/repositories.dart';
import '../features/orders/orders_screen.dart';
import '../features/account/account_screen.dart';
import '../features/account/account_extra_screens.dart';
import '../features/account/ratings_screens.dart';
import '../features/orders/reschedule_screen.dart';
import '../features/auth/auth_screens.dart';
import '../features/home/home_screen.dart';
import '../features/kyc/kyc_screens.dart';
import '../features/onboarding/onboarding_screens.dart';
import '../features/pickup/add_address_screen.dart';
import '../features/permissions/permissions_screen.dart';
import '../features/pickup/pickup_screen.dart';
import '../features/splash/splash_screen.dart';
import '../features/tracking/summary_screens.dart';
import '../features/tracking/tracking_screen.dart';

/// Prototype `@keyframes in`: fade plus an 8 px rise over 200 ms (motion-base, ease).
CustomTransitionPage<T> _page<T>(GoRouterState s, Widget child) =>
    CustomTransitionPage<T>(
      key: s.pageKey,
      child: child,
      transitionDuration: Motion.base,
      reverseTransitionDuration: Motion.base,
      transitionsBuilder: (_, a, _, w) {
        final curve = CurvedAnimation(parent: a, curve: Motion.curve);
        return FadeTransition(
          opacity: curve,
          child: SlideTransition(
            position: Tween(
              begin: const Offset(0, .01),
              end: Offset.zero,
            ).animate(curve),
            child: w,
          ),
        );
      },
    );

final routerProvider = Provider<GoRouter>((ref) {
  GoRoute r(String path, Widget Function(GoRouterState) b) =>
      GoRoute(path: path, pageBuilder: (_, s) => _page<void>(s, b(s)));
  return GoRouter(
    initialLocation: '/splash',
    routes: [
      r('/splash', (_) => const SplashScreen()),
      r('/onboarding', (_) => const OnboardingScreen()),
      r('/language', (_) => const LanguageScreen()),
      r('/login', (_) => const LoginScreen()),
      r('/phone', (_) => const PhoneScreen()),
      r('/otp', (_) => const OtpScreen()),
      r('/name', (_) => const NameScreen()),
      r('/home', (_) => const HomeShell()),
      r('/pickup', (_) => const PickupScreen()),
      r('/order/:id', (s) => OrderDetailScreen(id: s.pathParameters['id']!)),
      r('/track/:id', (s) => TrackingScreen(orderId: s.pathParameters['id']!)),
      r(
        '/summary/:id',
        (s) => SummaryScreen(
          orderId: s.pathParameters['id']!,
          prompt: s.extra == true,
        ),
      ),
      r('/rate/:id', (s) => RateScreen(orderId: s.pathParameters['id']!)),
      r('/kyc', (_) => const KycScreen()),
      r('/kyc-status', (_) => const KycStatusScreen()),
      r('/ratings', (_) => const RatingsReceivedScreen()),
      r(
        '/reschedule/:id',
        (s) => RescheduleScreen(orderId: s.pathParameters['id']!),
      ),
      r('/addresses', (_) => const AddressesScreen()),
      r('/notifications', (_) => const NotificationsScreen()),
      r('/inbox', (_) => const InboxScreen()),
      r('/permissions', (_) => const PermissionsScreen()),
      r('/help', (_) => const HelpScreen()),
      r('/delete-account', (_) => const DeleteAccountScreen()),
      r('/privacy', (_) => const LegalScreen(privacy: true)),
      r('/terms', (_) => const LegalScreen(privacy: false)),
      GoRoute(
        path: '/add-address',
        pageBuilder: (_, s) => _page<Address>(s, AddAddressScreen(edit: s.extra is Address ? s.extra as Address : null)),
      ),
    ],
  );
});

class CustomerApp extends ConsumerWidget {
  const CustomerApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lang = ref.watch(langProvider);
    final hindi = lang == 'hi';
    // The server no longer accepts this phone's sign-in (revoked or expired for good).
    ref.listen(sessionExpiredProvider, (_, expired) {
      if (!expired) return;
      ref.read(sessionExpiredProvider.notifier).set(false);
      ref.read(customerProvider.notifier).expired();
      ref.read(routerProvider).go('/login');
    });
    return MaterialApp.router(
      title: 'Scrapwale',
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
      // A tap anywhere outside a field closes the keyboard, so the buttons under it can be reached again.
      builder: (context, child) => GestureDetector(
        behavior: HitTestBehavior.translucent,
        onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
        child: child,
      ),
    );
  }
}
