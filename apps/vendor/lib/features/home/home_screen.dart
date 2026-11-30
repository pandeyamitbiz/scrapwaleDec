import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../../data/vendor_data.dart';
import '../account/account_screen.dart';
import '../orders/orders_screen.dart';
import '../rates/rates_screen.dart';

enum HomePhase { loading, error, idle, offer, expired, active }

class HomeState {
  const HomeState({this.phase = HomePhase.loading, this.online = false, this.sub = SubStatus.active, this.left = offerSeconds, this.shop = '', this.owner = ''});
  final HomePhase phase;
  final bool online;
  final SubStatus sub;
  final int left;
  final String shop, owner;

  HomeState copyWith({HomePhase? phase, bool? online, SubStatus? sub, int? left, String? shop, String? owner}) =>
      HomeState(phase: phase ?? this.phase, online: online ?? this.online, sub: sub ?? this.sub, left: left ?? this.left, shop: shop ?? this.shop, owner: owner ?? this.owner);
}

const offerSeconds = 45;

/// Home state. Offers are mocked: 4 s after going online one arrives.
/// Backend later: Realtime on order_offers for this vendor + respond-offer function.
class HomeController extends Notifier<HomeState> {
  Timer? _offerTimer, _tick;

  @override
  HomeState build() {
    ref.onDispose(_cancel);
    Future.microtask(load);
    return const HomeState();
  }

  void _cancel() {
    _offerTimer?.cancel();
    _tick?.cancel();
  }

  Future<void> load() async {
    state = state.copyWith(phase: HomePhase.loading);
    try {
      final repo = ref.read(vendorRepoProvider);
      final results = await Future.wait([repo.shopName(), repo.ownerName(), repo.subscription()]);
      await Future<void>.delayed(const Duration(milliseconds: 900));
      state = state.copyWith(phase: HomePhase.idle, shop: results[0] as String, owner: results[1] as String, sub: results[2] as SubStatus, online: false);
    } catch (_) {
      state = state.copyWith(phase: HomePhase.error);
    }
  }

  void toggleOnline() {
    if (state.sub == SubStatus.expired) return;
    _cancel();
    final on = !state.online;
    HapticFeedback.mediumImpact();
    // An accepted pickup stays on Home when the vendor goes offline: the job is still theirs.
    final keep = state.phase == HomePhase.active;
    state = state.copyWith(online: on, phase: keep ? HomePhase.active : HomePhase.idle);
    if (on && !keep) _offerTimer = Timer(const Duration(seconds: 4), _newOffer);
  }

  /// Back from the trip screen: once the pickup has moved on (or was given back) the card is no longer "just accepted".
  Future<void> afterTrip() async {
    if (state.phase != HomePhase.active) return;
    try {
      final p = await ref.read(ordersRepoProvider).pickup('o1');
      if (!ref.mounted) return;
      if (p == null || p.status != PickupStatus.accepted) {
        state = state.copyWith(phase: HomePhase.idle);
        if (state.online) _offerTimer = Timer(const Duration(seconds: 12), _newOffer);
      }
    } catch (_) {
      // Keep showing the card; Orders has the real state.
    }
  }

  void _newOffer() {
    HapticFeedback.heavyImpact();
    state = state.copyWith(phase: HomePhase.offer, left: offerSeconds);
    _tick = Timer.periodic(const Duration(seconds: 1), (t) {
      final l = state.left - 1;
      if (l <= 0) {
        t.cancel();
        state = state.copyWith(phase: HomePhase.expired, left: 0);
      } else {
        state = state.copyWith(left: l);
      }
    });
  }

  void accept() {
    _cancel();
    HapticFeedback.mediumImpact();
    state = state.copyWith(phase: HomePhase.active);
  }

  void decline() {
    _cancel();
    state = state.copyWith(phase: HomePhase.idle);
    if (state.online) _offerTimer = Timer(const Duration(seconds: 12), _newOffer);
  }

  /// Shop details were edited in Account; keep the greeting in sync without reloading (a reload would go offline).
  void setNames(String shop, String owner) => state = state.copyWith(shop: shop, owner: owner);

  /// Dev-only: preview a subscription banner.
  void debugSub(SubStatus s) => state = state.copyWith(sub: s, online: s == SubStatus.expired ? false : state.online);
}

final homeProvider = NotifierProvider<HomeController, HomeState>(HomeController.new);

String _mmss(int n) => '0:${n.toString().padLeft(2, '0')}';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final h = ref.watch(homeProvider);
    final ctl = ref.read(homeProvider.notifier);
    final c = context.c;

    Widget header() => Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s2, 0),
          child: Row(children: [
            Expanded(
              child: h.phase == HomePhase.loading
                  ? const Padding(padding: EdgeInsets.only(right: Sp.s16), child: Skeleton(height: Sp.s8))
                  : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(h.owner.isEmpty ? ref.t('tHome') : ref.t('greet', {'n': h.owner.split(' ').first}), style: context.tt.labelLarge),
                      if (h.shop.isNotEmpty) Text(h.shop, style: context.tt.bodySmall),
                    ]),
            ),
            IconButton(
              tooltip: ref.t('bell'),
              icon: const Icon(Icons.notifications_none),
              constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
              onPressed: () => showToast(context, ref.t('bell')),
            ),
          ]),
        );

    if (h.phase == HomePhase.loading) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        header(),
        const Padding(
          padding: EdgeInsets.all(Sp.s4),
          child: Column(children: [Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16 * 3), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16)]),
        ),
      ]);
    }
    if (h.phase == HomePhase.error) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        header(),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [
            MessageBanner(kind: MsgKind.error, title: ref.t('hErrT'), body: ref.t('errB')),
            const SizedBox(height: Sp.s4),
            PrimaryButton(label: ref.t('retry'), onPressed: ctl.load),
          ]),
        ),
      ]);
    }

    final on = h.online;
    final blocked = h.sub == SubStatus.expired;

    final status = AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ref.t(on ? 'hOn' : 'hOff'), style: context.tt.labelLarge!.copyWith(color: on ? c.primary : c.text)),
              Text(ref.t(on ? 'hOnS' : 'hOffS'), style: context.tt.bodySmall),
            ]),
          ),
          Semantics(
            label: ref.t(on ? 'hOn' : 'hOff'),
            toggled: on,
            child: Switch(value: on, onChanged: blocked ? null : (_) => ctl.toggleOnline()),
          ),
        ]),
        if (h.sub == SubStatus.active) Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(ref.t('hPlan'), style: context.tt.bodySmall)),
      ]),
    );

    Widget? subBanner() {
      Widget link(String k) => TextBtn(label: ref.t(k), onPressed: () => showToast(context, ref.t('renewT')));
      return switch (h.sub) {
        SubStatus.trial => MessageBanner(kind: MsgKind.info, title: ref.t('sTrialT'), body: ref.t('sTrialB'), action: link('sTrialA')),
        SubStatus.grace => MessageBanner(kind: MsgKind.warning, title: ref.t('sGraceT'), body: ref.t('sGraceB'), action: link('sGraceA')),
        SubStatus.expired => MessageBanner(kind: MsgKind.error, title: ref.t('sExpT'), body: ref.t('sExpB')),
        SubStatus.active => null,
      };
    }

    Widget main;
    if (h.phase == HomePhase.offer && on) {
      main = _OfferCard(left: h.left, onAccept: ctl.accept, onDecline: () {
        ctl.decline();
        showToast(context, ref.t('declined'));
      });
    } else if (h.phase == HomePhase.active) {
      main = const _ActiveCard();
    } else if (!on) {
      main = AppCard(
        padding: const EdgeInsets.all(Sp.s6),
        child: Column(children: [
          BigTileX(icon: Icons.local_shipping_outlined, bg: c.sunken, fg: c.text),
          const SizedBox(height: Sp.s3),
          Text(ref.t('eOffT'), style: context.tt.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: Sp.s1),
          Text(ref.t('eOffB', {'s': h.shop}), textAlign: TextAlign.center, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s4),
          blocked ? PrimaryButton(label: ref.t('renewBtn'), onPressed: () => showToast(context, ref.t('renewT'))) : PrimaryButton(label: ref.t('goOn'), onPressed: ctl.toggleOnline),
        ]),
      );
    } else {
      main = Column(children: [
        if (h.phase == HomePhase.expired) ...[MessageBanner(kind: MsgKind.warning, title: ref.t('eExpT'), body: ref.t('eExp')), const SizedBox(height: Sp.s3)],
        AppCard(
          padding: const EdgeInsets.all(Sp.s6),
          child: Column(children: [
            BigTileX(icon: Icons.schedule, bg: c.primarySubtle, fg: c.primary),
            const SizedBox(height: Sp.s3),
            Text(ref.t('eWaitT'), style: context.tt.titleMedium, textAlign: TextAlign.center),
            const SizedBox(height: Sp.s1),
            Text(ref.t('eWaitB'), textAlign: TextAlign.center, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
          ]),
        ),
      ]);
    }

    final banner = subBanner();
    return Column(children: [
      header(),
      Expanded(
        child: RefreshIndicator(
          onRefresh: ctl.load,
          child: ListView(padding: const EdgeInsets.all(Sp.s4), children: [
            status,
            if (banner != null) ...[const SizedBox(height: Sp.s3), banner],
            const SizedBox(height: Sp.s3),
            AnimatedSwitcher(duration: Motion.base, switchInCurve: Motion.curve, child: KeyedSubtree(key: ValueKey(h.phase), child: main)),
            const SizedBox(height: Sp.s3),
            const _TodayStats(),
          ]),
        ),
      ),
    ]);
  }
}

class BigTileX extends StatelessWidget {
  const BigTileX({super.key, required this.icon, required this.bg, required this.fg});
  final IconData icon;
  final Color bg, fg;
  @override
  Widget build(BuildContext context) => Container(
        width: Sp.s16,
        height: Sp.s16,
        decoration: BoxDecoration(color: bg, borderRadius: Rd.lgR),
        child: Icon(icon, size: 32, color: fg),
      );
}

class _OfferCard extends ConsumerWidget {
  const _OfferCard({required this.left, required this.onAccept, required this.onDecline});
  final int left;
  final VoidCallback onAccept, onDecline;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    return Semantics(
      container: true,
      label: ref.t('oNew'),
      child: AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Text(ref.t('oNew'), style: context.tt.labelMedium),
            ChoiceChipX(label: ref.t('hh'), selected: false, onTap: () {}),
          ]),
          const SizedBox(height: Sp.s3),
          Row(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ref.t('oResp'), style: context.tt.bodySmall),
              Text(_mmss(left), style: context.tt.displayMedium!.copyWith(color: c.warning)),
            ]),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(ref.t('oEst'), style: context.tt.displayMedium),
              Text(ref.t('oNote'), style: context.tt.bodySmall),
            ]),
          ]),
          const SizedBox(height: Sp.s2),
          ClipRRect(
            borderRadius: BorderRadius.circular(2),
            child: LinearProgressIndicator(value: left / offerSeconds, minHeight: Sp.s1, color: c.warning, backgroundColor: c.sunken),
          ),
          const SizedBox(height: Sp.s4),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const IconTile(Icons.place_outlined, size: 16),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text.rich(TextSpan(children: [
                  TextSpan(text: ref.t('oDist'), style: const TextStyle(fontWeight: FontWeight.w500)),
                  TextSpan(text: ' · ${ref.t('oArea')}'),
                ]), style: context.tt.bodyMedium),
                Text(ref.t('oPriv'), style: context.tt.bodySmall),
              ]),
            ),
          ]),
          const SizedBox(height: Sp.s2),
          Row(children: [
            const IconTile(Icons.inventory_2_outlined, size: 16),
            const SizedBox(width: Sp.s3),
            Expanded(child: Text(ref.t('oItems'), style: context.tt.bodyMedium)),
          ]),
          const SizedBox(height: Sp.s3),
          PrimaryButton(label: ref.t('accept'), onPressed: onAccept),
          Center(child: TextBtn(label: ref.t('decline'), onPressed: onDecline)),
        ]),
      ),
    );
  }
}

class _ActiveCard extends ConsumerWidget {
  const _ActiveCard();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(ref.t('aTitle'), style: context.tt.titleMedium),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: Sp.s2, vertical: 2),
            decoration: BoxDecoration(color: c.infoSubtle, borderRadius: BorderRadius.circular(999)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.check, size: 16, color: c.info),
              const SizedBox(width: Sp.s1),
              Text(ref.t('aChip'), style: context.tt.bodySmall!.copyWith(color: c.info)),
            ]),
          ),
        ]),
        const SizedBox(height: Sp.s3),
        Text(ref.t('oEst'), style: context.tt.titleMedium),
        Text(ref.t('oNote'), style: context.tt.bodySmall),
        const SizedBox(height: Sp.s2),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const IconTile(Icons.place_outlined, size: 16),
          const SizedBox(width: Sp.s3),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('aName'), style: context.tt.labelMedium),
            Text(ref.t('aAddr'), style: context.tt.bodyMedium),
          ])),
        ]),
        const SizedBox(height: Sp.s3),
        MessageBanner(kind: MsgKind.info, body: ref.t('aInfo')),
        const SizedBox(height: Sp.s3),
        PrimaryButton(label: ref.t('aStart'), icon: Icons.local_shipping_outlined, onPressed: () => context.push('/trip', extra: 'o1').then((_) => ref.read(homeProvider.notifier).afterTrip())),
        Center(child: TextBtn(label: ref.t('aCall'), icon: Icons.phone_outlined, onPressed: () => callNumber(context, ref, kCustomerPhone))),
      ]),
    );
  }
}

class _TodayStats extends ConsumerWidget {
  const _TodayStats();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Widget cell(String v, String k, {bool star = false}) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Text(v, style: context.tt.titleMedium), if (star) const Icon(Icons.star, size: 16)]),
            Text(ref.t(k), style: context.tt.bodySmall),
          ]),
        );
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('tToday'), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        Row(children: [cell('3', 'tP'), cell('₹1,240', 'tB'), cell('4.6', 'tR', star: true)]),
      ]),
    );
  }
}

/// Bottom-tab shell: Home, Rates, Orders, Account.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});
  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  int _tab = 0;
  bool _acctCats = false; // open Account straight on the scrap-types editor
  int _acctKey = 0;

  Widget _body() => switch (_tab) {
        0 => const HomeScreen(),
        1 => RatesScreen(onOpenAccount: () => setState(() {
              _acctCats = true;
              _acctKey++;
              _tab = 3;
            })),
        2 => OrdersScreen(onGoHome: () => setState(() => _tab = 0)),
        _ => AccountScreen(key: ValueKey(_acctKey), startOnCats: _acctCats),
      };

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    const tabs = [
      (Icons.home_outlined, Icons.home, 'tHome'),
      (Icons.currency_rupee, Icons.currency_rupee, 'tRates'),
      (Icons.assignment_outlined, Icons.assignment, 'tOrders'),
      (Icons.person_outline, Icons.person, 'tAcct'),
    ];
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: _body(),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        backgroundColor: c.bg,
        indicatorColor: c.primarySubtle,
        height: Sp.s12 + Sp.s4,
        onDestinationSelected: (i) => setState(() {
          if (i == 3) _acctCats = false;
          _tab = i;
        }),
        destinations: [
          for (final t in tabs)
            NavigationDestination(
              icon: Icon(t.$1, color: c.textMuted),
              selectedIcon: Icon(t.$2, color: c.primary),
              label: ref.t(t.$3),
            ),
        ],
      ),
    );
  }
}
