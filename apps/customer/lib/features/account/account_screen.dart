import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/errors.dart';
import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/developer_credit.dart';
import '../../core/widgets/load_states.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../home/common.dart';
import 'account_extra_screens.dart';
import 'ratings_screens.dart';

/// `.row` with a 28 px tile, label + caption, trailing widget, bottom divider.
class _Row extends StatelessWidget {
  const _Row({
    required this.icon,
    required this.title,
    this.sub,
    this.trailing,
    this.onTap,
    this.divider = true,
  });
  final IconData icon;
  final String title;
  final String? sub;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool divider;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return InkWell(
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: Sp.s12),
        padding: const EdgeInsets.symmetric(vertical: Sp.s3),
        decoration: BoxDecoration(
          border: divider ? Border(bottom: BorderSide(color: c.border)) : null,
        ),
        child: Row(
          children: [
            IconTile(icon, size: 16, box: 28),
            const SizedBox(width: Sp.s3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: context.tt.labelMedium),
                  if (sub != null)
                    Text(
                      sub!,
                      style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                    ),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      ),
    );
  }
}

/// Prototype `SC.cacct` main view.
class AccountTab extends ConsumerStatefulWidget {
  const AccountTab({super.key});
  @override
  ConsumerState<AccountTab> createState() => _AccountTabState();
}

class _AccountTabState extends ConsumerState<AccountTab> with LoadStateMixin {
  @override
  void initState() {
    super.initState();
    startLoad('account', load: ref.read(customerProvider.notifier).load);
  }

  bool _startingBiz = false;

  /// Creates the business profile, makes it the open one and goes on to the business details (KYC).
  Future<void> _startBusiness() async {
    setState(() => _startingBiz = true);
    try {
      await ref.read(customerProvider.notifier).createIndustry();
      if (!mounted) return;
      context.push(ref.read(customerProvider).kyc == KycStatus.none ? '/kyc' : '/kyc-status');
    } catch (e) {
      if (mounted) showToast(context, errorText(ref, e));
    } finally {
      if (mounted) setState(() => _startingBiz = false);
    }
  }

  Widget _profileRow(CustomerState cs, Profile p, String sub) {
    final c = context.c;
    final active = cs.active == p;
    return _Row(
      icon: profileIcon(p),
      title: profileLabel(ref, p),
      sub: sub,
      trailing: active
          ? StatusChip(
              label: ref.t('acActive'),
              icon: LucideIcons.check,
              bg: c.primarySubtle,
              fg: c.primary,
            )
          : ChoiceChipX(
              label: ref.t('acSwitch'),
              selected: false,
              onTap: () => ref.read(customerProvider.notifier).switchTo(p),
            ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = ref.watch(customerProvider);
    final c = context.c;
    final lang = ref.watch(langProvider);
    final phone = ref.watch(phoneProvider);
    final addrCount = ref
        .watch(addressesProvider)
        .where((a) => a.profile == cs.active)
        .length;
    final head = Container(
      constraints: const BoxConstraints(minHeight: Sp.s12),
      padding: const EdgeInsets.only(left: Sp.s4),
      alignment: Alignment.centerLeft,
      child: Text(ref.t('acT'), style: context.tt.labelLarge),
    );
    if (loadFailed) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          head,
          ErrorState(titleKey: 'acErrT', onRetry: retryLoad),
        ],
      );
    }
    if (loading) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          head,
          const Padding(
            padding: EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, 0),
            child: Column(
              children: [
                Skeleton(height: Sp.s16),
                SizedBox(height: Sp.s3),
                Skeleton(height: Sp.s16 * 2),
                SizedBox(height: Sp.s3),
                Skeleton(height: Sp.s16 * 3),
              ],
            ),
          ),
        ],
      );
    }
    final name = cs.name.trim();
    final nameShown = name.isEmpty ? '-' : name;

    // Every customer starts as a household customer. The business card below lets them ask for the industry profile (KYC follows).
    final profiles = !cs.both
        ? AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('acBizT'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s1),
                Text(
                  ref.t('acBizS'),
                  style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                ),
                const SizedBox(height: Sp.s2),
                PrimaryButton(
                  label: ref.t(_startingBiz ? 'acBizBusy' : 'acBizA'),
                  loading: _startingBiz,
                  icon: LucideIcons.building2,
                  onPressed: _startBusiness,
                ),
              ],
            ),
          )
        : AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ref.t('acProf'), style: context.tt.labelMedium),
                const SizedBox(height: Sp.s1),
                _profileRow(cs, Profile.household, ref.t('cHhS')),
                _profileRow(
                  cs,
                  Profile.industry,
                  ref.t(
                    kycKey(cs.kyc) == 'cKycA'
                        ? 'acKycA'
                        : kycKey(cs.kyc).replaceFirst('cKyc', 'acKyc'),
                  ),
                ),
                if (cs.kyc != KycStatus.approved)
                  Padding(
                    padding: const EdgeInsets.only(top: Sp.s1),
                    child: TextBtn(
                      label: ref.t(
                        cs.kyc == KycStatus.none
                            ? 'kAN'
                            : cs.kyc == KycStatus.rejected
                            ? 'kRejA'
                            : 'kA',
                      ),
                      compact: true,
                      flush: true,
                      onPressed: () => context.push(
                        cs.kyc == KycStatus.none ? '/kyc' : '/kyc-status',
                      ),
                    ),
                  ),
              ],
            ),
          );

    Widget langChip(String k, String l) => ChoiceChipX(
      label: l,
      selected: lang == k,
      onTap: () => ref.read(langProvider.notifier).set(k),
    );

    return Column(
      children: [
        head,
        Expanded(
          child: RefreshList(
            onRefresh: ref.read(customerProvider.notifier).load,
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
            children: [
              AppCard(
                child: Row(
                  children: [
                    Container(
                      width: Sp.s12,
                      height: Sp.s12,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: c.successSubtle,
                        borderRadius: Rd.lgR,
                      ),
                      child: Text(
                        nameShown.characters.first.toUpperCase(),
                        style: context.tt.titleMedium!.copyWith(
                          color: c.success,
                        ),
                      ),
                    ),
                    const SizedBox(width: Sp.s3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(nameShown, style: context.tt.labelLarge),
                          Text(
                            '+91 ${phone.length == 10 ? '${phone.substring(0, 5)} ${phone.substring(5)}' : phone}',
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
              const SizedBox(height: Sp.s3),
              profiles,
              const SizedBox(height: Sp.s3),
              _Row(
                icon: LucideIcons.keyRound,
                title: ref.t('pinT'),
                sub: ref.t(cs.pin == null ? 'pinNone' : 'pinN'),
                trailing: Text(
                  cs.pin ?? '',
                  style: context.tt.titleMedium!.copyWith(letterSpacing: 3, fontWeight: FontWeight.w700),
                ),
              ),
              _Row(
                icon: LucideIcons.mapPin,
                title: ref.t('acAddr'),
                sub: ref.t('acAddrS', {'n': addrCount}),
                trailing: Icon(
                  LucideIcons.chevronRight,
                  size: 20,
                  color: c.text,
                ),
                onTap: () => context.push('/addresses'),
              ),
              _Row(
                icon: LucideIcons.star,
                title: ref.t('acRr'),
                sub: ratingsSub(ref, cs.active),
                trailing: Icon(
                  LucideIcons.chevronRight,
                  size: 20,
                  color: c.text,
                ),
                onTap: () => context.push('/ratings'),
              ),
              _Row(
                icon: LucideIcons.messageCircle,
                title: ref.t('acLang'),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    langChip('en', 'English'),
                    const SizedBox(width: Sp.s2),
                    langChip('hi', 'हिन्दी'),
                  ],
                ),
              ),
              _Row(
                icon: LucideIcons.bell,
                title: ref.t('acNotif'),
                sub: ref.t('acSub', {
                  'a': ref.watch(notifPrefsProvider).onCount,
                  'b': 3,
                }),
                trailing: Icon(
                  LucideIcons.chevronRight,
                  size: 20,
                  color: c.text,
                ),
                onTap: () => context.push('/notifications'),
              ),
              _Row(
                icon: LucideIcons.shieldCheck,
                title: ref.t('acPerm'),
                sub: ref.t('acPermS'),
                trailing: Icon(LucideIcons.chevronRight, size: 20, color: c.text),
                onTap: () => context.push('/permissions'),
              ),
              _Row(
                icon: LucideIcons.messageCircle,
                title: ref.t('acHelp'),
                sub: ref.t('acHelpS'),
                trailing: Icon(
                  LucideIcons.chevronRight,
                  size: 20,
                  color: c.text,
                ),
                onTap: () => context.push('/help'),
              ),
              _Row(
                icon: LucideIcons.shieldCheck,
                title: ref.t('acPriv'),
                sub: ref.t('acPrivS'),
                trailing: Icon(
                  LucideIcons.chevronRight,
                  size: 20,
                  color: c.text,
                ),
                onTap: () => context.push('/privacy'),
              ),
              _Row(
                icon: LucideIcons.fileText,
                title: ref.t('acTerms'),
                sub: ref.t('acTermsS'),
                trailing: Icon(
                  LucideIcons.chevronRight,
                  size: 20,
                  color: c.text,
                ),
                onTap: () => context.push('/terms'),
                divider: false,
              ),
              const SizedBox(height: Sp.s3),
              Align(
                alignment: Alignment.centerLeft,
                child: TextBtn(
                  label: ref.t('acOut'),
                  danger: true,
                  flush: true,
                  onPressed: () => _logoutSheet(context),
                ),
              ),
              const SizedBox(height: Sp.s3),
              const DeveloperCredit(),
            ],
          ),
        ),
      ],
    );
  }

  void _logoutSheet(BuildContext context) {
    showAppSheet<void>(context, (ctx) {
      return Consumer(
        builder: (ctx, r, _) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(r.t('oT'), style: ctx.tt.titleMedium),
              const SizedBox(height: Sp.s2),
              Text(
                r.t('oB'),
                style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted),
              ),
              const SizedBox(height: Sp.s4),
              PrimaryButton(
                label: r.t('oStay'),
                onPressed: () => Navigator.of(ctx).pop(),
              ),
              Center(
                child: TextBtn(
                  label: r.t('oGo'),
                  danger: true,
                  onPressed: () async {
                    Navigator.of(ctx).pop();
                    r.read(ordersProvider.notifier).clear();
                    await r.read(customerProvider.notifier).signOut();
                    if (context.mounted) context.go('/login');
                  },
                ),
              ),
            ],
          );
        },
      );
    });
  }
}

/// Sub-screen bar: back + title (prototype `acSub`).
Widget _subBar(WidgetRef ref, BuildContext context, String title) => Row(
  children: [
    BackBtn(onTap: () => context.goBack()),
    Text(title, style: context.tt.labelLarge),
  ],
);

/// Prototype `view==='addr'`.
class AddressesScreen extends ConsumerWidget {
  const AddressesScreen({super.key});

  Future<void> _confirmDelete(BuildContext context, WidgetRef ref, Address a) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(ref.t('adDelQ')),
        content: Text(ref.t('adDelB')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(ref.t('adCancel'))),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text(ref.t('adDel'))),
        ],
      ),
    );
    if (ok == true) {
      try {
        await ref.read(addressesProvider.notifier).remove(a.id);
      } catch (e) {
        if (context.mounted) showToast(context, errorText(ref, e));
      }
    }
  }
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cs = ref.watch(customerProvider);
    final c = context.c;
    final list = ref
        .watch(addressesProvider)
        .where((a) => a.profile == cs.active)
        .toList();
    return FlowScaffold(
      onRefresh: ref.read(addressesProvider.notifier).load,
      leading: _subBar(ref, context, ref.t('adT2')),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('adB', {'p': profileLabel(ref, cs.active)}),
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          if (list.isEmpty)
            EmptyCard(
              icon: LucideIcons.mapPin,
              title: ref.t('adEmptyT'),
              body: ref.t('adEmptyB'),
            )
          else
            for (final a in list)
              _Row(
                icon: LucideIcons.mapPin,
                title: a.label,
                sub: '${a.line}, ${a.area}',
                onTap: () => context.push('/add-address', extra: a),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (a.isDefault)
                      StatusChip(
                        label: ref.t('adDef'),
                        bg: c.primarySubtle,
                        fg: c.primary,
                      ),
                    IconBtn(
                      icon: LucideIcons.pencil,
                      size: 18,
                      label: ref.t('adEdit'),
                      onTap: () => context.push('/add-address', extra: a),
                    ),
                    IconBtn(
                      icon: LucideIcons.trash2,
                      size: 18,
                      label: ref.t('adDel'),
                      onTap: () => _confirmDelete(context, ref, a),
                    ),
                  ],
                ),
              ),
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('adAdd2'),
        icon: LucideIcons.plus,
        onPressed: () => context.push('/add-address'),
      ),
    );
  }
}
