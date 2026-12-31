import 'package:flutter_test/flutter_test.dart';
import 'package:the_scrapwale/data/charges.dart';
import 'package:the_scrapwale/data/models.dart';

void main() {
  test('charge applies only below the minimum and never passes the value', () {
    const r = ChargeRule(min: 200, pickup: 30, other: 10);
    expect(r.on(199).total, 40);
    expect(r.on(200).total, 0);
    expect((r.on(35).pickup, r.on(35).other), (30, 5));
    expect(const ChargeRule().on(50).total, 0);
  });

  test('an order shows what the customer receives after charges', () {
    Map<String, dynamic> j(String status, double? kg, int? total) => {
      'id': 'SW-1', 'segment': 'Household', 'status': status, 'createdAt': '2026-12-31T10:00:00Z', 'vendors': ['A'],
      'address': {'id': 'A1', 'label': 'Home', 'line': 'B-12', 'area': 'Rohini', 'pincode': '110085'},
      'lines': [{'subtypeId': 'iron', 'name': 'Iron', 'kg': 5, 'ratePaise': 1000, 'actualKg': kg}],
      'charges': {'minOrderPaise': 20000, 'valuePaise': 6000, 'pickupPaise': 3000, 'otherPaise': 0, 'otherLabel': ''},
      'estimatePaise': 2000, 'totalPaise': total,
    };
    expect(Order.fromJson(j('searching', null, null)).estTotal, 20);
    expect(Order.fromJson(j('verifying', 6, null)).runningTotal, 30);
    expect(Order.fromJson(j('completed', 6, 3000)).paidTotal, 30);
  });
}
