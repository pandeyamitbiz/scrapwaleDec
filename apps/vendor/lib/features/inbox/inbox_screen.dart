import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/inbox.dart';

String _ago(WidgetRef ref, DateTime t) {
  final d = DateTime.now().difference(t);
  if (d.inMinutes < 1) return ref.t('inNow');
  if (d.inMinutes < 60) return ref.t('inAgoM', {'n': d.inMinutes});
  if (d.inHours < 24) return ref.t('inAgoH', {'n': d.inHours});
  return ref.t('inAgoD', {'n': d.inDays});
}

IconData _icon(String type) => switch (type.split('.').first) {
      'offer' => Icons.notifications_active_outlined,
      'order' => Icons.local_shipping_outlined,
      'kyc' => Icons.verified_outlined,
      _ => Icons.notifications_none,
    };

/// Where a tapped notification leads. A new offer lives on Home; pickups open their trip.
void openFromNotification(BuildContext context, String type, Map<String, dynamic> data) {
  final id = data['assignmentId'] as String?;
  if (type.startsWith('kyc.')) {
    // Splash asks the server and opens the right screen: what to fix, waiting, or Home.
    context.go('/splash');
  } else if (type == 'offer.new' || type == 'offer.expired' || id == null) {
    context.go('/home');
  } else {
    context.push('/trip', extra: id);
  }
}

class InboxScreen extends ConsumerStatefulWidget {
  const InboxScreen({super.key});
  @override
  ConsumerState<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends ConsumerState<InboxScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(inboxProvider.notifier).load());
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final s = ref.watch(inboxProvider);
    final ctl = ref.read(inboxProvider.notifier);
    return Scaffold(
      backgroundColor: c.bg,
      appBar: AppBar(
        backgroundColor: c.bg,
        title: Text(ref.t('inT')),
        actions: [if (s.unread > 0) TextButton(onPressed: ctl.markAll, child: Text(ref.t('inAll')))],
      ),
      body: RefreshIndicator(
        onRefresh: ctl.load,
        child: s.items.isEmpty
            ? ListView(children: [
                const SizedBox(height: Sp.s16),
                Icon(s.error ? Icons.wifi_off : Icons.notifications_none, size: 48, color: c.textMuted),
                const SizedBox(height: Sp.s3),
                Center(child: Text(s.loading ? '' : ref.t(s.error ? 'errB' : 'inEmptyT'), style: context.tt.labelLarge)),
                if (!s.loading && !s.error)
                  Padding(padding: const EdgeInsets.all(Sp.s4), child: Text(ref.t('inEmptyB'), textAlign: TextAlign.center, style: context.tt.bodyMedium!.copyWith(color: c.textMuted))),
              ])
            : ListView.separated(
                itemCount: s.items.length,
                separatorBuilder: (_, _) => Divider(height: 1, color: c.border),
                itemBuilder: (_, i) {
                  final n = s.items[i];
                  return ListTile(
                    minVerticalPadding: Sp.s3,
                    leading: Icon(_icon(n.type), color: n.read ? c.textMuted : c.primary),
                    title: Text(n.title, style: context.tt.labelLarge!.copyWith(fontWeight: n.read ? FontWeight.w400 : FontWeight.w700)),
                    subtitle: Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text('${n.body}\n${_ago(ref, n.createdAt)}', style: context.tt.bodySmall),
                    ),
                    isThreeLine: true,
                    trailing: n.read ? null : Container(width: 10, height: 10, decoration: BoxDecoration(color: c.primary, shape: BoxShape.circle)),
                    onTap: () {
                      ctl.markRead(n);
                      openFromNotification(context, n.type, n.data);
                    },
                  );
                },
              ),
      ),
    );
  }
}
