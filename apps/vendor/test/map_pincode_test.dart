import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/models.dart';

void main() {
  test('a served map pincode is kept and serviced', () {
    final d = const ShopDraft(pincode: '110001').withMapPincode({'110001'});
    expect(d.pincode, '110001');
    expect(d.servicePins, {'110001'});
  });

  test('an unserved map pincode is dropped so the vendor picks a chip', () {
    final d = const ShopDraft(addr: 'Somewhere', pincode: '999999').withMapPincode({'110001'});
    expect(d.addr, 'Somewhere');
    expect(d.pincode, '');
    expect(d.servicePins, isEmpty);
  });
}
