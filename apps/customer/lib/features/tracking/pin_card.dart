import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';

/// The customer's fixed order PIN, big, with the rule for sharing it.
class PinCard extends ConsumerWidget {
  const PinCard({super.key, required this.pin});
  final String pin;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: SizedBox(
        width: double.infinity,
        child: AppCard(
          child: Column(children: [
            Text(ref.t('pinT'), style: context.tt.labelMedium),
            const SizedBox(height: Sp.s2),
            Semantics(
              label: '${ref.t('pinT')} ${pin.split('').join(' ')}',
              child: Text(pin.split('').join('  '), style: context.tt.headlineMedium!.copyWith(letterSpacing: 4, fontWeight: FontWeight.w700)),
            ),
            const SizedBox(height: Sp.s2),
            Text(ref.t('pinN'), textAlign: TextAlign.center, style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
          ]),
        ),
      ),
    );
  }
}
