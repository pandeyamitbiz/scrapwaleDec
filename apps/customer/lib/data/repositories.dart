import 'dart:async';
import 'dart:io' show File;
import 'dart:math' show Random;
import 'dart:typed_data' show Uint8List;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth_api.dart';
import 'charges.dart';
import 'models.dart';

typedef Json = Map<String, dynamic>;

/// A fresh id for one attempt to book a pickup.
String newRequestId() {
  final r = Random.secure();
  return List.generate(12, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}

/// Repository interfaces. Screens talk to these through providers, never to a backend directly.
abstract class AuthRepository {
  Future<bool> hasSession();
  Future<void> sendOtp(String phone);
  Future<OtpCheck> verifyOtp(String phone, String code);
  Future<void> signInWithGoogle();
  Future<void> signOut();
  Future<void> deleteAccount({required String reason, String note = ''});
}

const _kOb = 'ts_cust_ob';
const _kActive = 'ts_cust_active';

/// What the app keeps on the phone besides the sign-in tokens: only which profile was last open.
Future<void> clearLocalCustomerData() async {
  await (await SharedPreferences.getInstance()).remove(_kActive);
}

final authRepoProvider = Provider<AuthRepository>((ref) => ApiAuthRepository(ref));

/// Turned on when the server no longer accepts this phone's sign-in; the app then shows the sign-in screen.
class SessionExpired extends Notifier<bool> {
  @override
  bool build() => false;
  void set(bool v) => state = v;
}

final sessionExpiredProvider = NotifierProvider<SessionExpired, bool>(SessionExpired.new);

/// Calls to /v1/customer with the signed-in phone's tokens.
class CustomerApi {
  CustomerApi(this.ref);
  final Ref ref;
  ApiSession get _session => ref.read(apiSessionProvider);

  Future<T> _guard<T>(Future<T> Function() job) async {
    try {
      return await job();
    } on ApiException catch (e) {
      if (e.status == 401) ref.read(sessionExpiredProvider.notifier).set(true);
      rethrow;
    }
  }

  Future<Json> get(String path) => _guard(() => _session.call('GET', '/v1/customer/$path'));
  Future<Json> post(String path, [Object? body]) =>
      _guard(() => _session.call('POST', '/v1/customer/$path', body ?? const <String, Object>{}));
  /// The invoice PDF of a completed pickup.
  Future<Uint8List> invoice(String orderId) => _guard(() async => Uint8List.fromList(await _session.download('/v1/customer/orders/$orderId/invoice')));
  Future<void> upload(String kind, String filePath) => _guard(() async {
    final bytes = await File(filePath).readAsBytes();
    if (bytes.length > 300 * 1024) throw const ApiException(413, 'too_large', 'That picture is too large. Please take it again.');
    await _session.upload('/v1/customer/files/$kind', bytes);
  });
}

final customerApiProvider = Provider<CustomerApi>(CustomerApi.new);

/// One scrap photo of a pickup. The server answers with the picture as a data URL, so it needs the same signed-in
/// request as everything else (a plain image URL would arrive without the login and show the placeholder).
/// Kept for the life of the app so reopening the order does not download it again.
final orderPhotoProvider = FutureProvider.family<Uint8List, ({String orderId, String photoId})>((ref, k) async {
  final r = await ref.read(customerApiProvider).get('orders/${k.orderId}/photos/${k.photoId}');
  final bytes = decodeDataUrl(r['url'] as String? ?? '');
  if (bytes == null) throw const ApiException(0, 'bad_photo', 'This photo could not be opened.');
  return bytes;
});

/// What we know about the signed-in customer. Household and Industry are separate profiles
/// that can both exist; `active` decides which one orders, addresses and rates are scoped to.
class CustomerState {
  const CustomerState({
    this.loaded = false,
    this.name = '',
    this.profiles = const {},
    this.active = Profile.household,
    this.kyc = KycStatus.none,
    this.kycReason,
    this.pin,
  });
  final bool loaded;

  /// The fixed 4-digit PIN the customer gives the vendor after being paid. Null until the profile exists.
  final String? pin;
  final String name;
  final Set<Profile> profiles;
  final Profile active;
  final KycStatus kyc;

  /// Why our team turned the business down, when it did.
  final String? kycReason;

  bool get hasProfile => profiles.isNotEmpty;
  bool get both => profiles.length > 1;
  bool get industryReady => kyc == KycStatus.approved;
  String get firstName => name.trim().isEmpty ? '' : name.trim().split(' ').first;

  CustomerState copyWith({
    bool? loaded,
    String? name,
    Set<Profile>? profiles,
    Profile? active,
    KycStatus? kyc,
    String? kycReason,
    String? pin,
  }) => CustomerState(
    loaded: loaded ?? this.loaded,
    name: name ?? this.name,
    profiles: profiles ?? this.profiles,
    active: active ?? this.active,
    kyc: kyc ?? this.kyc,
    kycReason: kycReason ?? this.kycReason,
    pin: pin ?? this.pin,
  );
}

class CustomerController extends Notifier<CustomerState> {
  CustomerApi get _api => ref.read(customerApiProvider);

  @override
  CustomerState build() => const CustomerState();

  CustomerState _apply(Json me, {Profile? prefer}) {
    final list = (me['profiles'] as List).cast<Json>();
    final profiles = {for (final p in list) p['segment'] == 'Industry' ? Profile.industry : Profile.household};
    final ind = list.where((p) => p['segment'] == 'Industry').firstOrNull;
    final kyc = switch (ind?['kyc']) {
      'pending' => KycStatus.pending,
      'approved' => KycStatus.approved,
      'rejected' => KycStatus.rejected,
      _ => KycStatus.none,
    };
    final want = prefer ?? state.active;
    return CustomerState(
      loaded: true,
      name: me['name'] as String? ?? '',
      profiles: profiles,
      active: profiles.contains(want) ? want : (profiles.isEmpty ? Profile.household : profiles.first),
      kyc: kyc,
      kycReason: ind?['kycReason'] as String?,
      pin: me['pin'] as String?,
    );
  }

  Future<void> _remember() async =>
      (await SharedPreferences.getInstance()).setString(_kActive, state.active.name);

  /// Fetches the profile, saved addresses and pickups. Throws when the server cannot be reached.
  Future<void> load() async {
    final me = await _api.get('me');
    // After the app is reopened the number typed at sign-in is gone from memory; the phone keeps it with the tokens.
    if (ref.read(phoneProvider).isEmpty) {
      final kept = (await ref.read(apiSessionProvider).phone() ?? '').replaceAll(RegExp(r'\D'), '');
      if (kept.length >= 10) ref.read(phoneProvider.notifier).set(kept.substring(kept.length - 10));
    }
    final saved = (await SharedPreferences.getInstance()).getString(_kActive);
    state = _apply(me, prefer: Profile.values.where((e) => e.name == saved).firstOrNull);
    await Future.wait([
      ref.read(addressesProvider.notifier).load(),
      ref.read(ordersProvider.notifier).refresh(),
    ]);
  }

  Future<void> createHousehold(String name) async {
    state = _apply(await _api.post('profile', {'segment': 'Household', 'name': name.trim()}), prefer: Profile.household);
    await _remember();
  }

  /// The Industry profile exists as soon as the customer chooses it; ordering stays locked until our team approves.
  Future<void> createIndustry() async {
    state = _apply(await _api.post('profile', {'segment': 'Industry'}), prefer: Profile.industry);
    await _remember();
  }

  Future<void> switchTo(Profile p) async {
    if (!state.profiles.contains(p)) return;
    state = state.copyWith(active: p);
    await _remember();
  }

  /// Uploads the two documents, then sends the business details for approval.
  Future<void> submitKyc(KycDraft d) async {
    if (d.gstPath.isEmpty || d.panPath.isEmpty) throw const ApiException(400, 'missing_docs', 'Add your GST certificate and PAN card.');
    await _api.upload('gst', d.gstPath);
    await _api.upload('pan', d.panPath);
    final me = await _api.post('kyc', {
      'biz': d.biz.trim(),
      'type': d.type,
      'owner': d.owner.trim(),
      'gst': d.gst.trim().toUpperCase(),
      'pan': d.pan.trim().toUpperCase(),
      'addressId': d.addressId,
    });
    state = _apply(me);
  }

  /// Asks the server where the approval stands.
  Future<KycStatus> refreshKyc() async {
    state = _apply(await _api.get('me'));
    return state.kyc;
  }

  void _forget() {
    ref.read(ordersProvider.notifier).clear();
    ref.read(addressesProvider.notifier).clear();
    state = const CustomerState(loaded: true);
  }

  Future<void> signOut() async {
    await ref.read(authRepoProvider).signOut();
    _forget();
  }

  /// Asks our team to erase the account, then signs out. Throws if a pickup is still open.
  Future<void> deleteAccount({required String reason, String note = ''}) async {
    await ref.read(authRepoProvider).deleteAccount(reason: reason, note: note);
    _forget();
  }

  /// The server no longer accepts this phone: drop what is shown without calling it.
  void expired() => _forget();

  Future<void> markOnboarded() async => (await SharedPreferences.getInstance()).setBool(_kOb, true);
  Future<bool> onboarded() async => (await SharedPreferences.getInstance()).getBool(_kOb) ?? false;
}

final customerProvider = NotifierProvider<CustomerController, CustomerState>(CustomerController.new);

/// Phone number typed on the sign-in screen, carried to the OTP screen.
class PhoneController extends Notifier<String> {
  @override
  String build() => '';
  void set(String v) => state = v;
}

final phoneProvider = NotifierProvider<PhoneController, String>(PhoneController.new);

/// Scrap types with our prices, per profile.
class CatalogState {
  const CatalogState({this.household = const [], this.industry = const [], this.pincode = '', this.charges = const ChargeRule()});

  /// Minimum order value and what a smaller order is charged.
  final ChargeRule charges;
  final List<ScrapType> household, industry;

  /// The pincode the prices were fetched for. Empty means the range across all zones.
  final String pincode;
  List<ScrapType> of(Profile p) => p == Profile.industry ? industry : household;
}

class CatalogController extends Notifier<CatalogState> {
  @override
  CatalogState build() => const CatalogState();

  Future<void> load(Profile p, {String? pincode}) async {
    final seg = p == Profile.industry ? 'Industry' : 'Household';
    final pin = pincode ?? '';
    final r = await ref.read(customerApiProvider).get('catalog?segment=$seg${pin.isEmpty ? '' : '&pincode=$pin'}');
    double rupees(Object? paise) => (paise as num) / 100;
    final types = [
      for (final c in (r['categories'] as List).cast<Json>())
        for (final i in (c['items'] as List).cast<Json>())
          ScrapType(
            i['id'] as String,
            i['name'] as String,
            c['id'] as String,
            c['name'] as String,
            rupees(i['lowPaise']),
            rupees(i['highPaise']),
            rupees(i['changePaise']),
            unit: i['unit'] as String? ?? 'kg',
          ),
    ];
    rememberScrapTypes(types);
    final charges = ChargeRule.fromJson(r['charges'] as Json?);
    state = p == Profile.industry
        ? CatalogState(household: state.household, industry: types, pincode: pin, charges: charges)
        : CatalogState(household: types, industry: state.industry, pincode: pin, charges: charges);
  }
}

final catalogProvider = NotifierProvider<CatalogController, CatalogState>(CatalogController.new);

/// How many vendors can come to an address now, and how far the nearest one is.
class Nearby {
  const Nearby({required this.served, required this.vendors, this.nearestKm});
  final bool served;
  final int vendors;
  final double? nearestKm;
}

/// Saved addresses, kept apart per profile.
class AddressesController extends Notifier<List<Address>> {
  CustomerApi get _api => ref.read(customerApiProvider);

  @override
  List<Address> build() => const [];

  List<Address> of(Profile p) => state.where((e) => e.profile == p).toList();

  static Address _from(Json a) => Address(
    id: a['id'] as String,
    label: a['label'] as String,
    line: a['line'] as String,
    area: a['area'] as String,
    pincode: a['pincode'] as String,
    profile: a['segment'] == 'Industry' ? Profile.industry : Profile.household,
    isDefault: a['isDefault'] == true,
    house: a['house'] as String? ?? '',
    floor: a['floor'] as String? ?? '',
    landmark: a['landmark'] as String? ?? '',
    lat: (a['lat'] as num?)?.toDouble(),
    lng: (a['lng'] as num?)?.toDouble(),
  );

  Future<void> load() async {
    final r = await _api.get('addresses');
    state = [for (final a in (r['addresses'] as List).cast<Json>()) _from(a)];
  }

  /// Saves an address in a pincode we serve. Throws an [ApiException] with code `not_served` when we do not.
  Future<Address> add({
    required String label,
    required String line,
    required String pincode,
    required Profile profile,
    double? lat,
    double? lng,
    String house = '',
    String floor = '',
    String landmark = '',
  }) async {
    final a = _from(await _api.post('addresses', {
      'segment': profile == Profile.industry ? 'Industry' : 'Household',
      'label': label,
      'line': line,
      'pincode': pincode,
      'lat': ?lat,
      'lng': ?lng,
      if (house.isNotEmpty) 'house': house,
      if (floor.isNotEmpty) 'floor': floor,
      if (landmark.isNotEmpty) 'landmark': landmark,
    }));
    state = [...state, a];
    return a;
  }

  /// Changes a saved address. Same checks as [add]; throws [ApiException] `not_served` when the new pincode is not served.
  Future<Address> update(
    String id, {
    required String label,
    required String line,
    required String pincode,
    double? lat,
    double? lng,
    String house = '',
    String floor = '',
    String landmark = '',
    bool makeDefault = false,
  }) async {
    final seg = state.firstWhere((e) => e.id == id).profile;
    final a = _from({
      ...await _api.post('addresses/$id', {
        'label': label,
        'line': line,
        'pincode': pincode,
        'lat': ?lat,
        'lng': ?lng,
        'house': house,
        'floor': floor,
        'landmark': landmark,
        if (makeDefault) 'makeDefault': true,
      }),
      'segment': seg == Profile.industry ? 'Industry' : 'Household',
    });
    await load();
    return a;
  }

  Future<void> remove(String id) async {
    await _api.post('addresses/$id/delete');
    await load();
  }

  /// Vendors in range of a saved address right now. Asked for in the background when an address is picked.
  Future<Nearby> nearby(String id) async {
    final r = await _api.get('addresses/$id/nearby');
    return Nearby(served: r['served'] == true, vendors: r['vendors'] as int? ?? 0, nearestKm: (r['nearestKm'] as num?)?.toDouble());
  }

  void clear() => state = const [];
}

final addressesProvider = NotifierProvider<AddressesController, List<Address>>(AddressesController.new);

/// Pickups. While one is in progress the list is fetched again every few seconds so the tracking screen follows the vendor.
class OrdersController extends Notifier<List<Order>> {
  Timer? _poll;
  CustomerApi get _api => ref.read(customerApiProvider);

  @override
  List<Order> build() {
    ref.onDispose(() => _poll?.cancel());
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

  Future<void> refresh() async {
    final r = await _api.get('orders');
    state = [for (final o in (r['orders'] as List).cast<Json>()) Order.fromJson(o)];
    _schedule();
  }

  void _schedule() {
    _poll?.cancel();
    if (!state.any((o) => o.isActive)) return;
    final searching = state.any((o) => o.status == OrderStatus.searching && o.slot == null);
    _poll = Timer(Duration(seconds: searching ? 4 : 8), () async {
      try {
        await refresh();
      } catch (_) {
        _schedule();
      }
    });
  }

  void _put(Json j) {
    final o = Order.fromJson(j);
    state = [o, ...state.where((e) => e.id != o.id)]..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    _schedule();
  }

  /// [requestId] stays the same when the app retries, so a lost reply never books the pickup twice.
  Future<Order> place({
    required Profile profile,
    required List<OrderLine> lines,
    required Address address,
    required String requestId,
    String? slotLabel,
    DateTime? slotAt,
  }) async {
    final j = await _api.post('orders', {
      'segment': profile == Profile.industry ? 'Industry' : 'Household',
      'addressId': address.id,
      'requestId': requestId,
      'items': [for (final l in lines) {'subtypeId': l.typeId, 'kg': l.qty}],
      if (slotAt != null) 'slotAt': slotAt.toUtc().toIso8601String(),
      if (slotAt != null) 'slotLabel': slotLabel,
    });
    _put(j);
    return Order.fromJson(j);
  }

  Future<void> reschedule(String id, String label, DateTime at) async =>
      _put(await _api.post('orders/$id/reschedule', {'slotAt': at.toUtc().toIso8601String(), 'slotLabel': label}));

  Future<void> cancel(String id, {String? reason, String? note}) async =>
      _put(await _api.post('orders/$id/cancel', {'reason': ?reason, if (note != null && note.trim().isNotEmpty) 'note': note.trim()}));

  Future<void> rate(String id, double stars, {String comment = ''}) async =>
      _put(await _api.post('orders/$id/rate', {'stars': stars.round(), 'comment': comment}));

  void clear() {
    _poll?.cancel();
    state = const [];
  }
}

final ordersProvider = NotifierProvider<OrdersController, List<Order>>(OrdersController.new);

/// A rating a vendor gave this customer after a pickup.
class ReceivedRating {
  const ReceivedRating(this.stars, this.profile);
  final int stars;
  final Profile profile;
}

final receivedRatingsProvider = FutureProvider.autoDispose<List<ReceivedRating>>((ref) async {
  final r = await ref.read(customerApiProvider).get('ratings');
  return [
    for (final x in (r['ratings'] as List).cast<Json>())
      ReceivedRating(
        x['stars'] as int,
        x['segment'] == 'Industry' ? Profile.industry : Profile.household,
      ),
  ];
});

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

  double get estimate => qty.entries.fold(0, (a, e) => a + e.value * scrapById(e.key).mid);
}

class PickupController extends Notifier<PickupDraft> {
  @override
  PickupDraft build() => const PickupDraft();
  void update(PickupDraft Function(PickupDraft) f) => state = f(state);
  void reset() => state = const PickupDraft();
}

final pickupProvider = NotifierProvider<PickupController, PickupDraft>(PickupController.new);

class KycDraftController extends Notifier<KycDraft> {
  @override
  KycDraft build() => const KycDraft();
  void update(KycDraft Function(KycDraft) f) => state = f(state);
}

final kycDraftProvider = NotifierProvider<KycDraftController, KycDraft>(KycDraftController.new);
