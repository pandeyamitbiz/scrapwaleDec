import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';

class _Dots extends StatelessWidget {
  const _Dots(this.index);
  final int index;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Row(mainAxisAlignment: MainAxisAlignment.center, children: List.generate(4, (i) {
      final on = i == index;
      return AnimatedContainer(
        duration: Motion.base,
        margin: const EdgeInsets.symmetric(horizontal: Sp.s1),
        width: on ? Sp.s6 : Sp.s2,
        height: Sp.s2,
        decoration: BoxDecoration(color: on ? c.primary : c.border, borderRadius: BorderRadius.circular(Sp.s1)),
      );
    }));
  }
}

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});
  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _ctrl = PageController();
  int _i = 0;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _toLanguage() => context.go('/language');

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final panels = [
      ('o1t', 'o1b', _MockOffer()),
      ('o2t', 'o2b', _MockRates()),
      ('o3t', 'o3b', _MockReach()),
    ];
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(children: [
          SizedBox(
            height: Sp.s12 + Sp.s2,
            child: Row(children: [const Spacer(), TextBtn(label: ref.t('skip'), onPressed: _toLanguage), const SizedBox(width: Sp.s2)]),
          ),
          Expanded(
            child: PageView.builder(
              controller: _ctrl,
              itemCount: panels.length,
              onPageChanged: (v) => setState(() => _i = v),
              itemBuilder: (_, k) {
                final (a, b, mock) = panels[k];
                return Padding(
                  padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, 0),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(child: _Hero(child: mock)),
                    const SizedBox(height: Sp.s6),
                    Text(ref.t(a), style: context.tt.titleLarge),
                    const SizedBox(height: Sp.s2),
                    Text(ref.t(b), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
                  ]),
                );
              },
            ),
          ),
          const SizedBox(height: Sp.s4),
          _Dots(_i),
          Container(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s4, Sp.s4, Sp.s4),
            child: PrimaryButton(
              label: ref.t('next'),
              onPressed: () => _i < 2 ? _ctrl.nextPage(duration: Motion.slow, curve: Motion.curve) : _toLanguage(),
            ),
          ),
        ]),
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return ClipRRect(
      borderRadius: Rd.lgR,
      child: Container(
        color: c.heroBg,
        child: Stack(alignment: Alignment.center, children: [
          Positioned(right: -48, top: -48, child: CircleAvatar(radius: 96, backgroundColor: c.heroDecoA.withValues(alpha: .55))),
          Positioned(left: -24, bottom: -24, child: CircleAvatar(radius: 48, backgroundColor: c.heroDecoB.withValues(alpha: .45))),
          Padding(padding: const EdgeInsets.all(Sp.s4), child: child),
        ]),
      ),
    );
  }
}

class _MockOffer extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return AppCard(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const IconTile(Icons.local_shipping_outlined),
          const SizedBox(width: Sp.s3),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('vm1a'), style: context.tt.labelMedium),
            Text(ref.t('vm1c'), style: context.tt.bodySmall),
          ])),
        ]),
        const SizedBox(height: Sp.s2),
        Text(ref.t('vm1b'), style: context.tt.displayMedium),
        Text(ref.t('vm1d'), style: context.tt.bodySmall),
      ]),
    );
  }
}

class _MockRates extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return AppCard(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        for (final r in const [('paper', '13'), ('iron', '29'), ('plastic', '15')])
          Padding(
            padding: const EdgeInsets.symmetric(vertical: Sp.s1),
            child: Row(children: [
              const IconTile(Icons.currency_rupee, size: 16),
              const SizedBox(width: Sp.s3),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ref.t(r.$1), style: context.tt.labelMedium),
                Text(ref.t('vm2'), style: context.tt.bodySmall),
              ])),
              Text('₹${r.$2}${ref.t('kg')}', style: context.tt.labelMedium),
            ]),
          ),
      ]),
    );
  }
}

class _MockReach extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return AppCard(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        for (final r in [(ref.t('vm3a'), '128'), (ref.t('vm3b'), '42')])
          Padding(
            padding: const EdgeInsets.symmetric(vertical: Sp.s1),
            child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Flexible(child: Text(r.$1, style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted))),
              Text(r.$2, style: context.tt.titleMedium),
            ]),
          ),
      ]),
    );
  }
}

class LanguageScreen extends ConsumerWidget {
  const LanguageScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lang = ref.watch(langProvider);
    final c = context.c;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.go('/onboarding')),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const _Dots(3),
        const SizedBox(height: Sp.s6),
        Text(ref.t('lt'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('lb'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        for (final l in const [('hi', 'hi', 'hiSub'), ('en', 'en', 'enSub')]) ...[
          OptionTile(
            selected: lang == l.$1,
            onTap: () => ref.read(langProvider.notifier).set(l.$1),
            title: ref.t(l.$2),
            subtitle: ref.t(l.$3),
          ),
          const SizedBox(height: Sp.s3),
        ],
      ]),
      footer: PrimaryButton(
        label: ref.t('cont'),
        onPressed: () async {
          final p = await SharedPreferences.getInstance();
          await p.setBool('ts_vendor_ob', true);
          if (context.mounted) context.go('/login');
        },
      ),
    );
  }
}
