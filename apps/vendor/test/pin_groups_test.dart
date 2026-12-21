import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/catalog.dart';

void main() {
  test('pincodes are grouped by district and state from the library, or by city when not linked', () {
    final g = pinGroups(const [
      PinOption('122001', 'Gurgaon', 'Gurugram', district: 'Gurugram', state: 'Haryana'),
      PinOption('110085', 'Rohini', 'Delhi'),
      PinOption('122018', 'South City', 'Gurugram', district: 'Gurugram', state: 'Haryana'),
    ]);
    expect(g.keys, ['Gurugram, Haryana', 'Delhi']);
    expect(g['Gurugram, Haryana']!.map((p) => p.pincode), ['122001', '122018']);
  });
}
