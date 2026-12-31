import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/i18n/strings_work.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/push_service.dart';

const _kSeen = 'ts_vendor_perms_seen';

/// True once the vendor has been through the permissions screen. They can still open it from Account.
Future<bool> permissionsSeen() async => (await SharedPreferences.getInstance()).getBool(_kSeen) ?? false;
Future<void> markPermissionsSeen() async => (await SharedPreferences.getInstance()).setBool(_kSeen, true);

/// Asks, with the reason for each, for what the app uses: location (reached and paid proof, finding pickups),
/// notifications (new pickup rings) and camera (scrap photos, KYC documents).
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

  /// Back from the phone's settings page: show what the vendor chose there.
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
    if (_st[p] == PermissionStatus.permanentlyDenied) {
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
    final c = context.c;
    final rows = [
      (_perms[0], Icons.place_outlined, 'pmLoc', 'pmLocB'),
      (_perms[1], Icons.notifications_none, 'pmNot', 'pmNotB'),
      (_perms[2], Icons.photo_camera_outlined, 'pmCam', 'pmCamB'),
    ];
    return FlowScaffold(
      leading: context.canPop() ? BackBtn(onTap: () => context.pop()) : null,
      onRefresh: _refresh,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.tw('pmT'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s1),
          Text(ref.tw('pmB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s4),
          for (final r in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: Sp.s3),
              child: AppCard(
                child: Row(children: [
                  IconTile(r.$2, size: 20),
                  const SizedBox(width: Sp.s3),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(ref.tw(r.$3), style: context.tt.labelMedium),
                      Text(ref.tw(r.$4), style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
                    ]),
                  ),
                  const SizedBox(width: Sp.s2),
                  if (_st[r.$1]?.isGranted ?? false)
                    Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.check_circle, size: 20, color: c.success),
                      const SizedBox(width: Sp.s1),
                      Text(ref.tw('pmOn'), style: context.tt.labelMedium!.copyWith(color: c.success)),
                    ])
                  else
                    ChoiceChipX(
                      label: ref.tw(_st[r.$1] == PermissionStatus.permanentlyDenied ? 'pmSettings' : 'pmAllow'),
                      selected: false,
                      onTap: () => _ask(r.$1),
                    ),
                ]),
              ),
            ),
        ],
      ),
      footer: Column(mainAxisSize: MainAxisSize.min, children: [
        PrimaryButton(label: ref.tw('pmAll'), loading: _busy, onPressed: _all),
        Center(child: TextBtn(label: ref.tw('pmLater'), onPressed: _done)),
      ]),
    );
  }
}
