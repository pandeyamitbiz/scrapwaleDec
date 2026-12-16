import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import 'geo_service.dart';

/// How close to the customer's pin the vendor must be to mark "reached" or "paid". The server checks the same
/// distance (setting `pickup_radius_m`, 300 by default); this copy only gives a quicker, friendlier answer.
const kNearMetres = 300.0;
const kMaxAccuracyM = 150.0;

/// One GPS reading, with the time it was taken. Sent to the server as proof of where the vendor was.
class LocationFix {
  const LocationFix({required this.lat, required this.lng, required this.accuracyM, required this.at, this.mocked = false});
  final double lat, lng, accuracyM;
  final DateTime at;

  /// Android flags readings made by a fake-location app.
  final bool mocked;

  LatLng get point => LatLng(lat, lng);

  Map<String, Object> toJson() => {'lat': lat, 'lng': lng, 'accuracyM': accuracyM, 'at': at.toUtc().toIso8601String(), 'mocked': mocked};

  /// The same reading as query values for a photo upload.
  Map<String, String> toQuery() => {'lat': '$lat', 'lng': '$lng', 'acc': accuracyM.toStringAsFixed(0), 'at': at.toUtc().toIso8601String(), 'mocked': mocked ? '1' : '0'};
}

/// Metres between two points.
double metresBetween(double lat1, double lng1, double lat2, double lng2) => const Distance().as(LengthUnit.Meter, LatLng(lat1, lng1), LatLng(lat2, lng2));

/// "1.4 km" or "250 m".
String fmtDistance(double m) => m >= 1000 ? '${(m / 1000).toStringAsFixed(1)} km' : '${(m / 10).round() * 10} m';

abstract class LocationSource {
  /// A fresh, high-accuracy reading, or why there is none.
  Future<(GpsResult, LocationFix?)> fix();
}

class DeviceLocation implements LocationSource {
  @override
  Future<(GpsResult, LocationFix?)> fix() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return (GpsResult.serviceOff, null);
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied) return (GpsResult.denied, null);
      if (perm == LocationPermission.deniedForever) return (GpsResult.deniedForever, null);
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.best, timeLimit: Duration(seconds: 20)));
      return (GpsResult.ok, LocationFix(lat: p.latitude, lng: p.longitude, accuracyM: p.accuracy, at: p.timestamp, mocked: p.isMocked));
    } catch (_) {
      return (GpsResult.failed, null);
    }
  }
}

final locationSourceProvider = Provider<LocationSource>((ref) => DeviceLocation());
