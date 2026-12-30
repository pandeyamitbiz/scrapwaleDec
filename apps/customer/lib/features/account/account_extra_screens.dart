import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/i18n/strings.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/repositories.dart';
import '../../data/support_phone.dart';

/// Account completion screens: notification settings, help and support, delete account,
/// privacy policy and terms. Only the offers switch and account deletion talk to the server.

// TODO(backend): replace with the real support contacts from CRM settings.
const kSupportEmail = 'support@thescrapwale.com';

/// Sub-screen bar: back + title (same as the account sub-screens).
Widget _bar(BuildContext context, String title) => Row(
  children: [
    BackBtn(onTap: () => context.goBack()),
    Text(title, style: context.tt.labelLarge),
  ],
);

// ---------------------------------------------------------------- notifications

class NotifPrefs {
  const NotifPrefs({
    this.updates = true,
    this.reminders = true,
    this.offers = true,
  });
  final bool updates, reminders, offers;
  int get onCount => [updates, reminders, offers].where((e) => e).length;
  NotifPrefs copyWith({bool? updates, bool? reminders, bool? offers}) =>
      NotifPrefs(
        updates: updates ?? this.updates,
        reminders: reminders ?? this.reminders,
        offers: offers ?? this.offers,
      );
}

/// Backend later: per-user notification settings the FCM fan-out checks before sending.
class NotifPrefsController extends Notifier<NotifPrefs> {
  static const _k = 'ts_cust_notif';
  @override
  NotifPrefs build() {
    Future.microtask(_load);
    return const NotifPrefs();
  }

  Future<void> _load() async {
    final v = (await SharedPreferences.getInstance()).getStringList(_k);
    if (v == null || v.length != 3) return;
    state = NotifPrefs(
      updates: v[0] == '1',
      reminders: v[1] == '1',
      offers: v[2] == '1',
    );
  }

  Future<void> set({bool? updates, bool? reminders, bool? offers}) async {
    // Promotions on WhatsApp are the one switch the server enforces: it is the marketing consent.
    if (offers != null && offers != state.offers) {
      try {
        await ref.read(apiSessionProvider).call('POST', '/v1/auth/consent', {'marketing': offers});
      } catch (_) {
        return;
      }
    }
    state = state.copyWith(
      updates: updates,
      reminders: reminders,
      offers: offers,
    );
    await (await SharedPreferences.getInstance()).setStringList(_k, [
      state.updates ? '1' : '0',
      state.reminders ? '1' : '0',
      state.offers ? '1' : '0',
    ]);
  }

  Future<void> reset() async {
    state = const NotifPrefs();
    await (await SharedPreferences.getInstance()).remove(_k);
  }
}

final notifPrefsProvider = NotifierProvider<NotifPrefsController, NotifPrefs>(
  NotifPrefsController.new,
);

class _SwitchRow extends StatelessWidget {
  const _SwitchRow({
    required this.icon,
    required this.title,
    required this.sub,
    required this.value,
    required this.onChanged,
    this.divider = true,
  });
  final IconData icon;
  final String title, sub;
  final bool value, divider;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      toggled: value,
      label: title,
      child: InkWell(
        onTap: () => onChanged(!value),
        child: Container(
          constraints: const BoxConstraints(minHeight: Sp.s12),
          padding: const EdgeInsets.symmetric(vertical: Sp.s3),
          decoration: BoxDecoration(
            border: divider
                ? Border(bottom: BorderSide(color: c.border))
                : null,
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
                    Text(
                      sub,
                      style: context.tt.bodySmall!.copyWith(
                        color: c.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: Sp.s3),
              ExcludeSemantics(
                child: Switch(
                  value: value,
                  onChanged: onChanged,
                  activeTrackColor: c.primary,
                  activeThumbColor: c.onPrimary,
                  inactiveTrackColor: c.sunken,
                  inactiveThumbColor: c.textMuted,
                  trackOutlineColor: WidgetStateProperty.resolveWith(
                    (s) => s.contains(WidgetState.selected)
                        ? Colors.transparent
                        : c.borderStrong,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = ref.watch(notifPrefsProvider);
    final n = ref.read(notifPrefsProvider.notifier);
    final c = context.c;
    return FlowScaffold(
      leading: _bar(context, ref.t('nfT')),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('nfB'),
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          if (p.onCount == 0) ...[
            MessageBanner(kind: MsgKind.warning, body: ref.t('nfAllOff')),
            const SizedBox(height: Sp.s3),
          ],
          _SwitchRow(
            icon: LucideIcons.truck,
            title: ref.t('nfUp'),
            sub: ref.t('nfUpS'),
            value: p.updates,
            onChanged: (v) => n.set(updates: v),
          ),
          _SwitchRow(
            icon: LucideIcons.clock,
            title: ref.t('nfRem'),
            sub: ref.t('nfRemS'),
            value: p.reminders,
            onChanged: (v) => n.set(reminders: v),
          ),
          _SwitchRow(
            icon: LucideIcons.star,
            title: ref.t('nfOff'),
            sub: ref.t('nfOffS'),
            value: p.offers,
            onChanged: (v) => n.set(offers: v),
            divider: false,
          ),
          const SizedBox(height: Sp.s4),
          Text(
            ref.t('nfNote'),
            style: context.tt.bodySmall!.copyWith(color: c.textMuted),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------- help

class HelpScreen extends ConsumerStatefulWidget {
  const HelpScreen({super.key});
  @override
  ConsumerState<HelpScreen> createState() => _HelpScreenState();
}

class _HelpScreenState extends ConsumerState<HelpScreen> {
  int _open = -1;

  void _copy(String v) {
    Clipboard.setData(ClipboardData(text: v));
    showToast(context, ref.t('hpCopied'));
  }

  Widget _contact(IconData icon, String title, String value, VoidCallback onOpen, {IconData action = LucideIcons.chevronRight}) {
    final c = context.c;
    return InkWell(
      onTap: onOpen,
      onLongPress: () => _copy(value),
      child: Container(
        constraints: const BoxConstraints(minHeight: Sp.s12),
        padding: const EdgeInsets.symmetric(vertical: Sp.s3),
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: c.border)),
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
                  Text(
                    value,
                    style: context.tt.bodySmall!.copyWith(color: c.textMuted),
                  ),
                ],
              ),
            ),
            Icon(action, size: 20, color: c.text),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final support = ref.watch(supportPhoneProvider).value;
    return FlowScaffold(
      leading: _bar(context, ref.t('hpT')),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('hpB'),
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          if (support != null) ...[
            _contact(LucideIcons.messageCircle, ref.t('hpWa'), support, () => openWhatsApp(context, ref, support), action: LucideIcons.chevronRight),
            _contact(LucideIcons.phone, ref.t('hpCall'), support, () => callNumber(context, ref, support), action: LucideIcons.chevronRight),
          ],
          _contact(LucideIcons.mail, ref.t('hpMail'), kSupportEmail, () => composeEmail(context, ref, kSupportEmail), action: LucideIcons.chevronRight),
          const SizedBox(height: Sp.s6),
          Text(ref.t('hpFaq'), style: context.tt.labelLarge),
          const SizedBox(height: Sp.s2),
          for (var i = 1; i <= 5; i++) _faq(i - 1, 'hpQ$i', 'hpA$i'),
        ],
      ),
    );
  }

  Widget _faq(int i, String q, String a) {
    final c = context.c;
    final open = _open == i;
    return Padding(
      padding: const EdgeInsets.only(bottom: Sp.s2),
      child: AppCard(
        padding: EdgeInsets.zero,
        child: Semantics(
          button: true,
          expanded: open,
          child: InkWell(
            borderRadius: Rd.mdR,
            onTap: () => setState(() => _open = open ? -1 : i),
            child: Padding(
              padding: const EdgeInsets.all(Sp.s4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(ref.t(q), style: context.tt.labelMedium),
                      ),
                      const SizedBox(width: Sp.s2),
                      Icon(
                        open ? LucideIcons.chevronUp : LucideIcons.chevronDown,
                        size: 20,
                        color: c.text,
                      ),
                    ],
                  ),
                  if (open) ...[
                    const SizedBox(height: Sp.s2),
                    Text(
                      ref.t(a),
                      style: context.tt.bodyMedium!.copyWith(
                        color: c.textMuted,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- delete account

/// Reason codes the server knows (`DELETE_REASONS` in backend/src/customer/profile.ts); labels are `dlr_<code>`.
const deleteReasonCodes = [
  'not_using',
  'no_vendor',
  'low_rate',
  'bad_experience',
  'privacy',
  'other',
];

class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});
  @override
  ConsumerState<DeleteAccountScreen> createState() =>
      _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  bool _ack = false;
  bool _busy = false;
  bool _missing = false;
  String? _reason;
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Widget _list(String head, List<String> keys, IconData icon, Color fg) {
    final c = context.c;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(head, style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        for (final k in keys)
          Padding(
            padding: const EdgeInsets.only(bottom: Sp.s2),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(icon, size: 16, color: fg),
                const SizedBox(width: Sp.s2),
                Expanded(
                  child: Text(
                    ref.t(k),
                    style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Future<void> _delete() async {
    setState(() => _busy = true);
    try {
      await ref
          .read(customerProvider.notifier)
          .deleteAccount(reason: _reason!, note: _note.text);
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
      showToast(context, ref.t('errT'));
      return;
    }
    await ref.read(notifPrefsProvider.notifier).reset();
    if (!mounted) return;
    context.go('/login');
  }

  void _confirm() {
    if (_reason == null) {
      setState(() => _missing = true);
      return;
    }
    showAppSheet<void>(context, (ctx) {
      return Consumer(
        builder: (ctx, r, _) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(r.t('dlCT'), style: ctx.tt.titleMedium),
            const SizedBox(height: Sp.s2),
            Text(
              r.t('dlCB'),
              style: ctx.tt.bodyMedium!.copyWith(color: ctx.c.textMuted),
            ),
            const SizedBox(height: Sp.s4),
            PrimaryButton(
              label: r.t('dlKeepBtn'),
              onPressed: () => Navigator.of(ctx).pop(),
            ),
            Center(
              child: TextBtn(
                label: r.t('dlCGo'),
                danger: true,
                onPressed: () {
                  Navigator.of(ctx).pop();
                  _delete();
                },
              ),
            ),
          ],
        ),
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final blocked = ref.watch(ordersProvider).any((o) => o.isActive);
    final canDelete = _ack && !blocked && !_busy;
    return FlowScaffold(
      leading: _bar(context, ref.t('dlT')),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('dlB'),
            style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          if (blocked) ...[
            MessageBanner(
              kind: MsgKind.warning,
              title: ref.t('dlBusy'),
              body: ref.t('dlBusyB'),
            ),
            const SizedBox(height: Sp.s3),
          ],
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _list(ref.t('dlGone'), const [
                  'dlG1',
                  'dlG2',
                  'dlG3',
                ], LucideIcons.trash2, c.dangerText),
                const SizedBox(height: Sp.s2),
                _list(ref.t('dlKeep'), const [
                  'dlK1',
                ], LucideIcons.lock, c.textMuted),
              ],
            ),
          ),
          const SizedBox(height: Sp.s3),
          Text(ref.t('dlWhy'), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s2),
          Wrap(
            spacing: Sp.s2,
            runSpacing: Sp.s2,
            children: [
              for (final code in deleteReasonCodes)
                ChoiceChipX(
                  label: ref.t('dlr_$code'),
                  selected: _reason == code,
                  onTap: () => setState(() {
                    _reason = code;
                    _missing = false;
                  }),
                ),
            ],
          ),
          if (_missing) FieldMsg(ref.t('xPick')),
          const SizedBox(height: Sp.s3),
          LabeledField(
            label: ref.t('xNote'),
            controller: _note,
            hint: ref.t('xNoteHint'),
            maxLength: 300,
            minLines: 2,
            maxLines: 3,
          ),
          const SizedBox(height: Sp.s3),
          MessageBanner(kind: MsgKind.error, body: ref.t('dlWarn')),
          const SizedBox(height: Sp.s4),
          Semantics(
            checked: _ack,
            child: InkWell(
              onTap: blocked ? null : () => setState(() => _ack = !_ack),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: Sp.s12),
                child: Row(
                  children: [
                    ExcludeSemantics(
                      child: Checkbox(
                        value: _ack,
                        activeColor: c.primary,
                        checkColor: c.onPrimary,
                        side: BorderSide(color: c.borderStrong, width: 1.5),
                        onChanged: blocked
                            ? null
                            : (v) => setState(() => _ack = v ?? false),
                      ),
                    ),
                    Expanded(
                      child: Text(ref.t('dlAck'), style: context.tt.bodyMedium),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextBtn(
              label: ref.t('dlHelp'),
              flush: true,
              onPressed: () => context.push('/help'),
            ),
          ),
        ],
      ),
      footer: SizedBox(
        width: double.infinity,
        height: Sp.s12,
        child: FilledButton(
          onPressed: canDelete ? _confirm : null,
          style: FilledButton.styleFrom(
            backgroundColor: c.danger,
            foregroundColor: Colors.white,
            disabledBackgroundColor: c.disabledBg,
            disabledForegroundColor: c.disabledText,
            shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
          ),
          child: _busy
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Colors.white,
                  ),
                )
              : Text(
                  ref.t('dlGo'),
                  style: context.tt.labelLarge!.copyWith(
                    color: canDelete ? Colors.white : c.disabledText,
                  ),
                ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- privacy and terms

class LegalScreen extends ConsumerWidget {
  const LegalScreen({super.key, required this.privacy});
  final bool privacy;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final p = privacy ? 'pv' : 'tm';
    return FlowScaffold(
      leading: _bar(context, ref.t(privacy ? 'lgT' : 'lgTT')),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ref.t('lgUpd'),
            style: context.tt.bodySmall!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s3),
          MessageBanner(kind: MsgKind.info, body: ref.t('lgNote')),
          const SizedBox(height: Sp.s4),
          for (var i = 1; i <= 5; i++) ...[
            Text(ref.t('$p${i}h'), style: context.tt.labelLarge),
            const SizedBox(height: Sp.s1),
            Text(
              ref.t('$p${i}b'),
              style: context.tt.bodyMedium!.copyWith(color: c.textMuted),
            ),
            const SizedBox(height: Sp.s4),
          ],
        ],
      ),
    );
  }
}
