import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/auth_api.dart';
import 'package:vendor_ts/data/vendor_data.dart';

void main() {
  test('an order cannot be completed without the customer PIN', () async {
    final repo = MockOrdersRepository();
    final first = (await repo.pickups()).first.id;
    await expectLater(repo.completePaid(first, pin: '0000'), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'wrong_pin')));
    await repo.completePaid(first, pin: '1234');
  });
}
