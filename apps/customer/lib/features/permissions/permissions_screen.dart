import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/push_service.dart';

const _kSeen = 'ts_perms_seen';

/// True once the customer has been through the permissions screen (they can still open it from Account).
Future<bool> permissionsSeen() async => (await SharedPreferences.getInstance()).getBool(_kSeen) ?? false;
Future<void> markPermissionsSeen() async => (await SharedPreferences.getInstance()).setBool(_kSeen, true);

/// Asks, with the reason for each, for what the app uses: location (pickup address on the map),
/// notifications (vendor accepted, on the way, arrived) and camera (business documents).
/// Nothing is required: "Not now" is always there, and each feature asks again when it is used.
class PermissionsScreen extends ConsumerStatefulWidget {
  const PermissionsScreen({super.key});
  @override
  ConsumerState<PermissionsScreen> createState() => _PermissionsScreenState();
}

class _PermissionsScreenState extends ConsumerState<PermissionsScreen> with WidgetsBindingObserver {
  final _perms = const [Permission.locationWhenInUse, Permission.notification, Permission.camera];
  final Map<Permission, PermissionStatus> _st = {};
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Back from the phone's settings page: show what the customer chose there.
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) _refresh();
  }

  Future<void> _refresh() async {
    for (final p in _perms) {
      try {
        _st[p] = await p.status;
      } catch (_) {
        _st[p] = PermissionStatus.denied;
      }
    }
    if (mounted) setState(() {});
  }

  Future<void> _ask(Permission p) async {
    final cur = _st[p];
    if (cur == PermissionStatus.permanentlyDenied) {
      await openAppSettings();
      return;
    }
    try {
      _st[p] = await p.request();
    } catch (_) {}
    if (p == Permission.notification && (_st[p]?.isGranted ?? false)) {
      await ref.read(pushServiceProvider).register();
    }
    if (mounted) setState(() {});
  }

  Future<void> _all() async {
    setState(() => _busy = true);
    for (final p in _perms) {
      if (!(_st[p]?.isGranted ?? false)) await _ask(p);
    }
    if (mounted) setState(() => _busy = false);
    await _done();
  }

  Future<void> _done() async {
    await markPermissionsSeen();
    if (!mounted) return;
    context.canPop() ? context.pop() : context.go('/home');
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(langProvider);
    final c = context.c;
    final rows = [
      (_perms[0], LucideIcons.mapPin, 'pmLoc', 'pmLocB'),
      (_perms[1], LucideIcons.bell, 'pmNot', 'pmNotB'),
      (_perms[2], LucideIcons.camera, 'pmCam', 'pmCamB'),
    ];
    return FlowScaffold(
      leading: context.canPop() ? BackBtn(onTap: () => context.pop()) : null,
      onRefresh: _refresh,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('pmT'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s1),
          Text(ref.t('pmB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s4),
          for (final r in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: Sp.s3),
              child: AppCard(
                child: Row(
                  children: [
                    IconTile(r.$2, size: 20, box: Sp.s10),
                    const SizedBox(width: Sp.s3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(ref.t(r.$3), style: context.tt.labelMedium),
                          Text(ref.t(r.$4), style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
                        ],
                      ),
                    ),
                    const SizedBox(width: Sp.s2),
                    if (_st[r.$1]?.isGranted ?? false)
                      StatusChip(label: ref.t('pmOn'), icon: LucideIcons.check, bg: c.successSubtle, fg: c.success)
                    else
                      ChoiceChipX(
                        label: ref.t(_st[r.$1] == PermissionStatus.permanentlyDenied ? 'pmSettings' : 'pmAllow'),
                        selected: false,
                        onTap: () => _ask(r.$1),
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          PrimaryButton(label: ref.t('pmAll'), loading: _busy, onPressed: _all),
          Center(child: TextBtn(label: ref.t('pmLater'), onPressed: _done)),
        ],
      ),
    );
  }
}
