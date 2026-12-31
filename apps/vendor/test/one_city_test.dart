import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/catalog.dart';

void main() {
  const pins = [PinOption('110085', 'Rohini', 'Delhi'), PinOption('110086', 'Kirari', 'Delhi'), PinOption('122001', 'Gurgaon', 'Gurugram')];

  test('the service list follows the city of the shop', () {
    expect(sameCity(pins, '110085').map((p) => p.pincode), ['110085', '110086']);
    expect(sameCity(pins, ''), pins);
    expect(inCityOf(pins, '122001', {'110085', '122001'}), {'122001'});
  });
}
