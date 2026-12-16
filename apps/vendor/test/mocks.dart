import 'package:flutter_riverpod/misc.dart';
import 'package:vendor_ts/data/account_data.dart';
import 'package:vendor_ts/data/repositories.dart';
import 'package:vendor_ts/data/vendor_data.dart';

/// The app talks to the server; tests run on the in-memory repositories.
List<Override> get mockRepos => [
      authRepoProvider.overrideWithValue(MockAuthRepository()),
      vendorRepoProvider.overrideWith((ref) => MockVendorRepository()),
      ratesRepoProvider.overrideWith((ref) => MockRatesRepository()),
      ordersRepoProvider.overrideWith((ref) => MockOrdersRepository()),
      homeRepoProvider.overrideWith((ref) => MockHomeRepository(ref)),
      shopRepoProvider.overrideWith((ref) => MockShopRepository(ref.watch(vendorRepoProvider), ref.watch(authRepoProvider))),
      billingRepoProvider.overrideWith((ref) => MockBillingRepository(ref.watch(vendorRepoProvider))),
      supportRepoProvider.overrideWith((ref) => MockSupportRepository()),
    ];
