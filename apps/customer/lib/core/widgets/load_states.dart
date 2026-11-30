import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../i18n/strings.dart';
import '../theme/app_theme.dart';
import 'widgets.dart';

/// Test switches for states that mock data never reaches. Both are build-time only, so a
/// release build ignores them.
///   flutter run --dart-define=FORCE_ERR=home,rates,orders,account,coupons,ratings,kyc,summary,reschedule,tracking
///   flutter run --dart-define=CITY=none
/// A forced error shows on the first load only; "Try again" then loads normally.
const _forceErr = String.fromEnvironment('FORCE_ERR');
const customerCity = String.fromEnvironment('CITY', defaultValue: 'delhi');

bool _forced(String key) =>
    _forceErr.split(',').map((e) => e.trim()).contains(key);

/// Prototype `phase`: loading -> idle | error. Mix into a screen's State and call [startLoad]
/// from initState. Retry goes back to loading and always succeeds with mock data.
mixin LoadStateMixin<T extends StatefulWidget> on State<T> {
  bool loading = true;
  bool loadFailed = false;
  bool _retried = false;
  String _key = '';
  int _ms = 900;

  void Function()? _onLoaded;

  /// [onLoaded] runs after each successful load (not after a failed one).
  void startLoad(String key, {int ms = 900, void Function()? onLoaded}) {
    _key = key;
    _ms = ms;
    _onLoaded = onLoaded;
    _run();
  }

  void _run() {
    Future<void>.delayed(Duration(milliseconds: _ms), () {
      if (!mounted) return;
      setState(() {
        loading = false;
        loadFailed = !_retried && _forced(_key);
      });
      if (!loadFailed) _onLoaded?.call();
    });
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
