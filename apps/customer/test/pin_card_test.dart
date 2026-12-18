import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_scrapwale/core/theme/app_theme.dart';
import 'package:the_scrapwale/features/tracking/pin_card.dart';

void main() {
  testWidgets('the order PIN is shown with the sharing rule', (t) async {
    await t.pumpWidget(ProviderScope(child: MaterialApp(theme: buildTheme(dark: false, hindi: false), home: const Scaffold(body: PinCard(pin: "4821")))));
    expect(find.text('4  8  2  1'), findsOneWidget);
    expect(find.textContaining('only after you have received your payment'), findsOneWidget);
  });
}
