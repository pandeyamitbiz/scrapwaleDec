import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/capture/capture.dart';
import '../../core/errors.dart';
import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';

const _types = ['kyTy1', 'kyTy2', 'kyTy3', 'kyTy4'];

String _mask(String p) =>
    p.length < 6 ? p : '${p.substring(0, 5)}••••${p.substring(p.length - 1)}';

/// Upper-case letters and digits only (GST and PAN fields).
final _upper = TextInputFormatter.withFunction((o, n) {
  final t = n.text.toUpperCase().replaceAll(RegExp('[^A-Z0-9]'), '');
  return TextEditingValue(
    text: t,
    selection: TextSelection.collapsed(offset: t.length),
  );
});

/// Prototype `kyForm`: five steps (business, GST and PAN, documents, address, review).
/// Backend later: Supabase Storage for documents, a `submit-kyc` function and admin review.
class KycScreen extends ConsumerStatefulWidget {
  const KycScreen({super.key});
  @override
  ConsumerState<KycScreen> createState() => _KycScreenState();
}

class _KycScreenState extends ConsumerState<KycScreen> {
  int _step = 1;
  final Set<String> _err = {};
  bool _submitting = false, _fail = false;
  String _failWhy = '';
  late final _biz = TextEditingController(text: ref.read(kycDraftProvider).biz);
  late final _owner = TextEditingController(
    text: ref.read(kycDraftProvider).owner,
  );
  late final _gst = TextEditingController(text: ref.read(kycDraftProvider).gst);
  late final _pan = TextEditingController(text: ref.read(kycDraftProvider).pan);

  @override
  void dispose() {
    _biz.dispose();
    _owner.dispose();
    _gst.dispose();
    _pan.dispose();
    super.dispose();
  }

  KycDraft get _d => ref.read(kycDraftProvider);
  void _up(KycDraft Function(KycDraft) f) =>
      ref.read(kycDraftProvider.notifier).update(f);

  List<Address> get _addrs => ref
      .read(addressesProvider)
      .where((a) => a.profile == Profile.industry)
      .toList();

  void _leave() => context.canPop() ? context.goBack() : context.go('/home');

  void _back() {
    if (_step <= 1) {
      _leave();
    } else {
      setState(() {
        _step--;
        _err.clear();
        _fail = false;
      });
    }
  }

  Future<void> _go() async {
    final d = _d;
    final e = <String>{};
    switch (_step) {
      case 1:
        if (_biz.text.trim().isEmpty) e.add('biz');
        if (d.type.isEmpty) e.add('type');
        if (_owner.text.trim().isEmpty) e.add('own');
      case 2:
        if (!validGst(_gst.text)) e.add('gst');
        if (!validPan(_pan.text)) e.add('pan');
      case 3:
        if (!d.gstDoc) e.add('d1');
        if (!d.panDoc) e.add('d2');
      case 4:
        if (d.addressId.isEmpty) e.add('addr');
      case 5:
        if (!d.confirmed) e.add('ok');
    }
    if (e.isNotEmpty) {
      HapticFeedback.mediumImpact();
      setState(
        () => _err
          ..clear()
          ..addAll(e),
      );
      return;
    }
    if (_step < 5) {
      setState(() {
        _err.clear();
        _step++;
      });
      return;
    }
    setState(() {
      _submitting = true;
      _fail = false;
    });
    try {
      await ref.read(customerProvider.notifier).submitKyc(_d);
    } catch (e) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _fail = true;
          _failWhy = errorText(ref, e, fallbackKey: 'kySubErrB');
        });
      }
      return;
    }
    if (!mounted) return;
    HapticFeedback.heavyImpact();
    showToast(context, ref.t('kyPSent'));
    context.pushReplacement('/kyc-status');
  }

  Future<void> _doc(int n) async {
    final path = await captureImage(context, ref);
    if (path == null || !mounted) return;
    _up((d) => n == 1 ? d.copyWith(gstDoc: true, gstPath: path) : d.copyWith(panDoc: true, panPath: path));
    setState(() => _err.remove('d$n'));
  }

  Future<void> _newAddress() async {
    // The business address belongs to the business profile, whichever one was open before.
    await ref.read(customerProvider.notifier).switchTo(Profile.industry);
    if (!mounted) return;
    final a = await context.push<Address>('/add-address');
    if (a != null && mounted) {
      _up((d) => d.copyWith(addressId: a.id));
      setState(() => _err.remove('addr'));
    }
  }

  Widget _head(String t, String b) => Column(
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

  Widget _field(
    String label,
    TextEditingController ctl,
    String ph,
    String errKey,
    String errText, {
    String? help,
    int? max,
    bool caps = false,
    void Function(String)? onChanged,
  }) => Padding(
    padding: const EdgeInsets.only(top: Sp.s4),
    child: LabeledField(
      label: label,
      controller: ctl,
      hint: ph,
      help: help,
      maxLength: max,
      capitalize: caps,
      formatters: caps ? [_upper] : null,
      error: _err.contains(errKey) ? errText : null,
      onChanged: (v) {
        onChanged?.call(v);
        if (_err.contains(errKey)) setState(() => _err.remove(errKey));
      },
    ),
  );

  Widget _docRow(int n, String label) {
    final c = context.c;
    final done = n == 1 ? _d.gstDoc : _d.panDoc;
    final path = n == 1 ? _d.gstPath : _d.panPath;
    final e = _err.contains('d$n');
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: Container(
        padding: const EdgeInsets.all(Sp.s4),
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: Rd.mdR,
          border: Border.all(color: e ? c.danger : c.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (done && path.isNotEmpty)
                  CaptureThumb(path: path, size: Sp.s12)
                else
                  IconTile(
                    done ? LucideIcons.circleCheck : LucideIcons.clipboardList,
                    size: 20,
                  ),
                const SizedBox(width: Sp.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: context.tt.labelMedium),
                      Text(
                        done ? ref.t('kyAdded') : 'JPG, PNG',
                        style: context.tt.bodySmall!.copyWith(
                          color: c.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: Sp.s2),
                SecondaryButton(
                  fit: true,
                  label: ref.t(done ? 'kyRepl' : 'kyAdd'),
                  onPressed: () => _doc(n),
                ),
              ],
            ),
            if (e) FieldMsg(ref.t('kyDocErr')),
          ],
        ),
      ),
    );
  }

  Widget _link(String label, VoidCallback f) => SizedBox(
    height: Sp.s8,
    child: TextBtn(label: label, compact: true, flush: true, onPressed: f),
  );

  Widget _body() {
    final c = context.c;
    final d = ref.watch(kycDraftProvider);
    switch (_step) {
      case 1:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _head(ref.t('ky1T'), ref.t('ky1B')),
            _field(
              ref.t('kyBiz'),
              _biz,
              ref.t('kyBizPh'),
              'biz',
              ref.t('kyBizErr'),
              onChanged: (v) => _up((x) => x.copyWith(biz: v)),
            ),
            Padding(
              padding: const EdgeInsets.only(top: Sp.s4),
              child: Text(ref.t('kyTypeL'), style: context.tt.labelMedium),
            ),
            const SizedBox(height: Sp.s2),
            Wrap(
              spacing: Sp.s2,
              runSpacing: Sp.s2,
              children: [
                for (final k in _types)
                  ChoiceChipX(
                    label: ref.t(k),
                    selected: d.type == k,
                    onTap: () {
                      _up((x) => x.copyWith(type: k));
                      setState(() => _err.remove('type'));
                    },
                  ),
              ],
            ),
            if (_err.contains('type')) FieldMsg(ref.t('kyTyErr')),
            _field(
              ref.t('kyOwn'),
              _owner,
              ref.t('kyOwnPh'),
              'own',
              ref.t('kyOwnErr'),
              onChanged: (v) => _up((x) => x.copyWith(owner: v)),
            ),
          ],
        );
      case 2:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _head(ref.t('ky2T'), ref.t('ky2B')),
            _field(
              ref.t('kyGst'),
              _gst,
              ref.t('kyGstPh'),
              'gst',
              ref.t('kyGstErr'),
              help: ref.t('kyGstHelp'),
              max: 15,
              caps: true,
              onChanged: (v) => _up((x) => x.copyWith(gst: v)),
            ),
            _field(
              ref.t('kyPan'),
              _pan,
              ref.t('kyPanPh'),
              'pan',
              ref.t('kyPanErr'),
              help: ref.t('kyPanHelp'),
              max: 10,
              caps: true,
              onChanged: (v) => _up((x) => x.copyWith(pan: v)),
            ),
          ],
        );
      case 3:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _head(ref.t('ky3T'), ref.t('ky3B')),
            _docRow(1, ref.t('kyDoc1')),
            _docRow(2, ref.t('kyDoc2')),
          ],
        );
      case 4:
        final list = _addrs;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _head(ref.t('ky4T'), ref.t('ky4B')),
            if (_err.contains('addr'))
              Padding(
                padding: const EdgeInsets.only(top: Sp.s3),
                child: FieldMsg(ref.t('kyAddrErr')),
              ),
            const SizedBox(height: Sp.s2),
            for (final a in list)
              Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: OptionTile(
                  selected: d.addressId == a.id,
                  small: true,
                  iconSize: 16,
                  icon: LucideIcons.mapPin,
                  title: a.label,
                  titleSuffix: a.isDefault ? ref.t('kyDef') : null,
                  subtitle: '${a.line}, ${a.area}',
                  onTap: () {
                    _up((x) => x.copyWith(addressId: a.id));
                    setState(() => _err.remove('addr'));
                  },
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
                        ref.t('kyAddrNew'),
                        style: context.tt.labelMedium!.copyWith(
                          color: c.primary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        );
      default:
        final a = _addrs.where((x) => x.id == d.addressId).firstOrNull;
        Widget card(List<Widget> w) => AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: w,
          ),
        );
        Widget hd(String l, int s) => Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(l, style: context.tt.labelMedium),
            _link(
              ref.t('kyChange'),
              () => setState(() {
                _step = s;
                _err.clear();
              }),
            ),
          ],
        );
        Widget divided(List<Widget> w) => Container(
          margin: const EdgeInsets.only(top: Sp.s2),
          padding: const EdgeInsets.only(top: Sp.s2),
          decoration: BoxDecoration(
            border: Border(top: BorderSide(color: c.border)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: w,
          ),
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _head(ref.t('ky5T'), ref.t('ky5B')),
            const SizedBox(height: Sp.s4),
            card([
              hd(ref.t('kySec1'), 1),
              Text(d.biz, style: context.tt.bodyMedium),
              Text(
                '${ref.t(d.type.isEmpty ? 'kyTy4' : d.type)} · ${d.owner}',
                style: context.tt.bodySmall!.copyWith(color: c.textMuted),
              ),
              divided([
                hd(ref.t('kySec2'), 2),
                SumRow('GST', d.gst),
                SumRow('PAN', _mask(d.pan)),
              ]),
            ]),
            const SizedBox(height: Sp.s3),
            card([
              hd(ref.t('kySec3'), 3),
              SumRow(
                ref.t('kyDoc1'),
                ref.t('kyAdded'),
                vStyle: context.tt.bodyMedium!.copyWith(color: c.success),
              ),
              SumRow(
                ref.t('kyDoc2'),
                ref.t('kyAdded'),
                vStyle: context.tt.bodyMedium!.copyWith(color: c.success),
              ),
              divided([
                hd(ref.t('kySec4'), 4),
                Text(a?.label ?? '', style: context.tt.bodyMedium),
                Text(
                  a == null ? '' : '${a.line}, ${a.area}',
                  style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                ),
              ]),
            ]),
            const SizedBox(height: Sp.s4),
            OptionTile(
              selected: d.confirmed,
              small: true,
              title: ref.t('kyConfirm'),
              onTap: () {
                _up((x) => x.copyWith(confirmed: !x.confirmed));
                setState(() => _err.remove('ok'));
              },
            ),
            if (_err.contains('ok')) FieldMsg(ref.t('kyConfirmErr')),
            if (_fail)
              Padding(
                padding: const EdgeInsets.only(top: Sp.s3),
                child: MessageBanner(
                  kind: MsgKind.error,
                  title: ref.t('kySubErrT'),
                  body: _failWhy.isEmpty ? ref.t('kySubErrB') : _failWhy,
                ),
              ),
          ],
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(langProvider);
    return FlowScaffold(
      leading: Row(
        children: [
          BackBtn(onTap: _back),
          Text(ref.t('kyStep', {'a': _step}), style: context.tt.labelMedium),
        ],
      ),
      trailing: IconBtn(
        icon: LucideIcons.x,
        label: ref.t('kyClose'),
        onTap: _leave,
      ),
      progress: _step * .2,
      body: _body(),
      footer: PrimaryButton(
        label: ref.t(_step == 5 ? 'kySubmit' : 'kyNext'),
        loading: _submitting,
        onPressed: _go,
      ),
    );
  }
}

/// Prototype `kyStatus`: under review, approved, or needs changes.
class KycStatusScreen extends ConsumerStatefulWidget {
  const KycStatusScreen({super.key});
  @override
  ConsumerState<KycStatusScreen> createState() => _KycStatusScreenState();
}

class _KycStatusScreenState extends ConsumerState<KycStatusScreen>
    with LoadStateMixin {
  bool _checking = false, _still = false;

  @override
  void initState() {
    super.initState();
    startLoad('kyc', load: ref.read(customerProvider.notifier).refreshKyc);
  }

  Future<void> _check() async {
    setState(() => _checking = true);
    KycStatus s;
    try {
      s = await ref.read(customerProvider.notifier).refreshKyc();
    } catch (e) {
      if (!mounted) return;
      setState(() => _checking = false);
      showToast(context, errorText(ref, e));
      return;
    }
    if (!mounted) return;
    setState(() {
      _checking = false;
      _still = s == KycStatus.pending;
    });
    if (s == KycStatus.approved) HapticFeedback.heavyImpact();
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    final d = ref.watch(kycDraftProvider);
    final c = context.c;
    void home() => context.go('/home');
    final bar = BackBtn(onTap: home);
    if (loadFailed) {
      return FlowScaffold(
        leading: bar,
        body: ErrorState(titleKey: 'kyErrT', onRetry: retryLoad, pad: false),
      );
    }
    if (loading) {
      return FlowScaffold(
        leading: bar,
        body: const Column(
          children: [
            Skeleton(height: Sp.s16 * 2),
            SizedBox(height: Sp.s3),
            Skeleton(height: Sp.s16),
          ],
        ),
      );
    }
    Widget big(IconData i, Color bg, Color fg, String t, String b) => AppCard(
      child: Column(
        children: [
          Container(
            width: Sp.s16,
            height: Sp.s16,
            decoration: BoxDecoration(color: bg, borderRadius: Rd.lgR),
            child: Icon(i, size: 32, color: fg),
          ),
          const SizedBox(height: Sp.s3),
          Text(t, style: context.tt.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: Sp.s1),
          Text(
            b,
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
    switch (cs.kyc) {
      case KycStatus.approved:
        return FlowScaffold(
          leading: bar,
          topPad: Sp.s4,
          body: big(
            LucideIcons.circleCheck,
            c.successSubtle,
            c.success,
            ref.t('kyAT'),
            ref.t('kyAB'),
          ),
          footer: PrimaryButton(
            label: ref.t('kyAGo'),
            onPressed: () => context.pushReplacement('/pickup'),
          ),
        );
      case KycStatus.rejected:
        return FlowScaffold(
          leading: bar,
          topPad: Sp.s3,
          body: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              MessageBanner(
                kind: MsgKind.error,
                title: ref.t('kyRT'),
                body: ref.t('kyRB'),
              ),
              const SizedBox(height: Sp.s3),
              AppCard(
                child: Column(
                  children: [
                    for (final k in const ['kyRs1', 'kyRs2'])
                      Padding(
                        padding: EdgeInsets.only(
                          bottom: k == 'kyRs1' ? Sp.s3 : 0,
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const IconTile(LucideIcons.circleAlert, size: 16),
                            const SizedBox(width: Sp.s3),
                            Expanded(
                              child: Text(
                                ref.t(k),
                                style: context.tt.bodyMedium,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(top: Sp.s2),
                child: Text(
                  ref.t('kyHhNote'),
                  style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                ),
              ),
            ],
          ),
          footer: PrimaryButton(
            label: ref.t('kyRGo'),
            onPressed: () {
              ref
                  .read(kycDraftProvider.notifier)
                  .update((x) => x.copyWith(gstDoc: false, gstPath: '', confirmed: false));
              context.pushReplacement('/kyc');
            },
          ),
        );
      case KycStatus.none:
        return FlowScaffold(
          leading: bar,
          topPad: Sp.s3,
          body: MessageBanner(
            kind: MsgKind.info,
            title: ref.t('kT'),
            body: ref.t('kN'),
          ),
          footer: PrimaryButton(
            label: ref.t('kAN'),
            onPressed: () => context.pushReplacement('/kyc'),
          ),
        );
      case KycStatus.pending:
        return FlowScaffold(
          leading: bar,
          topPad: Sp.s4,
          body: Column(
            children: [
              big(
                LucideIcons.clock,
                c.sunken,
                c.text,
                ref.t('kyPT'),
                ref.t('kyPB'),
              ),
              const SizedBox(height: Sp.s3),
              AppCard(
                child: Column(
                  children: [
                    SumRow(
                      ref.t('kyBiz'),
                      d.biz.isEmpty ? 'Sharma Plastics' : d.biz,
                    ),
                    SumRow('GST', d.gst.isEmpty ? '07AAACS1234A1Z5' : d.gst),
                    SumRow('PAN', _mask(d.pan.isEmpty ? 'AAACS1234A' : d.pan)),
                  ],
                ),
              ),
              if (_still)
                Padding(
                  padding: const EdgeInsets.only(top: Sp.s3),
                  child: Text(
                    ref.t('kyPStill'),
                    textAlign: TextAlign.center,
                    style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                  ),
                ),
            ],
          ),
          footer: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              PrimaryButton(label: ref.t('kyPHome'), onPressed: home),
              Center(
                child: TextBtn(
                  label: ref.t('kyPRef'),
                  onPressed: _checking ? null : _check,
                ),
              ),
            ],
          ),
        );
    }
  }
}
