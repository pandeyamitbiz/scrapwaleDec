import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/api_repositories.dart';
import 'package:vendor_ts/data/charges.dart';

void main() {
  test('charge applies only below the minimum, is shared on a split order and never passes the value', () {
    const r = ChargeRule(min: 200, pickup: 30, other: 10);
    expect(r.on(199).total, 40);
    expect(r.on(200).total, 0);
    expect((r.on(35).pickup, r.on(35).other), (30, 5));
    expect(r.on(0).total, 0);
    const split = ChargeRule(min: 200, pickup: 30, other: 10, rest: 50);
    expect((split.on(50).pickup, split.on(50).other), (15, 5));
    expect(split.on(150).total, 0);
  });

  test('a pickup reads the charge and the amount to pay from the server', () {
    final p = pickupFromJson({
      'id': '1', 'stage': 'verifying', 'customer': 'Asha', 'area': 'Rohini', 'pincode': '110085', 'createdAt': '2026-12-31T10:00:00Z',
      'estimatePaise': 6000, 'totalPaise': 2000,
      'charges': {'minOrderPaise': 20000, 'valuePaise': 6000, 'pickupPaise': 3000, 'otherPaise': 1000, 'otherLabel': 'Loading'},
      'chargeRule': {'minOrderPaise': 20000, 'pickupPaise': 3000, 'otherPaise': 1000, 'restPaise': 0},
      'items': [{'idx': 0, 'subtypeId': 'iron', 'subtype': 'Iron', 'estKg': 5, 'actualKg': 6, 'ratePaise': 1000, 'unit': 'kg'}],
    });
    expect(p.price, '₹20');
    expect((p.charges.total, p.charges.otherLabel), (40, 'Loading'));
    expect(p.chargeRule.on(60).total, 40);
  });
}
