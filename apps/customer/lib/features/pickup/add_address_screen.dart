import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' as gm;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/geo/geo_service.dart';
import '../../core/errors.dart';
import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';

/// Where the map starts when the phone has no position yet (New Delhi).
const _fallbackCenter = LatLng(28.6139, 77.2090);

/// Tiles come from OpenStreetMap, as in the vendor app. Swap this for a paid tile service before heavy traffic.
/// True when the build was given a Google Maps key (`--dart-define=MAPS_KEY_PRESENT=true`, see android/maps.properties.example).
/// Without it the screen falls back to OpenStreetMap tiles.
const _google = bool.fromEnvironment('MAPS_KEY_PRESENT');

const _tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/// Add a pickup address the way quick-commerce apps do it: a full-screen map with the pin in the middle,
/// a search bar on top, "use my location", and a sheet that names the spot and whether we pick up there.
/// The same sheet then asks only for house number, floor and a landmark: one screen, not two steps.
/// Pops with the saved [Address].
class AddAddressScreen extends ConsumerStatefulWidget {
  const AddAddressScreen({super.key, this.edit});

  /// Set to change a saved address instead of adding one.
  final Address? edit;
  @override
  ConsumerState<AddAddressScreen> createState() => _AddAddressScreenState();
}

class _AddAddressScreenState extends ConsumerState<AddAddressScreen> {
  final _map = MapController();
  gm.GoogleMapController? _gmap;
  bool _programmatic = false;
  LatLng _center = _fallbackCenter;
  bool _mapReady = false;

  /// Where the screen itself put the pin on opening (last known position), as opposed to the customer.
  LatLng? _auto;
  // True once the pin was put somewhere on purpose: dragged, searched or taken from GPS. The first guess at New Delhi is not a choice.
  bool _placed = false;

  // What the pin sits on.
  PlaceHit? _place;
  bool _moving = false, _resolving = true, _net = false, _mapsOff = false;
  Timer? _settle;
  int _seq = 0;

  // Search.
  final _q = TextEditingController();
  final _qFocus = FocusNode();
  Timer? _searchDebounce;
  bool _searching = false;
  List<PlaceHit> _hits = [];
  String _gpsMsg = '';
  bool _locating = false;

  // Details.
  final _house = TextEditingController();
  final _floor = TextEditingController();
  final _landmark = TextEditingController();
  final _pin = TextEditingController();
  final _area = TextEditingController();

  /// What the map last put in these fields. Text that still matches may be replaced when the pin moves; text the customer typed stays.
  String _houseAuto = '', _areaAuto = '';
  LatLng? _areaAt;

  /// The spot `_place` was read for, the spot being read now, and a move asked for before the map was ready.
  LatLng? _resolvedAt, _resolvingAt, _pendingMove;
  gm.LatLng? _cam;

  /// Where the pin was when the pincode in the form was filled in.
  LatLng? _pinAt;
  int _lab = 0;
  bool _houseErr = false, _pinErr = false, _areaErr = false, _saving = false;
  String _failMsg = '';
  String? _pinStatus; // for a typed pincode when the map could not name the place: served | coming_soon | not_served
  String _pinPlace = ''; // area, district and state of a typed pincode, from the India Post library on the server

  @override
  void initState() {
    super.initState();
    final e = widget.edit;
    if (e != null) {
      _house.text = e.house;
      _floor.text = e.floor;
      _landmark.text = e.landmark;
      _pin.text = e.pincode;
      _area.text = areaFromLine(e.line, house: e.house, floor: e.floor, landmark: e.landmark);
      _lab = const ['rpLHome', 'rpLWork', 'rpLOther'].indexWhere((k) => ref.t(k) == e.label).clamp(0, 2);
    }
    if (e != null && e.lat != null && e.lng != null) {
      _center = LatLng(e.lat!, e.lng!);
      _placed = true;
      _pinAt = _areaAt = _center;
      WidgetsBinding.instance.addPostFrameCallback((_) => _resolve(_center));
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => _locate(silent: true));
    }
    // The screen swaps between "map and search" and "details form" while the keyboard is up, so it has to know where the cursor is.
    _qFocus.addListener(() {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _settle?.cancel();
    _searchDebounce?.cancel();
    _q.dispose();
    _qFocus.dispose();
    _house.dispose();
    _floor.dispose();
    _landmark.dispose();
    _pin.dispose();
    _area.dispose();
    _map.dispose();
    _gmap?.dispose();
    super.dispose();
  }

  // ---- map ------------------------------------------------------------
  void _onMove(MapCamera cam, bool byGesture) {
    _center = cam.center;
    if (!_mapReady) return;
    if (byGesture) _placed = true;
    _settle?.cancel();
    if (!_moving) setState(() => _moving = true);
    _settle = Timer(const Duration(milliseconds: 450), () {
      if (!mounted) return;
      setState(() => _moving = false);
      _resolve(_center);
    });
  }

  bool _near(LatLng? a, LatLng b, double metres) => a != null && const Distance().as(LengthUnit.Meter, a, b) < metres;

  Future<void> _resolve(LatLng p) async {
    // Already being read, or the pin came back to (almost) the same spot: no second lookup.
    if (_near(_resolvingAt, p, 8)) return;
    final seq = ++_seq;
    if (_place != null && !_net && _near(_resolvedAt, p, 8)) {
      _resolvingAt = null;
      setState(() => _resolving = false);
      return;
    }
    _resolvingAt = p;
    setState(() {
      _resolving = true;
      _net = false;
    });
    try {
      final r = await ref.read(customerApiProvider).get('places/reverse?lat=${p.latitude}&lng=${p.longitude}');
      if (!mounted || seq != _seq) return;
      final res = r['result'] as Map<String, dynamic>?;
      setState(() {
        _place = res == null ? null : PlaceHit.fromJson(res);
        _resolvedAt = p;
        _resolvingAt = null;
        _resolving = false;
        _dropOldPin(p);
        final pl = _place;
        if (pl != null) {
          if (pl.pincode.isNotEmpty) {
            _pin.text = pl.pincode;
            _pinAt = p;
            _pinErr = false;
            _pinStatus = null;
            _pinPlace = '';
          }
          if (_house.text.isEmpty || _house.text == _houseAuto) {
            _house.text = _houseAuto = pl.house;
            if (pl.house.isNotEmpty) _houseErr = false;
          }
          if (_area.text.isEmpty || _area.text == _areaAuto || (_areaAt != null && !_near(_areaAt, p, 200))) {
            _area.text = _areaAuto = pl.area;
            _areaAt = p;
            if (pl.area.isNotEmpty) _areaErr = false;
          }
        }
      });
    } on ApiException catch (e) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _place = null;
        _resolvingAt = null;
        _resolving = false;
        _dropOldPin(p);
        _mapsOff = e.code == 'maps_off';
        _net = e.status == 0;
      });
    }
  }

  /// The pincode in the form belongs to the spot it was read for. Once the pin is somewhere else it must not be saved with the new spot.
  void _dropOldPin(LatLng p) {
    if (_pinAt == null || const Distance().as(LengthUnit.Meter, _pinAt!, p) < 200) return;
    _pin.clear();
    // What the map wrote for the old spot goes too.
    if (_area.text == _areaAuto) _area.clear();
    if (_house.text == _houseAuto) _house.clear();
    _pinAt = null;
    _pinStatus = null;
    _pinPlace = '';
  }

  void _moveTo(LatLng p, {double zoom = 17}) {
    _center = p;
    _placed = true;
    if (!_mapReady) {
      _pendingMove = p;
    } else if (_google) {
      _programmatic = true;
      _gmap?.animateCamera(gm.CameraUpdate.newLatLngZoom(gm.LatLng(p.latitude, p.longitude), zoom));
    } else {
      _map.move(p, zoom);
    }
    // Read the address straight away instead of after the map has finished gliding there.
    _resolve(p);
  }

  void _onMapReady() {
    _mapReady = true;
    final p = _pendingMove;
    _pendingMove = null;
    if (p != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _moveTo(p);
      });
    }
  }

  // Google Maps camera callbacks: same behaviour as the OSM version (pin sits on the camera centre).
  void _gStart() {
    if (_programmatic) return;
    _placed = true;
    _settle?.cancel();
    if (!_moving) setState(() => _moving = true);
  }

  void _gMove(gm.CameraPosition c) {
    _cam = c.target;
    // While the map glides to a chosen spot the pin's place is that spot, not the points on the way.
    if (!_programmatic) _center = LatLng(c.target.latitude, c.target.longitude);
  }

  void _gIdle() {
    if (_programmatic) {
      _programmatic = false;
      final at = _cam;
      if (at != null && !_near(_center, LatLng(at.latitude, at.longitude), 8)) _center = LatLng(at.latitude, at.longitude);
      _resolve(_center);
      return;
    }
    if (!_moving) return;
    _settle?.cancel();
    setState(() => _moving = false);
    _resolve(_center);
  }

  Widget _googleMap(bool interactive) => gm.GoogleMap(
    initialCameraPosition: gm.CameraPosition(target: gm.LatLng(_center.latitude, _center.longitude), zoom: 17),
    minMaxZoomPreference: const gm.MinMaxZoomPreference(5, 20),
    myLocationEnabled: false,
    myLocationButtonEnabled: false,
    zoomControlsEnabled: false,
    mapToolbarEnabled: false,
    rotateGesturesEnabled: false,
    tiltGesturesEnabled: false,
    scrollGesturesEnabled: interactive,
    zoomGesturesEnabled: interactive,
    onMapCreated: (c) {
      _gmap = c;
      _onMapReady();
    },
    onCameraMoveStarted: _gStart,
    onCameraMove: _gMove,
    onCameraIdle: _gIdle,
  );

  Future<void> _locate({bool silent = false}) async {
    setState(() {
      _locating = true;
      _gpsMsg = '';
    });
    if (silent) {
      // Start from where the phone was last seen, then correct it when GPS answers.
      final last = await lastPosition();
      if (!mounted) return;
      if (last != null && !_placed) {
        _moveTo(last);
        _auto = last;
      }
    }
    final (res, p) = await currentPosition();
    if (!mounted) return;
    setState(() {
      _locating = false;
      if (!silent) {
        _gpsMsg = switch (res) {
          GpsResult.serviceOff => ref.t('adGpsOff'),
          GpsResult.denied || GpsResult.deniedForever => ref.t('adGpsDenied'),
          _ => '',
        };
      }
    });
    // On opening, a late GPS answer must not pull the map away from a spot the customer has chosen meanwhile.
    final chosen = _placed && (_auto == null || !_near(_auto, _center, 8));
    if (p != null && !(silent && chosen)) {
      _moveTo(p);
    } else if (silent && !_placed) {
      // No position: ask for a spot. The map's starting point is not the customer's address, so nothing is filled in from it.
      setState(() => _resolving = false);
    }
  }

  // ---- search ---------------------------------------------------------
  void _onSearch(String v) {
    _searchDebounce?.cancel();
    if (v.trim().length < 3) {
      setState(() {
        _hits = [];
        _searching = false;
      });
      return;
    }
    _searchDebounce = Timer(const Duration(milliseconds: 450), () async {
      setState(() => _searching = true);
      try {
        final r = await ref.read(customerApiProvider).get('places?q=${Uri.encodeQueryComponent(v.trim())}');
        if (!mounted || _q.text.trim() != v.trim()) return;
        setState(() => _hits = [for (final h in (r['results'] as List).cast<Map<String, dynamic>>()) PlaceHit.fromJson(h)]);
      } on ApiException catch (e) {
        if (mounted && e.code == 'maps_off') setState(() => _mapsOff = true);
      } finally {
        if (mounted) setState(() => _searching = false);
      }
    });
  }

  void _pick(PlaceHit h) {
    FocusScope.of(context).unfocus();
    setState(() {
      _hits = [];
      _q.text = h.title;
    });
    _moveTo(h.point);
  }

  // ---- details --------------------------------------------------------
  /// The map's answer counts only while the form still has the map's pincode.
  bool get _servedKnown => _place != null && _place!.pincode.isNotEmpty && _place!.pincode == _pin.text.trim();
  bool? get _served => _servedKnown ? _place!.served : (_pinStatus == null ? null : _pinStatus != 'not_served');

  Future<void> _checkPin(String v) async {
    _pinAt = _center;
    setState(() {
      _pinErr = false;
      _pinStatus = null;
      _pinPlace = '';
    });
    if (v.length != 6) return;
    try {
      final r = await ref.read(apiSessionProvider).send('GET', '/v1/public/pincode/$v?lat=${_center.latitude}&lng=${_center.longitude}');
      if (!mounted || _pin.text != v) return;
      setState(() {
        _pinStatus = r['status'] as String?;
        _pinPlace = _pinStatus == 'not_served'
            ? ''
            : [r['area'], r['district'] ?? r['city'], r['state']].whereType<String>().where((e) => e.isNotEmpty).toSet().join(', ');
      });
    } catch (_) {
      // Saving checks it again on the server.
    }
  }

  String _line() {
    final fl = _floor.text.trim(), lm = _landmark.text.trim();
    final parts = <String>[
      _house.text.trim(),
      if (fl.isNotEmpty) 'Floor $fl',
      if (lm.isNotEmpty) 'Near $lm',
      _area.text.trim(),
    ];
    final s = parts.where((e) => e.isNotEmpty).join(', ');
    return s.length > 200 ? s.substring(0, 200) : s;
  }

  Future<void> _save() async {
    final pin = _pin.text.trim();
    final badPin = !RegExp(r'^[1-9][0-9]{5}$').hasMatch(pin);
    final badHouse = _house.text.trim().isEmpty;
    final badArea = _area.text.trim().length < 3;
    if (!_placed) return;
    if (badPin || badHouse || badArea) {
      setState(() {
        _pinErr = badPin;
        _houseErr = badHouse;
        _areaErr = badArea;
      });
      HapticFeedback.mediumImpact();
      return;
    }
    if (_served == false) return;
    setState(() {
      _saving = true;
      _failMsg = '';
    });
    final cs = ref.read(customerProvider);
    const labs = ['rpLHome', 'rpLWork', 'rpLOther'];
    try {
      final e = widget.edit;
      final a = e != null
          ? await ref.read(addressesProvider.notifier).update(
              e.id,
              label: ref.t(labs[_lab]),
              line: _line(),
              pincode: pin,
              lat: _center.latitude,
              lng: _center.longitude,
              house: _house.text.trim(),
              floor: _floor.text.trim(),
              landmark: _landmark.text.trim(),
            )
          : await ref.read(addressesProvider.notifier).add(
              label: ref.t(labs[_lab]),
              line: _line(),
              pincode: pin,
              profile: cs.active,
              lat: _center.latitude,
              lng: _center.longitude,
              house: _house.text.trim(),
              floor: _floor.text.trim(),
              landmark: _landmark.text.trim(),
            );
      if (!mounted) return;
      hapticOk();
      context.pop(a);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        if (e.code == 'not_served') _pinStatus = 'not_served';
        // Say what the server said (pin too far from the pincode, missing field...) instead of a vague "can't connect".
        _failMsg = e.code == 'not_served'
            ? ''
            : e.status == 0
                ? ref.t('adNet')
                : e.code == 'pin_required'
                    ? ref.t('adPinReq')
                    : errorText(ref, e);
      });
    }
  }

  void _back() => context.goBack();

  // ---- widgets --------------------------------------------------------
  Widget _round(IconData icon, VoidCallback? onTap, {String? label}) {
    final c = context.c;
    return Semantics(
      button: true,
      label: label,
      child: Material(
        color: c.surface,
        shape: const CircleBorder(),
        elevation: 4,
        shadowColor: Colors.black38,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: SizedBox(width: Sp.s12, height: Sp.s12, child: Icon(icon, size: 22, color: c.text)),
        ),
      ),
    );
  }

  /// The pin: tip on the exact centre of the map, lifted while the map moves.
  Widget _pinOverlay(double mapH) {
    final c = context.c;
    const h = 72.0;
    return IgnorePointer(
      child: Stack(
        children: [
          Center(
            child: Container(
              width: 14,
              height: 6,
              decoration: BoxDecoration(color: Colors.black26, borderRadius: BorderRadius.circular(7)),
            ),
          ),
          Center(
            child: AnimatedSlide(
              duration: Motion.base,
              curve: Motion.curve,
              offset: Offset(0, _moving ? -.12 : 0),
              child: Transform.translate(
                offset: const Offset(0, -h / 2),
                child: SizedBox(
                  height: h,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: Sp.s3, vertical: Sp.s1 + 2),
                        decoration: BoxDecoration(color: c.secondary, borderRadius: BorderRadius.circular(Rd.sm)),
                        child: Text(
                          ref.t('adPickup'),
                          style: context.tt.labelSmall!.copyWith(color: Colors.white),
                        ),
                      ),
                      Icon(LucideIcons.mapPin, size: 40, color: c.primary),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _mapView(bool interactive) => _google ? _googleMap(interactive) : FlutterMap(
    mapController: _map,
    options: MapOptions(
      initialCenter: _center,
      initialZoom: 17,
      minZoom: 5,
      maxZoom: 19,
      interactionOptions: InteractionOptions(
        flags: interactive ? InteractiveFlag.all & ~InteractiveFlag.rotate : InteractiveFlag.none,
      ),
      onMapReady: _onMapReady,
      onPositionChanged: _onMove,
    ),
    children: [
      TileLayer(urlTemplate: _tileUrl, userAgentPackageName: 'com.ameetpandey.thescrapwale'),
      const RichAttributionWidget(
        alignment: AttributionAlignment.bottomLeft,
        attributions: [TextSourceAttribution('© OpenStreetMap contributors')],
      ),
    ],
  );

  Widget _searchBar() {
    final c = context.c;
    return Column(
      children: [
        Row(
          children: [
            _round(LucideIcons.arrowLeft, _back, label: ref.t('back')),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Material(
                color: c.surface,
                elevation: 4,
                shadowColor: Colors.black38,
                borderRadius: BorderRadius.circular(Rd.lg),
                child: SizedBox(
                  height: Sp.s12,
                  child: TextField(
                    controller: _q,
                    focusNode: _qFocus,
                    enabled: !_mapsOff,
                    textInputAction: TextInputAction.search,
                    onChanged: _onSearch,
                    style: context.tt.bodyLarge,
                    decoration: InputDecoration(
                      hintText: ref.t(_mapsOff ? 'adSearchOff' : 'adSearch'),
                      hintStyle: context.tt.bodyMedium!.copyWith(color: c.textMuted),
                      prefixIcon: Icon(LucideIcons.search, size: 20, color: c.primary),
                      suffixIcon: _q.text.isEmpty
                          ? null
                          : IconButton(
                              icon: const Icon(LucideIcons.x, size: 18),
                              onPressed: () => setState(() {
                                _q.clear();
                                _hits = [];
                              }),
                            ),
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      disabledBorder: InputBorder.none,
                      filled: false,
                      contentPadding: const EdgeInsets.symmetric(vertical: Sp.s3),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
        if (_searching || _hits.isNotEmpty)
          Container(
            margin: const EdgeInsets.only(top: Sp.s2, left: Sp.s12 + Sp.s3),
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(Rd.lg),
              boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 12, offset: Offset(0, 4))],
            ),
            child: _searching && _hits.isEmpty
                ? const Padding(padding: EdgeInsets.all(Sp.s4), child: Skeleton(height: Sp.s6))
                : Column(
                    children: [
                      for (final h in _hits)
                        InkWell(
                          onTap: () => _pick(h),
                          child: Container(
                            constraints: const BoxConstraints(minHeight: Sp.s12),
                            padding: const EdgeInsets.symmetric(horizontal: Sp.s4, vertical: Sp.s2),
                            child: Row(
                              children: [
                                Icon(LucideIcons.mapPin, size: 18, color: c.textMuted),
                                const SizedBox(width: Sp.s3),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(h.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.labelMedium),
                                      Text(
                                        h.label,
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
          ),
      ],
    );
  }

  /// The bottom sheet on the map: what is under the pin, and the Confirm button.
  Widget _sheet() {
    final c = context.c;
    final p = _place;
    final busy = _moving || _resolving;
    final notServed = !busy && _servedKnown && !p!.served;
    // The pickup spot must come from the map: a place Google named, or a pin the customer moved.
    final canGo = !busy && !notServed && _served != false && _placed;
    final contact = ref.watch(customerProvider).name.trim(), phone = ref.watch(phoneProvider);
    const labs = ['rpLHome', 'rpLWork', 'rpLOther'];
    return Container(
      padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s4, Sp.s4, Sp.s4),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 20, offset: Offset(0, -4))],
      ),
      child: SafeArea(
        top: false,
        child: Column(
         mainAxisSize: MainAxisSize.min,
         children: [
          Flexible(child: SingleChildScrollView(
         keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
         child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (busy)
              Row(
                children: [
                  SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: c.primary)),
                  const SizedBox(width: Sp.s3),
                  Text(ref.t(_moving ? 'adMove' : 'adFinding'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
                ],
              )
            else if (_net)
              Row(
                children: [
                  Icon(LucideIcons.wifiOff, size: 20, color: c.danger),
                  const SizedBox(width: Sp.s3),
                  Expanded(child: Text(ref.t('adNet'), style: context.tt.bodyMedium)),
                  TextBtn(label: ref.t('retry'), onPressed: () => _resolve(_center)),
                ],
              )
            else if (p == null)
              Row(
                children: [
                  Icon(LucideIcons.mapPin, size: 22, color: c.textMuted),
                  const SizedBox(width: Sp.s3),
                  Expanded(child: Text(ref.t(_placed ? 'adNoAddr' : 'adPlace'), style: context.tt.bodyMedium)),
                ],
              )
            else ...[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(LucideIcons.mapPin, size: 22, color: notServed ? c.danger : c.primary),
                  const SizedBox(width: Sp.s3),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(p.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.titleMedium),
                        const SizedBox(height: 2),
                        Text(
                          p.label,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: Sp.s3),
              if (notServed)
                MessageBanner(kind: MsgKind.warning, icon: LucideIcons.mapPin, title: ref.t('adNoSvcT'), body: ref.t('adNoSvcB'))
              else if (p.served && _servedKnown)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: Sp.s3, vertical: Sp.s1 + 2),
                  decoration: BoxDecoration(color: c.successSubtle, borderRadius: BorderRadius.circular(Rd.sm)),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(LucideIcons.circleCheck, size: 16, color: c.success),
                      const SizedBox(width: Sp.s2),
                      Flexible(
                        child: Text(
                          p.servedArea.isEmpty ? ref.t('adServed') : '${ref.t('adServed')} · ${p.servedArea}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.tt.labelMedium!.copyWith(color: c.success),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
            if (!busy && _placed)
              Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: Text(
                  [if (p != null && p.city.isNotEmpty) p.city, '${_center.latitude.toStringAsFixed(5)}, ${_center.longitude.toStringAsFixed(5)}'].join(' · '),
                  style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                ),
              ),
            if (_gpsMsg.isNotEmpty) Padding(padding: const EdgeInsets.only(top: Sp.s2), child: FieldMsg(_gpsMsg)),
            const SizedBox(height: Sp.s3),
            LabeledField(
              label: ref.t('adHouse'),
              controller: _house,
              hint: ref.t('rpFlatPh'),
              action: TextInputAction.next,
              error: _houseErr ? ref.t('adHouseErr') : null,
              onChanged: (_) {
                if (_houseErr) setState(() => _houseErr = false);
              },
            ),
            const SizedBox(height: Sp.s3),
            LabeledField(
              label: ref.t('adArea'),
              controller: _area,
              action: TextInputAction.next,
              error: _areaErr ? ref.t('adAreaErr') : null,
              onChanged: (_) {
                _areaAt = _center;
                if (_areaErr) setState(() => _areaErr = false);
              },
            ),
            const SizedBox(height: Sp.s3),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  flex: 2,
                  child: LabeledField(
                    label: ref.t('rpPin'),
                    controller: _pin,
                    hint: ref.t('rpPinPh'),
                    keyboard: TextInputType.number,
                    action: TextInputAction.next,
                    formatters: [FilteringTextInputFormatter.digitsOnly],
                    maxLength: 6,
                    error: _pinErr ? ref.t('rpPinErr') : null,
                    onChanged: _checkPin,
                  ),
                ),
                const SizedBox(width: Sp.s3),
                Expanded(flex: 2, child: LabeledField(label: ref.t('adFloor'), controller: _floor, action: TextInputAction.next)),
              ],
            ),
            if (_pinPlace.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: Row(
                  children: [
                    Icon(LucideIcons.circleCheck, size: 16, color: c.success),
                    const SizedBox(width: Sp.s2),
                    Expanded(child: Text(_pinPlace, style: context.tt.labelMedium!.copyWith(color: c.success))),
                  ],
                ),
              ),
            if (_pinStatus == 'not_served')
              Padding(
                padding: const EdgeInsets.only(top: Sp.s3),
                child: MessageBanner(kind: MsgKind.warning, icon: LucideIcons.mapPin, title: ref.t('rpFarT'), body: ref.t('rpPinNo')),
              ),
            const SizedBox(height: Sp.s3),
            LabeledField(label: ref.t('adLandmark'), controller: _landmark, action: TextInputAction.done),
            if (contact.isNotEmpty || phone.isNotEmpty) ...[
              const SizedBox(height: Sp.s3),
              Row(
                children: [
                  Icon(LucideIcons.user, size: 18, color: c.textMuted),
                  const SizedBox(width: Sp.s2),
                  Expanded(
                    child: Text(
                      '${ref.t('adContact')}: ${[if (contact.isNotEmpty) contact, if (phone.isNotEmpty) '+91 $phone'].join(' · ')}',
                      style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                    ),
                  ),
                ],
              ),
            ],
            const SizedBox(height: Sp.s3),
            Wrap(
              spacing: Sp.s2,
              runSpacing: Sp.s2,
              children: [
                for (var i = 0; i < labs.length; i++)
                  ChoiceChipX(label: ref.t(labs[i]), selected: _lab == i, onTap: () => setState(() => _lab = i)),
              ],
            ),
          ],
         ),
        )),
          // Outside the scrolling part, so it is always in reach.
          if (_failMsg.isNotEmpty) Padding(padding: const EdgeInsets.only(top: Sp.s3), child: FieldMsg(_failMsg)),
          const SizedBox(height: Sp.s3),
          PrimaryButton(label: ref.t(widget.edit != null ? 'adSaveEdit' : 'rpSaveUse'), loading: _saving, onPressed: canGo ? _save : null),
         ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(langProvider);
    final c = context.c;
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    // While typing in the search box the map and the results get the whole space; while typing in the form the form does.
    // Without this both fought for the little room above the keyboard and the text being typed ended up hidden.
    final searching = keyboard && _qFocus.hasFocus;
    final typingForm = keyboard && !_qFocus.hasFocus;
    return Scaffold(
      backgroundColor: c.bg,
      body: LayoutBuilder(
        builder: (context, box) {
          final maxSheet = typingForm ? box.maxHeight : box.maxHeight * .6;
          return Column(
            children: [
              Expanded(
                child: Visibility(
                  visible: !typingForm,
                  maintainState: true,
                  child: _mapArea(c),
                ),
              ),
              if (!searching) ConstrainedBox(constraints: BoxConstraints(maxHeight: maxSheet), child: _sheet()),
            ],
          );
        },
      ),
    );
  }

  Widget _mapArea(AppColors c) => Stack(
        children: [
          Positioned.fill(child: _mapView(true)),
          Positioned.fill(child: _pinOverlay(0)),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(Sp.s3, Sp.s2, Sp.s3, 0),
              child: _searchBar(),
            ),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: Sp.s3,
            child: Center(
              child: Material(
                color: c.surface,
                elevation: 4,
                shadowColor: Colors.black38,
                borderRadius: BorderRadius.circular(999),
                child: InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: _locating ? null : _locate,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: Sp.s4, vertical: Sp.s3),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _locating
                            ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: c.primary))
                            : Icon(LucideIcons.locateFixed, size: 18, color: c.primary),
                        const SizedBox(width: Sp.s2),
                        Text(ref.t('adLocate'), style: context.tt.labelMedium!.copyWith(color: c.primary)),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      );
}
