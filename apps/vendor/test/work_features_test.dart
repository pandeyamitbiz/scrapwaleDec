import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vendor_ts/core/theme/app_theme.dart';
import 'package:vendor_ts/data/alert_sounds.dart';
import 'package:vendor_ts/data/customer_rating.dart';
import 'package:vendor_ts/data/item_requests.dart';
import 'package:vendor_ts/features/rates/item_request_screen.dart';
import 'package:vendor_ts/features/rates/rates_screen.dart';
import 'package:vendor_ts/features/trip/rate_customer.dart';
import 'mocks.dart';

class _FakeItems implements ItemRequestRepository {
  final sent = <String>[];
  @override
  Future<List<ItemRequest>> mine() async => [
        const ItemRequest(id: '1', name: 'Old AC', unit: 'pc', status: 'Approved', item: 'Old AC unit'),
        const ItemRequest(id: '2', name: 'Thing', unit: 'kg', status: 'Rejected', adminNote: 'Not scrap'),
      ];
  @override
  Future<void> send({required String name, String? categoryId, String unit = 'kg', String note = ''}) async => sent.add('$name|$categoryId|$unit');
}

class _FakeRatings implements CustomerRatingRepository {
  Map<String, int>? sent;
  @override
  Future<CustomerRating?> given(String pickupId) async => sent == null ? null : CustomerRating(4, sent!);
  @override
  Future<CustomerRating> rate(String pickupId, Map<String, int> params, String comment) async {
    sent = params;
    return CustomerRating(4, params);
  }
}

Future<void> _show(WidgetTester t, Widget w, List<Override> extra, {bool scroll = false}) async {
  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, _) => const Scaffold(body: Text('root'))),
    GoRoute(path: '/x', builder: (_, _) => scroll ? Scaffold(body: SingleChildScrollView(child: w)) : w),
  ]);
  await t.pumpWidget(ProviderScope(overrides: [...mockRepos, ...extra], child: MaterialApp.router(theme: buildTheme(dark: false, hindi: false), routerConfig: router)));
  unawaited(router.push('/x'));
  await t.pump();
  await t.pump(const Duration(seconds: 2));
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  test('every alert type maps to its own channel, and the server uses the same ids', () {
    expect(AlertKind.forType('offer.new'), AlertKind.newOrder);
    expect(AlertKind.forType('order.assigned')!.channelId, 'order_assigned');
    expect(AlertKind.forType('order.cancelled_vendor')!.channelId, 'order_cancelled');
    expect(AlertKind.forType('kyc.approved'), AlertKind.account);
    expect(AlertKind.forType('something.else'), isNull);
    expect({for (final k in AlertKind.values) k.channelId}.length, AlertKind.values.length);
    expect(AlertKind.forChannel('new_orders'), AlertKind.newOrder);
    expect(AlertKind.newOrder.asset, 'sounds/new_order.wav');
  });

  test('rates: a price is only open after the pencil, and a bad one stays open', () async {
    final c = ProviderContainer(overrides: mockRepos);
    addTearDown(c.dispose);
    c.read(ratesProvider);
    while (c.read(ratesProvider).phase == RatesPhase.loading) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
    final ctl = c.read(ratesProvider.notifier);
    expect(c.read(ratesProvider).editing, isEmpty);
    ctl.startEdit('paper');
    expect(c.read(ratesProvider).editing, {'paper'});
    ctl.edit('paper', '');
    ctl.finishEdit('paper');
    expect(c.read(ratesProvider).editing, {'paper'}); // empty price: stays open with an error
    expect(c.read(ratesProvider).errs, {'paper': 'rErrReq'});
    ctl.edit('paper', '18');
    ctl.finishEdit('paper');
    expect(c.read(ratesProvider).editing, isEmpty);
    expect(c.read(ratesProvider).dirty, isTrue); // the tick does not save by itself
    ctl.startEdit('iron');
    expect(await ctl.save(), isTrue);
    expect(c.read(ratesProvider).editing, isEmpty);
  });

  testWidgets('item request: needs a name, then sends and lists the answers', (t) async {
    await t.binding.setSurfaceSize(const Size(800, 2400));
    addTearDown(() => t.binding.setSurfaceSize(null));
    final fake = _FakeItems();
    await _show(t, const ItemRequestScreen(), [itemRequestRepoProvider.overrideWithValue(fake)]);
    expect(find.text('Old AC'), findsOneWidget);
    expect(find.text('Added: Old AC unit'), findsOneWidget);
    expect(find.text('Not added'), findsOneWidget);
    await t.tap(find.text('Send request'));
    await t.pump();
    expect(find.text('Write the item name.'), findsOneWidget);
    await t.enterText(find.byType(TextField).first, 'Bike battery');
    await t.tap(find.text('piece').first);
    await t.tap(find.text('Send request'));
    await t.pump(const Duration(seconds: 1));
    expect(fake.sent, ['Bike battery|null|pc']);
  });

  testWidgets('rate customer: every question needs stars, then it sends once', (t) async {
    final fake = _FakeRatings();
    await _show(t, const RateCustomerCard(pickupId: 'p1'), [customerRatingRepoProvider.overrideWithValue(fake)], scroll: true);
    expect(find.text('Rate this customer'), findsOneWidget);
    await t.tap(find.text('Submit rating'));
    await t.pump();
    expect(find.text('Give every question stars.'), findsOneWidget);
    expect(fake.sent, isNull);
    for (final k in customerRatingParams) {
      final row = find.ancestor(of: find.text(_label[k]!), matching: find.byType(Row)).first;
      await t.tap(find.descendant(of: row, matching: find.byTooltip('5')));
    }
    await t.tap(find.text('Submit rating'));
    await t.pump(const Duration(seconds: 1));
    expect(fake.sent, {for (final k in customerRatingParams) k: 5});
    expect(find.text('You rated this customer 4 of 5'), findsOneWidget);
  });
}

const _label = {
  'behaviour': 'Polite and respectful',
  'ready': 'Scrap ready on time',
  'accuracy': 'Scrap matched the booking',
  'payment': 'Smooth payment and PIN',
  'access': 'Easy to find and reach',
};
