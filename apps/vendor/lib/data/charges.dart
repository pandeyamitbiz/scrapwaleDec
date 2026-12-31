/// The pickup charge on small orders, set by our team in the CRM. Amounts in rupees.
/// The vendor keeps it: they pay the customer the value of the scrap minus these charges.
class ChargeRule {
  const ChargeRule({this.min = 0, this.pickup = 0, this.other = 0, this.rest = 0});
  final num min, pickup, other;

  /// Worth of the items on the same order that other vendors have. The minimum is for the whole order.
  final num rest;

  static ChargeRule fromJson(Map<String, dynamic>? j) => j == null
      ? const ChargeRule()
      : ChargeRule(min: _r(j['minOrderPaise']), pickup: _r(j['pickupPaise']), other: _r(j['otherPaise']), rest: _r(j['restPaise']));

  /// Same sum as the server (backend/src/charges.ts), in paise so the rounding matches.
  Charges on(num mine, {String otherLabel = ''}) {
    int p(num r) => (r * 100).round();
    final my = p(mine), all = my + p(rest);
    if (my <= 0 || all >= p(min)) return const Charges();
    final pick = p(pickup) < all ? p(pickup) : all;
    final oth = p(other) < all - pick ? p(other) : all - pick;
    int share(int x) => (x * my / all).round();
    final a = share(pick) < my ? share(pick) : my;
    final b = share(oth) < my - a ? share(oth) : my - a;
    return Charges(pickup: a / 100, other: b / 100, otherLabel: otherLabel);
  }
}

class Charges {
  const Charges({this.pickup = 0, this.other = 0, this.otherLabel = ''});
  final num pickup, other;
  final String otherLabel;
  num get total => pickup + other;

  static Charges fromJson(Map<String, dynamic>? j) =>
      j == null ? const Charges() : Charges(pickup: _r(j['pickupPaise']), other: _r(j['otherPaise']), otherLabel: j['otherLabel'] as String? ?? '');
}

num _r(Object? paise) => ((paise as num?) ?? 0) / 100;
