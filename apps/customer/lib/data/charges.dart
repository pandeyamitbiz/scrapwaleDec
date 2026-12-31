/// The pickup charge on small orders, set by our team in the CRM. Amounts in rupees.
/// The vendor keeps it: the customer gets the value of the scrap minus these charges.
class ChargeRule {
  const ChargeRule({this.min = 0, this.pickup = 0, this.other = 0, this.otherLabel = ''});
  final double min, pickup, other;
  final String otherLabel;

  static ChargeRule fromJson(Map<String, dynamic>? j) => j == null
      ? const ChargeRule()
      : ChargeRule(min: _r(j['minOrderPaise']), pickup: _r(j['pickupPaise']), other: _r(j['otherPaise']), otherLabel: j['otherLabel'] as String? ?? '');

  /// Same sum as the server: nothing at or above the minimum, and never more than the scrap is worth.
  Charges on(double value) {
    if (value <= 0 || value >= min) return Charges(min: min, value: value);
    final p = pickup < value ? pickup : value;
    final o = other < value - p ? other : value - p;
    return Charges(min: min, value: value, pickup: p, other: o, otherLabel: otherLabel);
  }
}

class Charges {
  const Charges({this.min = 0, this.value = 0, this.pickup = 0, this.other = 0, this.otherLabel = ''});
  final double min, value, pickup, other;
  final String otherLabel;
  double get total => pickup + other;

  static Charges fromJson(Map<String, dynamic>? j) => j == null
      ? const Charges()
      : Charges(
          min: _r(j['minOrderPaise']),
          value: _r(j['valuePaise']),
          pickup: _r(j['pickupPaise']),
          other: _r(j['otherPaise']),
          otherLabel: j['otherLabel'] as String? ?? '',
        );
}

double _r(Object? paise) => ((paise as num?) ?? 0) / 100;
