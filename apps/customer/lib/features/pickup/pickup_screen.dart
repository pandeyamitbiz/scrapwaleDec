import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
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
  bool _placing = false, _fail = false;

  /// Kept for the whole screen so a retry after a lost reply never books the pickup twice.
  final String _requestId = newRequestId();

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
    _loadCatalog();
  }

  /// Prices for the first saved address's zone, or the range across zones when there is none yet.
  Future<void> _loadCatalog({String? pincode}) async {
    final p = ref.read(customerProvider).active;
    final pin =
        pincode ??
        ref.read(addressesProvider).where((a) => a.profile == p).firstOrNull?.pincode;
    try {
      await ref.read(catalogProvider.notifier).load(p, pincode: pin);
      if (mounted) setState(() => _loading = false);
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _err = 'load';
        });
      }
    }
  }

  // ---- derived numbers -------------------------------------------------
  List<ScrapType> get _types =>
      ref.read(catalogProvider).of(ref.read(customerProvider).active);
  int _amt(ScrapType s) => (s.mid * (_qty[s.id] ?? 0)).round();
  List<ScrapType> get _picked =>
      _types.where((s) => _qty.containsKey(s.id)).toList();
  int get _sub => _picked.fold(0, (a, s) => a + _amt(s));
  int get _tot => _sub;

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
    if (_step == _Step.when) _refreshPrices();
  }

  /// The estimate should use the zone price of the chosen address, not the range.
  Future<void> _refreshPrices() async {
    final a = ref.read(addressesProvider).where((e) => e.id == _addrId).firstOrNull;
    if (a == null || a.pincode == ref.read(catalogProvider).pincode) return;
    try {
      await ref.read(catalogProvider.notifier).load(ref.read(customerProvider).active, pincode: a.pincode);
      if (mounted) setState(() {});
    } catch (_) {
      // The server prices the pickup by the address anyway.
    }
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
              for (final s in _picked)
                OrderLine(s.id, s.name, _qty[s.id]!.toDouble()),
            ],
            address: addr,
            requestId: _requestId,
            slotLabel: _sched ? _whenTxt() : null,
            slotAt: _sched ? slotStart(_day, _slot) : null,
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
    if (_types.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _heading(ref.t('rpPick'), ref.t('rpPickB')),
          const SizedBox(height: Sp.s4),
          ErrorState(
            titleKey: 'errT',
            onRetry: () {
              setState(() {
                _loading = true;
                _err = '';
              });
              _loadCatalog();
            },
          ),
        ],
      );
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
              _types.firstWhere((e) => e.group == g).groupName,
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
        title: s.name,
        subtitle: '${s.priceText} ${ref.t('rkKg')}',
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
                  if (_slot >= 0 && slotTooSoon(i, _slot)) _slot = -1;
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
                opacity: slotTooSoon(_day, i) ? .5 : 1,
                child: ChoiceChipX(
                  label:
                      '${_slotL(i)}${slotTooSoon(_day, i) ? ' · ${ref.t('rpSlotLate')}' : ''}',
                  selected: _slot == i,
                  onTap: () {
                    if (slotTooSoon(_day, i)) return;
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
                  '${s.name} · ${_qtyU(s, _qty[s.id]!)}',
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
        const SizedBox(height: Sp.s4),
        AppCard(
          child: Column(
            children: [
              SumRow(ref.t('rpSub'), rupees(_sub)),
              SumRow(ref.t('rpFee'), ref.t('rpFree')),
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

/// A new pickup address: the pincode decides the zone and price, so it is checked with the server before saving.
class AddAddressScreen extends ConsumerStatefulWidget {
  const AddAddressScreen({super.key});
  @override
  ConsumerState<AddAddressScreen> createState() => _AddAddressScreenState();
}

class _AddAddressScreenState extends ConsumerState<AddAddressScreen> {
  bool _saving = false, _derr = false, _perr = false, _checking = false;
  int _lab = 0;
  final _pin = TextEditingController();
  final _flat = TextEditingController();

  /// null until six digits are typed, then what the server says: served | coming_soon | not_served.
  String? _status;
  String _where = '';
  String _failMsg = '';

  // Address search (Google, through our server). Hidden when the server has no key.
  final _q = TextEditingController();
  Timer? _debounce;
  bool _searchOff = false, _searching = false;
  List<Json> _hits = [];

  void _onSearch(String v) {
    _debounce?.cancel();
    if (v.trim().length < 3) {
      setState(() => _hits = []);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 450), () async {
      setState(() => _searching = true);
      try {
        final r = await ref.read(customerApiProvider).get('places?q=${Uri.encodeQueryComponent(v.trim())}');
        if (!mounted || _q.text.trim() != v.trim()) return;
        setState(() => _hits = (r['results'] as List).cast<Json>());
      } on ApiException catch (e) {
        if (mounted && e.code == 'maps_off') setState(() => _searchOff = true);
      } finally {
        if (mounted) setState(() => _searching = false);
      }
    });
  }

  void _pick(Json h) {
    final pin = h['pincode'] as String?;
    setState(() {
      _hits = [];
      _q.text = h['label'] as String;
      if (pin != null) _pin.text = pin;
    });
    FocusScope.of(context).unfocus();
    if (pin != null) _check(pin);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _q.dispose();
    _pin.dispose();
    _flat.dispose();
    super.dispose();
  }

  Future<void> _check(String v) async {
    setState(() {
      _perr = false;
      _failMsg = '';
      _status = null;
    });
    if (v.length != 6) return;
    setState(() => _checking = true);
    try {
      final r = await ref.read(apiSessionProvider).send('GET', '/v1/public/pincode/$v');
      if (!mounted || _pin.text != v) return;
      setState(() {
        _status = r['status'] as String?;
        _where = [r['area'], r['city']].whereType<String>().join(', ');
      });
    } catch (_) {
      // Offline or busy: saving checks it again on the server.
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _save() async {
    final badPin = !RegExp(r'^[1-9][0-9]{5}$').hasMatch(_pin.text);
    final badFlat = _flat.text.trim().length < 3;
    if (badPin || badFlat) {
      setState(() {
        _perr = badPin;
        _derr = badFlat;
      });
      return;
    }
    if (_status == 'not_served') return;
    setState(() {
      _saving = true;
      _failMsg = '';
    });
    final cs = ref.read(customerProvider);
    final labs = cs.active == Profile.industry
        ? ['rpLWh', 'rpLOff', 'rpLOther']
        : ['rpLHome', 'rpLWork', 'rpLOther'];
    try {
      final a = await ref
          .read(addressesProvider.notifier)
          .add(
            label: ref.t(labs[_lab]),
            line: _flat.text.trim(),
            pincode: _pin.text,
            profile: cs.active,
          );
      if (!mounted) return;
      hapticOk();
      context.pop(a);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        if (e.code == 'not_served') _status = 'not_served';
        _failMsg = e.code == 'not_served' ? '' : ref.t('errT');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(langProvider);
    final c = context.c;
    final ind = ref.read(customerProvider).active == Profile.industry;
    final labs = ind
        ? ['rpLWh', 'rpLOff', 'rpLOther']
        : ['rpLHome', 'rpLWork', 'rpLOther'];
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('rpDetT'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s1),
          Text(
            ref.t('rpDetB'),
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          if (!_searchOff) ...[
            const SizedBox(height: Sp.s4),
            LabeledField(
              label: '',
              controller: _q,
              hint: ref.t('rpSrch'),
              prefixIcon: LucideIcons.search,
              onChanged: _onSearch,
            ),
            if (_searching)
              const Padding(padding: EdgeInsets.only(top: Sp.s2), child: Skeleton(height: Sp.s6))
            else if (_hits.isNotEmpty)
              Container(
                margin: const EdgeInsets.only(top: Sp.s2),
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: Rd.mdR,
                  border: Border.all(color: c.border),
                ),
                child: Column(
                  children: [
                    for (final h in _hits)
                      InkWell(
                        onTap: () => _pick(h),
                        child: Container(
                          constraints: const BoxConstraints(minHeight: Sp.s12),
                          padding: const EdgeInsets.symmetric(horizontal: Sp.s4, vertical: Sp.s2),
                          child: Row(
                            children: [
                              const Icon(LucideIcons.mapPin, size: 16),
                              const SizedBox(width: Sp.s2),
                              Expanded(child: Text(h['label'] as String, style: context.tt.bodyMedium)),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
          ],
          const SizedBox(height: Sp.s4),
          LabeledField(
            label: ref.t('rpPin'),
            controller: _pin,
            hint: ref.t('rpPinPh'),
            keyboard: TextInputType.number,
            formatters: [FilteringTextInputFormatter.digitsOnly],
            maxLength: 6,
            error: _perr ? ref.t('rpPinErr') : null,
            onChanged: _check,
          ),
          if (_checking)
            const Padding(
              padding: EdgeInsets.only(top: Sp.s2),
              child: Skeleton(height: Sp.s6),
            )
          else if (_status == 'not_served')
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: MessageBanner(
                kind: MsgKind.warning,
                icon: LucideIcons.mapPin,
                title: ref.t('rpFarT'),
                body: ref.t('rpPinNo'),
              ),
            )
          else if (_status == 'served' || _status == 'coming_soon')
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: AppCard(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const IconTile(LucideIcons.mapPin, size: 16),
                    const SizedBox(width: Sp.s3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(_where, style: context.tt.bodyMedium),
                          if (_status == 'coming_soon')
                            Text(
                              ref.t('rpPinSoon'),
                              style: context.tt.bodySmall!.copyWith(
                                color: c.textMuted,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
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
          if (_failMsg.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: Sp.s3),
              child: FieldMsg(_failMsg),
            ),
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('rpSaveUse'),
        loading: _saving,
        onPressed: _status == 'not_served' ? null : _save,
      ),
    );
  }
}
