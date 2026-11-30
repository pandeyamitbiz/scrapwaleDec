import 'package:fake_async/fake_async.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:the_scrapwale/core/i18n/strings.dart';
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

  test(
    'profiles stay separate, industry orders wait for KYC approval',
    () async {
      SharedPreferences.setMockInitialValues({});
      final c = ProviderContainer();
      addTearDown(c.dispose);
      final cust = c.read(customerProvider.notifier);
      await cust.load();
      expect(c.read(customerProvider).hasProfile, isFalse);

      await cust.createHousehold('Ravi Sharma');
      expect(c.read(customerProvider).firstName, 'Ravi');
      expect(c.read(customerProvider).both, isFalse);

      await cust.createIndustry();
      expect(c.read(customerProvider).both, isTrue);
      expect(c.read(customerProvider).active, Profile.industry);
      expect(c.read(customerProvider).industryReady, isFalse);

      await cust.submitKyc(const KycDraft());
      expect(c.read(customerProvider).kyc, KycStatus.pending);
      expect(await cust.refreshKyc(), KycStatus.pending);
      expect(await cust.refreshKyc(), KycStatus.approved);

      // Survives a restart.
      final c2 = ProviderContainer();
      addTearDown(c2.dispose);
      await c2.read(customerProvider.notifier).load();
      expect(c2.read(customerProvider).profiles, {
        Profile.household,
        Profile.industry,
      });
      expect(c2.read(customerProvider).kyc, KycStatus.approved);
    },
  );

  test('addresses are per profile and the first one is the default', () {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final a = c.read(addressesProvider.notifier);
    final h1 = a.add(
      label: 'Home',
      line: '14/2',
      area: 'Saket',
      profile: Profile.household,
    );
    final h2 = a.add(
      label: 'Work',
      line: '9',
      area: 'Noida',
      profile: Profile.household,
    );
    final i1 = a.add(
      label: 'Warehouse',
      line: '8',
      area: 'Sector 62',
      profile: Profile.industry,
    );
    expect([h1.isDefault, h2.isDefault, i1.isDefault], [true, false, true]);
    expect(a.of(Profile.household).length, 2);
    a.remove(h1.id);
    expect(a.of(Profile.household).single.isDefault, isTrue);
    expect(a.of(Profile.industry).length, 1);
  });

  test('an order walks through every state and ends with weighed lines', () {
    fakeAsync((async) {
      final c = ProviderContainer();
      final addr = c
          .read(addressesProvider.notifier)
          .add(
            label: 'Home',
            line: '14/2',
            area: 'Saket',
            profile: Profile.household,
          );
      final orders = c.read(ordersProvider.notifier);
      late Order o;
      orders
          .place(
            profile: Profile.household,
            lines: const [OrderLine('paper', 10), OrderLine('iron', 4)],
            address: addr,
          )
          .then((v) => o = v);
      async.elapse(const Duration(seconds: 2));
      OrderStatus s() => c.read(ordersProvider).first.status;
      expect(s(), OrderStatus.searching);
      expect(orders.activeFor(Profile.household), isNotNull);
      expect(orders.activeFor(Profile.industry), isNull);
      async.elapse(const Duration(seconds: 5));
      expect(s(), OrderStatus.assigned);
      async.elapse(const Duration(seconds: 5));
      expect(s(), OrderStatus.enroute);
      async.elapse(const Duration(seconds: 8));
      expect(s(), OrderStatus.arrived);
      expect(c.read(ordersProvider).first.canCancel, isFalse);
      async.elapse(const Duration(seconds: 6));
      expect(s(), OrderStatus.verifying);
      async.elapse(const Duration(seconds: 30));
      final done = c.read(ordersProvider).first;
      expect(done.status, OrderStatus.completed);
      expect(done.weighed.length, 2);
      expect(done.finalTotal, greaterThan(0));
      expect(o.id, done.id);
      c.dispose();
    });
  });

  test('cancel works before arrival and is ignored after', () {
    fakeAsync((async) {
      final c = ProviderContainer();
      final addr = c
          .read(addressesProvider.notifier)
          .add(
            label: 'Home',
            line: '1',
            area: 'Saket',
            profile: Profile.household,
          );
      final orders = c.read(ordersProvider.notifier);
      orders.place(
        profile: Profile.household,
        lines: const [OrderLine('paper', 5)],
        address: addr,
      );
      async.elapse(const Duration(seconds: 7));
      final id = c.read(ordersProvider).first.id;
      orders.cancel(id);
      expect(c.read(ordersProvider).first.status, OrderStatus.cancelled);
      async.elapse(const Duration(seconds: 60));
      expect(
        c.read(ordersProvider).first.status,
        OrderStatus.cancelled,
      ); // timers do not revive it
      c.dispose();
    });
  });

  test('scheduled orders do not auto-progress', () {
    fakeAsync((async) {
      final c = ProviderContainer();
      final addr = c
          .read(addressesProvider.notifier)
          .add(
            label: 'Home',
            line: '1',
            area: 'Saket',
            profile: Profile.household,
          );
      final orders = c.read(ordersProvider.notifier);
      orders.place(
        profile: Profile.household,
        lines: const [OrderLine('paper', 5)],
        address: addr,
        slot: 'Tomorrow, 11 am – 1 pm',
      );
      async.elapse(const Duration(seconds: 60));
      expect(c.read(ordersProvider).first.status, OrderStatus.searching);
      expect(
        orders.activeFor(Profile.household),
        isNull,
      ); // not "in progress" until the day
      c.dispose();
    });
  });
}
