import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vendor_ts/data/geo_service.dart';

void main() {
  final osm = MockClient((_) async => http.Response(
      jsonEncode([{'lat': '28.6', 'lon': '77.2', 'display_name': 'From OSM, 110001'}]), 200));
  final osmDown = MockClient((_) async => http.Response('', 503));
  Future<Map<String, dynamic>> broken(String _) async => throw Exception('maps_off');

  test('uses the backend result, taking the pincode from the label when missing', () async {
    String? asked;
    final s = GeoService(client: osmDown, backend: (p) async {
      asked = p;
      return {'results': [{'label': 'MG Road & Co, 560001', 'lat': 12, 'lng': 77.6, 'pincode': null}]};
    });
    final r = await s.search('mg road & co');
    expect(asked, '/v1/vendor/places?q=mg+road+%26+co');
    expect(r.single.pincode, '560001');
    expect(r.single.point.latitude, 12.0);
  });

  test('falls back to OpenStreetMap when the backend fails', () async {
    final r = await GeoService(client: osm, backend: broken).search('delhi');
    expect(r.single.addr, 'From OSM, 110001');
  });

  test('falls back when the backend hangs', () async {
    final s = GeoService(client: osm, backend: (_) => Future.any([]), backendTimeout: const Duration(milliseconds: 10));
    expect((await s.search('delhi')).single.pincode, '110001');
  });

  test('throws when both fail', () {
    expect(GeoService(client: osmDown, backend: broken).search('delhi'), throwsException);
  });
}
