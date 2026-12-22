import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:the_scrapwale/core/theme/app_theme.dart';
import 'package:the_scrapwale/data/auth_api.dart';
import 'package:the_scrapwale/data/models.dart';
import 'package:the_scrapwale/features/tracking/summary_screens.dart';

// A real 1x1 PNG.
const _png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Map<String, dynamic> orderJson({Object? photos}) => {
    'id': 'SW-9',
    'segment': 'Household',
    'status': 'completed',
    'slot': null,
    'slotAt': null,
    'createdAt': '2026-12-16T10:00:00.000Z',
    'address': {
      'id': 'A1',
      'label': 'Home',
      'line': 'B-12',
      'area': 'Rohini',
      'pincode': '110085',
    },
    'vendors': <String>['Shop'],
    'vendorPhone': null,
    'canCancel': false,
    'canReschedule': false,
    'unassigned': 0,
    'needsRates': false,
    'lines': <Object>[],
    'totalPaise': 100,
    'rating': null,
    'cancelReason': null,
    'waitLeftS': null,
    'waitTotalS': null,
    'adminReview': false,
    'photos': ?photos,
  };

  test(
    'an order carries the ids of the vendor photos (none for an older server)',
    () {
      expect(Order.fromJson(orderJson(photos: ['F1', 'F2'])).photos, [
        'F1',
        'F2',
      ]);
      expect(Order.fromJson(orderJson()).photos, isEmpty);
    },
  );

  test('decodeDataUrl reads an image data URL and refuses anything else', () {
    expect(decodeDataUrl('data:image/png;base64,$_png'), isNotNull);
    expect(decodeDataUrl('data:application/pdf;base64,$_png'), isNull);
    expect(decodeDataUrl('https://x/y.png'), isNull);
    expect(decodeDataUrl('data:image/png;base64,!!!'), isNull);
    expect(decodeDataUrl('data:image/png;base64,'), isNull);
  });

  testWidgets(
    'the vendor photo is fetched with the customer login and shown, not the placeholder',
    (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        'customer_access': 'tok',
        'customer_refresh': 'r1',
      });
      final seen = <String>[];
      final client = MockClient((req) async {
        seen.add(
          '${req.method} ${req.url.path} ${req.headers['authorization']}',
        );
        return http.Response(
          jsonEncode({
            'url': 'data:image/png;base64,$_png',
            'mime': 'image/png',
          }),
          200,
        );
      });
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            apiSessionProvider.overrideWithValue(ApiSession(client: client)),
          ],
          child: MaterialApp(
            theme: buildTheme(dark: false, hindi: false),
            home: const Scaffold(
              body: PickupPhotoTile(
                orderId: 'SW-9',
                photoId: 'F1',
                label: 'Photo 1',
              ),
            ),
          ),
        ),
      );
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump();
      expect(seen, ['GET /v1/customer/orders/SW-9/photos/F1 Bearer tok']);
      expect(find.byKey(const ValueKey('photo-F1')), findsOneWidget);
    },
  );
}
