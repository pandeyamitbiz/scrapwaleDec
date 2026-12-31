import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/errors.dart';
import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/repositories.dart';
import '../pickup/slots.dart';
import 'orders_screen.dart';

/// Prototype `SC.cresch`: choose a new day and slot, up to 2 hours before pickup.
class RescheduleScreen extends ConsumerStatefulWidget {
  const RescheduleScreen({super.key, required this.orderId});
  final String orderId;
  @override
  ConsumerState<RescheduleScreen> createState() => _RescheduleScreenState();
}

class _RescheduleScreenState extends ConsumerState<RescheduleScreen>
    with LoadStateMixin {
  bool _saving = false, _fail = false;
  String _failWhy = '';
  int _day = -1, _slot = -1;
  String _err = '';

  @override
  void initState() {
    super.initState();
    startLoad('reschedule');
  }

  Future<void> _go() async {
    if (_day < 0 || _slot < 0) {
      setState(() => _err = 'none');
      return;
    }
    final o = ref
        .read(ordersProvider)
        .where((e) => e.id == widget.orderId)
        .firstOrNull;
    final txt = '${dayFull(ref, _day)}, ${slotLabel(ref, _slot)}';
    if (o != null && o.slot == txt) {
      setState(() => _err = 'same');
      return;
    }
    setState(() {
      _saving = true;
      _err = '';
      _fail = false;
    });
    try {
      await ref
          .read(ordersProvider.notifier)
          .reschedule(widget.orderId, txt, slotStart(_day, _slot));
    } catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _fail = true;
          _failWhy = errorText(ref, e, fallbackKey: 'rsFailB');
        });
      }
      return;
    }
    if (!mounted) return;
    showToast(context, ref.t('rsDone'));
    context.goBack();
  }

  @override
  Widget build(BuildContext context) {
    final o = ref
        .watch(ordersProvider)
        .where((e) => e.id == widget.orderId)
        .firstOrNull;
    final bar = Row(
      children: [
        BackBtn(onTap: () => context.goBack()),
        Text(ref.t('rsT'), style: context.tt.labelLarge),
      ],
    );
    if (loadFailed) {
      return FlowScaffold(
        leading: bar,
        body: ErrorState(titleKey: 'rsErrT', onRetry: retryLoad, pad: false),
      );
    }
    if (loading || o == null) {
      return FlowScaffold(
        leading: bar,
        body: const Column(
          children: [
            Skeleton(height: Sp.s16),
            SizedBox(height: Sp.s4),
            Skeleton(height: Sp.s10),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16 * 2),
          ],
        ),
      );
    }
    final em = _err == 'same'
        ? ref.t('rsSame')
        : (_err == 'none' ? ref.t('rsNone') : '');
    Widget chips(List<Widget> w) => Padding(
      padding: const EdgeInsets.only(top: Sp.s2),
      child: Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: w),
    );
    return FlowScaffold(
      leading: bar,
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          PrimaryButton(
            label: ref.t('rsConfirm'),
            loading: _saving,
            onPressed: _go,
          ),
          Center(
            child: TextBtn(
              label: ref.t('rsCancel'),
              danger: true,
              onPressed: () => showCancelSheet(
                context,
                ref,
                o,
                onCancelled: () => context.goBack(),
              ),
            ),
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: Sp.s3),
            child: AppCard(
              child: Column(
                children: [
                  SumRow(
                    ref.t('rsNow'),
                    whenLabel(ref, o),
                    vStyle: context.tt.labelMedium,
                  ),
                  SumRow(
                    ref.t('dWhere'),
                    '${o.address.label}, ${o.address.line}',
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s4),
            child: Text(ref.t('rsDay'), style: context.tt.labelMedium),
          ),
          chips([
            for (var i = 0; i < 5; i++)
              Opacity(
                opacity: 1,
                child: ChoiceChipX(
                  label: '${dayLabel(ref, i)} · ${dayOfMonth(i)}',
                  selected: _day == i,
                  onTap: () {
                    setState(() {
                      _day = i;
                      if (_slot >= 0 && slotTooSoon(i, _slot)) _slot = -1;
                      _err = '';
                      _fail = false;
                    });
                  },
                ),
              ),
          ]),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s4),
            child: Text(ref.t('rsSlot'), style: context.tt.labelMedium),
          ),
          chips([
            for (var i = 0; i < 5; i++)
              Opacity(
                opacity: _day >= 0 && slotTooSoon(_day, i) ? .5 : 1,
                child: ChoiceChipX(
                  label:
                      '${slotLabel(ref, i)}${_day >= 0 && slotTooSoon(_day, i) ? ' · ${ref.t('rsLate')}' : ''}',
                  selected: _slot == i,
                  onTap: () {
                    if (_day >= 0 && slotTooSoon(_day, i)) return;
                    setState(() {
                      _slot = i;
                      _err = '';
                      _fail = false;
                    });
                  },
                ),
              ),
          ]),
          if (em.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: FieldMsg(em),
            ),
          Padding(
            padding: EdgeInsets.only(top: _fail ? Sp.s3 : Sp.s4),
            child: _fail
                ? MessageBanner(
                    kind: MsgKind.error,
                    title: ref.t('rsFailT'),
                    body: _failWhy.isEmpty ? ref.t('rsFailB') : _failWhy,
                  )
                : MessageBanner(
                    kind: MsgKind.info,
                    body: '${ref.t('rsRule')} ${ref.t('rsNote')}',
                  ),
          ),
          const SizedBox(height: 0),
        ],
      ),
    );
  }
}
