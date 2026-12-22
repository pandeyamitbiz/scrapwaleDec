import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:the_scrapwale/core/theme/app_theme.dart';
import 'package:the_scrapwale/core/widgets/developer_credit.dart';

void main() {
  testWidgets('the developer credit opens ameetpandey.com', (t) async {
    SharedPreferences.setMockInitialValues({});
    GoogleFonts.config.allowRuntimeFetching = false;
    final opened = <String>[];
    const channel = MethodChannel('plugins.flutter.io/url_launcher');
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      opened.add((call.arguments as Map)['url'] as String);
      return true;
    });
    await t.pumpWidget(ProviderScope(child: MaterialApp(theme: buildTheme(dark: false, hindi: false), home: const Scaffold(body: DeveloperCredit()))));
    await t.tap(find.text('Designed and Developed by Amit Pandey', findRichText: true));
    await t.pump();
    expect(opened, ['https://ameetpandey.com']);
  });
}
