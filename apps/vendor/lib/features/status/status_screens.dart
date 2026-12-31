import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/support_phone.dart';
import '../../data/repositories.dart';
import '../../data/vendor_data.dart';
import '../setup/setup_screens.dart';

class PendingScreen extends ConsumerStatefulWidget {
  const PendingScreen({super.key});
  @override
  ConsumerState<PendingScreen> createState() => _PendingScreenState();
}

class _PendingScreenState extends ConsumerState<PendingScreen> {
  bool _loading = false;

  Future<void> _check() async {
    setState(() => _loading = true);
    try {
      final s = await ref.read(vendorRepoProvider).refreshKyc();
      if (!mounted) return;
      switch (s) {
        case KycStatus.approved:
          context.go('/approved');
        case KycStatus.rejected:
          context.go('/rejected');
        default:
          showToast(context, ref.t('still'));
      }
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FlowScaffold(
      topPad: Sp.s10,
      onRefresh: _check,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const BigTile(icon: Icons.schedule, kind: 'wait'),
        const SizedBox(height: Sp.s6),
        Text(ref.t('pdT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('pdB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        for (final e in ['n1', 'n2', 'n3'].indexed)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: Sp.s2),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: Sp.s6,
                height: Sp.s6,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: c.sunken, shape: BoxShape.circle),
                child: Text('${e.$1 + 1}', style: context.tt.labelMedium),
              ),
              const SizedBox(width: Sp.s3),
              Expanded(child: Text(ref.t(e.$2), style: context.tt.bodyMedium)),
            ]),
          ),
        if (kDebugMode && ref.read(vendorRepoProvider) is MockVendorRepository) ...[
          const SizedBox(height: Sp.s8),
          Text('DEBUG: simulate review result', style: context.tt.bodySmall),
          Row(children: [
            TextBtn(label: 'Approve', onPressed: () async {
              await (ref.read(vendorRepoProvider) as MockVendorRepository).debugSet(KycStatus.approved);
              if (context.mounted) context.go('/approved');
            }),
            TextBtn(label: 'Reject', onPressed: () async {
              await (ref.read(vendorRepoProvider) as MockVendorRepository).debugSet(KycStatus.rejected);
              if (context.mounted) context.go('/rejected');
            }),
          ]),
        ],
      ]),
      footer: Column(mainAxisSize: MainAxisSize.min, children: [
        PrimaryButton(label: ref.t('check'), loading: _loading, onPressed: _check),
        if (ref.watch(supportPhoneProvider).value case final support?)
          TextBtn(label: ref.t('help'), icon: Icons.chat_bubble_outline, fullWidth: true, onPressed: () => openWhatsApp(context, ref, support)),
      ]),
    );
  }
}

final _rejectionProvider = FutureProvider.autoDispose<(List<String>, KycGaps)>((ref) async {
  final repo = ref.read(vendorRepoProvider);
  final notes = await repo.rejectionNotes();
  return (notes, (await repo.flags()).gaps);
});

class RejectedScreen extends ConsumerWidget {
  const RejectedScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final d = ref.watch(draftProvider);
    // After an app restart the draft is empty: show the same reasons and prefill the form.
    final biz = d.serve == null || d.needsBiz;
    final info = ref.watch(_rejectionProvider);
    final (notes, gaps) = info.value ?? (const <String>[], const KycGaps());
    // The server says why; the sample reasons are only for the mock.
    final server = ref.watch(catalogProvider).server;
    final reasons = server ? notes : [for (final r in ['r1', 'r2', if (biz) 'r3']) ref.t(r)];
    Future<void> editDetails() async {
      final n = ref.read(draftProvider.notifier);
      if (ref.read(catalogProvider).server) {
        try {
          final sent = await ref.read(vendorRepoProvider).sentDraft();
          if (sent != null) n.update((_) => sent.copyWith(fixes: {'resubmit'}));
        } catch (e) {
          if (context.mounted) showToast(context, ref.errText(e));
          return;
        }
      } else {
        if (ref.read(draftProvider).serve == null) n.prefill();
        n.update((s) => s.copyWith(fixes: {'loc', 'shop', if (s.needsBiz) 'gst'}));
      }
      if (context.mounted) context.go('/review');
    }

    return FlowScaffold(
      topPad: Sp.s10,
      onRefresh: () async {
        ref.invalidate(_rejectionProvider);
        final s = await ref.read(vendorRepoProvider).refreshKyc();
        if (context.mounted && s == KycStatus.approved) context.go('/approved');
      },
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const BigTile(icon: Icons.warning_amber_rounded, kind: 'no'),
        const SizedBox(height: Sp.s6),
        Text(ref.t('rjT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('rjB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        for (final r in reasons) Padding(padding: const EdgeInsets.only(bottom: Sp.s2), child: MessageBanner(kind: MsgKind.error, body: r)),
        if (info.hasError)
          MessageBanner(kind: MsgKind.error, body: ref.errText(info.error!), action: TextBtn(label: ref.t('retry'), onPressed: () => ref.invalidate(_rejectionProvider)))
        else if (server && info.hasValue && reasons.isEmpty && !gaps.needsDocs)
          MessageBanner(kind: MsgKind.error, body: ref.ta('rjNone')),
        // Not when everything is in place: the reason may be about the shop details.
        if (server && !gaps.ready) KycNeeds(gaps),
      ]),
      footer: Column(mainAxisSize: MainAxisSize.min, children: [
        // Files our team asked for are sent from the documents screen; shop details are fixed on the review screen.
        PrimaryButton(label: ref.t('fixGo'), onPressed: gaps.needsDocs ? () => openKyc(context, ref) : editDetails),
        if (server)
          TextBtn(label: ref.ta(gaps.needsDocs ? 'rjEdit' : 'kdFix'), fullWidth: true, onPressed: gaps.needsDocs ? editDetails : () => openKyc(context, ref)),
        if (ref.watch(supportPhoneProvider).value case final support?)
          TextBtn(label: ref.t('help'), icon: Icons.chat_bubble_outline, fullWidth: true, onPressed: () => openWhatsApp(context, ref, support)),
      ]),
    );
  }
}

class ApprovedScreen extends ConsumerWidget {
  const ApprovedScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final feeAsync = ref.watch(_feeRequiredProvider);
    final fee = feeAsync.value ?? true;
    return FlowScaffold(
      topPad: Sp.s10,
      onRefresh: () async {
        ref.invalidate(_feeRequiredProvider);
        await ref.read(_feeRequiredProvider.future);
      },
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const BigTile(icon: Icons.check_circle_outline, kind: 'ok'),
        const SizedBox(height: Sp.s6),
        Text(ref.t('apT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t(fee ? 'apBf' : 'apBn'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
      ]),
      footer: PrimaryButton(
        label: ref.t(fee ? 'plans' : 'golive'),
        onPressed: feeAsync.isLoading
            ? null
            : () async {
                if (fee) {
                  context.go('/plan');
                } else {
                  await ref.read(vendorRepoProvider).activate();
                  if (context.mounted) context.go('/welcome');
                }
              },
      ),
    );
  }
}

final _feeRequiredProvider = FutureProvider.autoDispose<bool>((ref) => ref.read(vendorRepoProvider).feeRequired());

class PlanScreen extends ConsumerStatefulWidget {
  const PlanScreen({super.key});
  @override
  ConsumerState<PlanScreen> createState() => _PlanScreenState();
}

class _PlanScreenState extends ConsumerState<PlanScreen> {
  String _plan = 'm';
  bool _loading = false, _failed = false;

  String _inr(int n) => '₹${n.toString().replaceAllMapped(RegExp(r'(\d)(?=(\d\d)+\d$)'), (m) => '${m[1]},')}';

  Future<void> _pay() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final ok = await ref.read(vendorRepoProvider).pay(_plan);
      if (!mounted) return;
      if (ok) {
        await ref.read(vendorRepoProvider).activate();
        HapticFeedback.mediumImpact();
        if (mounted) context.go('/welcome');
      } else {
        setState(() => _failed = true);
      }
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final amt = plans.firstWhere((p) => p.id == _plan).amount;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.go('/approved')),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('plT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('plB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        for (final p in plans) ...[
          OptionTile(
            selected: _plan == p.id,
            onTap: () => setState(() => _plan = p.id),
            title: ref.t(p.id == 'm' ? 'mo' : 'yr'),
            subtitle: ref.t(p.id == 'm' ? 'moS' : 'yrS'),
            trailing: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(_inr(p.amount), style: context.tt.displayMedium),
              if (p.id == 'y') Text(ref.t('save'), style: context.tt.bodySmall!.copyWith(color: c.success)),
            ]),
          ),
          const SizedBox(height: Sp.s3),
        ],
        const SizedBox(height: Sp.s1),
        if (_failed) MessageBanner(kind: MsgKind.error, title: ref.t('payFT'), body: ref.t('payFB')) else MessageBanner(kind: MsgKind.info, body: ref.t('payInfo')),
      ]),
      footer: PrimaryButton(label: ref.t('pay', {'a': amt.toString().replaceAllMapped(RegExp(r'(\d)(?=(\d\d)+\d$)'), (m) => '${m[1]},')}), loading: _loading, onPressed: _pay),
    );
  }
}

class WelcomeScreen extends ConsumerWidget {
  const WelcomeScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final shop = ref.watch(_shopNameProvider).value ?? '';
    final owner = (ref.watch(_ownerNameProvider).value ?? '').split(' ').first;
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: ClipRRect(
            borderRadius: Rd.lgR,
            child: Container(
              width: double.infinity,
              color: c.heroBg,
              child: Stack(children: [
                Positioned(right: -64, top: -64, child: CircleAvatar(radius: 128, backgroundColor: c.heroDecoA.withValues(alpha: .55))),
                Positioned(left: -16, bottom: 120, child: CircleAvatar(radius: 32, backgroundColor: c.heroDecoB.withValues(alpha: .45))),
                Padding(
                  padding: const EdgeInsets.all(Sp.s6),
                  child: Column(mainAxisAlignment: MainAxisAlignment.end, crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('स्वागत है, $owner जी!', style: context.tt.titleLarge!.copyWith(color: Colors.white)),
                    const SizedBox(height: Sp.s2),
                    Text(ref.t('welS', {'s': shop}), style: context.tt.bodyMedium!.copyWith(color: Colors.white)),
                    const SizedBox(height: Sp.s4),
                    FilledButton(
                      onPressed: () => context.go('/home'),
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: const Color(0xFF0A2C33),
                        minimumSize: const Size(0, Sp.s10),
                        shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
                      ),
                      child: Text(ref.t('home'), style: context.tt.labelLarge!.copyWith(color: const Color(0xFF0A2C33))),
                    ),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

final _shopNameProvider = FutureProvider.autoDispose<String>((ref) => ref.read(vendorRepoProvider).shopName());
final _ownerNameProvider = FutureProvider.autoDispose<String>((ref) => ref.read(vendorRepoProvider).ownerName());
