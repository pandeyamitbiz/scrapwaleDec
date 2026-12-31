import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/i18n/strings_api.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';

/// Where to go once sign-up is sent: the setup fee, the Pending screen (KYC still to send), or the review wait.
Future<String> nextAfterSignup(WidgetRef ref) async {
  final f = await ref.read(vendorRepoProvider).flags();
  if (f.feeDue && !f.skipped) return '/setup-fee';
  return f.kycComplete ? '/pending' : '/setup-pending';
}

/// Loads what the vendor already sent, then opens the KYC photos screen.
Future<void> openKyc(BuildContext context, WidgetRef ref) async {
  try {
    final d = await ref.read(vendorRepoProvider).sentDraft();
    if (d != null) ref.read(draftProvider.notifier).update((_) => d);
  } catch (e) {
    if (context.mounted) showToast(context, ref.errText(e));
    return;
  }
  if (context.mounted) context.push('/documents');
}

/// Says exactly what is still needed for KYC, or that only sending is left. Nothing when the server did not say.
class KycNeeds extends ConsumerWidget {
  const KycNeeds(this.gaps, {super.key});
  final KycGaps gaps;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (gaps.ready) return MessageBanner(kind: MsgKind.warning, title: ref.ta('kgReadyT'), body: ref.ta('kgReadyB'));
    String names(List<String> kinds) => kinds.map((k) => '• ${ref.ta('doc_$k')}').join('\n');
    final parts = [
      if (gaps.missing.isNotEmpty) '${ref.ta('kgMissing')}\n${names(gaps.missing)}',
      if (gaps.redo.isNotEmpty) '${ref.ta('kgRedo')}\n${names(gaps.redo)}',
      if (gaps.needsUpi) ref.ta('kgUpi'),
    ];
    if (parts.isEmpty) return const SizedBox.shrink();
    return MessageBanner(kind: MsgKind.error, title: ref.ta('kgT'), body: parts.join('\n'));
  }
}

/// One-time setup fee after sign-up. Skipped automatically when the fee is 0.
class SetupFeeScreen extends ConsumerStatefulWidget {
  const SetupFeeScreen({super.key});
  @override
  ConsumerState<SetupFeeScreen> createState() => _SetupFeeScreenState();
}

class _SetupFeeScreenState extends ConsumerState<SetupFeeScreen> with WidgetsBindingObserver {
  VendorFlags? _f;
  bool _busy = false, _opened = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Back from the browser: look again, the payment may have gone through.
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed && _opened) _load();
  }

  Future<void> _load() async {
    try {
      final f = await ref.read(vendorRepoProvider).flags();
      if (!mounted) return;
      setState(() => _f = f);
      if (!f.feeDue) context.go(f.kycComplete ? '/pending' : '/setup-pending');
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    }
  }

  Future<void> _pay() async {
    setState(() => _busy = true);
    try {
      final page = await ref.read(vendorRepoProvider).feeCheckoutPage();
      if (page == null) {
        if (mounted) showToast(context, ref.ta('payNa'));
      } else {
        _opened = true;
        if (!await launchUrl(page, mode: LaunchMode.externalApplication) && mounted) showToast(context, ref.ta('payNa'));
      }
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _skip() async {
    setState(() => _busy = true);
    try {
      await ref.read(vendorRepoProvider).skipSetup();
      if (mounted) context.go('/setup-pending');
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final f = _f;
    return FlowScaffold(
      topPad: Sp.s10,
      onRefresh: _load,
      body: f == null
          ? const Center(child: CircularProgressIndicator())
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const BigTile(icon: Icons.verified_outlined, kind: 'ok'),
              const SizedBox(height: Sp.s6),
              Text(ref.ta('feeT'), style: context.tt.titleLarge),
              const SizedBox(height: Sp.s2),
              Text(ref.ta('feeB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
              const SizedBox(height: Sp.s6),
              AppCard(
                child: Row(children: [
                  Expanded(child: Text(ref.ta('feeL'), style: context.tt.titleMedium)),
                  Text('₹${f.feeAmount}', style: context.tt.titleLarge),
                ]),
              ),
              const SizedBox(height: Sp.s4),
              MessageBanner(kind: MsgKind.info, body: ref.ta('feeSkipNote')),
              if (_opened) ...[
                const SizedBox(height: Sp.s4),
                SecondaryButton(label: ref.ta('feePaidCheck'), icon: Icons.refresh, onPressed: _load),
              ],
            ]),
      footer: f == null
          ? null
          : Column(mainAxisSize: MainAxisSize.min, children: [
              PrimaryButton(label: ref.ta('feePay', {'a': f.feeAmount}), icon: Icons.lock_outline, loading: _busy, onPressed: _pay),
              TextBtn(label: ref.ta('feeSkip'), fullWidth: true, onPressed: _busy ? null : _skip),
            ]),
    );
  }
}

/// Shown when the vendor skipped, or is Pending for any reason: two big choices.
class PendingSetupScreen extends ConsumerStatefulWidget {
  const PendingSetupScreen({super.key});
  @override
  ConsumerState<PendingSetupScreen> createState() => _PendingSetupScreenState();
}

class _PendingSetupScreenState extends ConsumerState<PendingSetupScreen> with WidgetsBindingObserver {
  VendorFlags? _f;
  bool _opened = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) _load();
  }

  Future<void> _load() async {
    try {
      final f = await ref.read(vendorRepoProvider).flags();
      if (!mounted) return;
      setState(() => _f = f);
      if (f.kycComplete && !f.feeDue) context.go('/pending');
    } catch (_) {}
  }

  Future<void> _pay() async {
    try {
      final page = await ref.read(vendorRepoProvider).feeCheckoutPage();
      if (page == null) {
        if (mounted) showToast(context, ref.ta('payNa'));
        return;
      }
      _opened = true;
      await launchUrl(page, mode: LaunchMode.externalApplication);
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    }
  }

  Widget _choice(IconData icon, String title, String body, VoidCallback onTap, {bool done = false}) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(bottom: Sp.s3),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: done ? null : onTap,
        child: AppCard(
          child: Row(children: [
            Icon(done ? Icons.check_circle : icon, size: 36, color: done ? c.success : c.primary),
            const SizedBox(width: Sp.s4),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: context.tt.titleMedium),
                const SizedBox(height: Sp.s1),
                Text(body, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
              ]),
            ),
            if (!done) const Icon(Icons.chevron_right),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final f = _f;
    return FlowScaffold(
      topPad: Sp.s10,
      onRefresh: _load,
      body: f == null
          ? const Center(child: CircularProgressIndicator())
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const BigTile(icon: Icons.schedule, kind: 'wait'),
              const SizedBox(height: Sp.s6),
              Text(ref.ta('penT'), style: context.tt.titleLarge),
              const SizedBox(height: Sp.s2),
              Text(ref.ta(f.feeDue && !f.kycComplete ? 'penB' : f.feeDue ? 'penBFee' : 'penBKyc'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
              const SizedBox(height: Sp.s6),
              if (f.feeAmount > 0)
                _choice(Icons.payments_outlined, ref.ta('penPay', {'a': f.feeAmount}), ref.ta(f.feePaid ? 'penPaid' : 'penPayB'), _pay, done: f.feePaid),
              _choice(Icons.badge_outlined, ref.ta('penKyc'), ref.ta(f.kycComplete ? 'penKycDone' : 'penKycB'), () => openKyc(context, ref), done: f.kycComplete),
              if (!f.kycComplete) ...[KycNeeds(f.gaps), const SizedBox(height: Sp.s3)],
              if (_opened) SecondaryButton(label: ref.ta('feePaidCheck'), icon: Icons.refresh, onPressed: _load),
            ]),
    );
  }
}

/// Setup fee and KYC state for the banner on Home. Fails quietly: Home works without it.
final vendorFlagsProvider = FutureProvider.autoDispose<VendorFlags>((ref) async {
  try {
    return await ref.read(vendorRepoProvider).flags();
  } catch (_) {
    return const VendorFlags();
  }
});
