import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/auth_api.dart';
import 'i18n/strings.dart';

/// What to tell the customer when a request failed, in plain words.
/// No internet and our own trouble get their own text; when the server refused with a reason (a pincode we do not serve,
/// a pickup that can no longer be cancelled...) that reason is shown as it is. [fallbackKey] is used when nothing better is known.
String errorText(WidgetRef ref, Object e, {String fallbackKey = 'errT'}) {
  if (e is! ApiException) return ref.t(fallbackKey);
  if (e.status == 0) return ref.t('errNet');
  if (e.status >= 500) return ref.t('errSrv');
  if (e.status == 401) return ref.t('errSession');
  if (e.status == 429) return ref.t('errBusy');
  if (e.message.isNotEmpty) return e.message;
  return ref.t(fallbackKey);
}
