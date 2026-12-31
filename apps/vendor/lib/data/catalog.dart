import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n/strings.dart';
import 'models.dart';

/// A titled set of keys for chips and pickers. `title` is an i18n key, or a plain name (tr shows unknown keys as they are).
typedef CatGroup = ({String title, List<String> keys});

class PinOption {
  const PinOption(this.pincode, this.area, this.city, {this.district = '', this.state = ''});
  final String pincode, area, city;

  /// From the India Post library when the city is linked to a district; empty otherwise.
  final String district, state;

  /// Heading for a group of pincodes, like "Gurugram, Haryana".
  String get group => [district.isNotEmpty ? district : city, state].where((e) => e.isNotEmpty).join(', ');
}

/// Pincodes grouped by city (district), in the order they came.
Map<String, List<PinOption>> pinGroups(List<PinOption> pins) {
  final out = <String, List<PinOption>>{};
  for (final p in pins) {
    (out[p.group] ??= []).add(p);
  }
  return out;
}

/// The pincodes in the same city as [home]; all of them while no shop pincode is picked yet.
List<PinOption> sameCity(List<PinOption> pins, String home) {
  final city = pins.where((p) => p.pincode == home).firstOrNull?.city;
  return city == null ? pins : pins.where((p) => p.city == city).toList();
}

/// [picked] without the pincodes outside the city of [home]. The server refuses a vendor in two cities.
Set<String> inCityOf(List<PinOption> pins, String home, Set<String> picked) {
  final ok = {for (final p in sameCity(pins, home)) p.pincode};
  return picked.where(ok.contains).toSet();
}

/// What can be bought. The API fills it from our catalog; the default is the sample one the mocks and tests use.
class Catalog {
  const Catalog({this.server = false, this.names = const {}, required this.categories, required this.items, this.pincodes = const [], this.radiusKm = 5});

  static const sample = Catalog(
    categories: [(title: 'gH', keys: householdCats), (title: 'gI', keys: industryCats)],
    items: [(title: 'gH', keys: householdCats), (title: 'gI', keys: industryCats)],
  );

  /// True when this came from the server: rates at the door are then ours and cannot be edited.
  final bool server;
  final Map<String, String> names; // key -> server name
  final List<CatGroup> categories; // what a shop says it buys
  final List<CatGroup> items; // what is weighed and priced (scrap types)
  final List<PinOption> pincodes;

  /// How far from the shop a customer can be and still ask for a pickup. Set by our team; 5 until the server says.
  final int radiusKm;

  List<String> get categoryKeys => [for (final g in categories) ...g.keys];
  List<String> get itemKeys => [for (final g in items) ...g.keys];
}

class CatalogController extends Notifier<Catalog> {
  @override
  Catalog build() => Catalog.sample;
  void set(Catalog c) => state = c;
}

final catalogProvider = NotifierProvider<CatalogController, Catalog>(CatalogController.new);

extension CatalogX on WidgetRef {
  /// Display name of a category or scrap type.
  String catName(String key) => watch(catalogProvider).names[key] ?? t('c_$key');
}
