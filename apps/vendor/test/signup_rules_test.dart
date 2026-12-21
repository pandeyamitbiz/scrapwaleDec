import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/models.dart';

void main() {
  const household = ShopDraft(serve: Serve.household, shop: 'A', owner: 'B', addr: 'C', pincode: '110019', servicePins: {'110019'});

  test('sign-up needs no UPI and no documents', () {
    expect(household.validateServer(), isEmpty);
    expect(household.requiredDocs, ['selfie', 'id_proof', 'id_proof_back', 'shop_photo']);
  });

  test('a business buying from industry needs a name; GST and UPI stay optional; KYC photos come later', () {
    final d = household.copyWith(serve: Serve.industry, vendorType: 'Business');
    expect(d.validateServer().keys, ['biz']);
    expect(d.copyWith(biz: 'X Traders').validateServer(), isEmpty);
    expect(d.requiredDocs, containsAll(['pan', 'business_proof']));
    expect(d.requiredDocs, isNot(contains('gst_cert')));
  });

  test('a GST or UPI that is given must still be valid', () {
    expect(household.copyWith(gst: 'nope').validateServer().keys, ['gst']);
    expect(household.copyWith(upi: 'nope').validateServer().keys, ['upi']);
    expect(household.copyWith(upi: 'ab@upi').validateServer(), isEmpty);
  });

  test('flags: the fee is due only when there is an amount and it is unpaid', () {
    expect(const VendorFlags().feeDue, isFalse);
    expect(const VendorFlags(feeAmount: 500, feePaid: false).feeDue, isTrue);
    expect(const VendorFlags(feeAmount: 500, feePaid: true).feeDue, isFalse);
    expect(const VendorFlags(feeAmount: 0, feePaid: false).feeDue, isFalse);
  });
}
