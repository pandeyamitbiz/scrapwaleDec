import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' as gm;
import 'package:latlong2/latlong.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_geo.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/geo_service.dart';
import '../../data/location_proof.dart';
import '../../data/repositories.dart';
import '../../data/vendor_data.dart' show catalogProvider;

class PickedPlace {
  const PickedPlace(this.addr, this.pincode, this.lat, this.lng);
  final String addr, pincode;
  final double lat, lng;
}

final geoServiceProvider = Provider<GeoService>((ref) => GeoService(backend: (path) => ref.read(apiSessionProvider).call('GET', path)));

/// Map picker in the style of delivery apps. It opens on the phone's own position (blue dot with accuracy ring), the pin
/// stays at the centre and lifts while the map moves, suggestions appear as you type, and the address card under the map
/// fills itself from the pin. Addresses and suggestions come from our server (Google), with OpenStreetMap as the fallback.
class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});
  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  /// True when the build was given a Google Maps key (`--dart-define=MAPS_KEY_PRESENT=true`, see android/maps.properties.example).
  /// Without it the screen falls back to OpenStreetMap tiles.
  static const _google = bool.fromEnvironment('MAPS_KEY_PRESENT');
  static const _defaultCenter = LatLng(28.6139, 77.2090);

  final _map = MapController();
  gm.GoogleMapController? _gmap;
  bool _programmatic = false;
  final _q = TextEditingController();
  final _pin = TextEditingController();
  final _detail = TextEditingController();
  final _qFocus = FocusNode();
  Timer? _revDebounce, _searchDebounce;
  late LatLng _center;
  LatLng? _me;
  double _meAcc = 0;
  String _addr = '', _title = '';
  bool _ready = false, _moving = false, _locating = false, _resolving = false, _net = false, _searchFailed = false, _searching = false, _searched = false;
  GpsResult _gps = GpsResult.ok;
  List<Suggestion> _hits = [];
  int _revSeq = 0, _searchSeq = 0;
  String _session = DateTime.now().microsecondsSinceEpoch.toString();

  @override
  void initState() {
    super.initState();
    final d = ref.read(draftProvider);
    final saved = d.lat != 0 || d.lng != 0;
    _center = saved ? LatLng(d.lat, d.lng) : _defaultCenter;
    _addr = d.addr;
    _pin.text = d.pincode;
    // First time here: start from where the vendor is, like a delivery app does.
    WidgetsBinding.instance.addPostFrameCallback((_) => saved ? (d.addr.isEmpty ? _resolve(_center) : null) : _locate(first: true));
  }

  @override
  void dispose() {
    _revDebounce?.cancel();
    _searchDebounce?.cancel();
    _q.dispose();
    _pin.dispose();
    _detail.dispose();
    _qFocus.dispose();
    _map.dispose();
    _gmap?.dispose();
    super.dispose();
  }

  Future<void> _resolve(LatLng p) async {
    final seq = ++_revSeq;
    setState(() => _resolving = true);
    try {
      final g = await ref.read(geoServiceProvider).reverse(p);
      if (!mounted || seq != _revSeq) return;
      setState(() {
        _net = false;
        _resolving = false;
        if (g != null) {
          _addr = g.addr;
          _title = g.title.isNotEmpty ? g.title : g.addr.split(',').first.trim();
          _pin.text = g.pincode;
        }
      });
    } catch (_) {
      if (!mounted || seq != _revSeq) return;
      setState(() {
        _net = true;
        _resolving = false;
      });
    }
  }

  void _onMove(MapCamera cam, bool gesture) {
    _center = cam.center;
    if (!gesture) return;
    if (!_moving) setState(() => _moving = true);
    _revDebounce?.cancel();
    _revDebounce = Timer(const Duration(milliseconds: 450), () {
      if (!mounted) return;
      setState(() => _moving = false);
      _resolve(_center);
    });
  }

  void _onSearch(String v) {
    _searchDebounce?.cancel();
    final s = v.trim();
    final seq = ++_searchSeq;
    if (s.length < 2) {
      setState(() {
        _hits = [];
        _searched = false;
        _searching = false;
        _searchFailed = false;
      });
      return;
    }
    setState(() => _searching = true);
    _searchDebounce = Timer(const Duration(milliseconds: 350), () async {
      try {
        final r = await ref.read(geoServiceProvider).suggest(s, session: _session, near: _me ?? _center);
        if (!mounted || seq != _searchSeq) return;
        setState(() {
          _hits = r;
          _searched = true;
          _searching = false;
          _searchFailed = false;
        });
      } catch (_) {
        if (!mounted || seq != _searchSeq) return;
        setState(() {
          _hits = [];
          _searched = false;
          _searching = false;
          _searchFailed = true;
        });
      }
    });
  }

  Future<void> _pick(Suggestion s) async {
    FocusScope.of(context).unfocus();
    _searchDebounce?.cancel();
    final seq = ++_searchSeq;
    setState(() {
      _hits = [];
      _searched = false;
      _q.text = s.title;
      _resolving = true;
    });
    try {
      final g = await ref.read(geoServiceProvider).details(s, session: _session);
      _session = DateTime.now().microsecondsSinceEpoch.toString(); // a new billing session per pick
      if (!mounted || seq != _searchSeq) return;
      _moveTo(g.point);
      setState(() {
        _center = g.point;
        _addr = g.addr;
        _title = g.title.isNotEmpty ? g.title : s.title;
        _pin.text = g.pincode;
        _resolving = false;
        _net = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _resolving = false;
        _searchFailed = true;
      });
    }
  }

  void _moveTo(LatLng p, [double zoom = 17.5]) {
    if (_google) {
      _programmatic = true;
      _gmap?.animateCamera(gm.CameraUpdate.newLatLngZoom(gm.LatLng(p.latitude, p.longitude), zoom));
    } else if (_ready) {
      _map.move(p, zoom);
    }
  }

  // Google Maps camera callbacks: the pin follows the camera centre exactly like the OSM version.
  void _gStart() {
    if (_programmatic) return;
    if (!_moving) setState(() => _moving = true);
    _revDebounce?.cancel();
  }

  void _gMove(gm.CameraPosition c) => _center = LatLng(c.target.latitude, c.target.longitude);

  void _gIdle() {
    if (_programmatic) {
      _programmatic = false;
      return;
    }
    if (!_moving) return;
    setState(() => _moving = false);
    _resolve(_center);
  }

  Future<void> _locate({bool first = false}) async {
    setState(() => _locating = true);
    final (res, fix) = await ref.read(locationSourceProvider).fix();
    if (!mounted) return;
    setState(() {
      _locating = false;
      _gps = res;
    });
    if (fix != null) {
      setState(() {
        _me = fix.point;
        _meAcc = fix.accuracyM;
        _center = fix.point;
      });
      _moveTo(fix.point);
      _resolve(fix.point);
    } else if (first) {
      _resolve(_center);
    }
  }

  bool get _valid => _addr.isNotEmpty && RegExp(r'^\d{6}$').hasMatch(_pin.text);

  void _confirm() {
    final more = _detail.text.trim();
    final addr = more.isEmpty ? _addr : '$more, $_addr';
    final place = PickedPlace(addr, _pin.text, _center.latitude, _center.longitude);
    ref.read(draftProvider.notifier).update((s) => s.copyWith(addr: place.addr, pincode: place.pincode, lat: place.lat, lng: place.lng));
    context.pop();
  }

  Widget _googleMap() => gm.GoogleMap(
        initialCameraPosition: gm.CameraPosition(target: gm.LatLng(_center.latitude, _center.longitude), zoom: 17),
        minMaxZoomPreference: const gm.MinMaxZoomPreference(4, 20),
        myLocationEnabled: false,
        myLocationButtonEnabled: false,
        zoomControlsEnabled: false,
        mapToolbarEnabled: false,
        rotateGesturesEnabled: false,
        tiltGesturesEnabled: false,
        circles: {
          if (_me != null) gm.Circle(circleId: const gm.CircleId('acc'), center: gm.LatLng(_me!.latitude, _me!.longitude), radius: _meAcc.clamp(8, 400).toDouble(), fillColor: const Color(0x222F80ED), strokeColor: const Color(0x552F80ED), strokeWidth: 1),
          if (_me != null) gm.Circle(circleId: const gm.CircleId('me'), center: gm.LatLng(_me!.latitude, _me!.longitude), radius: 4, fillColor: const Color(0xFF2F80ED), strokeColor: Colors.white, strokeWidth: 2),
        },
        onMapCreated: (c) {
          _gmap = c;
          if (_me != null) _moveTo(_me!, 17.5);
        },
        onCameraMoveStarted: _gStart,
        onCameraMove: _gMove,
        onCameraIdle: _gIdle,
        onTap: (_) => FocusScope.of(context).unfocus(),
      );

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final catalog = ref.watch(catalogProvider);
    final pin = _pin.text;
    final known = catalog.server && RegExp(r'^\d{6}$').hasMatch(pin);
    final served = known ? catalog.pincodes.any((p) => p.pincode == pin) : null;
    final gpsProblem = _gps == GpsResult.ok || _gps == GpsResult.failed ? null : _gps;

    Widget roundBtn(IconData icon, VoidCallback onTap, {String? tip}) => Material(
          color: c.surface,
          shape: const CircleBorder(),
          elevation: 3,
          child: IconButton(tooltip: tip, icon: Icon(icon, color: c.text), onPressed: onTap),
        );

    return Scaffold(
      backgroundColor: c.bg,
      resizeToAvoidBottomInset: false,
      body: Column(children: [
        Expanded(
          child: Stack(children: [
            Positioned.fill(
              child: _google ? _googleMap() : FlutterMap(
                mapController: _map,
                options: MapOptions(
                  initialCenter: _center,
                  initialZoom: 17,
                  minZoom: 4,
                  maxZoom: 19,
                  interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
                  onMapReady: () {
                    _ready = true;
                    if (_me != null) _map.move(_me!, 17.5);
                  },
                  onPositionChanged: _onMove,
                  onTap: (_, _) => FocusScope.of(context).unfocus(),
                ),
                children: [
                  TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.ameetpandey.thescrapwalevendor'),
                  if (_me != null) ...[
                    CircleLayer(circles: [CircleMarker(point: _me!, radius: _meAcc.clamp(8, 400).toDouble(), useRadiusInMeter: true, color: const Color(0x222F80ED), borderColor: const Color(0x552F80ED), borderStrokeWidth: 1)]),
                    MarkerLayer(markers: [
                      Marker(
                        point: _me!,
                        width: 22,
                        height: 22,
                        child: Container(decoration: BoxDecoration(color: const Color(0xFF2F80ED), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3), boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4)])),
                      ),
                    ]),
                  ],
                  const RichAttributionWidget(alignment: AttributionAlignment.bottomLeft, attributions: [TextSourceAttribution('© OpenStreetMap contributors')]),
                ],
              ),
            ),
            // The pin: its tip is the exact centre of the map. It lifts while the map moves and a small shadow stays on the ground.
            Center(
              child: IgnorePointer(
                child: SizedBox.shrink(
                  child: Stack(clipBehavior: Clip.none, children: [
                    Positioned(left: -4, top: -2, width: 8, height: 4, child: DecoratedBox(decoration: BoxDecoration(color: Colors.black38, borderRadius: BorderRadius.circular(4)))),
                    Positioned(
                      left: -24,
                      bottom: _moving ? 14 : 2,
                      width: 48,
                      height: 48,
                      child: Icon(Icons.location_on, size: 48, color: c.primary),
                    ),
                    Positioned(
                      left: -110,
                      width: 220,
                      bottom: (_moving ? 14 : 2) + 52,
                      child: Center(
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: Sp.s3, vertical: Sp.s2),
                          decoration: BoxDecoration(color: c.text, borderRadius: Rd.mdR),
                          child: Text(ref.tg(_moving ? 'mpMove' : 'mpHere'), textAlign: TextAlign.center, style: context.tt.labelMedium!.copyWith(color: c.bg)),
                        ),
                      ),
                    ),
                  ]),
                ),
              ),
            ),
            // Search bar with back button.
            Positioned(
              left: Sp.s3,
              right: Sp.s3,
              top: MediaQuery.paddingOf(context).top + Sp.s2,
              child: Column(children: [
                Row(children: [
                  roundBtn(Icons.arrow_back, () => context.pop()),
                  const SizedBox(width: Sp.s2),
                  Expanded(
                    child: Material(
                      elevation: 3,
                      borderRadius: BorderRadius.circular(28),
                      color: c.surface,
                      child: TextField(
                        controller: _q,
                        focusNode: _qFocus,
                        textInputAction: TextInputAction.search,
                        decoration: InputDecoration(
                          hintText: ref.tg('mpSearch'),
                          prefixIcon: const Icon(Icons.search),
                          suffixIcon: _searching
                              ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)))
                              : (_q.text.isEmpty ? null : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() {
                                    _q.clear();
                                    _onSearch('');
                                  }))),
                          border: InputBorder.none,
                          enabledBorder: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          filled: false,
                        ),
                        onChanged: _onSearch,
                      ),
                    ),
                  ),
                ]),
                if (_q.text.trim().length >= 2 && (_hits.isNotEmpty || _searched))
                  Container(
                    margin: const EdgeInsets.only(top: Sp.s2),
                    constraints: const BoxConstraints(maxHeight: 320),
                    decoration: BoxDecoration(color: c.surface, borderRadius: Rd.mdR, boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 10)]),
                    clipBehavior: Clip.antiAlias,
                    child: _hits.isEmpty
                        ? Padding(padding: const EdgeInsets.all(Sp.s4), child: Text(ref.t('noT'), style: context.tt.bodyMedium))
                        : ListView.separated(
                            shrinkWrap: true,
                            padding: EdgeInsets.zero,
                            itemCount: _hits.length,
                            separatorBuilder: (_, _) => Divider(height: 1, color: c.border),
                            itemBuilder: (_, i) {
                              final s = _hits[i];
                              return ListTile(
                                leading: Icon(Icons.place_outlined, color: c.textMuted),
                                title: Text(s.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.labelLarge),
                                subtitle: s.subtitle.isEmpty ? null : Text(s.subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall),
                                onTap: () => _pick(s),
                              );
                            },
                          ),
                  ),
                if (_searchFailed) Padding(padding: const EdgeInsets.only(top: Sp.s2), child: MessageBanner(kind: MsgKind.warning, title: ref.t('srchFailT'), body: ref.t('srchFailB'))),
              ]),
            ),
            Positioned(
              right: Sp.s3,
              bottom: Sp.s3,
              child: Material(
                color: c.surface,
                elevation: 3,
                borderRadius: BorderRadius.circular(24),
                child: InkWell(
                  borderRadius: BorderRadius.circular(24),
                  onTap: _locating ? null : _locate,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: Sp.s4, vertical: Sp.s3),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      _locating
                          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                          : Icon(Icons.my_location, size: 18, color: c.primary),
                      const SizedBox(width: Sp.s2),
                      Text(ref.tg('mpLocate'), style: context.tt.labelMedium!.copyWith(color: c.primary)),
                    ]),
                  ),
                ),
              ),
            ),
          ]),
        ),
        // Address card.
        Container(
          padding: EdgeInsets.fromLTRB(Sp.s4, Sp.s4, Sp.s4, Sp.s4 + MediaQuery.paddingOf(context).bottom),
          decoration: BoxDecoration(color: c.surface, borderRadius: const BorderRadius.vertical(top: Radius.circular(Sp.s5)), boxShadow: const [BoxShadow(color: Color(0x290F3D46), blurRadius: 16, offset: Offset(0, -4))]),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (gpsProblem != null) ...[
                MessageBanner(kind: MsgKind.warning, body: ref.tg(gpsProblem == GpsResult.serviceOff ? 'mpGpsOff' : 'mpGpsDenied')),
                TextBtn(
                  label: ref.tg('locOpenSettings'),
                  onPressed: () => gpsProblem == GpsResult.serviceOff ? Geolocator.openLocationSettings() : Geolocator.openAppSettings(),
                ),
              ],
              if (_net) ...[MessageBanner(kind: MsgKind.warning, title: ref.t('netT'), body: ref.t('netB')), const SizedBox(height: Sp.s3)],
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(Icons.location_on, color: c.primary),
                const SizedBox(width: Sp.s2),
                Expanded(
                  child: _resolving
                      ? const Padding(padding: EdgeInsets.symmetric(vertical: Sp.s2), child: Skeleton(height: Sp.s10))
                      : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(_addr.isEmpty ? ref.t('hint') : (_title.isEmpty ? _addr.split(',').first : _title), style: context.tt.titleMedium, maxLines: 1, overflow: TextOverflow.ellipsis),
                          if (_addr.isNotEmpty) Text(_addr, maxLines: 2, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall),
                          if (_me != null && _meAcc > 0) Text(ref.tg('mpAcc', {'a': _meAcc.round()}), style: context.tt.bodySmall),
                        ]),
                ),
              ]),
              if (served != null) ...[
                const SizedBox(height: Sp.s2),
                Row(children: [
                  Icon(served ? Icons.check_circle : Icons.info_outline, size: 16, color: served ? c.success : c.dangerText),
                  const SizedBox(width: Sp.s2),
                  Expanded(child: Text(ref.tg(served ? 'mpServed' : 'mpNotServed', {'p': pin}), style: context.tt.bodySmall!.copyWith(color: served ? c.success : c.dangerText))),
                ]),
              ],
              const SizedBox(height: Sp.s3),
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  flex: 3,
                  child: TextField(controller: _detail, textCapitalization: TextCapitalization.sentences, maxLength: 80, decoration: InputDecoration(labelText: ref.tg('mpDetailL'), counterText: '')),
                ),
                const SizedBox(width: Sp.s3),
                Expanded(
                  flex: 2,
                  child: TextField(
                    controller: _pin,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: InputDecoration(labelText: ref.tg('mpPinL'), counterText: ''),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ]),
              const SizedBox(height: Sp.s3),
              PrimaryButton(label: ref.tg('mpUse'), onPressed: _valid && !_resolving ? _confirm : null),
            ]),
          ),
        ),
      ]),
    );
  }
}
