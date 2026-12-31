import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/account_data.dart' show fmtDate;
import '../../data/alert_sounds.dart';
import '../../data/inbox.dart';
import '../../data/push_service.dart';
import '../../data/vendor_data.dart';
import '../account/account_screen.dart';
import '../inbox/inbox_screen.dart';
import '../setup/setup_screens.dart';
import '../orders/orders_screen.dart';
import '../permissions/permissions_screen.dart';
import '../rates/rates_screen.dart';

enum HomePhase { loading, error, idle, offer, expired, active }

class HomeState {
  const HomeState({this.phase = HomePhase.loading, this.online = false, this.sub = SubStatus.active, this.left = offerSeconds, this.total = offerSeconds, this.moreOpen = 0, this.shop = '', this.owner = '', this.offer, this.active, this.planEnds, this.today, this.problem, this.busy = false});
  final HomePhase phase;
  final bool online, busy;
  final SubStatus sub;
  final int left, total, moreOpen;
  final String shop, owner;
  final Offer? offer;
  final Pickup? active;
  final DateTime? planEnds;
  final ({int? pickups, num? paid, double? rating})? today;

  /// Set while the server cannot be reached.
  final Object? problem;

  HomeState copyWith({HomePhase? phase, bool? online, SubStatus? sub, int? left, int? total, String? shop, String? owner, Offer? offer, bool? busy, Object? Function()? problem}) => HomeState(
        phase: phase ?? this.phase,
        online: online ?? this.online,
        sub: sub ?? this.sub,
        left: left ?? this.left,
        total: total ?? this.total,
        moreOpen: moreOpen,
        shop: shop ?? this.shop,
        owner: owner ?? this.owner,
        offer: offer ?? this.offer,
        active: active,
        planEnds: planEnds,
        today: today,
        busy: busy ?? this.busy,
        problem: problem == null ? this.problem : problem(),
      );
}

class HomeController extends Notifier<HomeState> {
  Timer? _offerTimer, _tick;

  @override
  HomeState build() {
    ref.onDispose(_cancel);
    Future.microtask(load);
    return const HomeState();
  }

  HomeRepository get _repo => ref.read(homeRepoProvider);

  void _cancel() {
    _offerTimer?.cancel();
    _tick?.cancel();
  }

  Future<void> load() async {
    _cancel();
    state = state.copyWith(phase: HomePhase.loading);
    try {
      final s = await _repo.load();
      if (!ref.mounted) return;
      _show(s);
    } catch (e) {
      if (ref.mounted) state = state.copyWith(phase: HomePhase.error, problem: () => e);
    }
  }

  void _show(HomeSnapshot s) {
    _cancel();
    state = HomeState(
      phase: s.active != null ? HomePhase.active : HomePhase.idle,
      shop: s.shop,
      owner: s.owner,
      sub: s.sub,
      online: s.online,
      active: s.active,
      moreOpen: s.moreOpen,
      planEnds: s.planEnds,
      today: (pickups: s.todayPickups, paid: s.todayPaid, rating: s.rating),
    );
    // More offers keep coming while a pickup is open: a vendor can hold several orders at once.
    if (s.online) _wait(_repo.firstPoll);
  }

  /// Where Home rests when there is no offer on screen: the open pickup if there is one.
  HomePhase get _rest => state.active != null ? HomePhase.active : HomePhase.idle;

  void _wait(Duration d) {
    _offerTimer?.cancel();
    _offerTimer = Timer(d, _ask);
  }

  Future<void> _ask() async {
    try {
      final o = await _repo.offer();
      if (!ref.mounted || !state.online) return;
      state = state.copyWith(problem: () => null);
      if (o == null) {
        _wait(_repo.poll);
      } else {
        _newOffer(o);
      }
    } catch (e) {
      if (!ref.mounted || !state.online) return;
      state = state.copyWith(problem: () => e);
      _wait(_repo.poll);
    }
  }

  /// A push said an offer is waiting: ask the server now instead of at the next poll.
  void pollNow() {
    if (!state.online || state.phase == HomePhase.active || state.phase == HomePhase.offer) return;
    _offerTimer?.cancel();
    _ask();
  }

  Future<void> toggleOnline() async {
    if (state.busy || (!state.online && state.sub == SubStatus.expired)) return;
    final on = !state.online;
    HapticFeedback.mediumImpact();
    state = state.copyWith(busy: true);
    try {
      await _repo.setOnline(on);
    } catch (e) {
      if (ref.mounted) state = state.copyWith(busy: false, problem: () => e);
      return;
    }
    if (!ref.mounted) return;
    _cancel();
    // An accepted pickup stays on Home when the vendor goes offline: the job is still theirs.
    state = state.copyWith(online: on, busy: false, phase: _rest, problem: () => null);
    if (on) _wait(_repo.firstPoll);
  }

  /// Back from the trip screen: once the pickup has moved on (or was given back) Home catches up.
  Future<void> afterTrip() async {
    final id = state.active?.id ?? state.offer?.id;
    if (state.phase != HomePhase.active || id == null) return;
    try {
      final p = await _repo.pickup(id);
      if (!ref.mounted) return;
      if (p == null || p.status != PickupStatus.accepted) {
        if (p == null || p.past) {
          state = state.copyWith(phase: HomePhase.idle);
          if (state.online) _wait(_repo.poll);
        }
      }
    } catch (_) {
      // Keep showing the card; Orders has the real state.
    }
  }

  void _newOffer(Offer o) {
    HapticFeedback.heavyImpact();
    ref.read(alertSoundsProvider).play(AlertKind.newOrder);
    state = state.copyWith(phase: HomePhase.offer, offer: o, left: o.secondsLeft, total: o.totalSeconds);
    _tick = Timer.periodic(const Duration(seconds: 1), (t) {
      final l = state.left - 1;
      if (l <= 0) {
        t.cancel();
        state = state.copyWith(phase: state.active != null ? HomePhase.active : HomePhase.expired, left: 0);
        if (!o.sample && state.online) _wait(_repo.poll);
      } else {
        state = state.copyWith(left: l);
      }
    });
  }

  Future<void> accept() async {
    final o = state.offer;
    if (o == null || state.busy) return;
    state = state.copyWith(busy: true);
    HapticFeedback.mediumImpact();
    try {
      await _repo.accept(o.id);
      _cancel();
      if (o.sample) {
        state = state.copyWith(phase: HomePhase.active, busy: false);
      } else {
        final s = await _repo.load();
        if (ref.mounted) _show(s);
      }
    } catch (e) {
      if (!ref.mounted) return;
      _cancel();
      state = state.copyWith(phase: _rest, busy: false, problem: () => e);
      if (state.online) _wait(_repo.poll);
    }
  }

  Future<void> decline() async {
    final o = state.offer;
    _cancel();
    state = state.copyWith(phase: _rest);
    if (state.online) _wait(_repo.poll);
    try {
      if (o != null) await _repo.decline(o.id);
    } catch (_) {
      // It times out on the server by itself.
    }
  }

  /// Shop details were edited in Account; keep the greeting in sync without reloading (a reload would go offline).
  void setNames(String shop, String owner) => state = state.copyWith(shop: shop, owner: owner);

  /// Dev-only: preview a subscription banner.
  void debugSub(SubStatus s) => state = state.copyWith(sub: s, online: s == SubStatus.expired ? false : state.online);
}

final homeProvider = NotifierProvider<HomeController, HomeState>(HomeController.new);

/// Going online is the moment a missed notification costs an order, so that is when we explain and ask for permission.
Future<void> _goOnline(BuildContext context, WidgetRef ref, HomeController ctl, bool currentlyOn) async {
  if (!currentlyOn) await askForPush(context, ref);
  await ctl.toggleOnline();
}

String _mmss(int n) => '${n ~/ 60}:${(n % 60).toString().padLeft(2, '0')}';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final h = ref.watch(homeProvider);
    final ctl = ref.read(homeProvider.notifier);
    final c = context.c;

    final km = ref.watch(catalogProvider).radiusKm;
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
              icon: Badge(
                isLabelVisible: ref.watch(inboxProvider.select((s) => s.unread)) > 0,
                label: Text('${ref.watch(inboxProvider.select((s) => s.unread))}'),
                child: const Icon(Icons.notifications_none),
              ),
              constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
              onPressed: () => context.push('/inbox').then((_) => ref.read(inboxProvider.notifier).refreshUnread()),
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
            MessageBanner(kind: MsgKind.error, title: ref.t('hErrT'), body: h.problem == null ? ref.t('errB') : ref.errText(h.problem!)),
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
              Text(ref.t(on ? 'hOnS' : 'hOffS', {'km': km}), style: context.tt.bodySmall),
            ]),
          ),
          Semantics(
            label: ref.t(on ? 'hOn' : 'hOff'),
            toggled: on,
            child: Switch(value: on, onChanged: blocked ? null : (_) => _goOnline(context, ref, ctl, on)),
          ),
        ]),
        if (h.sub == SubStatus.active) Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(h.planEnds == null ? ref.t('hPlan') : ref.ta('planUntil', {'p': ref.t('aPlanT'), 'd': fmtDate(ref.watch(langProvider), h.planEnds!)}), style: context.tt.bodySmall)),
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
      main = _OfferCard(offer: h.offer!, left: h.left, total: h.total, onAccept: ctl.accept, onDecline: () {
        ctl.decline();
        showToast(context, ref.t('declined'));
      });
    } else if (!on) {
      main = AppCard(
        padding: const EdgeInsets.all(Sp.s6),
        child: Column(children: [
          BigTileX(icon: Icons.local_shipping_outlined, bg: c.sunken, fg: c.text),
          const SizedBox(height: Sp.s3),
          Text(ref.t('eOffT'), style: context.tt.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: Sp.s1),
          Text(ref.t('eOffB', {'s': h.shop, 'km': km}), textAlign: TextAlign.center, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s4),
          blocked ? PrimaryButton(label: ref.t('renewBtn'), onPressed: () => showToast(context, ref.t('renewT'))) : PrimaryButton(label: ref.t('goOn'), onPressed: () => _goOnline(context, ref, ctl, on)),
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
            Text(ref.t('eWaitB', {'km': km}), textAlign: TextAlign.center, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
          ]),
        ),
      ]);
    }

    final banner = subBanner();
    return Column(children: [
      header(),
      Expanded(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(vendorFlagsProvider);
            await ctl.load();
          },
          child: ListView(padding: const EdgeInsets.all(Sp.s4), children: [
            if (ref.watch(vendorFlagsProvider).value case final f? when f.pending) ...[
              MessageBanner(
                kind: MsgKind.warning,
                body: ref.ta(f.feeDue && !f.kycComplete ? 'homePend' : f.feeDue ? 'homePendFee' : 'homePendKyc'),
                action: TextBtn(label: ref.ta('homePendGo'), onPressed: () => context.push('/setup-pending')),
              ),
              const SizedBox(height: Sp.s3),
            ],
            if (h.problem != null) ...[MessageBanner(kind: MsgKind.error, body: ref.errText(h.problem!)), const SizedBox(height: Sp.s3)],
            status,
            if (banner != null) ...[const SizedBox(height: Sp.s3), banner],
            const SizedBox(height: Sp.s3),
            AnimatedSwitcher(duration: Motion.base, switchInCurve: Motion.curve, child: KeyedSubtree(key: ValueKey(h.phase), child: main)),
            const SizedBox(height: Sp.s3),
            const _TodayStats(),
          ]),
        ),
      ),
      // The open pickup stays here until it is completed, so the PIN step is always one tap away.
      if (h.phase == HomePhase.active) _PinnedOrder(pickup: h.active, more: h.moreOpen),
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
  const _OfferCard({required this.offer, required this.left, required this.total, required this.onAccept, required this.onDecline});
  final Offer offer;
  final int left, total;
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
            ChoiceChipX(label: ref.t(offer.industry ? 'ind' : 'hh'), selected: false, onTap: () {}),
          ]),
          const SizedBox(height: Sp.s3),
          Row(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ref.t('oResp'), style: context.tt.bodySmall),
              Text(_mmss(left), style: context.tt.displayMedium!.copyWith(color: c.warning)),
            ]),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(offer.sample ? ref.t('oEst') : ref.ta('estAmt', {'a': rupees(offer.estimate)}), style: context.tt.displayMedium),
              if (offer.charges.total > 0) Text(ref.t('chOffer', {'a': rupees(offer.charges.total)}), style: context.tt.bodySmall),
              Text(ref.t('oNote'), style: context.tt.bodySmall),
            ]),
          ]),
          const SizedBox(height: Sp.s2),
          ClipRRect(
            borderRadius: BorderRadius.circular(2),
            child: LinearProgressIndicator(value: total <= 0 ? 0 : left / total, minHeight: Sp.s1, color: c.warning, backgroundColor: c.sunken),
          ),
          const SizedBox(height: Sp.s4),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const IconTile(Icons.place_outlined, size: 16),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text.rich(TextSpan(children: [
                  TextSpan(text: offer.sample ? ref.t('oDist') : ref.ta('kmAway', {'n': offer.distanceKm ?? '-'}), style: const TextStyle(fontWeight: FontWeight.w500)),
                  TextSpan(text: ' · ${offer.sample ? ref.t('oArea') : offer.area}'),
                ]), style: context.tt.bodyMedium),
                Text(ref.t('oPriv'), style: context.tt.bodySmall),
              ]),
            ),
          ]),
          const SizedBox(height: Sp.s2),
          Row(children: [
            const IconTile(Icons.inventory_2_outlined, size: 16),
            const SizedBox(width: Sp.s3),
            Expanded(child: Text(offer.sample ? ref.t('oItems') : offer.items, style: context.tt.bodyMedium)),
          ]),
          const SizedBox(height: Sp.s3),
          PrimaryButton(label: ref.t('accept'), onPressed: onAccept),
          Center(child: TextBtn(label: ref.t('decline'), onPressed: onDecline)),
        ]),
      ),
    );
  }
}

/// The open pickup, pinned above the tab bar until it is completed. One tap opens the order, where the PIN is entered.
class _PinnedOrder extends ConsumerWidget {
  const _PinnedOrder({this.pickup, this.more = 0});
  final Pickup? pickup; // null for the sample offer
  final int more;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final p = pickup;
    final first = p?.name.split(' ').first ?? ref.t('aName');
    final status = switch (p?.status) {
      PickupStatus.ontheway => ref.tw('pinnedS1'),
      PickupStatus.arrived => ref.tw('pinnedS2'),
      PickupStatus.verifying => ref.tw('pinnedS3', {'t': p!.price}),
      PickupStatus.disputed => ref.tw('pinnedS4'),
      _ => ref.tw('pinnedS0'),
    };
    void open() => context.push('/trip', extra: p?.id ?? 'o1').then((_) => ref.read(homeProvider.notifier).afterTrip());
    return Material(
      color: c.surface,
      elevation: 8,
      shadowColor: Colors.black54,
      borderRadius: const BorderRadius.vertical(top: Radius.circular(Sp.s5)),
      child: InkWell(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(Sp.s5)),
        onTap: open,
        child: Semantics(
          button: true,
          label: '${ref.tw('pinnedT')}: ${p?.name ?? ''}. $status',
          child: Padding(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s2, Sp.s3),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Text(ref.tw('pinnedT'), style: context.tt.labelMedium!.copyWith(color: c.textMuted)),
                if (more > 0) ...[const SizedBox(width: Sp.s2), Text(ref.tw('pinnedMore', {'n': more}), style: context.tt.bodySmall!.copyWith(color: c.info))],
                const Spacer(),
                if (p != null && p.phone.isNotEmpty)
                  IconButton(
                    tooltip: ref.t('aCall'),
                    icon: const Icon(Icons.phone_outlined),
                    constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
                    onPressed: () => callNumber(context, ref, p.phone),
                  ),
              ]),
              Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(p?.name ?? ref.t('aName'), style: context.tt.titleMedium),
                    Text(p?.area ?? ref.t('aAddr'), style: context.tt.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: Sp.s1),
                    Text(status, style: context.tt.labelMedium!.copyWith(color: c.primary)),
                  ]),
                ),
                Icon(Icons.chevron_right, color: c.textMuted),
                const SizedBox(width: Sp.s2),
              ]),
              const SizedBox(height: Sp.s2),
              // The customer holds the PIN. It is the last step, so say so right here.
              Container(
                padding: const EdgeInsets.symmetric(horizontal: Sp.s3, vertical: Sp.s2),
                decoration: BoxDecoration(color: c.infoSubtle, borderRadius: Rd.mdR),
                child: Row(children: [
                  Icon(Icons.pin_outlined, size: 20, color: c.info),
                  const SizedBox(width: Sp.s2),
                  Expanded(child: Text(p == null ? ref.tw('pinnedPinShort') : ref.tw('pinnedPin', {'n': first}), style: context.tt.bodySmall!.copyWith(color: c.info, fontWeight: FontWeight.w600))),
                  const SizedBox(width: Sp.s2),
                  Text('• • • •', style: context.tt.titleMedium!.copyWith(color: c.info, letterSpacing: 2)),
                ]),
              ),
              const SizedBox(height: Sp.s2),
              Padding(padding: const EdgeInsets.only(right: Sp.s2), child: PrimaryButton(label: ref.tw('pinnedOpen'), icon: Icons.local_shipping_outlined, onPressed: open)),
            ]),
          ),
        ),
      ),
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
    final today = ref.watch(homeProvider).today;
    final rating = today?.rating ?? 0;
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('tToday'), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        Row(children: [cell('${today?.pickups ?? 0}', 'tP'), cell(rupees(today?.paid ?? 0), 'tB'), cell(rating > 0 ? '$rating' : '-', 'tR', star: true)]),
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

class _HomeShellState extends ConsumerState<HomeShell> with WidgetsBindingObserver {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(() {
      if (!mounted) return;
      // The first time the vendor reaches Home, ask once for location, notifications and camera.
      permissionsSeen().then((seen) {
        if (!seen && mounted) context.push('/permissions');
      });
      ref.read(inboxProvider.notifier).refreshUnread();
      ref.read(pushServiceProvider).start(
            onOpen: (type, data) {
              if (!mounted) return;
              ref.read(inboxProvider.notifier).refreshUnread();
              if (type == 'offer.new') {
                ref.read(homeProvider.notifier).pollNow();
              } else {
                openFromNotification(context, type, data);
              }
            },
            onFresh: () => ref.read(inboxProvider.notifier).refreshUnread(),
            onOffer: () => ref.read(homeProvider.notifier).pollNow(),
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
    ref.read(homeProvider.notifier).pollNow();
  }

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
