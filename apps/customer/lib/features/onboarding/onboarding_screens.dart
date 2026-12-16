import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/repositories.dart';

/// Prototype `SC.ob`: bar with Skip, a 208 px hero holding one mock card, dots, title, body, Next.
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});
  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  int _i = 0;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final mocks = [_Mock1(), _Mock2(), _Mock3()];
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(
          children: [
            SizedBox(
              height: Sp.s12,
              child: Padding(
                padding: const EdgeInsets.only(right: Sp.s2),
                child: Row(
                  children: [
                    const Spacer(),
                    TextBtn(
                      label: ref.t('skip'),
                      onPressed: () => context.go('/language'),
                    ),
                  ],
                ),
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
                child: AnimatedSwitcher(
                  duration: Motion.base,
                  child: Column(
                    key: ValueKey(_i),
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ExcludeSemantics(
                        child: HeroBox(
                          height: Sp.s16 * 3 + Sp.s10,
                          child: Center(child: mocks[_i]),
                        ),
                      ),
                      Dots(_i),
                      Text(
                        ref.t(['o1t', 'o2t', 'o3t'][_i]),
                        style: context.tt.titleLarge,
                      ),
                      const SizedBox(height: Sp.s2),
                      Text(
                        ref.t(['o1b', 'o2b', 'o3b'][_i]),
                        style: context.tt.bodyLarge!.copyWith(
                          color: c.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s4),
              child: PrimaryButton(
                label: ref.t('next'),
                onPressed: () =>
                    _i < 2 ? setState(() => _i++) : context.go('/language'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Mock1 extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) => AppCard(
    padding: const EdgeInsets.all(Sp.s3),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            IconTile(LucideIcons.truck, size: 20, box: 28),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(ref.t('m1a'), maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.labelMedium),
                  Text(ref.t('m1c'), maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: Sp.s2),
        Text(ref.t('m1b'), style: context.tt.displayMedium),
      ],
    ),
  );
}

class _Mock2 extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) => AppCard(
    padding: const EdgeInsets.all(Sp.s3),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final r in const [
          ('n_paper', '12–14', '+₹1', false),
          ('n_iron', '28–31', '', true),
          ('n_plastic', '14–16', '+₹1', false),
        ])
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: Sp.s10),
            child: Row(
              children: [
                IconTile(LucideIcons.indianRupee, size: 16, box: 28),
                const SizedBox(width: Sp.s3),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        ref.t(r.$1),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.tt.labelMedium,
                      ),
                      Text(
                        '${ref.t('est')} ₹${r.$2}${ref.t('rkKg')}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.tt.bodySmall,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: Sp.s2),
                DeltaChip(
                  label: r.$3.isEmpty ? ref.t('same') : r.$3,
                  up: !r.$4,
                ),
              ],
            ),
          ),
      ],
    ),
  );
}

class _Mock3 extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) => AppCard(
    padding: const EdgeInsets.all(Sp.s3),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: Sp.s2,
          runSpacing: Sp.s2,
          children: [
            _Pill(ref.t('today'), true),
            _Pill(ref.t('tmrw'), false),
            _Pill(ref.t('sat'), false),
          ],
        ),
        SizedBox(
          height: Sp.s12,
          child: Row(
            children: [
              IconTile(LucideIcons.clock, size: 16, box: 28),
              const SizedBox(width: Sp.s3),
              Text(ref.t('slot1'), style: context.tt.labelMedium),
            ],
          ),
        ),
      ],
    ),
  );
}

/// Static chip for the mock (the real chip adds a 48 px touch area).
class _Pill extends StatelessWidget {
  const _Pill(this.label, this.sel);
  final String label;
  final bool sel;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final fg = sel ? c.primary : c.text;
    return Container(
      height: Sp.s8,
      padding: const EdgeInsets.symmetric(horizontal: Sp.s3),
      decoration: BoxDecoration(
        color: sel ? c.primarySubtle : c.bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: sel ? c.primary : c.borderStrong),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (sel) ...[
            Icon(LucideIcons.check, size: 16, color: fg),
            const SizedBox(width: Sp.s1),
          ],
          Text(label, style: context.tt.labelMedium!.copyWith(color: fg)),
        ],
      ),
    );
  }
}

/// Prototype `SC.lang`: back to the last onboarding panel, dots (4th on), title, two radio cards, Continue.
class LanguageScreen extends ConsumerWidget {
  const LanguageScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lang = ref.watch(langProvider);
    final c = context.c;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.go('/onboarding')),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Dots(3),
          Text(ref.t('lt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('lb'),
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s6),
          for (final l in const [
            ('hi', 'hi', 'hiSub'),
            ('en', 'en', 'enSub'),
          ]) ...[
            OptionTile(
              selected: lang == l.$1,
              onTap: () => ref.read(langProvider.notifier).set(l.$1),
              title: ref.t(l.$2),
              subtitle: ref.t(l.$3),
            ),
            if (l.$1 == 'hi') const SizedBox(height: Sp.s3),
          ],
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('cont'),
        onPressed: () async {
          await ref.read(customerProvider.notifier).markOnboarded();
          if (context.mounted) context.go('/login');
        },
      ),
    );
  }
}
