import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/item_requests.dart';
import '../../data/vendor_data.dart';

/// Ask for a scrap item that is not on our list. Categories and items always belong to our team, so this only sends a request.
class ItemRequestScreen extends ConsumerStatefulWidget {
  const ItemRequestScreen({super.key});
  @override
  ConsumerState<ItemRequestScreen> createState() => _ItemRequestState();
}

class _ItemRequestState extends ConsumerState<ItemRequestScreen> {
  final _name = TextEditingController(), _note = TextEditingController();
  String? _cat;
  String _unit = 'kg';
  bool _nameErr = false, _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_name.text.trim().length < 2) {
      setState(() => _nameErr = true);
      return;
    }
    setState(() {
      _busy = true;
      _nameErr = false;
    });
    try {
      await ref.read(itemRequestRepoProvider).send(name: _name.text, categoryId: _cat, unit: _unit, note: _note.text);
      if (!mounted) return;
      _name.clear();
      _note.clear();
      ref.invalidate(itemRequestsProvider);
      showToast(context, ref.tw('irSent'));
      setState(() {
        _busy = false;
        _cat = null;
      });
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showToast(context, ref.errText(e));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final cats = ref.watch(catalogProvider).categoryKeys;
    final mine = ref.watch(itemRequestsProvider);

    String statusText(ItemRequest r) => switch (r.status) {
          'Approved' => ref.tw('irApproved', {'i': r.item ?? r.name}),
          'Mapped' => ref.tw('irMapped', {'i': r.item ?? ''}),
          'Rejected' => ref.tw('irRejected'),
          _ => ref.tw('irPending'),
        };
    Color statusColor(ItemRequest r) => switch (r.status) {
          'Approved' || 'Mapped' => c.success,
          'Rejected' => c.dangerText,
          _ => c.textMuted,
        };

    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.tw('irT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.tw('irB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        LabeledField(label: ref.tw('irName'), controller: _name, hint: ref.tw('irNamePh'), maxLength: 80, error: _nameErr ? ref.tw('irNameE') : null, onChanged: (_) => setState(() => _nameErr = false)),
        const SizedBox(height: Sp.s4),
        Text(ref.tw('irUnit'), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        Wrap(spacing: Sp.s2, children: [
          for (final u in const ['kg', 'pc']) ChoiceChipX(label: ref.t(unitKey(u)), selected: _unit == u, onTap: () => setState(() => _unit = u)),
        ]),
        if (cats.isNotEmpty) ...[
          const SizedBox(height: Sp.s4),
          Text(ref.tw('irCat'), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s2),
          Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
            ChoiceChipX(label: ref.tw('irCatAny'), selected: _cat == null, onTap: () => setState(() => _cat = null)),
            for (final k in cats) ChoiceChipX(label: ref.catName(k), selected: _cat == k, onTap: () => setState(() => _cat = k)),
          ]),
        ],
        const SizedBox(height: Sp.s4),
        LabeledField(label: ref.tw('irNote'), controller: _note, minLines: 2, maxLines: 3, maxLength: 300),
        const SizedBox(height: Sp.s4),
        PrimaryButton(label: ref.tw('irSend'), loading: _busy, onPressed: _busy ? null : _send),
        const SizedBox(height: Sp.s6),
        Text(ref.tw('irMine'), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        mine.when(
          loading: () => const Skeleton(height: Sp.s12),
          error: (_, _) => Text(ref.t('errB'), style: context.tt.bodySmall),
          data: (list) => list.isEmpty
              ? Text(ref.tw('irNone'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted))
              : Column(children: [
                  for (final r in list)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: Sp.s3),
                      decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(r.name, style: context.tt.labelMedium),
                        Text(statusText(r), style: context.tt.bodySmall!.copyWith(color: statusColor(r))),
                        if (r.adminNote != null && r.adminNote!.isNotEmpty) Text(r.adminNote!, style: context.tt.bodySmall),
                      ]),
                    ),
                ]),
        ),
      ]),
    );
  }
}
