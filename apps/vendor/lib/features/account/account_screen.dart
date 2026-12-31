import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/session.dart';
import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/developer_credit.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../../data/vendor_data.dart';
import 'plan_lines.dart';

/// Reason codes the server knows (`VENDOR_DELETE_REASONS` in backend/src/vendor/profile.ts); labels are `dlr_<code>`.
const deleteReasonCodes = ['few_orders', 'plan_cost', 'closed_business', 'hard_to_use', 'other'];

class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key, this.startOnCats = false});
  final bool startOnCats;
  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  late bool _editCats = widget.startOnCats;
  late Set<String> _draft = {...ref.read(profileProvider).cats};
  bool _catErr = false;

  void _openCats() => setState(() {
        _draft = {...ref.read(profileProvider).cats};
        _catErr = false;
        _editCats = true;
      });

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !_editCats,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _editCats = false);
      },
      child: _editCats ? _cats() : _main(),
    );
  }

  // ------------------------------------------------------------- scrap types

  Widget _cats() {
    final serve = ref.watch(profileProvider).serve;
    final catalog = ref.watch(catalogProvider);

    Widget group(String titleKey, List<String> list) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const SizedBox(height: Sp.s6),
          Text(ref.t(titleKey), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s3),
          Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
            for (final k in list)
              ChoiceChipX(
                label: ref.catName(k),
                selected: _draft.contains(k),
                onTap: () => setState(() {
                  _draft.contains(k) ? _draft.remove(k) : _draft.add(k);
                  if (_draft.isNotEmpty) _catErr = false;
                }),
              ),
          ]),
        ]);

    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s2, Sp.s2, Sp.s4, 0),
        child: Row(children: [
          BackBtn(onTap: () => setState(() => _editCats = false)),
          Text(ref.t('cT'), style: context.tt.labelLarge),
        ]),
      ),
      Expanded(
        child: ListView(padding: const EdgeInsets.all(Sp.s4), children: [
          Text(ref.t('cB'), style: context.tt.bodyLarge!.copyWith(color: context.c.textMuted)),
          if (catalog.server)
            for (final g in catalog.categories) group(g.title, g.keys)
          else ...[
            if (serve != Serve.industry) group('gH', householdCats),
            if (serve != Serve.household) group('gI', industryCats),
          ],
          if (_catErr) ...[const SizedBox(height: Sp.s4), FieldMsg(ref.t('cNone'))],
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s3),
        child: PrimaryButton(
          label: ref.t('cSave'),
          onPressed: () async {
            if (_draft.isEmpty) {
              setState(() => _catErr = true);
              return;
            }
            try {
              await ref.read(vendorRepoProvider).setCategories(_draft.toList());
            } catch (e) {
              if (mounted) showToast(context, ref.errText(e));
              return;
            }
            if (!mounted) return;
            ref.read(profileProvider.notifier).setCats(_draft);
            setState(() => _editCats = false);
            showToast(context, ref.t('cSaved'));
          },
        ),
      ),
    ]);
  }

  // ------------------------------------------------------------------- main

  Widget _main() {
    final async = ref.watch(accountProvider);
    final head = Padding(
      padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s2),
      child: Align(alignment: Alignment.centerLeft, child: Text(ref.t('aT'), style: context.tt.titleMedium)),
    );

    return async.when(
      loading: () => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head,
        const Padding(
          padding: EdgeInsets.all(Sp.s4),
          child: Column(children: [Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16 * 2), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16 * 3)]),
        ),
      ]),
      error: (_, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        head,
        Padding(
          padding: const EdgeInsets.all(Sp.s4),
          child: Column(children: [
            MessageBanner(kind: MsgKind.error, title: ref.t('aErrT'), body: ref.t('errB')),
            const SizedBox(height: Sp.s4),
            PrimaryButton(label: ref.t('retry'), onPressed: () => ref.invalidate(accountProvider)),
          ]),
        ),
      ]),
      data: _loaded(head),
    );
  }

  Widget Function(AccountInfo) _loaded(Widget head) => (a) {
        final c = context.c;
        final lang = ref.watch(langProvider);
        final cats = ref.watch(profileProvider).cats;
        final ini = a.shop.trim().isEmpty ? 'S' : a.shop.trim()[0].toUpperCase();

        final (sampleName, sampleNote, planBtn) = switch (a.sub) {
          SubStatus.trial => (ref.t('aPlanTrial'), ref.t('aPlanTrialR'), ref.t('aPlanChoose')),
          SubStatus.active => (ref.t('aPlanM'), ref.t('aPlanR'), ref.t('aPlanB')),
          _ => (ref.t('aPlanEnd'), ref.t('aPlanEndR'), ref.t('aPlanRenew')),
        };
        final ended = a.sub == SubStatus.expired || a.sub == SubStatus.grace;
        final (planName, planNote) = planLines(ref, a, sampleName, sampleNote);

        Widget navRow(IconData icon, String title, String? sub, VoidCallback onTap) => InkWell(
              onTap: onTap,
              child: Container(
                constraints: const BoxConstraints(minHeight: Sp.s12),
                padding: const EdgeInsets.symmetric(vertical: Sp.s3),
                decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
                child: Row(children: [
                  IconTile(icon, size: 16),
                  const SizedBox(width: Sp.s3),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(title, style: context.tt.labelMedium),
                      if (sub != null) Text(sub, style: context.tt.bodySmall),
                    ]),
                  ),
                  Icon(Icons.chevron_right, color: c.textMuted),
                ]),
              ),
            );

        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          head,
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.refresh(accountProvider.future),
              child: ListView(padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4), children: [
                AppCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Container(
                        width: Sp.s12,
                        height: Sp.s12,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: c.successSubtle, borderRadius: Rd.lgR),
                        child: Text(ini, style: context.tt.titleMedium!.copyWith(color: c.success)),
                      ),
                      const SizedBox(width: Sp.s3),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(a.shop, style: context.tt.labelLarge),
                          Text('${a.owner} · +91 ${a.phone}', style: context.tt.bodySmall),
                        ]),
                      ),
                    ]),
                    const SizedBox(height: Sp.s2),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: Sp.s2, vertical: 2),
                      decoration: BoxDecoration(color: c.successSubtle, borderRadius: BorderRadius.circular(999)),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(Icons.verified_user_outlined, size: 16, color: c.success),
                        const SizedBox(width: Sp.s1),
                        Text(ref.t('aKyc'), style: context.tt.bodySmall!.copyWith(color: c.success, fontWeight: FontWeight.w500)),
                      ]),
                    ),
                  ]),
                ),
                const SizedBox(height: Sp.s3),
                AppCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(ref.t('aPlanT'), style: context.tt.bodySmall),
                    const SizedBox(height: Sp.s1),
                    Row(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                      Text(planName, style: context.tt.titleMedium),
                      Text(planNote, style: context.tt.bodySmall!.copyWith(color: ended ? c.dangerText : c.textMuted)),
                    ]),
                    const SizedBox(height: Sp.s3),
                    a.sub == SubStatus.active
                        ? SecondaryButton(label: planBtn, onPressed: () => context.push('/plan-manage'))
                        : PrimaryButton(label: planBtn, onPressed: () => context.push('/plan-manage')),
                  ]),
                ),
                const SizedBox(height: Sp.s3),
                navRow(Icons.storefront_outlined, ref.t('aShop'), ref.t('aShopS'), () => context.push('/shop-details')),
                navRow(Icons.inventory_2_outlined, ref.t('aCats'), ref.t('aCatsS', {'n': cats.length}), _openCats),
                Container(
                  constraints: const BoxConstraints(minHeight: Sp.s12),
                  padding: const EdgeInsets.symmetric(vertical: Sp.s3),
                  decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
                  child: Row(children: [
                    const IconTile(Icons.translate, size: 16),
                    const SizedBox(width: Sp.s3),
                    Expanded(child: Text(ref.t('aLang'), style: context.tt.labelMedium)),
                    ChoiceChipX(label: 'English', selected: lang == 'en', onTap: () => ref.read(langProvider.notifier).set('en')),
                    const SizedBox(width: Sp.s2),
                    ChoiceChipX(label: 'हिन्दी', selected: lang == 'hi', onTap: () => ref.read(langProvider.notifier).set('hi')),
                  ]),
                ),
                navRow(Icons.verified_user_outlined, ref.ta('kdT'), ref.ta('kdS'), () => context.push('/kyc-docs')),
                navRow(Icons.notifications_none, ref.t('nfT'), ref.t('nfS'), () => context.push('/notifications')),
                navRow(Icons.lock_open_outlined, ref.tw('acPerm'), ref.tw('acPermS'), () => context.push('/permissions')),
                navRow(Icons.chat_bubble_outline, ref.t('aHelp'), ref.t('aHelpS'), () => context.push('/help')),
                navRow(Icons.privacy_tip_outlined, ref.t('lgT'), null, () => context.push('/privacy')),
                navRow(Icons.description_outlined, ref.t('lgTT'), null, () => context.push('/terms')),
                const SizedBox(height: Sp.s3),
                Center(
                  child: TextButton(
                    onPressed: _confirmLogout,
                    child: Text(ref.t('aOut'), style: context.tt.labelLarge!.copyWith(color: c.dangerText)),
                  ),
                ),
                Center(
                  child: TextButton(
                    onPressed: _confirmDelete,
                    child: Text(ref.t('dlT'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
                  ),
                ),
                const SizedBox(height: Sp.s3),
                const DeveloperCredit(),
              ]),
            ),
          ),
        ]);
      };

  /// Play Store requires in-app deletion (BACKEND_SPEC section 6). Says exactly what goes and what stays.
  Future<void> _confirmDelete() async {
    final why = await _askDeleteReason();
    if (why == null || !mounted) return;
    try {
      await ref.read(vendorRepoProvider).requestDeletion(reason: why.$1, note: why.$2);
      await ref.read(authRepoProvider).signOut();
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
      return;
    }
    clearSession(ref);
    if (mounted) context.go('/splash');
  }

  /// Sheet that says what goes and what stays, and asks why (preset reason, optional note). Null = kept the account.
  Future<(String, String)?> _askDeleteReason() {
    final c = context.c;
    final note = TextEditingController();
    return showModalBottomSheet<(String, String)>(
      context: context,
      isScrollControlled: true,
      backgroundColor: c.surface,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
      builder: (ctx) {
        String? reason;
        bool missing = false;
        return StatefulBuilder(
          builder: (ctx, setState) => Consumer(
            builder: (ctx, ref, _) => SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4 + MediaQuery.of(ctx).viewInsets.bottom),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ref.t('dlT'), style: ctx.tt.titleMedium),
                const SizedBox(height: Sp.s2),
                Text(ref.t('dlB'), style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted)),
                const SizedBox(height: Sp.s3),
                Text(ref.t('dlWhy'), style: ctx.tt.labelMedium),
                const SizedBox(height: Sp.s2),
                Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
                  for (final code in deleteReasonCodes)
                    ChoiceChipX(
                      label: ref.t('dlr_$code'),
                      selected: reason == code,
                      onTap: () => setState(() {
                        reason = code;
                        missing = false;
                      }),
                    ),
                ]),
                if (missing) FieldMsg(ref.t('dlPick')),
                const SizedBox(height: Sp.s3),
                LabeledField(label: ref.t('dlNote'), controller: note, hint: ref.t('dlNoteHint'), maxLength: 300, minLines: 2, maxLines: 3),
                const SizedBox(height: Sp.s3),
                PrimaryButton(label: ref.t('dlKeep'), onPressed: () => Navigator.pop(ctx)),
                Center(
                  child: TextButton(
                    onPressed: () {
                      if (reason == null) {
                        setState(() => missing = true);
                        return;
                      }
                      Navigator.pop(ctx, (reason!, note.text.trim()));
                    },
                    child: Text(ref.t('dlGo'), style: ctx.tt.labelLarge!.copyWith(color: ctx.c.dangerText)),
                  ),
                ),
              ]),
            ),
          ),
        );
      },
    ).whenComplete(note.dispose);
  }

  Future<void> _confirmLogout() async {
    final c = context.c;
    final go = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: c.surface,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
      builder: (ctx) => Consumer(
        builder: (ctx, ref, _) => Padding(
          padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('oConfT'), style: ctx.tt.titleMedium),
            const SizedBox(height: Sp.s2),
            Text(ref.t('oConfB'), style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted)),
            const SizedBox(height: Sp.s4),
            PrimaryButton(label: ref.t('oCancel'), onPressed: () => Navigator.pop(ctx, false)),
            Center(child: TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text(ref.t('oConf'), style: ctx.tt.labelLarge!.copyWith(color: ctx.c.dangerText)))),
          ]),
        ),
      ),
    );
    if (go != true || !mounted) return;
    // Stop offers coming to a signed-out phone. Signing out must work offline too.
    try {
      await ref.read(homeRepoProvider).setOnline(false);
    } catch (_) {}
    await ref.read(authRepoProvider).signOut();
    if (!mounted) return;
    clearSession(ref);
    if (mounted) context.go('/splash');
  }
}
