import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/vendor_data.dart';

enum RatesPhase { loading, error, idle }

class RatesState {
  const RatesState({
    this.phase = RatesPhase.loading,
    this.items = const [],
    this.vals = const {},
    this.errs = const {},
    this.saving = false,
    this.justSaved = false,
  });
  final RatesPhase phase;
  final List<RateItem> items;
  final Map<String, String> vals; // what is typed in each box
  final Map<String, String> errs; // i18n error key per category
  final bool saving, justSaved;

  bool get dirty => items.any((i) => (vals[i.cat] ?? '').trim() != '${i.price}');

  RatesState copyWith({RatesPhase? phase, List<RateItem>? items, Map<String, String>? vals, Map<String, String>? errs, bool? saving, bool? justSaved}) => RatesState(
        phase: phase ?? this.phase,
        items: items ?? this.items,
        vals: vals ?? this.vals,
        errs: errs ?? this.errs,
        saving: saving ?? this.saving,
        justSaved: justSaved ?? this.justSaved,
      );
}

String? _check(String raw) {
  final v = raw.trim();
  if (v.isEmpty || int.tryParse(v) == null || int.parse(v) <= 0) return 'rErrReq';
  if (int.parse(v) > 9999) return 'rErrMax';
  return null;
}

class RatesController extends Notifier<RatesState> {
  @override
  RatesState build() {
    // Reload if the vendor changes which scrap types they buy.
    ref.listen(profileProvider.select((p) => p.cats), (_, _) => load());
    Future.microtask(load);
    return const RatesState();
  }

  Future<void> load() async {
    state = state.copyWith(phase: RatesPhase.loading, errs: const {});
    try {
      final cats = ref.read(profileProvider).cats;
      final items = await ref.read(ratesRepoProvider).rates(cats);
      state = state.copyWith(phase: RatesPhase.idle, items: items, vals: {for (final i in items) i.cat: '${i.price}'}, errs: const {}, justSaved: false);
    } catch (_) {
      state = state.copyWith(phase: RatesPhase.error);
    }
  }

  void edit(String cat, String v) {
    final errs = {...state.errs};
    if (errs.containsKey(cat) && _check(v) == null) errs.remove(cat);
    state = state.copyWith(vals: {...state.vals, cat: v}, errs: errs);
  }

  /// Returns true when saved.
  Future<bool> save() async {
    final errs = <String, String>{};
    for (final i in state.items) {
      final m = _check(state.vals[i.cat] ?? '');
      if (m != null) errs[i.cat] = m;
    }
    if (errs.isNotEmpty) {
      state = state.copyWith(errs: errs);
      return false;
    }
    state = state.copyWith(saving: true, errs: const {});
    try {
      await ref.read(ratesRepoProvider).save({for (final i in state.items) i.cat: int.parse(state.vals[i.cat]!.trim())});
      final items = await ref.read(ratesRepoProvider).rates(state.items.map((e) => e.cat).toList());
      state = state.copyWith(items: items, vals: {for (final i in items) i.cat: '${i.price}'}, saving: false, justSaved: true);
      return true;
    } catch (_) {
      state = state.copyWith(saving: false);
      return false;
    }
  }
}

final ratesProvider = NotifierProvider<RatesController, RatesState>(RatesController.new);

class RatesScreen extends ConsumerWidget {
  const RatesScreen({super.key, required this.onOpenAccount});

  /// Empty state action: scrap types are managed in Account.
  final VoidCallback onOpenAccount;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(ratesProvider);
    final ctl = ref.read(ratesProvider.notifier);
    final cats = ref.watch(profileProvider).cats;

    Widget head() => Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s2),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('rT'), style: context.tt.titleMedium),
            Text(ref.t('rSub'), style: context.tt.bodySmall),
          ]),
        );

    if (s.phase == RatesPhase.loading) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head(),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [
            const Skeleton(height: Sp.s16),
            for (var i = 0; i < 5; i++) ...[const SizedBox(height: Sp.s3), const Skeleton(height: Sp.s12)],
          ]),
        ),
      ]);
    }
    if (s.phase == RatesPhase.error) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head(),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [
            MessageBanner(kind: MsgKind.error, title: ref.t('rErrT'), body: ref.t('errB')),
            const SizedBox(height: Sp.s4),
            PrimaryButton(label: ref.t('retry'), onPressed: ctl.load),
          ]),
        ),
      ]);
    }
    if (cats.isEmpty) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head(),
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: AppCard(
            padding: const EdgeInsets.all(Sp.s6),
            child: Column(children: [
              BigTile(icon: Icons.inventory_2_outlined, kind: 'wait'),
              const SizedBox(height: Sp.s3),
              Text(ref.t('rEmptyT'), style: context.tt.titleMedium, textAlign: TextAlign.center),
              const SizedBox(height: Sp.s1),
              Text(ref.t('rEmptyB'), style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted), textAlign: TextAlign.center),
              const SizedBox(height: Sp.s4),
              PrimaryButton(label: ref.t('rEmptyA'), onPressed: onOpenAccount),
            ]),
          ),
        ),
      ]);
    }

    final household = s.items.where((i) => householdCats.contains(i.cat)).toList();
    final industry = s.items.where((i) => industryCats.contains(i.cat)).toList();

    Widget group(String titleKey, List<RateItem> list) => list.isEmpty
        ? const SizedBox.shrink()
        : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const SizedBox(height: Sp.s6),
            Text(ref.t(titleKey), style: context.tt.labelMedium),
            for (final i in list) _RateRow(item: i, value: s.vals[i.cat] ?? '', error: s.errs[i.cat], onChanged: (v) => ctl.edit(i.cat, v)),
          ]);

    return Column(children: [
      Expanded(
        child: ListView(padding: EdgeInsets.zero, children: [
          head(),
          Padding(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              MessageBanner(kind: MsgKind.info, title: ref.t('rInfoT'), body: ref.t('rInfoB')),
              if (s.errs.isNotEmpty) ...[const SizedBox(height: Sp.s3), MessageBanner(kind: MsgKind.error, body: ref.t('rFix'))],
              group('gH', household),
              group('gI', industry),
              const SizedBox(height: Sp.s4),
              Text(ref.t('rUpd', {'w': ref.t(s.justSaved ? 'rNow' : 'rEarlier')}), style: context.tt.bodySmall),
            ]),
          ),
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s3),
        child: PrimaryButton(
          label: ref.t('rSave'),
          loading: s.saving,
          onPressed: s.dirty && !s.saving
              ? () async {
                  final ok = await ctl.save();
                  if (ok && context.mounted) showToast(context, ref.t('rSaved'));
                }
              : null,
        ),
      ),
    ]);
  }
}

class _RateRow extends ConsumerStatefulWidget {
  const _RateRow({required this.item, required this.value, required this.error, required this.onChanged});
  final RateItem item;
  final String value;
  final String? error;
  final ValueChanged<String> onChanged;
  @override
  ConsumerState<_RateRow> createState() => _RateRowState();
}

class _RateRowState extends ConsumerState<_RateRow> {
  late final TextEditingController _c = TextEditingController(text: widget.value);

  @override
  void didUpdateWidget(_RateRow old) {
    super.didUpdateWidget(old);
    // After a save or reload the stored value can differ from what is typed.
    if (widget.value != _c.text) _c.text = widget.value;
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final i = widget.item;
    final unit = ref.t(i.perPiece ? 'uPc' : 'uKg');
    final edited = widget.value.trim() != '${i.price}';
    final d = i.price - i.prev;

    Widget chip() {
      if (edited) return _Delta(text: ref.t('rEdited'), up: null);
      if (d > 0) return _Delta(text: ref.t('rUp', {'n': d}), up: true);
      if (d < 0) return _Delta(text: ref.t('rDown', {'n': -d}), up: false);
      return _Delta(text: ref.t('rFlat'), up: null);
    }

    return Container(
      padding: const EdgeInsets.symmetric(vertical: Sp.s3),
      decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Padding(padding: EdgeInsets.only(top: Sp.s3), child: IconTile(Icons.inventory_2_outlined, size: 16)),
        const SizedBox(width: Sp.s3),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ref.t('c_${i.cat}'), style: context.tt.labelMedium),
              Text(ref.t('rArea', {'a': i.areaLow, 'b': i.areaHigh, 'u': unit}), style: context.tt.bodySmall),
              const SizedBox(height: Sp.s1),
              chip(),
            ]),
          ),
        ),
        const SizedBox(width: Sp.s3),
        Semantics(
          label: '${ref.t('c_${i.cat}')} / $unit',
          container: true,
          child: SizedBox(
          width: Sp.s16 * 2,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            TextField(
              controller: _c,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(5)],
              onChanged: widget.onChanged,
              style: context.tt.bodyLarge,
              decoration: InputDecoration(
                prefixText: '₹ ',
                prefixStyle: context.tt.bodyLarge!.copyWith(color: c.textMuted),
                errorText: null,
                enabledBorder: widget.error != null ? OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.danger)) : null,
                focusedBorder: widget.error != null ? OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.danger, width: 2)) : null,
              ),
            ),
            if (widget.error != null) Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(ref.t(widget.error!), style: context.tt.bodySmall!.copyWith(color: c.dangerText))),
          ]),
        )),
      ]),
    );
  }
}

class _Delta extends StatelessWidget {
  const _Delta({required this.text, required this.up});
  final String text;
  final bool? up; // true up, false down, null neutral
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final color = up == true ? c.success : c.textMuted;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      if (up != null) Icon(up! ? Icons.arrow_upward : Icons.arrow_downward, size: 16, color: color),
      Text(text, style: context.tt.bodySmall!.copyWith(color: color, fontWeight: FontWeight.w500)),
    ]);
  }
}
