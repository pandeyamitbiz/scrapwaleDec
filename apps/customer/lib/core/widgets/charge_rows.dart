import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/charges.dart';
import '../../data/models.dart';
import '../i18n/strings.dart';
import 'widgets.dart';

/// The "Pickup fee" line of a bill: Free, or what is taken off, with the other charge under it when there is one.
class ChargeRows extends ConsumerWidget {
  const ChargeRows(this.charges, {super.key});
  final Charges charges;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    children: [
      SumRow(ref.t('smFee'), charges.pickup > 0 ? '− ${rupees(charges.pickup)}' : ref.t('smFree')),
      if (charges.other > 0)
        SumRow(charges.otherLabel.isEmpty ? ref.t('feeOther') : charges.otherLabel, '− ${rupees(charges.other)}'),
    ],
  );
}
