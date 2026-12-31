import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api_repositories.dart';
import 'auth_api.dart';
import 'catalog.dart';
import 'location_proof.dart';
import 'models.dart';
import 'repositories.dart';
import 'charges.dart';

export 'catalog.dart';
export 'home_data.dart';

// ---------------------------------------------------------------- profile

/// What the vendor buys. Drives which rows Rates shows and which chips Account offers.
/// Backend later: vendor_categories rows for this vendor.
class VendorProfile {
  const VendorProfile({this.serve = Serve.both, this.cats = const ['paper', 'iron', 'plastic', 'imetal', 'pack']});
  final Serve serve;
  final List<String> cats;
  VendorProfile copyWith({Serve? serve, List<String>? cats}) => VendorProfile(serve: serve ?? this.serve, cats: cats ?? this.cats);
}

class ProfileController extends Notifier<VendorProfile> {
  @override
  VendorProfile build() => const VendorProfile();
  void load(Serve serve, List<String> cats) => state = VendorProfile(serve: serve, cats: cats);
  void setCats(Iterable<String> cats) {
    // Keep a stable display order: the catalog's.
    final all = ref.read(catalogProvider).categoryKeys;
    state = state.copyWith(cats: all.where(cats.toSet().contains).toList());
  }
}

final profileProvider = NotifierProvider<ProfileController, VendorProfile>(ProfileController.new);

// ---------------------------------------------------------------- rates

class RateItem {
  const RateItem({required this.cat, required this.price, required this.prev, required this.areaLow, required this.areaHigh, required this.perPiece, this.group});
  final String cat;
  final num price, prev, areaLow, areaHigh; // rupees; 0 means not set
  final bool perPiece;
  final String? group; // category name, when the list comes from the server
}

abstract class RatesRepository {
  Future<List<RateItem>> rates(List<String> cats);
  Future<void> save(Map<String, num> prices);

  /// Rate to start each weighed line from, by key.
  Future<Map<String, num>> weighRates();
}

/// price, previous price, area low, area high (same sample numbers as the prototype).
const _rdata = <String, List<int>>{
  'paper': [14, 13, 12, 16],
  'card': [8, 8, 7, 9],
  'plastic': [18, 19, 15, 20],
  'iron': [32, 30, 28, 34],
  'alu': [105, 105, 95, 115],
  'copper': [640, 625, 600, 680],
  'ewaste': [25, 25, 20, 30],
  'glass': [2, 2, 1, 3],
  'battery': [85, 80, 75, 95],
  'imetal': [36, 34, 30, 40],
  'pack': [7, 7, 6, 9],
  'parts': [55, 55, 45, 65],
  'iplastic': [20, 21, 16, 22],
};
/// Categories sold by the piece. Everything else is per kg. Backend later: unit column on the category table.
const perPieceCats = {'ewaste', 'battery', 'parts'};
bool isPerPiece(String cat) => perPieceCats.contains(cat);

/// The unit each scrap item is priced and counted in, by item id. Filled from what the server sends.
final subtypeUnits = <String, String>{};
String unitOf(String cat) => subtypeUnits[cat] ?? (isPerPiece(cat) ? 'pc' : 'kg');

/// Units counted in whole numbers; the others (kg, tonne, metre, foot, litre) can have decimals.
bool isCountUnit(String unit) => const {'pc', 'nos', 'pair', 'set', 'dozen'}.contains(unit);

/// The i18n key of a unit's name.
String unitKey(String unit) => switch (unit) {
      'kg' => 'uKg',
      'pc' => 'uPc',
      'ton' => 'uTon',
      'nos' => 'uNos',
      'pair' => 'uPair',
      'set' => 'uSet',
      'dozen' => 'uDozen',
      'm' => 'uM',
      'ft' => 'uFt',
      'l' => 'uL',
      _ => 'uKg',
    };

class MockRatesRepository implements RatesRepository {
  final Map<String, num> _price = {};
  final Map<String, num> _prev = {};

  @override
  Future<Map<String, num>> weighRates() async => {for (final r in await rates([...householdCats, ...industryCats])) r.cat: r.price};

  @override
  Future<List<RateItem>> rates(List<String> cats) async {
    await Future<void>.delayed(const Duration(milliseconds: 800));
    return [
      for (final k in cats)
        if (_rdata.containsKey(k))
          RateItem(
            cat: k,
            price: _price[k] ?? _rdata[k]![0],
            prev: _prev[k] ?? _rdata[k]![1],
            areaLow: _rdata[k]![2],
            areaHigh: _rdata[k]![3],
            perPiece: isPerPiece(k),
          ),
    ];
  }

  @override
  Future<void> save(Map<String, num> prices) async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    prices.forEach((k, v) {
      final old = _price[k] ?? _rdata[k]![0];
      if (old != v) _prev[k] = old;
      _price[k] = v;
    });
  }
}

final ratesRepoProvider = Provider<RatesRepository>((ref) => ApiRatesRepository(ref));

// ---------------------------------------------------------------- pickups

/// Order state machine, vendor side (BACKEND_SPEC 3.3):
/// Assigned -> Enroute -> Arrived -> Verifying -> Completed, or Cancelled.
/// Verifying --(customer flags weight/price)--> Disputed --(admin resolves)--> Completed.
enum PickupStatus { accepted, ontheway, arrived, verifying, disputed, done, cancel }

/// One item the customer listed. `est` is the customer's estimate (kg or pieces).
class PickupLine {
  const PickupLine(this.cat, this.est, {this.perPiece = false, this.idx, this.rate});
  final int? idx; // the order item on the server
  final num? rate; // our rate on the order, rupees
  final String cat;
  final double est;
  final bool perPiece;
}

/// What the vendor weighed and priced for one item.
class WeighedLine {
  const WeighedLine({required this.cat, required this.perPiece, required this.qty, required this.rate, this.idx});
  final int? idx;
  final String cat;
  final bool perPiece;
  final double qty;
  final num rate;
  /// Rounded to the paisa, the same way the server does it.
  num get total => (qty * rate * 100).round() / 100;
}

/// A customer's complaint about the verified weight, price or type. An admin decides (v1 is manual).
/// Backend later: order_disputes row (raised_by, reason, status, admin_note, resolution).
class Dispute {
  const Dispute({required this.reason, this.comment = '', this.reply, this.decision});
  final String reason; // weight | price | type
  final String comment; // what the customer wrote
  final String? reply; // what the vendor answered
  final String? decision; // admin's note once resolved

  Dispute copyWith({String? reply, String? decision}) => Dispute(reason: reason, comment: comment, reply: reply ?? this.reply, decision: decision ?? this.decision);
}

class Pickup {
  const Pickup({
    required this.id,
    required this.name,
    required this.area,
    required this.addr,
    required this.items,
    required this.price,
    required this.when,
    required this.status,
    this.lines = const [],
    this.weighed = const [],
    this.dispute,
    this.phone = '',
    this.lat,
    this.lng,
    this.rates = const {},
    this.charges = const Charges(),
    this.chargeRule = const ChargeRule(),
    this.bonus = 0,
    this.bonusCode,
  });
  /// Extra money from the customer's coupon, in rupees. The vendor pays it with the scrap money. Known once the scrap is weighed.
  final num bonus;
  final String? bonusCode; // the coupon on this order, if any
  final Charges charges; // what the vendor keeps, as the server has it
  final ChargeRule chargeRule; // to work it out while weights are being typed
  final Map<String, num> rates; // rupees per scrap type in this order's area, from the server
  final String id, name, area, addr, items, price, when;
  final String phone; // empty once the job is closed
  final double? lat, lng;
  final PickupStatus status;
  final List<PickupLine> lines; // what the customer listed
  final List<WeighedLine> weighed; // what the vendor verified (empty until sent)
  final Dispute? dispute;
  bool get past => status == PickupStatus.done || status == PickupStatus.cancel;

  Pickup copyWith({PickupStatus? status, String? price, List<WeighedLine>? weighed, Dispute? dispute}) => Pickup(
        id: id,
        name: name,
        area: area,
        addr: addr,
        items: items,
        price: price ?? this.price,
        when: when,
        status: status ?? this.status,
        lines: lines,
        weighed: weighed ?? this.weighed,
        dispute: dispute ?? this.dispute,
        phone: phone,
        lat: lat,
        lng: lng,
        rates: rates,
        charges: charges,
        chargeRule: chargeRule,
        bonus: bonus,
        bonusCode: bonusCode,
      );
}

/// Backend later: orders + order_events; transitions go through `transition-order`,
/// weights and photos through `submit-verification`.
abstract class OrdersRepository {
  Future<List<Pickup>> pickups();
  Future<Pickup?> pickup(String id);
  /// Moving to [PickupStatus.arrived] sends where the vendor is; the server refuses it away from the customer's address.
  Future<void> transition(String id, PickupStatus to, {LocationFix? fix});

  /// Vendor gives the order back; it returns to matching (cancel count is tracked server-side).
  Future<void> release(String id);

  /// Sends the verified scrap (actual types, weights, prices) and photos. Moves the order to
  /// Verifying; the total is what the vendor now owes the customer.
  /// [shots] holds where and when each photo (by its path) was taken.
  Future<void> submitVerification(String id, List<WeighedLine> lines, List<String> photos, {Map<String, LocationFix> shots = const {}});

  /// Vendor confirms they paid the customer directly and gives the customer's 4-digit PIN. Moves the order to Completed.
  Future<void> completePaid(String id, {required String pin, LocationFix? fix});

  /// Vendor's answer to a dispute. Goes to the admin who decides. Backend later: order_disputes.vendor_reply.
  Future<void> respondDispute(String id, String reply);
}

/// A weight or a rate without a trailing ".0".
String fmtQty(double d) => d == d.roundToDouble() ? d.toInt().toString() : d.toString();

String rupees(num v) {
  final paise = (v * 100).round();
  if (paise % 100 != 0) return '${rupees(paise ~/ 100)}.${(paise % 100).toString().padLeft(2, '0')}';
  final s = '${paise ~/ 100}';
  if (s.length <= 3) return '₹$s';
  final head = s.substring(0, s.length - 3), tail = s.substring(s.length - 3);
  final grouped = head.replaceAllMapped(RegExp(r'(\d)(?=(\d\d)+$)'), (m) => '${m[1]},');
  return '₹$grouped,$tail';
}

class MockOrdersRepository implements OrdersRepository {
  final List<Pickup> _all = [
    const Pickup(
      id: 'o1',
      name: 'Priya Sharma',
      area: 'Lajpat Nagar, New Delhi',
      addr: '14/2, Lajpat Nagar II, New Delhi 110024',
      items: 'Paper ~12 kg, Iron ~8 kg',
      price: '₹420',
      when: 'Today, 4:30 PM',
      status: PickupStatus.accepted,
      lines: [PickupLine('paper', 12), PickupLine('iron', 8)],
    ),
    const Pickup(
      id: 'o2',
      name: 'Amit Verma',
      area: 'Sector 22, Noida',
      addr: 'B-31, Sector 22, Noida 201301',
      items: 'Plastic ~6 kg, E-waste 2 pieces',
      price: '₹310',
      when: 'Today, 6:00 PM',
      status: PickupStatus.ontheway,
      lines: [PickupLine('plastic', 6), PickupLine('ewaste', 2, perPiece: true)],
    ),
    const Pickup(id: 'o3', name: 'Meera Joshi', area: 'Greater Kailash, New Delhi', addr: '', items: 'Paper ~20 kg', price: '₹1,180', when: '10 Nov, 11:15 AM', status: PickupStatus.done),
    const Pickup(id: 'o4', name: 'Sunil Gupta', area: 'Sector 62, Noida', addr: '', items: 'Iron ~15 kg, Copper ~1 kg', price: '₹640', when: '9 Nov, 3:40 PM', status: PickupStatus.done),
    const Pickup(id: 'o5', name: 'Rohan Mehta', area: 'Saket, New Delhi', addr: '', items: 'Cardboard ~10 kg', price: '₹90', when: '8 Nov, 9:00 AM', status: PickupStatus.cancel),
  ];

  void _set(String id, Pickup Function(Pickup) f) {
    final i = _all.indexWhere((p) => p.id == id);
    if (i >= 0) _all[i] = f(_all[i]);
  }

  @override
  Future<List<Pickup>> pickups() async {
    await Future<void>.delayed(const Duration(milliseconds: 800));
    return List.unmodifiable(_all);
  }

  @override
  Future<Pickup?> pickup(String id) async => _all.where((p) => p.id == id).firstOrNull;

  @override
  Future<void> transition(String id, PickupStatus to, {LocationFix? fix}) async {
    await Future<void>.delayed(const Duration(milliseconds: 500));
    _set(id, (p) => p.copyWith(status: to));
  }

  @override
  Future<void> release(String id) async {
    await Future<void>.delayed(const Duration(milliseconds: 600));
    _all.removeWhere((p) => p.id == id);
  }

  @override
  Future<void> submitVerification(String id, List<WeighedLine> lines, List<String> photos, {Map<String, LocationFix> shots = const {}}) async {
    await Future<void>.delayed(const Duration(milliseconds: 1200));
    _set(id, (p) => p.copyWith(status: PickupStatus.verifying, price: rupees(lines.fold(0, (a, l) => a + l.total)), weighed: lines));
  }

  @override
  Future<void> respondDispute(String id, String reply) async {
    await Future<void>.delayed(const Duration(milliseconds: 700));
    _set(id, (p) => p.copyWith(dispute: (p.dispute ?? const Dispute(reason: 'weight')).copyWith(reply: reply.trim())));
  }

  @override
  Future<void> completePaid(String id, {required String pin, LocationFix? fix}) async {
    if (pin != "1234") throw const ApiException(422, "wrong_pin", "That PIN is not right. Ask the customer again.");
    await Future<void>.delayed(const Duration(milliseconds: 700));
    _set(id, (p) => p.copyWith(status: PickupStatus.done));
  }
}

/// Dev-only: stands in for the customer app and the admin CRM until they exist.
extension MockDisputeTools on MockOrdersRepository {
  Future<void> debugRaise(String id, String reason, String comment) async =>
      _set(id, (p) => p.copyWith(status: PickupStatus.disputed, dispute: Dispute(reason: reason, comment: comment)));

  /// Admin decision: sets the final lines, completes the order.
  Future<void> debugResolve(String id, List<WeighedLine> lines, String decision) async => _set(
        id,
        (p) => p.copyWith(
          status: PickupStatus.done,
          weighed: lines,
          price: rupees(lines.fold(0, (a, l) => a + l.total)),
          dispute: (p.dispute ?? const Dispute(reason: 'weight')).copyWith(decision: decision),
        ),
      );
}

final ordersRepoProvider = Provider<OrdersRepository>((ref) => ApiOrdersRepository(ref));

final pickupsProvider = FutureProvider.autoDispose<List<Pickup>>((ref) => ref.watch(ordersRepoProvider).pickups());

// ---------------------------------------------------------------- account

class AccountInfo {
  const AccountInfo({required this.shop, required this.owner, required this.phone, required this.sub, this.planName, this.planEnds});
  final String shop, owner, phone;
  final SubStatus sub;
  final String? planName; // null for the sample data
  final DateTime? planEnds;
}

final accountProvider = FutureProvider.autoDispose<AccountInfo>((ref) async {
  final v = ref.watch(vendorRepoProvider);
  final a = ref.watch(authRepoProvider);
  final r = await Future.wait<Object?>([v.shopName(), v.ownerName(), a.currentPhone(), v.subscription()]);
  if (v is ApiVendorRepository) {
    final p = v.plan;
    return AccountInfo(shop: r[0]! as String, owner: r[1]! as String, phone: (r[2] as String?) ?? '', sub: r[3]! as SubStatus, planName: p.name, planEnds: p.ends);
  }
  await Future<void>.delayed(const Duration(milliseconds: 600));
  return AccountInfo(shop: r[0]! as String, owner: r[1]! as String, phone: (r[2] as String?) ?? '9876543210', sub: r[3]! as SubStatus);
});
