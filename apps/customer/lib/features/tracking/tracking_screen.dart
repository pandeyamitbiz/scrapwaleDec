import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/charge_rows.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';
import '../orders/orders_screen.dart';
import 'pin_card.dart';

// TODO(backend): use the assigned vendor's real number from the order. Placeholder until then.

const _stepKeys = ['tkS1', 'tkS2', 'tkS3', 'tkS4', 'tkS5', 'tkS6'];

int _stageOf(OrderStatus s) => switch (s) {
  OrderStatus.searching => 0,
  OrderStatus.assigned => 1,
  OrderStatus.enroute => 2,
  OrderStatus.arrived => 3,
  OrderStatus.verifying => 4,
  _ => 5,
};

/// Prototype `SC.ctrack`: live status of one pickup.
/// Backend later: Supabase Realtime on the order row plus push deep links.
class TrackingScreen extends ConsumerStatefulWidget {
  const TrackingScreen({super.key, required this.orderId});
  final String orderId;
  @override
  ConsumerState<TrackingScreen> createState() => _TrackingScreenState();
}

class _TrackingScreenState extends ConsumerState<TrackingScreen>
    with SingleTickerProviderStateMixin, LoadStateMixin {
  late final AnimationController _drive = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 8),
  );
  Timer? _tick;
  OrderStatus? _last;
  bool _refreshedAtZero = false;

  @override
  void initState() {
    super.initState();
    startLoad('tracking', load: ref.read(ordersProvider.notifier).refresh);
    // One tick a second keeps the 10:00 countdown moving.
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final o = ref.read(ordersProvider.notifier).byId(widget.orderId);
      if (o == null || o.waitLeftS == null) return;
      // At 00:00 ask the server once what happened, so the message switches without waiting for the next poll.
      if (o.waitLeftNow() == 0 && !_refreshedAtZero) {
        _refreshedAtZero = true;
        ref.read(ordersProvider.notifier).refresh().catchError((_) {});
      }
      setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    _drive.dispose();
    super.dispose();
  }

  Widget _vendorCard(Order o, {bool dist = false}) {
    final c = context.c;
    final km = (1.2 * (1 - _drive.value)).toStringAsFixed(1);
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        child: Row(
          children: [
            const IconTile(LucideIcons.truck, size: 20),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(o.vendor, style: context.tt.labelLarge),
                  Row(
                    children: [
                      Icon(LucideIcons.star, size: 16, color: c.textMuted),
                      const SizedBox(width: Sp.s1),
                      Flexible(
                        child: Text(
                          '${ref.t('tkRate')}${dist ? ' · ${ref.t('tkDist', {'d': km})}' : ''}',
                          style: context.tt.bodySmall!.copyWith(
                            color: c.textMuted,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The wait for a vendor: a 10:00 countdown with a filling line, or the message that our team will assign one.
  Widget _waitCard(Order o) {
    final c = context.c;
    final left = o.waitLeftNow();
    if (o.adminReview || left == null || left <= 0) {
      return AppCard(
        child: Column(
          children: [
            const SizedBox(height: Sp.s2),
            IconTile(LucideIcons.clipboardCheck, size: 28, box: 56),
            const SizedBox(height: Sp.s3),
            Text(ref.t('tkRecvT'), textAlign: TextAlign.center, style: context.tt.titleMedium),
            const SizedBox(height: Sp.s2),
            Text(
              ref.t('tkRecvB'),
              textAlign: TextAlign.center,
              style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
            ),
            const SizedBox(height: Sp.s2),
          ],
        ),
      );
    }
    final total = (o.waitTotalS ?? 600).clamp(1, 86400);
    final mm = (left ~/ 60).toString().padLeft(2, '0');
    final ss = (left % 60).toString().padLeft(2, '0');
    return AppCard(
      child: Column(
        children: [
          const SizedBox(height: Sp.s2),
          Semantics(
            liveRegion: false,
            label: ref.t('tkWaitSem', {'m': left ~/ 60, 's': left % 60}),
            child: ExcludeSemantics(
              child: Text(
                '$mm:$ss',
                style: context.tt.displayMedium!.copyWith(
                  color: c.primary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
          ),
          const SizedBox(height: Sp.s3),
          _FillBar(value: (1 - left / total).clamp(0.0, 1.0)),
          const SizedBox(height: Sp.s4),
          Text(ref.t('tkH1'), textAlign: TextAlign.center, style: context.tt.titleMedium),
          const SizedBox(height: Sp.s1),
          Text(
            ref.t('tkWaitB'),
            textAlign: TextAlign.center,
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s2),
        ],
      ),
    );
  }

  Widget _stepper(int cur) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        child: Column(
          children: [
            for (var i = 0; i < _stepKeys.length; i++)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: Sp.s2),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: Sp.s6,
                      height: Sp.s6,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: c.sunken,
                        shape: BoxShape.circle,
                      ),
                      child: Text(
                        '${i + 1}',
                        style: context.tt.labelMedium!.copyWith(
                          color: i <= cur ? c.text : c.textMuted,
                        ),
                      ),
                    ),
                    const SizedBox(width: Sp.s3),
                    Flexible(
                      child: Text(
                        ref.t(_stepKeys[i]),
                        style:
                            (i == cur
                                    ? context.tt.labelMedium
                                    : context.tt.bodyMedium)!
                                .copyWith(
                                  color: i <= cur ? c.text : c.textMuted,
                                ),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _mapBox() {
    final c = context.c;
    const cx = .62, cy = .3, vx = .12, vy = .82;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: ClipRRect(
        borderRadius: Rd.lgR,
        child: SizedBox(
          height: Sp.s16 * 3,
          child: LayoutBuilder(
            builder: (_, box) {
              final w = box.maxWidth, h = box.maxHeight;
              final p = _drive.value;
              final x = vx + (cx - vx) * p, y = vy + (cy - vy) * p;
              return Stack(
                children: [
                  const Positioned.fill(child: MapBackdrop()),
                  Positioned(
                    left: cx * w - 24,
                    top: cy * h - 48,
                    child: const MapPin(icon: LucideIcons.house),
                  ),
                  Positioned(
                    left: x * w - 24,
                    top: y * h - 48,
                    child: MapPin(icon: LucideIcons.truck, color: c.accent),
                  ),
                  Positioned(
                    left: Sp.s3,
                    top: Sp.s3,
                    child: Container(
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
                          Text(
                            '●',
                            style: context.tt.labelMedium!.copyWith(
                              color: c.primary,
                            ),
                          ),
                          const SizedBox(width: Sp.s1),
                          Text(
                            ref.t('tkLive'),
                            style: context.tt.labelMedium!.copyWith(
                              color: c.primary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _lines(Order o, bool done) {
    final c = context.c;
    final run = o.runningTotal, weighed = o.weighed.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: Sp.s3),
          child: AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('tkLines'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                for (final l in o.lines)
                  if (l.actual != null)
                    SumRow(
                      '${l.name} · ${qtyLabel(ref, OrderLine(l.typeId, l.name, l.actual!))}',
                      rupees(l.total),
                      kColor: c.text,
                    )
                  else
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: Sp.s1),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            l.name,
                            style: context.tt.bodyMedium!.copyWith(
                              color: c.textMuted,
                            ),
                          ),
                          const Skeleton(height: 20, width: Sp.s12),
                        ],
                      ),
                    ),
                if (weighed && o.charges.total > 0) ChargeRows(o.charges),
                Container(
                  margin: const EdgeInsets.only(top: Sp.s2),
                  padding: const EdgeInsets.only(top: Sp.s3),
                  decoration: BoxDecoration(
                    border: Border(top: BorderSide(color: c.border)),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        ref.t(done ? 'tkFinal' : 'tkRun'),
                        style: context.tt.labelLarge,
                      ),
                      Text(rupees(run), style: context.tt.titleMedium),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        if (done)
          Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: Text(
              ref.t('tkEstNote', {'e': rupees(o.estTotal)}),
              style: context.tt.bodySmall!.copyWith(color: c.textMuted),
            ),
          ),
      ],
    );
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
          label: ref.t('tkBack'),
          onTap: () => context.go('/home'),
        ),
        Text(ref.t('tkT'), style: context.tt.labelLarge),
      ],
    );
    if (o == null) return FlowScaffold(leading: bar, body: const SizedBox());
    if (loadFailed) {
      return FlowScaffold(
        leading: bar,
        body: ErrorState(
          titleKey: 'tkErrT',
          bodyKey: 'tkErrB',
          onRetry: retryLoad,
          pad: false,
        ),
      );
    }
    if (loading) {
      return FlowScaffold(
        leading: bar,
        body: const Column(
          children: [
            Skeleton(height: Sp.s16 * 2),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 2),
          ],
        ),
      );
    }

    // Drive the van along the route while the vendor is en route.
    if (_last != o.status) {
      _last = o.status;
      if (o.status == OrderStatus.enroute) {
        _drive.forward(from: .4);
      } else if (_stageOf(o.status) > 2) {
        _drive.value = 1;
      }
    }

    final st = o.status;
    final cur = _stageOf(st);
    Widget noCancel() => Text(
      ref.t('tkNoCancel'),
      textAlign: TextAlign.center,
      style: context.tt.bodySmall!.copyWith(color: c.textMuted),
    );
    final cancelBtn = !o.canCancel
        ? noCancel()
        : Center(
            child: TextBtn(
              label: ref.t('tkCancel'),
              danger: true,
              onPressed: () => showCancelSheet(
                context,
                ref,
                o,
                onCancelled: () => context.go('/home'),
              ),
            ),
          );
    final phone = o.vendorPhone;
    final callBtn = phone == null
        ? const SizedBox()
        : PrimaryButton(
            label: ref.t('tkCall'),
            icon: LucideIcons.phone,
            onPressed: () => callNumber(context, ref, phone),
          );
    final pad = const EdgeInsets.only(top: Sp.s3);

    late final Widget hero;
    Widget? foot;
    switch (st) {
      case OrderStatus.searching:
        hero = Column(
          children: [
            Padding(padding: pad, child: _waitCard(o)),
            _stepper(cur),
          ],
        );
        foot = cancelBtn;
      case OrderStatus.assigned:
        hero = Column(
          children: [
            Padding(
              padding: pad,
              child: MessageBanner(
                kind: MsgKind.success,
                title: ref.t('tkH2'),
                body: ref.t('tkB2', {'v': o.vendor}),
              ),
            ),
            _vendorCard(o),
            _stepper(cur),
          ],
        );
        foot = Column(
          mainAxisSize: MainAxisSize.min,
          children: [callBtn, cancelBtn],
        );
      case OrderStatus.enroute:
        hero = AnimatedBuilder(
          animation: _drive,
          builder: (_, _) {
            final eta = (8 * (1 - _drive.value)).round();
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: pad,
                  child: Text(ref.t('tkH3'), style: context.tt.titleMedium),
                ),
                Text(
                  eta < 1 ? ref.t('tkEtaSoon') : ref.t('tkEta', {'n': eta}),
                  style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
                ),
                _mapBox(),
                _vendorCard(o, dist: true),
                _stepper(cur),
              ],
            );
          },
        );
        foot = Column(
          mainAxisSize: MainAxisSize.min,
          children: [callBtn, cancelBtn],
        );
      case OrderStatus.arrived:
        hero = Column(
          children: [
            Padding(
              padding: pad,
              child: MessageBanner(
                kind: MsgKind.success,
                icon: LucideIcons.mapPin,
                title: ref.t('tkH4'),
                body: ref.t('tkB4', {'v': o.vendor}),
              ),
            ),
            _vendorCard(o),
            _stepper(cur),
          ],
        );
        foot = Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            callBtn,
            const SizedBox(height: Sp.s3),
            noCancel(),
          ],
        );
      case OrderStatus.verifying:
        hero = Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: pad,
              child: Text(ref.t('tkH5'), style: context.tt.titleMedium),
            ),
            Text(
              ref.t('tkB5'),
              style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
            ),
            _lines(o, false),
          ],
        );
        foot = noCancel();
      case OrderStatus.completed:
        hero = Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: pad,
              child: MessageBanner(
                kind: MsgKind.success,
                title: ref.t('tkH6'),
                body: ref.t('tkB6'),
              ),
            ),
            _lines(o, true),
          ],
        );
        foot = PrimaryButton(
          label: ref.t('tkSum'),
          onPressed: () =>
              context.pushReplacement('/summary/${o.id}', extra: true),
        );
      case OrderStatus.cancelled:
        hero = Padding(
          padding: pad,
          child: MessageBanner(
            kind: MsgKind.warning,
            icon: LucideIcons.x,
            title: ref.t('st_cancel'),
            body: ref.t('tkCancelled'),
          ),
        );
    }

    // The PIN is shown while a vendor is on the job: they ask for it after paying.
    final pin = ref.watch(customerProvider).pin;
    final showPin = pin != null && const [OrderStatus.assigned, OrderStatus.enroute, OrderStatus.arrived, OrderStatus.verifying].contains(st);
    return FlowScaffold(
      onRefresh: ref.read(ordersProvider.notifier).refresh,
      leading: bar,
      trailing: OrderIdTag(o.id),
      footer: foot,
      body: showPin ? Column(children: [PinCard(pin: pin), hero]) : hero,
    );
  }
}

/// A line that fills from left to right as the wait goes on. Each second it glides to the next value.
class _FillBar extends StatelessWidget {
  const _FillBar({required this.value});
  final double value;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return ClipRRect(
      borderRadius: BorderRadius.circular(999),
      child: SizedBox(
        height: Sp.s2,
        child: TweenAnimationBuilder<double>(
          tween: Tween(end: value),
          duration: const Duration(seconds: 1),
          curve: Curves.linear,
          builder: (_, v, _) => LinearProgressIndicator(
            value: v,
            minHeight: Sp.s2,
            color: c.primary,
            backgroundColor: c.sunken,
          ),
        ),
      ),
    );
  }
}
