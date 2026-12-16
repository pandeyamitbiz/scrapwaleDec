import 'package:flutter_riverpod/misc.dart';
import 'package:vendor_ts/data/account_data.dart';
import 'package:vendor_ts/data/geo_service.dart';
import 'package:vendor_ts/data/location_proof.dart';
import 'package:vendor_ts/data/repositories.dart';
import 'package:vendor_ts/data/vendor_data.dart';

/// The app talks to the server; tests run on the in-memory repositories.
/// A phone that is always at one place with a good signal, unless a test changes it.
class FakeLocation implements LocationSource {
  FakeLocation({this.lat = 28.5, this.lng = 77.0, this.accuracyM = 10, this.result = GpsResult.ok, this.mocked = false});
  double lat, lng, accuracyM;
  GpsResult result;
  bool mocked;
  @override
  Future<(GpsResult, LocationFix?)> fix() async =>
      (result, result == GpsResult.ok ? LocationFix(lat: lat, lng: lng, accuracyM: accuracyM, at: DateTime.now(), mocked: mocked) : null);
}

List<Override> get mockRepos => mockReposAt(FakeLocation());

List<Override> mockReposAt(LocationSource phone, {MockOrdersRepository? orders}) => [
      locationSourceProvider.overrideWithValue(phone),
      authRepoProvider.overrideWithValue(MockAuthRepository()),
      vendorRepoProvider.overrideWith((ref) => MockVendorRepository()),
      ratesRepoProvider.overrideWith((ref) => MockRatesRepository()),
      ordersRepoProvider.overrideWith((ref) => orders ?? MockOrdersRepository()),
      homeRepoProvider.overrideWith((ref) => MockHomeRepository(ref)),
      shopRepoProvider.overrideWith((ref) => MockShopRepository(ref.watch(vendorRepoProvider), ref.watch(authRepoProvider))),
      billingRepoProvider.overrideWith((ref) => MockBillingRepository(ref.watch(vendorRepoProvider))),
      supportRepoProvider.overrideWith((ref) => MockSupportRepository()),
    ];
