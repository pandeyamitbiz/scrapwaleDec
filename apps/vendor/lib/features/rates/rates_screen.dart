import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/vendor_data.dart';

enum RatesPhase { loading, error, idle }

/// Pull to refresh while prices are typed but not saved.
class _SaveFirst implements Exception {
  const _SaveFirst();
}

class RatesState {
  const RatesState({
    this.phase = RatesPhase.loading,
    this.items = const [],
    this.vals = const {},
    this.errs = const {},
    this.saving = false,
    this.justSaved = false,
    this.editing = const {},
  });
  final RatesPhase phase;
  final List<RateItem> items;
  final Map<String, String> vals; // what is typed in each box
  final Map<String, String> errs; // i18n error key per category
  final bool saving, justSaved;

  /// Rows whose price box is open. A price is only editable after the pencil is tapped.
  final Set<String> editing;

  bool get dirty => items.any((i) => (vals[i.cat] ?? '').trim() != _shown(i.price));

  RatesState copyWith({RatesPhase? phase, List<RateItem>? items, Map<String, String>? vals, Map<String, String>? errs, bool? saving, bool? justSaved, Set<String>? editing}) => RatesState(
        phase: phase ?? this.phase,
        items: items ?? this.items,
        vals: vals ?? this.vals,
        errs: errs ?? this.errs,
        saving: saving ?? this.saving,
        justSaved: justSaved ?? this.justSaved,
        editing: editing ?? this.editing,
      );
}

/// What a stored rate looks like in its box. 0 means not set yet.
String _shown(num v) => v == 0 ? '' : fmtQty(v.toDouble());

String? _check(String raw, {bool optional = false}) {
  final v = raw.trim();
  if (optional && v.isEmpty) return null;
  final n = num.tryParse(v);
  if (n == null || n <= 0) return 'rErrReq';
  if (n > 9999) return 'rErrMax';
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
      state = state.copyWith(phase: RatesPhase.idle, items: items, vals: {for (final i in items) i.cat: _shown(i.price)}, errs: const {}, justSaved: false, editing: const {});
    } catch (_) {
      state = state.copyWith(phase: RatesPhase.error);
    }
  }

  /// Pull to refresh: the latest rates, without the loading skeleton. Typed but unsaved prices are kept, so refresh waits for them.
  Future<void> reload() async {
    if (state.dirty) throw const _SaveFirst();
    final items = await ref.read(ratesRepoProvider).rates(ref.read(profileProvider).cats);
    state = state.copyWith(items: items, vals: {for (final i in items) i.cat: _shown(i.price)}, errs: const {}, editing: const {});
  }

  /// The pencil: open this row's price box.
  void startEdit(String cat) => state = state.copyWith(editing: {...state.editing, cat});

  /// The tick: close the box. A price that is wrong stays open so the vendor sees why.
  void finishEdit(String cat) {
    final unset = (state.items.where((i) => i.cat == cat).firstOrNull?.price ?? 1) == 0;
    final m = _check(state.vals[cat] ?? '', optional: ref.read(catalogProvider).server && unset);
    if (m != null) {
      state = state.copyWith(errs: {...state.errs, cat: m});
      return;
    }
    state = state.copyWith(editing: {...state.editing}..remove(cat));
  }

  void edit(String cat, String v) {
    final errs = {...state.errs};
    if (errs.containsKey(cat) && _check(v) == null) errs.remove(cat);
    state = state.copyWith(vals: {...state.vals, cat: v}, errs: errs);
  }

  Object? failure; // why the last save failed

  /// Returns true when saved.
  Future<bool> save() async {
    final errs = <String, String>{};
    final server = ref.read(catalogProvider).server;
    for (final i in state.items) {
      // On the server list an item with no rate yet may stay empty.
      final m = _check(state.vals[i.cat] ?? '', optional: server && i.price == 0);
      if (m != null) errs[i.cat] = m;
    }
    if (errs.isNotEmpty) {
      state = state.copyWith(errs: errs);
      return false;
    }
    state = state.copyWith(saving: true, errs: const {});
    try {
      await ref.read(ratesRepoProvider).save({
        for (final i in state.items)
          i.cat: ?num.tryParse((state.vals[i.cat] ?? '').trim()),
      });
      final items = await ref.read(ratesRepoProvider).rates(state.items.map((e) => e.cat).toList());
      state = state.copyWith(items: items, vals: {for (final i in items) i.cat: _shown(i.price)}, saving: false, justSaved: true, editing: const {});
      return true;
    } catch (e) {
      failure = e;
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

    final server = ref.watch(catalogProvider).server;
    final groups = <String>{for (final i in s.items) ?i.group};
    final household = s.items.where((i) => householdCats.contains(i.cat)).toList();
    final industry = s.items.where((i) => industryCats.contains(i.cat)).toList();

    Widget group(String title, List<RateItem> list) => list.isEmpty
        ? const SizedBox.shrink()
        : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const SizedBox(height: Sp.s6),
            Text(title, style: context.tt.labelMedium),
            for (final i in list) _RateRow(item: i, value: s.vals[i.cat] ?? '', error: s.errs[i.cat], editing: s.editing.contains(i.cat), onChanged: (v) => ctl.edit(i.cat, v), onEdit: () => ctl.startEdit(i.cat), onDone: () => ctl.finishEdit(i.cat)),
          ]);

    return Column(children: [
      Expanded(
        child: RefreshList(onRefresh: () async {
          try {
            await ctl.reload();
          } on _SaveFirst {
            if (context.mounted) showToast(context, ref.tw('rSaveFirst'));
          }
        }, padding: EdgeInsets.zero, children: [
          head(),
          Padding(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              MessageBanner(kind: MsgKind.info, title: ref.t('rInfoT'), body: server ? ref.ta('ratesInfo') : ref.t('rInfoB')),
              if (s.errs.isNotEmpty) ...[const SizedBox(height: Sp.s3), MessageBanner(kind: MsgKind.error, body: ref.t('rFix'))],
              if (server)
                for (final g in groups) group(g, s.items.where((i) => i.group == g).toList())
              else ...[
                group(ref.t('gH'), household),
                group(ref.t('gI'), industry),
              ],
              const SizedBox(height: Sp.s4),
              AppCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(ref.tw('rReqT'), style: context.tt.labelMedium),
                  const SizedBox(height: Sp.s1),
                  Text(ref.tw('rReqB'), style: context.tt.bodySmall),
                  const SizedBox(height: Sp.s2),
                  SecondaryButton(label: ref.tw('rReqGo'), onPressed: () => context.push('/item-request')),
                ]),
              ),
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
                  if (!context.mounted) return;
                  if (ok) {
                    showToast(context, ref.t('rSaved'));
                  } else if (ctl.failure != null) {
                    showToast(context, ref.errText(ctl.failure!));
                  }
                }
              : null,
        ),
      ),
    ]);
  }
}

class _RateRow extends ConsumerStatefulWidget {
  const _RateRow({required this.item, required this.value, required this.error, required this.editing, required this.onChanged, required this.onEdit, required this.onDone});
  final RateItem item;
  final String value;
  final String? error;
  final bool editing;
  final ValueChanged<String> onChanged;
  final VoidCallback onEdit, onDone;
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
    final unit = ref.t(unitKey(unitOf(i.cat)));
    final server = ref.watch(catalogProvider).server;
    final name = ref.catName(i.cat);
    final edited = widget.value.trim() != _shown(i.price);
    final d = i.price - i.prev;

    Widget chip() {
      if (edited) return _Delta(text: ref.t('rEdited'), up: null);
      if (d > 0) return _Delta(text: ref.t('rUp', {'n': fmtQty(d.toDouble())}), up: true);
      if (d < 0) return _Delta(text: ref.t('rDown', {'n': fmtQty(-d.toDouble())}), up: false);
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
              Text(name, style: context.tt.labelMedium),
              Text(
                  server
                      ? (i.areaLow > 0 ? ref.ta('ourRate', {'a': rupees(i.areaLow), 'u': unit}) : ref.ta('noOurRate'))
                      : ref.t('rArea', {'a': i.areaLow, 'b': i.areaHigh, 'u': unit}),
                  style: context.tt.bodySmall),
              const SizedBox(height: Sp.s1),
              if (!server || edited) chip(),
            ]),
          ),
        ),
        const SizedBox(width: Sp.s3),
        if (!widget.editing)
          // Read-only price with a pencil: a stray tap on the row never changes a price.
          Padding(
            padding: const EdgeInsets.only(top: Sp.s1),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Text(i.price == 0 && widget.value.trim().isEmpty ? ref.tw('rNotSet') : '₹ ${widget.value.trim().isEmpty ? _shown(i.price) : widget.value.trim()}',
                  style: context.tt.titleMedium!.copyWith(color: i.price == 0 && widget.value.trim().isEmpty ? c.textMuted : c.text)),
              Text(' / $unit', style: context.tt.bodySmall),
              IconButton(
                tooltip: '${ref.tw('rEditIcon')}: $name',
                icon: const Icon(Icons.edit_outlined),
                constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
                onPressed: widget.onEdit,
              ),
            ]),
          )
        else
          Semantics(
            label: '$name / $unit',
            container: true,
            child: SizedBox(
              width: Sp.s16 * 2 + Sp.s12,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(
                    child: TextField(
                      controller: _c,
                      autofocus: true,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')), LengthLimitingTextInputFormatter(7)],
                      onChanged: widget.onChanged,
                      onSubmitted: (_) => widget.onDone(),
                      style: context.tt.bodyLarge,
                      decoration: InputDecoration(
                        prefixText: '₹ ',
                        prefixStyle: context.tt.bodyLarge!.copyWith(color: c.textMuted),
                        errorText: null,
                        enabledBorder: widget.error != null ? OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.danger)) : null,
                        focusedBorder: widget.error != null ? OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.danger, width: 2)) : null,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: ref.tw('rDoneIcon'),
                    icon: Icon(Icons.check_circle_outline, color: c.primary),
                    constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
                    onPressed: widget.onDone,
                  ),
                ]),
                if (widget.error != null) Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(ref.t(widget.error!), style: context.tt.bodySmall!.copyWith(color: c.dangerText))),
              ]),
            ),
          ),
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
