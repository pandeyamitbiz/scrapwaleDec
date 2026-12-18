import 'package:flutter/material.dart';
import '../../data/inbox.dart';
import '../../data/push_service.dart';
import '../inbox/inbox_screen.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../account/account_screen.dart';
import '../orders/orders_screen.dart';
import '../rates/rates_screen.dart';
import 'common.dart';

/// Prototype `cTabs`: white bar, 1 px top border, 56 px high, icon 24 + 12 px label, selected = primary.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(() {
      if (!mounted) return;
      ref.read(inboxProvider.notifier).refreshUnread();
      ref.read(pushServiceProvider).start(
            onOpen: (type, data) {
              if (!mounted) return;
              ref.read(inboxProvider.notifier).refreshUnread();
              openFromNotification(context, type, data);
            },
            // A status changed while the app is open: refresh the orders and the badge.
            onFresh: () {
              ref.read(inboxProvider.notifier).refreshUnread();
              ref.read(ordersProvider.notifier).refresh();
            },
          );
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Back from the background: catch up on anything a push did not deliver.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    ref.read(inboxProvider.notifier).refreshUnread();
    ref.read(ordersProvider.notifier).refresh();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final cur = ref.watch(tabProvider);
    void setI(int v) => ref.read(tabProvider.notifier).set(v);
    const tabs = [
      (LucideIcons.house, 'tHome'),
      (LucideIcons.indianRupee, 'tRates'),
      (LucideIcons.clipboardList, 'tOrders'),
      (LucideIcons.user, 'tAcct'),
    ];
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        bottom: false,
        child: IndexedStack(
          index: cur,
          children: [
            HomeTab(onTab: setI),
            const RatesTab(),
            const OrdersTab(),
            const AccountTab(),
          ],
        ),
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: c.bg,
          border: Border(top: BorderSide(color: c.border)),
        ),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: Sp.s12 + Sp.s2,
            child: Row(
              children: [
                for (var k = 0; k < tabs.length; k++)
                  Expanded(
                    child: Semantics(
                      selected: cur == k,
                      button: true,
                      child: InkWell(
                        onTap: () => setI(k),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(
                              tabs[k].$1,
                              size: 24,
                              color: cur == k ? c.primary : c.textMuted,
                            ),
                            const SizedBox(height: Sp.s1),
                            Text(
                              ref.t(tabs[k].$2),
                              style: context.tt.bodySmall!.copyWith(
                                color: cur == k ? c.primary : c.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Prototype `SC.chome`.
class HomeTab extends ConsumerStatefulWidget {
  const HomeTab({super.key, required this.onTab});
  final ValueChanged<int> onTab;
  @override
  ConsumerState<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends ConsumerState<HomeTab> with LoadStateMixin {
  @override
  void initState() {
    super.initState();
    startLoad('home', load: ref.read(customerProvider.notifier).load);
  }

  Widget _kycMsg(CustomerState cs) {
    final (kind, title, body, action) = switch (cs.kyc) {
      KycStatus.pending => (MsgKind.info, 'kT', 'kB', 'kA'),
      KycStatus.rejected => (MsgKind.error, 'kRejT', 'kRejB', 'kRejA'),
      _ => (MsgKind.info, 'kT', 'kN', 'kAN'),
    };
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: MessageBanner(
        kind: kind,
        title: ref.t(title),
        body: ref.t(body),
        action: Padding(
          padding: const EdgeInsets.only(top: Sp.s1),
          child: TextBtn(
            label: ref.t(action),
            compact: true,
            flush: true,
            onPressed: () =>
                context.push(cs.kyc == KycStatus.none ? '/kyc' : '/kyc-status'),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    final c = context.c;
    final orders = ref
        .watch(ordersProvider)
        .where((o) => o.profile == cs.active)
        .toList();
    final active = orders
        .where((o) => o.isActive && o.slot == null)
        .firstOrNull;
    final addrs = ref
        .watch(addressesProvider)
        .where((a) => a.profile == cs.active)
        .toList();
    final recent = orders.where((o) => !o.isActive).take(3).toList();
    final ind = cs.active == Profile.industry;

    final head = Container(
      constraints: const BoxConstraints(minHeight: Sp.s12),
      padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s1, Sp.s2, 0),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  cs.firstName.isEmpty
                      ? ref.t('cGreetNoName')
                      : ref.t('cGreet', {'n': cs.firstName}),
                  style: context.tt.labelLarge,
                ),
                const SizedBox(height: Sp.s1),
                const Align(
                  alignment: Alignment.centerLeft,
                  child: ProfileChip(),
                ),
              ],
            ),
          ),
          Badge(
            isLabelVisible: ref.watch(inboxProvider.select((s) => s.unread)) > 0,
            label: Text('${ref.watch(inboxProvider.select((s) => s.unread))}'),
            offset: const Offset(-6, 6),
            child: IconBtn(
              icon: LucideIcons.bell,
              label: ref.t('cBell'),
              onTap: () => context.push('/inbox').then((_) => ref.read(inboxProvider.notifier).refreshUnread()),
            ),
          ),
        ],
      ),
    );

    if (loadFailed) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          head,
          ErrorState(titleKey: 'ehErrT', onRetry: retryLoad),
        ],
      );
    }

    if (loading) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          head,
          const Padding(
            padding: EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, 0),
            child: Column(
              children: [
                Skeleton(height: Sp.s16 * 2.5),
                SizedBox(height: Sp.s3),
                Skeleton(height: Sp.s16),
                SizedBox(height: Sp.s3),
                Skeleton(height: Sp.s16 * 2),
              ],
            ),
          ),
        ],
      );
    }

    return Column(
      children: [
        head,
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
            children: [
              HeroBox(
                padding: Sp.s4,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      tr('hi', 'hHead'),
                      style: context.tt.titleLarge!.copyWith(
                        color: Colors.white,
                      ),
                      locale: const Locale('hi'),
                    ),
                    const SizedBox(height: Sp.s2),
                    Text(
                      ref.t('hSub'),
                      style: context.tt.bodyMedium!.copyWith(
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(height: Sp.s4),
                    HeroButton(
                      label: ref.t('hCta'),
                      onTap: () => context.push('/pickup'),
                    ),
                  ],
                ),
              ),
              if (active != null) _ActiveCard(order: active),
              if (ind && cs.kyc != KycStatus.approved) _kycMsg(cs),
              const SizedBox(height: Sp.s6),
              Text(ref.t('adT'), style: context.tt.labelMedium),
              if (addrs.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: Sp.s1),
                  child: Text(
                    ref.t('adNoneB'),
                    style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
                  ),
                )
              else
                Padding(
                  padding: const EdgeInsets.only(top: Sp.s2),
                  child: Column(
                    children: [
                      for (final a in addrs)
                        InkWell(
                          onTap: () => context.push('/addresses'),
                          child: Container(
                            constraints: const BoxConstraints(
                              minHeight: Sp.s12,
                            ),
                            padding: const EdgeInsets.symmetric(
                              vertical: Sp.s2,
                            ),
                            child: Row(
                              children: [
                                const IconTile(
                                  LucideIcons.mapPin,
                                  size: 16,
                                  box: 28,
                                ),
                                const SizedBox(width: Sp.s3),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        a.label,
                                        style: context.tt.labelMedium,
                                      ),
                                      Text(a.line, style: context.tt.bodySmall),
                                    ],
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
                padding: const EdgeInsets.only(top: Sp.s1),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: TextBtn(
                    label: ref.t('adAdd'),
                    icon: LucideIcons.plus,
                    compact: true,
                    flush: true,
                    onPressed: () => context.push('/add-address'),
                  ),
                ),
              ),
              const SizedBox(height: Sp.s6),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(ref.t('rcT'), style: context.tt.labelMedium),
                  if (recent.isNotEmpty)
                    TextBtn(
                      label: ref.t('rcAll'),
                      compact: true,
                      flush: true,
                      onPressed: () => widget.onTab(2),
                    ),
                ],
              ),
              if (recent.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: Sp.s2),
                  child: AppCard(
                    child: Column(
                      children: [
                        Text(
                          ref.t('rcNoneT'),
                          style: context.tt.titleMedium,
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: Sp.s1),
                        Text(
                          ref.t('rcNoneB'),
                          style: context.tt.bodyMedium!.copyWith(
                            color: c.textMuted,
                          ),
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  ),
                )
              else
                for (final o in recent)
                  InkWell(
                    onTap: () => context.push(
                      o.status == OrderStatus.completed
                          ? '/summary/${o.id}'
                          : '/order/${o.id}',
                    ),
                    child: Container(
                      constraints: const BoxConstraints(minHeight: Sp.s12),
                      padding: const EdgeInsets.symmetric(vertical: Sp.s2),
                      decoration: BoxDecoration(
                        border: Border(bottom: BorderSide(color: c.border)),
                      ),
                      child: Row(
                        children: [
                          const IconTile(
                            LucideIcons.package,
                            size: 16,
                            box: 28,
                          ),
                          const SizedBox(width: Sp.s3),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  itemsLabel(ref, o),
                                  style: context.tt.labelMedium,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                Text(
                                  dateLabel(o.createdAt),
                                  style: context.tt.bodySmall,
                                ),
                              ],
                            ),
                          ),
                          if (o.status == OrderStatus.cancelled)
                            StatusChip(
                              label: ref.t('rcCancel'),
                              icon: LucideIcons.x,
                              bg: c.dangerSubtle,
                              fg: c.dangerText,
                            )
                          else
                            Text(
                              rupees(o.paidTotal),
                              style: context.tt.labelMedium,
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

/// A pickup in progress: chip, title, vendor line, progress bar, "Track pickup".
class _ActiveCard extends ConsumerWidget {
  const _ActiveCard({required this.order});
  final Order order;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final (title, sub, pct) = switch (order.status) {
      OrderStatus.searching => ('aSearchT', ref.t('aSearchB'), .25),
      OrderStatus.assigned => ('aAsgT', ref.t('aAsgB'), .55),
      OrderStatus.enroute => ('aEnrT', ref.t('aEnrB'), .8),
      OrderStatus.arrived => ('aArrT', order.vendor, .9),
      _ => ('aVerT', order.vendor, .95),
    };
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        onTap: () => context.push('/track/${order.id}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                orderPill(context, ref, order),
                Icon(LucideIcons.chevronRight, size: 20, color: c.text),
              ],
            ),
            const SizedBox(height: Sp.s2),
            Text(ref.t(title), style: context.tt.titleMedium),
            Text(
              sub,
              style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
            ),
            const SizedBox(height: Sp.s3),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: TweenAnimationBuilder<double>(
                tween: Tween(end: pct),
                duration: Motion.slow,
                curve: Motion.curve,
                builder: (_, v, _) => LinearProgressIndicator(
                  value: v,
                  minHeight: Sp.s1,
                  color: c.primary,
                  backgroundColor: c.sunken,
                ),
              ),
            ),
            const SizedBox(height: Sp.s3),
            Text(
              ref.t('aTrack'),
              style: context.tt.labelMedium!.copyWith(color: c.primary),
            ),
          ],
        ),
      ),
    );
  }
}
