import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/launch/launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/account_data.dart';
import '../../data/support_phone.dart';
import '../trip/trip_screen.dart' show confirmSheet;

const _faqKeys = ['1', '2', '3', '4', '5', '6'];
const _minMsg = 10;

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.label, required this.bg, required this.fg, required this.icon});
  final String label;
  final Color bg, fg;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: Sp.s2, vertical: 2),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 16, color: fg),
          const SizedBox(width: Sp.s1),
          Text(label, style: context.tt.bodySmall!.copyWith(color: fg, fontWeight: FontWeight.w500)),
        ]),
      );
}

Widget _statusChip(BuildContext context, WidgetRef ref, TicketStatus s) {
  final c = context.c;
  return switch (s) {
    TicketStatus.open => _StatusChip(label: ref.t('tk_open'), bg: c.infoSubtle, fg: c.info, icon: Icons.schedule),
    TicketStatus.replied => _StatusChip(label: ref.t('tk_replied'), bg: c.successSubtle, fg: c.success, icon: Icons.mark_chat_read_outlined),
    TicketStatus.closed => _StatusChip(label: ref.t('tk_closed'), bg: c.sunken, fg: c.textMuted, icon: Icons.check),
  };
}

// ================================================================== help

class HelpScreen extends ConsumerWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final lang = ref.watch(langProvider);
    final tickets = ref.watch(ticketsProvider);
    final support = ref.watch(supportPhoneProvider).value;

    Widget faq(String n) => Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: Container(
            decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: const EdgeInsets.only(bottom: Sp.s3),
              expandedAlignment: Alignment.centerLeft,
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              iconColor: c.textMuted,
              collapsedIconColor: c.textMuted,
              title: Text(ref.t('faq${n}q'), style: context.tt.labelMedium),
              children: [Text(ref.t('faq${n}a'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted))],
            ),
          ),
        );

    Widget mine() => tickets.when(
          loading: () => const Column(children: [Skeleton(height: Sp.s12), SizedBox(height: Sp.s2), Skeleton(height: Sp.s12)]),
          error: (_, _) => Column(children: [
            MessageBanner(kind: MsgKind.error, title: ref.t('errT'), body: ref.t('errB')),
            const SizedBox(height: Sp.s3),
            SecondaryButton(label: ref.t('retry'), onPressed: () => ref.invalidate(ticketsProvider)),
          ]),
          data: (list) => list.isEmpty
              ? Text(ref.t('hpNone'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted))
              : Column(children: [
                  for (final t in list)
                    InkWell(
                      onTap: () => context.push('/help/ticket', extra: t.id),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: Sp.s12),
                        padding: const EdgeInsets.symmetric(vertical: Sp.s3),
                        decoration: BoxDecoration(border: Border(bottom: BorderSide(color: c.border))),
                        child: Row(children: [
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(ref.t('tp_${t.topic}'), style: context.tt.labelMedium),
                              Text(t.message, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall),
                              Text(fmtDate(lang, t.created), style: context.tt.bodySmall),
                            ]),
                          ),
                          const SizedBox(width: Sp.s2),
                          _statusChip(context, ref, t.status),
                          Icon(Icons.chevron_right, color: c.textMuted),
                        ]),
                      ),
                    ),
                ]),
        );

    return FlowScaffold(
      leading: BackBtn(onTap: () => context.goBack()),
      onRefresh: () async {
        ref.invalidate(ticketsProvider);
        await ref.read(ticketsProvider.future);
      },
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('aHelp'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s4),
        AppCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('hpTalk'), style: context.tt.labelLarge),
            const SizedBox(height: Sp.s1),
            Text(ref.t('hpTalkB'), style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
            const SizedBox(height: Sp.s3),
            if (support != null) ...[
              PrimaryButton(label: ref.t('help'), icon: Icons.chat_bubble_outline, onPressed: () => openWhatsApp(context, ref, support)),
              const SizedBox(height: Sp.s2),
              SecondaryButton(label: ref.tw('hpCallUs'), icon: Icons.call_outlined, onPressed: () => callNumber(context, ref, support)),
            ] else
              PrimaryButton(label: ref.t('hpNew'), onPressed: () => context.push('/help/new')),
          ]),
        ),
        Padding(padding: const EdgeInsets.only(top: Sp.s6, bottom: Sp.s1), child: Text(ref.t('hpFaq'), style: context.tt.labelMedium)),
        for (final n in _faqKeys) faq(n),
        Padding(
          padding: const EdgeInsets.only(top: Sp.s6, bottom: Sp.s3),
          child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Text(ref.t('hpMine'), style: context.tt.labelMedium),
            TextButton(onPressed: () => context.push('/help/new'), child: Text(ref.t('hpNew'), style: context.tt.labelMedium!.copyWith(color: c.info))),
          ]),
        ),
        mine(),
      ]),
    );
  }
}

// ============================================================ new request

class NewRequestScreen extends ConsumerStatefulWidget {
  const NewRequestScreen({super.key, this.topic, this.message});
  final String? topic;

  /// Text to start the message with (the vendor finishes it).
  final String? message;
  @override
  ConsumerState<NewRequestScreen> createState() => _NewRequestState();
}

class _NewRequestState extends ConsumerState<NewRequestScreen> {
  late String? _topic = widget.topic;
  late final _msg = TextEditingController(text: widget.message ?? '');
  bool _topicErr = false, _msgErr = false, _busy = false;

  @override
  void dispose() {
    _msg.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final bad = _msg.text.trim().length < _minMsg;
    setState(() {
      _topicErr = _topic == null;
      _msgErr = bad;
    });
    if (_topic == null || bad) return;
    setState(() => _busy = true);
    try {
      await ref.read(supportRepoProvider).create(_topic!, _msg.text);
      if (!mounted) return;
      ref.invalidate(ticketsProvider);
      showToast(context, ref.t('hpSent'));
      context.goBack();
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showToast(context, ref.errText(e));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.goBack()),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('hpNewT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('hpNewB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        Text(ref.t('hpTopic'), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s2),
        Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
          for (final k in ticketTopics)
            ChoiceChipX(
              label: ref.t('tp_$k'),
              selected: _topic == k,
              onTap: () => setState(() {
                _topic = k;
                _topicErr = false;
              }),
            ),
        ]),
        if (_topicErr) FieldMsg(ref.t('hpTopicE')),
        const SizedBox(height: Sp.s4),
        LabeledField(
          label: ref.t('hpMsg'),
          controller: _msg,
          minLines: 4,
          maxLines: 6,
          maxLength: 500,
          keyboard: TextInputType.multiline,
          help: ref.t('hpMsgH'),
          error: _msgErr ? ref.t('hpMsgE') : null,
          onChanged: (_) {
            if (_msgErr && _msg.text.trim().length >= _minMsg) setState(() => _msgErr = false);
          },
        ),
      ]),
      footer: PrimaryButton(label: ref.t('hpSend'), loading: _busy, onPressed: _send),
    );
  }
}

// ============================================================ request detail

class TicketScreen extends ConsumerWidget {
  const TicketScreen({super.key, required this.id});
  final String id;

  Future<void> _withdraw(BuildContext context, WidgetRef ref) async {
    final ok = await confirmSheet(context, title: ref.t('hpWdT'), body: ref.t('hpWdB'), keepLabel: ref.t('hpWdKeep'), actLabel: ref.t('hpWd'), destructive: true);
    if (ok != true) return;
    try {
      await ref.read(supportRepoProvider).close(id);
      ref.invalidate(ticketProvider(id));
      ref.invalidate(ticketsProvider);
      if (context.mounted) showToast(context, ref.t('hpWdDone'));
    } catch (e) {
      if (context.mounted) showToast(context, ref.errText(e));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final lang = ref.watch(langProvider);
    final async = ref.watch(ticketProvider(id));

    return async.when(
      loading: () => FlowScaffold(leading: BackBtn(onTap: () => context.goBack()), body: const Column(children: [Skeleton(height: Sp.s16), SizedBox(height: Sp.s3), Skeleton(height: Sp.s16 * 2)])),
      error: (_, _) => FlowScaffold(
        leading: BackBtn(onTap: () => context.goBack()),
        body: Column(children: [
          MessageBanner(kind: MsgKind.error, title: ref.t('errT'), body: ref.t('errB')),
          const SizedBox(height: Sp.s4),
          PrimaryButton(label: ref.t('retry'), onPressed: () => ref.invalidate(ticketProvider(id))),
        ]),
      ),
      data: (t) {
        if (t == null) {
          return FlowScaffold(leading: BackBtn(onTap: () => context.goBack()), body: MessageBanner(kind: MsgKind.warning, body: ref.t('hpGone')));
        }
        return FlowScaffold(
          leading: BackBtn(onTap: () => context.goBack()),
          onRefresh: () async {
            ref.invalidate(ticketProvider(id));
            await ref.read(ticketProvider(id).future);
          },
          body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.t('tp_${t.topic}'), style: context.tt.titleLarge),
            const SizedBox(height: Sp.s2),
            Row(children: [
              _statusChip(context, ref, t.status),
              const SizedBox(width: Sp.s2),
              Text(fmtDate(lang, t.created), style: context.tt.bodySmall),
            ]),
            const SizedBox(height: Sp.s4),
            AppCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(ref.t('hpYou'), style: context.tt.bodySmall),
                const SizedBox(height: Sp.s1),
                Text(t.message, style: context.tt.bodyLarge),
              ]),
            ),
            const SizedBox(height: Sp.s3),
            if (t.reply != null)
              AppCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(ref.t('hpReply'), style: context.tt.bodySmall!.copyWith(color: c.success)),
                  const SizedBox(height: Sp.s1),
                  Text(t.reply!, style: context.tt.bodyLarge),
                ]),
              )
            else if (t.status == TicketStatus.open)
              MessageBanner(kind: MsgKind.info, body: ref.t('hpWait'))
            else
              MessageBanner(kind: MsgKind.info, body: ref.t('hpClosedB')),
          ]),
          footer: t.status == TicketStatus.closed
              ? SecondaryButton(label: ref.t('hpNewAgain'), onPressed: () => context.push('/help/new', extra: t.topic))
              : Center(child: TextButton(onPressed: () => _withdraw(context, ref), child: Text(ref.t('hpWd'), style: context.tt.labelLarge!.copyWith(color: c.dangerText)))),
        );
      },
    );
  }
}
