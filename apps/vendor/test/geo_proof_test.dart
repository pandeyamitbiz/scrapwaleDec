import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/geo_service.dart';
import 'package:vendor_ts/data/location_proof.dart';
import 'package:vendor_ts/data/vendor_data.dart';
import 'package:vendor_ts/features/trip/trip_screen.dart';
import 'mocks.dart';

/// The sample pickup, pinned at (28.5, 77.0).
class _Pinned extends MockOrdersRepository {
  @override
  Future<Pickup?> pickup(String id) async {
    final p = await super.pickup(id);
    if (p == null) return null;
    return Pickup(id: p.id, name: p.name, area: p.area, addr: p.addr, items: p.items, price: p.price, when: p.when, status: p.status, lines: p.lines, weighed: p.weighed, dispute: p.dispute, lat: 28.5, lng: 77.0);
  }
}

void main() {
  late FakeLocation phone;
  late ProviderContainer c;
  late TripController ctl;

  setUp(() async {
    phone = FakeLocation();
    c = ProviderContainer(overrides: mockReposAt(phone, orders: _Pinned()));
    c.listen(tripProvider, (_, _) {});
    ctl = c.read(tripProvider.notifier);
    await ctl.open('o1');
    await ctl.start();
  });
  tearDown(() => c.dispose());

  PickupStatus status() => c.read(tripProvider).pickup!.status;
  String? problem() => (c.read(tripProvider).problem as dynamic)?.code as String?;

  test('reached is refused away from the customer, and says how far', () async {
    phone.lat = 28.5 + 2000 / 111320; // 2 km north
    expect(await ctl.arrive(), isFalse);
    expect(status(), PickupStatus.ontheway);
    expect(problem(), 'too_far');
    expect((c.read(tripProvider).problem as dynamic).message, contains(' km'));
  });

  test('reached works at the address, even with a fair signal', () async {
    phone.lat = 28.5 + 100 / 111320;
    phone.accuracyM = 40;
    expect(await ctl.arrive(), isTrue);
    expect(status(), PickupStatus.arrived);
  });

  test('a fake location, a weak signal, GPS off or no permission all stop it', () async {
    phone.mocked = true;
    expect(await ctl.arrive(), isFalse);
    phone.mocked = false;
    phone.accuracyM = 500;
    expect(await ctl.arrive(), isFalse);
    phone.accuracyM = 10;
    phone.result = GpsResult.serviceOff;
    expect(await ctl.arrive(), isFalse);
    phone.result = GpsResult.denied;
    expect(await ctl.arrive(), isFalse);
    expect(status(), PickupStatus.ontheway);
    phone.result = GpsResult.ok;
    expect(await ctl.arrive(), isTrue);
  });

  test('completing needs the vendor at the address too', () async {
    expect(await ctl.arrive(), isTrue);
    ctl.addPhoto('a.jpg', LocationFix(lat: 28.5, lng: 77.0, accuracyM: 10, at: DateTime.now()));
    ctl.addPhoto('b.jpg', LocationFix(lat: 28.5, lng: 77.0, accuracyM: 10, at: DateTime.now()));
    expect(c.read(tripProvider).photoFixes.keys, ['a.jpg', 'b.jpg']);
    ctl.removePhoto();
    expect(c.read(tripProvider).photoFixes.keys, ['a.jpg']);
    ctl.addPhoto('b.jpg');
    expect(await ctl.send(), isTrue);
    phone.lng = 77.1; // about 10 km east
    expect(await ctl.pay("1234"), isFalse);
    expect(status(), PickupStatus.verifying);
    phone.lng = 77.0;
    expect(await ctl.pay("1234"), isTrue);
    expect(status(), PickupStatus.done);
  });

  test('distance and pin geometry', () {
    expect(metresBetween(28.5, 77.0, 28.5 + 300 / 111320, 77.0), closeTo(300, 3));
    expect(fmtDistance(1500), '1.5 km');
    expect(fmtDistance(240), '240 m');
  });
}
