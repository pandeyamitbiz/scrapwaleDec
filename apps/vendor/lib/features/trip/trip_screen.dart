import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/capture/capture.dart';
import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_geo.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/charges.dart';
import '../../data/geo_service.dart';
import '../../data/location_proof.dart';
import '../../data/vendor_data.dart';
import 'dispute_widgets.dart';
import 'rate_customer.dart';

const maxPhotos = 4;
const minPhotos = 2;

/// One line the vendor verifies: the scrap type found, its weight (or count) and price per unit.
/// Starts from what the customer listed; the vendor can change the type, add or remove lines.
class WeighRow {
  const WeighRow({required this.id, required this.cat, required this.qty, required this.rate, this.origCat, this.est, this.idx, this.server = false});
  final int? idx; // the order item on the server
  final bool server;
  final int id;
  final String cat, qty, rate;
  final String? origCat; // category the customer listed; null if the vendor added this line
  final double? est; // customer's estimate for that listed category
  String get unit => unitOf(cat);
  bool get perPiece => isCountUnit(unit);
  bool get changed => origCat != cat;

  WeighRow copyWith({String? cat, String? qty, String? rate}) => WeighRow(id: id, cat: cat ?? this.cat, qty: qty ?? this.qty, rate: rate ?? this.rate, origCat: origCat, est: est, idx: idx, server: server);
}

class TripState {
  const TripState({
    this.pickup,
    this.loading = true,
    this.error = false,
    this.busy = false,
    this.weighing = false,
    this.rows = const [],
    this.prices = const {},
    this.photoPaths = const [],
    this.photoFixes = const {},
    this.errs = const {},
    this.problem,
  });
  final Object? problem; // why the last action failed
  final Pickup? pickup;
  final bool loading, error, busy, weighing;
  final List<WeighRow> rows;
  final Map<String, num> prices; // the rate each scrap type starts from
  /// Local file paths of the photos taken for this pickup; they are uploaded with the weights. A path can be
  /// empty in tests, which shows a placeholder thumbnail.
  final List<String> photoPaths;
  /// Where and when each photo was taken, by path.
  final Map<String, LocationFix> photoFixes;
  int get photos => photoPaths.length;
  final Map<String, String> errs; // q_<rowId>, r_<rowId>, none, photos -> i18n key

  TripState copyWith({Pickup? pickup, bool? loading, bool? error, bool? busy, bool? weighing, List<WeighRow>? rows, Map<String, num>? prices, List<String>? photoPaths, Map<String, LocationFix>? photoFixes, Map<String, String>? errs, Object? problem}) => TripState(
        problem: problem ?? this.problem,
        pickup: pickup ?? this.pickup,
        loading: loading ?? this.loading,
        error: error ?? this.error,
        busy: busy ?? this.busy,
        weighing: weighing ?? this.weighing,
        rows: rows ?? this.rows,
        prices: prices ?? this.prices,
        photoPaths: photoPaths ?? this.photoPaths,
        photoFixes: photoFixes ?? this.photoFixes,
        errs: errs ?? this.errs,
      );

  /// Lines with a weight above zero, priced. This is what gets sent.
  List<WeighedLine> get weighed => [
        for (final r in rows)
          if ((double.tryParse(r.qty) ?? 0) > 0) WeighedLine(idx: r.idx, cat: r.cat, perPiece: r.perPiece, qty: double.parse(r.qty), rate: num.tryParse(r.rate) ?? 0),
      ];

  /// After sending, show what the repository holds; before, what is being typed.
  List<WeighedLine> get shown => (pickup?.weighed.isNotEmpty ?? false) ? pickup!.weighed : weighed;

  num get total => weighed.fold<num>(0, (a, l) => a + l.total);

  /// Pickup charge the vendor keeps: worked out while typing, the server's own figure once sent.
  Charges get charges => (pickup?.weighed.isNotEmpty ?? false) ? pickup!.charges : pickup?.chargeRule.on(total, otherLabel: pickup!.charges.otherLabel) ?? const Charges();

  /// The coupon bonus on top, once the scrap is weighed and sent. Nothing before then.
  num get bonus => (pickup?.weighed.isNotEmpty ?? false) ? pickup!.bonus : 0;

  /// Value of the scrap minus the pickup charge, plus the customer's coupon bonus: all of it is paid by the vendor.
  num get shownTotal => shown.fold<num>(0, (a, l) => a + l.total) - charges.total + bonus;
}

class TripController extends Notifier<TripState> {
  late String _id;
  int _next = 0;

  @override
  TripState build() => const TripState();

  OrdersRepository get _repo => ref.read(ordersRepoProvider);

  Future<void> open(String id) async {
    _id = id;
    _next = 0;
    state = const TripState();
    try {
      final p = await _repo.pickup(id);
      if (p == null) {
        state = state.copyWith(loading: false, error: true);
        return;
      }
      // The server's pickup carries the rates of the order's area; the sample one has none.
      final prices = p.rates.isNotEmpty ? p.rates : await ref.read(ratesRepoProvider).weighRates();
      final server = ref.read(catalogProvider).server;
      state = state.copyWith(
        pickup: p,
        loading: false,
        prices: prices,
        rows: [for (final l in p.lines) WeighRow(id: _next++, cat: l.cat, origCat: l.cat, est: l.est, idx: l.idx, server: server, qty: fmtQty(l.est), rate: fmtQty((l.rate ?? prices[l.cat] ?? 0).toDouble()))],
      );
    } catch (e) {
      state = state.copyWith(loading: false, error: true, problem: e);
    }
  }

  /// Pull to refresh: what the server has now for this pickup.
  Future<void> reload() async {
    final p = await _repo.pickup(_id);
    if (!ref.mounted || p == null) return;
    state = state.copyWith(pickup: p);
    ref.invalidate(pickupsProvider);
  }

  Future<void> _refresh() async {
    final p = await _repo.pickup(_id);
    if (!ref.mounted) return;
    state = state.copyWith(pickup: p, busy: false);
    ref.invalidate(pickupsProvider);
  }

  Future<bool> _guard(Future<void> Function() job) async {
    state = state.copyWith(busy: true);
    try {
      await job();
      await _refresh();
      return true;
    } catch (e) {
      if (ref.mounted) state = state.copyWith(busy: false, problem: e);
      return false;
    }
  }

  /// Start tracking: from here the customer sees the vendor's live location.
  /// Backend later: transition-order(Enroute) + periodic writes to vendor_locations.
  Future<bool> start() => _guard(() => _repo.transition(_id, PickupStatus.ontheway));
  /// "Reached" needs a good GPS reading at the customer's address.
  Future<bool> arrive() => _guard(() async => _repo.transition(_id, PickupStatus.arrived, fix: await _needNear()));
  /// Not allowed while the order is disputed: the vendor pays only after the admin decides.
  /// Completing also needs the vendor to be at the customer's address.
  /// The customer's 4-digit PIN is needed: it proves they were paid. A wrong PIN is reported to the caller, not swallowed.
  Future<bool> pay(String pin) async => state.pickup?.status == PickupStatus.disputed ? false : _guard(() async => _repo.completePaid(_id, pin: pin, fix: await _needNear()));

  /// Reads the phone's location and checks it against the customer's pin. The server checks again; this gives the answer sooner.
  Future<LocationFix> _needNear() async {
    final lang = ref.read(langProvider);
    final (res, fix) = await ref.read(locationSourceProvider).fix();
    final why = fixProblem(lang, res, fix);
    if (why != null) throw ApiException(422, res == GpsResult.ok ? 'location_weak' : 'location_needed', why);
    final p = state.pickup;
    if (fix != null && p?.lat != null && p?.lng != null) {
      final d = metresBetween(fix.lat, fix.lng, p!.lat!, p.lng!);
      if (d - fix.accuracyM > kNearMetres) throw ApiException(422, 'too_far', geoStr(lang, 'locFar', {'d': fmtDistance(d)}));
    }
    return fix!;
  }
  Future<bool> reply(String text) => _guard(() => _repo.respondDispute(_id, text));

  /// Dev-only stand-ins for the customer app and the admin CRM.
  Future<bool> debugDispute() => _guard(() async => (_repo as MockOrdersRepository).debugRaise(_id, 'weight', 'The weight looks lower than what was on the scale.'));
  Future<bool> debugResolve() => _guard(() async {
        final lines = state.pickup!.weighed;
        final fixed = [for (final (i, l) in lines.indexed) i == 0 && l.qty > 1 ? WeighedLine(cat: l.cat, perPiece: l.perPiece, qty: l.qty - 1, rate: l.rate) : l];
        await (_repo as MockOrdersRepository).debugResolve(_id, fixed, 'We checked the photos. The first item is corrected by 1. Pay the customer the final amount if you have not already.');
      });

  void beginWeigh() => state = state.copyWith(weighing: true);
  void backFromWeigh() => state = state.copyWith(weighing: false, errs: const {});

  Future<bool> release() async {
    state = state.copyWith(busy: true);
    try {
      await _repo.release(_id);
      if (ref.mounted) ref.invalidate(pickupsProvider);
      return true;
    } catch (e) {
      if (ref.mounted) state = state.copyWith(busy: false, problem: e);
      return false;
    }
  }

  // -- verify form

  Map<String, String> _without(String k) => {...state.errs}..remove(k);
  void _row(int id, WeighRow Function(WeighRow) f, List<String> clear) => state = state.copyWith(
        rows: [for (final r in state.rows) r.id == id ? f(r) : r],
        errs: {...state.errs}..removeWhere((k, _) => clear.contains(k)),
      );

  void editQty(int id, String v) => _row(id, (r) => r.copyWith(qty: v), ['q_$id', 'none']);
  void editRate(int id, String v) => _row(id, (r) => r.copyWith(rate: v), ['r_$id']);

  /// Changing the scrap type re-prices the line from the vendor's own rate for that type.
  void setCat(int id, String cat) => _row(id, (r) {
        // Going back to the listed type keeps the rate the order was booked at.
        final booked = cat == r.origCat ? state.pickup?.lines.where((l) => l.idx == r.idx).firstOrNull?.rate : null;
        return r.copyWith(cat: cat, rate: fmtQty((booked ?? state.prices[cat] ?? 0).toDouble()));
      }, ['q_$id', 'r_$id']);

  void addRow() {
    final used = state.rows.map((r) => r.cat).toSet();
    final catalog = ref.read(catalogProvider);
    final free = catalog.itemKeys.where((c) => !used.contains(c));
    if (free.isEmpty) return;
    final cat = free.first;
    state = state.copyWith(rows: [...state.rows, WeighRow(id: _next++, cat: cat, qty: '', server: catalog.server, rate: fmtQty((state.prices[cat] ?? 0).toDouble()))]);
  }

  void removeRow(int id) {
    if (state.rows.length <= 1) return;
    state = state.copyWith(rows: state.rows.where((r) => r.id != id).toList(), errs: {...state.errs}..removeWhere((k, _) => k.endsWith('_$id')));
  }

  void addPhoto([String path = '', LocationFix? fix]) {
    if (state.photos < maxPhotos) {
      state = state.copyWith(photoPaths: [...state.photoPaths, path], photoFixes: fix == null ? null : {...state.photoFixes, path: fix}, errs: _without('photos'));
    }
  }

  void removePhoto() {
    if (state.photos > 0) {
      final gone = state.photoPaths.last;
      state = state.copyWith(photoPaths: state.photoPaths.sublist(0, state.photos - 1), photoFixes: {...state.photoFixes}..remove(gone));
    }
  }

  /// Returns the error map (empty means the form can be sent).
  Map<String, String> validate() {
    final e = <String, String>{};
    var any = false;
    for (final r in state.rows) {
      final q = double.tryParse(r.qty.trim());
      if (q == null) {
        e['q_${r.id}'] = 'trErrQty';
        continue;
      }
      if (q > 9999) {
        e['q_${r.id}'] = 'rErrMax';
        continue;
      }
      if (q > 0) {
        any = true;
        final p = num.tryParse(r.rate.trim());
        if (p == null || p <= 0) {
          e['r_${r.id}'] = 'rErrReq';
        } else if (p > 9999) {
          e['r_${r.id}'] = 'rErrMax';
        }
      }
    }
    if (e.isEmpty && !any) e['none'] = 'trErrNone';
    if (state.photos < minPhotos) e['photos'] = 'trErrPhoto';
    state = state.copyWith(errs: e);
    return e;
  }

  Future<bool> send() async {
    if (validate().isNotEmpty) return false;
    final w = state.weighed;
    final photos = state.photoPaths;
    final ok = await _guard(() => _repo.submitVerification(_id, w, photos, shots: state.photoFixes));
    if (ok && ref.mounted) state = state.copyWith(weighing: false);
    return ok;
  }
}

final tripProvider = NotifierProvider.autoDispose<TripController, TripState>(TripController.new);

// ------------------------------------------------------------------- screen

class TripScreen extends ConsumerStatefulWidget {
  const TripScreen({super.key, required this.pickupId});
  final String pickupId;
  @override
  ConsumerState<TripScreen> createState() => _TripScreenState();
}

class _TripScreenState extends ConsumerState<TripScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(tripProvider.notifier).open(widget.pickupId));
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(tripProvider);
    final ctl = ref.read(tripProvider.notifier);
    final p = s.pickup;

    Widget bar(String title, VoidCallback onBack) => Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s2, Sp.s2, Sp.s4, 0),
          child: Row(children: [BackBtn(onTap: onBack), Expanded(child: Text(title, style: context.tt.labelLarge))]),
        );
    Widget shell(Widget body) => Scaffold(backgroundColor: context.c.bg, body: SafeArea(child: body));

    if (s.loading) {
      return shell(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        bar(ref.t('trT'), () => context.goBack()),
        const Padding(
          padding: EdgeInsets.all(Sp.s4),
          child: Column(children: [Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16 * 2), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16)]),
        ),
      ]));
    }
    if (s.error || p == null) {
      return shell(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        bar(ref.t('trT'), () => context.goBack()),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [
            MessageBanner(kind: MsgKind.error, title: ref.t('trErrT'), body: s.problem == null ? ref.t('errB') : ref.errText(s.problem!)),
            const SizedBox(height: Sp.s4),
            PrimaryButton(label: ref.t('retry'), onPressed: () => ctl.open(widget.pickupId)),
          ]),
        ),
      ]));
    }

    final weighing = s.weighing && p.status == PickupStatus.arrived;
    return PopScope(
      canPop: !weighing,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) ctl.backFromWeigh();
      },
      child: shell(weighing ? _VerifyView(onBack: ctl.backFromWeigh) : _StageView(pickup: p, onRelease: _confirmRelease)),
    );
  }

  void _fail() {
    if (!mounted) return;
    final why = ref.read(tripProvider).problem;
    showToast(context, why == null ? ref.t('trFail') : ref.errText(why));
  }

  Future<void> _confirmRelease() async {
    final ok = await confirmSheet(
      context,
      title: ref.t('trRelT'),
      body: ref.t('trRelB'),
      keepLabel: ref.t('trRelN'),
      actLabel: ref.t('trRelY'),
      destructive: true,
    );
    if (ok != true || !mounted) return;
    if (await ref.read(tripProvider.notifier).release()) {
      if (!mounted) return;
      showToast(context, ref.t('trReleased'));
      context.goBack();
    } else {
      _fail();
    }
  }
}

/// Bottom confirm sheet. Returns true when the user takes the action.
/// For [destructive] the action is the red text link and "keep" is the primary button;
/// otherwise the action is the primary button and "keep" is the text link.
Future<bool?> confirmSheet(BuildContext context, {required String title, required String body, required String keepLabel, required String actLabel, bool destructive = false}) {
  final c = context.c;
  return showModalBottomSheet<bool>(
    context: context,
    backgroundColor: c.surface,
    showDragHandle: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
    builder: (ctx) => Padding(
      padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: ctx.tt.titleMedium),
        const SizedBox(height: Sp.s2),
        Text(body, style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted)),
        const SizedBox(height: Sp.s4),
        PrimaryButton(label: destructive ? keepLabel : actLabel, onPressed: () => Navigator.pop(ctx, !destructive)),
        Center(
          child: TextButton(
            onPressed: () => Navigator.pop(ctx, destructive),
            child: Text(destructive ? actLabel : keepLabel, style: ctx.tt.labelLarge!.copyWith(color: destructive ? ctx.c.dangerText : ctx.c.info)),
          ),
        ),
      ]),
    ),
  );
}

// ------------------------------------------------------------------- stages

class _StageView extends ConsumerWidget {
  const _StageView({required this.pickup, required this.onRelease});
  final Pickup pickup;
  final VoidCallback onRelease;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final s = ref.watch(tripProvider);
    final ctl = ref.read(tripProvider.notifier);
    final st = pickup.status;
    final first = pickup.name.split(' ').first;
    final live = st == PickupStatus.accepted || st == PickupStatus.ontheway || st == PickupStatus.arrived;
    final total = rupees(s.shownTotal);

    void fail() {
      final why = ref.read(tripProvider).problem;
      showToast(context, why == null ? ref.t('trFail') : ref.errText(why));
    }

    final at = switch (st) {
      PickupStatus.accepted => 0,
      PickupStatus.ontheway => 1,
      PickupStatus.arrived => 2,
      _ => 3,
    };

    final hero = switch (st) {
      PickupStatus.accepted => MessageBanner(kind: MsgKind.info, title: ref.t('trReadyT'), body: ref.t('trReadyB', {'n': first})),
      PickupStatus.ontheway => MessageBanner(kind: MsgKind.info, title: ref.t('trWayT', {'n': first}), body: ref.t('trWayB')),
      PickupStatus.arrived => MessageBanner(kind: MsgKind.success, title: ref.t('trArrT'), body: ref.t('trArrB', {'n': first})),
      PickupStatus.verifying => MessageBanner(kind: MsgKind.warning, title: ref.t('trWaitT'), body: ref.t('trWaitB', {'n': first, 't': total})),
      PickupStatus.disputed => MessageBanner(kind: MsgKind.error, title: ref.t('dsT'), body: ref.t('dsB')),
      PickupStatus.done => MessageBanner(kind: MsgKind.success, title: ref.t('trDoneT'), body: ref.t('trDoneB', {'n': first, 't': total})),
      PickupStatus.cancel => MessageBanner(kind: MsgKind.warning, title: ref.t('st_cancel'), body: ref.t('oCancelNote')),
    };

    Future<void> confirmPaid() async {
      final ok = await confirmSheet(
        context,
        title: ref.t('trPaidT', {'t': total, 'n': first}),
        body: ref.t('trPaidB'),
        keepLabel: ref.t('trPaidN'),
        actLabel: ref.t('trPaidY'),
      );
      if (ok != true || !context.mounted) return;
      // Retry loop: a wrong PIN shows a friendly message and lets the vendor try again until the server locks it.
      String? msg;
      while (context.mounted) {
        final pin = await askPin(context, ref, first, msg);
        if (pin == null || !context.mounted) return;
        if (await ctl.pay(pin)) {
          if (context.mounted) showToast(context, ref.t('trCompletedToast'));
          return;
        }
        final why = ref.read(tripProvider).problem;
        if (why is ApiException && why.code == 'wrong_pin') {
          msg = ref.ta('pinWrong');
        } else if (why is ApiException && why.code == 'pin_locked') {
          msg = ref.ta('pinLocked');
          if (context.mounted) {
            showToast(context, msg);
            return;
          }
        } else {
          fail();
          return;
        }
      }
    }

    final PrimaryButton? btn = switch (st) {
      PickupStatus.accepted => PrimaryButton(
          label: ref.t('dStart'),
          icon: Icons.my_location,
          loading: s.busy,
          onPressed: () async {
            if (!await ctl.start()) fail();
          }),
      PickupStatus.ontheway => PrimaryButton(
          label: ref.t('dArrive'),
          icon: Icons.place_outlined,
          loading: s.busy,
          onPressed: () async {
            if (!await ctl.arrive()) fail();
          }),
      PickupStatus.arrived => PrimaryButton(label: ref.t('trWeigh'), icon: Icons.scale_outlined, onPressed: ctl.beginWeigh),
      PickupStatus.verifying => PrimaryButton(label: ref.t('trPaid'), icon: Icons.payments_outlined, loading: s.busy, onPressed: confirmPaid),
      PickupStatus.disputed => null,
      _ => PrimaryButton(label: ref.t('trBack'), onPressed: () => context.goBack()),
    };

    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s2, Sp.s2, Sp.s4, 0),
        child: Row(children: [BackBtn(onTap: () => context.goBack()), Expanded(child: Text(ref.t('trT'), style: context.tt.labelLarge))]),
      ),
      Expanded(
        child: RefreshList(onRefresh: ctl.reload, padding: const EdgeInsets.all(Sp.s4), children: [
          AnimatedSwitcher(duration: Motion.base, switchInCurve: Motion.curve, child: KeyedSubtree(key: ValueKey(st), child: hero)),
          if (st == PickupStatus.ontheway && !ref.watch(catalogProvider).server) ...[const SizedBox(height: Sp.s3), _TrackingCard(name: first)],
          if (st == PickupStatus.verifying || st == PickupStatus.disputed || st == PickupStatus.done) ...[const SizedBox(height: Sp.s3), const _TotalsCard()],
          if (st == PickupStatus.done && ref.watch(catalogProvider).server) ...[const SizedBox(height: Sp.s3), RateCustomerCard(pickupId: pickup.id)],
          if (pickup.dispute != null) ...[
            const SizedBox(height: Sp.s3),
            DisputeCard(
              dispute: pickup.dispute!,
              canReply: st == PickupStatus.disputed,
              busy: s.busy,
              onReply: () async {
                final text = await showReplySheet(context, initial: pickup.dispute!.reply ?? '');
                if (text == null || !context.mounted) return;
                if (await ctl.reply(text)) {
                  if (context.mounted) showToast(context, ref.t('dsSent'));
                } else {
                  fail();
                }
              },
            ),
          ],
          if (kDebugMode && !ref.watch(catalogProvider).server && (st == PickupStatus.verifying || st == PickupStatus.disputed)) ...[
            const SizedBox(height: Sp.s3),
            Text('DEBUG: stands in for the customer app / admin CRM', style: context.tt.bodySmall),
            TextBtn(label: st == PickupStatus.verifying ? 'Customer disputes' : 'Admin resolves', onPressed: () => st == PickupStatus.verifying ? ctl.debugDispute() : ctl.debugResolve()),
          ],
          if (live) ...[
            const SizedBox(height: Sp.s3),
            // The two things a vendor needs on the road, side by side and large.
            Row(children: [
              Expanded(
                child: SecondaryButton(
                  label: ref.tg('navBtn'),
                  icon: Icons.navigation_outlined,
                  onPressed: () => openDirections(context, ref, lat: pickup.lat, lng: pickup.lng, address: pickup.addr),
                ),
              ),
              const SizedBox(width: Sp.s3),
              Expanded(
                child: SecondaryButton(
                  label: ref.tw('callCust'),
                  icon: Icons.phone_outlined,
                  onPressed: () => callNumber(context, ref, pickup.phone.isEmpty ? kCustomerPhone : pickup.phone),
                ),
              ),
            ]),
          ],
          const SizedBox(height: Sp.s3),
          AppCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _InfoRow(Icons.person_outline, pickup.name, bold: true),
              const SizedBox(height: Sp.s2),
              _InfoRow(Icons.place_outlined, live ? pickup.addr : pickup.area),
              const SizedBox(height: Sp.s2),
              _InfoRow(Icons.inventory_2_outlined, pickup.items),
            ]),
          ),
          if (st != PickupStatus.cancel) ...[
            const SizedBox(height: Sp.s3),
            // Where this pickup is, at a glance: one bar and the current step in words.
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(ref.t(const ['tl1', 'tl2', 'tlA', 'tl3'][at]), style: context.tt.labelLarge)),
                  Text(ref.tw('stepOf', {'n': at + 1, 'm': 4}), style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
                ]),
                const SizedBox(height: Sp.s2),
                Row(children: [
                  for (var i = 0; i < 4; i++) ...[
                    if (i > 0) const SizedBox(width: Sp.s1),
                    Expanded(
                      child: Container(
                        height: Sp.s2,
                        decoration: BoxDecoration(color: i < at || (i == at && st == PickupStatus.done) ? c.primary : i == at ? c.primary.withValues(alpha: .55) : c.sunken, borderRadius: BorderRadius.circular(Sp.s1)),
                      ),
                    ),
                  ],
                ]),
              ]),
            ),
          ],
          if (st != PickupStatus.cancel && st != PickupStatus.done) ...[const SizedBox(height: Sp.s3), MessageBanner(kind: MsgKind.info, body: ref.t('dNote'))],
        ]),
      ),
      Container(
        padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s3),
        decoration: BoxDecoration(color: c.bg, border: Border(top: BorderSide(color: c.border))),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (st == PickupStatus.ontheway || st == PickupStatus.verifying) Padding(padding: const EdgeInsets.only(bottom: Sp.s2), child: Text(ref.tg('nearNote', {'m': kNearMetres.round()}), style: context.tt.bodySmall, textAlign: TextAlign.center)),
          ?btn,
          if (st == PickupStatus.disputed) TextBtn(label: ref.t('dCall'), icon: Icons.phone_outlined, onPressed: () => callNumber(context, ref, pickup.phone.isEmpty ? kCustomerPhone : pickup.phone)),
          if (live) TextBtn(label: ref.t('trRelease'), onPressed: s.busy ? () {} : onRelease),
        ]),
      ),
    ]);
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow(this.icon, this.text, {this.bold = false});
  final IconData icon;
  final String text;
  final bool bold;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        IconTile(icon, size: 16),
        const SizedBox(width: Sp.s3),
        Expanded(child: Padding(padding: const EdgeInsets.only(top: Sp.s2), child: Text(text, style: bold ? context.tt.labelMedium : context.tt.bodyMedium))),
      ]);
}

/// Shown while on the way: the customer can see the vendor. Mock only.
/// Backend later: geolocator stream -> vendor_locations (purged by scheduled-jobs).
class _TrackingCard extends ConsumerWidget {
  const _TrackingCard({required this.name});
  final String name;
  @override
  Widget build(BuildContext context, WidgetRef ref) => AppCard(
        child: Row(children: [
          const _LiveDot(),
          const SizedBox(width: Sp.s3),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ref.t('trTrackOn'), style: context.tt.labelMedium),
              Text(ref.t('trTrackSub', {'n': name}), style: context.tt.bodySmall),
            ]),
          ),
        ]),
      );
}

class _LiveDot extends StatefulWidget {
  const _LiveDot();
  @override
  State<_LiveDot> createState() => _LiveDotState();
}

class _LiveDotState extends State<_LiveDot> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Respect "reduce motion": a still dot instead of a pulse.
    MediaQuery.disableAnimationsOf(context) ? _a.stop() : _a.repeat(reverse: true);
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SizedBox(
      width: Sp.s10,
      height: Sp.s10,
      child: Stack(alignment: Alignment.center, children: [
        FadeTransition(opacity: Tween(begin: .2, end: .6).animate(_a), child: Container(width: Sp.s10, height: Sp.s10, decoration: BoxDecoration(color: c.primarySubtle, shape: BoxShape.circle))),
        Container(width: Sp.s3, height: Sp.s3, decoration: BoxDecoration(color: c.primary, shape: BoxShape.circle)),
      ]),
    );
  }
}

/// The pickup charge the vendor keeps, one line per charge. Nothing when there is none.
class _ChargeLines extends ConsumerWidget {
  const _ChargeLines(this.charges);
  final Charges charges;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Widget line(String label, num v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: Sp.s1),
          child: Row(children: [
            Expanded(child: Text(label, style: context.tt.bodyMedium)),
            Text('− ${rupees(v)}', style: context.tt.bodyMedium),
          ]),
        );
    return Column(children: [
      if (charges.pickup > 0) line(ref.t('chPickup'), charges.pickup),
      if (charges.other > 0) line(charges.otherLabel.isEmpty ? ref.t('chOther') : ref.t('chNamed', {'l': charges.otherLabel}), charges.other),
    ]);
  }
}

/// The customer's coupon bonus, paid by the vendor on top of the scrap money. Nothing when the order has none.
class _BonusLine extends ConsumerWidget {
  const _BonusLine(this.amount, this.code);
  final num amount;
  final String? code;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (amount <= 0) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Sp.s1),
      child: Row(children: [
        Expanded(child: Text(code == null ? ref.tw('bonusLineNo') : ref.tw('bonusLine', {'c': code!}), style: context.tt.bodyMedium)),
        Text('+ ${rupees(amount)}', style: context.tt.bodyMedium),
      ]),
    );
  }
}

/// Verified lines and the amount the vendor owes the customer.
class _TotalsCard extends ConsumerWidget {
  const _TotalsCard();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(tripProvider);
    final done = s.pickup?.status == PickupStatus.done;
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('trLines'), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        for (final l in s.shown)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: Sp.s1),
            child: Row(children: [
              Expanded(child: Text('${ref.catName(l.cat)} · ${fmtQty(l.qty)} ${ref.t(unitKey(unitOf(l.cat)))} × ₹${l.rate}', style: context.tt.bodyMedium)),
              Text(rupees(l.total), style: context.tt.bodyMedium),
            ]),
          ),
        _ChargeLines(s.charges),
        _BonusLine(s.bonus, s.pickup?.bonusCode),
        Divider(color: context.c.border),
        Row(children: [
          Expanded(child: Text(ref.t(done ? 'trFinal' : 'trRun'), style: context.tt.labelLarge)),
          Text(rupees(s.shownTotal), style: context.tt.displayMedium),
        ]),
        if (s.bonus > 0) ...[
          const SizedBox(height: Sp.s2),
          Text(ref.tw('bonusNote'), style: context.tt.bodySmall!.copyWith(color: context.c.textMuted)),
        ],
      ]),
    );
  }
}

// ------------------------------------------------------------------- verify

class _VerifyView extends ConsumerWidget {
  const _VerifyView({required this.onBack});
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final s = ref.watch(tripProvider);
    final ctl = ref.read(tripProvider.notifier);
    final canAdd = s.rows.length < ref.watch(catalogProvider).itemKeys.length;

    Future<void> done() async {
      if (ctl.validate().isNotEmpty) return;
      final ok = await confirmSheet(
        context,
        title: ref.t('trConfT'),
        body: ref.t('trConfB', {'t': rupees(ref.read(tripProvider).shownTotal)}),
        keepLabel: ref.t('trConfN'),
        actLabel: ref.t('trConfY'),
      );
      if (ok != true || !context.mounted) return;
      if (!await ctl.send() && context.mounted) {
        final why = ref.read(tripProvider).problem;
        showToast(context, why == null ? ref.t('trFail') : ref.errText(why));
      }
    }

    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s2, Sp.s2, Sp.s4, 0),
        child: Row(children: [BackBtn(onTap: onBack), Expanded(child: Text(ref.t('trWT'), style: context.tt.labelLarge))]),
      ),
      Expanded(
        child: ListView(padding: const EdgeInsets.all(Sp.s4), children: [
          Text(ref.t('trWB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
          if (s.errs.isNotEmpty) ...[
            const SizedBox(height: Sp.s3),
            MessageBanner(kind: MsgKind.error, body: ref.t(s.errs['none'] ?? 'trFix')),
          ],
          for (final r in s.rows) ...[const SizedBox(height: Sp.s4), _RowCard(row: r, canRemove: s.rows.length > 1)],
          if (canAdd) ...[const SizedBox(height: Sp.s3), SecondaryButton(label: ref.t('trAddItem'), icon: Icons.add, onPressed: ctl.addRow)],
          if (s.pickup?.bonusCode != null) ...[const SizedBox(height: Sp.s4), MessageBanner(kind: MsgKind.info, body: ref.tw('bonusPending', {'c': s.pickup!.bonusCode!}))],
          const SizedBox(height: Sp.s4),
          const _PhotosCard(),
          const SizedBox(height: Sp.s4),
          AppCard(
            child: Column(children: [
              Row(children: [
                Expanded(child: Text(ref.t('trTotal'), style: context.tt.labelLarge)),
                Text(rupees(s.total), style: context.tt.titleMedium),
              ]),
              if (s.charges.total > 0) ...[
                _ChargeLines(s.charges),
                Row(children: [
                  Expanded(child: Text(ref.t('trRun'), style: context.tt.labelLarge)),
                  Text(rupees(s.shownTotal), style: context.tt.titleMedium),
                ]),
              ],
            ]),
          ),
        ]),
      ),
      Container(
        padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s3),
        decoration: BoxDecoration(color: c.bg, border: Border(top: BorderSide(color: c.border))),
        child: PrimaryButton(label: ref.t('trSend'), loading: s.busy, onPressed: done),
      ),
    ]);
  }
}

class _RowCard extends ConsumerWidget {
  const _RowCard({required this.row, required this.canRemove});
  final WeighRow row;
  final bool canRemove;

  Future<void> _pickType(BuildContext context, WidgetRef ref) async {
    final s = ref.read(tripProvider);
    final taken = s.rows.where((r) => r.id != row.id).map((r) => r.cat).toSet();
    final picked = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: context.c.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
      builder: (ctx) => Consumer(
        builder: (ctx, ref, _) {
          Widget group(String titleKey, List<String> list) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const SizedBox(height: Sp.s4),
                Text(ref.t(titleKey), style: ctx.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
                  for (final k in list.where((k) => !taken.contains(k))) ChoiceChipX(label: ref.catName(k), selected: k == row.cat, onTap: () => Navigator.pop(ctx, k)),
                ]),
              ]);
          return SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ref.t('trPickType'), style: ctx.tt.titleMedium),
                for (final g in ref.watch(catalogProvider).items) group(g.title, g.keys),
              ]),
            ),
          );
        },
      ),
    );
    if (picked != null && picked != row.cat) ref.read(tripProvider.notifier).setCat(row.id, picked);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final s = ref.watch(tripProvider);
    final ctl = ref.read(tripProvider.notifier);
    final unit = ref.t(unitKey(row.unit));
    final q = double.tryParse(row.qty) ?? 0;
    final r = num.tryParse(row.rate) ?? 0;

    final hint = row.origCat == null
        ? ref.t('trAdded')
        : row.changed
            ? ref.t('trWas', {'c': ref.catName(row.origCat!)})
            : ref.t('trEstQ', {'q': fmtQty(row.est ?? 0), 'u': unit});

    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: InkWell(
              borderRadius: Rd.mdR,
              onTap: () => _pickType(context, ref),
              child: Container(
                constraints: const BoxConstraints(minHeight: Sp.s12),
                padding: const EdgeInsets.symmetric(horizontal: Sp.s3),
                decoration: BoxDecoration(borderRadius: Rd.mdR, border: Border.all(color: c.borderStrong)),
                child: Row(children: [
                  Expanded(child: Text(ref.catName(row.cat), style: context.tt.labelLarge)),
                  Text(ref.t('trChangeType'), style: context.tt.bodySmall!.copyWith(color: c.info)),
                  Icon(Icons.expand_more, color: c.info),
                ]),
              ),
            ),
          ),
          if (canRemove)
            IconButton(
              tooltip: ref.t('trRemoveItem'),
              onPressed: () => ctl.removeRow(row.id),
              constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
              icon: Icon(Icons.delete_outline, color: c.dangerText),
            ),
        ]),
        Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(hint, style: context.tt.bodySmall)),
        const SizedBox(height: Sp.s3),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: _NumField(
              label: ref.t(row.perPiece ? 'trCount' : 'trWeight', {'u': unit}),
              value: row.qty,
              decimal: !row.perPiece,
              error: s.errs['q_${row.id}'],
              onChanged: (v) => ctl.editQty(row.id, v),
            ),
          ),
          const SizedBox(width: Sp.s3),
          Expanded(
            child: _NumField(
              readOnly: row.server,
              label: ref.t('trRate', {'u': unit}),
              value: row.rate,
              prefix: '₹ ',
              error: s.errs['r_${row.id}'],
              onChanged: (v) => ctl.editRate(row.id, v),
            ),
          ),
        ]),
        if (row.server) Padding(padding: const EdgeInsets.only(top: Sp.s2), child: Text(ref.ta(r > 0 ? 'fixedRate' : 'noRate'), style: context.tt.bodySmall))
        else if (row.changed) Padding(padding: const EdgeInsets.only(top: Sp.s2), child: Text(ref.t('trRecalc'), style: context.tt.bodySmall!.copyWith(color: c.primary))),
        const SizedBox(height: Sp.s3),
        Row(children: [
          Expanded(child: Text(ref.t('trLine'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted))),
          Text(rupees((q * r * 100).round() / 100), style: context.tt.labelLarge),
        ]),
      ]),
    );
  }
}

class _NumField extends ConsumerStatefulWidget {
  const _NumField({required this.label, required this.value, required this.onChanged, this.prefix, this.decimal = false, this.error, this.readOnly = false});
  final bool readOnly;
  final String label, value;
  final String? prefix, error;
  final bool decimal;
  final ValueChanged<String> onChanged;
  @override
  ConsumerState<_NumField> createState() => _NumFieldState();
}

class _NumFieldState extends ConsumerState<_NumField> {
  late final TextEditingController _c = TextEditingController(text: widget.value);

  @override
  void didUpdateWidget(_NumField old) {
    super.didUpdateWidget(old);
    // The rate changes by itself when the scrap type changes.
    if (widget.value != _c.text) _c.text = widget.value;
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final bad = widget.error != null;
    OutlineInputBorder? b(double w) => bad ? OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.danger, width: w)) : null;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(widget.label, style: context.tt.bodySmall),
      const SizedBox(height: Sp.s1),
      TextField(
        controller: _c,
        readOnly: widget.readOnly,
        keyboardType: TextInputType.numberWithOptions(decimal: widget.decimal),
        inputFormatters: widget.decimal ? [FilteringTextInputFormatter.allow(RegExp(r'^\d{0,4}(\.\d?)?$'))] : [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(4)],
        onChanged: widget.onChanged,
        style: context.tt.bodyLarge,
        decoration: InputDecoration(
          prefixText: widget.prefix,
          prefixStyle: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          enabledBorder: b(1),
          focusedBorder: b(2),
        ),
      ),
      if (bad) Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(ref.t(widget.error!), style: context.tt.bodySmall!.copyWith(color: c.dangerText))),
    ]);
  }
}

/// Photos come from the camera or gallery and stay on the phone. Backend later: upload to the `order-photos` bucket.
class _PhotosCard extends ConsumerWidget {
  const _PhotosCard();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final s = ref.watch(tripProvider);
    final ctl = ref.read(tripProvider.notifier);
    final bad = s.errs.containsKey('photos');
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(ref.t('trPhotosT'), style: context.tt.labelLarge)),
          Text('${s.photos}/$minPhotos', style: context.tt.labelMedium!.copyWith(color: s.photos >= minPhotos ? c.success : c.textMuted)),
        ]),
        Text(ref.t('trPhotosB', {'n': maxPhotos}), style: context.tt.bodySmall),
        Text(ref.tg('shotNote'), style: context.tt.bodySmall),
        const SizedBox(height: Sp.s3),
        Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
          for (var i = 0; i < s.photos; i++)
            Stack(clipBehavior: Clip.none, children: [
              CaptureThumb(path: s.photoPaths[i]),
              if (i == s.photos - 1)
                Positioned(
                  top: -Sp.s2,
                  right: -Sp.s2,
                  child: IconButton(
                    tooltip: ref.t('trRemovePhoto'),
                    onPressed: ctl.removePhoto,
                    style: IconButton.styleFrom(backgroundColor: c.surface, side: BorderSide(color: c.border), minimumSize: const Size(Sp.s8, Sp.s8)),
                    icon: const Icon(Icons.close, size: 16),
                  ),
                ),
            ]),
          if (s.photos < maxPhotos)
            InkWell(
              borderRadius: Rd.mdR,
              onTap: () async {
                final label = 'Scrapwale pickup ${ref.read(tripProvider).pickup?.id ?? ''}';
                final shot = await captureProofPhoto(context, ref, label: label);
                if (shot != null) {
                  ctl.addPhoto(shot.path, shot.fix);
                  if (context.mounted) showToast(context, ref.tg('shotTaken'));
                }
              },
              child: Container(
                width: Sp.s16,
                height: Sp.s16,
                decoration: BoxDecoration(borderRadius: Rd.mdR, border: Border.all(color: bad ? c.danger : c.borderStrong)),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Icon(Icons.add_a_photo_outlined, color: c.primary),
                  Text(ref.t('trAddPhoto'), style: context.tt.bodySmall!.copyWith(color: c.primary)),
                ]),
              ),
            ),
        ]),
        if (bad) ...[const SizedBox(height: Sp.s2), FieldMsg(ref.t('trErrPhoto'))],
      ]),
    );
  }
}

/// Asks for the customer's 4-digit PIN. Returns it, or null if the vendor backs out.
Future<String?> askPin(BuildContext context, WidgetRef ref, String customer, String? problem) {
  final ctl = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, set) => AlertDialog(
        title: Text(ref.ta('pinT')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ref.ta('pinB', {'n': customer})),
          const SizedBox(height: Sp.s3),
          TextField(
            controller: ctl,
            autofocus: true,
            keyboardType: TextInputType.number,
            maxLength: 4,
            textAlign: TextAlign.center,
            style: ctx.tt.headlineMedium,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: const InputDecoration(counterText: '', hintText: '• • • •'),
            onChanged: (_) => set(() {}),
          ),
          if (problem != null) Padding(padding: const EdgeInsets.only(top: Sp.s2), child: Text(problem, style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.dangerText))),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(ref.ta('pinCancel'))),
          FilledButton(onPressed: ctl.text.length == 4 ? () => Navigator.pop(ctx, ctl.text) : null, child: Text(ref.ta('pinOk'))),
        ],
      ),
    ),
  );
}
