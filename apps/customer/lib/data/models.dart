import 'dart:convert';
import 'dart:typed_data';

import 'charges.dart';

enum Profile { household, industry }

enum KycStatus { none, pending, rejected, approved }

enum OtpResult { ok, wrong, expired, locked }

class OtpCheck {
  const OtpCheck(this.result, {this.triesLeft = 0});
  final OtpResult result;
  final int triesLeft;
}

/// Order states follow BACKEND_SPEC 3.3. The app shows `verifying` as "Weighing your scrap".
enum OrderStatus {
  searching,
  assigned,
  enroute,
  arrived,
  verifying,
  completed,
  cancelled,
}

/// Units counted in whole numbers. The others (kg, tonne, metre, foot, litre) can have decimals.
bool isCountUnit(String unit) => const {'pc', 'nos', 'pair', 'set', 'dozen'}.contains(unit);

/// The i18n key of a unit's name.
String unitKey(String unit) => 'un_${const {'kg', 'ton', 'pc', 'nos', 'pair', 'set', 'dozen', 'm', 'ft', 'l'}.contains(unit) ? unit : 'kg'}';

/// One scrap type in the rate list, from the server catalog. Rupees per kg: `low` and `high` are the same
/// number for a pincode (our price in that zone) and a range when no pincode is known yet.
class ScrapType {
  const ScrapType(
    this.id,
    this.name,
    this.group,
    this.groupName,
    this.low,
    this.high,
    this.change, {
    this.unit = 'kg',
  });
  final String id, name, group, groupName;
  final double low, high, change;

  /// What the price and the quantity are counted in: kg, pc, nos, m...
  final String unit;
  bool get piece => isCountUnit(unit);
  double get mid => (low + high) / 2;

  /// "₹28" for one price, "₹28–34" for a range.
  String get priceText => low == high ? '₹${fmtRate(low)}' : '₹${fmtRate(low)}–${fmtRate(high)}';
}

final _known = <String, ScrapType>{};

/// Remembers catalog entries so a price or name can be looked up by id anywhere in the app.
void rememberScrapTypes(Iterable<ScrapType> types) {
  for (final t in types) {
    _known[t.id] = t;
  }
}

ScrapType scrapById(String id) =>
    _known[id] ?? ScrapType(id, id, '', '', 0, 0, 0);

/// 28 or 28.5, never 28.0.
String fmtRate(double v) =>
    v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '');

/// Rupees with Indian digit grouping (₹1,23,456).
String rupees(num v) {
  final n = v.round();
  final s = n.abs().toString();
  String g;
  if (s.length <= 3) {
    g = s;
  } else {
    final head = s.substring(0, s.length - 3);
    final parts = <String>[];
    for (var i = head.length; i > 0; i -= 2) {
      parts.insert(0, head.substring(i - 2 < 0 ? 0 : i - 2, i));
    }
    g = '${parts.join(',')},${s.substring(s.length - 3)}';
  }
  return '${n < 0 ? '-' : ''}₹$g';
}

class Address {
  const Address({
    required this.id,
    required this.label,
    required this.line,
    required this.area,
    required this.profile,
    this.isDefault = false,
    this.pincode = '',
    this.house = '',
    this.floor = '',
    this.landmark = '',
    this.lat,
    this.lng,
  });
  final String id, label, line, area, pincode;

  /// Where the pin was dropped on the map; needed to edit the address.
  final double? lat, lng;

  /// What the customer typed on top of the map pin.
  final String house, floor, landmark;
  final Profile profile;
  final bool isDefault;
}

class OrderLine {
  const OrderLine(this.typeId, this.name, this.qty, {this.rate = 0, this.actual, this.unit = 'kg'});
  final String typeId, name;

  /// What the quantity is counted in (kg, pc, metre...).
  final String unit;

  /// How much the customer asked for, in `unit`.
  final double qty;

  /// Our price per kg for the order's zone, fixed when the order was placed.
  final double rate;

  /// Kilograms the vendor found at the door. Null until weighed.
  final double? actual;
  double get estimate => qty * rate;
  double get total => (actual ?? qty) * rate;
}

class Order {
  const Order({
    required this.id,
    required this.profile,
    required this.lines,
    required this.address,
    required this.createdAt,
    this.slot,
    this.status = OrderStatus.searching,
    this.vendor = '',
    this.rating,
    this.cancelReason,
    this.cancelNote,
    this.canCancel = false,
    this.unassigned = 0,
    this.needsRates = false,
    this.slotAt,
    this.totalPaid,
    this.vendorPhone,
    this.canReschedule = false,
    this.waitLeftS,
    this.waitTotalS,
    this.adminReview = false,
    this.fetchedAt,
    this.photos = const [],
    this.charges = const Charges(),
    this.estNet,
  });
  final String id;
  final Profile profile;
  final List<OrderLine> lines;
  final Address address;
  final DateTime createdAt;

  /// Null means "Now". Otherwise a label like "Tomorrow, 11 AM–1 PM".
  final String? slot;
  final DateTime? slotAt;
  final OrderStatus status;

  /// Shop names that accepted the pickup, joined with " + " when it is split. Empty while searching.
  final String vendor;
  final double? rating;
  final String? cancelReason, cancelNote;

  /// Whether the server still lets the customer cancel.
  final bool canCancel;

  /// Items that have no vendor yet.
  final int unassigned;

  /// Our team has to confirm the rates before a vendor is chosen.
  final bool needsRates;
  final double? totalPaid;

  /// The pickup charge on this order (from the estimate until it is weighed). Zero when there is none.
  final Charges charges;

  /// The estimate after charges, from the server.
  final double? estNet;

  /// Shown only while the vendor is assigned and on the job.
  final String? vendorPhone;

  /// A scheduled pickup that has not gone to vendors yet.
  final bool canReschedule;

  /// Seconds left of the wait for a vendor when the phone last heard from the server (null when there is no wait),
  /// and the length of the whole wait. Use [waitLeftNow] for the live number.
  final int? waitLeftS, waitTotalS;

  /// Our team has taken the pickup over: nobody accepted it in time, or no vendor is near.
  final bool adminReview;
  final DateTime? fetchedAt;

  /// Ids of the scrap photos the vendor took. Each one is loaded on its own with `orders/<id>/photos/<photoId>`.
  final List<String> photos;

  /// Seconds left right now, counted from when the server last said. Null when there is no wait.
  int? waitLeftNow([DateTime? now]) {
    final left = waitLeftS;
    if (left == null) return null;
    final at = fetchedAt;
    final gone = at == null ? 0 : (now ?? DateTime.now()).difference(at).inSeconds;
    return (left - gone).clamp(0, left);
  }

  /// Lines as weighed by the vendor, once they have been.
  List<OrderLine> get weighed => [
    for (final l in lines)
      if (l.actual != null)
        OrderLine(l.typeId, l.name, l.actual!, rate: l.rate, unit: l.unit),
  ];

  double get estimate => lines.fold(0, (a, e) => a + e.estimate);
  double get finalTotal => totalPaid ?? runningTotal;

  /// What the weighed items come to, after charges.
  double get runningTotal {
    final v = weighed.fold<double>(0, (a, e) => a + e.total) - charges.total;
    return v < 0 ? 0 : v;
  }

  double get estTotal => estNet ?? estimate;
  double get paidTotal => finalTotal;
  bool get isActive =>
      status != OrderStatus.completed && status != OrderStatus.cancelled;

  factory Order.fromJson(Map<String, dynamic> j) {
    final a = j['address'] as Map<String, dynamic>;
    final vendors = (j['vendors'] as List).cast<String>();
    final profile = j['segment'] == 'Industry'
        ? Profile.industry
        : Profile.household;
    num rupeesOf(Object? paise) => (paise as num) / 100;
    return Order(
      id: j['id'] as String,
      profile: profile,
      lines: [
        for (final l in (j['lines'] as List).cast<Map<String, dynamic>>())
          OrderLine(
            l['subtypeId'] as String? ?? '',
            l['name'] as String,
            (l['kg'] as num).toDouble(),
            rate: rupeesOf(l['ratePaise']).toDouble(),
            actual: (l['actualKg'] as num?)?.toDouble(),
            unit: l['unit'] as String? ?? 'kg',
          ),
      ],
      address: Address(
        id: a['id'] as String,
        label: a['label'] as String,
        line: a['line'] as String,
        area: a['area'] as String,
        pincode: a['pincode'] as String,
        profile: profile,
      ),
      createdAt: DateTime.parse(j['createdAt'] as String).toLocal(),
      slot: j['slot'] as String?,
      slotAt: j['slotAt'] == null
          ? null
          : DateTime.parse(j['slotAt'] as String).toLocal(),
      status: OrderStatus.values.firstWhere(
        (s) => s.name == j['status'],
        orElse: () => OrderStatus.searching,
      ),
      vendor: vendors.join(' + '),
      rating: (j['rating'] as num?)?.toDouble(),
      cancelReason: j['cancelReason'] as String?,
      cancelNote: j['cancelNote'] as String?,
      canCancel: j['canCancel'] == true,
      unassigned: j['unassigned'] as int? ?? 0,
      needsRates: j['needsRates'] == true,
      vendorPhone: j['vendorPhone'] as String?,
      canReschedule: j['canReschedule'] == true,
      waitLeftS: j['waitLeftS'] as int?,
      waitTotalS: j['waitTotalS'] as int?,
      adminReview: j['adminReview'] == true,
      fetchedAt: DateTime.now(),
      photos: [for (final p in (j['photos'] as List? ?? const [])) p.toString()],
      charges: Charges.fromJson(j['charges'] as Map<String, dynamic>?),
      estNet: j['estimatePaise'] == null ? null : rupeesOf(j['estimatePaise']).toDouble(),
      totalPaid: j['totalPaise'] == null
          ? null
          : rupeesOf(j['totalPaise']).toDouble(),
    );
  }
}

/// The picture inside a `data:image/...;base64,...` URL, or null when it is not one.
Uint8List? decodeDataUrl(String url) {
  final i = url.indexOf('base64,');
  if (!url.startsWith('data:image/') || i < 0) return null;
  try {
    final b = base64Decode(url.substring(i + 7));
    return b.isEmpty ? null : b;
  } catch (_) {
    return null;
  }
}

final _gstRe = RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$');
final _panRe = RegExp(r'^[A-Z]{5}\d{4}[A-Z]$');
bool validGst(String s) => _gstRe.hasMatch(s.toUpperCase());
bool validPan(String s) => _panRe.hasMatch(s.toUpperCase());

class KycDraft {
  const KycDraft({
    this.biz = '',
    this.type = '',
    this.owner = '',
    this.gst = '',
    this.pan = '',
    this.gstDoc = false,
    this.panDoc = false,
    this.gstPath = '',
    this.panPath = '',
    this.addressId = '',
    this.confirmed = false,
  });
  final String biz, type, owner, gst, pan, addressId;

  /// Local file paths of the captured documents (mock: not uploaded yet).
  final String gstPath, panPath;
  final bool gstDoc, panDoc, confirmed;
  KycDraft copyWith({
    String? biz,
    String? type,
    String? owner,
    String? gst,
    String? pan,
    bool? gstDoc,
    bool? panDoc,
    String? gstPath,
    String? panPath,
    String? addressId,
    bool? confirmed,
  }) => KycDraft(
    biz: biz ?? this.biz,
    type: type ?? this.type,
    owner: owner ?? this.owner,
    gst: gst ?? this.gst,
    pan: pan ?? this.pan,
    gstDoc: gstDoc ?? this.gstDoc,
    panDoc: panDoc ?? this.panDoc,
    gstPath: gstPath ?? this.gstPath,
    panPath: panPath ?? this.panPath,
    addressId: addressId ?? this.addressId,
    confirmed: confirmed ?? this.confirmed,
  );
}
