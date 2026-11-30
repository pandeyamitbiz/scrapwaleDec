import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/vendor_data.dart';

const minReply = 10;

/// What the customer said, what the vendor answered, and the admin's decision once there is one.
class DisputeCard extends ConsumerWidget {
  const DisputeCard({super.key, required this.dispute, required this.canReply, required this.onReply, this.busy = false});
  final Dispute dispute;
  final bool canReply, busy;
  final VoidCallback onReply;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    Widget block(String labelKey, String text, {Color? color}) => Padding(
          padding: const EdgeInsets.only(bottom: Sp.s3),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t(labelKey), style: context.tt.bodySmall!.copyWith(color: color)),
            const SizedBox(height: Sp.s1),
            Text(text, style: context.tt.bodyLarge),
          ]),
        );

    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        block('dsWhy', dispute.comment.isEmpty ? ref.t('ds_${dispute.reason}') : '${ref.t('ds_${dispute.reason}')}\n${dispute.comment}'),
        if (dispute.reply != null) block('dsYours', dispute.reply!) else if (canReply) Text(ref.t('dsNoReply'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
        if (dispute.decision != null) block('dsRes', dispute.decision!, color: c.success),
        if (canReply) ...[
          const SizedBox(height: Sp.s2),
          dispute.reply == null
              ? PrimaryButton(label: ref.t('dsReply'), icon: Icons.reply, loading: busy, onPressed: onReply)
              : SecondaryButton(label: ref.t('dsEdit'), icon: Icons.edit_outlined, onPressed: busy ? null : onReply),
        ],
      ]),
    );
  }
}

/// Sheet for the vendor's reply. Returns the text, or null if dismissed.
Future<String?> showReplySheet(BuildContext context, {String initial = ''}) {
  final c = context.c;
  return showModalBottomSheet<String>(
    context: context,
    backgroundColor: c.surface,
    showDragHandle: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
    builder: (_) => _ReplySheet(initial: initial),
  );
}

class _ReplySheet extends ConsumerStatefulWidget {
  const _ReplySheet({required this.initial});
  final String initial;
  @override
  ConsumerState<_ReplySheet> createState() => _ReplySheetState();
}

class _ReplySheetState extends ConsumerState<_ReplySheet> {
  late final _ctl = TextEditingController(text: widget.initial);
  bool _err = false;

  @override
  void dispose() {
    _ctl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('dsReplyT'), style: context.tt.titleMedium),
        const SizedBox(height: Sp.s2),
        Text(ref.t('dsReplyB'), style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted)),
        const SizedBox(height: Sp.s4),
        LabeledField(
          label: ref.t('dsReplyF'),
          controller: _ctl,
          minLines: 3,
          maxLines: 5,
          maxLength: 500,
          keyboard: TextInputType.multiline,
          help: ref.t('dsReplyH'),
          error: _err ? ref.t('dsReplyE') : null,
          onChanged: (_) {
            if (_err && _ctl.text.trim().length >= minReply) setState(() => _err = false);
          },
        ),
        const SizedBox(height: Sp.s4),
        PrimaryButton(
          label: ref.t('dsSend'),
          onPressed: () {
            if (_ctl.text.trim().length < minReply) {
              setState(() => _err = true);
              return;
            }
            Navigator.pop(context, _ctl.text.trim());
          },
        ),
      ]),
    );
  }
}
