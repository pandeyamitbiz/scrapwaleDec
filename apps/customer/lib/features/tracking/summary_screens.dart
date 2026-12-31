import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/errors.dart';
import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/charge_rows.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../orders/orders_screen.dart';

void _leave(BuildContext context) =>
    context.canPop() ? context.goBack() : context.go('/home');

/// Prototype `csSummary`: completed pickup, what was weighed, final total, rate card.
class SummaryScreen extends ConsumerStatefulWidget {
  const SummaryScreen({super.key, required this.orderId, this.prompt = false});
  final String orderId;

  /// Opened right after tracking: shows the "How was your pickup?" sheet.
  final bool prompt;
  @override
  ConsumerState<SummaryScreen> createState() => _SummaryScreenState();
}

class _SummaryScreenState extends ConsumerState<SummaryScreen>
    with LoadStateMixin {
  @override
  void initState() {
    super.initState();
    startLoad(
      'summary',
      load: ref.read(ordersProvider.notifier).refresh,
      onLoaded: () {
        final o = ref
            .read(ordersProvider)
            .where((e) => e.id == widget.orderId)
            .firstOrNull;
        if (widget.prompt && o != null && o.rating == null) _promptSheet(o);
      },
    );
  }

  void _promptSheet(Order o) {
    HapticFeedback.heavyImpact();
    showAppSheet<void>(context, (ctx) {
      return Consumer(
        builder: (ctx, r, _) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(r.t('smPromptT'), style: ctx.tt.titleMedium),
              const SizedBox(height: Sp.s2),
              Text(
                r.t('smPromptB', {'v': o.vendor}),
                style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted),
              ),
              const SizedBox(height: Sp.s3),
              PrimaryButton(
                label: r.t('smPromptYes'),
                icon: LucideIcons.star,
                onPressed: () {
                  Navigator.of(ctx).pop();
                  context.push('/rate/${o.id}');
                },
              ),
              Center(
                child: TextBtn(
                  label: r.t('smPromptNo'),
                  onPressed: () => Navigator.of(ctx).pop(),
                ),
              ),
            ],
          );
        },
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final o = ref
        .watch(ordersProvider)
        .where((e) => e.id == widget.orderId)
        .firstOrNull;
    final bar = Row(
      children: [
        IconBtn(
          icon: LucideIcons.arrowLeft,
          label: ref.t('smBack'),
          onTap: () => _leave(context),
        ),
        Text(ref.t('smT'), style: context.tt.labelLarge),
      ],
    );
    if (loadFailed) {
      return FlowScaffold(
        leading: bar,
        body: ErrorState(titleKey: 'smErrT', onRetry: retryLoad, pad: false),
      );
    }
    if (loading || o == null) {
      return FlowScaffold(
        leading: bar,
        body: const Column(
          children: [
            Skeleton(height: Sp.s16),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 2),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 2),
          ],
        ),
      );
    }
    final lines = o.weighed.isEmpty ? o.lines : o.weighed;
    final sub = lines.fold<double>(0, (a, l) => a + l.total);
    final tot = o.totalPaid ?? (o.paidTotal > 0 ? o.paidTotal : sub);
    final rated = o.rating != null;
    String avg(double v) =>
        v == v.roundToDouble() ? '${v.toInt()}' : v.toStringAsFixed(1);

    Widget card(Widget child) => Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(child: child),
    );

    return FlowScaffold(
      onRefresh: ref.read(ordersProvider.notifier).refresh,
      leading: bar,
      trailing: OrderIdTag(o.id),
      footer: rated
          ? PrimaryButton(
              label: ref.t('smHome'),
              onPressed: () => context.go('/home'),
            )
          : Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                PrimaryButton(
                  label: ref.t('smRate'),
                  icon: LucideIcons.star,
                  onPressed: () => context.push('/rate/${o.id}'),
                ),
                Center(
                  child: TextBtn(
                    label: ref.t('smHome'),
                    onPressed: () => context.go('/home'),
                  ),
                ),
              ],
            ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: Sp.s3),
            child: Align(
              alignment: Alignment.centerLeft,
              child: StatusChip(
                label: ref.t('smDone'),
                icon: LucideIcons.circleCheck,
                bg: c.successSubtle,
                fg: c.success,
              ),
            ),
          ),
          card(
            Column(
              children: [
                SumRow(ref.t('smWhen'), whenLabel(ref, o)),
                SumRow(
                  ref.t('smWhere'),
                  '${o.address.label}, ${o.address.line}',
                ),
                SumRow(
                  ref.t('smVendor'),
                  o.vendor,
                  vStyle: context.tt.labelMedium,
                ),
              ],
            ),
          ),
          card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('smPhotos'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                Wrap(
                  spacing: Sp.s2,
                  runSpacing: Sp.s2,
                  children: [
                    if (o.photos.isEmpty)
                      for (var n = 1; n <= 2; n++)
                        Semantics(
                          label: ref.t('smPhotoCap', {'n': n}),
                          image: true,
                          child: const IconTile(
                            LucideIcons.package,
                            size: 24,
                            box: Sp.s16,
                          ),
                        )
                    else
                      for (var n = 0; n < o.photos.length; n++)
                        PickupPhotoTile(
                          orderId: o.id,
                          photoId: o.photos[n],
                          label: ref.t('smPhotoCap', {'n': n + 1}),
                        ),
                  ],
                ),
              ],
            ),
          ),
          card(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('smItems'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                for (final l in lines)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: Sp.s1),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(l.name, style: context.tt.bodyMedium),
                              Text(
                                ref.t('smAt', {
                                  'q':
                                      '${l.qty == l.qty.roundToDouble() ? l.qty.toInt() : l.qty.toStringAsFixed(1)} ${ref.t(unitKey(l.unit))}',
                                  'r': fmtRate(l.rate),
                                }),
                                style: context.tt.bodySmall!.copyWith(
                                  color: c.textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Text(rupees(l.total), style: context.tt.bodyMedium),
                      ],
                    ),
                  ),
                Container(
                  margin: const EdgeInsets.only(top: Sp.s2),
                  padding: const EdgeInsets.only(top: Sp.s2),
                  decoration: BoxDecoration(
                    border: Border(top: BorderSide(color: c.border)),
                  ),
                  child: Column(
                    children: [
                      SumRow(ref.t('smSub'), rupees(sub)),
                      ChargeRows(o.charges),
                    ],
                  ),
                ),
                Container(
                  margin: const EdgeInsets.only(top: Sp.s2),
                  padding: const EdgeInsets.only(top: Sp.s3),
                  decoration: BoxDecoration(
                    border: Border(top: BorderSide(color: c.border)),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(ref.t('smTotal'), style: context.tt.labelLarge),
                      Text(rupees(tot), style: context.tt.titleMedium),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (o.estTotal.round() != tot.round())
            Padding(
              padding: const EdgeInsets.only(top: Sp.s2),
              child: Text(
                ref.t('smEst', {'e': rupees(o.estTotal)}),
                style: context.tt.bodySmall!.copyWith(color: c.textMuted),
              ),
            ),
          const SizedBox(height: Sp.s3),
          InvoiceButton(o.id),
          const SizedBox(height: Sp.s3),
          MessageBanner(kind: MsgKind.info, body: ref.t('smPaid')),
          if (rated)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: Row(
                children: [
                  StarIcon(size: 20, color: c.primary, filled: true),
                  const SizedBox(width: Sp.s1),
                  Flexible(
                    child: Text(
                      ref.t('smRated', {'n': avg(o.rating!)}),
                      style: context.tt.bodyMedium,
                    ),
                  ),
                ],
              ),
            )
          else
            card(
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    ref.t('smRateCard', {'v': o.vendor}),
                    style: context.tt.labelLarge,
                  ),
                  Text(
                    ref.t('smRateCardB'),
                    style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Prototype `csRate`: five points rated 1 to 5 plus an optional comment (labels come from the CRM config later).
class RateScreen extends ConsumerStatefulWidget {
  const RateScreen({super.key, required this.orderId});
  final String orderId;
  @override
  ConsumerState<RateScreen> createState() => _RateScreenState();
}

class _RateScreenState extends ConsumerState<RateScreen> {
  final _vals = List<int>.filled(5, 0);
  final _comment = TextEditingController();
  bool _err = false, _sending = false, _fail = false;
  String _failWhy = '';

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  int get _count => _vals.where((e) => e > 0).length;

  Future<void> _submit() async {
    if (_count < 5) {
      HapticFeedback.mediumImpact();
      setState(() => _err = true);
      return;
    }
    setState(() {
      _sending = true;
      _fail = false;
    });
    final avg = (_vals.reduce((a, b) => a + b) / 5 * 10).round() / 10;
    try {
      await ref.read(ordersProvider.notifier).rate(widget.orderId, avg);
    } catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _fail = true;
          _failWhy = errorText(ref, e, fallbackKey: 'rtFailB');
        });
      }
      return;
    }
    if (!mounted) return;
    HapticFeedback.heavyImpact();
    showToast(context, ref.t('rtThanks'));
    _leave(context);
  }

  @override
  Widget build(BuildContext context) {
    final o = ref
        .watch(ordersProvider)
        .where((e) => e.id == widget.orderId)
        .firstOrNull;
    final c = context.c;
    return FlowScaffold(
      leading: Row(
        children: [
          IconBtn(
            icon: LucideIcons.arrowLeft,
            label: ref.t('smBack'),
            onTap: _sending ? null : () => _leave(context),
          ),
          Text(ref.t('rtT'), style: context.tt.labelLarge),
        ],
      ),
      trailing: Padding(
        padding: const EdgeInsets.only(right: Sp.s2),
        child: Text(
          ref.t('rtCount', {'n': _count}),
          style: context.tt.bodySmall!.copyWith(color: c.textMuted),
        ),
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: Text(
              ref.t('rtSub', {'v': o?.vendor ?? ''}),
              style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
            ),
          ),
          if (_err)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: FieldMsg(ref.t('rtErr')),
            ),
          if (_fail)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: MessageBanner(
                kind: MsgKind.error,
                title: ref.t('rtFailT'),
                body: _failWhy.isEmpty ? ref.t('rtFailB') : _failWhy,
              ),
            ),
          for (var i = 0; i < 5; i++)
            Container(
              padding: const EdgeInsets.symmetric(vertical: Sp.s3),
              decoration: BoxDecoration(
                border: Border(bottom: BorderSide(color: c.border)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    ref.t('rtP${i + 1}'),
                    style: context.tt.labelMedium!.copyWith(
                      color: _err && _vals[i] == 0 ? c.dangerText : null,
                    ),
                  ),
                  Row(
                    children: [
                      for (var s = 1; s <= 5; s++)
                        Semantics(
                          label: ref.t('rtOf', {'n': s}),
                          button: true,
                          selected: _vals[i] == s,
                          child: InkResponse(
                            radius: 24,
                            onTap: () {
                              HapticFeedback.selectionClick();
                              setState(() {
                                _vals[i] = s;
                                _err = false;
                                _fail = false;
                              });
                            },
                            child: SizedBox(
                              width: Sp.s12,
                              height: Sp.s12,
                              child: Center(
                                child: StarIcon(
                                  size: 28,
                                  color: s <= _vals[i]
                                      ? c.primary
                                      : c.borderStrong,
                                  filled: s <= _vals[i],
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          const SizedBox(height: Sp.s4),
          LabeledField(
            label: ref.t('rtComment'),
            controller: _comment,
            hint: ref.t('rtCommentPh'),
            minLines: 3,
            maxLines: 3,
            maxLength: 300,
          ),
        ],
      ),
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          PrimaryButton(
            label: ref.t('rtSubmit'),
            loading: _sending,
            onPressed: _submit,
          ),
          Center(
            child: TextBtn(
              label: ref.t('rtSkip'),
              onPressed: _sending ? null : () => _leave(context),
            ),
          ),
        ],
      ),
    );
  }
}

/// A scrap photo the vendor took. Shows the real picture; the box icon appears only while it loads or if it cannot be opened.
class PickupPhotoTile extends ConsumerWidget {
  const PickupPhotoTile({
    super.key,
    required this.orderId,
    required this.photoId,
    required this.label,
  });
  final String orderId, photoId;
  final String label;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final photo = ref.watch(
      orderPhotoProvider((orderId: orderId, photoId: photoId)),
    );
    const placeholder = IconTile(LucideIcons.package, size: 24, box: Sp.s16);
    return Semantics(
      label: label,
      image: true,
      child: photo.when(
        loading: () => placeholder,
        error: (_, _) => GestureDetector(
          onTap: () => ref.invalidate(
            orderPhotoProvider((orderId: orderId, photoId: photoId)),
          ),
          child: placeholder,
        ),
        data: (bytes) => GestureDetector(
          onTap: () => showDialog<void>(
            context: context,
            builder: (_) => Dialog(
              backgroundColor: Colors.black,
              insetPadding: const EdgeInsets.all(Sp.s2),
              child: InteractiveViewer(
                child: Image.memory(bytes, fit: BoxFit.contain),
              ),
            ),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(Rd.sm),
            child: Image.memory(
              bytes,
              key: ValueKey('photo-$photoId'),
              width: Sp.s16,
              height: Sp.s16,
              fit: BoxFit.cover,
              cacheWidth: 200,
              errorBuilder: (_, _, _) => placeholder,
            ),
          ),
        ),
      ),
    );
  }
}
