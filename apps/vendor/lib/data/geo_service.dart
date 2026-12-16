import 'dart:async';
import 'dart:convert';

import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';

/// A place the vendor can pick: display address, 6-digit pincode (may be empty if the
/// geocoder did not know it) and coordinates.
class GeoPlace {
  const GeoPlace(this.addr, this.pincode, this.point);
  final String addr, pincode;
  final LatLng point;
}

enum GpsResult { ok, serviceOff, denied, deniedForever, failed }

/// Signed-in GET against our backend; returns the decoded JSON body.
typedef BackendGet = Future<Map<String, dynamic>> Function(String path);

/// Address search through our backend (Google, key kept on the server) with OpenStreetMap
/// Nominatim as the fallback. Reverse geocode is Nominatim only: the backend has no endpoint
/// for it. Plus device GPS.
/// Nominatim usage policy: identify the app, at most ~1 request/second, no bulk use.
class GeoService {
  GeoService({http.Client? client, this.backend, this.backendTimeout = const Duration(seconds: 10)}) : _http = client ?? http.Client();
  final http.Client _http;
  final BackendGet? backend;
  final Duration backendTimeout;

  static const _host = 'nominatim.openstreetmap.org';
  static const _headers = {'User-Agent': 'ScrapwaleVendor/1.0 (com.ameetpandey.thescrapwalevendor)', 'Accept-Language': 'en'};

  static final _pin = RegExp(r'\b[1-9]\d{5}\b');

  GeoPlace? _parse(Map<String, dynamic> j) {
    final lat = double.tryParse('${j['lat']}'), lon = double.tryParse('${j['lon']}');
    final name = j['display_name'] as String?;
    if (lat == null || lon == null || name == null) return null;
    final a = (j['address'] as Map?)?.cast<String, dynamic>() ?? {};
    var pin = '${a['postcode'] ?? ''}'.replaceAll(RegExp(r'\s'), '');
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) pin = _pin.firstMatch(name)?.group(0) ?? '';
    return GeoPlace(name, pin, LatLng(lat, lon));
  }

  /// Uses the backend first; any failure there (key not set, rate limit, offline, ...) falls
  /// back to Nominatim. Throws only when both fail.
  Future<List<GeoPlace>> search(String q) async {
    final api = backend;
    if (api != null) {
      try {
        return _fromBackend(await api('/v1/vendor/places?${Uri(queryParameters: {'q': q}).query}').timeout(backendTimeout));
      } catch (_) {
        // Fall through to OpenStreetMap.
      }
    }
    return _searchOsm(q);
  }

  /// `{results: [{label, lat, lng, pincode|null}]}`
  List<GeoPlace> _fromBackend(Map<String, dynamic> j) => [
        for (final e in j['results'] as List)
          GeoPlace(
            (e as Map)['label'] as String,
            e['pincode'] is String && RegExp(r'^\d{6}$').hasMatch(e['pincode'] as String) ? e['pincode'] as String : _pin.firstMatch(e['label'] as String)?.group(0) ?? '',
            LatLng((e['lat'] as num).toDouble(), (e['lng'] as num).toDouble()),
          ),
      ];

  Future<List<GeoPlace>> _searchOsm(String q) async {
    final uri = Uri.https(_host, '/search', {'format': 'jsonv2', 'q': q, 'countrycodes': 'in', 'limit': '6', 'addressdetails': '1'});
    final r = await _http.get(uri, headers: _headers).timeout(const Duration(seconds: 10));
    if (r.statusCode != 200) throw Exception('search ${r.statusCode}');
    return (jsonDecode(r.body) as List).map((e) => _parse((e as Map).cast<String, dynamic>())).whereType<GeoPlace>().toList();
  }

  Future<GeoPlace?> reverse(LatLng p) async {
    final uri = Uri.https(_host, '/reverse', {'format': 'jsonv2', 'lat': '${p.latitude}', 'lon': '${p.longitude}', 'zoom': '18', 'addressdetails': '1'});
    final r = await _http.get(uri, headers: _headers).timeout(const Duration(seconds: 10));
    if (r.statusCode != 200) throw Exception('reverse ${r.statusCode}');
    final j = (jsonDecode(r.body) as Map).cast<String, dynamic>();
    if (j['error'] != null) return null;
    final g = _parse(j);
    // Keep the exact pin the vendor chose, not the snapped building centre.
    return g == null ? null : GeoPlace(g.addr, g.pincode, p);
  }

  Future<(GpsResult, LatLng?)> currentPosition() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return (GpsResult.serviceOff, null);
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied) return (GpsResult.denied, null);
      if (perm == LocationPermission.deniedForever) return (GpsResult.deniedForever, null);
      final pos = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
      return (GpsResult.ok, LatLng(pos.latitude, pos.longitude));
    } catch (_) {
      return (GpsResult.failed, null);
    }
  }
}
