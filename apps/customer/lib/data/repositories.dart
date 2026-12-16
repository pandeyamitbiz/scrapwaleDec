import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth_api.dart';
import 'models.dart';

/// Repository interfaces. Screens talk to these through providers, never to a backend directly.
/// Mock* classes back them today (no Supabase project exists yet). Swap the provider overrides
/// for Supabase implementations later without touching UI.
abstract class AuthRepository {
  Future<bool> hasSession();
  Future<void> sendOtp(String phone);
  Future<OtpCheck> verifyOtp(String phone, String code);
  Future<void> signInWithGoogle();
  Future<void> signOut();
  Future<void> deleteAccount();
}

const _kSession = 'ts_cust_session';
const _kOb = 'ts_cust_ob';
const _kName = 'ts_cust_name';
const _kProfiles = 'ts_cust_profiles';
const _kActive = 'ts_cust_active';
const _kKyc = 'ts_cust_kyc';

/// Prototype behaviour: the code is always 123456; three wrong tries locks the number.
class MockAuthRepository implements AuthRepository {
  int _tries = 3;
  DateTime? _sentAt;

  @override
  Future<bool> hasSession() async =>
      (await SharedPreferences.getInstance()).getBool(_kSession) ?? false;

  @override
  Future<void> sendOtp(String phone) async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    _tries = 3;
    _sentAt = DateTime.now();
  }

  @override
  Future<OtpCheck> verifyOtp(String phone, String code) async {
    await Future<void>.delayed(const Duration(milliseconds: 800));
    if (_tries <= 0) return const OtpCheck(OtpResult.locked);
    if (_sentAt == null ||
        DateTime.now().difference(_sentAt!) > const Duration(minutes: 10)) {
      return const OtpCheck(OtpResult.expired);
    }
    if (code == '123456') {
      await (await SharedPreferences.getInstance()).setBool(_kSession, true);
      return const OtpCheck(OtpResult.ok);
    }
    _tries--;
    return _tries <= 0
        ? const OtpCheck(OtpResult.locked)
        : OtpCheck(OtpResult.wrong, triesLeft: _tries);
  }

  @override
  Future<void> signInWithGoogle() async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    await (await SharedPreferences.getInstance()).setBool(_kSession, true);
  }

  @override
  Future<void> signOut() async {
    final p = await SharedPreferences.getInstance();
    for (final k in [_kSession, _kName, _kProfiles, _kActive, _kKyc]) {
      await p.remove(k);
    }
  }

  /// Backend later: DELETE account endpoint that hard-deletes personal data and anonymises
  /// the order and payment records the law makes us keep.
  @override
  Future<void> deleteAccount() async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    await signOut();
  }
}

final authRepoProvider = Provider<AuthRepository>((ref) => ApiAuthRepository(ref));

/// What we know about the signed-in customer. Household and Industry are separate profiles
/// that can both exist; `active` decides which one orders, addresses and rates are scoped to.
class CustomerState {
  const CustomerState({
    this.loaded = false,
    this.name = '',
    this.profiles = const {},
    this.active = Profile.household,
    this.kyc = KycStatus.none,
  });
  final bool loaded;
  final String name;
  final Set<Profile> profiles;
  final Profile active;
  final KycStatus kyc;

  bool get hasProfile => profiles.isNotEmpty;
  bool get both => profiles.length > 1;
  bool get industryReady => kyc == KycStatus.approved;
  String get firstName =>
      name.trim().isEmpty ? '' : name.trim().split(' ').first;

  CustomerState copyWith({
    bool? loaded,
    String? name,
    Set<Profile>? profiles,
    Profile? active,
    KycStatus? kyc,
  }) => CustomerState(
    loaded: loaded ?? this.loaded,
    name: name ?? this.name,
    profiles: profiles ?? this.profiles,
    active: active ?? this.active,
    kyc: kyc ?? this.kyc,
  );
}

class CustomerController extends Notifier<CustomerState> {
  int _checks = 0;

  @override
  CustomerState build() => const CustomerState();

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    final profiles = (p.getStringList(_kProfiles) ?? [])
        .map((e) => Profile.values.where((x) => x.name == e).firstOrNull)
        .whereType<Profile>()
        .toSet();
    final active = Profile.values.firstWhere(
      (e) => e.name == p.getString(_kActive),
      orElse: () => profiles.isEmpty ? Profile.household : profiles.first,
    );
    final kyc = KycStatus.values.firstWhere(
      (e) => e.name == p.getString(_kKyc),
      orElse: () => KycStatus.none,
    );
    state = CustomerState(
      loaded: true,
      name: p.getString(_kName) ?? '',
      profiles: profiles,
      active: active,
      kyc: kyc,
    );
  }

  Future<void> _save() async {
    final p = await SharedPreferences.getInstance();
    await p.setString(_kName, state.name);
    await p.setStringList(
      _kProfiles,
      state.profiles.map((e) => e.name).toList(),
    );
    await p.setString(_kActive, state.active.name);
    await p.setString(_kKyc, state.kyc.name);
  }

  Future<void> createHousehold(String name) async {
    await Future<void>.delayed(const Duration(milliseconds: 700));
    state = state.copyWith(
      name: name.trim(),
      profiles: {...state.profiles, Profile.household},
      active: Profile.household,
    );
    await _save();
  }

  /// The Industry profile exists as soon as the customer chooses it; ordering stays locked until KYC is approved.
  Future<void> createIndustry() async {
    state = state.copyWith(
      profiles: {...state.profiles, Profile.industry},
      active: Profile.industry,
    );
    await _save();
  }

  Future<void> switchTo(Profile p) async {
    if (!state.profiles.contains(p)) return;
    state = state.copyWith(active: p);
    await _save();
  }

  Future<void> submitKyc(KycDraft d) async {
    await Future<void>.delayed(const Duration(milliseconds: 1100));
    _checks = 0;
    state = state.copyWith(kyc: KycStatus.pending);
    await _save();
  }

  /// Mock: approves on the second check.
  Future<KycStatus> refreshKyc() async {
    await Future<void>.delayed(const Duration(milliseconds: 1000));
    if (state.kyc == KycStatus.pending) {
      _checks++;
      if (_checks >= 2) {
        state = state.copyWith(kyc: KycStatus.approved);
        await _save();
      }
    }
    return state.kyc;
  }

  Future<void> signOut() async {
    await ref.read(authRepoProvider).signOut();
    state = const CustomerState(loaded: true);
  }

  Future<void> deleteAccount() async {
    await ref.read(authRepoProvider).deleteAccount();
    state = const CustomerState(loaded: true);
  }

  Future<void> markOnboarded() async =>
      (await SharedPreferences.getInstance()).setBool(_kOb, true);
  Future<bool> onboarded() async =>
      (await SharedPreferences.getInstance()).getBool(_kOb) ?? false;
}

final customerProvider = NotifierProvider<CustomerController, CustomerState>(
  CustomerController.new,
);

/// Phone number typed on the sign-in screen, carried to the OTP screen.
class PhoneController extends Notifier<String> {
  @override
  String build() => '';
  void set(String v) => state = v;
}

final phoneProvider = NotifierProvider<PhoneController, String>(
  PhoneController.new,
);

/// Saved addresses, kept apart per profile. In memory for now.
class AddressesController extends Notifier<List<Address>> {
  @override
  List<Address> build() => const [];

  List<Address> of(Profile p) => state.where((e) => e.profile == p).toList();

  Address add({
    required String label,
    required String line,
    required String area,
    required Profile profile,
  }) {
    final first = of(profile).isEmpty;
    // Next id after the highest existing one, so deleting an address never reuses an id.
    final next = state
        .map((e) => int.tryParse(e.id.substring(1)) ?? 0)
        .fold(0, (m, n) => n > m ? n : m);
    final a = Address(
      id: 'a${next + 1}',
      label: label,
      line: line,
      area: area,
      profile: profile,
      isDefault: first,
    );
    state = [...state, a];
    return a;
  }

  void remove(String id) {
    final gone = state.firstWhere((e) => e.id == id);
    final next = state.where((e) => e.id != id).toList();
    if (gone.isDefault) {
      final i = next.indexWhere((e) => e.profile == gone.profile);
      if (i >= 0) {
        final n = next[i];
        next[i] = Address(
          id: n.id,
          label: n.label,
          line: n.line,
          area: n.area,
          profile: n.profile,
          isDefault: true,
        );
      }
    }
    state = next;
  }
}

final addressesProvider = NotifierProvider<AddressesController, List<Address>>(
  AddressesController.new,
);

/// Orders. A placed "Now" order walks through the states on timers to mimic the vendor side.
/// Backend later: Supabase Realtime on orders + create-order / cancel-order functions.
class OrdersController extends Notifier<List<Order>> {
  final _timers = <Timer>[];

  @override
  List<Order> build() {
    ref.onDispose(() {
      for (final t in _timers) {
        t.cancel();
      }
    });
    return const [];
  }

  Order? byId(String id) {
    for (final o in state) {
      if (o.id == id) return o;
    }
    return null;
  }

  Order? activeFor(Profile p) {
    for (final o in state) {
      if (o.profile == p && o.isActive && o.slot == null) return o;
    }
    return null;
  }

  Future<Order> place({
    required Profile profile,
    required List<OrderLine> lines,
    required Address address,
    String? slot,
    int coupon = 0,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 1000));
    final first =
        profile == Profile.household &&
        !state.any((e) => e.profile == Profile.household);
    final o = Order(
      id: 'o${state.length + 1}',
      profile: profile,
      lines: lines,
      address: address,
      createdAt: DateTime.now(),
      slot: slot,
      bonus: first ? 50 : 0,
      coupon: coupon,
    );
    state = [o, ...state];
    if (slot == null) _walk(o.id);
    return o;
  }

  void _set(String id, Order Function(Order) f) {
    state = [for (final o in state) o.id == id ? f(o) : o];
  }

  bool _stillOn(String id, OrderStatus s) => byId(id)?.status == s;

  void _at(int sec, void Function() f) =>
      _timers.add(Timer(Duration(seconds: sec), f));

  void _walk(String id) {
    _at(5, () {
      if (_stillOn(id, OrderStatus.searching)) {
        _set(id, (o) => o.copyWith(status: OrderStatus.assigned));
      }
    });
    _at(10, () {
      if (_stillOn(id, OrderStatus.assigned)) {
        _set(id, (o) => o.copyWith(status: OrderStatus.enroute));
      }
    });
    _at(18, () {
      if (_stillOn(id, OrderStatus.enroute)) {
        _set(id, (o) => o.copyWith(status: OrderStatus.arrived));
      }
    });
    _at(23, () {
      if (_stillOn(id, OrderStatus.arrived)) {
        _set(id, (o) => o.copyWith(status: OrderStatus.verifying));
      }
    });
    // Reveal weighed lines one at a time, then complete.
    final n = byId(id)!.lines.length;
    for (var i = 0; i < n; i++) {
      _at(25 + i * 3, () {
        if (!_stillOn(id, OrderStatus.verifying)) return;
        _set(id, (o) {
          final l = o.lines[i];
          final q = l.type.piece
              ? l.qty
              : (l.qty * (i.isEven ? 0.9 : 1.1) * 10).round() / 10;
          return o.copyWith(
            weighed: [
              ...o.weighed,
              OrderLine(l.typeId, q, rate: l.type.mid.roundToDouble()),
            ],
          );
        });
      });
    }
    _at(25 + n * 3 + 2, () {
      if (_stillOn(id, OrderStatus.verifying)) {
        _set(id, (o) => o.copyWith(status: OrderStatus.completed));
      }
    });
  }

  Future<void> reschedule(String id, String slot) async {
    await Future<void>.delayed(const Duration(milliseconds: 1100));
    _set(id, (o) => o.copyWith(slot: slot));
  }

  void cancel(String id) => _set(
    id,
    (o) => o.canCancel ? o.copyWith(status: OrderStatus.cancelled) : o,
  );

  void rate(String id, double stars) =>
      _set(id, (o) => o.copyWith(rating: stars));

  void clear() => state = const [];
}

final ordersProvider = NotifierProvider<OrdersController, List<Order>>(
  OrdersController.new,
);

/// Pickup request being built across the four steps.
class PickupDraft {
  const PickupDraft({
    this.qty = const {},
    this.addressId,
    this.scheduled = false,
    this.day = 0,
    this.slot = -1,
  });
  final Map<String, double> qty;
  final String? addressId;
  final bool scheduled;
  final int day, slot;

  PickupDraft copyWith({
    Map<String, double>? qty,
    String? addressId,
    bool? scheduled,
    int? day,
    int? slot,
  }) => PickupDraft(
    qty: qty ?? this.qty,
    addressId: addressId ?? this.addressId,
    scheduled: scheduled ?? this.scheduled,
    day: day ?? this.day,
    slot: slot ?? this.slot,
  );

  double get estimate =>
      qty.entries.fold(0, (a, e) => a + e.value * scrapById(e.key).mid);
}

class PickupController extends Notifier<PickupDraft> {
  @override
  PickupDraft build() => const PickupDraft();
  void update(PickupDraft Function(PickupDraft) f) => state = f(state);
  void reset() => state = const PickupDraft();
}

final pickupProvider = NotifierProvider<PickupController, PickupDraft>(
  PickupController.new,
);

class KycDraftController extends Notifier<KycDraft> {
  @override
  KycDraft build() => const KycDraft();
  void update(KycDraft Function(KycDraft) f) => state = f(state);
}

final kycDraftProvider = NotifierProvider<KycDraftController, KycDraft>(
  KycDraftController.new,
);
