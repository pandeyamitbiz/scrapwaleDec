import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api_repositories.dart';
import 'models.dart';
import 'charges.dart';
import 'repositories.dart';
import 'vendor_data.dart';

/// Used until the server says how long the window is (5 minutes by default; a Super Admin sets it in the CRM).
const offerSeconds = 300;

class Offer {
  const Offer({required this.id, this.area = '', this.distanceKm, this.estimate = 0, this.items = '', this.industry = false, this.secondsLeft = offerSeconds, this.totalSeconds = offerSeconds, this.sample = false, this.charges = const Charges()});
  final Charges charges; // already taken off the estimate
  final String id, area, items;
  final double? distanceKm;
  final num estimate; // rupees
  final bool industry, sample;
  final int secondsLeft, totalSeconds;
}

class HomeSnapshot {
  const HomeSnapshot({required this.shop, required this.owner, required this.sub, this.online = false, this.active, this.planEnds, this.todayPickups, this.todayPaid, this.rating, this.moreOpen = 0});
  final String shop, owner;
  final SubStatus sub;
  final bool online;
  final Pickup? active; // an accepted job that is still open
  final DateTime? planEnds;
  final int? todayPickups;
  final num? todayPaid;
  final double? rating;

  /// Open pickups beyond [active].
  final int moreOpen;
}

abstract class HomeRepository {
  Future<HomeSnapshot> load();
  Future<void> setOnline(bool online);
  Future<Offer?> offer();
  Future<void> accept(String id);
  Future<void> decline(String id);

  /// How long to wait before asking for an offer: the first time after going online, and after that.
  Duration get firstPoll;
  Duration get poll;

  /// The accepted job by id, to see whether it has moved on.
  Future<Pickup?> pickup(String id);
}

/// The prototype's behaviour: an offer 4 s after going online.
class MockHomeRepository implements HomeRepository {
  MockHomeRepository(this.ref);
  final Ref ref;

  @override
  Duration get firstPoll => const Duration(seconds: 4);
  @override
  Duration get poll => const Duration(seconds: 12);

  @override
  Future<HomeSnapshot> load() async {
    final v = ref.read(vendorRepoProvider);
    final r = await Future.wait([v.shopName(), v.ownerName(), v.subscription()]);
    await Future<void>.delayed(const Duration(milliseconds: 900));
    return HomeSnapshot(shop: r[0] as String, owner: r[1] as String, sub: r[2] as SubStatus, todayPickups: 3, todayPaid: 1240, rating: 4.6);
  }

  @override
  Future<void> setOnline(bool online) async {}
  @override
  Future<Offer?> offer() async => const Offer(id: 'o1', sample: true);
  @override
  Future<void> accept(String id) async {}
  @override
  Future<void> decline(String id) async {}
  @override
  Future<Pickup?> pickup(String id) => ref.read(ordersRepoProvider).pickup(id);
}

final homeRepoProvider = Provider<HomeRepository>((ref) => ApiHomeRepository(ref));
