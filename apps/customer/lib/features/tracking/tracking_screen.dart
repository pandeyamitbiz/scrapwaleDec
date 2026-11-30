import 'dart:async';

import 'package:flutter/material.dart';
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
import '../orders/orders_screen.dart';

// TODO(backend): use the assigned vendor's real number from the order. Placeholder until then.
const kVendorPhone = '+91 90000 00001';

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
  int _radius = 3;
  Timer? _r1, _r2;
  OrderStatus? _last;

  @override
  void initState() {
    super.initState();
    startLoad('tracking', ms: 600);
    _r1 = Timer(
      const Duration(seconds: 3),
      () => mounted ? setState(() => _radius = 5) : null,
    );
    _r2 = Timer(
      const Duration(seconds: 6),
      () => mounted ? setState(() => _radius = 8) : null,
    );
  }

  @override
  void dispose() {
    _r1?.cancel();
    _r2?.cancel();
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

  Widget _radar() => const _Radar();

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
    final showN = done ? o.lines.length : o.weighed.length;
    final bonus = showN > 0 ? o.bonus : 0;
    final run = o.weighed.fold<double>(0, (a, l) => a + l.total) + bonus;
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
                for (var i = 0; i < o.lines.length; i++)
                  if (i < o.weighed.length)
                    SumRow(
                      '${ref.t('n_${o.weighed[i].typeId}')} · ${qtyLabel(ref, o.weighed[i])}',
                      rupees(o.weighed[i].total),
                      kColor: c.text,
                    )
                  else
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: Sp.s1),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            ref.t('n_${o.lines[i].typeId}'),
                            style: context.tt.bodyMedium!.copyWith(
                              color: c.textMuted,
                            ),
                          ),
                          const Skeleton(height: 20, width: Sp.s12),
                        ],
                      ),
                    ),
                if (bonus > 0)
                  SumRow(
                    ref.t('tkBonus'),
                    '+${rupees(bonus)}',
                    vStyle: context.tt.bodyMedium!.copyWith(color: c.success),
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
        Padding(
          padding: const EdgeInsets.only(top: Sp.s3),
          child: AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('tkPhotos'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                Row(
                  children: [
                    for (var i = 0; i < 2; i++)
                      Padding(
                        padding: const EdgeInsets.only(right: Sp.s2),
                        child: done || showN > i
                            ? const IconTile(
                                LucideIcons.package,
                                size: 24,
                                box: Sp.s16,
                              )
                            : const Skeleton(height: Sp.s16, width: Sp.s16),
                      ),
                  ],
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
    final cancelBtn = Center(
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
    final callBtn = PrimaryButton(
      label: ref.t('tkCall'),
      icon: LucideIcons.phone,
      onPressed: () => callNumber(context, ref, kVendorPhone),
    );
    Widget noCancel() => Text(
      ref.t('tkNoCancel'),
      textAlign: TextAlign.center,
      style: context.tt.bodySmall!.copyWith(color: c.textMuted),
    );
    final pad = const EdgeInsets.only(top: Sp.s3);

    late final Widget hero;
    Widget? foot;
    switch (st) {
      case OrderStatus.searching:
        hero = Column(
          children: [
            Padding(
              padding: pad,
              child: AppCard(
                child: Column(
                  children: [
                    _radar(),
                    Text(
                      ref.t('tkH1'),
                      style: context.tt.titleMedium,
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: Sp.s1),
                    Text(
                      ref.t('tkB1'),
                      style: context.tt.bodyMedium!.copyWith(
                        color: c.textMuted,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: Sp.s3),
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        ref.t('tkR', {'n': _radius}),
                        style: context.tt.labelMedium!.copyWith(
                          color: c.primary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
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

    return FlowScaffold(leading: bar, footer: foot, body: hero);
  }
}

/// `.ctr`: three pulsing rings around a truck badge (stops animating when reduced motion is on).
class _Radar extends StatefulWidget {
  const _Radar();
  @override
  State<_Radar> createState() => _RadarState();
}

class _RadarState extends State<_Radar> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  )..repeat();

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final still = MediaQuery.of(context).disableAnimations;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Sp.s4),
      child: SizedBox(
        width: Sp.s16 * 2,
        height: Sp.s16 * 2,
        child: AnimatedBuilder(
          animation: _a,
          builder: (_, _) => Stack(
            alignment: Alignment.center,
            children: [
              for (var i = 0; i < 3; i++)
                () {
                  final t = still ? .5 : ((_a.value + i * (1 / 3)) % 1.0);
                  final scale = .4 + 1.2 * t;
                  return Opacity(
                    opacity: still ? .3 : .7 * (1 - t),
                    child: Transform.scale(
                      scale: scale.clamp(.4, 1.6) > 1 ? 1 : scale,
                      child: Container(
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: c.primary, width: 2),
                        ),
                      ),
                    ),
                  );
                }(),
              Container(
                width: Sp.s16 * 2 * .32,
                height: Sp.s16 * 2 * .32,
                decoration: BoxDecoration(
                  color: c.primarySubtle,
                  shape: BoxShape.circle,
                ),
                child: Icon(LucideIcons.truck, size: 24, color: c.primary),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
