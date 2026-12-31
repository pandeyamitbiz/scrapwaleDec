import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/core/theme/app_theme.dart';
import 'package:vendor_ts/core/widgets/widgets.dart';
import 'package:vendor_ts/data/charges.dart';
import 'package:vendor_ts/data/vendor_data.dart';
import 'package:vendor_ts/features/trip/trip_screen.dart';

Pickup _pickup({num bonus = 0, List<WeighedLine> weighed = const []}) => Pickup(
      id: 'o9', name: 'Asha', area: 'Sector 5', addr: 'Sector 5', items: 'Paper', price: '₹100', when: 'Today', status: PickupStatus.verifying,
      weighed: weighed, bonus: bonus, bonusCode: 'EXTRA',
      charges: const Charges(pickup: 20),
    );

void main() {
  const line = WeighedLine(idx: 0, cat: 'paper', perPiece: false, qty: 10, rate: 20); // ₹200

  test('the amount to pay is the scrap minus the pickup charge plus the customer coupon bonus', () {
    final s = TripState(pickup: _pickup(bonus: 50, weighed: [line]));
    expect(s.shownTotal, 200 - 20 + 50);
    expect(s.bonus, 50);
  });

  test('the bonus is not counted before the weights are sent', () {
    final s = TripState(pickup: _pickup(bonus: 50));
    expect(s.bonus, 0);
  });

  testWidgets('a screen with onRefresh can be pulled down and reloads once', (tester) async {
    var n = 0;
    await tester.pumpWidget(ProviderScope(
      child: MaterialApp(theme: buildTheme(dark: false, hindi: false), home: FlowScaffold(onRefresh: () async => n++, body: const Text('short page'))),
    ));
    await tester.fling(find.text('short page'), const Offset(0, 400), 1000);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(n, 1);
  });
}
