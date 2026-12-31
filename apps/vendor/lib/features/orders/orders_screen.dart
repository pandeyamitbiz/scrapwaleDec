import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/vendor_data.dart';

class OrdersScreen extends ConsumerStatefulWidget {
  const OrdersScreen({super.key, required this.onGoHome});
  final VoidCallback onGoHome;
  @override
  ConsumerState<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends ConsumerState<OrdersScreen> {
  bool _past = false;
  String? _sel;

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(pickupsProvider);

    // Detail view replaces the list; system back returns to the list.
    final sel = async.value?.where((p) => p.id == _sel).firstOrNull;
    return PopScope(
      canPop: sel == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _sel = null);
      },
      child: sel != null ? _Detail(p: sel, onBack: () => setState(() => _sel = null)) : _list(async),
    );
  }

  Widget _list(AsyncValue<List<Pickup>> async) {
    Widget head() => Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s2),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('oT'), style: context.tt.titleMedium),
            Text(ref.t('oSub'), style: context.tt.bodySmall),
          ]),
        );

    Widget seg() => Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s1),
          child: Row(children: [
            ChoiceChipX(label: ref.t('oAct'), selected: !_past, onTap: () => setState(() => _past = false)),
            const SizedBox(width: Sp.s2),
            ChoiceChipX(label: ref.t('oPast'), selected: _past, onTap: () => setState(() => _past = true)),
          ]),
        );

    return async.when(
      loading: () => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head(),
        seg(),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [for (var i = 0; i < 3; i++) const Padding(padding: EdgeInsets.only(bottom: Sp.s3), child: Skeleton(height: Sp.s16 * 2))]),
        ),
      ]),
      error: (_, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head(),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [
            MessageBanner(kind: MsgKind.error, title: ref.t('oErrT'), body: ref.t('errB')),
            const SizedBox(height: Sp.s4),
            PrimaryButton(label: ref.t('retry'), onPressed: () => ref.invalidate(pickupsProvider)),
          ]),
        ),
      ]),
      data: (all) {
        final rows = all.where((p) => p.past == _past).toList();
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          head(),
          seg(),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.refresh(pickupsProvider.future),
              child: rows.isEmpty
                  ? ListView(padding: const EdgeInsets.all(Sp.s4), children: [_empty()])
                  : ListView(padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4), children: [
                      for (final p in rows) _PickupCard(p: p, onTap: () => setState(() => _sel = p.id)),
                    ]),
            ),
          ),
        ]);
      },
    );
  }

  Widget _empty() {
    final act = !_past;
    return AppCard(
      padding: const EdgeInsets.all(Sp.s6),
      child: Column(children: [
        BigTile(icon: act ? Icons.local_shipping_outlined : Icons.assignment_outlined, kind: 'wait'),
        const SizedBox(height: Sp.s3),
        Text(ref.t(act ? 'oeAT' : 'oePT'), style: context.tt.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: Sp.s1),
        Text(ref.t(act ? 'oeAB' : 'oePB'), style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted), textAlign: TextAlign.center),
        if (act) ...[const SizedBox(height: Sp.s4), PrimaryButton(label: ref.t('oeAA'), onPressed: widget.onGoHome)],
      ]),
    );
  }
}

class _StatusChip extends ConsumerWidget {
  const _StatusChip(this.s);
  final PickupStatus s;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final (bg, fg, icon) = switch (s) {
      PickupStatus.done => (c.successSubtle, c.success, Icons.check_circle_outline),
      PickupStatus.cancel => (c.dangerSubtle, c.dangerText, Icons.close),
      PickupStatus.ontheway => (c.warningSubtle, c.warning, Icons.local_shipping_outlined),
      PickupStatus.arrived => (c.successSubtle, c.success, Icons.place_outlined),
      PickupStatus.verifying => (c.warningSubtle, c.warning, Icons.scale_outlined),
      PickupStatus.disputed => (c.dangerSubtle, c.dangerText, Icons.report_problem_outlined),
      PickupStatus.accepted => (c.infoSubtle, c.info, Icons.check),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: Sp.s2, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 16, color: fg),
        const SizedBox(width: Sp.s1),
        Text(ref.t('st_${s.name}'), style: context.tt.bodySmall!.copyWith(color: fg, fontWeight: FontWeight.w500)),
      ]),
    );
  }
}

class _PickupCard extends ConsumerWidget {
  const _PickupCard({required this.p, required this.onTap});
  final Pickup p;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final cancelled = p.status == PickupStatus.cancel;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: InkWell(
        borderRadius: Rd.lgR,
        onTap: onTap,
        child: AppCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              _StatusChip(p.status),
              Text(p.when, style: context.tt.bodySmall),
            ]),
            const SizedBox(height: Sp.s3),
            Text(p.name, style: context.tt.labelLarge),
            const SizedBox(height: Sp.s1),
            Row(children: [
              const IconTile(Icons.place_outlined, size: 16),
              const SizedBox(width: Sp.s3),
              Expanded(child: Text(p.area, style: context.tt.bodyMedium!.copyWith(color: c.textMuted))),
            ]),
            const SizedBox(height: Sp.s1),
            Row(children: [
              const IconTile(Icons.inventory_2_outlined, size: 16),
              const SizedBox(width: Sp.s3),
              Expanded(child: Text(p.items, style: context.tt.bodyMedium)),
            ]),
            const SizedBox(height: Sp.s2),
            Text(
              ref.t(p.status == PickupStatus.done ? 'oFinL' : 'oEstL', {'p': p.price}),
              style: context.tt.titleMedium!.copyWith(
                color: cancelled ? c.textMuted : c.text,
                decoration: cancelled ? TextDecoration.lineThrough : null,
              ),
            ),
            if (cancelled) Text(ref.t('oCancelNote'), style: context.tt.bodySmall),
          ]),
        ),
      ),
    );
  }
}

class _Detail extends ConsumerWidget {
  const _Detail({required this.p, required this.onBack});
  final Pickup p;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final live = !p.past;
    final at = switch (p.status) {
      PickupStatus.accepted => 0,
      PickupStatus.ontheway || PickupStatus.arrived => 1,
      PickupStatus.verifying || PickupStatus.disputed || PickupStatus.done => 2,
      PickupStatus.cancel => -1,
    };
    void openTrip() => context.push('/trip', extra: p.id).then((_) => ref.invalidate(pickupsProvider));

    Widget row(String k, Widget v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: Sp.s2),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(flex: 2, child: Text(ref.t(k), style: context.tt.bodyMedium!.copyWith(color: c.textMuted))),
            const SizedBox(width: Sp.s3),
            Expanded(flex: 3, child: Align(alignment: Alignment.centerRight, child: v)),
          ]),
        );

    final main = switch (p.status) {
      PickupStatus.accepted => PrimaryButton(label: ref.t('dStart'), icon: Icons.local_shipping_outlined, onPressed: openTrip),
      PickupStatus.ontheway => PrimaryButton(label: ref.t('dArrive'), icon: Icons.place_outlined, onPressed: openTrip),
      PickupStatus.arrived => PrimaryButton(label: ref.t('trWeigh'), icon: Icons.scale_outlined, onPressed: openTrip),
      PickupStatus.verifying || PickupStatus.disputed => PrimaryButton(label: ref.t('trOpen'), onPressed: openTrip),
      _ => null,
    };

    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s2, Sp.s2, Sp.s4, 0),
        child: Row(children: [
          BackBtn(onTap: onBack),
          Text(ref.t('dBack'), style: context.tt.labelLarge),
        ]),
      ),
      Expanded(
        child: RefreshList(onRefresh: () async => ref.refresh(pickupsProvider.future), padding: const EdgeInsets.all(Sp.s4), children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [_StatusChip(p.status), Text(p.when, style: context.tt.bodySmall)]),
          const SizedBox(height: Sp.s3),
          AppCard(
            child: Column(children: [
              row('dCust', Text(p.name, style: context.tt.labelMedium, textAlign: TextAlign.right)),
              row('dAddr', Text(live ? p.addr : p.area, style: context.tt.bodyMedium, textAlign: TextAlign.right)),
              if (!live) Align(alignment: Alignment.centerRight, child: Text(ref.t('dAreaOnly'), style: context.tt.bodySmall, textAlign: TextAlign.right)),
              row('dItems', Text(p.items, style: context.tt.bodyMedium, textAlign: TextAlign.right)),
              row(p.status == PickupStatus.done ? 'dFin' : 'dEst', Text(p.price, style: context.tt.titleMedium)),
            ]),
          ),
          if (p.status != PickupStatus.cancel) ...[
            const SizedBox(height: Sp.s3),
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                for (var i = 0; i < 3; i++)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: Sp.s1),
                    child: Row(children: [
                      Icon(i <= at ? Icons.check_circle : Icons.radio_button_unchecked, size: 20, color: i <= at ? c.primary : c.borderStrong),
                      const SizedBox(width: Sp.s3),
                      Text(ref.t('tl${i + 1}'), style: (i == at ? context.tt.labelMedium : context.tt.bodyMedium)!.copyWith(color: i <= at ? c.text : c.textMuted)),
                    ]),
                  ),
              ]),
            ),
          ],
          const SizedBox(height: Sp.s3),
          p.status == PickupStatus.cancel
              ? MessageBanner(kind: MsgKind.warning, title: ref.t('st_cancel'), body: ref.t('oCancelNote'))
              : p.status == PickupStatus.disputed
                  ? MessageBanner(kind: MsgKind.error, title: ref.t('dsT'), body: ref.t('dsB'))
                  : MessageBanner(kind: MsgKind.info, body: ref.t('dNote')),
        ]),
      ),
      if (main != null)
        Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s3),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            main,
            TextBtn(label: ref.t('dCall'), icon: Icons.phone_outlined, onPressed: () => callNumber(context, ref, p.phone.isEmpty ? kCustomerPhone : p.phone)),
          ]),
        ),
    ]);
  }
}
