import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_scrapwale/core/theme/app_theme.dart';
import 'package:the_scrapwale/core/widgets/widgets.dart';

Widget _screen({required double keyboard}) => ProviderScope(
  child: MaterialApp(
    theme: buildTheme(dark: false, hindi: false),
    home: MediaQuery(
      data: MediaQueryData(size: const Size(400, 800), viewInsets: EdgeInsets.only(bottom: keyboard)),
      child: FlowScaffold(
        body: const TextField(key: Key('field')),
        footer: const Text('Next', key: Key('footer')),
      ),
    ),
  ),
);

void main() {
  testWidgets('the pinned button is shown with the keyboard closed', (t) async {
    await t.pumpWidget(_screen(keyboard: 0));
    expect(find.byKey(const Key('footer')), findsOneWidget);
  });

  testWidgets('the pinned button steps aside while the keyboard is open, so the field has room', (t) async {
    await t.pumpWidget(_screen(keyboard: 300));
    expect(find.byKey(const Key('field')), findsOneWidget);
    expect(find.byKey(const Key('footer')), findsNothing);
  });
}
