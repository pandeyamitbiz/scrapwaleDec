import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';

/// Silently checks the session and routes:
/// first launch -> onboarding, no session -> login, session + no KYC -> serve,
/// then by KYC status, then home.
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
      final prefs = await SharedPreferences.getInstance();
      final seenOnboarding = prefs.getBool('ts_vendor_ob') ?? false;
      final signedIn = await ref.read(authRepoProvider).hasSession();
      final vendor = ref.read(vendorRepoProvider);
      final kyc = signedIn ? await vendor.kycStatus() : KycStatus.none;
      final active = signedIn ? await vendor.isActive() : false;
      final flags = signedIn && kyc == KycStatus.incomplete ? await vendor.flags() : const VendorFlags();
      await min;
      if (!mounted) return;
      final dest = !signedIn
          ? (seenOnboarding ? '/login' : '/onboarding')
          : switch (kyc) {
              KycStatus.none => '/serve',
              KycStatus.incomplete => flags.feeDue && !flags.skipped ? '/setup-fee' : '/setup-pending',
              KycStatus.pending => '/pending',
              KycStatus.rejected => '/rejected',
              KycStatus.approved => active ? '/home' : '/approved',
            };
      context.go(dest);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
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
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Wordmark(size: 36),
            const SizedBox(height: Sp.s6),
            if (!_failed) ...[
              SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 3, color: c.primary)),
              const SizedBox(height: Sp.s3),
              Text(ref.t('checking'), style: context.tt.bodySmall),
            ] else ...[
              MessageBanner(kind: MsgKind.error, title: ref.t('errT'), body: ref.t('errB')),
              const SizedBox(height: Sp.s4),
              PrimaryButton(label: ref.t('retry'), onPressed: _route),
            ],
          ]),
        ),
      ),
    );
  }
}
