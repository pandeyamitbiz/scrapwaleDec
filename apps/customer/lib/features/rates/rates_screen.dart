import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';

/// Rates for the active profile: our price in the zone of the customer's default address, or the range across zones until they have one.
class RatesTab extends ConsumerStatefulWidget {
  const RatesTab({super.key});
  @override
  ConsumerState<RatesTab> createState() => _RatesTabState();
}

class _RatesTabState extends ConsumerState<RatesTab> with LoadStateMixin {
  String _q = '';
  final _ctrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    startLoad('rates', load: _load);
  }

  Future<void> _load() {
    final p = ref.read(customerProvider).active;
    final a = ref.read(addressesProvider).where((e) => e.profile == p).firstOrNull;
    return ref.read(catalogProvider.notifier).load(p, pincode: a?.pincode);
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Widget _delta(double d) {
    if (d == 0) return DeltaChip(label: ref.t('rkFlat'), up: false);
    return DeltaChip(
      label: ref.t(d > 0 ? 'rkUp' : 'rkDown', {'n': fmtRate(d.abs())}),
      up: d > 0,
      icon: d > 0 ? LucideIcons.arrowUp : LucideIcons.arrowDown,
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    final c = context.c;
    final q = _q.trim().toLowerCase();
    final rows = ref
        .watch(catalogProvider)
        .of(cs.active)
        .where((s) => q.isEmpty || s.name.toLowerCase().contains(q))
        .toList();
    return Column(
      children: [
        TabHeader(
          title: ref.t('rkT'),
          subtitle: ref
              .watch(addressesProvider)
              .where((e) => e.profile == cs.active)
              .map((e) => e.area)
              .firstOrNull ?? ref.t('rkAny'),
          trailing: const Padding(
            padding: EdgeInsets.only(right: Sp.s2),
            child: ProfileChip(),
          ),
        ),
        Expanded(
          child: loadFailed
              ? SingleChildScrollView(
                  child: ErrorState(titleKey: 'rkErrT', onRetry: retryLoad),
                )
              : customerCity == 'none'
              ? ListView(
                  padding: const EdgeInsets.all(Sp.s4),
                  children: [
                    EmptyCard(
                      icon: LucideIcons.mapPin,
                      title: ref.t('rkCityT'),
                      body: ref.t('rkCityB'),
                    ),
                  ],
                )
              : loading
              ? const Padding(
                  padding: EdgeInsets.all(Sp.s4),
                  child: Column(
                    children: [
                      Skeleton(height: 48),
                      SizedBox(height: Sp.s3),
                      Skeleton(height: 48),
                      SizedBox(height: Sp.s3),
                      Skeleton(height: 48),
                      SizedBox(height: Sp.s3),
                      Skeleton(height: 48),
                    ],
                  ),
                )
              : RefreshList(
                  onRefresh: _load,
                  padding: const EdgeInsets.fromLTRB(
                    Sp.s4,
                    Sp.s2,
                    Sp.s4,
                    Sp.s4,
                  ),
                  children: [
                    LabeledField(
                      label: '',
                      controller: _ctrl,
                      hint: ref.t('rkSearch'),
                      prefixIcon: LucideIcons.search,
                      onChanged: (v) => setState(() => _q = v),
                    ),
                    const SizedBox(height: Sp.s3),
                    if (rows.isEmpty)
                      EmptyCard(
                        icon: LucideIcons.search,
                        title: ref.t('rkNoneT', {'q': _q.trim()}),
                        body: ref.t('rkNoneB'),
                        action: SecondaryButton(
                          label: ref.t('rkClearA'),
                          onPressed: () => setState(() {
                            _q = '';
                            _ctrl.clear();
                          }),
                        ),
                      )
                    else
                      for (final s in rows)
                        Container(
                          constraints: const BoxConstraints(minHeight: Sp.s12),
                          padding: const EdgeInsets.symmetric(vertical: Sp.s2),
                          decoration: BoxDecoration(
                            border: Border(bottom: BorderSide(color: c.border)),
                          ),
                          child: Row(
                            children: [
                              const IconTile(
                                LucideIcons.package,
                                size: 16,
                                box: 28,
                              ),
                              const SizedBox(width: Sp.s3),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      s.name,
                                      style: context.tt.labelMedium,
                                    ),
                                    Text(
                                      '${s.priceText}/${ref.t(unitKey(s.unit))}',
                                      style: context.tt.bodyMedium!.copyWith(
                                        color: c.textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              _delta(s.change),
                            ],
                          ),
                        ),
                    const SizedBox(height: Sp.s4),
                    MessageBanner(
                      kind: MsgKind.info,
                      title: ref.t('rkInfoT'),
                      body: ref.t('rkInfoB'),
                    ),
                  ],
                ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s4),
          child: PrimaryButton(
            label: ref.t('hCta'),
            onPressed: () => context.push('/pickup'),
          ),
        ),
      ],
    );
  }
}
