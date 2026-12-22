import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth_api.dart';

/// The support number Settings in the CRM holds. Null when none is set. If the server cannot be
/// reached the number built into the app is used, so the buttons still work offline.
/// Signed-in request, like the rest of the vendor API.
final supportPhoneProvider = FutureProvider.autoDispose<String?>((ref) async {
  try {
    final r = await ref.read(apiSessionProvider).call('GET', '/v1/vendor/support-phone');
    final p = (r['phone'] as String? ?? '').trim();
    return p.isEmpty ? null : '+$p';
  } catch (_) {
    return kSupportFallback;
  }
});

const kSupportFallback = '+91 96958 70960';
