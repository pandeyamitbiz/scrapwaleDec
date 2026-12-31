import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../errors.dart';
import '../i18n/strings.dart';
import '../theme/app_theme.dart';
import 'widgets.dart';

/// Test switches for states that are hard to reach with a working server. Both are build-time only, so a
/// release build ignores them.
///   flutter run --dart-define=FORCE_ERR=home,rates,orders,account,coupons,ratings,kyc,summary,reschedule,tracking
///   flutter run --dart-define=CITY=none
/// A forced error shows on the first load only; "Try again" then loads normally.
const _forceErr = String.fromEnvironment('FORCE_ERR');
const customerCity = String.fromEnvironment('CITY', defaultValue: 'delhi');

bool _forced(String key) =>
    _forceErr.split(',').map((e) => e.trim()).contains(key);

/// loading -> idle | error. Mix into a screen's State and call [startLoad] from initState with the
/// real [load] call; a thrown error shows the error state and `retryLoad` runs it again.
mixin LoadStateMixin<T extends StatefulWidget> on State<T> {
  bool loading = true;
  bool loadFailed = false;
  bool _retried = false;
  String _key = '';
  int _ms = 900;

  void Function()? _onLoaded;
  Future<void> Function()? _load;

  /// [onLoaded] runs after each successful load (not after a failed one).
  void startLoad(
    String key, {
    int ms = 0,
    void Function()? onLoaded,
    Future<void> Function()? load,
  }) {
    _key = key;
    _ms = ms;
    _onLoaded = onLoaded;
    _load = load;
    _run();
  }

  Future<void> _run() async {
    var failed = false;
    try {
      if (_load != null) await _load!();
      if (_ms > 0) await Future<void>.delayed(Duration(milliseconds: _ms));
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() {
      loading = false;
      loadFailed = failed || (!_retried && _forced(_key));
    });
    if (!loadFailed) _onLoaded?.call();
  }

  void retryLoad() {
    _retried = true;
    setState(() {
      loading = true;
      loadFailed = false;
    });
    _run();
  }
}

/// Prototype error phase: error banner, then a full-width "Try again" button 16 px below.
class ErrorState extends ConsumerWidget {
  const ErrorState({
    super.key,
    required this.titleKey,
    required this.onRetry,
    this.bodyKey = 'ehErrB',
    this.pad = true,
  });
  final String titleKey, bodyKey;
  final VoidCallback onRetry;
  final bool pad;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(
    padding: pad ? const EdgeInsets.all(Sp.s4) : EdgeInsets.zero,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        MessageBanner(
          kind: MsgKind.error,
          title: ref.t(titleKey),
          body: ref.t(bodyKey),
        ),
        const SizedBox(height: Sp.s4),
        PrimaryButton(label: ref.t('ehRetry'), onPressed: onRetry),
      ],
    ),
  );
}

/// A list that can be pulled down from the top to refresh. Always scrollable, so it also works when the list is short or empty.
class RefreshList extends ConsumerWidget {
  const RefreshList({super.key, required this.onRefresh, required this.children, this.padding});
  final Future<void> Function() onRefresh;
  final List<Widget> children;
  final EdgeInsetsGeometry? padding;
  @override
  Widget build(BuildContext context, WidgetRef ref) => RefreshIndicator(
    color: context.c.primary,
    onRefresh: () async {
      try {
        await onRefresh();
      } catch (e) {
        if (context.mounted) showToast(context, errorText(ref, e));
      }
    },
    child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: padding, children: children),
  );
}
