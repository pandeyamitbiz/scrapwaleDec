import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';

String profileLabel(WidgetRef ref, Profile p) =>
    ref.t(p == Profile.industry ? 'ind' : 'hh');
IconData profileIcon(Profile p) =>
    p == Profile.industry ? LucideIcons.package : LucideIcons.house;

String kycKey(KycStatus k) => switch (k) {
  KycStatus.approved => 'cKycA',
  KycStatus.pending => 'cKycP',
  KycStatus.rejected => 'cKycR',
  KycStatus.none => 'cKycN',
};

/// Order chip, same mapping as the prototype's `coChip` (scheduled/searching info, on the way warning,
/// completed success, cancelled danger).
StatusChip orderPill(BuildContext context, WidgetRef ref, Order o) {
  final c = context.c;
  if (o.slot != null && o.isActive) {
    return StatusChip(
      label: ref.t('st_sched'),
      icon: LucideIcons.calendar,
      bg: c.infoSubtle,
      fg: c.info,
    );
  }
  return switch (o.status) {
    OrderStatus.searching => StatusChip(
      label: ref.t('st_search'),
      icon: LucideIcons.clock,
      bg: c.infoSubtle,
      fg: c.info,
    ),
    OrderStatus.assigned => StatusChip(
      label: ref.t('st_assigned'),
      icon: LucideIcons.check,
      bg: c.infoSubtle,
      fg: c.info,
    ),
    OrderStatus.enroute => StatusChip(
      label: ref.t('st_enroute'),
      icon: LucideIcons.truck,
      bg: c.warningSubtle,
      fg: c.warning,
    ),
    OrderStatus.arrived => StatusChip(
      label: ref.t('st_arrived'),
      icon: LucideIcons.mapPin,
      bg: c.successSubtle,
      fg: c.success,
    ),
    OrderStatus.verifying => StatusChip(
      label: ref.t('st_verifying'),
      icon: LucideIcons.scale,
      bg: c.warningSubtle,
      fg: c.warning,
    ),
    OrderStatus.completed => StatusChip(
      label: ref.t('st_done'),
      icon: LucideIcons.circleCheck,
      bg: c.successSubtle,
      fg: c.success,
    ),
    OrderStatus.cancelled => StatusChip(
      label: ref.t('st_cancel'),
      icon: LucideIcons.x,
      bg: c.dangerSubtle,
      fg: c.dangerText,
    ),
  };
}

/// "Paper, Iron" style list of scrap names.
String itemsLabel(WidgetRef ref, Order o) =>
    o.lines.map((l) => ref.t('n_${l.typeId}')).join(', ');

String qtyLabel(WidgetRef ref, OrderLine l) {
  final n = l.qty == l.qty.roundToDouble()
      ? l.qty.toInt().toString()
      : l.qty.toStringAsFixed(1);
  return ref.t(l.type.piece ? 'coPc' : 'coKg', {'n': n});
}

String dateLabel(DateTime d) {
  const m = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return '${d.day} ${m[d.month - 1]}';
}

String timeLabel(DateTime d) {
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '$h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

/// `.chip.sel` showing the active profile; opens the switcher once two profiles exist.
class ProfileChip extends ConsumerWidget {
  const ProfileChip({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cs = ref.watch(customerProvider);
    final c = context.c;
    final chip = Container(
      height: Sp.s8,
      padding: const EdgeInsets.symmetric(horizontal: Sp.s3),
      decoration: BoxDecoration(
        color: c.primarySubtle,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: c.primary),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(profileIcon(cs.active), size: 16, color: c.primary),
          const SizedBox(width: Sp.s1),
          Text(
            profileLabel(ref, cs.active),
            style: context.tt.labelMedium!.copyWith(color: c.primary),
          ),
          if (cs.both) ...[
            const SizedBox(width: Sp.s1),
            Icon(LucideIcons.chevronDown, size: 16, color: c.primary),
          ],
        ],
      ),
    );
    if (!cs.both) return chip;
    return Semantics(
      button: true,
      label: ref.t('cSwT'),
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: () => showProfileSheet(context),
        child: chip,
      ),
    );
  }
}

Future<void> showProfileSheet(BuildContext context) =>
    showAppSheet<void>(context, (_) => const _ProfileSheet());

class _ProfileSheet extends ConsumerWidget {
  const _ProfileSheet();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cs = ref.watch(customerProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(ref.t('cSwT'), style: context.tt.titleMedium),
        const SizedBox(height: Sp.s1),
        Text(
          ref.t('cSwB'),
          style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted),
        ),
        const SizedBox(height: Sp.s3),
        for (final p in Profile.values)
          if (cs.profiles.contains(p))
            Padding(
              padding: EdgeInsets.only(
                bottom: p == Profile.household && cs.both ? Sp.s3 : 0,
              ),
              child: OptionTile(
                selected: cs.active == p,
                onTap: () {
                  ref.read(customerProvider.notifier).switchTo(p);
                  Navigator.of(context).pop();
                },
                title: profileLabel(ref, p),
                subtitle: p == Profile.industry
                    ? '${ref.t('cIndS')} · ${ref.t(kycKey(cs.kyc))}'
                    : ref.t('cHhS'),
                icon: profileIcon(p),
                topAlign: true,
              ),
            ),
      ],
    );
  }
}

/// Error state: error message plus a primary "Try again".
class ErrorCard extends ConsumerWidget {
  const ErrorCard({super.key, required this.title, required this.onRetry});
  final String title;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    children: [
      MessageBanner(kind: MsgKind.error, title: title, body: ref.t('errB')),
      const SizedBox(height: Sp.s4),
      PrimaryButton(label: ref.t('retry'), onPressed: onRetry),
    ],
  );
}

/// `.card.empty`: 64 px sunken big tile with a 32 px icon, title, body, optional full-width action.
class EmptyCard extends StatelessWidget {
  const EmptyCard({
    super.key,
    required this.icon,
    required this.title,
    required this.body,
    this.action,
  });
  final IconData icon;
  final String title, body;
  final Widget? action;
  @override
  Widget build(BuildContext context) => AppCard(
    child: Column(
      children: [
        Container(
          width: Sp.s16,
          height: Sp.s16,
          decoration: BoxDecoration(
            color: context.c.sunken,
            borderRadius: Rd.lgR,
          ),
          child: Icon(icon, size: 32, color: context.c.text),
        ),
        const SizedBox(height: Sp.s3),
        Text(title, style: context.tt.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: Sp.s1),
        Text(
          body,
          style: context.tt.bodyMedium!.copyWith(color: context.c.textMuted),
          textAlign: TextAlign.center,
        ),
        if (action != null) ...[
          const SizedBox(height: Sp.s4),
          action!,
        ] else
          const SizedBox(height: 0),
      ],
    ),
  );
}

/// `.bar` of the tab screens: left padding 16, title + optional caption, trailing widget (right padding 8).
class TabHeader extends StatelessWidget {
  const TabHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.below,
    this.trailing,
  });
  final String title;
  final String? subtitle;
  final Widget? below;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Container(
    constraints: const BoxConstraints(minHeight: Sp.s12),
    padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s1, Sp.s2, 0),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: context.tt.labelLarge),
              if (subtitle != null)
                Text(subtitle!, style: context.tt.bodySmall),
              if (below != null)
                Padding(
                  padding: const EdgeInsets.only(top: Sp.s1),
                  child: below,
                ),
            ],
          ),
        ),
        ?trailing,
      ],
    ),
  );
}

/// Selected bottom tab (0 Home, 1 Rates, 2 Orders, 3 Account), so other screens can land on a tab.
class TabController0 extends Notifier<int> {
  @override
  int build() => 0;
  void set(int v) => state = v;
}

final tabProvider = NotifierProvider<TabController0, int>(TabController0.new);

void hapticOk() => HapticFeedback.lightImpact();
