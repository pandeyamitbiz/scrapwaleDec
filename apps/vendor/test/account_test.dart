import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vendor_ts/core/i18n/strings.dart';
import 'package:vendor_ts/data/account_data.dart';
import 'package:vendor_ts/data/models.dart';
import 'package:vendor_ts/data/repositories.dart';
import 'mocks.dart';

void main() {
  late ProviderContainer c;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    c = ProviderContainer(overrides: mockRepos);
  });
  tearDown(() => c.dispose());

  group('shop details', () {
    test('name and owner save without a re-check; business fields trigger one', () async {
      final repo = c.read(shopRepoProvider);
      final d = await repo.details();
      expect(d.phone, '9876543210');

      expect(await repo.save(d.copyWith(shop: 'Sharma Metals', owner: 'Rajesh K')), isFalse);
      final after = await repo.details();
      expect((after.shop, after.owner), ('Sharma Metals', 'Rajesh K'));
      expect(await c.read(vendorRepoProvider).shopName(), 'Sharma Metals'); // Account and Home read this

      expect(await repo.save(after.copyWith(biz: 'Sharma Metals Pvt Ltd')), isTrue);
      expect(await repo.save(after.copyWith(biz: 'Sharma Metals Pvt Ltd')), isFalse); // same again: no change
      // The address is locked: changing it never asks for a re-check, and the real server refuses it.
      expect(after.copyWith(addr: 'Elsewhere').needsRecheck(after), isFalse);
    });

    test('validation reuses the onboarding rules', () async {
      final d = await c.read(shopRepoProvider).details();
      expect(d.validate(Serve.both), isEmpty);
      expect(d.copyWith(shop: ' ').validate(Serve.both).keys, ['shop']);
      expect(d.copyWith(gst: '123').validate(Serve.both).keys, ['gst']);
      expect(d.copyWith(gst: '', biz: '').validate(Serve.household), isEmpty); // household does not need business details
      expect(d.copyWith(addr: '').validate(Serve.household).keys, ['loc']);
    });
  });

  group('billing', () {
    test('paying adds an invoice at the top and activates the plan', () async {
      final repo = c.read(billingRepoProvider);
      final before = await repo.history();
      expect(before.length, 3);
      expect(await repo.pay('y'), isTrue);
      final after = await repo.history();
      expect(after.length, 4);
      expect((after.first.planId, after.first.amount), ('y', 4999));
      expect(after.map((p) => p.invoiceNo).toSet().length, 4); // numbers are unique
      expect(await c.read(vendorRepoProvider).isActive(), isTrue);
    });

    test('dates use the app month strings', () {
      expect(fmtDate('en', DateTime(2026, 11, 12)), '12 Nov 2026');
      expect(fmtDate('hi', DateTime(2026, 3, 5)), '5 मार्च 2026');
    });
  });

  group('support', () {
    test('create, read and withdraw a request', () async {
      final repo = c.read(supportRepoProvider);
      expect((await repo.tickets()).length, 1);

      final t = await repo.create('rates', '  My copper price will not save.  ');
      expect(t.status, TicketStatus.open);
      expect(t.message, 'My copper price will not save.'); // trimmed
      final list = await repo.tickets();
      expect(list.first.id, t.id); // newest first

      await repo.close(t.id);
      expect((await repo.ticket(t.id))!.status, TicketStatus.closed);
      expect(await repo.ticket('nope'), isNull);
    });

    test('every topic and FAQ has copy in both languages', () {
      for (final lang in ['en', 'hi']) {
        for (final k in ticketTopics) {
          expect(kStrings[lang]!.containsKey('tp_$k'), isTrue, reason: '$lang tp_$k');
        }
        for (var n = 1; n <= 6; n++) {
          expect(kStrings[lang]!.containsKey('faq${n}q') && kStrings[lang]!.containsKey('faq${n}a'), isTrue, reason: '$lang faq$n');
        }
      }
    });
  });

  test('notification prefs: toggles change one switch at a time', () {
    final n = c.read(notifProvider.notifier);
    expect(c.read(notifProvider).tips, isFalse);
    n.set('tips', true);
    n.set('whatsapp', false);
    final p = c.read(notifProvider);
    expect((p.tips, p.whatsapp, p.rates, p.plan), (true, false, true, true));
  });

  test('deleting an account resolves and the sign-out clears the session', () async {
    final AuthRepository auth = MockAuthRepository(); // the offline mock, no server
    await auth.sendOtp('9876543210');
    await auth.verifyOtp('9876543210', '123456');
    expect(await auth.hasSession(), isTrue);
    await c.read(vendorRepoProvider).requestDeletion(reason: 'other');
    await auth.signOut();
    expect(await auth.hasSession(), isFalse);
  });
}
