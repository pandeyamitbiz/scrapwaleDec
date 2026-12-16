import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/repositories.dart';

/// Silently checks the session and routes:
/// first launch -> onboarding, no session -> login, session + no profile -> role, else home.
class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});
  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _route();
  }

  Future<void> _route() async {
    setState(() => _failed = false);
    try {
      await ref.read(langProvider.notifier).load();
      final min = Future<void>.delayed(const Duration(milliseconds: 1400));
      final cust = ref.read(customerProvider.notifier);
      final seen = await cust.onboarded();
      final signedIn = await ref.read(authRepoProvider).hasSession();
      if (signedIn) await cust.load();
      await min;
      if (!mounted) return;
      final dest = !signedIn
          ? (seen ? '/login' : '/onboarding')
          : (ref.read(customerProvider).hasProfile ? '/home' : '/role');
      context.go(dest);
    } catch (e) {
      if (!mounted) return;
      // The server refused this phone's saved sign-in: start again from the sign-in screen.
      if (e is ApiException && e.status == 401) {
        context.go('/login');
      } else {
        setState(() => _failed = true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Scaffold(
      backgroundColor: c.bg,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(Sp.s6),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Wordmark(),
              const SizedBox(height: Sp.s6),
              if (!_failed) ...[
                SizedBox(
                  width: 32,
                  height: 32,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: c.primary,
                    backgroundColor: c.sunken,
                  ),
                ),
                const SizedBox(height: Sp.s3),
                Text(ref.t('checking'), style: context.tt.bodySmall),
              ] else ...[
                MessageBanner(
                  kind: MsgKind.error,
                  title: ref.t('errT'),
                  body: ref.t('errB'),
                ),
                const SizedBox(height: Sp.s4),
                PrimaryButton(label: ref.t('retry'), onPressed: _route),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
