import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';
import 'slots.dart';

enum _Step { scrap, addr, when, rev, gate }

/// Prototype `customer-pickup.js`: four steps (scrap, address, time, review) and the Industry KYC gate.
class PickupScreen extends ConsumerStatefulWidget {
  const PickupScreen({super.key});
  @override
  ConsumerState<PickupScreen> createState() => _PickupScreenState();
}

class _PickupScreenState extends ConsumerState<PickupScreen> {
  _Step _step = _Step.scrap;
  bool _loading = true;
  String _err = '';
  final Map<String, int> _qty = {};
  final Map<String, TextEditingController> _ctrls = {};
  String? _addrId;
  bool _sched = false;
  int _day = 0, _slot = -1;
  String _cs = 'none'; // none | checking | ok | bad | exp
  final _code = TextEditingController();
  bool _placing = false, _fail = false;

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void dispose() {
    for (final c in _ctrls.values) {
      c.dispose();
    }
    _code.dispose();
    super.dispose();
  }

  bool get _ind => ref.read(customerProvider).active == Profile.industry;

  void _start() {
    final cs = ref.read(customerProvider);
    if (cs.active == Profile.industry && cs.kyc != KycStatus.approved) {
      _step = _Step.gate;
      _loading = false;
      return;
    }
    _step = _Step.scrap;
    _loading = true;
    final list = ref
        .read(addressesProvider)
        .where((a) => a.profile == cs.active)
        .toList();
    _addrId = list.isEmpty ? null : list.first.id;
    Future<void>.delayed(const Duration(milliseconds: 900), () {
      if (mounted) setState(() => _loading = false);
    });
  }

  // ---- derived numbers -------------------------------------------------
  List<ScrapType> get _types => scrapTypes
      .where((s) => s.profile == ref.read(customerProvider).active)
      .toList();
  int _amt(ScrapType s) => ((s.low + s.high) / 2 * (_qty[s.id] ?? 0)).round();
  List<ScrapType> get _picked =>
      _types.where((s) => _qty.containsKey(s.id)).toList();
  int get _sub => _picked.fold(0, (a, s) => a + _amt(s));
  bool get _fresh =>
      !_ind &&
      !ref.read(ordersProvider).any((o) => o.profile == Profile.household);
  int get _bonus => _fresh ? 50 : 0;
  int get _cpn => _cs == 'ok' ? (_ind ? 200 : 25) : 0;
  int get _tot => _sub + _bonus + _cpn;

  int _stepSize(ScrapType s) => s.piece ? 1 : (_ind ? 10 : 1);
  int _def(ScrapType s) => s.piece ? (_ind ? 10 : 2) : (_ind ? 100 : 5);

  String _dayL(int i) => dayLabel(ref, i);
  String _dayFull(int i) => dayFull(ref, i);
  String _slotL(int i) => slotLabel(ref, i);
  String _whenTxt() =>
      _sched ? '${_dayFull(_day)}, ${_slotL(_slot)}' : ref.t('rpNow');
  String _qtyU(ScrapType s, int q) =>
      '$q ${ref.t(s.piece ? 'rpUnitPc' : 'rpUnitKg')}';

  TextEditingController _ctrl(String k) => _ctrls.putIfAbsent(
    k,
    () => TextEditingController(
      text: _qty[k] == null || _qty[k] == 0 ? '' : '${_qty[k]}',
    ),
  );

  // ---- navigation ------------------------------------------------------
  void _back() {
    setState(() {
      _err = '';
      switch (_step) {
        case _Step.scrap || _Step.gate:
          context.pop();
        case _Step.addr:
          _step = _Step.scrap;
        case _Step.when:
          _step = _Step.addr;
        case _Step.rev:
          _step = _Step.when;
      }
    });
  }

  void _go() {
    final addrs = ref.read(addressesProvider);
    setState(() {
      switch (_step) {
        case _Step.scrap:
          if (_qty.isEmpty) {
            _err = 'none';
          } else if (_qty.values.any((q) => q < 1)) {
            _err = 'qty';
          } else {
            _err = '';
            _step = _Step.addr;
          }
        case _Step.addr:
          if (_addrId == null || !addrs.any((a) => a.id == _addrId)) {
            _err = 'addr';
          } else {
            _err = '';
            _step = _Step.when;
          }
        case _Step.when:
          if (_sched && _slot < 0) {
            _err = 'slot';
          } else {
            _err = '';
            _step = _Step.rev;
          }
        default:
      }
    });
    if (_err.isNotEmpty) HapticFeedback.mediumImpact();
  }

  Future<void> _newAddress() async {
    final a = await context.push<Address>('/add-address');
    if (a != null && mounted) {
      setState(() {
        _addrId = a.id;
        _err = '';
      });
    }
  }

  Future<void> _place() async {
    setState(() {
      _placing = true;
      _fail = false;
    });
    final cs = ref.read(customerProvider);
    final addr = ref.read(addressesProvider).firstWhere((a) => a.id == _addrId);
    Order placed;
    try {
      placed = await ref
          .read(ordersProvider.notifier)
          .place(
            profile: cs.active,
            lines: [
              for (final s in _picked) OrderLine(s.id, _qty[s.id]!.toDouble()),
            ],
            address: addr,
            slot: _sched ? _whenTxt() : null,
            coupon: _cpn,
          );
    } catch (_) {
      if (mounted) {
        setState(() {
          _placing = false;
          _fail = true;
        });
      }
      return;
    }
    if (!mounted) return;
    hapticOk();
    ref.read(tabProvider.notifier).set(0);
    context.go('/home');
    // "Now" lands on live tracking (back returns Home); a scheduled pickup lands on Home with a toast.
    if (_sched) {
      showToast(context, ref.t('rpPlacedS'));
    } else {
      context.push('/track/${placed.id}');
    }
  }

  Future<void> _apply() async {
    final v = _code.text.trim();
    if (v.isEmpty) {
      setState(() => _cs = 'bad');
      return;
    }
    setState(() => _cs = 'checking');
    await Future<void>.delayed(const Duration(milliseconds: 800));
    if (!mounted) return;
    final u = v.toUpperCase();
    setState(
      () => _cs = u == 'EXTRA25' ? 'ok' : (u == 'OLD10' ? 'exp' : 'bad'),
    );
  }

  // ---- building blocks -------------------------------------------------
  Widget _bar(int n) => Row(
    children: [
      BackBtn(onTap: _back),
      if (n > 0) Text(ref.t('rpStep', {'a': n}), style: context.tt.labelMedium),
    ],
  );

  Widget _close() => IconBtn(
    icon: LucideIcons.x,
    label: ref.t('rpClose'),
    onTap: () => context.pop(),
  );

  Widget _heading(String t, String b) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(t, style: context.tt.titleLarge),
      const SizedBox(height: Sp.s1),
      Text(
        b,
        style: context.tt.bodyLarge!.copyWith(color: context.c.textMuted),
      ),
    ],
  );

  Widget _estLine() {
    if (_picked.isEmpty) {
      return Text(
        ref.t('rpEstNone'),
        textAlign: TextAlign.center,
        style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted),
      );
    }
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          ref.t('rpEst'),
          style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted),
        ),
        Text(rupees(_tot), style: context.tt.titleMedium),
      ],
    );
  }

  Widget _foot(String label, VoidCallback onTap) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      _estLine(),
      const SizedBox(height: Sp.s3),
      PrimaryButton(label: label, onPressed: onTap),
    ],
  );

  Widget _link(String label, VoidCallback onTap) => SizedBox(
    height: Sp.s8,
    child: TextBtn(label: label, compact: true, flush: true, onPressed: onTap),
  );

  // ---- steps -----------------------------------------------------------
  Widget _scrapBody() {
    final c = context.c;
    final groups = <String>[];
    for (final s in _types) {
      if (!groups.contains(s.group)) groups.add(s.group);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(ref.t('rpPick'), ref.t('rpPickB')),
        if (_err == 'none' || _err == 'qty')
          Padding(
            padding: const EdgeInsets.only(top: Sp.s3),
            child: FieldMsg(ref.t(_err == 'none' ? 'rpErrNone' : 'rpErrQty')),
          ),
        for (final g in groups) ...[
          Padding(
            padding: const EdgeInsets.only(top: Sp.s4, bottom: Sp.s1),
            child: Text(
              ref.t(g),
              style: context.tt.labelMedium!.copyWith(color: c.textMuted),
            ),
          ),
          for (final s in _types.where((e) => e.group == g)) _scrapRow(s),
        ],
      ],
    );
  }

  Widget _scrapRow(ScrapType s) {
    final c = context.c;
    final on = _qty.containsKey(s.id);
    final q = _qty[s.id] ?? 0;
    final bad = _err == 'qty' && q < 1;
    Widget circle(IconData i, String label, VoidCallback f) => Semantics(
      button: true,
      label: label,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: f,
        child: Container(
          width: Sp.s12,
          height: Sp.s12,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: c.borderStrong),
          ),
          child: Icon(i, size: 20),
        ),
      ),
    );
    void set(int v) {
      final nv = v.clamp(0, 9999);
      setState(() {
        _qty[s.id] = nv;
        _err = '';
      });
      _ctrl(s.id).text = nv == 0 ? '' : '$nv';
    }

    return Padding(
      padding: const EdgeInsets.only(top: Sp.s2),
      child: OptionTile(
        selected: on,
        small: true,
        iconSize: 16,
        icon: LucideIcons.package,
        title: ref.t('n_${s.id}'),
        subtitle: '₹${s.low}–${s.high} ${ref.t(s.piece ? 'rkPc' : 'rkKg')}',
        onTap: () {
          setState(() {
            if (on) {
              _qty.remove(s.id);
              _ctrls.remove(s.id)?.dispose();
            } else {
              _qty[s.id] = _def(s);
            }
            _err = '';
          });
        },
        below: on
            ? Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: Row(
                  children: [
                    circle(
                      LucideIcons.minus,
                      ref.t('rpDec'),
                      () => set(q - _stepSize(s)),
                    ),
                    const SizedBox(width: Sp.s2),
                    SizedBox(
                      width: Sp.s16 * 1.5,
                      height: Sp.s12,
                      child: TextField(
                        controller: _ctrl(s.id),
                        keyboardType: TextInputType.number,
                        textAlign: TextAlign.center,
                        inputFormatters: [
                          FilteringTextInputFormatter.digitsOnly,
                          LengthLimitingTextInputFormatter(4),
                        ],
                        style: context.tt.bodyLarge,
                        onChanged: (v) => setState(() {
                          _qty[s.id] = int.tryParse(v) ?? 0;
                          _err = '';
                        }),
                        decoration: InputDecoration(
                          contentPadding: EdgeInsets.zero,
                          enabledBorder: OutlineInputBorder(
                            borderRadius: Rd.mdR,
                            borderSide: BorderSide(
                              color: bad ? c.danger : c.borderStrong,
                              width: bad ? 2 : 1,
                            ),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: Rd.mdR,
                            borderSide: BorderSide(
                              color: bad ? c.danger : c.info,
                              width: 2,
                            ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: Sp.s2),
                    circle(
                      LucideIcons.plus,
                      ref.t('rpInc'),
                      () => set(q + _stepSize(s)),
                    ),
                    const SizedBox(width: Sp.s2),
                    Text(
                      ref.t(s.piece ? 'rpUnitPc' : 'rpUnitKg'),
                      style: context.tt.bodyMedium!.copyWith(
                        color: c.textMuted,
                      ),
                    ),
                  ],
                ),
              )
            : null,
      ),
    );
  }

  Widget _addrBody(List<Address> list) {
    final c = context.c;
    if (list.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EmptyCard(
            icon: LucideIcons.mapPin,
            title: ref.t('rpAddrNoneT'),
            body: ref.t('rpAddrNoneB'),
          ),
          if (_err == 'addr')
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: FieldMsg(ref.t('rpAddrErr')),
            ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(ref.t('rpAddrT'), ref.t('rpAddrB')),
        if (_err == 'addr')
          Padding(
            padding: const EdgeInsets.only(top: Sp.s3),
            child: FieldMsg(ref.t('rpAddrErr')),
          ),
        const SizedBox(height: Sp.s2),
        for (final a in list)
          Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: OptionTile(
              selected: _addrId == a.id,
              small: true,
              iconSize: 16,
              icon: LucideIcons.mapPin,
              title: a.label,
              titleSuffix: a.isDefault ? ref.t('rpDef') : null,
              subtitle: '${a.line}, ${a.area}',
              onTap: () => setState(() {
                _addrId = a.id;
                _err = '';
              }),
            ),
          ),
        Padding(
          padding: const EdgeInsets.only(top: Sp.s3),
          child: InkWell(
            onTap: _newAddress,
            child: Container(
              constraints: const BoxConstraints(minHeight: Sp.s12),
              child: Row(
                children: [
                  const IconTile(LucideIcons.plus, size: 20),
                  const SizedBox(width: Sp.s3),
                  Text(
                    ref.t('rpAddrNew'),
                    style: context.tt.labelMedium!.copyWith(color: c.primary),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _whenBody() {
    Widget chips(List<Widget> w) => Padding(
      padding: const EdgeInsets.only(top: Sp.s2),
      child: Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: w),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(ref.t('rpWhenT'), ref.t('rpWhenB')),
        const SizedBox(height: Sp.s4),
        OptionTile(
          selected: !_sched,
          icon: LucideIcons.truck,
          iconSize: 20,
          title: ref.t('rpNow'),
          subtitle: ref.t('rpNowS'),
          onTap: () => setState(() {
            _sched = false;
            _err = '';
          }),
        ),
        const SizedBox(height: Sp.s3),
        OptionTile(
          selected: _sched,
          icon: LucideIcons.calendar,
          iconSize: 20,
          title: ref.t('rpSched'),
          subtitle: ref.t('rpSchedS'),
          onTap: () => setState(() {
            _sched = true;
            _err = '';
          }),
        ),
        if (_sched) ...[
          Padding(
            padding: const EdgeInsets.only(top: Sp.s4),
            child: Text(ref.t('rpDay'), style: context.tt.labelMedium),
          ),
          chips([
            for (var i = 0; i < 5; i++)
              ChoiceChipX(
                label: '${_dayL(i)} · ${dayOfMonth(i)}',
                selected: _day == i,
                onTap: () => setState(() {
                  _day = i;
                  if (i == 0 && _slot < 2) _slot = -1;
                  _err = '';
                }),
              ),
          ]),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s4),
            child: Text(ref.t('rpSlot'), style: context.tt.labelMedium),
          ),
          chips([
            for (var i = 0; i < 5; i++)
              Opacity(
                opacity: _day == 0 && i < 2 ? .5 : 1,
                child: ChoiceChipX(
                  label:
                      '${_slotL(i)}${_day == 0 && i < 2 ? ' · ${ref.t('rpSlotLate')}' : ''}',
                  selected: _slot == i,
                  onTap: () {
                    if (_day == 0 && i < 2) return;
                    setState(() {
                      _slot = i;
                      _err = '';
                    });
                  },
                ),
              ),
          ]),
          if (_err == 'slot')
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: FieldMsg(ref.t('rpSlotNone')),
            ),
        ],
      ],
    );
  }

  Widget _revBody(List<Address> addrs) {
    final c = context.c;
    final a = addrs.firstWhere(
      (x) => x.id == _addrId,
      orElse: () => addrs.first,
    );
    Widget head(String label, VoidCallback f) => Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Text(label, style: context.tt.labelMedium),
        _link(ref.t('rpChange'), f),
      ],
    );
    final cpn = _ind
        ? const SizedBox()
        : Padding(
            padding: const EdgeInsets.only(top: Sp.s4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('rpCode'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                if (_cs == 'ok')
                  MessageBanner(
                    kind: MsgKind.success,
                    body: ref.t('rpCodeOk', {
                      'c': _code.text.trim().toUpperCase(),
                      'a': _cpn,
                    }),
                    action: _link(
                      ref.t('rpRemove'),
                      () => setState(() {
                        _cs = 'none';
                        _code.clear();
                      }),
                    ),
                  )
                else ...[
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: LabeledField(
                          label: '',
                          controller: _code,
                          hint: ref.t('rpCodePh'),
                          prefixIcon: LucideIcons.tag,
                          capitalize: true,
                          error: null,
                          onChanged: (_) {
                            if (_cs == 'bad' || _cs == 'exp') {
                              setState(() => _cs = 'none');
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: Sp.s2),
                      SecondaryButton(
                        fit: true,
                        label: ref.t(
                          _cs == 'checking' ? 'rpApplying' : 'rpApply',
                        ),
                        onPressed: _cs == 'checking' ? null : _apply,
                      ),
                    ],
                  ),
                  if (_cs == 'bad')
                    FieldMsg(ref.t('rpCodeBad'))
                  else if (_cs == 'exp')
                    FieldMsg(ref.t('rpCodeExp')),
                ],
              ],
            ),
          );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(ref.t('rpRevT'), ref.t('rpRevB')),
        const SizedBox(height: Sp.s4),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              head(ref.t('rpItems'), () => setState(() => _step = _Step.scrap)),
              for (final s in _picked)
                SumRow(
                  '${ref.t('n_${s.id}')} · ${_qtyU(s, _qty[s.id]!)}',
                  rupees(_amt(s)),
                  kColor: c.text,
                ),
            ],
          ),
        ),
        const SizedBox(height: Sp.s3),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              head(ref.t('rpAddr'), () => setState(() => _step = _Step.addr)),
              Text(a.label, style: context.tt.bodyMedium),
              Text(
                '${a.line}, ${a.area}',
                style: context.tt.bodySmall!.copyWith(color: c.textMuted),
              ),
              Container(
                margin: const EdgeInsets.only(top: Sp.s2),
                padding: const EdgeInsets.only(top: Sp.s2),
                decoration: BoxDecoration(
                  border: Border(top: BorderSide(color: c.border)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    head(
                      ref.t('rpWhen'),
                      () => setState(() => _step = _Step.when),
                    ),
                    Text(_whenTxt(), style: context.tt.bodyMedium),
                  ],
                ),
              ),
            ],
          ),
        ),
        cpn,
        const SizedBox(height: Sp.s4),
        AppCard(
          child: Column(
            children: [
              SumRow(ref.t('rpSub'), rupees(_sub)),
              SumRow(ref.t('rpFee'), ref.t('rpFree')),
              if (_bonus > 0)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: Sp.s1),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Flexible(
                        child: Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: Sp.s1,
                          children: [
                            Text(ref.t('rpAuto'), style: context.tt.bodyMedium),
                            StatusChip(
                              label: ref.t('rpAutoS'),
                              bg: c.successSubtle,
                              fg: c.success,
                            ),
                          ],
                        ),
                      ),
                      Text(
                        '+${rupees(_bonus)}',
                        style: context.tt.bodyMedium!.copyWith(
                          color: c.success,
                        ),
                      ),
                    ],
                  ),
                ),
              if (_cpn > 0)
                SumRow(
                  ref.t('rpCpn'),
                  '+${rupees(_cpn)}',
                  vStyle: context.tt.bodyMedium!.copyWith(color: c.success),
                ),
              Container(
                margin: const EdgeInsets.only(top: Sp.s2),
                padding: const EdgeInsets.only(top: Sp.s3),
                decoration: BoxDecoration(
                  border: Border(top: BorderSide(color: c.border)),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(ref.t('rpTotal'), style: context.tt.labelLarge),
                    Text(rupees(_tot), style: context.tt.titleMedium),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: Sp.s3),
        if (_fail)
          MessageBanner(
            kind: MsgKind.error,
            title: ref.t('rpPlaceErrT'),
            body: ref.t('rpPlaceErrB'),
          )
        else
          MessageBanner(kind: MsgKind.info, body: ref.t('rpPay')),
      ],
    );
  }

  Widget _gate() {
    final cs = ref.watch(customerProvider);
    final pend = cs.kyc == KycStatus.pending;
    return FlowScaffold(
      leading: _bar(0),
      topPad: Sp.s4,
      body: EmptyCard(
        icon: pend ? LucideIcons.clock : LucideIcons.shieldCheck,
        title: ref.t('rpGateT'),
        body: ref.t(pend ? 'rpGateP' : 'rpGateB'),
      ),
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          PrimaryButton(
            label: ref.t(pend ? 'rpGatePA' : 'rpGateA'),
            onPressed: () =>
                context.push(cs.kyc == KycStatus.none ? '/kyc' : '/kyc-status'),
          ),
          Center(
            child: TextBtn(
              label: ref.t('rpGateAlt'),
              onPressed: () {
                if (!cs.profiles.contains(Profile.household)) {
                  context.push('/name');
                  return;
                }
                ref.read(customerProvider.notifier).switchTo(Profile.household);
                setState(_start);
              },
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    ref.watch(langProvider);
    if (_step == _Step.gate) return _gate();
    final addrs = ref
        .watch(addressesProvider)
        .where((a) => a.profile == cs.active)
        .toList();
    final n = switch (_step) {
      _Step.scrap => 1,
      _Step.addr => 2,
      _Step.when => 3,
      _ => 4,
    };
    if (_loading) {
      return FlowScaffold(
        leading: _bar(1),
        trailing: _close(),
        progress: .25,
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Skeleton(height: Sp.s8, width: 200),
            for (var i = 0; i < 6; i++)
              const Padding(
                padding: EdgeInsets.only(top: Sp.s3),
                child: Skeleton(height: Sp.s12),
              ),
          ],
        ),
      );
    }
    final (body, foot) = switch (_step) {
      _Step.scrap => (_scrapBody(), _foot(ref.t('rpNextAddr'), _go)),
      _Step.addr => (
        _addrBody(addrs),
        addrs.isEmpty
            ? PrimaryButton(label: ref.t('rpAddrNew'), onPressed: _newAddress)
            : _foot(ref.t('rpNextWhen'), _go),
      ),
      _Step.when => (_whenBody(), _foot(ref.t('rpNextRev'), _go)),
      _ => (
        _revBody(addrs),
        PrimaryButton(
          label: ref.t('rpConfirm'),
          loading: _placing,
          onPressed: _place,
        ),
      ),
    };
    return FlowScaffold(
      leading: _bar(n),
      trailing: _close(),
      progress: n * .25,
      body: body,
      footer: foot,
    );
  }
}

// ===================================================================
// Add address: map picker then details. Pops with the saved Address.
// ===================================================================

const _places = [
  ('Lajpat Nagar Market, New Delhi', .2, .4),
  ('Sector 18 Market, Noida', .5, .55),
  ('Cyber Hub, Gurugram', .8, .45),
  ('Karol Bagh, New Delhi', .15, .7),
];

class AddAddressScreen extends ConsumerStatefulWidget {
  const AddAddressScreen({super.key});
  @override
  ConsumerState<AddAddressScreen> createState() => _AddAddressScreenState();
}

class _AddAddressScreenState extends ConsumerState<AddAddressScreen> {
  bool _details = false;
  double _mx = .2, _my = .45;
  bool _locating = false, _noRes = false, _saving = false, _derr = false;
  int _lab = 0;
  final _q = TextEditingController();
  final _flat = TextEditingController();
  List<(String, double, double)> _hits = [];

  @override
  void dispose() {
    _q.dispose();
    _flat.dispose();
    super.dispose();
  }

  String get _zone => _mx < .34
      ? 'Lajpat Nagar, New Delhi, Delhi 110024'
      : (_mx < .67
            ? 'Sector 18, Noida, Uttar Pradesh 201301'
            : 'Sector 29, Gurugram, Haryana 122001');
  bool get _far => _mx >= .67;
  String get _ll => ref.t('rpLL', {
    'a': (28.6139 + (.5 - _my) * .12).toStringAsFixed(4),
    'b': (77.2090 + (_mx - .5) * .3).toStringAsFixed(4),
  });

  void _search(String v) {
    final s = v.trim().toLowerCase();
    setState(
      () => _hits = s.isEmpty
          ? []
          : _places.where((p) => p.$1.toLowerCase().contains(s)).toList(),
    );
    _noRes = s.isNotEmpty && _hits.isEmpty;
  }

  Future<void> _gps() async {
    setState(() => _locating = true);
    await Future<void>.delayed(const Duration(milliseconds: 1000));
    if (mounted) {
      setState(() {
        _locating = false;
        _mx = .22;
        _my = .45;
      });
    }
  }

  Future<void> _save() async {
    if (_flat.text.trim().isEmpty) {
      setState(() => _derr = true);
      return;
    }
    setState(() => _saving = true);
    await Future<void>.delayed(const Duration(milliseconds: 800));
    if (!mounted) return;
    final cs = ref.read(customerProvider);
    final labs = cs.active == Profile.industry
        ? ['rpLWh', 'rpLOff', 'rpLOther']
        : ['rpLHome', 'rpLWork', 'rpLOther'];
    final a = ref
        .read(addressesProvider.notifier)
        .add(
          label: ref.t(labs[_lab]),
          line: _flat.text.trim(),
          area: _zone.split(',').first,
          profile: cs.active,
        );
    hapticOk();
    context.pop(a);
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(langProvider);
    return _details ? _detailsView() : _mapView();
  }

  Widget _mapView() {
    final c = context.c;
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(
          children: [
            SizedBox(
              height: Sp.s12,
              child: Row(
                children: [
                  BackBtn(onTap: () => context.pop()),
                  Text(ref.t('rpMapT'), style: context.tt.labelMedium),
                ],
              ),
            ),
            Expanded(
              child: LayoutBuilder(
                builder: (ctx, box) {
                  final w = box.maxWidth, h = box.maxHeight;
                  void pos(Offset p) => setState(() {
                    _mx = (p.dx / w).clamp(.02, .98);
                    _my = (p.dy / h).clamp(.1, .95);
                    _noRes = false;
                  });
                  return GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onPanDown: (d) => pos(d.localPosition),
                    onPanUpdate: (d) => pos(d.localPosition),
                    child: Stack(
                      clipBehavior: Clip.hardEdge,
                      children: [
                        const Positioned.fill(child: MapBackdrop()),
                        Positioned(
                          left: _mx * w - 24,
                          top: _my * h - 48,
                          child: const IgnorePointer(
                            child: MapPin(icon: LucideIcons.mapPin),
                          ),
                        ),
                        Positioned(
                          left: Sp.s4,
                          bottom: Sp.s4,
                          child: GestureDetector(
                            onTap: _gps,
                            child: Container(
                              height: Sp.s8,
                              padding: const EdgeInsets.symmetric(
                                horizontal: Sp.s3,
                              ),
                              decoration: BoxDecoration(
                                color: c.primarySubtle,
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(color: c.primary),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    LucideIcons.mapPin,
                                    size: 16,
                                    color: c.primary,
                                  ),
                                  const SizedBox(width: Sp.s1),
                                  Text(
                                    ref.t('rpGps'),
                                    style: context.tt.labelMedium!.copyWith(
                                      color: c.primary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        Positioned(
                          left: Sp.s4,
                          right: Sp.s4,
                          top: Sp.s3,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                decoration: BoxDecoration(
                                  color: c.surface,
                                  borderRadius: Rd.mdR,
                                ),
                                child: LabeledField(
                                  label: '',
                                  controller: _q,
                                  hint: ref.t('rpSrch'),
                                  prefixIcon: LucideIcons.search,
                                  onChanged: _search,
                                ),
                              ),
                              if (_q.text.trim().isNotEmpty)
                                Container(
                                  margin: const EdgeInsets.only(top: Sp.s2),
                                  decoration: BoxDecoration(
                                    color: c.surface,
                                    borderRadius: Rd.mdR,
                                    border: Border.all(color: c.border),
                                    boxShadow: const [
                                      BoxShadow(
                                        color: Color(0x1F0F3D46),
                                        blurRadius: 8,
                                        offset: Offset(0, 2),
                                      ),
                                    ],
                                  ),
                                  clipBehavior: Clip.antiAlias,
                                  child: _hits.isEmpty
                                      ? Padding(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: Sp.s4,
                                            vertical: Sp.s3,
                                          ),
                                          child: Text(
                                            ref.t('rpNoT'),
                                            style: context.tt.bodyMedium!
                                                .copyWith(color: c.textMuted),
                                          ),
                                        )
                                      : Column(
                                          children: [
                                            for (final p in _hits)
                                              InkWell(
                                                onTap: () {
                                                  FocusScope.of(context)
                                                      .unfocus();
                                                  setState(() {
                                                    _mx = p.$2;
                                                    _my = p.$3;
                                                    _q.text = p.$1;
                                                    _hits = [];
                                                  });
                                                },
                                                child: Container(
                                                  constraints:
                                                      const BoxConstraints(
                                                        minHeight: Sp.s12,
                                                      ),
                                                  padding:
                                                      const EdgeInsets.symmetric(
                                                        horizontal: Sp.s4,
                                                      ),
                                                  child: Row(
                                                    children: [
                                                      const Icon(
                                                        LucideIcons.mapPin,
                                                        size: 16,
                                                      ),
                                                      const SizedBox(
                                                        width: Sp.s2,
                                                      ),
                                                      Expanded(
                                                        child: Text(
                                                          p.$1,
                                                          style: context
                                                              .tt
                                                              .bodyMedium,
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ),
                                          ],
                                        ),
                                ),
                            ],
                          ),
                        ),
                        if (_locating)
                          Positioned.fill(
                            child: Container(
                              color: c.scrim,
                              child: Center(
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    SizedBox(
                                      width: 32,
                                      height: 32,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: c.primary,
                                        backgroundColor: c.sunken,
                                      ),
                                    ),
                                    const SizedBox(height: Sp.s3),
                                    Text(
                                      ref.t('rpFinding'),
                                      style: context.tt.labelMedium!.copyWith(
                                        color: Colors.white,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  );
                },
              ),
            ),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.vertical(
                  top: Radius.circular(Rd.lg),
                ),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x1F0F3D46),
                    blurRadius: 16,
                    offset: Offset(0, -4),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: Sp.s6,
                      height: Sp.s1,
                      margin: const EdgeInsets.only(bottom: Sp.s3),
                      decoration: BoxDecoration(
                        color: c.borderStrong,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ),
                  if (_noRes)
                    Padding(
                      padding: const EdgeInsets.only(bottom: Sp.s3),
                      child: MessageBanner(
                        kind: MsgKind.info,
                        title: ref.t('rpNoT'),
                        body: ref.t('rpNoB'),
                      ),
                    ),
                  if (_far)
                    Padding(
                      padding: const EdgeInsets.only(bottom: Sp.s3),
                      child: MessageBanner(
                        kind: MsgKind.warning,
                        icon: LucideIcons.mapPin,
                        title: ref.t('rpFarT'),
                        body: ref.t('rpFarB'),
                      ),
                    ),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const IconTile(LucideIcons.mapPin, size: 16),
                      const SizedBox(width: Sp.s3),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(_zone, style: context.tt.bodyMedium),
                            Text(
                              _ll,
                              style: context.tt.bodySmall!.copyWith(
                                color: c.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  Padding(
                    padding: const EdgeInsets.only(top: Sp.s2),
                    child: Text(ref.t('rpHint'), style: context.tt.bodySmall),
                  ),
                  const SizedBox(height: Sp.s3),
                  PrimaryButton(
                    label: ref.t('rpConfAddr'),
                    onPressed: () {
                      if (_far) {
                        showToast(context, ref.t('rpFarToast'));
                        return;
                      }
                      setState(() {
                        _flat.clear();
                        _derr = false;
                        _lab = 0;
                        _details = true;
                      });
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _detailsView() {
    final c = context.c;
    final ind = ref.read(customerProvider).active == Profile.industry;
    final labs = ind
        ? ['rpLWh', 'rpLOff', 'rpLOther']
        : ['rpLHome', 'rpLWork', 'rpLOther'];
    return FlowScaffold(
      leading: BackBtn(onTap: () => setState(() => _details = false)),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('rpDetT'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s1),
          Text(
            ref.t('rpDetB'),
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s4),
          AppCard(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const IconTile(LucideIcons.mapPin, size: 16),
                const SizedBox(width: Sp.s3),
                Expanded(child: Text(_zone, style: context.tt.bodyMedium)),
              ],
            ),
          ),
          const SizedBox(height: Sp.s4),
          LabeledField(
            label: ref.t('rpFlat'),
            controller: _flat,
            hint: ref.t('rpFlatPh'),
            error: _derr ? ref.t('rpFlatErr') : null,
            onChanged: (_) {
              if (_derr) setState(() => _derr = false);
            },
          ),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s4),
            child: Text(ref.t('rpLabel'), style: context.tt.labelMedium),
          ),
          const SizedBox(height: Sp.s2),
          Wrap(
            spacing: Sp.s2,
            runSpacing: Sp.s2,
            children: [
              for (var i = 0; i < labs.length; i++)
                ChoiceChipX(
                  label: ref.t(labs[i]),
                  selected: _lab == i,
                  onTap: () => setState(() => _lab = i),
                ),
            ],
          ),
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('rpSaveUse'),
        loading: _saving,
        onPressed: _save,
      ),
    );
  }
}
