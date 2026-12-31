import 'package:flutter/material.dart';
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
import '../home/common.dart';

/// "Today, 4:45 PM" / "Tomorrow, 11 AM–1 PM" / "10 Nov, 11:15 AM".
String whenLabel(WidgetRef ref, Order o) {
  if (o.slot != null) return o.slot!;
  if (o.isActive) return '${ref.t('today')}, ${timeLabel(o.createdAt)}';
  return '${dateLabel(o.createdAt)}, ${timeLabel(o.createdAt)}';
}

/// Prototype `SC.corders`: header + profile chip, Upcoming/Completed/Cancelled chips, pickup cards.
class OrdersTab extends ConsumerStatefulWidget {
  const OrdersTab({super.key});
  @override
  ConsumerState<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends ConsumerState<OrdersTab> with LoadStateMixin {
  int _seg = 0;

  @override
  void initState() {
    super.initState();
    startLoad('orders', load: ref.read(ordersProvider.notifier).refresh);
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    final c = context.c;
    final all = ref
        .watch(ordersProvider)
        .where((o) => o.profile == cs.active)
        .toList();
    final lists = [
      all.where((o) => o.isActive).toList(),
      all.where((o) => o.status == OrderStatus.completed).toList(),
      all.where((o) => o.status == OrderStatus.cancelled).toList(),
    ];
    final rows = lists[_seg];
    const segs = ['coUp', 'coDone', 'coCan'];
    final empty = const [
      ('ceUpT', 'ceUpB', LucideIcons.truck),
      ('ceDoneT', 'ceDoneB', LucideIcons.clipboardList),
      ('ceCanT', 'ceCanB', LucideIcons.x),
    ][_seg];

    return Column(
      children: [
        TabHeader(
          title: ref.t('coT'),
          subtitle: ref.t('coSub'),
          trailing: const Padding(
            padding: EdgeInsets.only(right: Sp.s2),
            child: ProfileChip(),
          ),
        ),
        SizedBox(
          height: Sp.s10,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: Sp.s4),
            itemCount: segs.length,
            separatorBuilder: (_, _) => const SizedBox(width: Sp.s2),
            itemBuilder: (_, k) => Center(
              child: ChoiceChipX(
                label: ref.t(segs[k]),
                selected: _seg == k,
                onTap: () => setState(() => _seg = k),
              ),
            ),
          ),
        ),
        Expanded(
          child: loadFailed
              ? SingleChildScrollView(
                  child: ErrorState(titleKey: 'coErrT', onRetry: retryLoad),
                )
              : loading
              ? const Padding(
                  padding: EdgeInsets.all(Sp.s4),
                  child: Column(
                    children: [
                      Skeleton(height: Sp.s16 * 2),
                      SizedBox(height: Sp.s3),
                      Skeleton(height: Sp.s16 * 2),
                      SizedBox(height: Sp.s3),
                      Skeleton(height: Sp.s16 * 2),
                    ],
                  ),
                )
              : rows.isEmpty
              ? RefreshList(
                  onRefresh: ref.read(ordersProvider.notifier).refresh,
                  padding: const EdgeInsets.fromLTRB(
                    Sp.s4,
                    Sp.s3,
                    Sp.s4,
                    Sp.s4,
                  ),
                  children: [
                    EmptyCard(
                      icon: empty.$3,
                      title: ref.t(empty.$1),
                      body: ref.t(empty.$2),
                      action: _seg == 0
                          ? PrimaryButton(
                              label: ref.t('ceUpA'),
                              onPressed: () => context.push('/pickup'),
                            )
                          : null,
                    ),
                  ],
                )
              : RefreshList(
                  onRefresh: ref.read(ordersProvider.notifier).refresh,
                  padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4),
                  children: [
                    for (final o in rows)
                      Padding(
                        padding: const EdgeInsets.only(top: Sp.s3),
                        child: AppCard(
                          onTap: () => context.push(
                            o.status == OrderStatus.completed
                                ? '/summary/${o.id}'
                                : '/order/${o.id}',
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  orderPill(context, ref, o),
                                  Text(
                                    whenLabel(ref, o).split(',').first,
                                    style: context.tt.bodySmall!.copyWith(
                                      color: c.textMuted,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: Sp.s2),
                              Text(
                                '${ref.t('oidL')}: ${o.id}',
                                style: context.tt.bodySmall!.copyWith(color: c.textMuted, letterSpacing: .3),
                              ),
                              const SizedBox(height: Sp.s1),
                              Text(
                                itemsLabel(ref, o),
                                style: context.tt.labelLarge,
                              ),
                              Text(
                                whenLabel(ref, o),
                                style: context.tt.bodySmall!.copyWith(
                                  color: c.textMuted,
                                ),
                              ),
                              const SizedBox(height: Sp.s2),
                              Text(
                                o.status == OrderStatus.completed
                                    ? ref.t('coPaid', {
                                        'p': rupees(o.paidTotal),
                                      })
                                    : ref.t('coEst', {'p': rupees(o.estTotal)}),
                                style: context.tt.titleMedium!.copyWith(
                                  color: o.status == OrderStatus.cancelled
                                      ? c.textMuted
                                      : null,
                                  decoration: o.status == OrderStatus.cancelled
                                      ? TextDecoration.lineThrough
                                      : null,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
        ),
      ],
    );
  }
}

/// Prototype `coDetail`: "Pickup details" with chip, summary card, scrap card, message, footer actions.
class OrderDetailScreen extends ConsumerWidget {
  const OrderDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final o = ref.watch(ordersProvider).where((e) => e.id == id).firstOrNull;
    final bar = Row(
      children: [
        BackBtn(onTap: () => context.goBack()),
        Text(ref.t('dTitle'), style: context.tt.labelLarge),
      ],
    );
    if (o == null) {
      return FlowScaffold(leading: bar, body: const SizedBox());
    }
    final done = o.status == OrderStatus.completed;
    final cancelled = o.status == OrderStatus.cancelled;

    Widget scrapCard(List<Widget> rows) => Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(ref.t('dScrap'), style: context.tt.labelMedium),
            const SizedBox(height: Sp.s2),
            ...rows,
          ],
        ),
      ),
    );

    final sum = Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        child: Column(
          children: [
            SumRow(ref.t('dWhen'), whenLabel(ref, o)),
            SumRow(ref.t('dWhere'), '${o.address.label}, ${o.address.line}'),
            if (!cancelled &&
                o.vendor.isNotEmpty &&
                o.status != OrderStatus.searching)
              SumRow(
                ref.t('dVendor'),
                o.vendor,
                vStyle: context.tt.labelMedium,
              ),
          ],
        ),
      ),
    );

    late final Widget body;
    Widget? foot;
    if (done) {
      final lines = o.weighed.isEmpty ? o.lines : o.weighed;
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          scrapCard([
            for (final l in lines)
              SumRow(
                '${l.name} · ${qtyLabel(ref, l)}',
                rupees(l.total),
                kColor: c.text,
              ),
            ChargeRows(o.charges),
            Container(
              margin: const EdgeInsets.only(top: Sp.s3),
              padding: const EdgeInsets.only(top: Sp.s3),
              decoration: BoxDecoration(
                border: Border(top: BorderSide(color: c.border)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(ref.t('dTotal'), style: context.tt.labelLarge),
                  Text(rupees(o.paidTotal), style: context.tt.titleMedium),
                ],
              ),
            ),
          ]),
          const SizedBox(height: Sp.s3),
          InvoiceButton(o.id),
          const SizedBox(height: Sp.s3),
          MessageBanner(kind: MsgKind.info, body: ref.t('dPaid')),
          if (o.rating != null)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: Row(
                children: [
                  Icon(LucideIcons.star, size: 16, color: c.textMuted),
                  const SizedBox(width: Sp.s1),
                  Flexible(
                    child: Text(
                      ref
                          .t('dRated')
                          .replaceAll(
                            '5',
                            o.rating! == o.rating!.roundToDouble()
                                ? '${o.rating!.toInt()}'
                                : o.rating!.toStringAsFixed(1),
                          ),
                      style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                    ),
                  ),
                ],
              ),
            ),
        ],
      );
      foot = o.rating != null
          ? null
          : PrimaryButton(
              label: ref.t('dRate'),
              icon: LucideIcons.star,
              onPressed: () => context.push('/rate/${o.id}'),
            );
    } else if (cancelled) {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          scrapCard([
            for (final l in o.lines)
              SumRow(
                l.name,
                '~${qtyLabel(ref, l)}',
                kColor: c.text,
                vStyle: context.tt.bodyMedium!.copyWith(color: c.textMuted),
              ),
          ]),
          const SizedBox(height: Sp.s3),
          MessageBanner(
            kind: MsgKind.warning,
            title: ref.t('st_cancel'),
            body: '${ref.t('dMine')} ${ref.t('dNoFee')}',
          ),
        ],
      );
    } else {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          scrapCard([
            for (final l in o.lines)
              SumRow(
                l.name,
                '~${qtyLabel(ref, l)}',
                kColor: c.text,
                vStyle: context.tt.bodyMedium!.copyWith(color: c.textMuted),
              ),
            if (o.charges.total > 0) ChargeRows(o.charges),
            SumRow(
              ref.t('dEst'),
              rupees(o.estTotal),
              vStyle: context.tt.titleMedium,
            ),
          ]),
          const SizedBox(height: Sp.s3),
          if (o.status == OrderStatus.arrived ||
              o.status == OrderStatus.verifying)
            MessageBanner(
              kind: MsgKind.warning,
              icon: LucideIcons.clock,
              title: ref.t('dLateT'),
              body: ref.t('dLateB'),
            )
          else
            MessageBanner(kind: MsgKind.info, body: ref.t('dChange')),
        ],
      );
      final late =
          o.status == OrderStatus.arrived || o.status == OrderStatus.verifying;
      if (!late) {
        foot = Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (o.canReschedule)
              PrimaryButton(
                label: ref.t('dResched'),
                icon: LucideIcons.calendar,
                onPressed: () => context.push('/reschedule/${o.id}'),
              )
            else
              PrimaryButton(
                label: ref.t('dTrack'),
                icon: LucideIcons.truck,
                onPressed: () => context.push('/track/${o.id}'),
              ),
            if (o.canCancel)
              Center(
                child: TextBtn(
                  label: ref.t('dCancel'),
                  danger: true,
                  onPressed: () => showCancelSheet(context, ref, o),
                ),
              ),
          ],
        );
      } else {
        foot = PrimaryButton(
          label: ref.t('dTrack'),
          icon: LucideIcons.truck,
          onPressed: () => context.push('/track/${o.id}'),
        );
      }
    }

    return FlowScaffold(
      onRefresh: ref.read(ordersProvider.notifier).refresh,
      leading: bar,
      trailing: OrderIdTag(o.id),
      footer: foot,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: orderPill(context, ref, o),
          ),
          sum,
          body,
        ],
      ),
    );
  }
}

/// Reason codes the server knows (`CANCEL_REASONS` in backend/src/customer/orders.ts); labels are `xr_<code>`.
const cancelReasonCodes = [
  'changed_mind',
  'booked_by_mistake',
  'wrong_time',
  'found_other',
  'vendor_late',
  'rate_low',
  'other',
];

/// Cancel sheet (prototype `xT`): asks why (preset reasons + optional note);
/// fee warning only once the vendor is on the way.
void showCancelSheet(
  BuildContext context,
  WidgetRef ref,
  Order o, {
  VoidCallback? onCancelled,
}) {
  final note = TextEditingController();
  showAppSheet<void>(context, (ctx) {
    String? reason;
    bool missing = false, busy = false;
    return StatefulBuilder(
      builder: (ctx, setState) => Consumer(
        builder: (ctx, ref, _) => SingleChildScrollView(
          padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(ref.t('xT'), style: ctx.tt.titleMedium),
              const SizedBox(height: Sp.s2),
              Text(
                ref.t('xB'),
                style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted),
              ),
              const SizedBox(height: Sp.s3),
              if (o.status == OrderStatus.enroute) ...[
                MessageBanner(kind: MsgKind.warning, body: ref.t('xFee')),
                const SizedBox(height: Sp.s3),
              ],
              Text(ref.t('xWhy'), style: ctx.tt.labelMedium),
              const SizedBox(height: Sp.s2),
              Wrap(
                spacing: Sp.s2,
                runSpacing: Sp.s2,
                children: [
                  for (final code in cancelReasonCodes)
                    ChoiceChipX(
                      label: ref.t('xr_$code'),
                      selected: reason == code,
                      onTap: () => setState(() {
                        reason = code;
                        missing = false;
                      }),
                    ),
                ],
              ),
              if (missing) FieldMsg(ref.t('xPick')),
              const SizedBox(height: Sp.s3),
              LabeledField(
                label: ref.t('xNote'),
                controller: note,
                hint: ref.t('xNoteHint'),
                maxLength: 300,
                minLines: 2,
                maxLines: 3,
              ),
              const SizedBox(height: Sp.s3),
              PrimaryButton(
                label: ref.t('xKeep'),
                onPressed: () => Navigator.of(ctx).pop(),
              ),
              Center(
                child: TextBtn(
                  label: ref.t('xGo'),
                  danger: true,
                  onPressed: () async {
                    if (busy) return;
                    if (reason == null) {
                      setState(() => missing = true);
                      return;
                    }
                    busy = true;
                    try {
                      await ref
                          .read(ordersProvider.notifier)
                          .cancel(o.id, reason: reason, note: note.text);
                    } catch (e) {
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (context.mounted) showToast(context, errorText(ref, e));
                      return;
                    }
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    if (!context.mounted) return;
                    showToast(context, ref.t('xDone'));
                    onCancelled?.call();
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }).whenComplete(note.dispose);
}
