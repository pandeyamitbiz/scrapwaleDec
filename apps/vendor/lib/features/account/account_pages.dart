
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/account_data.dart';
import '../../core/launch/launcher.dart';
import '../../data/models.dart';
import '../../data/support_phone.dart';
import '../../core/capture/capture.dart';
import '../../data/repositories.dart';
import '../../data/vendor_data.dart';
import '../home/home_screen.dart';
import '../setup/setup_screens.dart';
import '../trip/trip_screen.dart' show confirmSheet;
import 'plan_lines.dart';

/// Shared bottom sheet shell (5.6 Bottom sheet).
Future<T?> showInfoSheet<T>(BuildContext context, Widget Function(BuildContext) builder) {
  final c = context.c;
  return showModalBottomSheet<T>(
    context: context,
    backgroundColor: c.surface,
    showDragHandle: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
    builder: builder,
  );
}

Widget _heading(BuildContext context, String text, {double top = Sp.s6}) =>
    Padding(padding: EdgeInsets.only(top: top, bottom: Sp.s3), child: Text(text, style: context.tt.labelMedium));

Widget _errorBlock(WidgetRef ref, String titleKey, VoidCallback retry) => Column(children: [
      MessageBanner(kind: MsgKind.error, title: ref.t(titleKey), body: ref.t('errB')),
      const SizedBox(height: Sp.s4),
      PrimaryButton(label: ref.t('retry'), onPressed: retry),
    ]);

// ============================================================== manage plan

class ManagePlanScreen extends ConsumerStatefulWidget {
  const ManagePlanScreen({super.key});
  @override
  ConsumerState<ManagePlanScreen> createState() => _ManagePlanState();
}

class _ManagePlanState extends ConsumerState<ManagePlanScreen> {
  String? _plan; // the one tapped; the first option until then
  bool _busy = false, _redeeming = false;
  Object? _failed;
  final _code = TextEditingController();
  late final AppLifecycleListener _resume;

  @override
  void initState() {
    super.initState();
    // Back from the payment page in the browser: ask the server what the plan is now.
    _resume = AppLifecycleListener(onResume: () {
      ref.invalidate(accountProvider);
      ref.invalidate(paymentsProvider);
    });
  }

  @override
  void dispose() {
    _resume.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _redeem() async {
    final code = _code.text.trim();
    if (code.isEmpty) return;
    setState(() => _redeeming = true);
    try {
      final ends = await ref.read(billingRepoProvider).redeem(code);
      if (!mounted) return;
      _code.clear();
      ref.invalidate(accountProvider);
      showToast(context, ref.ta('couponOk', {'d': fmtDate(ref.read(langProvider), ends)}));
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    } finally {
      if (mounted) setState(() => _redeeming = false);
    }
  }

  Future<void> _pay(String planId) async {
    setState(() {
      _busy = true;
      _failed = null;
    });
    try {
      final billing = ref.read(billingRepoProvider);
      final page = await billing.checkoutPage(planId);
      if (page != null) {
        if (!await launchUrl(page, mode: LaunchMode.externalApplication) && mounted) setState(() => _failed = false);
        return;
      }
      final ok = await billing.pay(planId);
      if (!mounted) return;
      if (ok) {
        HapticFeedback.mediumImpact();
        ref.invalidate(accountProvider);
        ref.invalidate(paymentsProvider);
        showToast(context, ref.t('mpPaid'));
      } else {
        setState(() => _failed = false);
      }
    } catch (e) {
      if (mounted) setState(() => _failed = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _invoice(PaymentRecord p) {
    showInfoSheet<void>(
      context,
      (ctx) => Consumer(
        builder: (ctx, ref, _) {
          final lang = ref.watch(langProvider);
          Widget line(String k, String v) => Padding(
                padding: const EdgeInsets.symmetric(vertical: Sp.s2),
                child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  Text(ref.t(k), style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted)),
                  Text(v, style: ctx.tt.labelMedium),
                ]),
              );
          return Padding(
            padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ref.t('mpInv'), style: ctx.tt.titleMedium),
              const SizedBox(height: Sp.s3),
              line('mpInvNo', p.invoiceNo),
              line('mpDate', fmtDate(lang, p.date)),
              line('mpPlan', p.planName ?? ref.t(p.planId == 'm' ? 'mo' : 'yr')),
              line('mpAmt', rupees(p.amount)),
              const SizedBox(height: Sp.s4),
              PrimaryButton(
                label: ref.t('mpCopy'),
                icon: Icons.copy,
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: p.invoiceNo));
                  if (ctx.mounted) Navigator.pop(ctx);
                  if (mounted) showToast(context, ref.t('mpCopied'));
                },
              ),
            ]),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final lang = ref.watch(langProvider);
    final acct = ref.watch(accountProvider);
    final pays = ref.watch(paymentsProvider);
    final server = ref.watch(catalogProvider).server;
    final online = ref.watch(onlinePaymentsProvider).value ?? false;
    final options = ref.watch(planOptionsProvider).value ?? const <PlanOption>[];
    final chosen = options.where((p) => p.id == _plan).firstOrNull ?? options.firstOrNull;

    final current = acct.when(
      loading: () => const Skeleton(height: Sp.s16 * 2),
      error: (_, _) => _errorBlock(ref, 'aErrT', () => ref.invalidate(accountProvider)),
      data: (a) {
        final (sampleName, sampleNote) = switch (a.sub) {
          SubStatus.trial => (ref.t('aPlanTrial'), ref.t('aPlanTrialR')),
          SubStatus.active => (ref.t('aPlanM'), ref.t('aPlanR')),
          _ => (ref.t('aPlanEnd'), ref.t('aPlanEndR')),
        };
        final ended = a.sub == SubStatus.expired || a.sub == SubStatus.grace;
        final (name, note) = planLines(ref, a, sampleName, sampleNote);
        return AppCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('aPlanT'), style: context.tt.bodySmall),
            const SizedBox(height: Sp.s1),
            Row(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Text(name, style: context.tt.titleMedium),
              Flexible(child: Text(note, textAlign: TextAlign.end, style: context.tt.bodySmall!.copyWith(color: ended ? c.dangerText : c.textMuted))),
            ]),
          ]),
        );
      },
    );

    Widget history() => pays.when(
          loading: () => const Column(children: [Skeleton(height: Sp.s12), SizedBox(height: Sp.s2), Skeleton(height: Sp.s12)]),
          error: (_, _) => _errorBlock(ref, 'errT', () => ref.invalidate(paymentsProvider)),
          data: (list) => list.isEmpty
              ? Text(ref.t('mpNone'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted))
              : Column(children: [
                  for (final p in list)
                    InkWell(
                      onTap: () => _invoice(p),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: Sp.s12),
                        padding: const EdgeInsets.symmetric(vertical: Sp.s3),
                        decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
                        child: Row(children: [
                          const IconTile(Icons.receipt_long_outlined, size: 16),
                          const SizedBox(width: Sp.s3),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(p.planName ?? ref.t(p.planId == 'm' ? 'mo' : 'yr'), style: context.tt.labelMedium),
                              Text('${fmtDate(lang, p.date)} · ${p.invoiceNo}', style: context.tt.bodySmall),
                            ]),
                          ),
                          Text(rupees(p.amount), style: context.tt.labelLarge),
                          Icon(Icons.chevron_right, color: c.textMuted),
                        ]),
                      ),
                    ),
                ]),
        );

    return FlowScaffold(
      leading: BackBtn(onTap: () => context.goBack()),
      onRefresh: () async {
        ref.invalidate(planOptionsProvider);
        ref.invalidate(paymentsProvider);
        ref.invalidate(accountProvider);
        await ref.read(accountProvider.future);
      },
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('mpT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('plB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s4),
        current,
        _heading(context, ref.t('mpChoose')),
        for (final p in options) ...[
          OptionTile(
            selected: chosen?.id == p.id,
            onTap: () => setState(() => _plan = p.id),
            title: p.name ?? ref.t(p.yearly ? 'yr' : 'mo'),
            subtitle: p.name == null ? ref.t(p.yearly ? 'yrS' : 'moS') : ref.ta(p.yearly ? 'yearly' : 'monthly'),
            trailing: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(rupees(p.amount), style: context.tt.displayMedium),
              if (p.name == null && p.yearly) Text(ref.t('save'), style: context.tt.bodySmall!.copyWith(color: c.success)),
            ]),
          ),
          const SizedBox(height: Sp.s3),
        ],
        if (_failed != null)
          MessageBanner(kind: MsgKind.error, title: ref.t('payFT'), body: _failed == false ? ref.t('payFB') : ref.errText(_failed!))
        else
          MessageBanner(kind: MsgKind.info, body: !server ? ref.t('payInfo') : ref.ta(online ? 'payWeb' : 'payNa')),
        if (server) ...[
          const SizedBox(height: Sp.s4),
          LabeledField(label: ref.ta('couponL'), controller: _code, hint: ref.ta('couponPh'), capitalize: true),
          const SizedBox(height: Sp.s2),
          SecondaryButton(label: ref.ta('couponGo'), onPressed: _redeeming ? null : _redeem),
        ],
        _heading(context, ref.t('mpHist')),
        history(),
      ]),
      footer: !online || chosen == null ? null : PrimaryButton(label: ref.t('pay', {'a': rupees(chosen.amount).substring(1)}), loading: _busy, onPressed: () => _pay(chosen.id)),
    );
  }
}

// ============================================================ shop details

class ShopDetailsScreen extends ConsumerWidget {
  const ShopDetailsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(shopDetailsProvider);
    return async.when(
      data: (d) => _ShopForm(initial: d),
      loading: () => FlowScaffold(
        leading: BackBtn(onTap: () => context.goBack()),
        body: const Column(children: [Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16)]),
      ),
      error: (_, _) => FlowScaffold(leading: BackBtn(onTap: () => context.goBack()), body: _errorBlock(ref, 'errT', () => ref.invalidate(shopDetailsProvider))),
    );
  }
}

class _ShopForm extends ConsumerStatefulWidget {
  const _ShopForm({required this.initial});
  final ShopDetails initial;
  @override
  ConsumerState<_ShopForm> createState() => _ShopFormState();
}

class _ShopFormState extends ConsumerState<_ShopForm> {
  late final _shop = TextEditingController(text: widget.initial.shop);
  late final _owner = TextEditingController(text: widget.initial.owner);
  late final _biz = TextEditingController(text: widget.initial.biz);
  late final _gst = TextEditingController(text: widget.initial.gst);
  Map<String, String> _errs = {};
  bool _busy = false;

  /// The form is read-only until the pencil is tapped.
  bool _editing = false;

  void _stopEditing() {
    _shop.text = widget.initial.shop;
    _owner.text = widget.initial.owner;
    _biz.text = widget.initial.biz;
    _gst.text = widget.initial.gst;
    setState(() {
      _editing = false;
      _errs = {};
    });
  }

  @override
  void dispose() {
    for (final c in [_shop, _owner, _biz, _gst]) {
      c.dispose();
    }
    super.dispose();
  }

  ShopDetails _cur() => widget.initial.copyWith(shop: _shop.text, owner: _owner.text, biz: _biz.text, gst: _gst.text.trim().toUpperCase());

  bool get _dirty {
    if (!_editing) return false;
    final a = _cur(), b = widget.initial;
    return a.shop.trim() != b.shop || a.owner.trim() != b.owner || a.needsRecheck(b);
  }

  Serve get _serve => ref.read(profileProvider).serve;

  Future<void> _save() async {
    final cur = _cur();
    final errs = cur.validate(_serve);
    if (errs.isNotEmpty) {
      setState(() => _errs = errs);
      return;
    }
    if (!_dirty) {
      context.goBack();
      return;
    }
    setState(() {
      _busy = true;
      _errs = {};
    });
    try {
      final recheck = await ref.read(shopRepoProvider).save(cur);
      if (!mounted) return;
      ref.invalidate(shopDetailsProvider);
      ref.invalidate(accountProvider);
      ref.read(homeProvider.notifier).setNames(cur.shop.trim(), cur.owner.trim());
      showToast(context, ref.t(recheck ? 'sdRecheck' : 'sdSaved'));
      context.goBack();
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showToast(context, ref.errText(e));
      }
    }
  }

  /// Asks before throwing edits away. [stay]: only leave edit mode (Cancel), do not close the screen.
  Future<void> _leave({bool stay = false}) async {
    final discard = await confirmSheet(context, title: ref.t('sdDiscT'), body: ref.t('sdDiscB'), keepLabel: ref.t('sdKeep'), actLabel: ref.t('sdDisc'), destructive: true);
    if (discard != true || !mounted) return;
    if (stay) {
      _stopEditing();
    } else {
      context.goBack();
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final needsBiz = _serve != Serve.household;
    final recheck = _cur().needsRecheck(widget.initial);
    String? err(String k) => _errs[k] == null ? null : ref.t(_errs[k]!);

    return PopScope(
      canPop: !_dirty || _busy,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: FlowScaffold(
        leading: BackBtn(onTap: () => _dirty ? _leave() : context.goBack()),
        body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(ref.t('aShop'), style: context.tt.titleLarge)),
            // Details are read-only until the vendor asks to change them.
            if (!_editing)
              IconButton.filledTonal(
                tooltip: ref.tw('sdEdit'),
                icon: const Icon(Icons.edit_outlined),
                constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
                onPressed: () => setState(() => _editing = true),
              )
            else
              TextButton(onPressed: _busy ? null : () => _dirty ? _leave(stay: true) : _stopEditing(), child: Text(ref.tw('sdCancelEdit'))),
          ]),
          const SizedBox(height: Sp.s2),
          Text(ref.t('sdB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s6),
          LabeledField(label: ref.t('shop'), controller: _shop, enabled: _editing, error: err('shop'), onChanged: (_) => setState(() {})),
          const SizedBox(height: Sp.s4),
          LabeledField(label: ref.t('owner'), controller: _owner, enabled: _editing, error: err('owner'), onChanged: (_) => setState(() {})),
          const SizedBox(height: Sp.s4),
          Text(ref.t('contact'), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s1),
          Container(
            constraints: const BoxConstraints(minHeight: Sp.s12),
            padding: const EdgeInsets.symmetric(horizontal: Sp.s4),
            decoration: BoxDecoration(color: c.sunken, borderRadius: Rd.mdR, border: Border.all(color: c.border)),
            child: Row(children: [
              Expanded(child: Text('+91 ${widget.initial.phone}', style: context.tt.bodyLarge!.copyWith(color: c.textMuted))),
              Icon(Icons.lock_outline, size: 16, color: c.textMuted),
            ]),
          ),
          Row(children: [
            Expanded(child: Text(ref.t('sdPhoneH'), style: context.tt.bodySmall)),
            TextButton(onPressed: () => context.push('/help/new', extra: 'kyc'), child: Text(ref.t('sdAsk'), style: context.tt.labelMedium!.copyWith(color: c.info))),
          ]),
          if (needsBiz) ...[
            const SizedBox(height: Sp.s2),
            LabeledField(label: ref.t('biz'), controller: _biz, enabled: _editing, error: err('biz'), onChanged: (_) => setState(() {})),
            const SizedBox(height: Sp.s4),
            LabeledField(label: ref.t('gst'), controller: _gst, enabled: _editing, error: err('gst'), maxLength: 15, capitalize: true, onChanged: (_) => setState(() {})),
          ],
          const SizedBox(height: Sp.s4),
          // The address was pinned on the map and checked, so only support can change it.
          Text(ref.t('loc'), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s1),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(Sp.s4),
            decoration: BoxDecoration(color: c.sunken, borderRadius: Rd.mdR, border: Border.all(color: c.border)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: Text(widget.initial.addr.isEmpty ? '-' : widget.initial.addr, style: context.tt.bodyLarge!.copyWith(color: c.textMuted))),
              const SizedBox(width: Sp.s2),
              Icon(Icons.lock_outline, size: 16, color: c.textMuted),
            ]),
          ),
          Row(children: [
            Expanded(child: Text(ref.tw('sdAddrLockB'), style: context.tt.bodySmall)),
            TextButton(
              onPressed: () {
                final support = ref.read(supportPhoneProvider).value;
                // With a support number the owner chats on WhatsApp at once; without one the request goes in as a ticket.
                if (support != null) {
                  openWhatsApp(context, ref, support, text: ref.tw('sdAddrMsg'));
                } else {
                  context.push('/help/new', extra: {'topic': 'other', 'message': ref.tw('sdAddrMsg')});
                }
              },
              child: Text(ref.tw('sdAddrAsk'), style: context.tt.labelMedium!.copyWith(color: c.info)),
            ),
          ]),
          if (recheck) ...[const SizedBox(height: Sp.s4), MessageBanner(kind: MsgKind.info, body: ref.t('sdRecheckB'))],
        ]),
        footer: _editing ? PrimaryButton(label: ref.t('sdSave'), loading: _busy, onPressed: _save) : null,
      ),
    );
  }
}

// ============================================================ notifications

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final p = ref.watch(notifProvider);
    final ctl = ref.read(notifProvider.notifier);

    Widget row(IconData icon, String title, String sub, bool on, ValueChanged<bool>? onChanged) => Container(
          constraints: const BoxConstraints(minHeight: Sp.s12),
          padding: const EdgeInsets.symmetric(vertical: Sp.s3),
          decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
          child: Row(children: [
            IconTile(icon, size: 16),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: context.tt.labelMedium),
                Text(sub, style: context.tt.bodySmall),
              ]),
            ),
            Semantics(label: title, toggled: on, child: Switch(value: on, onChanged: onChanged)),
          ]),
        );

    return FlowScaffold(
      leading: BackBtn(onTap: () => context.goBack()),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('nfT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('nfB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s4),
        row(Icons.notifications_active_outlined, ref.t('nfReq'), ref.t('nfReqS'), true, null),
        row(Icons.chat_bubble_outline, ref.t('nfWa'), ref.t('nfWaS'), p.whatsapp, (v) => ctl.set('whatsapp', v)),
        row(Icons.currency_rupee, ref.t('nfRates'), ref.t('nfRatesS'), p.rates, (v) => ctl.set('rates', v)),
        row(Icons.event_repeat_outlined, ref.t('nfPlan'), ref.t('nfPlanS'), p.plan, (v) => ctl.set('plan', v)),
        row(Icons.lightbulb_outline, ref.t('nfTips'), ref.t('nfTipsS'), p.tips, (v) => ctl.set('tips', v)),
        const SizedBox(height: Sp.s4),
        MessageBanner(kind: MsgKind.info, body: ref.t('nfPerm')),
      ]),
    );
  }
}


// ---------------------------------------------------------------- KYC documents

final kycDocsProvider = FutureProvider.autoDispose<KycDocs>((ref) => ref.watch(vendorRepoProvider).kycDocs());

/// Verified (approved) shops see their documents view-only. While KYC is Pending a file can be replaced.
class KycDocsScreen extends ConsumerStatefulWidget {
  const KycDocsScreen({super.key});
  @override
  ConsumerState<KycDocsScreen> createState() => _KycDocsScreenState();
}

class _KycDocsScreenState extends ConsumerState<KycDocsScreen> {
  String? _busy;

  Future<void> _replace(String kind) async {
    final path = await captureImage(context, ref);
    if (path == null || !mounted) return;
    setState(() => _busy = kind);
    try {
      await ref.read(vendorRepoProvider).replaceKycDoc(kind, path);
      ref.invalidate(kycDocsProvider);
      if (mounted) showToast(context, ref.ta('kdDone'));
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _view(String kind) async {
    try {
      final bytes = await ref.read(vendorRepoProvider).kycDocBytes(kind);
      if (!mounted) return;
      if (bytes == null) {
        showToast(context, ref.ta('kdNoView'));
        return;
      }
      await Navigator.of(context, rootNavigator: true).push(MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(ref.ta('doc_$kind'))),
          body: InteractiveViewer(child: Center(child: Image.memory(bytes))),
        ),
      ));
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final async = ref.watch(kycDocsProvider);
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.goBack()),
      onRefresh: () async {
        ref.invalidate(kycDocsProvider);
        await ref.read(kycDocsProvider.future);
      },
      body: async.when(
        loading: () => const Column(children: [Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16)]),
        error: (_, _) => _errorBlock(ref, 'errT', () => ref.invalidate(kycDocsProvider)),
        data: (d) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ref.ta('kdT'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(ref.ta(d.locked ? 'kdLocked' : d.canReplace ? 'kdPend' : 'kdOther'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s4),
          for (final it in d.items) ...[
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ref.ta('doc_${it.kind}'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s1),
                Text(
                  ref.ta(!it.sent ? 'kdNone' : it.ok == true ? 'kdOk' : it.ok == false ? 'kdRedo' : 'kdWait'),
                  style: context.tt.bodySmall!.copyWith(color: it.ok == true ? c.success : (it.ok == false || !it.sent) ? c.dangerText : c.textMuted),
                ),
                if (it.ok == false && (it.note ?? '').isNotEmpty) Text(it.note!, style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
                // View is always there. Upload or replace only while the shop is not verified.
                const SizedBox(height: Sp.s2),
                Row(children: [
                  if (it.sent) Expanded(child: SecondaryButton(label: ref.ta('kdView'), icon: Icons.visibility_outlined, onPressed: () => _view(it.kind))),
                  if (it.sent && d.canReplace) const SizedBox(width: Sp.s2),
                  if (d.canReplace)
                    Expanded(
                      child: SecondaryButton(
                        label: ref.ta(it.sent ? 'docRepl' : 'docAdd'),
                        icon: Icons.add_a_photo_outlined,
                        onPressed: _busy == null ? () => _replace(it.kind) : null,
                      ),
                    ),
                ]),
              ]),
            ),
            const SizedBox(height: Sp.s3),
          ],
        ]),
      ),
      footer: async.maybeWhen(
        data: (d) => !d.locked && !d.canReplace ? PrimaryButton(label: ref.ta('kdFix'), onPressed: () => openKyc(context, ref)) : null,
        orElse: () => null,
      ),
    );
  }
}
