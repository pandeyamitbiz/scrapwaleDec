import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vendor_ts/data/repositories.dart';
import 'package:vendor_ts/app/app.dart';
import 'package:vendor_ts/data/models.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('shop validation requires GST only for industry/both', () {
    const base = ShopDraft(shop: 'A', owner: 'B', contact: '9876543210', addr: 'x');
    expect(base.copyWith(serve: Serve.household).validateShop(), isEmpty);
    expect(base.copyWith(serve: Serve.both).validateShop().keys, containsAll(['biz', 'gst']));
    expect(base.copyWith(serve: Serve.both, biz: 'Co', gst: '07ABCDE1234F1Z5').validateShop(), isEmpty);
    expect(const ShopDraft().validateCats(), isNotEmpty);
  });

  testWidgets('first launch goes splash -> onboarding', (tester) async {
    await tester.pumpWidget(ProviderScope(overrides: [authRepoProvider.overrideWithValue(MockAuthRepository())], child: const VendorApp()));
    await tester.pump(const Duration(milliseconds: 2500));
    await tester.pumpAndSettle();
    expect(find.text('Get nearby pickup leads instantly'), findsOneWidget);
  });
}
