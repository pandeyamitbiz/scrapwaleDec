import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';

/// Mock offers API. type: bonus | boost | code. Backend later: offers table resolved per profile.
class Offer {
  const Offer(
    this.id,
    this.type,
    this.title,
    this.body, {
    this.auto = true,
    this.code,
    this.exp,
  });
  final String id, type, title, body;
  final bool auto;
  final String? code, exp;
}

/// Codes the customer saved in this session (profile-scoped).
class SavedCodes extends Notifier<List<(Profile, Offer)>> {
  @override
  List<(Profile, Offer)> build() => const [];
  void add(Profile p, Offer o) => state = [...state, (p, o)];
}

final savedCodesProvider = NotifierProvider<SavedCodes, List<(Profile, Offer)>>(
  SavedCodes.new,
);

List<Offer> offersFor(WidgetRef ref, Profile p) {
  final fresh = !ref
      .watch(ordersProvider)
      .any((o) => o.profile == Profile.household);
  final saved = ref
      .watch(savedCodesProvider)
      .where((e) => e.$1 == p)
      .map((e) => e.$2);
  final base = p == Profile.household
      ? [
          if (fresh) const Offer('nub', 'bonus', 'cfNubT', 'cfNubB'),
          const Offer(
            'paper',
            'boost',
            'cfBoostPaper',
            'cfBoostPaperB',
            exp: '18 Nov',
          ),
        ]
      : [
          const Offer(
            'metal',
            'boost',
            'cfBoostMetal',
            'cfBoostMetalB',
            exp: '18 Nov',
          ),
        ];
  return [...saved, ...base];
}

Widget _bar(WidgetRef ref, BuildContext context, String title) => Row(
  children: [
    IconBtn(
      icon: LucideIcons.arrowLeft,
      label: ref.t('bk'),
      onTap: () => context.pop(),
    ),
    Text(title, style: context.tt.labelLarge),
  ],
);

/// Prototype `SC.coffers`.
class OffersScreen extends ConsumerStatefulWidget {
  const OffersScreen({super.key});
  @override
  ConsumerState<OffersScreen> createState() => _OffersScreenState();
}

class _OffersScreenState extends ConsumerState<OffersScreen>
    with LoadStateMixin {
  String _cs = 'none'; // none | checking | bad | exp | dup
  final _code = TextEditingController();

  @override
  void initState() {
    super.initState();
    startLoad('coupons');
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _apply() async {
    final p = ref.read(customerProvider).active;
    final v = _code.text.trim().toUpperCase();
    if (v.isEmpty) {
      setState(() => _cs = 'bad');
      return;
    }
    if (ref.read(savedCodesProvider).any((e) => e.$1 == p && e.$2.code == v)) {
      setState(() => _cs = 'dup');
      return;
    }
    setState(() => _cs = 'checking');
    await Future<void>.delayed(const Duration(milliseconds: 800));
    if (!mounted) return;
    if (v == 'EXTRA25' && p == Profile.household) {
      ref
          .read(savedCodesProvider.notifier)
          .add(
            p,
            Offer(
              'c$v',
              'code',
              'cfExtraT',
              'cfExtraB',
              auto: false,
              code: v,
              exp: '30 Nov',
            ),
          );
      _code.clear();
      setState(() => _cs = 'none');
      showToast(context, ref.t('cfSaved'));
    } else {
      setState(() => _cs = v == 'OLD10' ? 'exp' : 'bad');
    }
  }

  Widget _card(Offer o) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Flexible(
                  child: Text(ref.t(o.title), style: context.tt.labelLarge),
                ),
                if (o.type == 'bonus')
                  StatusChip(
                    label: ref.t('cfNubTag'),
                    icon: LucideIcons.check,
                    bg: c.successSubtle,
                    fg: c.success,
                  )
                else if (o.type == 'boost')
                  StatusChip(
                    label: ref.t('cfBoost'),
                    icon: LucideIcons.star,
                    bg: c.infoSubtle,
                    fg: c.info,
                  ),
              ],
            ),
            const SizedBox(height: Sp.s1),
            Text(
              ref.t(o.body),
              style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
            ),
            if (o.code != null)
              Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: Row(
                  children: [
                    Container(
                      height: Sp.s8,
                      padding: const EdgeInsets.symmetric(horizontal: Sp.s3),
                      decoration: BoxDecoration(
                        color: c.primarySubtle,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: c.primary),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(LucideIcons.tag, size: 16, color: c.primary),
                          const SizedBox(width: Sp.s1),
                          Text(
                            o.code!,
                            style: context.tt.labelMedium!.copyWith(
                              color: c.primary,
                              letterSpacing: 1.2,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: Sp.s2),
                    SizedBox(
                      height: Sp.s8,
                      child: TextBtn(
                        label: ref.t('cfCopy'),
                        compact: true,
                        flush: true,
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: o.code!));
                          showToast(context, ref.t('cfCopied'));
                        },
                      ),
                    ),
                    SizedBox(
                      height: Sp.s8,
                      child: TextBtn(
                        label: ref.t('cfShare'),
                        compact: true,
                        flush: true,
                        onPressed: () => shareText(context, ref, ref.t('cfShareText', {'c': o.code!})),
                      ),
                    ),
                  ],
                ),
              ),
            if (o.exp != null)
              Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: Text(
                  ref.t('cfValid', {'d': o.exp!}),
                  style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _sec(String key, List<Offer> list) {
    if (list.isEmpty) return const SizedBox();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: Sp.s5),
          child: Text(
            ref.t(key),
            style: context.tt.labelMedium!.copyWith(color: context.c.textMuted),
          ),
        ),
        for (final o in list) _card(o),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    final bar = _bar(ref, context, ref.t('cfT'));
    if (loadFailed) {
      return FlowScaffold(
        leading: bar,
        body: ErrorState(titleKey: 'cfErrT', onRetry: retryLoad, pad: false),
      );
    }
    if (loading) {
      return FlowScaffold(
        leading: bar,
        body: const Column(
          children: [
            Skeleton(height: Sp.s16),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 1.5),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 1.5),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 1.5),
          ],
        ),
      );
    }
    final list = offersFor(ref, cs.active);
    final bad = _cs == 'bad' || _cs == 'exp' || _cs == 'dup';
    return FlowScaffold(
      leading: bar,
      footer: PrimaryButton(
        label: ref.t('cfUse'),
        onPressed: () => context.push('/pickup'),
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('cfSub', {'p': profileLabel(ref, cs.active)}),
            style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          Text(ref.t('cfCode'), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s2),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: LabeledField(
                  label: '',
                  controller: _code,
                  hint: ref.t('cfCodePh'),
                  prefixIcon: LucideIcons.tag,
                  capitalize: true,
                  onChanged: (_) {
                    if (bad) setState(() => _cs = 'none');
                  },
                ),
              ),
              const SizedBox(width: Sp.s2),
              SecondaryButton(
                fit: true,
                label: ref.t(_cs == 'checking' ? 'cfChecking' : 'cfApply'),
                onPressed: _cs == 'checking' ? null : _apply,
              ),
            ],
          ),
          if (bad)
            FieldMsg(
              ref.t(
                _cs == 'bad' ? 'cfBad' : (_cs == 'exp' ? 'cfExp' : 'cfDup'),
              ),
            ),
          _sec('cfAutoH', list.where((o) => o.auto).toList()),
          _sec('cfCodeH', list.where((o) => !o.auto).toList()),
          if (list.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s4),
              child: EmptyCard(
                icon: LucideIcons.tag,
                title: ref.t('cfNoneT'),
                body: ref.t('cfNoneB'),
              ),
            ),
        ],
      ),
    );
  }
}

/// Mock ratings vendors gave this customer (mutual ratings). Backend later: ratings table.
class _Ratings {
  const _Ratings(this.avg, this.n, this.p, this.rec);
  final double avg;
  final int n;
  final List<double> p;
  final List<(String, String, int, String)> rec;
}

const _ratings = {
  Profile.household: _Ratings(
    4.6,
    12,
    [4.8, 4.4, 4.7, 4.9, 4.3],
    [
      (
        'Sharma Scrap Traders',
        '10 Nov',
        5,
        'Scrap was ready and the person was polite.',
      ),
      ('Gupta Recyclers', '2 Nov', 4, 'Easy to find the house.'),
      ('Sharma Scrap Traders', '21 Oct', 5, ''),
    ],
  ),
  Profile.industry: _Ratings(
    4.4,
    5,
    [4.6, 4.2, 4.4, 4.6, 4.2],
    [
      ('Nova Metals', '6 Nov', 5, 'Loaded and ready. Weight matched.'),
      ('Nova Metals', '22 Oct', 4, ''),
    ],
  ),
};

String ratingsSub(WidgetRef ref, Profile p) {
  final d = _ratings[p];
  return d == null ? ref.t('acRrNone') : ref.t('acRrS', {'a': d.avg, 'n': d.n});
}

/// Prototype `SC.cratings`.
class RatingsReceivedScreen extends ConsumerStatefulWidget {
  const RatingsReceivedScreen({super.key});
  @override
  ConsumerState<RatingsReceivedScreen> createState() =>
      _RatingsReceivedScreenState();
}

class _RatingsReceivedScreenState extends ConsumerState<RatingsReceivedScreen>
    with LoadStateMixin {
  @override
  void initState() {
    super.initState();
    startLoad('ratings');
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final cs = ref.watch(customerProvider);
    final bar = _bar(ref, context, ref.t('rrT'));
    if (loadFailed) {
      return FlowScaffold(
        leading: bar,
        body: ErrorState(titleKey: 'rrErrT', onRetry: retryLoad, pad: false),
      );
    }
    if (loading) {
      return FlowScaffold(
        leading: bar,
        body: const Column(
          children: [
            Skeleton(height: Sp.s16 * 1.5),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 3),
          ],
        ),
      );
    }
    final d = _ratings[cs.active];
    if (d == null) {
      return FlowScaffold(
        leading: bar,
        topPad: Sp.s4,
        body: EmptyCard(
          icon: LucideIcons.star,
          title: ref.t('rrNoneT'),
          body: ref.t('rrNoneB'),
        ),
      );
    }
    return FlowScaffold(
      leading: bar,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('rrSub'),
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          AppCard(
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    StarIcon(size: 32, color: c.primary, filled: true),
                    const SizedBox(width: Sp.s2),
                    Text('${d.avg}', style: context.tt.displayMedium),
                  ],
                ),
                Text(
                  ref.t('rrAvg', {'n': d.n}),
                  style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
                ),
              ],
            ),
          ),
          const SizedBox(height: Sp.s3),
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('rrBy'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                for (var i = 0; i < d.p.length; i++)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: Sp.s2),
                    child: Semantics(
                      label:
                          '${ref.t('rrP${i + 1}')}: ${ref.t('rrStars', {'n': d.p[i]})}',
                      child: Column(
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Flexible(
                                child: Text(
                                  ref.t('rrP${i + 1}'),
                                  style: context.tt.bodyMedium,
                                ),
                              ),
                              Text('${d.p[i]}', style: context.tt.labelMedium),
                            ],
                          ),
                          const SizedBox(height: Sp.s1),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(4),
                            child: LinearProgressIndicator(
                              value: d.p[i] / 5,
                              minHeight: Sp.s1,
                              color: c.primary,
                              backgroundColor: c.sunken,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s5),
            child: Text(
              ref.t('rrRecent'),
              style: context.tt.labelMedium!.copyWith(color: c.textMuted),
            ),
          ),
          for (final r in d.rec)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(
                          child: Text(r.$1, style: context.tt.labelMedium),
                        ),
                        Text(
                          r.$2,
                          style: context.tt.bodySmall!.copyWith(
                            color: c.textMuted,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: Sp.s1),
                    Semantics(
                      label: ref.t('rrStars', {'n': r.$3}),
                      child: Row(
                        children: [
                          for (var n = 1; n <= 5; n++)
                            Padding(
                              padding: const EdgeInsets.only(right: 2),
                              child: StarIcon(
                                size: 16,
                                color: n <= r.$3 ? c.primary : c.text,
                                filled: n <= r.$3,
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (r.$4.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: Sp.s2),
                        child: Text(r.$4, style: context.tt.bodyMedium),
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
