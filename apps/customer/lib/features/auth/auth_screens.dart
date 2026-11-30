import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';

/// Google and WhatsApp sit side by side with the same weight; neither is the secondary route.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  bool _loading = false, _failed = false;

  Future<void> _google() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      await ref.read(authRepoProvider).signInWithGoogle();
      await ref.read(customerProvider.notifier).load();
      if (!mounted) return;
      HapticFeedback.lightImpact();
      context.go(ref.read(customerProvider).hasProfile ? '/home' : '/role');
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FlowScaffold(
      topPad: Sp.s10,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Wordmark(),
          const SizedBox(height: Sp.s8),
          Text(ref.t('wt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('wb'),
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s6),
          for (final r in const [
            (LucideIcons.shieldCheck, 'p1'),
            (LucideIcons.indianRupee, 'p2'),
            (LucideIcons.truck, 'p3'),
          ])
            SizedBox(
              height: Sp.s10,
              child: Row(
                children: [
                  IconTile(r.$1, size: 16, box: 28),
                  const SizedBox(width: Sp.s3),
                  Expanded(
                    child: Text(ref.t(r.$2), style: context.tt.bodyMedium),
                  ),
                ],
              ),
            ),
          if (_failed) ...[
            const SizedBox(height: Sp.s6),
            MessageBanner(
              kind: MsgKind.error,
              title: ref.t('gErrT'),
              body: ref.t('gErrB'),
            ),
          ],
        ],
      ),
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SecondaryButton(
            label: ref.t('google'),
            leading: _loading
                ? SizedBox(
                    width: Sp.s6,
                    height: Sp.s6,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: c.text,
                    ),
                  )
                : Container(
                    width: Sp.s6,
                    height: Sp.s6,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: c.sunken,
                    ),
                    child: Text('G', style: context.tt.labelMedium),
                  ),
            onPressed: _loading ? null : _google,
          ),
          const SizedBox(height: Sp.s2),
          SecondaryButton(
            label: ref.t('wa'),
            icon: LucideIcons.messageCircle,
            onPressed: _loading ? null : () => context.push('/phone'),
          ),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('legal'),
            textAlign: TextAlign.center,
            style: context.tt.bodySmall,
          ),
        ],
      ),
    );
  }
}

class PhoneScreen extends ConsumerStatefulWidget {
  const PhoneScreen({super.key});
  @override
  ConsumerState<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends ConsumerState<PhoneScreen> {
  late final _ctrl = TextEditingController(text: ref.read(phoneProvider));
  bool _err = false, _loading = false, _failed = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final phone = _ctrl.text;
    if (phone.length != 10) {
      setState(() => _err = true);
      return;
    }
    setState(() {
      _err = false;
      _failed = false;
      _loading = true;
    });
    ref.read(phoneProvider.notifier).set(phone);
    try {
      await ref.read(authRepoProvider).sendOtp(phone);
      if (mounted) context.push('/otp');
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('pt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s6),
          LabeledField(
            label: ref.t('pl'),
            controller: _ctrl,
            prefix: '+91',
            hint: ref.t('pph'),
            help: ref.t('ph'),
            error: _err ? ref.t('pErr') : null,
            maxLength: 10,
            keyboard: TextInputType.number,
            formatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) {
              if (_err) setState(() => _err = false);
            },
          ),
          if (_failed) ...[
            const SizedBox(height: Sp.s4),
            MessageBanner(
              kind: MsgKind.error,
              title: ref.t('sErrT'),
              body: ref.t('sErrB'),
            ),
          ],
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('send'),
        loading: _loading,
        onPressed: _send,
      ),
    );
  }
}

enum _OtpState { idle, incomplete, wrong, expired, locked }

class OtpScreen extends ConsumerStatefulWidget {
  const OtpScreen({super.key});
  @override
  ConsumerState<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends ConsumerState<OtpScreen> {
  final _otp = GlobalKey<OtpInputState>();
  String _code = '';
  _OtpState _state = _OtpState.idle;
  int _triesLeft = 3;
  bool _verifying = false;
  int _left = 30;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _startTimer();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _startTimer() {
    _timer?.cancel();
    setState(() => _left = 30);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_left <= 1) t.cancel();
      if (mounted) setState(() => _left = (_left - 1).clamp(0, 99));
    });
  }

  String _mask(String p) => p.length == 10
      ? '+91 ${p.substring(0, 2)}••••• ${p.substring(7)}'
      : '+91 $p';

  Future<void> _verify() async {
    if (_code.length < 6) {
      setState(() => _state = _OtpState.incomplete);
      return;
    }
    setState(() => _verifying = true);
    try {
      final r = await ref
          .read(authRepoProvider)
          .verifyOtp(ref.read(phoneProvider), _code);
      if (!mounted) return;
      switch (r.result) {
        case OtpResult.ok:
          HapticFeedback.lightImpact();
          await ref.read(customerProvider.notifier).load();
          if (!mounted) return;
          context.go(ref.read(customerProvider).hasProfile ? '/home' : '/role');
        case OtpResult.wrong:
          HapticFeedback.mediumImpact();
          setState(() {
            _state = _OtpState.wrong;
            _triesLeft = r.triesLeft;
          });
        case OtpResult.expired:
          setState(() => _state = _OtpState.expired);
        case OtpResult.locked:
          setState(() => _state = _OtpState.locked);
      }
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  Future<void> _resend() async {
    await ref.read(authRepoProvider).sendOtp(ref.read(phoneProvider));
    if (!mounted) return;
    _otp.currentState?.clear();
    setState(() => _state = _OtpState.idle);
    _startTimer();
    showToast(context, ref.t('sent'));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final locked = _state == _OtpState.locked;
    final err =
        _state == _OtpState.wrong ||
        _state == _OtpState.expired ||
        _state == _OtpState.incomplete;
    final msg = switch (_state) {
      _OtpState.wrong => ref.t('oWrong', {'n': _triesLeft}),
      _OtpState.expired => ref.t('oExp'),
      _OtpState.incomplete => ref.t('oIncomplete'),
      _ => '',
    };
    final mm = '0:${_left.toString().padLeft(2, '0')}';
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('ot'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('ob', {'p': _mask(ref.watch(phoneProvider))}),
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: Align(
              alignment: Alignment.centerLeft,
              child: TextBtn(
                label: ref.t('chg'),
                flush: true,
                onPressed: () => context.pop(),
              ),
            ),
          ),
          const SizedBox(height: Sp.s4),
          OtpInput(
            key: _otp,
            hasError: err,
            enabled: !locked,
            onChanged: (v) => setState(() {
              _code = v;
              if (_state == _OtpState.incomplete) _state = _OtpState.idle;
            }),
          ),
          if (err) Center(child: FieldMsg(msg)),
          const SizedBox(height: Sp.s6),
          if (locked)
            MessageBanner(
              kind: MsgKind.warning,
              title: ref.t('lockT'),
              body: ref.t('lockB'),
            )
          else
            Center(
              child: _left > 0
                  ? Text(ref.t('timer', {'t': mm}), style: context.tt.bodySmall)
                  : TextBtn(label: ref.t('resend'), onPressed: _resend),
            ),
        ],
      ),
      footer: locked
          ? PrimaryButton(
              label: ref.t('useGoogle'),
              onPressed: () => context.go('/login'),
            )
          : PrimaryButton(
              label: ref.t('verify'),
              loading: _verifying,
              onPressed: _verify,
            ),
    );
  }
}

/// First-time setup: Household or Industry. The other can be added later from Account.
class RoleScreen extends ConsumerStatefulWidget {
  const RoleScreen({super.key});
  @override
  ConsumerState<RoleScreen> createState() => _RoleScreenState();
}

class _RoleScreenState extends ConsumerState<RoleScreen> {
  Profile? _sel;
  bool _err = false;

  Future<void> _go() async {
    if (_sel == null) {
      setState(() => _err = true);
      return;
    }
    if (_sel == Profile.household) {
      context.push('/name');
    } else {
      await ref.read(customerProvider.notifier).createIndustry();
      if (mounted) context.go('/kyc');
    }
  }

  @override
  Widget build(BuildContext context) {
    final has = ref.watch(customerProvider).profiles;
    final adding = has.isNotEmpty;
    return FlowScaffold(
      topPad: Sp.s10,
      leading: adding ? BackBtn(onTap: () => context.pop()) : null,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('rt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('rb'),
            style: context.tt.bodyLarge!.copyWith(color: context.c.textMuted),
          ),
          const SizedBox(height: Sp.s6),
          for (final r in const [
            (Profile.household, 'hh', 'hhS', LucideIcons.house),
            (Profile.industry, 'ind', 'indS', LucideIcons.package),
          ])
            if (!has.contains(r.$1)) ...[
              OptionTile(
                selected: _sel == r.$1,
                onTap: () => setState(() {
                  _sel = r.$1;
                  _err = false;
                }),
                title: ref.t(r.$2),
                subtitle: ref.t(r.$3),
                icon: r.$4,
                topAlign: true,
                subtitleBody: true,
              ),
              const SizedBox(height: Sp.s3),
            ],
          if (_err) FieldMsg(ref.t('rErr')),
        ],
      ),
      footer: PrimaryButton(label: ref.t('cont'), onPressed: _go),
    );
  }
}

class NameScreen extends ConsumerStatefulWidget {
  const NameScreen({super.key});
  @override
  ConsumerState<NameScreen> createState() => _NameScreenState();
}

class _NameScreenState extends ConsumerState<NameScreen> {
  late final _ctrl = TextEditingController(
    text: ref.read(customerProvider).name,
  );
  bool _err = false, _loading = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    if (_ctrl.text.trim().isEmpty) {
      setState(() => _err = true);
      return;
    }
    setState(() => _loading = true);
    await ref.read(customerProvider.notifier).createHousehold(_ctrl.text);
    if (mounted) context.go('/home');
  }

  @override
  Widget build(BuildContext context) {
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('nt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('nb'),
            style: context.tt.bodyLarge!.copyWith(color: context.c.textMuted),
          ),
          const SizedBox(height: Sp.s6),
          LabeledField(
            label: ref.t('nl'),
            controller: _ctrl,
            hint: ref.t('nph'),
            error: _err ? ref.t('nErr') : null,
            onChanged: (_) {
              if (_err) setState(() => _err = false);
            },
          ),
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('fin'),
        loading: _loading,
        onPressed: _finish,
      ),
    );
  }
}
