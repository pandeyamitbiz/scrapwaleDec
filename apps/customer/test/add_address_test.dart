import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:latlong2/latlong.dart';
import 'package:the_scrapwale/core/geo/geo_service.dart';
import 'package:the_scrapwale/core/theme/app_theme.dart';
import 'package:the_scrapwale/core/widgets/widgets.dart';
import 'package:the_scrapwale/data/auth_api.dart';
import 'package:the_scrapwale/data/models.dart';
import 'package:the_scrapwale/data/repositories.dart';
import 'package:the_scrapwale/features/pickup/add_address_screen.dart';

const _reverse = {
  'label': '14, MG Road, Sector 8, Rohini, Delhi 110085, India',
  'lat': 28.5, 'lng': 77.0, 'pincode': '110085', 'house': '14', 'street': 'MG Road', 'locality': 'Sector 8',
  'city': 'Delhi', 'served': true, 'servedArea': 'Rohini 8',
};

Address _saved({String line = '', String house = ''}) =>
    Address(id: 'A1', label: 'Home', line: line, area: 'Rohini 8', pincode: '', profile: Profile.household, house: house, lat: 28.5, lng: 77.0);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<List<Map<String, dynamic>>> open(WidgetTester t, Address edit) async {
    FlutterSecureStorage.setMockInitialValues({'customer_access': 'a', 'customer_refresh': 'r'});
    t.view.physicalSize = const Size(360, 740);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final sent = <Map<String, dynamic>>[];
    final api = ApiSession(client: MockClient((q) async {
      if (q.method == 'POST') {
        sent.add(jsonDecode(q.body) as Map<String, dynamic>);
        return http.Response('{"code":"x","message":"Stop here"}', 400);
      }
      return http.Response(jsonEncode({'result': _reverse}), 200);
    }));
    final box = ProviderContainer(overrides: [
      apiSessionProvider.overrideWithValue(api),
      addressesProvider.overrideWith(() => _Addresses(edit)),
    ]);
    addTearDown(box.dispose);
    box.read(phoneProvider.notifier).set('9833333333');
    await t.pumpWidget(UncontrolledProviderScope(
      container: box,
      child: MaterialApp(theme: buildTheme(dark: false, hindi: false), home: AddAddressScreen(edit: edit)),
    ));
    for (var i = 0; i < 10; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    return sent;
  }

  String text(WidgetTester t, String label) =>
      t.widget<LabeledField>(find.byWidgetPredicate((w) => w is LabeledField && w.label == label)).controller.text;

  testWidgets('fills house, street, pincode, coordinates and the contact, and sends them', (t) async {
    final sent = await open(t, _saved());
    expect(text(t, 'House / flat / building no.'), '14');
    expect(text(t, 'Street and area'), 'MG Road, Sector 8');
    expect(text(t, 'Pincode'), '110085');
    expect(find.textContaining('28.50000, 77.00000'), findsOneWidget);
    expect(find.textContaining('+91 9833333333'), findsOneWidget);
    await t.tap(find.byType(PrimaryButton));
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 100));
    expect(sent.single, containsPair('line', '14, MG Road, Sector 8'));
    expect(sent.single, containsPair('pincode', '110085'));
    expect((sent.single['lat'] as num).toDouble(), closeTo(28.5, 1e-6));
    expect((sent.single['lng'] as num).toDouble(), closeTo(77.0, 1e-6));
    expect(find.text('Stop here'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('keeps what the customer wrote when editing', (t) async {
    await open(t, _saved(line: 'B-12, Gali 3', house: 'B-12'));
    expect(text(t, 'House / flat / building no.'), 'B-12');
    expect(text(t, 'Street and area'), 'Gali 3');
  });

  testWidgets('the field being typed in and Save stay above the keyboard', (t) async {
    await open(t, _saved());
    for (final label in ['House / flat / building no.', 'Street and area', 'Landmark (optional)']) {
      final field = find.descendant(
        of: find.byWidgetPredicate((w) => w is LabeledField && w.label == label), matching: find.byType(TextField));
      await t.ensureVisible(field);
      await t.showKeyboard(field);
      t.view.viewInsets = const FakeViewPadding(bottom: 300);
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      await t.pump(const Duration(milliseconds: 500));
      await t.enterText(field, 'typed $label');
      await t.pump(const Duration(milliseconds: 500));
      expect(t.takeException(), isNull);
      final r = t.getRect(field), save = t.getRect(find.byType(PrimaryButton));
      expect(r.top, greaterThanOrEqualTo(0), reason: label);
      expect(r.bottom, lessThanOrEqualTo(save.top), reason: label);
      expect(save.bottom, lessThanOrEqualTo(440), reason: label);
    }
  });

  test('street and area text', () {
    const p = LatLng(28.5, 77);
    expect(const PlaceHit(label: 'x', point: p, street: 'MG Road', locality: 'MG Road').area, 'MG Road');
    expect(const PlaceHit(label: '7JWV+2X Noida, Uttar Pradesh, India', point: p).area, 'Noida, Uttar Pradesh');
    expect(areaFromLine('B-12, Floor 2, Near Temple, Gali 3', house: 'B-12', floor: '2', landmark: 'Temple'), 'Gali 3');
    expect(areaFromLine('Gali 3, Rohini'), 'Gali 3, Rohini');
  });
}

class _Addresses extends AddressesController {
  _Addresses(this.a);
  final Address a;
  @override
  List<Address> build() => [a];
}
