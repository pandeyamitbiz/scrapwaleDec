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

/// Where the phone was last seen, without waiting for GPS. Null when location was not allowed yet (this never asks) or nothing recent is known.
Future<LatLng?> lastPosition() async {
  try {
    final perm = await Geolocator.checkPermission();
    if (perm != LocationPermission.always && perm != LocationPermission.whileInUse) return null;
    final p = await Geolocator.getLastKnownPosition();
    if (p == null || DateTime.now().difference(p.timestamp).inMinutes > 30) return null;
    return LatLng(p.latitude, p.longitude);
  } catch (_) {
    return null;
  }
}

/// The street and area of a saved address line, without the house, floor and landmark that have their own fields.
String areaFromLine(String line, {String house = '', String floor = '', String landmark = ''}) {
  var s = line;
  for (final head in [house, if (floor.isNotEmpty) 'Floor $floor', if (landmark.isNotEmpty) 'Near $landmark']) {
    if (head.isEmpty) continue;
    if (s == head) return '';
    if (s.startsWith('$head, ')) s = s.substring(head.length + 2);
  }
  return s;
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

  /// Street and area for the address form. Falls back to the start of the full address, without Google's plus code.
  String get area {
    final parts = {street.trim(), locality.trim()}..remove('');
    if (parts.isNotEmpty) return parts.join(', ');
    final rest = label.split(',').map((e) => e.trim().replaceFirst(RegExp(r'^[2-9A-Z]{4,8}\+[2-9A-Z]{2,3}\s*'), '')).where((e) => e.isNotEmpty);
    return rest.take(2).join(', ');
  }

  /// The short first line, like "Sector 62" or "MG Road".
  String get title => locality.isNotEmpty ? locality : (street.isNotEmpty ? street : label.split(',').first);
}
