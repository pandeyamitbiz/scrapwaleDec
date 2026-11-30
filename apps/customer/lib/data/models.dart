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

/// One scrap type in the rate list. Prices are a guide; the vendor sets the final price after weighing.
class ScrapType {
  const ScrapType(
    this.id,
    this.group,
    this.profile,
    this.low,
    this.high,
    this.change, {
    this.piece = false,
  });
  final String id, group;
  final Profile profile;
  final int low, high, change;
  final bool piece;
  double get mid => (low + high) / 2;
}

const scrapTypes = <ScrapType>[
  ScrapType('paper', 'g_paper', Profile.household, 12, 16, 1),
  ScrapType('card', 'g_paper', Profile.household, 7, 9, 0),
  ScrapType('iron', 'g_metal', Profile.household, 28, 34, 2),
  ScrapType('alu', 'g_metal', Profile.household, 95, 115, 0),
  ScrapType('copper', 'g_metal', Profile.household, 600, 680, 15),
  ScrapType('plastic', 'g_plastic', Profile.household, 15, 20, -1),
  ScrapType('glass', 'g_plastic', Profile.household, 1, 3, 0),
  ScrapType('ewaste', 'g_elec', Profile.household, 20, 30, 0, piece: true),
  ScrapType('battery', 'g_elec', Profile.household, 75, 95, 5, piece: true),
  ScrapType('imetal', 'g_imetal', Profile.industry, 30, 40, 2),
  ScrapType('parts', 'g_imetal', Profile.industry, 45, 65, -3, piece: true),
  ScrapType('pack', 'g_iwaste', Profile.industry, 6, 9, 0),
  ScrapType('iplastic', 'g_iwaste', Profile.industry, 16, 22, 0),
];

ScrapType scrapById(String id) => scrapTypes.firstWhere((e) => e.id == id);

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
  });
  final String id, label, line, area;
  final Profile profile;
  final bool isDefault;
}

class OrderLine {
  const OrderLine(this.typeId, this.qty, {this.rate});
  final String typeId;
  final double qty;

  /// Per-unit price the vendor used after weighing. Null until weighed.
  final double? rate;
  ScrapType get type => scrapById(typeId);
  double get estimate => qty * type.mid;
  double get total => qty * (rate ?? type.mid);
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
    this.vendor = 'Sharma Scrap Traders',
    this.weighed = const [],
    this.rating,
    this.cancelReason,
    this.bonus = 0,
    this.coupon = 0,
  });
  final String id;
  final Profile profile;
  final List<OrderLine> lines;
  final Address address;
  final DateTime createdAt;

  /// Null means "Now". Otherwise a label like "Tomorrow, 11 AM–1 PM".
  final String? slot;
  final OrderStatus status;
  final String vendor;

  /// Lines as weighed by the vendor (revealed one by one while verifying).
  final List<OrderLine> weighed;
  final double? rating;
  final String? cancelReason;

  /// Rupees added on top of the scrap value: first-pickup bonus and an applied coupon (mock).
  final int bonus, coupon;

  double get estimate => lines.fold(0, (a, e) => a + e.estimate);
  double get finalTotal => weighed.fold(0, (a, e) => a + e.total);
  double get estTotal => estimate + bonus + coupon;
  double get paidTotal => finalTotal + bonus + coupon;
  bool get isActive =>
      status != OrderStatus.completed && status != OrderStatus.cancelled;
  bool get canCancel =>
      status == OrderStatus.searching ||
      status == OrderStatus.assigned ||
      status == OrderStatus.enroute;

  Order copyWith({
    String? slot,
    OrderStatus? status,
    List<OrderLine>? weighed,
    double? rating,
    String? cancelReason,
  }) => Order(
    id: id,
    profile: profile,
    lines: lines,
    address: address,
    createdAt: createdAt,
    slot: slot ?? this.slot,
    status: status ?? this.status,
    vendor: vendor,
    weighed: weighed ?? this.weighed,
    rating: rating ?? this.rating,
    cancelReason: cancelReason ?? this.cancelReason,
    bonus: bonus,
    coupon: coupon,
  );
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
