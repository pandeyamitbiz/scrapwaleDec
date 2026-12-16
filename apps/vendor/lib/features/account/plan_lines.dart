import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../data/account_data.dart';
import '../../data/models.dart';
import '../../data/vendor_data.dart';

/// The two lines of the plan card. The server names the plan and says when it ends; the sample data does neither.
(String, String) planLines(WidgetRef ref, AccountInfo a, String sampleName, String sampleNote) {
  final name = a.planName, ends = a.planEnds;
  if (name == null) return (sampleName, sampleNote);
  final state = ref.ta(switch (a.sub) { SubStatus.trial => 'stTrial', SubStatus.active => 'stActive', _ => 'stEnded' });
  return (name, ends == null ? state : ref.ta('planUntil', {'p': state, 'd': fmtDate(ref.watch(langProvider), ends)}));
}
