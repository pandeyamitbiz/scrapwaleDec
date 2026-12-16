import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';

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

/// Ratings the vendors gave this customer, for the active profile.
List<ReceivedRating> _mine(List<ReceivedRating> all, Profile p) => all.where((r) => r.profile == p).toList();

double _avg(List<ReceivedRating> l) => l.isEmpty ? 0 : (l.fold<int>(0, (a, r) => a + r.stars) / l.length * 10).round() / 10;

/// "4.6 from 12 pickups", or "No ratings yet" while the list is loading or empty.
String ratingsSub(WidgetRef ref, Profile p) {
  final l = _mine(ref.watch(receivedRatingsProvider).value ?? const [], p);
  return l.isEmpty ? ref.t('acRrNone') : ref.t('acRrS', {'a': _avg(l), 'n': l.length});
}

/// Prototype `SC.cratings`.
class RatingsReceivedScreen extends ConsumerStatefulWidget {
  const RatingsReceivedScreen({super.key});
  @override
  ConsumerState<RatingsReceivedScreen> createState() => _RatingsReceivedScreenState();
}

class _RatingsReceivedScreenState extends ConsumerState<RatingsReceivedScreen> with LoadStateMixin {
  @override
  void initState() {
    super.initState();
    startLoad('ratings', load: () async {
      ref.invalidate(receivedRatingsProvider);
      await ref.read(receivedRatingsProvider.future);
    });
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
    final list = _mine(ref.watch(receivedRatingsProvider).value ?? const [], cs.active);
    if (list.isEmpty) {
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
                    Text('${_avg(list)}', style: context.tt.displayMedium),
                  ],
                ),
                Text(
                  ref.t('rrAvg', {'n': list.length}),
                  style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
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
          for (final r in list.take(20))
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(child: Text(r.from, style: context.tt.labelMedium)),
                        Text(
                          dateLabel(r.at),
                          style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                        ),
                      ],
                    ),
                    const SizedBox(height: Sp.s1),
                    Semantics(
                      label: ref.t('rrStars', {'n': r.stars}),
                      child: Row(
                        children: [
                          for (var n = 1; n <= 5; n++)
                            Padding(
                              padding: const EdgeInsets.only(right: 2),
                              child: StarIcon(
                                size: 16,
                                color: n <= r.stars ? c.primary : c.text,
                                filled: n <= r.stars,
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (r.comment.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: Sp.s2),
                        child: Text(r.comment, style: context.tt.bodyMedium),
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
