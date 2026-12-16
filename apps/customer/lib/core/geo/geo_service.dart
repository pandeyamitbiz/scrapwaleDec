import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

enum GpsResult { ok, serviceOff, denied, deniedForever, failed }

/// The phone's own position, with the reason when it cannot be had.
Future<(GpsResult, LatLng?)> currentPosition() async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) return (GpsResult.serviceOff, null);
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
    if (perm == LocationPermission.denied) return (GpsResult.denied, null);
    if (perm == LocationPermission.deniedForever) return (GpsResult.deniedForever, null);
    final pos = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)),
    );
    return (GpsResult.ok, LatLng(pos.latitude, pos.longitude));
  } catch (_) {
    return (GpsResult.failed, null);
  }
}

/// One place the server found: an address split into pieces, and whether we pick up from its pincode.
class PlaceHit {
  const PlaceHit({
    required this.label,
    required this.point,
    this.pincode = '',
    this.house = '',
    this.street = '',
    this.locality = '',
    this.city = '',
    this.served = false,
    this.servedArea = '',
  });
  final String label, pincode, house, street, locality, city, servedArea;
  final LatLng point;
  final bool served;

  factory PlaceHit.fromJson(Map<String, dynamic> j) => PlaceHit(
    label: j['label'] as String,
    point: LatLng((j['lat'] as num).toDouble(), (j['lng'] as num).toDouble()),
    pincode: RegExp(r'^\d{6}$').hasMatch('${j['pincode']}') ? j['pincode'] as String : '',
    house: j['house'] as String? ?? '',
    street: j['street'] as String? ?? '',
    locality: j['locality'] as String? ?? '',
    city: j['city'] as String? ?? '',
    served: j['served'] == true,
    servedArea: j['servedArea'] as String? ?? '',
  );

  /// The short first line, like "Sector 62" or "MG Road".
  String get title => locality.isNotEmpty ? locality : (street.isNotEmpty ? street : label.split(',').first);
}
