import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';

/// Privacy policy and terms of use for vendors. Draft text, all mock.
class LegalScreen extends ConsumerWidget {
  const LegalScreen({super.key, required this.privacy});
  final bool privacy;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final p = privacy ? 'pv' : 'tm';
    return FlowScaffold(
      leading: Row(children: [
        BackBtn(onTap: () => context.pop()),
        Text(ref.t(privacy ? 'lgT' : 'lgTT'), style: context.tt.labelLarge),
      ]),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('lgUpd'), style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s3),
        MessageBanner(kind: MsgKind.info, body: ref.t('lgNote')),
        const SizedBox(height: Sp.s4),
        for (var i = 1; i <= 5; i++) ...[
          Text(ref.t('$p${i}h'), style: context.tt.labelLarge),
          const SizedBox(height: Sp.s1),
          Text(ref.t('$p${i}b'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s4),
        ],
      ]),
    );
  }
}
