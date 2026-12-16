import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/geo_service.dart';
import '../../data/repositories.dart';

class PickedPlace {
  const PickedPlace(this.addr, this.pincode, this.lat, this.lng);
  final String addr, pincode;
  final double lat, lng;
}

final geoServiceProvider = Provider<GeoService>((ref) => GeoService(backend: (path) => ref.read(apiSessionProvider).call('GET', path)));

/// Real map picker: OpenStreetMap tiles (flutter_map), the pin stays at the centre and the
/// map moves under it. Address and pincode come from Nominatim reverse geocoding, and the
/// vendor can correct the pincode by hand. Needs INTERNET (and location permission for GPS).
class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});
  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  static const _defaultCenter = LatLng(28.6139, 77.2090);

  final _map = MapController();
  final _q = TextEditingController();
  final _pin = TextEditingController();
  Timer? _revDebounce, _searchDebounce;
  late LatLng _center;
  String _addr = '';
  bool _locating = false, _resolving = false, _gpsOff = false, _net = false, _searchFailed = false;
  List<GeoPlace> _hits = [];
  bool _searched = false;
  int _revSeq = 0, _searchSeq = 0;

  @override
  void initState() {
    super.initState();
    final d = ref.read(draftProvider);
    _center = d.lat != 0 || d.lng != 0 ? LatLng(d.lat, d.lng) : _defaultCenter;
    _addr = d.addr;
    _pin.text = d.pincode;
    if (d.addr.isEmpty) WidgetsBinding.instance.addPostFrameCallback((_) => _resolve(_center));
  }

  @override
  void dispose() {
    _revDebounce?.cancel();
    _searchDebounce?.cancel();
    _q.dispose();
    _pin.dispose();
    _map.dispose();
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
    _revDebounce?.cancel();
    _revDebounce = Timer(const Duration(milliseconds: 700), () => _resolve(_center));
  }

  void _onSearch(String v) {
    _searchDebounce?.cancel();
    final s = v.trim();
    final seq = ++_searchSeq;
    if (s.length < 3) {
      setState(() {
        _hits = [];
        _searched = false;
        _searchFailed = false;
      });
      return;
    }
    _searchDebounce = Timer(const Duration(milliseconds: 800), () async {
      try {
        final r = await ref.read(geoServiceProvider).search(s);
        if (!mounted || seq != _searchSeq) return;
        setState(() {
          _hits = r;
          _searched = true;
          _searchFailed = false;
        });
      } catch (_) {
        if (!mounted || seq != _searchSeq) return;
        setState(() {
          _hits = [];
          _searched = false;
          _searchFailed = true;
        });
      }
    });
  }

  void _pick(GeoPlace g) {
    FocusScope.of(context).unfocus();
    _searchDebounce?.cancel();
    _searchSeq++;
    _map.move(g.point, 17);
    setState(() {
      _center = g.point;
      _addr = g.addr;
      _pin.text = g.pincode;
      _q.text = g.addr.split(',').first;
      _hits = [];
      _searched = false;
    });
  }

  Future<void> _gps() async {
    setState(() {
      _locating = true;
      _gpsOff = false;
    });
    final (res, p) = await ref.read(geoServiceProvider).currentPosition();
    if (!mounted) return;
    setState(() {
      _locating = false;
      _gpsOff = res != GpsResult.ok;
    });
    if (p != null) {
      _map.move(p, 17);
      _center = p;
      _resolve(p);
    }
  }

  bool get _valid => _addr.isNotEmpty && RegExp(r'^\d{6}$').hasMatch(_pin.text);

  void _confirm() {
    final place = PickedPlace(_addr, _pin.text, _center.latitude, _center.longitude);
    ref.read(draftProvider.notifier).update((s) => s.copyWith(addr: place.addr, pincode: place.pincode, lat: place.lat, lng: place.lng));
    context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(children: [
          SizedBox(
            height: Sp.s12 + Sp.s2,
            child: Row(children: [
              BackBtn(onTap: () => context.pop()),
              Text(ref.t('map'), style: context.tt.labelLarge),
            ]),
          ),
          Expanded(
            child: Stack(children: [
              Positioned.fill(
                child: FlutterMap(
                  mapController: _map,
                  options: MapOptions(
                    initialCenter: _center,
                    initialZoom: 16,
                    minZoom: 4,
                    maxZoom: 19,
                    interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
                    onPositionChanged: _onMove,
                    onTap: (_, _) => FocusScope.of(context).unfocus(),
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'com.ameetpandey.thescrapwalevendor',
                    ),
                    const RichAttributionWidget(attributions: [TextSourceAttribution('© OpenStreetMap contributors')]),
                  ],
                ),
              ),
              // Pin tip sits on the exact centre of the map.
              Center(child: IgnorePointer(child: Padding(padding: const EdgeInsets.only(bottom: 48), child: Icon(Icons.place, size: 48, color: c.primary)))),
              Positioned(
                left: Sp.s4,
                right: Sp.s4,
                top: Sp.s3,
                child: Column(children: [
                  TextField(
                    controller: _q,
                    decoration: InputDecoration(hintText: ref.t('srch'), prefixIcon: const Icon(Icons.search), filled: true, fillColor: c.surface),
                    onChanged: _onSearch,
                  ),
                  if (_q.text.trim().length >= 3 && (_hits.isNotEmpty || _searched))
                    Container(
                      margin: const EdgeInsets.only(top: Sp.s2),
                      constraints: const BoxConstraints(maxHeight: 260),
                      decoration: BoxDecoration(color: c.surface, borderRadius: Rd.mdR, border: Border.all(color: c.border)),
                      child: _hits.isEmpty
                          ? Padding(padding: const EdgeInsets.all(Sp.s4), child: Text(ref.t('noT'), style: context.tt.bodyMedium))
                          : ListView(
                              shrinkWrap: true,
                              padding: EdgeInsets.zero,
                              children: [
                                for (final g in _hits)
                                  ListTile(
                                    dense: true,
                                    leading: const Icon(Icons.place_outlined, size: 16),
                                    title: Text(g.addr, maxLines: 2, overflow: TextOverflow.ellipsis, style: context.tt.bodyMedium),
                                    onTap: () => _pick(g),
                                  ),
                              ],
                            ),
                    ),
                ]),
              ),
              Positioned(left: Sp.s4, bottom: Sp.s4, child: ChoiceChipX(label: ref.t('cur'), selected: true, onTap: _gps)),
              if (_locating)
                Positioned.fill(
                  child: Container(
                    color: c.scrim,
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      const CircularProgressIndicator(color: Colors.white),
                      const SizedBox(height: Sp.s3),
                      Text(ref.t('finding'), style: context.tt.labelMedium!.copyWith(color: Colors.white)),
                    ]),
                  ),
                ),
            ]),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s4),
            decoration: BoxDecoration(color: c.surface, boxShadow: const [BoxShadow(color: Color(0x1F0F3D46), blurRadius: 16, offset: Offset(0, -4))]),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (_gpsOff) ...[MessageBanner(kind: MsgKind.warning, title: ref.t('offT'), body: ref.t('offB')), const SizedBox(height: Sp.s3)],
              if (_searchFailed) ...[MessageBanner(kind: MsgKind.warning, title: ref.t('srchFailT'), body: ref.t('srchFailB')), const SizedBox(height: Sp.s3)],
              if (_net) ...[MessageBanner(kind: MsgKind.warning, title: ref.t('netT'), body: ref.t('netB')), const SizedBox(height: Sp.s3)],
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const IconTile(Icons.place_outlined, size: 16),
                const SizedBox(width: Sp.s3),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(_resolving ? ref.t('finding') : (_addr.isEmpty ? ref.t('hint') : _addr), maxLines: 3, overflow: TextOverflow.ellipsis, style: context.tt.bodyMedium),
                    Text(ref.t('ll', {'a': _center.latitude.toStringAsFixed(4), 'b': _center.longitude.toStringAsFixed(4)}), style: context.tt.bodySmall),
                  ]),
                ),
              ]),
              const SizedBox(height: Sp.s3),
              TextField(
                controller: _pin,
                keyboardType: TextInputType.number,
                maxLength: 6,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: InputDecoration(labelText: ref.t('pinL'), hintText: ref.t('pinPh'), counterText: ''),
                onChanged: (_) => setState(() {}),
              ),
              Padding(padding: const EdgeInsets.symmetric(vertical: Sp.s2), child: Text(ref.t('hint'), style: context.tt.bodySmall)),
              PrimaryButton(label: ref.t('conf'), onPressed: _valid && !_resolving ? _confirm : null),
            ]),
          ),
        ]),
      ),
    );
  }
}
