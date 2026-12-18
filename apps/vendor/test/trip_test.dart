import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/vendor_data.dart';
import 'package:vendor_ts/features/trip/trip_screen.dart';
import 'mocks.dart';

void main() {
  late ProviderContainer c;
  late TripController ctl;
  TripState s() => c.read(tripProvider);

  setUp(() {
    c = ProviderContainer(overrides: mockRepos);
    c.listen(tripProvider, (_, _) {});
    ctl = c.read(tripProvider.notifier);
  });
  tearDown(() => c.dispose());

  test('trip: track -> reached -> verify with recalculation -> pay -> completed', () async {
    await ctl.open('o1');
    expect(s().pickup!.status, PickupStatus.accepted);
    expect(s().rows.map((r) => (r.cat, r.qty, r.rate)), [('paper', '12', '14'), ('iron', '8', '32')]); // vendor's own rates

    expect(await ctl.start(), isTrue);
    expect(s().pickup!.status, PickupStatus.ontheway);
    expect(await ctl.arrive(), isTrue);
    expect(s().pickup!.status, PickupStatus.arrived);

    final paper = s().rows[0].id, iron = s().rows[1].id;

    // Only one photo: blocked. Two are needed.
    ctl.addPhoto();
    expect(await ctl.send(), isFalse);
    expect(s().errs.keys, ['photos']);

    // Every weight zero: blocked.
    ctl.editQty(paper, '0');
    ctl.editQty(iron, '0');
    expect(ctl.validate().keys, containsAll(['none', 'photos']));

    // Missing weight and missing price.
    ctl.editQty(paper, '');
    ctl.editQty(iron, '8');
    ctl.editRate(iron, '0');
    expect(ctl.validate().keys, containsAll(['q_$paper', 'r_$iron']));

    // The "paper" turned out to be copper: change the type and the price follows the vendor's copper rate.
    ctl.setCat(paper, 'copper');
    expect(s().rows[0].rate, '640');
    expect(s().rows[0].changed, isTrue);
    ctl.editQty(paper, '1.5');
    ctl.editRate(iron, '32');
    ctl.addPhoto();
    expect(ctl.validate(), isEmpty);
    expect(s().total, 1.5 * 640 + 8 * 32); // 960 + 256

    // The vendor also found something not on the list.
    ctl.addRow();
    final extra = s().rows.last;
    expect(extra.origCat, isNull);
    ctl.editQty(extra.id, '3');
    expect(s().total, 1216 + 3 * (extra.rate.isEmpty ? 0 : int.parse(extra.rate)));
    ctl.removeRow(extra.id);

    expect(await ctl.send(), isTrue);
    expect(s().pickup!.status, PickupStatus.verifying);
    expect(s().pickup!.price, '₹1,216');
    expect(s().pickup!.weighed.map((l) => l.cat), ['copper', 'iron']);

    expect(await ctl.pay("1234"), isTrue);
    expect(s().pickup!.status, PickupStatus.done);
    expect(s().shownTotal, 1216);
  });

  test('trip: dispute blocks payment, vendor replies, admin decision completes the order', () async {
    await ctl.open('o1');
    await ctl.start();
    await ctl.arrive();
    ctl.addPhoto();
    ctl.addPhoto();
    expect(await ctl.send(), isTrue);

    expect(await ctl.debugDispute(), isTrue);
    expect(s().pickup!.status, PickupStatus.disputed);
    expect(s().pickup!.past, isFalse); // still an active order
    expect(s().pickup!.dispute!.reason, 'weight');
    expect(await ctl.pay("1234"), isFalse); // cannot pay while under review
    expect(s().pickup!.status, PickupStatus.disputed);

    expect(await ctl.reply('  I weighed it twice on my scale.  '), isTrue);
    expect(s().pickup!.dispute!.reply, 'I weighed it twice on my scale.');

    final before = s().pickup!.weighed.first.qty;
    expect(await ctl.debugResolve(), isTrue);
    expect(s().pickup!.status, PickupStatus.done);
    expect(s().pickup!.weighed.first.qty, before - 1);
    expect(s().pickup!.dispute!.decision, isNotEmpty);
    expect(s().pickup!.dispute!.reply, isNotNull); // reply is kept
    expect(s().pickup!.price, rupees(s().shownTotal));
  });

  test('trip: pieces vs kg follow the scrap type, photos capped at 4', () async {
    await ctl.open('o2');
    final plastic = s().rows[0].id;
    expect(s().rows[0].perPiece, isFalse);
    expect(s().rows[1].perPiece, isTrue);
    ctl.setCat(plastic, 'battery');
    expect(s().rows[0].perPiece, isTrue);
    for (var i = 0; i < 6; i++) {
      ctl.addPhoto();
    }
    expect(s().photos, maxPhotos);
  });

  test('trip: releasing removes the pickup, the last line cannot be removed', () async {
    await ctl.open('o2');
    ctl.removeRow(s().rows.first.id);
    ctl.removeRow(s().rows.first.id);
    expect(s().rows.length, 1);
    expect(await ctl.release(), isTrue);
    expect(await c.read(ordersRepoProvider).pickup('o2'), isNull);
  });

  test('rupees groups digits the Indian way', () {
    expect(rupees(417), '₹417');
    expect(rupees(1180), '₹1,180');
    expect(rupees(123456), '₹1,23,456');
  });
}
