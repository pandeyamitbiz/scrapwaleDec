import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:the_scrapwale/core/i18n/strings.dart';
import 'package:the_scrapwale/data/auth_api.dart';
import 'package:the_scrapwale/data/models.dart';
import 'package:the_scrapwale/data/repositories.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('rupees uses Indian digit grouping', () {
    expect(rupees(438), '₹438');
    expect(rupees(1234), '₹1,234');
    expect(rupees(123456), '₹1,23,456');
    expect(rupees(8400.4), '₹8,400');
  });

  test('GST and PAN validation', () {
    expect(validGst('07AAACS1234A1Z5'), isTrue);
    expect(validGst('07AAACS1234A1Z'), isFalse);
    expect(validPan('AAACS1234A'), isTrue);
    expect(validPan('AAACS12345'), isFalse);
  });

  test('English and Hindi have the same keys', () {
    expect(kStrings['en']!.keys.toSet(), kStrings['hi']!.keys.toSet());
  });

  group('against the API', () {
    final calls = <String>[];
    Map<String, dynamic>? lastOrderBody;
    var kyc = 'none';
    var orderStatus = 'searching';
    var addresses = <Map<String, dynamic>>[];

    Map<String, dynamic> orderJson() => {
      'id': 'SW-1',
      'segment': 'Household',
      'status': orderStatus,
      'slot': null,
      'slotAt': null,
      'createdAt': '2026-12-16T10:00:00.000Z',
      'address': {'id': 'A1', 'label': 'Home', 'line': 'B-12', 'area': 'Rohini 8', 'pincode': '110085'},
      'vendors': orderStatus == 'searching' ? <String>[] : ['Sharma Scrap'],
      'vendorPhone': orderStatus == 'assigned' ? '+91 98000 00000' : null,
      'canCancel': orderStatus == 'searching' || orderStatus == 'assigned',
      'canReschedule': false,
      'unassigned': 0,
      'needsRates': false,
      'lines': [
        {'subtypeId': 'iron', 'name': 'Iron', 'category': 'Metal', 'kg': 5, 'ratePaise': 2800, 'actualKg': orderStatus == 'completed' ? 4.5 : null},
      ],
      'totalPaise': orderStatus == 'completed' ? 12600 : null,
      'rating': null,
      'cancelReason': null,
    };

    ProviderContainer container() {
      final client = MockClient((req) async {
        calls.add('${req.method} ${req.url.path}');
        final body = req.body.isEmpty ? <String, dynamic>{} : jsonDecode(req.body) as Map<String, dynamic>;
        http.Response ok(Object o) => http.Response(jsonEncode(o), 200);
        switch ('${req.method} ${req.url.path}') {
          case 'GET /v1/customer/me':
            return ok({
              'name': 'Ravi Sharma',
              'profiles': [
                {'id': 'C1', 'segment': 'Household', 'kyc': 'none'},
                {'id': 'C2', 'segment': 'Industry', 'kyc': kyc},
              ],
            });
          case 'GET /v1/customer/addresses':
            return ok({'addresses': addresses});
          case 'POST /v1/customer/addresses':
            if (body['pincode'] == '999999') return http.Response(jsonEncode({'code': 'not_served', 'message': 'no'}), 422);
            final a = {'id': 'A${addresses.length + 1}', 'segment': body['segment'], 'label': body['label'], 'line': body['line'], 'pincode': body['pincode'], 'area': 'Rohini 8', 'city': 'Delhi', 'isDefault': addresses.isEmpty};
            addresses = [...addresses, a];
            return ok(a);
          case 'GET /v1/customer/orders':
            return ok({'orders': [orderJson()]});
          case 'POST /v1/customer/orders':
            lastOrderBody = body;
            return ok(orderJson());
          case 'POST /v1/customer/orders/SW-1/cancel':
            orderStatus = 'cancelled';
            return ok(orderJson());
          case 'GET /v1/customer/catalog':
            return ok({
              'categories': [
                {'id': 'metal', 'name': 'Metal', 'items': [{'id': 'iron', 'name': 'Iron', 'lowPaise': 2800, 'highPaise': 3400, 'changePaise': 100}]},
              ],
            });
          case 'POST /v1/customer/kyc':
            kyc = 'pending';
            return ok({'name': 'Ravi Sharma', 'profiles': [{'id': 'C1', 'segment': 'Household', 'kyc': 'none'}, {'id': 'C2', 'segment': 'Industry', 'kyc': 'pending'}]});
          default:
            return http.Response(jsonEncode({'code': 'not_found'}), 404);
        }
      });
      final c = ProviderContainer(overrides: [apiSessionProvider.overrideWithValue(ApiSession(client: client))]);
      addTearDown(c.dispose);
      return c;
    }

    setUp(() {
      FlutterSecureStorage.setMockInitialValues({'customer_access': 'a1', 'customer_refresh': 'r1'});
      SharedPreferences.setMockInitialValues({});
      calls.clear();
      lastOrderBody = null;
      kyc = 'none';
      orderStatus = 'searching';
      addresses = [];
    });

    test('loads both profiles, the addresses and the pickups from the server', () async {
      final c = container();
      await c.read(customerProvider.notifier).load();
      final cs = c.read(customerProvider);
      expect(cs.firstName, 'Ravi');
      expect(cs.profiles, {Profile.household, Profile.industry});
      expect(cs.industryReady, isFalse);
      expect(c.read(ordersProvider).single.id, 'SW-1');
      expect(calls, containsAll(['GET /v1/customer/me', 'GET /v1/customer/addresses', 'GET /v1/customer/orders']));
    });

    test('the catalog gives per-kg prices in rupees and remembers names', () async {
      final c = container();
      await c.read(catalogProvider.notifier).load(Profile.household);
      final t = c.read(catalogProvider).household.single;
      expect((t.name, t.low, t.high, t.change), ('Iron', 28.0, 34.0, 1.0));
      expect(t.priceText, '₹28–34');
      expect(scrapById('iron').groupName, 'Metal');
    });

    test('addresses are per profile; an unserved pincode throws not_served', () async {
      final c = container();
      final a = c.read(addressesProvider.notifier);
      final h = await a.add(label: 'Home', line: 'B-12', pincode: '110085', profile: Profile.household);
      final w = await a.add(label: 'Warehouse', line: '9', pincode: '110085', profile: Profile.industry);
      expect([h.isDefault, w.isDefault], [true, false]);
      expect(a.of(Profile.household).length, 1);
      await expectLater(
        a.add(label: 'Home', line: 'x', pincode: '999999', profile: Profile.household),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', 'not_served')),
      );
    });

    test('placing a pickup sends our items and a request id, and shows the server order', () async {
      final c = container();
      final o = await c.read(ordersProvider.notifier).place(
        profile: Profile.household,
        lines: const [OrderLine('iron', 'Iron', 5)],
        address: const Address(id: 'A1', label: 'Home', line: 'B-12', area: 'Rohini 8', profile: Profile.household),
        requestId: 'req1',
      );
      expect(lastOrderBody!['requestId'], 'req1');
      expect(lastOrderBody!['items'], [{'subtypeId': 'iron', 'kg': 5.0}]);
      expect(lastOrderBody!.containsKey('slotAt'), isFalse);
      expect((o.status, o.estTotal, o.canCancel), (OrderStatus.searching, 140.0, true));
      expect(c.read(ordersProvider.notifier).activeFor(Profile.household), isNotNull);
    });

    test('cancel uses the server answer; weighed lines and totals come from the server', () async {
      final c = container();
      final orders = c.read(ordersProvider.notifier);
      await orders.refresh();
      await orders.cancel('SW-1');
      expect(c.read(ordersProvider).single.status, OrderStatus.cancelled);
      orderStatus = 'completed';
      await orders.refresh();
      final done = c.read(ordersProvider).single;
      expect(done.weighed.single.qty, 4.5);
      expect(done.finalTotal, 126.0);
      orders.clear();
    });

    test('the vendor phone is only there while the vendor is on the job', () async {
      final c = container();
      orderStatus = 'assigned';
      await c.read(ordersProvider.notifier).refresh();
      expect(c.read(ordersProvider).single.vendorPhone, '+91 98000 00000');
      expect(c.read(ordersProvider).single.vendor, 'Sharma Scrap');
      c.read(ordersProvider.notifier).clear();
    });

    test('an Industry business waits for approval after sending its details', () async {
      final c = container();
      final cust = c.read(customerProvider.notifier);
      await cust.load();
      expect(c.read(customerProvider).kyc, KycStatus.none);
      await expectLater(cust.submitKyc(const KycDraft()), throwsA(isA<ApiException>()));
      expect(calls.contains('POST /v1/customer/kyc'), isFalse);
    });
  });

  group('units and the wait for a vendor', () {
    test('a catalog item counted in pieces is a count unit; kg and metre are not', () {
      expect(isCountUnit('pc'), isTrue);
      expect(isCountUnit('nos'), isTrue);
      expect(isCountUnit('kg'), isFalse);
      expect(isCountUnit('m'), isFalse);
      expect(const ScrapType('w', 'Wire', 'e', 'E-waste', 10, 10, 0, unit: 'm').piece, isFalse);
      expect(const ScrapType('b', 'Battery', 'e', 'E-waste', 75, 75, 0, unit: 'pc').piece, isTrue);
      expect(unitKey('nos'), 'un_nos');
      expect(unitKey('nonsense'), 'un_kg');
    });

    Map<String, dynamic> json({int? left, bool review = false}) => {
      'id': 'SW-9', 'segment': 'Household', 'status': 'searching', 'slot': null, 'slotAt': null,
      'createdAt': '2026-12-16T10:00:00.000Z',
      'address': {'id': 'A1', 'label': 'Home', 'line': 'B-12', 'area': 'Rohini', 'pincode': '110085'},
      'vendors': <String>[], 'vendorPhone': null, 'canCancel': true, 'canReschedule': false, 'unassigned': 1, 'needsRates': false,
      'lines': [
        {'subtypeId': 'cable', 'name': 'Cable', 'category': 'E-waste', 'kg': 12.5, 'unit': 'm', 'ratePaise': 1000, 'actualKg': null},
      ],
      'totalPaise': null, 'rating': null, 'cancelReason': null,
      'waitLeftS': left, 'waitTotalS': 600, 'adminReview': review,
    };

    test('an order line keeps its unit and a decimal quantity', () {
      final o = Order.fromJson(json(left: 600));
      expect(o.lines.single.unit, 'm');
      expect(o.lines.single.qty, 12.5);
    });

    test('the countdown starts at what the server said and never goes below zero', () {
      final o = Order.fromJson(json(left: 600));
      final at = o.fetchedAt!;
      expect(o.waitLeftNow(at), 600);
      expect(o.waitLeftNow(at.add(const Duration(seconds: 61))), 539);
      expect(o.waitLeftNow(at.add(const Duration(minutes: 30))), 0);
      expect(Order.fromJson(json()).waitLeftNow(), isNull);
      expect(Order.fromJson(json(left: 0, review: true)).adminReview, isTrue);
    });
  });
}
