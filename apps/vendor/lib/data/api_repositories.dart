/// The repositories backed by our API (backend/src/vendor). Money arrives in paise and is shown in rupees.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io' show File;
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import 'account_data.dart';
import 'auth_api.dart';
import 'charges.dart';
import 'location_proof.dart';
import 'models.dart';
import 'repositories.dart';
import 'vendor_data.dart';

typedef Json = Map<String, dynamic>;

/// Turned on when the server no longer accepts this phone's sign-in; the app then shows the sign-in screen.
class SessionExpired extends Notifier<bool> {
  @override
  bool build() => false;
  void set(bool v) => state = v;
}

final sessionExpiredProvider = NotifierProvider<SessionExpired, bool>(SessionExpired.new);

num _rupees(Object? paise) => paise == null ? 0 : (paise as num) / 100;
List<Json> _list(Object? v) => [for (final x in (v as List? ?? const [])) x as Json];

class _Api {
  _Api(this.ref);
  final Ref ref;
  ApiSession get session => ref.read(apiSessionProvider);

  Future<T> _guard<T>(Future<T> Function() job) async {
    try {
      return await job();
    } on ApiException catch (e) {
      if (e.status == 401) ref.read(sessionExpiredProvider.notifier).set(true);
      rethrow;
    }
  }

  Future<Json> get(String path) => _guard(() => session.call('GET', '/v1/vendor/$path'));
  Future<Json> post(String path, [Object? body]) => _guard(() => session.call('POST', '/v1/vendor/$path', body ?? const <String, Object>{}));

  /// A file goes up as the raw request body; the server reads the type from the bytes.
  Future<void> upload(String path, String filePath) => _guard(() async {
        final bytes = await File(filePath).readAsBytes();
        if (bytes.length > 300 * 1024) throw const ApiException(413, 'too_large', 'That picture is too large. Please take it again.');
        for (var attempt = 0;; attempt++) {
          // Same keystore entry ApiSession writes the access token to.
          final token = await session.read('vendor_access');
          final http.Response res;
          try {
            res = await http.post(Uri.parse('$kApiUrl/v1/vendor/files/$path'),
                headers: {'authorization': 'Bearer $token', 'content-type': 'application/octet-stream'}, body: bytes).timeout(const Duration(seconds: 90));
          } catch (_) {
            throw const ApiException(0, 'network', 'Could not reach the server.');
          }
          if (res.statusCode == 401 && attempt == 0) {
            await session.refresh();
            continue;
          }
          if (res.statusCode >= 400) {
            Object? data;
            try {
              data = jsonDecode(utf8.decode(res.bodyBytes));
            } catch (_) {
              data = null;
            }
            final map = data is Map ? data : const {};
            throw ApiException(res.statusCode, map['code'] as String? ?? 'error', map['message'] as String? ?? '');
          }
          return;
        }
      });
}

Serve _serve(String s) => Serve.values.firstWhere((e) => e.name == s, orElse: () => Serve.household);

class ApiVendorRepository implements VendorRepository {
  ApiVendorRepository(this.ref) : _api = _Api(ref);
  final Ref ref;
  final _Api _api;
  Json _me = const {};

  /// Fetches the profile and catalog and shares them with the screens.
  Future<Json> load() async {
    final meta = await _api.get('meta');
    final cats = _list(meta['categories']);
    ref.read(catalogProvider.notifier).set(Catalog(
          server: true,
          radiusKm: (meta['radiusKm'] as num?)?.round() ?? 5,
          names: {
            for (final c in cats) c['id'] as String: c['name'] as String,
            for (final c in cats)
              for (final s in _list(c['subtypes'])) s['id'] as String: s['name'] as String,
          },
          categories: [(title: 'aCats', keys: [for (final c in cats) c['id'] as String])],
          items: [for (final c in cats) (title: c['name'] as String, keys: [for (final s in _list(c['subtypes'])) s['id'] as String])],
          pincodes: [
            for (final p in _list(meta['pincodes']))
              PinOption(p['pincode'] as String, p['area'] as String, p['city'] as String,
                  district: p['district'] as String? ?? '', state: p['state'] as String? ?? ''),
          ],
        ));
    return refreshMe();
  }

  Future<Json> refreshMe() async {
    _me = await _api.get('me');
    final v = _me['vendor'] as Json?;
    if (v != null) ref.read(profileProvider.notifier).load(_serve(v['serve'] as String), (v['categories'] as List).cast<String>());
    return _me;
  }

  Json get _vendor => _me['vendor'] as Json? ?? const {};

  Future<Json> _cached() async => _me.isEmpty ? await load() : _me;

  @override
  Future<KycStatus> kycStatus() async => _status((await load())['state'] as String);

  @override
  Future<KycStatus> refreshKyc() async => _status((await refreshMe())['state'] as String);

  @override
  Future<KycDocs> kycDocs() async {
    final me = await refreshMe();
    final docs = {for (final d in _list(me['docs'])) d['kind'] as String: d};
    final business = (me['vendor'] as Json?)?['vendorType'] == 'Business';
    final kinds = ['selfie', 'id_proof', 'id_proof_back', 'shop_photo', if (business) ...['pan', 'business_proof'], ...docs.keys.where((k) => !const {'selfie', 'id_proof', 'id_proof_back', 'shop_photo', 'pan', 'business_proof'}.contains(k))];
    return KycDocs(
      status: _status(me['state'] as String),
      items: [
        for (final k in kinds) KycDocItem(kind: k, sent: docs.containsKey(k), ok: docs[k]?['ok'] as bool?, note: docs[k]?['note'] as String?),
      ],
    );
  }

  @override
  Future<void> replaceKycDoc(String kind, String path) async {
    await _api.upload(kind, path);
    await refreshMe();
  }

  @override
  Future<Uint8List?> kycDocBytes(String kind) async {
    final r = await _api.get('kyc-docs/$kind');
    final url = r['url'] as String? ?? '';
    if (!(r['mime'] as String? ?? '').startsWith('image/') || !url.contains(',')) return null;
    return base64Decode(url.substring(url.indexOf(',') + 1));
  }

  KycStatus _status(String s) => switch (s) {
        'Draft' => KycStatus.none,
        'Incomplete' => KycStatus.incomplete,
        'Pending' => KycStatus.pending,
        'Rejected' => KycStatus.rejected,
        // Approved, or paused by the team: Home shows why a paused shop cannot go online.
        _ => KycStatus.approved,
      };

  @override
  Future<void> submitKyc(ShopDraft d) async {
    // Sign-up carries no KYC files: they are sent later (sendKyc).
    _me = await _api.post('submit', {
      'shop': d.shop.trim(),
      'owner': d.owner.trim(),
      'serve': d.serve!.name,
      'vendorType': d.vendorType,
      'biz': d.biz.trim(),
      'gstin': d.gst.trim().toUpperCase(),
      'address': d.addr.trim(),
      'pincode': d.pincode,
      'lat': d.lat,
      'lng': d.lng,
      'upiId': d.upi.trim(),
      'categories': d.cats.toList(),
      'servicePincodes': d.servicePins.toList(),
    });
    await refreshMe();
  }

  @override
  Future<VendorFlags> flags() async {
    await refreshMe();
    return _flags();
  }

  VendorFlags _flags() {
    final f = _me['setupFee'] as Json? ?? const {};
    return VendorFlags(
      feeAmount: (f['amount'] as num?)?.toInt() ?? 0,
      feePaid: f['paid'] as bool? ?? true,
      kycComplete: _me['kycComplete'] as bool? ?? true,
      skipped: _me['onboardingSkipped'] as bool? ?? false,
      pending: _me['pending'] as bool? ?? false,
      gaps: KycGaps.fromJson(_me['kycGaps'] as Json?),
    );
  }

  @override
  Future<void> skipSetup() async => _api.post('onboarding/skip');

  @override
  Future<Uri?> feeCheckoutPage() async => Uri.parse((await _api.post('setup-fee/order'))['url'] as String);

  @override
  Future<void> sendKyc(ShopDraft d) async {
    for (final e in d.docs.entries) {
      await _api.upload(e.key, e.value);
    }
    _me = await _api.post('kyc', {
      if (d.gst.trim().isNotEmpty) 'gstin': d.gst.trim().toUpperCase(),
      if (d.upi.trim().isNotEmpty) 'upiId': d.upi.trim(),
    });
    await refreshMe();
  }

  /// The free trial starts on approval, so there is nothing to pay first.
  @override
  Future<bool> feeRequired() async => false;
  @override
  Future<void> activate() async {}
  @override
  Future<bool> pay(String planId) async => (await ref.read(billingRepoProvider).pay(planId));

  /// An approved shop always reaches Home, even with a lapsed plan: accepted pickups must still be finished.
  @override
  Future<bool> isActive() async => const ['Approved', 'Suspended'].contains((await _cached())['state']);

  @override
  Future<SubStatus> subscription() async {
    await _cached();
    return subStatus((_me['subscription'] as Json?)?['state'] as String?);
  }

  static SubStatus subStatus(String? s) => switch (s) {
        'Trial' => SubStatus.trial,
        'Grace' => SubStatus.grace,
        'Expired' => SubStatus.expired,
        _ => SubStatus.active,
      };

  ({String? name, DateTime? ends}) get plan {
    final s = _me['subscription'] as Json?;
    final ends = s?['endsAt'] as String?;
    return (name: s?['planName'] as String?, ends: ends == null ? null : DateTime.parse(ends).toLocal());
  }

  Json get me => _me;

  @override
  Future<String> shopName() async {
    await _cached();
    return _vendor['shop'] as String? ?? '';
  }

  @override
  Future<String> ownerName() async {
    await _cached();
    return _vendor['owner'] as String? ?? '';
  }

  @override
  Future<void> updateProfile({required String shop, required String owner}) async {
    await _api.post('profile', {'shop': shop, 'owner': owner});
    await refreshMe();
  }

  @override
  Future<void> setCategories(List<String> cats) async {
    await _api.post('categories', {'categories': cats});
    await refreshMe();
  }

  @override
  Future<void> requestDeletion({required String reason, String note = ''}) async => _api.post('delete-request', {'reason': reason, 'note': note});

  @override
  Future<List<String>> rejectionNotes() async {
    await refreshMe();
    final reason = _me['reason'] as String? ?? '';
    return [
      reason,
      // The team's reason usually repeats the note of each file: say it once.
      for (final d in _list(_me['docs']))
        if (d['ok'] == false && !reason.contains(d['note'] as String? ?? '')) d['note'] as String,
    ].where((s) => s.isNotEmpty).toList();
  }

  @override
  Future<ShopDraft?> sentDraft() async {
    await _cached();
    final v = _me['vendor'] as Json?;
    if (v == null) return null;
    final gaps = _me['kycGaps'] as Json?;
    final redo = gaps != null
        ? KycGaps.fromJson(gaps).redo.toSet()
        : {
            for (final d in _list(_me['docs']))
              if (d['ok'] == false) d['kind'] as String,
          };
    return ShopDraft(
      serve: _serve(v['serve'] as String),
      shop: v['shop'] as String,
      owner: v['owner'] as String,
      contact: last10(v['phone'] as String),
      biz: v['biz'] as String,
      gst: v['gstin'] as String,
      addr: v['address'] as String,
      pincode: v['pincode'] as String,
      upi: v['upiId'] as String,
      vendorType: v['vendorType'] as String,
      cats: (v['categories'] as List).cast<String>().toSet(),
      servicePins: (v['servicePincodes'] as List).cast<String>().toSet(),
      // Files uploaded earlier count too, even when sending stopped half way: they do not have to be taken again.
      sentDocs: {
        for (final d in _list(_me['docs'])) d['kind'] as String,
        ...(_me['uploaded'] as List? ?? const []).cast<String>(),
      }.difference(redo),
    );
  }
}

class ApiRatesRepository implements RatesRepository {
  ApiRatesRepository(Ref ref) : _api = _Api(ref);
  final _Api _api;

  Future<List<Json>> _prices() async {
    final rows = _list((await _api.get('prices'))['prices']);
    for (final p in rows) {
      subtypeUnits[p['subtypeId'] as String] = p['unit'] as String? ?? 'kg';
    }
    return rows;
  }

  /// One row per scrap type in the shop's categories. The server knows which, so `cats` is not sent.
  @override
  Future<List<RateItem>> rates(List<String> cats) async => [
        for (final p in await _prices())
          RateItem(
            cat: p['subtypeId'] as String,
            price: _rupees(p['vendorPaise']),
            prev: _rupees(p['vendorPaise']),
            areaLow: _rupees(p['ourPaise']),
            areaHigh: _rupees(p['ourPaise']),
            perPiece: false,
            group: p['category'] as String,
          ),
      ];

  @override
  Future<void> save(Map<String, num> prices) async {
    if (prices.isEmpty) return;
    await _api.post('prices', {
      'prices': [
        for (final e in prices.entries) {'subtypeId': e.key, 'paise': (e.value * 100).round()},
      ],
    });
  }

  /// At the door the rate is ours for the pickup's area, never the shop's own list.
  @override
  Future<Map<String, num>> weighRates() async => {
        for (final p in await _prices())
          if (p['ourPaise'] != null) p['subtypeId'] as String: _rupees(p['ourPaise']),
      };
}

/// The 10-digit mobile number out of "+91 98765 43210" and the like.
String last10(String phone) {
  final d = phone.replaceAll(RegExp(r'\D'), '');
  return d.length > 10 ? d.substring(d.length - 10) : d;
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
String _when(Json p) {
  final slot = p['slot'] as String? ?? 'ASAP';
  if (slot != 'ASAP') return slot;
  final d = DateTime.parse(p['createdAt'] as String).toLocal();
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${d.day} ${_months[d.month - 1]}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

/// Short unit name for a one-line list; the screens translate their own.
String _unitName(Object? u) => switch (u) { 'pc' => 'pc', 'ton' => 'tonne', _ => (u as String?) ?? 'kg' };

String _kg(Object? v) {
  final d = (v as num? ?? 0).toDouble();
  return d == d.roundToDouble() ? '${d.toInt()}' : '$d';
}

Pickup pickupFromJson(Json p) {
  final stage = p['stage'] as String;
  final status = switch (stage) {
    'cancelled' => PickupStatus.cancel,
    _ => PickupStatus.values.firstWhere((s) => s.name == stage, orElse: () => PickupStatus.accepted),
  };
  final items = _list(p['items']);
  for (final i in items) {
    final id = i['subtypeId'] as String?;
    if (id != null && i['unit'] != null) subtypeUnits[id] = i['unit'] as String;
  }
  final area = [p['area'] as String? ?? '', p['pincode'] as String? ?? ''].where((s) => s.isNotEmpty).join(' ');
  final weighed = [
    for (final i in items)
      if (((i['actualKg'] as num?) ?? 0) > 0)
        WeighedLine(idx: i['idx'] as int, cat: i['subtypeId'] as String? ?? '', perPiece: isCountUnit(i['unit'] as String? ?? 'kg'), qty: (i['actualKg'] as num).toDouble(), rate: _rupees(i['ratePaise'])),
  ];
  final dispute = p['dispute'] as Json?;
  return Pickup(
    rates: {for (final e in (p['ratesPaise'] as Json? ?? const {}).entries) e.key: _rupees(e.value)},
    id: p['id'] as String,
    name: p['customer'] as String,
    phone: p['phone'] as String? ?? '',
    area: area,
    addr: area,
    lat: (p['lat'] as num?)?.toDouble(),
    lng: (p['lng'] as num?)?.toDouble(),
    items: items.map((i) => '${i['subtype']} ~${_kg(i['estKg'])} ${_unitName(i['unit'])}').join(', '),
    price: rupees(_rupees(p['totalPaise'] ?? p['estimatePaise'])),
    charges: Charges.fromJson(p['charges'] as Json?),
    chargeRule: ChargeRule.fromJson(p['chargeRule'] as Json?),
    bonus: _rupees(p['bonusPaise']),
    bonusCode: p['bonusCode'] as String?,
    when: _when(p),
    status: status,
    lines: [
      for (final i in items)
        PickupLine(i['subtypeId'] as String? ?? '', (i['estKg'] as num).toDouble(), perPiece: isCountUnit(i['unit'] as String? ?? 'kg'), idx: i['idx'] as int, rate: _rupees(i['ratePaise'])),
    ],
    weighed: status == PickupStatus.verifying || status == PickupStatus.disputed || status == PickupStatus.done ? weighed : const [],
    dispute: dispute == null || (dispute['reason'] == '' && dispute['decision'] == null && status != PickupStatus.disputed)
        ? null
        : Dispute(reason: 'weight', comment: dispute['reason'] as String, reply: dispute['reply'] as String?, decision: dispute['decision'] as String?),
  );
}

class ApiOrdersRepository implements OrdersRepository {
  ApiOrdersRepository(Ref ref) : _api = _Api(ref);
  final _Api _api;

  @override
  Future<List<Pickup>> pickups() async => [for (final p in _list((await _api.get('pickups'))['pickups'])) pickupFromJson(p)];

  @override
  Future<Pickup?> pickup(String id) async {
    try {
      return pickupFromJson(await _api.get('pickups/$id'));
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  @override
  Future<void> transition(String id, PickupStatus to, {LocationFix? fix}) async =>
      _api.post('pickups/$id/${to == PickupStatus.ontheway ? 'start' : 'arrive'}', {if (fix != null) 'location': fix.toJson()});

  @override
  Future<void> release(String id) async => _api.post('pickups/$id/release');

  @override
  Future<void> submitVerification(String id, List<WeighedLine> lines, List<String> photos, {Map<String, LocationFix> shots = const {}}) async {
    for (final p in photos) {
      final q = {'assignmentId': id, ...?shots[p]?.toQuery()};
      await _api.upload('pickup_photo?${Uri(queryParameters: q).query}', p);
    }
    await _api.post('pickups/$id/verify', {
      'lines': [
        for (final l in lines) {'idx': l.idx, 'subtypeId': l.cat, 'kg': l.qty},
      ],
    });
  }

  @override
  Future<void> completePaid(String id, {required String pin, LocationFix? fix}) async =>
      _api.post('orders/$id/complete', {'pin': pin, if (fix != null) 'location': fix.toJson()});

  @override
  Future<void> respondDispute(String id, String reply) async => _api.post('pickups/$id/dispute-reply', {'reply': reply});
}

class ApiHomeRepository implements HomeRepository {
  ApiHomeRepository(this.ref) : _api = _Api(ref);
  final Ref ref;
  final _Api _api;

  @override
  Duration get firstPoll => const Duration(seconds: 1);
  @override
  Duration get poll => const Duration(seconds: 5);

  @override
  Future<HomeSnapshot> load() async {
    final vendor = ref.read(vendorRepoProvider) as ApiVendorRepository;
    if (vendor.me.isEmpty) {
      await vendor.load();
    } else {
      await vendor.refreshMe();
    }
    final me = vendor.me;
    final v = me['vendor'] as Json? ?? const {};
    final today = me['today'] as Json? ?? const {};
    final open = (await ref.read(ordersRepoProvider).pickups()).where((p) => !p.past).toList();
    return HomeSnapshot(
      shop: v['shop'] as String? ?? '',
      owner: v['owner'] as String? ?? '',
      sub: ApiVendorRepository.subStatus((me['subscription'] as Json?)?['state'] as String?),
      online: me['online'] == true,
      active: open.firstOrNull,
      moreOpen: open.length > 1 ? open.length - 1 : 0,
      planEnds: vendor.plan.ends,
      todayPickups: today['pickups'] as int?,
      todayPaid: _rupees(today['paidPaise']),
      rating: (v['rating'] as num?)?.toDouble(),
    );
  }

  @override
  Future<void> setOnline(bool online) async => _api.post('online', {'online': online});

  @override
  Future<Offer?> offer() async {
    final o = _list((await _api.get('offers'))['offers']).firstOrNull;
    if (o == null) return null;
    return Offer(
      id: o['id'] as String,
      area: '${o['area']} ${o['pincode'] ?? ''}'.trim(),
      distanceKm: (o['distanceKm'] as num?)?.toDouble(),
      estimate: _rupees(o['estimatePaise']),
      charges: Charges.fromJson(o['charges'] as Json?),
      items: _list(o['items']).map((i) => '${i['subtype']} ~${_kg(i['estKg'])} ${_unitName(i['unit'])}').join(', '),
      industry: o['segment'] == 'Industry',
      secondsLeft: o['secondsLeft'] as int,
      totalSeconds: (o['totalSeconds'] as num?)?.toInt() ?? offerSeconds,
    );
  }

  @override
  Future<void> accept(String id) async => _api.post('offers/$id/accept');
  @override
  Future<void> decline(String id) async => _api.post('offers/$id/decline');
  @override
  Future<Pickup?> pickup(String id) => ref.read(ordersRepoProvider).pickup(id);
}

class ApiShopRepository implements ShopRepository {
  ApiShopRepository(this.ref) : _api = _Api(ref);
  final Ref ref;
  final _Api _api;

  @override
  Future<ShopDetails> details() async {
    final vendor = ref.read(vendorRepoProvider) as ApiVendorRepository;
    final v = (await vendor.refreshMe())['vendor'] as Json? ?? const {};
    return ShopDetails(
      shop: v['shop'] as String? ?? '',
      owner: v['owner'] as String? ?? '',
      phone: v['phone'] as String? ?? '',
      biz: v['biz'] as String? ?? '',
      gst: v['gstin'] as String? ?? '',
      addr: v['address'] as String? ?? '',
    );
  }

  @override
  Future<bool> save(ShopDetails d) async {
    final r = await _api.post('profile', {'shop': d.shop.trim(), 'owner': d.owner.trim(), 'biz': d.biz.trim(), 'gstin': d.gst.trim().toUpperCase()});
    await (ref.read(vendorRepoProvider) as ApiVendorRepository).refreshMe();
    return r['recheck'] == true;
  }
}

class ApiBillingRepository implements BillingRepository {
  ApiBillingRepository(this.ref) : _api = _Api(ref);
  final Ref ref;
  final _Api _api;

  @override
  Future<List<PaymentRecord>> history() async => [
        for (final p in _list((await _api.get('subscription'))['payments']))
          PaymentRecord(
            id: p['id'] as String,
            date: DateTime.parse(p['at'] as String).toLocal(),
            planId: '',
            planName: p['plan'] as String,
            amount: _rupees(p['amountPaise']),
            invoiceNo: p['invoice'] as String? ?? p['id'] as String,
          ),
      ];

  @override
  Future<List<PlanOption>> options() async => [
        for (final p in _list((await _api.get('meta'))['plans']))
          PlanOption(p['id'] as String, _rupees(p['pricePaise']), name: p['name'] as String, yearly: p['period'] == 'Annual'),
      ];

  /// Money is paid on the web page, never inside the app.
  @override
  Future<bool> pay(String planId) async => false;

  @override
  Future<Uri?> checkoutPage(String planId) async => Uri.parse((await _api.post('subscription/checkout', {'planId': planId}))['url'] as String);

  @override
  Future<bool> onlinePayments() async => (await _api.get('subscription'))['paymentsAvailable'] == true;

  @override
  Future<DateTime> redeem(String code) async {
    final r = await _api.post('subscription/coupon', {'code': code});
    await (ref.read(vendorRepoProvider) as ApiVendorRepository).refreshMe();
    return DateTime.parse(r['endsAt'] as String).toLocal();
  }
}

class ApiSupportRepository implements SupportRepository {
  ApiSupportRepository(Ref ref) : _api = _Api(ref);
  final _Api _api;

  @override
  Future<List<Ticket>> tickets() async => [
        for (final t in _list((await _api.get('support'))['tickets']))
          Ticket(
            id: t['id'] as String,
            topic: t['topic'] as String,
            message: t['message'] as String,
            created: DateTime.parse(t['at'] as String).toLocal(),
            status: t['status'] == 'Closed' ? TicketStatus.closed : TicketStatus.open,
          ),
      ];

  @override
  Future<Ticket?> ticket(String id) async => (await tickets()).where((t) => t.id == id).firstOrNull;

  @override
  Future<Ticket> create(String topic, String message) async {
    final r = await _api.post('support', {'topic': topic, 'message': message.trim()});
    return Ticket(id: r['id'] as String, topic: topic, message: message.trim(), created: DateTime.now(), status: TicketStatus.open);
  }

  @override
  Future<void> close(String id) async => _api.post('support/$id/close');
}
