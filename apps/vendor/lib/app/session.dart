import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/repositories.dart';
import '../data/vendor_data.dart';
import '../features/home/home_screen.dart';
import '../features/rates/rates_screen.dart';
import '../features/trip/trip_screen.dart';

/// Forgets everything held for the signed-in shop, so the next number signed in on this phone never sees it.
void clearSession(WidgetRef ref) {
  ref.read(draftProvider.notifier).reset();
  ref.invalidate(vendorRepoProvider);
  ref.invalidate(profileProvider);
  ref.invalidate(accountProvider);
  ref.invalidate(homeProvider);
  ref.invalidate(ratesProvider);
  ref.invalidate(tripProvider);
}
