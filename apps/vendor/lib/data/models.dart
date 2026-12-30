enum Serve { household, industry, both }

/// `incomplete`: signed up, KYC not sent yet (the vendor can do it later).
enum KycStatus { none, incomplete, pending, rejected, approved }

/// What still stands between the shop and approval, worked out by the server.
class KycGaps {
  const KycGaps({this.missing = const [], this.redo = const [], this.needsUpi = false, this.ready = false});
  factory KycGaps.fromJson(Map<String, dynamic>? j) => j == null
      ? const KycGaps()
      : KycGaps(
          missing: (j['missing'] as List? ?? const []).cast<String>(),
          redo: (j['redo'] as List? ?? const []).cast<String>(),
          needsUpi: j['needsUpi'] as bool? ?? false,
          ready: j['ready'] as bool? ?? false,
        );

  /// Files never uploaded, and files our team asked to take again.
  final List<String> missing, redo;
  final bool needsUpi;

  /// Every file is uploaded: only "Send KYC for review" is left.
  final bool ready;
  bool get needsDocs => missing.isNotEmpty || redo.isNotEmpty;
}

/// What decides the Pending screen: the one-time setup fee and whether KYC is in. Server-driven.
class VendorFlags {
  const VendorFlags({this.feeAmount = 0, this.feePaid = true, this.kycComplete = true, this.skipped = false, this.pending = false, this.gaps = const KycGaps()});
  final int feeAmount;
  final KycGaps gaps;
  final bool feePaid, kycComplete, skipped, pending;
  bool get feeDue => feeAmount > 0 && !feePaid;
}

/// Subscription state, derived server-side from vendor_subscriptions dates
/// (trial / active / grace / expired). The app only displays it.
enum SubStatus { trial, active, grace, expired }

enum OtpResult { ok, wrong, expired, locked }

class OtpCheck {
  const OtpCheck(this.result, {this.triesLeft = 0});
  final OtpResult result;
  final int triesLeft;
}

const householdCats = ['paper', 'card', 'plastic', 'iron', 'alu', 'copper', 'ewaste', 'glass', 'battery'];
const industryCats = ['imetal', 'pack', 'parts', 'iplastic'];

final _upiRe = RegExp(r'^[\w.\-]{2,}@[A-Za-z][A-Za-z0-9.\-]{1,}$');
final _gstRe = RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$');

/// Everything the vendor enters during onboarding.
class ShopDraft {
  const ShopDraft({
    this.serve,
    this.shop = '',
    this.owner = '',
    this.contact = '',
    this.biz = '',
    this.gst = '',
    this.addr = '',
    this.pincode = '',
    this.shopPhoto = '',
    this.lat = 0,
    this.lng = 0,
    this.cats = const {},
    this.fixes = const {},
    this.servicePins = const {},
    this.vendorType = 'Individual',
    this.upi = '',
    this.docs = const {},
    this.sentDocs = const {},
  });

  final Serve? serve;
  final String shop, owner, contact, biz, gst, addr;

  /// Optional local path of the shop-front photo (mock: not uploaded yet).
  final String shopPhoto;
  final double lat, lng;
  final Set<String> cats;

  /// Fields the reviewer flagged (loc, shop, gst, cats). Cleared once edited.
  final Set<String> fixes;

  /// Shop pincode (from the map or a chip; drives matching), Individual or Business, and UPI ID for support.
  final String pincode, vendorType, upi;
  final Set<String> servicePins;

  /// Document kind -> photo on this phone, not uploaded yet.
  final Map<String, String> docs;

  /// Kinds the server already has.
  final Set<String> sentDocs;

  /// The server refuses pincodes it does not serve, so one from the map that is not in
  /// [served] is dropped and the vendor picks a chip. A served one is also serviced.
  ShopDraft withMapPincode(Set<String> served) =>
      served.contains(pincode) ? copyWith(servicePins: {...servicePins, pincode}) : copyWith(pincode: '');

  bool get needsBiz => serve != null && serve != Serve.household;
  bool get hasLocation => addr.isNotEmpty && RegExp(r'^\d{6}$').hasMatch(pincode);

  ShopDraft copyWith({
    Serve? serve,
    String? shop,
    String? owner,
    String? contact,
    String? biz,
    String? gst,
    String? addr,
    String? pincode,
    String? shopPhoto,
    double? lat,
    double? lng,
    Set<String>? cats,
    Set<String>? fixes,
    Set<String>? servicePins,
    String? vendorType,
    String? upi,
    Map<String, String>? docs,
    Set<String>? sentDocs,
  }) =>
      ShopDraft(
        serve: serve ?? this.serve,
        shop: shop ?? this.shop,
        owner: owner ?? this.owner,
        contact: contact ?? this.contact,
        biz: biz ?? this.biz,
        gst: gst ?? this.gst,
        addr: addr ?? this.addr,
        pincode: pincode ?? this.pincode,
        shopPhoto: shopPhoto ?? this.shopPhoto,
        lat: lat ?? this.lat,
        lng: lng ?? this.lng,
        cats: cats ?? this.cats,
        fixes: fixes ?? this.fixes,
        servicePins: servicePins ?? this.servicePins,
        vendorType: vendorType ?? this.vendorType,
        upi: upi ?? this.upi,
        docs: docs ?? this.docs,
        sentDocs: sentDocs ?? this.sentDocs,
      );

  /// Returns a map of field -> i18n error key. Empty means valid.
  Map<String, String> validateShop() {
    final e = <String, String>{};
    if (shop.trim().isEmpty) e['shop'] = 'shopE';
    if (owner.trim().isEmpty) e['owner'] = 'ownerE';
    if (contact.length != 10) e['contact'] = 'pErr';
    if (needsBiz) {
      if (biz.trim().isEmpty) e['biz'] = 'bizE';
      if (!_gstRe.hasMatch(gst)) e['gst'] = 'gstE';
    }
    if (!hasLocation) e['loc'] = 'locE';
    return e;
  }

  /// The same rules the server applies to a sign-up.
  Map<String, String> validateServer() {
    final e = validateShop()..remove('contact'); // the server uses the sign-in number
    final household = serve == Serve.household;
    final business = !household || vendorType == 'Business';
    if (business && biz.trim().isEmpty) e['biz'] = 'bizE';
    // GST is optional for everyone; when given it must be valid.
    e.remove('gst');
    if (gst.isNotEmpty && !_gstRe.hasMatch(gst)) e['gst'] = 'gstE';
    if (!hasLocation) e['loc'] = 'addrE';
    if (pincode.isEmpty) e['pin'] = 'pinE';
    if (servicePins.isEmpty) e['pins'] = 'pinsE';
    // UPI is asked with KYC later, not at sign-up.
    if (upi.trim().isNotEmpty && !_upiRe.hasMatch(upi.trim())) e['upi'] = 'upiE';
    return e;
  }

  /// Photos asked for, by kind.
  List<String> get requiredDocs => [
        'selfie',
        'id_proof',
        'id_proof_back',
        'shop_photo',
        if (serve != Serve.household || vendorType == 'Business') ...['pan', 'business_proof'],
      ];

  List<String> get missingDocs => [
        for (final k in requiredDocs)
          if (!docs.containsKey(k) && !sentDocs.contains(k)) k,
      ];

  Map<String, String> validateCats() => cats.isEmpty ? {'cats': 'catE'} : {};
}

class Plan {
  const Plan(this.id, this.amount);
  final String id; // m | y
  final int amount;
}

const plans = [Plan('m', 499), Plan('y', 4999)];

class PickupOffer {
  const PickupOffer({required this.area, required this.distanceKm, required this.estimate, required this.items});
  final String area, items;
  final double distanceKm;
  final int estimate;
}

/// One KYC file as the vendor sees it.
class KycDocItem {
  const KycDocItem({required this.kind, required this.sent, this.ok, this.note});
  final String kind;

  /// Whether a file for this kind is with our team.
  final bool sent;

  /// The reviewer's verdict: true = verified, false = needs a new photo, null = not reviewed yet.
  final bool? ok;
  final String? note;
}

/// The KYC state plus every file asked for. Once [locked] (the shop is approved) the files are view-only.
class KycDocs {
  const KycDocs({required this.status, required this.items});
  final KycStatus status;
  final List<KycDocItem> items;
  bool get locked => status == KycStatus.approved;

  /// A shop whose KYC is with the team can still replace a file, in place.
  bool get canReplace => status == KycStatus.pending;
}
