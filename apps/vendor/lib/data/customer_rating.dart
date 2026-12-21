import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth_api.dart';

/// What a vendor is asked about a customer after a pickup. Keys match the server (`CUSTOMER_RATING_PARAMS`); each is scored 1 to 5.
const customerRatingParams = ['behaviour', 'ready', 'accuracy', 'payment', 'access'];

/// What the vendor already gave this customer, or null when they have not rated yet.
class CustomerRating {
  const CustomerRating(this.stars, this.params);
  final int stars;
  final Map<String, int> params;
}

abstract class CustomerRatingRepository {
  Future<CustomerRating?> given(String pickupId);
  Future<CustomerRating> rate(String pickupId, Map<String, int> params, String comment);
}

class ApiCustomerRatingRepository implements CustomerRatingRepository {
  ApiCustomerRatingRepository(this.ref);
  final Ref ref;
  ApiSession get _s => ref.read(apiSessionProvider);

  @override
  Future<CustomerRating?> given(String pickupId) async {
    final r = (await _s.call('GET', '/v1/vendor/pickups/$pickupId'))['customerRating'] as Map<String, dynamic>?;
    return r == null ? null : CustomerRating(r['stars'] as int, {for (final e in (r['params'] as Map).entries) e.key as String: (e.value as num).toInt()});
  }

  @override
  Future<CustomerRating> rate(String pickupId, Map<String, int> params, String comment) async {
    final r = await _s.call('POST', '/v1/vendor/pickups/$pickupId/rate-customer', {'params': params, 'comment': comment.trim()});
    return CustomerRating(r['stars'] as int, params);
  }
}

final customerRatingRepoProvider = Provider<CustomerRatingRepository>((ref) => ApiCustomerRatingRepository(ref));
final customerRatingProvider = FutureProvider.autoDispose.family<CustomerRating?, String>((ref, id) => ref.watch(customerRatingRepoProvider).given(id));
