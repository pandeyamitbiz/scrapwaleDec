import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vendor_ts/core/theme/app_theme.dart';
import 'package:vendor_ts/features/account/account_pages.dart';
import 'package:vendor_ts/features/account/help_screens.dart';
import 'mocks.dart';

Future<void> _show(WidgetTester t, Widget w) async {
  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, _) => const Scaffold(body: Text('root'))),
    GoRoute(path: '/x', builder: (_, _) => w),
  ]);
  await t.pumpWidget(ProviderScope(overrides: mockRepos, child: MaterialApp.router(theme: buildTheme(dark: false, hindi: false), routerConfig: router)));
  unawaited(router.push('/x'));
  await t.pump();
  await t.pump(const Duration(seconds: 3)); // let the mock repositories answer
  await t.pump(const Duration(seconds: 1));
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  testWidgets('Manage plan shows the plan, options and payment history', (t) async {
    await _show(t, const ManagePlanScreen());
    expect(find.text('Manage plan'), findsOneWidget);
    expect(find.text('Payment history'), findsOneWidget);
    expect(find.text('TS-2026-001284'), findsNothing); // shown inside the row subtitle
    expect(find.textContaining('TS-2026-001284'), findsOneWidget);
  });

  testWidgets('Shop details loads the saved values and shows the phone as read-only', (t) async {
    await _show(t, const ShopDetailsScreen());
    expect(find.text('Sharma Scrap Traders'), findsOneWidget);
    expect(find.text('+91 9876543210'), findsOneWidget);
    // Read-only until the pencil is tapped, and the address can only be changed through support.
    expect(find.text('Save changes'), findsNothing);
    expect(t.widget<TextField>(find.widgetWithText(TextField, 'Sharma Scrap Traders')).enabled, isFalse);
    expect(find.text('Ask support to change it'), findsOneWidget);
    await t.tap(find.byTooltip('Edit details'));
    await t.pump();
    expect(find.text('Save changes'), findsOneWidget);
    expect(t.widget<TextField>(find.widgetWithText(TextField, 'Sharma Scrap Traders')).enabled, isTrue);
  });

  testWidgets('Shop details: clearing the shop name shows its error', (t) async {
    await _show(t, const ShopDetailsScreen());
    await t.tap(find.byTooltip('Edit details'));
    await t.pump();
    await t.enterText(find.widgetWithText(TextField, 'Sharma Scrap Traders'), '');
    await t.tap(find.text('Save changes'));
    await t.pump();
    expect(find.text('Enter your shop name.'), findsOneWidget);
  });

  testWidgets('Notifications: pickup requests stay on, others toggle', (t) async {
    await _show(t, const NotificationsScreen());
    final switches = find.byType(Switch);
    expect(switches, findsNWidgets(5));
    expect(t.widget<Switch>(switches.first).onChanged, isNull);
    await t.tap(switches.at(4));
    await t.pump();
    expect(t.widget<Switch>(switches.at(4)).value, isTrue);
  });

  testWidgets('Help lists FAQs and the seeded request', (t) async {
    await _show(t, const HelpScreen());
    expect(find.text('Common questions'), findsOneWidget);
    expect(find.text('How does payment for scrap work?'), findsOneWidget);
    expect(find.text('Plan and payment'), findsOneWidget);
  });

  testWidgets('New request needs a topic and a message, then sends', (t) async {
    await _show(t, const NewRequestScreen());
    await t.tap(find.text('Send request'));
    await t.pump();
    expect(find.text('Choose a topic.'), findsOneWidget);
    expect(find.text('Tell us a little more, at least 10 characters.'), findsOneWidget);
    await t.tap(find.text('Rates'));
    await t.enterText(find.byType(TextField), 'My copper price will not save.');
    await t.tap(find.text('Send request'));
    await t.pump();
    expect(find.text('Choose a topic.'), findsNothing);
    await t.pump(const Duration(seconds: 2)); // mock send finishes, screen closes
    expect(find.text('Send request'), findsNothing);
    await t.pump(const Duration(seconds: 5)); // toast timer
  });

  testWidgets('Request detail shows the reply and a withdraw action', (t) async {
    await _show(t, const TicketScreen(id: 't1'));
    expect(find.text('Reply from Scrapwale'), findsOneWidget);
    expect(find.text('Withdraw request'), findsOneWidget);
  });
}
