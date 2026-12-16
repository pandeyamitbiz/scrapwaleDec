import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/models.dart';

void main() {
  const household = ShopDraft(serve: Serve.household, shop: 'A', owner: 'B', addr: 'C', pincode: '110019', servicePins: {'110019'}, upi: 'ab@upi');

  test('server sign-up does not ask for the hidden contact number', () {
    expect(household.validateServer(), isEmpty);
    expect(household.requiredDocs, ['selfie', 'id_proof', 'shop_photo']);
  });

  test('a business buying from industry needs a name, GSTIN and business documents', () {
    final d = household.copyWith(serve: Serve.industry, vendorType: 'Business');
    expect(d.validateServer().keys, containsAll(['biz', 'gst']));
    expect(d.requiredDocs, containsAll(['pan', 'business_proof', 'gst_cert']));
  });
}
